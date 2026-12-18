import type { Step } from '../types'
import { describeChanges, describeLine, describeNext } from '../lib/explain'
import { formatVal } from '../lib/format'

const SNAPSHOT_LABEL = {
  line: 'State before this line runs',
  return: 'State as the function returns',
  error: 'State when the error was raised',
  end: 'State after the program finished',
} as const

/** Render `backticked` bits as <code>. */
function Rich({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`)/g)
  return <>{parts.map((p, i) => (p.startsWith('`') && p.endsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : <span key={i}>{p}</span>))}</>
}

interface Props {
  steps: Step[]
  index: number
  lines: string[]
  playing: boolean
}

export function StepExplanation({ steps, index, lines, playing }: Props) {
  const step = steps[index]
  if (!step) {
    return (
      <div className="card explain explain--empty">
        <h2 className="card-title">What is happening</h2>
        <p className="placeholder">Press <strong>Run</strong>. Each step will be explained here in plain language.</p>
      </div>
    )
  }
  const text = lines[step.line - 1] ?? ''
  const lineLabel = step.kind === 'end' ? 'Last line' : 'Line'
  const changes = describeChanges(steps, index)
  const next = describeNext(steps, index, lines)
  const top = step.frames[step.frames.length - 1]

  let what: string
  if (step.kind === 'return') {
    what = `\`${top.name}\` is finishing and is about to hand back ${step.ret ? `\`${formatVal(step.ret, 60)}\`` : 'a value'} to its caller.`
  } else if (step.kind === 'end') {
    what = 'The last line has run and the program is over. This is the final state, and the output panel shows everything that was printed.'
  } else if (step.kind === 'error') {
    what = 'Python raised an error on this line, so the program stops here. See the error panel for details.'
  } else {
    what = describeLine(text)
  }

  return (
    <div className="card explain" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
      <div className="explain-head">
        <h2 className="card-title">What is happening</h2>
        <span className={`snapshot snapshot--${step.kind}`}>{SNAPSHOT_LABEL[step.kind]}</span>
      </div>
      <p className="explain-line">
        <span className="explain-lineno">{lineLabel} {step.line}</span>
        <code className="explain-code">{text.trim() || '(blank)'}</code>
      </p>
      <p className="explain-what">
        <strong>{step.kind === 'line' ? 'About to run:' : step.kind === 'return' ? 'Returning:' : step.kind === 'end' ? 'Finished:' : 'Failed:'}</strong> <Rich text={what} />
      </p>
      <div className="explain-since">
        <h3>Since the previous step</h3>
        {changes.headline && <p><Rich text={changes.headline} /></p>}
        {changes.items.length > 0 && (
          <ul>{changes.items.map((c, i) => <li key={i}><Rich text={c} /></li>)}</ul>
        )}
      </div>
      {next && <p className="explain-next"><strong>Then:</strong> <Rich text={next} /></p>}
    </div>
  )
}
