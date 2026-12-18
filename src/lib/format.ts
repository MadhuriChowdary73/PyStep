import type { Val } from '../types'

export const isPrimitive = (v: Val) =>
  v.t === 'int' || v.t === 'float' || v.t === 'complex' || v.t === 'bool' || v.t === 'none' || v.t === 'str' || v.t === 'bytes'

export const isCallableLike = (v: Val) => v.t === 'func' || v.t === 'class' || v.t === 'module'

export function sameVal(a: Val | undefined | null, b: Val | undefined | null): boolean {
  if (!a || !b) return a === b
  return JSON.stringify(a) === JSON.stringify(b)
}

export function typeLabel(v: Val): string {
  switch (v.t) {
    case 'none': return 'NoneType'
    case 'list': case 'tuple': case 'set': case 'frozenset': case 'dict': return v.ty
    case 'obj': case 'ref': case 'other': return v.ty
    case 'func': return 'function'
    default: return v.t
  }
}

export function truncate(text: string, max: number) {
  return text.length > max ? text.slice(0, max - 1) + '…' : text
}

/** Python-like readable text for a value, shortened to `max` characters. */
export function formatVal(v: Val, max = 80): string {
  return truncate(fmt(v), max)
}

function fmt(v: Val): string {
  switch (v.t) {
    case 'int': case 'float': case 'complex': case 'bool': case 'none': case 'str': case 'bytes':
      return v.r
    case 'func': return `<function ${v.r}>`
    case 'class': return `<class ${v.r}>`
    case 'module': return `<module ${v.r}>`
    case 'ref': case 'other': return v.r
    case 'list': case 'tuple': case 'set': case 'frozenset': {
      const body = v.items.map(fmt).join(', ')
      const more = v.n > v.items.length ? `, … (${v.n} items)` : ''
      if (v.t === 'tuple') return `(${body}${v.items.length === 1 && !more ? ',' : ''}${more})`
      if (v.t === 'list') return v.ty === 'list' ? `[${body}${more}]` : `${v.ty}([${body}${more}])`
      if (v.items.length === 0) return `${v.t}()`
      return `{${body}${more}}`
    }
    case 'dict': {
      const body = v.items.map(([k, val]) => `${fmt(k)}: ${fmt(val)}`).join(', ')
      return `{${body}${v.n > v.items.length ? `, … (${v.n} items)` : ''}}`
    }
    case 'obj':
      return `${v.ty}(${v.attrs.map(([k, val]) => `${k}=${fmt(val)}`).join(', ')})`
  }
}

/** Names that usually hold list positions (used to draw pointer markers under list cells). */
const POINTER_NAME =
  /^(i|j|k|l|r|p|q|lo|hi|low|high|mid|left|right|start|end|idx|index|ptr|pos|pivot|cur|curr|current|slow|fast|head|tail|min_idx|max_idx|i\d|j\d|idx\d|\w+_(idx|index|ptr|pos|i|j))$/
export const looksLikePointer = (name: string) => POINTER_NAME.test(name)
