"""PyStep tracer.

Pure standard-library module. It is loaded into Pyodide inside the Web Worker,
but it also runs under a normal CPython (see tests/test_tracer.py).

`run_trace(code, max_steps, timeout_s)` executes the user's program under
`sys.settrace`, records a snapshot for every executed line, and returns the
whole trace as one JSON string (so the UI receives a single batched message).

Snapshot semantics: Python reports a `line` event *before* the line runs, so a
step of kind "line" is the state *before* that line executes. A final step of kind
"end" is added when the program finishes normally (state after the last line).
"""

import ast
import builtins
import collections
import enum
import io
import itertools
import json
import sys
import time
import traceback
import types

USER_FILE = "<user>"

# Display limits (keep each snapshot small and bounded).
MAX_ITEMS = 40          # items shown per container
MAX_DEPTH = 5           # nesting depth shown
MAX_STR = 120           # characters shown per string / repr
NODE_BUDGET = 600       # serialized values per step (all frames together)
MAX_VARS = 60           # variables shown per frame
MAX_FRAMES = 30         # call-stack frames shown per step
MAX_OUTPUT_CHARS = 100_000
RECURSION_LIMIT = 700   # keeps runaway recursion from exhausting the WASM stack

_CO_GENERATORS = 0x20 | 0x80 | 0x200  # generator, coroutine, async generator

_BLOCKED_MODULE_HINT = (
    "PyStep runs plain Python in your browser and only supports the standard library "
    "(for example math, random, collections, heapq, bisect, itertools, functools)."
)


class StepLimitReached(BaseException):
    """Raised from the trace function when the step budget is used up."""


class TimeLimitReached(BaseException):
    """Raised from the trace function when the soft deadline passes."""


# --------------------------------------------------------------------------- #
# Value serialization
# --------------------------------------------------------------------------- #

def _short(text, limit=MAX_STR):
    return text if len(text) <= limit else text[:limit] + "…"


def _safe_repr(x, limit=MAX_STR):
    try:
        r = repr(x)
    except Exception:
        return "<%s object>" % type(x).__name__
    return _short(r, limit)


class _Serializer:
    """Turns arbitrary Python values into small JSON-friendly dicts.

    Never raises, never recurses unboundedly, never follows cycles, and does
    not call user-defined __repr__/__len__ on user objects.
    """

    def __init__(self):
        self.count = 0

    def val(self, x, depth=0, seen=frozenset()):
        self.count += 1
        if self.count > NODE_BUDGET:
            return {"t": "other", "ty": type(x).__name__, "r": "… (too much to display)"}
        try:
            return self._val(x, depth, seen)
        except Exception:
            return {"t": "other", "ty": type(x).__name__, "r": "<unprintable %s>" % type(x).__name__}

    def _val(self, x, depth, seen):
        if x is None:
            return {"t": "none", "r": "None"}
        if isinstance(x, bool):
            return {"t": "bool", "r": "True" if x else "False"}
        if isinstance(x, int):
            if type(x) is int:
                return {"t": "int", "r": _safe_repr(x, 40)}
            return {"t": "other", "ty": type(x).__name__, "r": _safe_repr(x)}
        if isinstance(x, float):
            return {"t": "float", "r": _safe_repr(x, 40)}
        if isinstance(x, complex):
            return {"t": "complex", "r": _safe_repr(x, 60)}
        if isinstance(x, str):
            head = str.__getitem__(x, slice(0, MAX_STR + 1))
            r = repr(head[:MAX_STR])
            if len(x) > MAX_STR:
                r = r[:-1] + "…" + r[-1]
            return {"t": "str", "r": r, "n": len(x)}
        if isinstance(x, (bytes, bytearray)):
            return {"t": "bytes", "r": _safe_repr(bytes(x[: MAX_STR // 2]) if len(x) > MAX_STR // 2 else x)}
        if isinstance(x, types.ModuleType):
            return {"t": "module", "r": getattr(x, "__name__", "module")}
        if isinstance(x, type):
            return {"t": "class", "r": getattr(x, "__name__", "class")}
        if isinstance(x, (types.FunctionType, types.BuiltinFunctionType, types.MethodType)):
            return {"t": "func", "r": getattr(x, "__name__", "function")}
        if isinstance(x, enum.Enum):
            return {"t": "other", "ty": type(x).__name__, "r": _safe_repr(x)}

        is_seq = isinstance(x, (list, tuple, collections.deque))
        is_set = isinstance(x, (set, frozenset))
        is_dict = isinstance(x, dict)
        if is_seq or is_set or is_dict:
            ty = type(x).__name__
            if id(x) in seen:
                return {"t": "ref", "ty": ty, "r": "↻ (refers back to an enclosing %s)" % ty}
            if depth >= MAX_DEPTH:
                return {"t": "other", "ty": ty, "r": "… (nested too deeply to display)"}
            inner = seen | {id(x)}
            n = len(x)
            if is_dict:
                items = []
                for k, v in itertools.islice(list(x.items()) if n <= 5000 else x.items(), MAX_ITEMS):
                    items.append([self.val(k, depth + 1, inner), self.val(v, depth + 1, inner)])
                return {"t": "dict", "ty": ty, "items": items, "n": n}
            if is_set:
                raw = list(itertools.islice(x, 2000))
                try:
                    raw.sort()
                except Exception:
                    pass
                kind = "frozenset" if isinstance(x, frozenset) else "set"
                return {"t": kind, "ty": ty, "items": [self.val(v, depth + 1, inner) for v in raw[:MAX_ITEMS]], "n": n}
            kind = "tuple" if isinstance(x, tuple) else "list"
            return {
                "t": kind,
                "ty": ty,
                "items": [self.val(v, depth + 1, inner) for v in itertools.islice(x, MAX_ITEMS)],
                "n": n,
            }

        # Instances of classes defined in the user's program: show their attributes.
        cls = type(x)
        if getattr(cls, "__module__", None) == "__main__" and hasattr(x, "__dict__"):
            ty = cls.__name__
            if id(x) in seen:
                return {"t": "ref", "ty": ty, "r": "↻ (refers back to an enclosing %s)" % ty}
            if depth >= MAX_DEPTH:
                return {"t": "other", "ty": ty, "r": "… (nested too deeply to display)"}
            inner = seen | {id(x)}
            attrs = []
            for k, v in itertools.islice(list(vars(x).items()), MAX_ITEMS):
                if k.startswith("__") and k.endswith("__"):
                    continue
                attrs.append([str(k), self.val(v, depth + 1, inner)])
            return {"t": "obj", "ty": ty, "attrs": attrs}

        return {"t": "other", "ty": cls.__name__, "r": _safe_repr(x)}


# --------------------------------------------------------------------------- #
# Output capture
# --------------------------------------------------------------------------- #

class _Capture(io.TextIOBase):
    """Collects print()/stderr output as chunks.

    Writes that happen between two recorded steps are merged into one chunk so
    each step can refer to "the first N chunks" of output.
    """

    def __init__(self, tracer):
        self._tracer = tracer

    def writable(self):
        return True

    def isatty(self):
        return False

    @property
    def encoding(self):
        return "utf-8"

    def flush(self):
        pass

    def write(self, s):
        t = self._tracer
        if not isinstance(s, str):
            s = str(s)
        n = len(s)
        if t.out_truncated or n == 0:
            return n
        room = MAX_OUTPUT_CHARS - t.out_chars
        if n > room:
            s = s[: max(room, 0)]
            t.out_truncated = True
        t.out_chars += len(s)
        steps_now = len(t.steps)
        if t.chunks and t.last_chunk_epoch == steps_now:
            t.chunks[-1] += s
        else:
            t.chunks.append(s)
            t.last_chunk_epoch = steps_now
        return n


def _no_input(*_args, **_kwargs):
    raise EOFError(
        "input() is not available in PyStep (there is no keyboard input). "
        "Put your test data in variables instead, e.g. numbers = [3, 1, 2]."
    )


# --------------------------------------------------------------------------- #
# The tracer
# --------------------------------------------------------------------------- #

def _is_traced_code(code):
    if code.co_filename != USER_FILE:
        return False
    name = code.co_name
    # Skip comprehensions, lambdas and generator expressions (<listcomp>, <lambda>, ...).
    return name == "<module>" or not name.startswith("<")


class Tracer:
    def __init__(self, max_steps, deadline):
        self.max_steps = max_steps
        self.deadline = deadline
        self.steps = []
        self.chunks = []
        self.out_chars = 0
        self.out_truncated = False
        self.last_chunk_epoch = -1
        self._ids = {}
        self._raised = set()  # frames in which an exception was raised and not yet handled
        self.active = True    # False: only watch the clock (definitions in function-test mode)
        self.hidden = frozenset()  # injected global names that are not shown as variables
        self._next_id = 1

    # -- limits ----------------------------------------------------------- #
    def _check(self):
        if len(self.steps) >= self.max_steps:
            raise StepLimitReached()
        if time.perf_counter() > self.deadline:
            raise TimeLimitReached()

    # -- frame identity ----------------------------------------------------- #
    def _fid(self, frame):
        key = id(frame)
        fid = self._ids.get(key)
        if fid is None:
            fid = self._next_id
            self._next_id += 1
            self._ids[key] = fid
        return fid

    # -- sys.settrace callbacks -------------------------------------------- #
    def global_trace(self, frame, event, arg):
        if not _is_traced_code(frame.f_code):
            return None
        if not self.active:
            return self._tick
        self._fid(frame)
        return self.local_trace

    def _tick(self, frame, event, arg):
        if event == "line" and time.perf_counter() > self.deadline:
            raise TimeLimitReached()
        return self._tick

    def local_trace(self, frame, event, arg):
        if event == "line":
            if frame.f_lineno < 1:
                return self.local_trace  # synthetic line 0 (e.g. an empty program)
            self._raised.discard(id(frame))
            self._check()
            self.record(self._chain(frame), "line")
        elif event == "exception":
            self._raised.add(id(frame))
        elif event == "return":
            code = frame.f_code
            if id(frame) in self._raised:
                # The frame is being unwound by an exception, not returning normally.
                self._raised.discard(id(frame))
                self._ids.pop(id(frame), None)
                return self.local_trace
            if code.co_flags & _CO_GENERATORS:
                return self.local_trace  # yields also report "return"; skip them
            if code.co_name != "<module>":
                self._check()
                self.record(self._chain(frame), "return", ret=arg)
            elif frame.f_lineno >= 1:
                # The program finished normally: one last snapshot AFTER the final line,
                # so the final state and the last print() output are visible.
                self.record(self._chain(frame), "end")
            self._ids.pop(id(frame), None)
        return self.local_trace

    # -- snapshots ---------------------------------------------------------- #
    @staticmethod
    def _chain(frame):
        chain = []
        f = frame
        while f is not None:
            if _is_traced_code(f.f_code):
                chain.append((f, f.f_lineno))
            f = f.f_back
        chain.reverse()
        return chain

    def record(self, chain, kind, ret=None, has_ret=False):
        ser = _Serializer()
        dropped = 0
        if len(chain) > MAX_FRAMES:
            dropped = len(chain) - MAX_FRAMES
            chain = chain[:1] + chain[-(MAX_FRAMES - 1):]
        frames = []
        # Serialize the innermost frame first so it gets the node budget.
        for frame, lineno in reversed(chain):
            frames.append(self._frame_entry(frame, lineno, ser))
        frames.reverse()
        step = {
            "line": chain[-1][1] if chain else 0,
            "kind": kind,
            "frames": frames,
            "out": len(self.chunks),
        }
        if kind == "return":
            step["ret"] = ser.val(ret)
        if dropped:
            step["dropped"] = dropped
        self.steps.append(step)

    def _frame_entry(self, frame, lineno, ser):
        code = frame.f_code
        is_module = code.co_name == "<module>"
        ns = frame.f_globals if is_module else frame.f_locals
        try:
            items = list(ns.items())
        except Exception:
            items = []
        out = []
        truncated = False
        for name, value in items:
            if not isinstance(name, str):
                continue
            if name.startswith("__") and name.endswith("__"):
                continue  # __builtins__, __name__, __doc__ ...
            if isinstance(value, types.ModuleType):
                continue  # imports are not interesting state
            if is_module and name in self.hidden:
                continue  # names PyStep injected for function-test mode
            if len(out) >= MAX_VARS:
                truncated = True
                break
            out.append([name, ser.val(value)])
        entry = {
            "id": self._fid(frame),
            "name": "<module>" if is_module else code.co_name,
            "line": lineno,
            "vars": out,
        }
        if truncated:
            entry["varsTruncated"] = True
        return entry


# --------------------------------------------------------------------------- #
# Public entry points
# --------------------------------------------------------------------------- #

class _InputError(Exception):
    """The function-test setup (entry point or test input) is wrong, not the user's algorithm."""


def _error_dict(kind, etype, message, line=None, column=None, source_line=None, tb_text=""):
    return {
        "kind": kind,
        "type": etype,
        "message": message,
        "line": line,
        "column": column,
        "sourceLine": source_line,
        "traceback": tb_text,
    }


def _line_text(lines, lineno):
    if isinstance(lineno, int) and 1 <= lineno <= len(lines):
        return lines[lineno - 1]
    return None


def _check_imports(tree):
    """Return (module, line) if the program imports something we cannot provide."""
    stdlib = getattr(sys, "stdlib_module_names", None)
    if stdlib is None:
        return None
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            names = [a.name for a in node.names]
        elif isinstance(node, ast.ImportFrom):
            if node.level:
                return ("(relative import)", node.lineno)
            names = [node.module or ""]
        else:
            continue
        for n in names:
            top = n.split(".")[0]
            if top and top not in stdlib:
                return (top, node.lineno)
    return None


def _format_traceback(exc, lines):
    entries = [fs for fs in traceback.extract_tb(exc.__traceback__) if fs.filename == USER_FILE]
    parts = ["Traceback (most recent call last):"]
    shown = entries
    skipped = 0
    if len(entries) > 12:
        skipped = len(entries) - 10
        shown = entries[:4] + entries[-6:]
    for i, fs in enumerate(shown):
        if skipped and i == 4:
            parts.append("  \u2026 %d more calls \u2026" % skipped)
        parts.append('  File "your code", line %d, in %s' % (fs.lineno, fs.name))
        src = _line_text(lines, fs.lineno)
        if src and src.strip():
            parts.append("    " + src.strip())
    try:
        last = "".join(traceback.format_exception_only(type(exc), exc)).rstrip()
    except Exception:
        last = type(exc).__name__
    parts.append(_short(last, 600))
    return "\n".join(parts)


# -- function-test mode (LeetCode / TUF style) ------------------------------ #

_ENTRY_PRELUDE = (
    "from typing import *\n"
    "import collections, heapq, bisect, math, itertools, functools, string\n"
    "from collections import deque, defaultdict, Counter, OrderedDict\n"
    "from heapq import heappush, heappop, heapify\n"
    "from bisect import bisect_left, bisect_right\n"
    "from functools import lru_cache, cache\n"
    "from math import inf\n"
)


def _entry_globals():
    g = {"__name__": "__main__", "__builtins__": builtins}
    base = set(g)
    exec(_ENTRY_PRELUDE, g)
    return g, frozenset(set(g) - base)


def _resolve_entry(g, spec):
    owner, name = spec.get("owner"), spec.get("name")
    try:
        if owner:
            target = getattr(g[owner](), name)
        else:
            target = g[name]
    except KeyError:
        raise _InputError("Could not find %s in your code." % (("class %s" % owner) if owner and owner not in g else repr(name)))
    except AttributeError:
        raise _InputError("The class %s has no method %r." % (owner, name))
    except Exception as e:
        raise _InputError("Could not create %s(): %s: %s" % (owner, type(e).__name__, e))
    src = (spec.get("args") or "").strip()
    try:
        args = eval("(" + src + "\n,)", g) if src else ()
    except Exception as e:
        raise _InputError("Could not read the test input %r (%s: %s). Write the arguments as Python, e.g. [2, 7, 11, 15], 9." % (src, type(e).__name__, e))
    return target, args


def _eval_expected(g, spec):
    src = (spec.get("expected") or "").strip()
    if not src:
        return False, None
    try:
        return True, eval(src, g)
    except Exception:
        return False, None


def _norm(x):
    if isinstance(x, (list, tuple)):
        return ("seq", tuple(sorted((_norm(i) for i in x), key=repr)))
    if isinstance(x, (set, frozenset)):
        return ("seq", tuple(sorted((_norm(i) for i in x), key=repr)))
    if isinstance(x, dict):
        return ("map", tuple(sorted(((_norm(k), _norm(v)) for k, v in x.items()), key=repr)))
    return x


def _verdict(got, has_expected, expected):
    if not has_expected:
        return None
    try:
        if got == expected:
            return "pass"
        if _norm(got) == _norm(expected):
            return "unordered"
    except Exception:
        pass
    return "fail"


def _prepare(code):
    code = code.replace("\r\n", "\n").replace("\r", "\n")
    lines = code.split("\n")
    try:
        tree = ast.parse(code, USER_FILE, "exec")
        compiled = compile(tree, USER_FILE, "exec")
    except SyntaxError as e:
        return lines, None, _error_dict(
            "syntax", type(e).__name__, e.msg or "invalid syntax",
            line=e.lineno, column=e.offset,
            source_line=(e.text.rstrip("\n") if e.text else _line_text(lines, e.lineno)),
        )
    except (ValueError, MemoryError, RecursionError) as e:
        return lines, None, _error_dict("syntax", type(e).__name__, _short(str(e), 300))
    bad = _check_imports(tree)
    if bad is not None:
        name, lineno = bad
        return lines, None, _error_dict(
            "import", "ModuleNotFoundError",
            "The module %r is not available. %s" % (name, _BLOCKED_MODULE_HINT),
            line=lineno, source_line=_line_text(lines, lineno),
        )
    return lines, compiled, None


def run_trace(code, max_steps=2000, timeout_s=10.0, entry=""):
    """Trace `code`. With `entry` (JSON: owner/name/args/expected) only the called function is traced."""
    t0 = time.perf_counter()
    spec = json.loads(entry) if entry else None
    result = {
        "status": "ok",
        "steps": [],
        "output": [],
        "outputTruncated": False,
        "error": None,
        "elapsedMs": 0,
        "maxSteps": max_steps,
        "call": None,
    }

    def finish():
        result["elapsedMs"] = int((time.perf_counter() - t0) * 1000)
        return json.dumps(result, ensure_ascii=True)

    lines, compiled, err = _prepare(code)
    if err is not None:
        result["status"] = "error"
        result["error"] = err
        return finish()

    tracer = Tracer(max_steps, t0 + timeout_s)
    capture = _Capture(tracer)
    if spec:
        g, hidden = _entry_globals()
        tracer.hidden = hidden
        tracer.active = False
    else:
        g = {"__name__": "__main__", "__builtins__": builtins}

    old_out, old_err = sys.stdout, sys.stderr
    old_input = builtins.input
    old_limit = sys.getrecursionlimit()
    sys.stdout = sys.stderr = capture
    builtins.input = _no_input
    sys.setrecursionlimit(min(old_limit, RECURSION_LIMIT))
    exc = None
    input_error = None
    returned = None
    called = False
    try:
        try:
            sys.settrace(tracer.global_trace)
            exec(compiled, g)
            if spec:
                target, args = _resolve_entry(g, spec)
                has_expected, expected = _eval_expected(g, spec)
                tracer.active = True
                called = True
                returned = target(*args)
        finally:
            sys.settrace(None)
    except StepLimitReached:
        result["status"] = "step_limit"
    except TimeLimitReached:
        result["status"] = "timeout"
    except SystemExit:
        pass
    except _InputError as e:
        input_error = e
    except BaseException as e:  # runtime error in the user's program
        exc = e
    finally:
        sys.stdout, sys.stderr = old_out, old_err
        builtins.input = old_input
        sys.setrecursionlimit(old_limit)

    if input_error is not None:
        result["status"] = "error"
        result["error"] = _error_dict("input", "InputError", str(input_error))
    elif exc is not None:
        result["status"] = "error"
        chain = []
        tb = exc.__traceback__
        while tb is not None:
            if _is_traced_code(tb.tb_frame.f_code):
                chain.append((tb.tb_frame, tb.tb_lineno))
            tb = tb.tb_next
        try:
            if chain and len(tracer.steps) < max_steps + 1:
                tracer.record(chain, "error")
        except Exception:
            pass
        line = chain[-1][1] if chain else None
        try:
            msg = str(exc)
        except Exception:
            msg = ""
        result["error"] = _error_dict(
            "runtime", type(exc).__name__, _short(msg, 600),
            line=line, source_line=_line_text(lines, line),
            tb_text=_format_traceback(exc, lines),
        )
    elif called and result["status"] == "ok":
        ser = _Serializer()
        call = {"returned": ser.val(returned), "verdict": _verdict(returned, has_expected, expected)}
        if has_expected:
            call["expected"] = _Serializer().val(expected)
        result["call"] = call

    result["steps"] = tracer.steps
    result["output"] = tracer.chunks
    result["outputTruncated"] = tracer.out_truncated
    return finish()


def run_cases(code, cases, timeout_s=10.0):
    """Run many test cases WITHOUT recording steps (like a judge's "Submit").

    `cases` is JSON: {"owner", "name", "cases": [{"args", "expected"}, ...]}.
    Returns JSON: {"error": ... | null, "results": [...]}.
    """
    t0 = time.perf_counter()
    spec = json.loads(cases)
    lines, compiled, err = _prepare(code)
    if err is not None:
        return json.dumps({"error": err, "results": []})
    per_case = max(min(timeout_s / max(len(spec["cases"]), 1), 3.0), 0.5)
    results = []
    old_out, old_err = sys.stdout, sys.stderr
    old_input = builtins.input
    old_limit = sys.getrecursionlimit()
    builtins.input = _no_input
    sys.setrecursionlimit(min(old_limit, RECURSION_LIMIT))
    try:
        for case in spec["cases"]:
            if time.perf_counter() - t0 > timeout_s:
                results.append({"status": "skipped"})
                continue
            tracer = Tracer(10 ** 9, time.perf_counter() + per_case)
            tracer.active = False
            sys.stdout = sys.stderr = _Capture(tracer)
            g, _hidden = _entry_globals()
            one = {"owner": spec.get("owner"), "name": spec["name"], "args": case.get("args", ""), "expected": case.get("expected", "")}
            started = time.perf_counter()
            res = {"status": "error", "returned": None, "expected": None, "error": None, "ms": 0, "stdout": ""}
            try:
                try:
                    sys.settrace(tracer.global_trace)
                    exec(compiled, g)
                    target, args = _resolve_entry(g, one)
                    has_expected, expected = _eval_expected(g, one)
                    got = target(*args)
                finally:
                    sys.settrace(None)
                res["returned"] = _safe_repr(got, 300)
                if has_expected:
                    res["expected"] = _safe_repr(expected, 300)
                v = _verdict(got, has_expected, expected)
                res["status"] = v or "no-expected"
            except TimeLimitReached:
                res["status"] = "timeout"
            except _InputError as e:
                res["error"] = {"type": "InputError", "message": str(e), "line": None}
            except RecursionError as e:
                res["error"] = {"type": "RecursionError", "message": "maximum recursion depth exceeded", "line": None}
            except BaseException as e:
                tb, line = e.__traceback__, None
                while tb is not None:
                    if tb.tb_frame.f_code.co_filename == USER_FILE:
                        line = tb.tb_lineno
                    tb = tb.tb_next
                try:
                    m = str(e)
                except Exception:
                    m = ""
                res["error"] = {"type": type(e).__name__, "message": _short(m, 300), "line": line}
            res["ms"] = int((time.perf_counter() - started) * 1000)
            res["stdout"] = _short("".join(tracer.chunks), 300)
            results.append(res)
    finally:
        sys.stdout, sys.stderr = old_out, old_err
        builtins.input = old_input
        sys.setrecursionlimit(old_limit)
    return json.dumps({"error": None, "results": results}, ensure_ascii=True)
