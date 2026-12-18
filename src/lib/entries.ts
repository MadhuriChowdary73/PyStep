/** Finding the function to test (LeetCode style: `class Solution` + method) and making sample inputs. */

export interface Param {
  name: string
  type: string
}

export interface EntryPoint {
  /** Class name for methods ("Solution"), null for plain functions. */
  owner: string | null
  name: string
  params: Param[]
}

export const entryKey = (e: EntryPoint) => `${e.owner ?? ''}.${e.name}`

export const entrySignature = (e: EntryPoint) =>
  `${e.owner ? e.owner + '.' : ''}${e.name}(${e.params.map((p) => (p.type ? `${p.name}: ${p.type}` : p.name)).join(', ')})`

function splitTopLevel(text: string): string[] {
  const parts: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of text) {
    if ('([{'.includes(ch)) depth++
    if (')]}'.includes(ch)) depth--
    if (ch === ',' && depth === 0) {
      parts.push(cur)
      cur = ''
    } else cur += ch
  }
  if (cur.trim()) parts.push(cur)
  return parts.map((p) => p.trim()).filter(Boolean)
}

function parseParams(text: string, skipSelf: boolean): Param[] {
  const out: Param[] = []
  for (const raw of splitTopLevel(text)) {
    if (raw.startsWith('*') || raw === '/') continue
    const noDefault = splitTopLevel(raw.replace(/=/g, ',__EQ__,'))[0] ?? raw
    const [name, ...rest] = noDefault.split(':')
    const n = name.trim()
    if (!/^[A-Za-z_]\w*$/.test(n)) continue
    if (skipSelf && out.length === 0 && n === 'self') continue
    out.push({ name: n, type: rest.join(':').trim() })
  }
  return out
}

/** Methods of `class Solution` and top-level functions (single-line signatures). */
export function detectEntries(code: string): EntryPoint[] {
  const lines = code.replace(/\r\n?/g, '\n').split('\n')
  const entries: EntryPoint[] = []
  let owner: string | null = null
  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    const top = /^(\S)/.test(line)
    if (top) {
      const cls = line.match(/^class\s+(\w+)/)
      owner = cls ? (cls[1] === 'Solution' ? 'Solution' : null) : null
      const fn = line.match(/^def\s+([A-Za-z]\w*)\s*\((.*)\)\s*(?:->.*)?:\s*$/)
      if (fn) entries.push({ owner: null, name: fn[1], params: parseParams(fn[2], false) })
    } else if (owner) {
      const m = line.match(/^\s+def\s+([A-Za-z]\w*)\s*\(\s*self\s*(?:,\s*(.*))?\)\s*(?:->.*)?:\s*$/)
      if (m) entries.push({ owner, name: m[1], params: parseParams(m[2] ?? '', false) })
    }
  }
  // Solution methods first (that is what a judge calls).
  return entries.sort((a, b) => Number(b.owner !== null) - Number(a.owner !== null))
}

const rnd = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1))

function gen(type: string, depth = 0): string | null {
  const t = type.replace(/\s+/g, '')
  if (/^int$/i.test(t)) return String(rnd(-9, 15))
  if (/^float$/i.test(t)) return (Math.round(Math.random() * 200 - 50) / 10).toFixed(1)
  if (/^bool$/i.test(t)) return Math.random() < 0.5 ? 'True' : 'False'
  if (/^str$/i.test(t)) return JSON.stringify(Array.from({ length: rnd(3, 8) }, () => 'abcde'[rnd(0, 4)]).join(''))
  const m = t.match(/^(?:list|List|Sequence)\[(.+)\]$/)
  if (m && depth < 2) {
    const n = depth === 0 ? rnd(3, 7) : rnd(2, 3)
    const items: string[] = []
    for (let i = 0; i < n; i++) {
      const v = gen(m[1], depth + 1)
      if (v === null) return null
      items.push(v)
    }
    return `[${items.join(', ')}]`
  }
  return null
}

/** Random arguments from type hints, e.g. "[3, -1, 4, 0], 7". Null if a hint is missing or unsupported. */
export function randomArgs(params: Param[]): string | null {
  const out: string[] = []
  for (const p of params) {
    if (!p.type) return null
    const v = gen(p.type)
    if (v === null) return null
    out.push(v)
  }
  return out.join(', ')
}
