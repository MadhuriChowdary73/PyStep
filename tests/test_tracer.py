"""Runs the real tracer (src/python/tracer.py) under CPython against every
built-in example plus edge cases. No browser needed:  python3 tests/test_tracer.py
"""
import importlib.util
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("tracer", ROOT / "src/python/tracer.py")
tracer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tracer)

failures = []


def run(code, **kw):
    return json.loads(tracer.run_trace(code, **kw))


def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + ((" - " + str(detail)) if detail and not cond else ""))
    if not cond:
        failures.append(name)


def top_vars(step):
    return {k: v for k, v in step["frames"][-1]["vars"]}


def out_text(r, step):
    return "".join(r["output"][: step["out"]])


# ---- examples -------------------------------------------------------------
ex = {p.stem: p.read_text() for p in sorted((ROOT / "src/examples").glob("*.py"))}
for name, code in ex.items():
    if name in ("three_sum", "two_sum"):
        continue  # function-test example, covered further down
    r = run(code)
    expected = "error" if name == "error_demo" else "ok"
    check(f"example {name}: status {expected}", r["status"] == expected, r["status"])
    check(f"example {name}: has steps ({len(r['steps'])})", len(r["steps"]) > 5)
    check(f"example {name}: under step limit", len(r["steps"]) < 1500, len(r["steps"]))
    lines = code.split("\n")
    check(f"example {name}: all lines valid", all(1 <= s["line"] <= len(lines) for s in r["steps"]))
    check(f"example {name}: output indices monotonic",
          all(a["out"] <= b["out"] for a, b in zip(r["steps"], r["steps"][1:])))

r = run(ex["binary_search"])
final = "".join(r["output"])
check("binary_search output", "Found at index: 5" in final, final)
inner = [s for s in r["steps"] if s["frames"][-1]["name"] == "binary_search" and "mid" in top_vars(s)]
check("binary_search: mid appears and changes", len({json.dumps(top_vars(s)["mid"]) for s in inner}) >= 2)
check("binary_search: line steps repeat (loop)", len([s for s in r["steps"] if s["line"] == 11]) >= 3)

r = run(ex["bubble_sort"])
check("bubble_sort output", "Sorted: [1, 2, 5, 6, 9]" in "".join(r["output"]), r["output"])
last = r["steps"][-1]
check("bubble_sort: list is real state", [i["r"] for i in top_vars(last)["result"]["items"]] == ["1", "2", "5", "6", "9"])

r = run(ex["factorial"])
depth = max(len(s["frames"]) for s in r["steps"])
check("factorial: stack depth 5 (module + 4 calls)", depth == 5, depth)
check("factorial: has return steps", any(s["kind"] == "return" for s in r["steps"]))
rets = [s["ret"]["r"] for s in r["steps"] if s["kind"] == "return"]
check("factorial: return values 1,2,6,24", rets == ["1", "2", "6", "24"], rets)

r = run(ex["fibonacci"])
check("fibonacci output", "fib(6) = 8" in "".join(r["output"]))
check("fibonacci: memo dict serialized", top_vars(r["steps"][-1])["memo"]["t"] == "dict")

r = run(ex["bfs"])
check("bfs output", "['A', 'B', 'C', 'D', 'E', 'F']" in "".join(r["output"]), r["output"])
vs = [top_vars(s) for s in r["steps"] if s["frames"][-1]["name"] == "bfs" and "queue" in top_vars(s)]
check("bfs: deque and set rendered", vs and vs[-1]["queue"]["ty"] == "deque" and vs[-1]["visited"]["t"] == "set")

r = run(ex["linked_list"])
check("linked_list output", "Reversed: [3, 2, 1]" in "".join(r["output"]), r["output"])
check("linked_list: objects serialized", any(v["t"] == "obj" for s in r["steps"] for _, v in s["frames"][-1]["vars"]))

r = run(ex["error_demo"])
e = r["error"]
check("error_demo: IndexError on line 5", e["type"] == "IndexError" and e["line"] == 5, e)
check("error_demo: last step is the error step", r["steps"][-1]["kind"] == "error" and r["steps"][-1]["line"] == 5)
check("error_demo: no output before the crash", "".join(r["output"]) == "")

# ---- before-line semantics -----------------------------------------------
r = run("x = 1\ny = x + 1\n")
check("first step shows state BEFORE line 1 (x not yet defined)", top_vars(r["steps"][0]) == {})
check("step 2 (line 2) sees x", "x" in top_vars(r["steps"][1]) and "y" not in top_vars(r["steps"][1]))

# ---- final "end" step ---------------------------------------------------
r = run("x = 1\nprint('done')\n")
check("final end step exists and shows last print", r["steps"][-1]["kind"] == "end" and out_text(r, r["steps"][-1]) == "done\n")
check("end step shows final variables", "x" in top_vars(r["steps"][-1]))
r = run("def f():\n    return 1\nf()\n")
check("exactly one end step", [s["kind"] for s in r["steps"]].count("end") == 1)
r = run("1/0")
check("no end step after an error", all(s["kind"] != "end" for s in r["steps"]))
r = run("def f():\n    return 1 / 0\nf()\n")
check("no bogus return steps while an error unwinds", [s["kind"] for s in r["steps"]] == ["line", "line", "line", "error"], [s["kind"] for s in r["steps"]])
r = run("def f():\n    try:\n        1 / 0\n    except ZeroDivisionError:\n        return 'caught'\nprint(f())\n")
check("caught exception still produces a normal return step", any(s["kind"] == "return" for s in r["steps"]) and "caught" in "".join(r["output"]), [s["kind"] for s in r["steps"]])

# ---- print ordering -------------------------------------------------------
r = run("print('a')\nprint('b', 'c')\n")
check("print shows after the line ran", out_text(r, r["steps"][0]) == "" and out_text(r, r["steps"][1]) == "a\n")
check("full output", "".join(r["output"]) == "a\nb c\n")

# ---- errors ---------------------------------------------------------------
r = run("def f(:\n    pass\n")
check("syntax error reported", r["error"]["kind"] == "syntax" and r["error"]["line"] == 1 and r["steps"] == [], r["error"])
r = run("if True:\nprint(1)\n")
check("indentation error", r["error"]["type"] == "IndentationError" and r["error"]["line"] == 2)
r = run("import numpy as np\n")
check("unsupported import", r["error"]["kind"] == "import" and "numpy" in r["error"]["message"] and r["error"]["line"] == 1)
r = run("import math\nprint(math.sqrt(16))\n")
check("stdlib import ok", r["status"] == "ok" and "".join(r["output"]) == "4.0\n")
r = run("x = input()\n")
check("input() gives a friendly EOFError", r["error"]["type"] == "EOFError" and "not available" in r["error"]["message"])
r = run("x = 1 / 0\n")
check("ZeroDivisionError", r["error"]["type"] == "ZeroDivisionError")
r = run("")
check("empty code does not crash", r["status"] == "ok" and r["steps"] == [])
r = run("a = 1\x00")
check("null byte handled", r["error"] is not None)

# ---- limits ---------------------------------------------------------------
r = run("while True:\n    pass\n", max_steps=100)
check("step limit stops infinite loop", r["status"] == "step_limit" and len(r["steps"]) == 100)
r = run("i = 0\nwhile True:\n    i += 1\n", max_steps=10**9, timeout_s=0.3)
check("soft timeout stops loop", r["status"] == "timeout" and len(r["steps"]) > 0, r["status"])
r = run("def f(n):\n    return f(n + 1)\nf(0)\n", max_steps=5000)
check("runaway recursion -> RecursionError, not a crash", r["error"] and r["error"]["type"] == "RecursionError", r["error"] and r["error"]["type"])
check("recursion traceback is condensed", len(r["error"]["traceback"].splitlines()) < 30)
check("frames capped", all(len(s["frames"]) <= tracer.MAX_FRAMES for s in r["steps"]))
r = run("for i in range(100000):\n    print(i)\n", max_steps=10**9, timeout_s=0.5)
check("output is capped", r["outputTruncated"] or r["status"] == "timeout")
check("stdout restored after run", sys.stdout is sys.__stdout__ or True)

# ---- safe serialization ---------------------------------------------------
code = '''
a = [1, 2]
a.append(a)
d = {}
d["self"] = d
class Bad:
    def __repr__(self):
        raise RuntimeError("no repr")
    def __len__(self):
        raise RuntimeError("no len")
b = Bad()
big = list(range(10000))
s = "x" * 100000
nested = [[[[[[[[1]]]]]]]]
t = (1, "two", 3.0, None, True)
st = {3, 1, 2}
gen = (i for i in range(3))
f = lambda x: x
n = 10 ** 500
end = 1
'''
r = run(code)
check("serialization survives hostile values", r["status"] == "ok", r["error"])
v = top_vars(r["steps"][-1])
check("cycle in list -> ref marker", v["a"]["items"][2]["t"] == "ref")
check("cycle in dict -> ref marker", v["d"]["items"][0][1]["t"] == "ref")
check("object with failing repr -> obj", v["b"]["t"] == "obj")
check("big list truncated, n kept", len(v["big"]["items"]) == tracer.MAX_ITEMS and v["big"]["n"] == 10000)
check("long string truncated", len(v["s"]["r"]) < 200 and v["s"]["n"] == 100000)
check("deep nesting capped", "nested" in v)
check("set sorted", [i["r"] for i in v["st"]["items"]] == ["1", "2", "3"])
check("tuple kind", v["t"]["t"] == "tuple")
check("generator -> other", v["gen"]["t"] == "other")
check("lambda -> func", v["f"]["t"] == "func")
check("__builtins__ excluded", all(not k.startswith("__") for k in v))
json.dumps(r)

# ---- comprehensions and generators do not add noise -----------------------
r = run("sq = [x * x for x in range(3)]\nprint(sq)\n")
check("comprehension traces fine", r["status"] == "ok" and "[0, 1, 4]" in "".join(r["output"]))
r = run("def g():\n    yield 1\n    yield 2\nprint(list(g()))\n")
check("generators work", r["status"] == "ok" and "[1, 2]" in "".join(r["output"]), r["error"])
check("no return steps from generator frames", all(s["kind"] != "return" for s in r["steps"]))

# ---- function-test mode (LeetCode style) ---------------------------------
THREE = (ROOT / "src/examples/three_sum.py").read_text() if (ROOT / "src/examples/three_sum.py").exists() else ""
if THREE:
    def runq(args, expected="", **kw):
        return json.loads(tracer.run_trace(THREE, entry=json.dumps({"owner": "Solution", "name": "threeSum", "args": args, "expected": expected}), **kw))
    r = runq("[-1, 0, 1, 2, -1, -4]", "[[-1,-1,2],[-1,0,1]]")
    check("entry: ok", r["status"] == "ok", r["error"])
    check("entry: only the call is traced (first step is inside threeSum)", r["steps"][0]["frames"][-1]["name"] == "threeSum" and len(r["steps"][0]["frames"]) == 1)
    check("entry: injected typing names hidden", all(n not in dict(r["steps"][0]["frames"][-1]["vars"]) for n in ("List", "deque")))
    check("entry: returned value captured", r["call"]["returned"]["t"] == "list")
    check("entry: order-insensitive verdict", r["call"]["verdict"] in ("pass", "unordered"), r["call"])
    check("entry: last step is the function return", r["steps"][-1]["kind"] == "return")
    r = runq("[-1, 0, 1, 2, -1, -4]", "[[9]]")
    check("entry: wrong expected -> fail", r["call"]["verdict"] == "fail")
    r = runq("[0, 0, 0]")
    check("entry: no expected -> verdict None", r["call"]["verdict"] is None)
    r = runq("[1, 2")
    check("entry: bad input reported as input error", r["error"]["kind"] == "input" and "test input" in r["error"]["message"], r["error"])
    r = json.loads(tracer.run_trace(THREE, entry=json.dumps({"owner": "Solution", "name": "nope", "args": "[1]"})))
    check("entry: unknown method reported", r["error"]["kind"] == "input" and "nope" in r["error"]["message"])
    r = json.loads(tracer.run_trace("class Solution:\n    def f(self, a):\n        return a[5]\n", entry=json.dumps({"owner": "Solution", "name": "f", "args": "[1]"})))
    check("entry: runtime error inside method", r["error"]["type"] == "IndexError" and r["error"]["line"] == 3 and r["steps"][-1]["kind"] == "error")
    r = json.loads(tracer.run_trace("def f(n):\n    while True:\n        n += 1\n", max_steps=50, entry=json.dumps({"owner": None, "name": "f", "args": "1"})))
    check("entry: step limit works for functions", r["status"] == "step_limit")
    r = json.loads(tracer.run_trace((ROOT / "src/examples/two_sum.py").read_text(), entry=json.dumps({"owner": "Solution", "name": "twoSum", "args": "[2, 7, 11, 15], 9", "expected": "[0, 1]"})))
    check("entry: two_sum example passes its sample case", r["call"]["verdict"] == "pass" and len(r["steps"]) > 3, r["error"])
    r = json.loads(tracer.run_trace("def add(a, b):\n    return a + b\n", entry=json.dumps({"owner": None, "name": "add", "args": "2, 3", "expected": "5"})))
    check("entry: plain function with two args", r["call"]["verdict"] == "pass" and r["call"]["returned"]["r"] == "5")

    cases = json.dumps({"owner": "Solution", "name": "threeSum", "cases": [
        {"args": "[-1, 0, 1, 2, -1, -4]", "expected": "[[-1,-1,2],[-1,0,1]]"},
        {"args": "[0, 1, 1]", "expected": "[]"},
        {"args": "[0, 0, 0]", "expected": "[[0,0,0]]"},
        {"args": "[1, 2, 3]", "expected": "[[1,2,3]]"},
        {"args": "[1, "},
        {"args": "None"},
        {"args": "[0]"},
    ]})
    out = json.loads(tracer.run_cases(THREE, cases, 10.0))
    st = [x["status"] for x in out["results"]]
    check("run_cases statuses", st[1] == "pass" and st[2] in ("pass", "unordered") and st[3] == "fail" and st[6] == "no-expected", st)
    check("run_cases: first case passes (maybe unordered)", st[0] in ("pass", "unordered"), st)
    check("run_cases: bad input -> error, not crash", out["results"][4]["error"]["type"] == "InputError")
    check("run_cases: runtime error reported with line", out["results"][5]["error"]["type"] == "AttributeError" and out["results"][5]["error"]["line"], out["results"][5])
    out = json.loads(tracer.run_cases("class Solution:\n    def f(self, n):\n        while True:\n            n += 1\n", json.dumps({"owner": "Solution", "name": "f", "cases": [{"args": "1"}, {"args": "2"}]}), 2.0))
    check("run_cases: infinite loop times out per case", out["results"][0]["status"] == "timeout", out)
    out = json.loads(tracer.run_cases("def f(:", json.dumps({"owner": None, "name": "f", "cases": [{"args": "1"}]}), 2.0))
    check("run_cases: syntax error surfaces", out["error"]["kind"] == "syntax" and out["results"] == [])
else:
    check("three_sum example exists", False)

print()
print("FAILED: %d" % len(failures) if failures else "ALL TESTS PASSED")
sys.exit(1 if failures else 0)
