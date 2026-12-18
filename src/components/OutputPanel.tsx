import type { Step } from '../types'

interface Props {
  chunks: string[]
  step: Step | null
  prevStep: Step | null
  truncated: boolean
  hasTrace: boolean
}

/** print() output up to the current step, with the text added since the previous step marked. */
export function OutputPanel({ chunks, step, prevStep, truncated, hasTrace }: Props) {
  const upTo = step ? step.out : 0
  const before = prevStep ? prevStep.out : 0
  const old = chunks.slice(0, Math.min(before, upTo)).join('')
  const added = chunks.slice(Math.min(before, upTo), upTo).join('')
  const empty = old === '' && added === ''
  const atEnd = step !== null && upTo === chunks.length
  return (
    <div className="card output">
      <h2 className="card-title">Printed output</h2>
      <pre className="output-body" tabIndex={0} aria-label="Printed output so far">
        {empty ? <span className="placeholder">{hasTrace ? 'Nothing printed yet at this step.' : 'Output from print() appears here.'}</span> : (
          <>
            {old}
            {added && <mark className="output-new">{added}</mark>}
          </>
        )}
      </pre>
      {truncated && atEnd && <p className="note">Output was cut off at the size limit.</p>}
    </div>
  )
}
