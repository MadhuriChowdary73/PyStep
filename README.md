# PyStep

Write or paste Python, press **Run**, and step through the execution line by line. See the call stack, every variable (lists as cells, changed values highlighted), and the `print()` output at each step.

Everything runs in your browser: React + TypeScript + Vite, Monaco Editor, and Pyodide inside a Web Worker. There is no backend.

> **Learning tool, not a secure sandbox.** Code runs client-side in a Web Worker. That does not make it safe to run untrusted code.

## Function-test mode (LeetCode / TUF style)

If your code has a `class Solution` (or top-level functions), PyStep can call it for you instead of running the whole file:

* Tick **Test a function** (it switches on automatically for `class Solution`). Only the called method is traced, using the case you pick.
* Each case has an **Input** (Python arguments, e.g. `[2, 7, 11, 15], 9`) and an optional **Expected** output. **Run & trace case** steps through the selected case; **Run all cases** checks every case at once without recording steps (like a judge's *Submit*).
* **Random case** builds an input from your type hints (`List[int]`, `int`, `str`, `List[List[int]]`, ...). Without hints, type the input yourself.
* Results are *pass*, *same items in a different order* (useful for problems that accept any order, like 3Sum), or *wrong answer*. A mistake in the input is reported separately from a bug in your algorithm.
* The usual LeetCode names (`List`, `Optional`, `deque`, `defaultdict`, `heapq`, `bisect`, `math`, ...) are pre-imported in this mode. Code outside the class runs untraced. `ListNode`/`TreeNode` are not provided, so define them in your code.
* "Practice points" (5 per passing case) are a simple local counter stored in your browser.

## Install and run

Requires Node.js 18+ (developed on Node 22).

```bash
npm install          # also copies the Pyodide runtime into public/pyodide
npm run dev          # http://localhost:5173
```

Production build:

```bash
npm run build        # type-checks, then builds into dist/
npm run preview      # serves dist/ on http://localhost:4173
```

Tracer tests (plain Python 3.10+, no browser):

```bash
npm run test:tracer
```

## Architecture

```
React UI (main thread)                      Web Worker
  App.tsx ── usePyRunner ── PyRunner ──────▶ pyodide.worker.ts
  Monaco editor, controls,   run(code)         loads Pyodide, runs python/tracer.py
  variables / output / errors ◀── one result ─ run_trace(code, maxSteps, timeout) -> JSON
```

* `src/python/tracer.py` runs the program under `sys.settrace`, records a snapshot per executed line, and returns the whole trace as one JSON string (one message to the UI, not one per step).
* `src/lib/runner.ts` owns the worker: one run at a time, hard-kill + replace on timeout/cancel/crash.
* The UI only plays back the recorded trace; nothing is pre-written.

## Tracing approach

* A `line` event is reported **before** the line runs, so each step is labelled *"State before this line runs"*. Extra steps: `return` (a function is about to return a value), `error` (state when an exception was raised) and `end` (state after the program finished, so the last `print()` is visible).
* Each step stores the full call stack (global scope plus every active function), each frame's variables, and how many output chunks exist so far. Output is therefore always consistent when you step backwards.
* Values are serialized into small tagged structures: ints, floats, strings, bools, `None`, lists/tuples/`deque`, sets, dicts, and instances of your own classes (attributes shown). Cycles, very deep nesting, long strings/containers (shown truncated) and objects whose `repr` fails are handled; user `__repr__`/`__len__` are never called on your objects.
* "Changed since the previous step" compares each frame's variables with the previous step (matched by frame id), down to individual list cells and dict entries.
* Pointer markers (`low`, `mid`, `high`, `i`, `j`, ...) under list cells are **guessed from variable names** whose value is a valid index.

## Safeguards

* **Step limit**: 2,000 recorded steps (`src/config.ts`). When reached, the tracer stops the program and returns the steps recorded so far, with an explanation.
* **Timeout**: 10 s. Python checks a soft deadline on every traced event and stops cleanly (partial trace kept). If the worker cannot answer (e.g. `time.sleep(60)`), the main thread terminates it after 3 more seconds and starts a fresh worker. No steps can be kept in that case. **Stop** and **Reset** do the same during a run.
* Output is capped at 100,000 characters; recursion depth is capped at 700 while tracing; imports of non-standard-library modules are reported before running; `input()` raises a friendly `EOFError`.

## Limitations

* Only the Python standard library is available (no numpy etc.).
* Function detection reads single-line `def` signatures with a regex; a multi-line signature needs the input typed by hand.
* Only your code (file `<user>`) is traced, not library internals; comprehensions, lambdas and generator expressions are shown as part of the line that uses them, and generators do not get `return` steps.
* A line that runs many times in one statement (e.g. a one-line comprehension) can appear as repeated steps.
* The step explanations are heuristics based on the line's text plus the real next step; the variable data is exact.
* Code that catches `BaseException`/uses bare `except:` can swallow the step-limit signal; the timeout still applies.
* Editing the code after a run marks the trace as out of date (controls are disabled) until you run again.
* Not tested on Safari/Firefox here; needs a browser with module Web Workers and WebAssembly.
