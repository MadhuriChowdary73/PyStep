import type { ReactNode } from 'react'
import type { Val } from '../types'
import { formatVal, isPrimitive } from '../lib/format'
import { sameVal } from '../lib/format'

/** prev: undefined = no comparison; null = the thing did not exist before (new); Val = compare. */
type Prev = Val | null | undefined

const stateClass = (v: Val, prev: Prev) =>
  prev === undefined ? '' : prev === null ? ' is-new' : sameVal(v, prev) ? '' : ' is-changed'

interface Props {
  v: Val
  prev?: Prev
  /** index -> pointer names (e.g. low, mid, high) for flat lists */
  markers?: Map<number, string[]>
  depth?: number
}

export function ValueView({ v, prev, markers, depth = 0 }: Props) {
  switch (v.t) {
    case 'int': case 'float': case 'complex': case 'bool': case 'none': case 'str': case 'bytes':
      return <span className={`prim prim--${v.t}${stateClass(v, prev)}`}>{v.r}</span>
    case 'func': case 'class': case 'module':
      return <span className="prim prim--func">{v.t === 'func' ? 'ƒ ' : v.t === 'class' ? 'class ' : ''}{v.r}</span>
    case 'ref': case 'other':
      return <span className="prim prim--other" title={v.ty}>{v.r}</span>
    case 'list': case 'tuple':
      return <CellRow v={v} prev={prev} markers={markers} depth={depth} />
    case 'set': case 'frozenset':
      return <SetView v={v} prev={prev} depth={depth} />
    case 'dict':
      return <DictView v={v} prev={prev} depth={depth} />
    case 'obj':
      return <ObjView v={v} prev={prev} depth={depth} />
  }
}

function prevItems(prev: Prev): Val[] | null {
  if (!prev) return null
  return prev.t === 'list' || prev.t === 'tuple' || prev.t === 'set' || prev.t === 'frozenset' ? prev.items : null
}

function CellRow({ v, prev, markers, depth }: { v: Extract<Val, { t: 'list' | 'tuple' }>; prev: Prev; markers?: Map<number, string[]>; depth: number }) {
  const before = prevItems(prev)
  const hidden = v.n - v.items.length
  const flat = v.items.every(isPrimitive)
  if (v.items.length === 0) return <span className="empty">empty {v.ty}</span>
  return (
    <ol className={`cells${flat ? '' : ' cells--nested'}${v.t === 'tuple' ? ' cells--tuple' : ''}`} aria-label={`${v.ty} with ${v.n} item${v.n === 1 ? '' : 's'}`}>
      {v.items.map((item, i) => {
        let p: Prev
        if (prev === undefined) p = undefined
        else if (!before) p = undefined
        else p = i < before.length ? before[i] : null
        const cellState = p === undefined ? '' : p === null ? ' is-new' : sameVal(item, p) ? '' : ' is-changed'
        const marks = markers?.get(i)
        return (
          <li key={i} className={`cell${isPrimitive(item) ? '' : ' cell--container'}${cellState}`}>
            <span className="cell-value">
              <ValueView v={item} prev={isPrimitive(item) ? undefined : p} depth={depth + 1} />
            </span>
            <span className="cell-index" aria-label={`index ${i}`}>{i}</span>
            {marks && marks.length > 0 && (
              <span className="cell-markers">
                {marks.map((m) => <span className="marker" key={m}>{m}</span>)}
              </span>
            )}
            {cellState && <span className="sr-only">{cellState === ' is-new' ? ' (new)' : ' (changed)'}</span>}
          </li>
        )
      })}
      {hidden > 0 && <li className="cell cell--more">+{hidden} more</li>}
    </ol>
  )
}

function SetView({ v, prev, depth }: { v: Extract<Val, { t: 'set' | 'frozenset' }>; prev: Prev; depth: number }) {
  const before = prevItems(prev)
  const beforeKeys = before ? new Set(before.map((x) => JSON.stringify(x))) : null
  if (v.items.length === 0) return <span className="empty">empty {v.t}</span>
  return (
    <ul className="chips" aria-label={`${v.t} with ${v.n} items`}>
      {v.items.map((item, i) => {
        const isNew = beforeKeys ? !beforeKeys.has(JSON.stringify(item)) : false
        return (
          <li key={i} className={`chip${isNew ? ' is-new' : ''}`}>
            <ValueView v={item} depth={depth + 1} />
            {isNew && <span className="sr-only"> (new)</span>}
          </li>
        )
      })}
      {v.n > v.items.length && <li className="chip chip--more">+{v.n - v.items.length} more</li>}
    </ul>
  )
}

function DictView({ v, prev, depth }: { v: Extract<Val, { t: 'dict' }>; prev: Prev; depth: number }) {
  const before = prev && prev.t === 'dict' ? new Map(prev.items.map(([k, val]) => [JSON.stringify(k), val])) : null
  if (v.items.length === 0) return <span className="empty">empty {v.ty}</span>
  return (
    <table className="kv" aria-label={`${v.ty} with ${v.n} entries`}>
      <tbody>
        {v.items.map(([k, val], i) => {
          const old = before ? before.get(JSON.stringify(k)) : undefined
          const state = !before ? '' : old === undefined ? ' is-new' : sameVal(val, old) ? '' : ' is-changed'
          return (
            <tr key={i} className={`kv-row${state}`}>
              <th scope="row" className="kv-key"><ValueView v={k} depth={depth + 1} /></th>
              <td className="kv-val">
                <ValueView v={val} prev={before ? (old === undefined ? null : old) : undefined} depth={depth + 1} />
                {state && <span className="sr-only">{state === ' is-new' ? ' (new)' : ' (changed)'}</span>}
              </td>
            </tr>
          )
        })}
        {v.n > v.items.length && (
          <tr><td colSpan={2} className="kv-more">+{v.n - v.items.length} more entries</td></tr>
        )}
      </tbody>
    </table>
  )
}

function ObjView({ v, prev, depth }: { v: Extract<Val, { t: 'obj' }>; prev: Prev; depth: number }) {
  const before = prev && prev.t === 'obj' ? new Map(prev.attrs) : null
  return (
    <div className="obj">
      <div className="obj-type">{v.ty}</div>
      {v.attrs.length === 0 ? (
        <span className="empty">no attributes</span>
      ) : (
        <table className="kv">
          <tbody>
            {v.attrs.map(([name, val]) => {
              const old = before ? before.get(name) : undefined
              const state = !before ? '' : old === undefined ? ' is-new' : sameVal(val, old) ? '' : ' is-changed'
              return (
                <tr key={name} className={`kv-row${state}`}>
                  <th scope="row" className="kv-key kv-key--attr">.{name}</th>
                  <td className="kv-val">
                    <ValueView v={val} prev={before ? (old === undefined ? null : old) : undefined} depth={depth + 1} />
                    {state && <span className="sr-only">{state === ' is-new' ? ' (new)' : ' (changed)'}</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

/** Readable one-line text form, shown under containers. */
export function ReadableValue({ v }: { v: Val }): ReactNode {
  if (isPrimitive(v)) return null
  return <code className="readable" title={formatVal(v, 2000)}>{formatVal(v, 140)}</code>
}
