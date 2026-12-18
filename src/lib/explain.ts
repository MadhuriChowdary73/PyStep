import type { Frame, Step, Val } from '../types'
import { formatVal, sameVal } from './format'

/** Plain-language description of what a source line does. Heuristic, based on the line's text. */
export function describeLine(raw: string | undefined): string {
  const t = (raw ?? '').trim()
  if (!t) return 'This line is blank or only a comment.'
  const code = (re: RegExp) => t.match(re)
  let m: RegExpMatchArray | null

  if ((m = code(/^(?:async\s+)?def\s+(\w+)\s*\(/))) return `Defines the function \`${m[1]}\`. Its body does not run until the function is called.`
  if ((m = code(/^class\s+(\w+)/))) return `Defines the class \`${m[1]}\`.`
  if ((m = code(/^for\s+(.+?)\s+in\s+(.+):$/))) return `Takes the next item from \`${m[2]}\` and stores it in \`${m[1]}\`. When there are no items left, the loop ends.`
  if ((m = code(/^while\s+(.+):$/))) return `Checks the condition \`${m[1]}\`. If it is true the loop body runs again; if it is false the loop ends.`
  if ((m = code(/^if\s+(.+):$/))) return `Checks the condition \`${m[1]}\`. If it is true, the indented block below runs.`
  if ((m = code(/^elif\s+(.+):$/))) return `Only reached because the earlier conditions were false. Checks \`${m[1]}\`.`
  if (/^else\s*:$/.test(t)) return 'Only reached because the earlier conditions were false; the block below runs.'
  if ((m = code(/^return\b\s*(.*)$/))) return m[1] ? `Works out \`${m[1]}\` and hands it back to the caller, ending this function.` : 'Ends this function and returns None to the caller.'
  if (/^break\b/.test(t)) return 'Leaves the nearest loop immediately.'
  if (/^continue\b/.test(t)) return 'Skips the rest of this loop pass and jumps to the next one.'
  if (/^pass\b/.test(t)) return 'Does nothing (a placeholder).'
  if ((m = code(/^(?:from\s+\S+\s+)?import\s+(.+)$/))) return `Makes \`${m[1]}\` available to the program.`
  if (/^try\s*:$/.test(t)) return 'Starts a block whose errors can be caught by the `except` below.'
  if ((m = code(/^except\b(.*):$/))) return 'Runs because an error was raised in the `try` block.'
  if ((m = code(/^raise\b\s*(.*)$/))) return `Raises an error${m[1] ? ` (\`${m[1]}\`)` : ''}, which stops normal execution.`
  if ((m = code(/^assert\s+(.+)$/))) return `Checks that \`${m[1]}\` is true; raises an AssertionError if not.`
  if ((m = code(/^del\s+(.+)$/))) return `Deletes \`${m[1]}\`.`
  if ((m = code(/^with\s+(.+):$/))) return `Opens a context (\`${m[1]}\`) for the block below.`
  if ((m = code(/^print\s*\((.*)\)$/))) return `Prints ${m[1] ? `\`${m[1]}\`` : 'an empty line'} to the output panel.`
  if ((m = code(/^([\w.\[\], ]+?)\s*(\+|-|\*|\/\/|\/|%|\*\*|&|\||\^|<<|>>)=\s*(.+)$/))) return `Updates \`${m[1].trim()}\`: computes \`${m[1].trim()} ${m[2]} ${m[3]}\` and stores the result back in \`${m[1].trim()}\`.`
  if ((m = code(/^([^=()]+?)\s*=\s*(?!=)(.+)$/)) && !/[<>!=]$/.test(m[1])) {
    const target = m[1].trim()
    if (target.includes(',')) return `Works out \`${m[2]}\` and unpacks the results into \`${target}\` (a swap or multiple assignment).`
    if (/\[.+\]$/.test(target)) return `Works out \`${m[2]}\` and stores it into \`${target}\` (an item of a container).`
    return `Works out \`${m[2]}\` and stores the result in \`${target}\`.`
  }
  if ((m = code(/^([\w.]+)\.(append|add|pop|popleft|appendleft|extend|remove|insert|sort|reverse|update|clear)\s*\(/))) return `Calls \`${m[2]}\` on \`${m[1]}\`, which changes it in place.`
  return 'Evaluates this expression or call.'
}

/** First line after `lineNo` that has code (ignoring blank lines and comments). */
function nextCodeLine(lines: string[], lineNo: number): number | null {
  for (let i = lineNo; i < lines.length; i++) {
    const t = lines[i].trim()
    if (t && !t.startsWith('#')) return i + 1
  }
  return null
}

/** What happens after this step, derived from the NEXT recorded step (real trace data). */
export function describeNext(steps: Step[], i: number, lines: string[]): string | null {
  const cur = steps[i]
  const nxt = steps[i + 1]
  if (!nxt) return null
  const text = (lines[cur.line - 1] ?? '').trim()
  const sameFrame = nxt.frames[nxt.frames.length - 1].id === cur.frames[cur.frames.length - 1].id

  if (cur.kind === 'line' && sameFrame && /^(if|elif|while|for)\b/.test(text) && text.endsWith(':')) {
    const body = nextCodeLine(lines, cur.line)
    const entered = nxt.line === body
    const kw = text.split(/\s+/)[0]
    if (kw === 'for') return entered ? 'There was another item, so execution enters the loop body.' : `The loop has no items left, so execution jumps to line ${nxt.line}.`
    if (kw === 'while') return entered ? 'The condition was true, so execution enters the loop body.' : `The condition was false, so execution jumps to line ${nxt.line}.`
    return entered ? 'The condition was true, so execution enters the block.' : `The condition was false, so execution jumps to line ${nxt.line}.`
  }
  if (!sameFrame) {
    const nf = nxt.frames[nxt.frames.length - 1]
    if (nxt.frames.length > cur.frames.length) return `A new call to \`${nf.name}\` starts next (line ${nxt.line}).`
    const caller = nxt.frames[nxt.frames.length - 1]
    return `Execution returns to ${caller.name === '<module>' ? 'the global scope' : `\`${caller.name}\``} at line ${nxt.line}.`
  }
  return `Next, execution moves to line ${nxt.line}.`
}

const scopeName = (f: Frame) => (f.name === '<module>' ? 'the global scope' : `\`${f.name}\``)

export interface ChangeSummary {
  headline: string | null
  items: string[]
}

/** What the previous line did, from comparing the two snapshots. */
export function describeChanges(steps: Step[], i: number): ChangeSummary {
  if (i === 0) return { headline: 'The program is about to start. Nothing has run yet.', items: [] }
  const prev = steps[i - 1]
  const cur = steps[i]
  const top = cur.frames[cur.frames.length - 1]
  const prevTop = prev.frames[prev.frames.length - 1]
  const items: string[] = []

  if (top.id !== prevTop.id) {
    if (cur.frames.length > prev.frames.length) {
      const args = top.vars.map(([n, v]) => `${n} = ${formatVal(v, 24)}`).join(', ')
      return { headline: `A call to \`${top.name}\` just started${args ? ` with ${args}` : ''}.`, items }
    }
    const ret = prev.kind === 'return' && prev.ret ? ` It returned ${formatVal(prev.ret, 40)}.` : ''
    items.push(...diffVars(prev.frames.find((f) => f.id === top.id), top))
    return { headline: `Back in ${scopeName(top)}.${ret}`, items }
  }
  items.push(...diffVars(prevTop, top))
  if (prev.kind === 'return') return { headline: null, items }
  return { headline: items.length ? null : `Line ${prev.line} ran without changing any variable.`, items }
}

function diffVars(before: Frame | undefined, after: Frame): string[] {
  const out: string[] = []
  const old = new Map<string, Val>(before ? before.vars : [])
  for (const [name, v] of after.vars) {
    const o = old.get(name)
    if (!o) out.push(`\`${name}\` was created: ${formatVal(v, 60)}`)
    else if (!sameVal(o, v)) out.push(`\`${name}\` changed: ${formatVal(o, 30)} → ${formatVal(v, 40)}`)
  }
  const now = new Set(after.vars.map(([n]) => n))
  for (const name of old.keys()) if (!now.has(name)) out.push(`\`${name}\` was deleted`)
  return out
}
