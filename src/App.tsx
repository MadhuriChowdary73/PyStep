import { useCallback, useEffect, useMemo, useState } from 'react'
import { CallResult } from './components/CallResult'
import { CodeEditor, type Highlight } from './components/CodeEditor'
import { Controls } from './components/Controls'
import { IssuePanel } from './components/IssuePanel'
import { OutputPanel } from './components/OutputPanel'
import { StepExplanation } from './components/StepExplanation'
import { TestPanel, type CaseRow } from './components/TestPanel'
import { VariablesPanel } from './components/VariablesPanel'
import { MAX_STEPS, RUN_TIMEOUT_MS } from './config'
import { DEFAULT_EXAMPLE, EXAMPLES } from './examples'
import { usePlayback } from './hooks/usePlayback'
import { usePyRunner } from './hooks/usePyRunner'
import { detectEntries, entryKey, randomArgs } from './lib/entries'
import type { CaseResult, Entry, Issue, RunOutcome, TraceResult } from './types'

const STORAGE_KEY = 'pystep.code.v1'
const normalize = (s: string) => s.replace(/\r\n?/g, '\n')

function loadSavedCode(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved !== null && saved.trim() !== '') return saved
  } catch { /* storage unavailable: fine */ }
  return DEFAULT_EXAMPLE.code
}

interface LastRun { code: string; result: TraceResult }

function issueFromResult(r: TraceResult): Issue | null {
  if (r.status === 'error' && r.error) {
    const e = r.error
    const title = e.kind === 'syntax' ? 'Syntax error' : e.kind === 'import' ? 'Unsupported import' : e.kind === 'input' ? 'Problem with the test input' : 'Runtime error'
    const message =
      e.kind === 'runtime'
        ? `${e.message || e.type}\n\nThe program stopped here. The steps leading up to the error are still available: step through them to see how it happened.`
        : e.message
    return { tone: 'error', title, message, error: e }
  }
  if (r.status === 'step_limit') {
    return {
      tone: 'warning',
      title: `Stopped after ${r.maxSteps.toLocaleString()} steps`,
      message: `Your program was still running, so PyStep stopped recording to keep the page fast. You can step through the ${r.steps.length.toLocaleString()} recorded steps. If this was unexpected, look for a loop that never ends (for example a \`while\` condition that never becomes false), or try smaller input data.`,
    }
  }
  if (r.status === 'timeout') {
    return {
      tone: 'warning',
      title: `Stopped after ${RUN_TIMEOUT_MS / 1000} seconds`,
      message: `Your program ran longer than ${RUN_TIMEOUT_MS / 1000} seconds, so PyStep stopped it. The ${r.steps.length.toLocaleString()} steps recorded so far are available. Try smaller input data or check for an endless loop.`,
    }
  }
  return null
}

function issueFromOutcome(o: Exclude<RunOutcome, { kind: 'result' } | { kind: 'cases' } | { kind: 'busy' }>): Issue {
  switch (o.kind) {
    case 'killed':
      return o.reason === 'timeout'
        ? {
            tone: 'warning',
            title: 'Your program did not respond',
            message: `It was still busy after ${RUN_TIMEOUT_MS / 1000} seconds (for example inside a very long calculation or time.sleep), so the Python worker was stopped and replaced. No steps could be saved. Edit the code and run again once Python has finished reloading.`,
          }
        : { tone: 'info', title: 'Run stopped', message: 'The run was cancelled and Python is reloading. Your code is unchanged.' }
    case 'crash':
      return { tone: 'error', title: 'The Python worker crashed', message: `${o.message}\n\nA fresh worker is starting. Your code is unchanged; try running again in a moment.` }
    case 'not-ready':
      return { tone: 'error', title: 'Python is not ready', message: o.message }
  }
}

const POINTS_KEY = 'pystep.points.v1'
function loadPoints(): number {
  try { return Number(localStorage.getItem(POINTS_KEY)) || 0 } catch { return 0 }
}
let caseCounter = 1
const newCase = (args = '', expected = ''): CaseRow => ({ id: caseCounter++, args, expected })

export function App() {
  const { runner, state } = usePyRunner()
  const [code, setCode] = useState(loadSavedCode)
  const [lastRun, setLastRun] = useState<LastRun | null>(null)
  const [issue, setIssue] = useState<Issue | null>(null)

  // Function-test mode (LeetCode style)
  const entries = useMemo(() => detectEntries(code), [code])
  const [modeTouched, setModeTouched] = useState(false)
  const [modeOn, setModeOn] = useState(false)
  const [entryChoice, setEntryChoice] = useState('')
  const [cases, setCases] = useState<CaseRow[]>([])
  const [activeCase, setActiveCase] = useState<number | null>(null)
  const [report, setReport] = useState<{ code: string; rows: CaseRow[]; results: CaseResult[] } | null>(null)
  const [points, setPoints] = useState(loadPoints)
  const entry = entries.find((e) => entryKey(e) === entryChoice) ?? entries[0] ?? null
  const hasSolution = entries.some((e) => e.owner !== null)
  const testMode = entry !== null && (modeTouched ? modeOn : hasSolution)

  const stale = lastRun !== null && normalize(lastRun.code) !== normalize(code)
  const steps = useMemo(() => (lastRun && !stale ? lastRun.result.steps : []), [lastRun, stale])
  const pb = usePlayback(steps.length)
  const index = Math.min(pb.index, Math.max(steps.length - 1, 0))
  const step = steps[index] ?? null
  const prevStep = index > 0 ? steps[index - 1] : null
  const lines = useMemo(() => normalize(code).split('\n'), [code])
  const running = state.phase === 'running'

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, code) } catch { /* ignore */ }
  }, [code])

  const handleRun = useCallback(async () => {
    if (state.phase === 'failed') { runner.retry(); return }
    if (state.phase !== 'ready') return
    if (code.trim() === '') {
      setLastRun(null)
      pb.restart()
      setIssue({ tone: 'info', title: 'The editor is empty', message: 'Write or paste some Python code, or pick an example from the list, then press Run.' })
      return
    }
    let entryArg: Entry | null = null
    if (testMode && entry) {
      const row = cases.find((c) => c.id === activeCase) ?? cases[0]
      if (!row) {
        setIssue({ tone: 'info', title: 'Add a test case first', message: 'Function-test mode calls your function with a test case. Use "+ Add case" or "Random case" below the editor.' })
        return
      }
      entryArg = { owner: entry.owner, name: entry.name, args: row.args, expected: row.expected }
    }
    setIssue(null)
    const submitted = code
    const outcome = await runner.run(submitted, entryArg)
    if (outcome.kind === 'busy') return
    pb.restart()
    if (outcome.kind === 'result') {
      setLastRun({ code: submitted, result: outcome.result })
      setIssue(issueFromResult(outcome.result))
      const v = outcome.result.call?.verdict
      if (v === 'pass' || v === 'unordered') addPoints(5)
    } else if (outcome.kind === 'cases') {
      return
    } else {
      setLastRun(null)
      setIssue(issueFromOutcome(outcome))
    }
  }, [state.phase, runner, code, pb, testMode, entry, cases, activeCase])

  const addPoints = (n: number) => {
    setPoints((p) => {
      const next = p + n
      try { localStorage.setItem(POINTS_KEY, String(next)) } catch { /* ignore */ }
      return next
    })
  }

  const handleRunAll = useCallback(async () => {
    if (state.phase !== 'ready' || !entry) return
    setIssue(null)
    const submitted = code
    const rows = cases
    const outcome = await runner.runCases(submitted, entry.owner, entry.name, rows.map((c) => ({ args: c.args, expected: c.expected })))
    if (outcome.kind === 'busy') return
    if (outcome.kind === 'cases') {
      if (outcome.report.error) {
        setReport(null)
        const e = outcome.report.error
        setIssue({ tone: 'error', title: e.kind === 'syntax' ? 'Syntax error' : e.kind === 'import' ? 'Unsupported import' : 'Error', message: e.message, error: e })
        return
      }
      setReport({ code: submitted, rows, results: outcome.report.results })
      const ok = outcome.report.results.filter((r) => r.status === 'pass' || r.status === 'unordered').length
      if (ok > 0) addPoints(ok * 5)
    } else if (outcome.kind !== 'result') {
      setIssue(issueFromOutcome(outcome))
    }
  }, [state.phase, entry, code, cases, runner])

  const handleReset = useCallback(() => {
    if (running) runner.cancel()
    setLastRun(null)
    setIssue(null)
    pb.restart()
  }, [running, runner, pb])

  const loadExample = (id: string) => {
    const ex = EXAMPLES.find((e) => e.id === id)
    if (!ex) return
    if (running) runner.cancel()
    setCode(ex.code)
    setLastRun(null)
    setIssue(null)
    setReport(null)
    setModeTouched(false)
    setEntryChoice('')
    const rows = (ex.cases ?? []).map((c) => newCase(c.args, c.expected))
    setCases(rows)
    setActiveCase(rows[0]?.id ?? null)
    pb.restart()
  }

  // Keyboard shortcuts for stepping (not while typing in the editor or a form control).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.closest('.monaco-editor') || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return
      if (steps.length === 0) return
      if (e.key === 'ArrowRight') { e.preventDefault(); pb.next() }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); pb.prev() }
      else if (e.key === 'Home') { e.preventDefault(); pb.first() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [steps.length, pb])

  // Function-test mode needs at least one case: start with a random one when possible.
  useEffect(() => {
    if (!testMode || !entry || cases.length > 0) return
    const row = newCase(randomArgs(entry.params) ?? '')
    setCases([row])
    setActiveCase(row.id)
  }, [testMode, entry, cases.length])

  const addRandomCase = () => {
    if (!entry) return
    const a = randomArgs(entry.params)
    if (a === null) return
    const row = newCase(a)
    setCases((c) => [...c, row])
    setActiveCase(row.id)
  }

  const caseResults = useMemo(() => {
    const map = new Map<number, CaseResult>()
    if (!report || normalize(report.code) !== normalize(code)) return map
    report.rows.forEach((row, i) => {
      const now = cases.find((c) => c.id === row.id)
      if (now && now.args === row.args && now.expected === row.expected && report.results[i]) map.set(row.id, report.results[i])
    })
    return map
  }, [report, cases, code])

  const result = lastRun?.result ?? null
  const hasSteps = steps.length > 0
  let highlight: Highlight = null
  if (!stale) {
    if (step && step.kind !== 'end') highlight = { line: step.line, kind: step.kind }
    else if (result?.error && result.error.line && result.error.kind !== 'runtime') highlight = { line: result.error.line, kind: 'syntax' }
  }

  const activeExample = EXAMPLES.find((e) => normalize(e.code) === normalize(code))
  const loading = state.phase === 'loading'
  const runLabel = state.phase === 'failed' ? 'Retry loading Python' : loading ? 'Loading Python…' : running ? 'Running…' : 'Run'

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 32 32" width="40" height="40" aria-hidden="true">
            <rect width="32" height="32" rx="9" fill="currentColor" />
            <path d="M8 21h5v-5h5v-5h6" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div>
            <h1>PyStep</h1>
            <p className="tagline">See your Python run, one step at a time.</p>
          </div>
        </div>
        <p className="points" title="5 points for every passing test case. Stored only in this browser.">⭐ {points} practice points</p>
        <ol className="howto" aria-label="How to use PyStep">
          <li><span className="howto-n">1</span><span>Write or paste Python, or load an example.</span></li>
          <li><span className="howto-n">2</span><span>Press <strong>Run</strong> to record every step.</span></li>
          <li><span className="howto-n">3</span><span>Step through with <strong>Next</strong> / <strong>Previous</strong>, or press <strong>Play</strong>.</span></li>
        </ol>
      </header>

      <p className="safety" role="note">
        <strong>Learning tool, not a secure sandbox.</strong> Your code runs only in this browser tab (in a Web Worker); nothing is sent to a server.
        That does not make it safe to run code you do not trust, so only run code you understand.
        Limits: {MAX_STEPS.toLocaleString()} steps and {RUN_TIMEOUT_MS / 1000} seconds per run. Only the Python standard library is available.
      </p>

      <main className="layout">
        <div className="col col--code">
          <section className="card editor-card" aria-label="Code">
            <div className="toolbar">
              <label className="example-picker">
                <span>Example</span>
                <select value={activeExample?.id ?? ''} onChange={(e) => loadExample(e.target.value)} aria-describedby="example-blurb">
                  <option value="" disabled>Your own code</option>
                  {EXAMPLES.map((ex) => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
                </select>
              </label>
              <div className="toolbar-actions">
                {running && <button type="button" className="btn" onClick={() => runner.cancel()}>Stop</button>}
                <button
                  type="button"
                  className="btn btn--run"
                  onClick={handleRun}
                  disabled={loading || running}
                  aria-busy={loading || running}
                  title="Run the code and record every step (Ctrl/Cmd+Enter)"
                  aria-keyshortcuts="Control+Enter Meta+Enter"
                >
                  {(loading || running) ? <span className="spinner" aria-hidden="true" /> : <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor" /></svg>}
                  {testMode && runLabel === 'Run' ? 'Run & trace case' : runLabel}
                </button>
              </div>
            </div>
            <p id="example-blurb" className="blurb">
              {activeExample ? activeExample.blurb : 'Editing your own code. Ctrl/Cmd+Enter runs it.'}
            </p>
            <CodeEditor value={code} onChange={setCode} onRun={handleRun} highlight={highlight} readOnly={running} />
            <p className="status" role="status">
              {loading && 'Loading Python in the background… the first load can take a few seconds.'}
              {running && 'Running your code…'}
              {state.phase === 'ready' && !lastRun && !issue && 'Python is ready.'}
              {state.phase === 'ready' && lastRun && !stale && result && `Recorded ${result.steps.length.toLocaleString()} step${result.steps.length === 1 ? '' : 's'} in ${result.elapsedMs} ms.`}
            </p>
          </section>

          {entries.length > 0 && (
            <label className="mode-toggle">
              <input type="checkbox" checked={testMode} onChange={(e) => { setModeTouched(true); setModeOn(e.target.checked) }} />
              <span><strong>Test a function</strong> (LeetCode / TUF style): call it with test cases instead of running the whole file</span>
            </label>
          )}
          {testMode && entry && (
            <TestPanel
              entries={entries}
              entry={entry}
              onEntry={setEntryChoice}
              cases={cases}
              active={activeCase ?? cases[0]?.id ?? -1}
              onActive={setActiveCase}
              onChange={setCases}
              results={caseResults}
              busy={state.phase !== 'ready'}
              canRandom={randomArgs(entry.params) !== null}
              onRandom={addRandomCase}
              onRunAll={handleRunAll}
              note={randomArgs(entry.params) === null ? 'Random cases need type hints on the parameters, for example nums: List[int].' : null}
            />
          )}

          <Controls
            total={steps.length}
            index={index}
            playing={pb.playing}
            disabled={running || stale}
            canReset={running || lastRun !== null || issue !== null}
            speedIdx={pb.speedIdx}
            onFirst={pb.first}
            onPrev={pb.prev}
            onNext={pb.next}
            onToggle={pb.toggle}
            onReset={handleReset}
            onScrub={pb.scrub}
            onSpeed={pb.setSpeedIdx}
          />

          {stale && (
            <p className="stale" role="status">
              You changed the code after the last run, so the steps no longer match it.{' '}
              <button type="button" className="link-btn" onClick={handleRun} disabled={state.phase !== 'ready'}>Run again</button> to refresh.
            </p>
          )}

          {state.phase === 'failed' && (
            <IssuePanel
              issue={{ tone: 'error', title: 'Python could not start', message: state.message || 'Unknown error while loading Pyodide.' }}
              onDismiss={() => undefined}
              actions={[{ label: 'Try again', onClick: () => runner.retry() }]}
            />
          )}
          {issue && <IssuePanel issue={issue} onDismiss={() => setIssue(null)} />}
        </div>

        <div className={`col col--state${stale ? ' is-stale' : ''}`}>
          {result?.call && step && index === steps.length - 1 && <CallResult call={result.call} />}
          <StepExplanation steps={steps} index={index} lines={lines} playing={pb.playing} />
          <section className="card vars-card" aria-label="Program state">
            <div className="card-head">
              <h2 className="card-title">Variables</h2>
              <span className="legend" aria-hidden="true"><i className="swatch swatch--new" /> new <i className="swatch swatch--changed" /> changed</span>
            </div>
            <VariablesPanel step={step} prevStep={prevStep} />
          </section>
          <OutputPanel chunks={result?.output ?? []} step={step} prevStep={prevStep} truncated={result?.outputTruncated ?? false} hasTrace={hasSteps} />
        </div>
      </main>

      <footer className="app-footer">
        <p>
          Tip: the editor keeps Tab for indenting; press Ctrl+M (Ctrl+Shift+M on Mac) to let Tab move focus away. Outside the editor, use ← → and Home to step.
          Snapshots show the state <em>before</em> the highlighted line runs.
        </p>
      </footer>
    </div>
  )
}
