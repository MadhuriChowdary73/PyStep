<div align="center">

# 🪜 PyStep

### Don't just read code. **Watch it run.**

Write Python, press **Run**, and step through it one line at a time.
See every variable, every list cell and every function call as it happens.

**[▶ Try it live](https://madhurichowdary73.github.io/PyStep/)** · runs 100% in your browser · no sign-up · no server

<!-- Add a screenshot or GIF here: ![PyStep screenshot](docs/screenshot.png) -->

</div>

---

## 🧠 Why visualising works

Reading code is like reading a recipe. Running code is like cooking, but it all happens in one second and you only see the final dish.

Most beginners get stuck because the **middle** is invisible: *what is `mid` right now? Why did the loop run again? Where did that value come from?*

PyStep slows the program down so you can see the middle:

| You normally... | With PyStep you... |
|---|---|
| Guess what a variable holds | **See** its value at every step |
| Add `print()` everywhere | See all variables **without changing your code** |
| Lose track inside recursion | Watch the **call stack** grow and unwind |
| Wonder if your loop is right | Watch `i`, `j`, `low`, `high` **move across the list** |
| Hit a bug and re-read for an hour | Step to the line where it **goes wrong** |

> 💡 **The learning loop:** *predict → step → compare → fix.* Before pressing **Next**, guess what will change. Then check. Every wrong guess teaches you something.

---

## 🎮 How to use it (60 seconds)

```text
1️⃣  Pick an example (or paste your own code)
2️⃣  Press  ▶ RUN
3️⃣  Press  Next ▶  and watch the line, the variables and the output
4️⃣  Press  ◀ Previous  to go back and re-check anything
5️⃣  Press  Play  to watch it like a movie (change the speed)
```

**Keyboard:** `←` `→` step, `Home` jumps to the first step, `Ctrl/Cmd + Enter` runs the code.

---

## 👀 What you see on screen

```text
┌─────────────────────────┐   ┌──────────────────────────────────┐
│  CODE EDITOR            │   │  WHAT IS HAPPENING               │
│  ...                    │   │  "State before this line runs"   │
│▶ mid = (low + high)//2  │   │  Line 10: about to run mid = ... │
│  if items[mid] == x:    │   │  Since the previous step:        │
│  ...                    │   │   `low` changed: 0 → 5           │
├─────────────────────────┤   ├──────────────────────────────────┤
│ First Prev Play Next    │   │  VARIABLES                       │
│ Step 7 of 24  ███░░░░░  │   │  items  [ 2 | 5 | 8 | 12 | 16 ]  │
│                         │   │                  ▲ mid           │
└─────────────────────────┘   │  PRINTED OUTPUT                  │
                              └──────────────────────────────────┘
```

- 🟨 **Yellow line** = the line that is **about to run** (not one that already ran).
- 🟧 **Orange** = a value that **changed** since the previous step.
- 🟩 **Green** = a **new** value.
- 🚩 **Pink flags** under list cells = pointers such as `i`, `j`, `low`, `mid`, `high`. These are guessed from variable names.
- 📚 **Call stack** = one card per active function call (great for recursion).
- 🖨️ **Printed output** is shown separately, and it rewinds when you step backwards.

---

## 🗺️ Learning path (try these in order)

| # | Example | What you will *see* | Concept |
|---|---|---|---|
| 1 | **Binary search** | `low`, `mid`, `high` flags closing in on the target | Divide and conquer |
| 2 | **Bubble sort** | Neighbouring cells swapping and lighting up | Loops inside loops |
| 3 | **Factorial** | The call stack stacking up, then unwinding with return values | Recursion |
| 4 | **Fibonacci (memoized)** | A dictionary filling up, answers being reused | Caching |
| 5 | **Breadth-first search** | A queue and a visited set changing as the graph is explored | Graphs |
| 6 | **Reverse a linked list** | Node objects being re-pointed one at a time | Pointers |
| 7 | **3Sum** and **Two Sum** | Two pointers, and a dict remembering numbers | Interview patterns |
| 8 | **Runtime error demo** | Stepping to the exact line where a crash happens | Debugging |

**Challenge for each example:** before pressing **Next**, say out loud what the next line will change. Then check.

---

## 🧪 LeetCode / TUF style practice

Judges don't run your whole file. They call your function with test cases. PyStep does the same:

1. Write a `class Solution` with your method (like on LeetCode).
2. Tick **Test a function** (it switches on by itself).
3. Add cases: an **input** like `[2, 7, 11, 15], 9` and an optional **expected** output.
4. **Run & trace case** steps through the selected case.
5. **Run all cases** checks every case at once, like *Submit*.
6. **🎲 Random case** makes an input from your type hints (e.g. `nums: List[int]`).

Results are *Passed*, *Same items, different order* (for problems where any order is accepted), or *Wrong answer*. A typo in your test input is reported separately from a bug in your algorithm.

---

## ⚙️ How it works

```mermaid
flowchart LR
    A[Your code in Monaco editor] --> B[Web Worker]
    B --> C[Pyodide: Python in WebAssembly]
    C --> D[Tracer using sys.settrace]
    D -->|one snapshot per line| E[Recorded trace]
    E --> F[React UI: replay forwards and backwards]
```

1. Your code runs inside a **Web Worker**, so the page never freezes.
2. A **tracer** (`src/python/tracer.py`) records a snapshot of the call stack, every variable and the output **before** each line runs.
3. The whole trace comes back in **one message**, and the interface just replays it. Nothing is pre-written, and stepping backwards is simply showing an earlier snapshot.

**Built with:** React · TypeScript · Vite · Monaco Editor · Pyodide

---

## 🛡️ Safety and limits

> ⚠️
