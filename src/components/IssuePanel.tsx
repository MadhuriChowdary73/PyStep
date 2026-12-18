import type { Issue } from '../types'

const HINTS: Record<string, string> = {
  IndexError: 'You asked for a position that is not in the list. Remember that a list with n items has indexes 0 to n−1.',
  KeyError: 'That key is not in the dictionary. Check the spelling, or use `key in my_dict` first.',
  NameError: 'A name was used before it was given a value, or it is misspelled.',
  TypeError: 'An operation was used with a value of the wrong type (for example adding a number to a string).',
  ZeroDivisionError: 'Division by zero is not allowed.',
  AttributeError: 'The object has no attribute with that name.',
  ValueError: 'The value has the right type but is not acceptable here.',
  RecursionError: 'A function kept calling itself without stopping. Check that the base case is reachable.',
  EOFError: 'There is no keyboard input in PyStep; put test data in variables instead.',
  ModuleNotFoundError: 'Only the Python standard library is available in the browser.',
  IndentationError: 'Lines inside a block (after `:`) must be indented by the same amount.',
}

interface Props {
  issue: Issue
  onDismiss: () => void
  actions?: { label: string; onClick: () => void }[]
}

export function IssuePanel({ issue, onDismiss, actions }: Props) {
  const e = issue.error
  const hint = e ? HINTS[e.type] : undefined
  const role = issue.tone === 'error' ? 'alert' : 'status'
  return (
    <section className={`issue issue--${issue.tone}`} role={role} aria-labelledby="issue-title">
      <div className="issue-head">
        <h2 id="issue-title">{issue.title}</h2>
        <button type="button" className="icon-btn" onClick={onDismiss} aria-label="Dismiss this message">×</button>
      </div>
      <p className="issue-msg">{issue.message}</p>
      {e && (
        <>
          <p className="issue-type">
            <code>{e.type}</code>
            {e.line !== null && <> on line <strong>{e.line}</strong></>}
          </p>
          {e.sourceLine !== null && e.sourceLine !== undefined && (
            <pre className="issue-source" aria-label="Source line with the problem">
              <span className="issue-source-no">{e.line}</span>
              {e.sourceLine}
              {e.kind === 'syntax' && e.column ? `\n${' '.repeat(String(e.line).length)}${' '.repeat(Math.max(e.column - 1, 0))}^` : ''}
            </pre>
          )}
          {hint && <p className="issue-hint"><strong>Hint:</strong> {hint.replace(/`([^`]+)`/g, '“$1”')}</p>}
          {e.kind === 'runtime' && e.traceback && (
            <details>
              <summary>Python traceback</summary>
              <pre className="issue-trace">{e.traceback}</pre>
            </details>
          )}
        </>
      )}
      {actions && actions.length > 0 && (
        <div className="issue-actions">
          {actions.map((a) => <button key={a.label} type="button" className="btn" onClick={a.onClick}>{a.label}</button>)}
        </div>
      )}
    </section>
  )
}
