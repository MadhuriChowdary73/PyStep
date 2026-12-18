import type { CallInfo } from '../types'
import { formatVal } from '../lib/format'

/** Shown on the last step of a function test: what came back, and whether it matches the expected output. */
export function CallResult({ call }: { call: CallInfo }) {
  const v = call.verdict
  const badge =
    v === 'pass' ? { cls: 'pass', text: '✔ Matches the expected output' }
    : v === 'unordered' ? { cls: 'warn', text: '≈ Same items, different order (fine if order does not matter)' }
    : v === 'fail' ? { cls: 'fail', text: '✖ Does not match the expected output' }
    : { cls: 'neutral', text: 'No expected output given' }
  return (
    <section className="card result" aria-label="Function result">
      <div className="card-head">
        <h2 className="card-title">Result of the call</h2>
        <span className={`chip-status chip-status--${badge.cls}`}>{badge.text}</span>
      </div>
      <p>Returned <code>{formatVal(call.returned, 300)}</code>{call.expected && <> · expected <code>{formatVal(call.expected, 300)}</code></>}</p>
    </section>
  )
}
