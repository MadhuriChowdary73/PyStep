import type { Frame, Step, Val } from '../types'
import { isCallableLike, isPrimitive, looksLikePointer, sameVal, typeLabel } from '../lib/format'
import { ReadableValue, ValueView } from './ValueView'

function frameTitle(f: Frame) {
  return f.name === '<module>' ? 'Global scope' : `${f.name}()`
}

function pointerMarkers(vars: [string, Val][]): Map<number, string[]> {
  const map = new Map<number, string[]>()
  for (const [name, v] of vars) {
    if (v.t !== 'int' || !looksLikePointer(name)) continue
    const idx = Number(v.r)
    if (!Number.isInteger(idx) || idx < 0) continue
    map.set(idx, [...(map.get(idx) ?? []), name])
  }
  return map
}

export function VariablesPanel({ step, prevStep }: { step: Step | null; prevStep: Step | null }) {
  if (!step) {
    return <p className="placeholder">Run your code to see variables here. Each step shows every variable in scope.</p>
  }
  const frames = [...step.frames].reverse() // innermost first
  return (
    <div className="frames">
      {step.dropped ? <p className="note">{step.dropped} outer call(s) hidden to keep the view small.</p> : null}
      {frames.map((frame, idx) => (
        <FrameCard
          key={frame.id}
          frame={frame}
          before={prevStep?.frames.find((f) => f.id === frame.id)}
          hasPrev={prevStep !== null}
          current={idx === 0}
          depth={frame.name === '<module>' ? 0 : step.frames.indexOf(frame)}
        />
      ))}
    </div>
  )
}

function FrameCard({ frame, before, hasPrev, current, depth }: { frame: Frame; before: Frame | undefined; hasPrev: boolean; current: boolean; depth: number }) {
  const defs = frame.vars.filter(([, v]) => isCallableLike(v))
  const vars = frame.vars.filter(([, v]) => !isCallableLike(v))
  const markers = pointerMarkers(vars)
  const prevMap = new Map<string, Val>(before ? before.vars : [])
  return (
    <section className={`frame${current ? ' frame--current' : ''}`} aria-label={`${frameTitle(frame)}${current ? ' (current)' : ''}`}>
      <header className="frame-head">
        <h3>{frameTitle(frame)}</h3>
        {current && <span className="badge badge--current">current</span>}
        {frame.name !== '<module>' && !current && <span className="frame-meta">paused at line {frame.line}</span>}
        {frame.name !== '<module>' && depth > 0 && <span className="frame-meta">depth {depth}</span>}
      </header>
      {vars.length === 0 && defs.length === 0 && <p className="placeholder placeholder--tight">No variables yet.</p>}
      <dl className="vars">
        {vars.map(([name, v]) => {
          const old = prevMap.get(name)
          // When the frame is new there is nothing to compare with: every variable is "new".
          const state = !hasPrev ? '' : !before ? 'new' : !old ? 'new' : sameVal(old, v) ? '' : 'changed'
          const flatList = (v.t === 'list' || v.t === 'tuple') && v.items.every(isPrimitive)
          return (
            <div key={name} className={`var${state ? ` var--${state}` : ''}`}>
              <dt className="var-name">
                <span>{name}</span>
                <span className="var-type">{typeLabel(v)}</span>
                {state && <span className={`badge badge--${state}`}>{state}</span>}
              </dt>
              <dd className="var-value">
                <ValueView v={v} prev={before && hasPrev ? (old ?? null) : undefined} markers={flatList ? markers : undefined} />
                <ReadableValue v={v} />
              </dd>
            </div>
          )
        })}
      </dl>
      {defs.length > 0 && (
        <p className="defs">
          <span>Defined here: </span>
          {defs.map(([name, v]) => <code key={name} className="def">{v.t === 'func' ? `${name}()` : name}</code>)}
        </p>
      )}
      {frame.varsTruncated && <p className="note">Only the first variables are shown.</p>}
    </section>
  )
}
