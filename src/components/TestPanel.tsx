import type { CaseResult, CaseStatus } from '../types'
import { entryKey, entrySignature, type EntryPoint } from '../lib/entries'

export interface CaseRow {
  id: number
  args: string
  expected: string
}

const STATUS: Record<CaseStatus, { label: string; cls: string; icon: string }> = {
  pass: { label: 'Passed', cls: 'pass', icon: '✔' },
  unordered: { label: 'Same items, different order', cls: 'warn', icon: '≈' },
  fail: { label: 'Wrong answer', cls: 'fail', icon: '✖' },
  'no-expected': { label: 'Ran (no expected output)', cls: 'neutral', icon: '•' },
  error: { label: 'Error', cls: 'fail', icon: '!' },
  timeout: { label: 'Too slow', cls: 'fail', icon: '⏱' },
  skipped: { label: 'Skipped', cls: 'neutral', icon: '–' },
}

interface Props {
  entries: EntryPoint[]
  entry: EntryPoint
  onEntry: (key: string) => void
  cases: CaseRow[]
  active: number
  onActive: (id: number) => void
  onChange: (rows: CaseRow[]) => void
  results: Map<number, CaseResult>
  busy: boolean
  canRandom: boolean
  onRandom: () => void
  onRunAll: () => void
  note: string | null
}

export function TestPanel(p: Props) {
  const update = (id: number, patch: Partial<CaseRow>) => p.onChange(p.cases.map((c) => (c.id === id ? { ...c, ...patch } : c)))
  const done = [...p.results.values()]
  const passed = done.filter((r) => r.status === 'pass' || r.status === 'unordered').length
  const allGood = p.cases.length > 0 && done.length === p.cases.length && passed === p.cases.length
  return (
    <section className="card tests" aria-label="Test cases">
      <div className="card-head">
        <h2 className="card-title">Test cases</h2>
        {done.length > 0 && (
          <span className={`score ${allGood ? 'score--win' : ''}`} role="status">
            {allGood ? '🎉 ' : ''}{passed}/{p.cases.length} passed
          </span>
        )}
      </div>
      <p className="tests-help">
        Like LeetCode or TUF: PyStep calls <code>{entrySignature(p.entry)}</code> with each case. Pick a case to <strong>trace it step by step</strong> with Run, or press <strong>Run all</strong> to check every case at once.
      </p>
      {p.entries.length > 1 && (
        <label className="example-picker tests-entry">
          <span>Function to test</span>
          <select value={entryKey(p.entry)} onChange={(e) => p.onEntry(e.target.value)}>
            {p.entries.map((e) => <option key={entryKey(e)} value={entryKey(e)}>{entrySignature(e)}</option>)}
          </select>
        </label>
      )}
      <ul className="cases">
        {p.cases.map((c, i) => {
          const r = p.results.get(c.id)
          const st = r ? STATUS[r.status] : null
          return (
            <li key={c.id} className={`case${p.active === c.id ? ' case--active' : ''}`}>
              <div className="case-row">
                <label className="case-pick">
                  <input type="radio" name="active-case" checked={p.active === c.id} onChange={() => p.onActive(c.id)} />
                  <span>Case {i + 1}</span>
                </label>
                <label className="case-field">
                  <span className="sr-only">Input for case {i + 1}</span>
                  <input className="mono-input" value={c.args} placeholder="Input, e.g. [2, 7, 11], 9" spellCheck={false} onChange={(e) => update(c.id, { args: e.target.value })} />
                </label>
                <label className="case-field">
                  <span className="sr-only">Expected output for case {i + 1} (optional)</span>
                  <input className="mono-input" value={c.expected} placeholder="Expected (optional)" spellCheck={false} onChange={(e) => update(c.id, { expected: e.target.value })} />
                </label>
                {st && <span className={`chip-status chip-status--${st.cls}`} title={st.label}><span aria-hidden="true">{st.icon}</span> {st.label}</span>}
                <button type="button" className="icon-btn" aria-label={`Delete case ${i + 1}`} onClick={() => p.onChange(p.cases.filter((x) => x.id !== c.id))}>×</button>
              </div>
              {r && (
                <p className="case-detail">
                  {r.error ? (
                    <><strong>{r.error.type}</strong>{r.error.line ? ` on line ${r.error.line}` : ''}: {r.error.message}</>
                  ) : r.status === 'timeout' ? 'Took too long, so it was stopped.' : (
                    <>Got <code>{r.returned}</code>{r.expected !== null && <> · expected <code>{r.expected}</code></>} · {r.ms} ms</>
                  )}
                  {r.stdout && <> · printed <code>{r.stdout.trim().slice(0, 60)}</code></>}
                </p>
              )}
            </li>
          )
        })}
      </ul>
      {p.note && <p className="note">{p.note}</p>}
      <div className="tests-actions">
        <button type="button" className="btn" onClick={() => p.onChange([...p.cases, { id: Date.now() + Math.random(), args: '', expected: '' }])}>+ Add case</button>
        <button type="button" className="btn" onClick={p.onRandom} disabled={!p.canRandom} title={p.canRandom ? 'Add a random input made from your type hints' : 'Add type hints (e.g. nums: List[int]) to enable random cases'}>🎲 Random case</button>
        <button type="button" className="btn btn--accent" onClick={p.onRunAll} disabled={p.busy || p.cases.length === 0}>▶ Run all cases</button>
      </div>
    </section>
  )
}
