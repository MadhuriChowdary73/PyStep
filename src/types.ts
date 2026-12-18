/** A serialized Python value, produced by python/tracer.py. */
export type Val =
  | { t: 'int' | 'float' | 'complex' | 'bool' | 'none' | 'bytes'; r: string }
  | { t: 'str'; r: string; n: number }
  | { t: 'list' | 'tuple'; ty: string; items: Val[]; n: number }
  | { t: 'set' | 'frozenset'; ty: string; items: Val[]; n: number }
  | { t: 'dict'; ty: string; items: [Val, Val][]; n: number }
  | { t: 'obj'; ty: string; attrs: [string, Val][] }
  | { t: 'func' | 'class' | 'module'; r: string }
  | { t: 'ref' | 'other'; ty: string; r: string }

export interface Frame {
  id: number
  /** "<module>" for the global scope, otherwise the function name. */
  name: string
  /** Line currently executing in this frame (for outer frames: the call site). */
  line: number
  vars: [string, Val][]
  varsTruncated?: boolean
}

export type StepKind = 'line' | 'return' | 'error' | 'end'

export interface Step {
  line: number
  kind: StepKind
  /** Call stack, outermost (global scope) first, innermost last. */
  frames: Frame[]
  /** Number of output chunks that exist at this step. */
  out: number
  ret?: Val
  dropped?: number
}

export interface PyError {
  kind: 'syntax' | 'import' | 'runtime' | 'input'
  type: string
  message: string
  line: number | null
  column: number | null
  sourceLine: string | null
  traceback: string
}

export type TraceStatus = 'ok' | 'error' | 'step_limit' | 'timeout'

/** What the called function returned (function-test mode). */
export interface CallInfo {
  returned: Val
  expected?: Val
  /** pass = equal, unordered = same items in a different order, fail, null = no expected value given */
  verdict: 'pass' | 'unordered' | 'fail' | null
}

export interface TraceResult {
  status: TraceStatus
  steps: Step[]
  output: string[]
  outputTruncated: boolean
  error: PyError | null
  elapsedMs: number
  maxSteps: number
  call: CallInfo | null
}

/** Which function to call, and with what (function-test mode). */
export interface Entry {
  owner: string | null
  name: string
  args: string
  expected: string
}

export interface CaseInput {
  args: string
  expected: string
}

export type CaseStatus = 'pass' | 'unordered' | 'fail' | 'no-expected' | 'error' | 'timeout' | 'skipped'

export interface CaseResult {
  status: CaseStatus
  returned: string | null
  expected: string | null
  error: { type: string; message: string; line: number | null } | null
  ms: number
  stdout: string
}

export interface CasesReport {
  error: PyError | null
  results: CaseResult[]
}

export type RunOutcome =
  | { kind: 'result'; result: TraceResult }
  | { kind: 'cases'; report: CasesReport }
  | { kind: 'killed'; reason: 'timeout' | 'cancelled' }
  | { kind: 'crash'; message: string }
  | { kind: 'busy' }
  | { kind: 'not-ready'; message: string }

export type RunnerPhase = 'loading' | 'ready' | 'running' | 'failed'
export interface RunnerState {
  phase: RunnerPhase
  message: string
}

export type WorkerIn =
  | { type: 'run'; id: number; code: string; maxSteps: number; timeoutS: number; entry: Entry | null }
  | { type: 'cases'; id: number; code: string; timeoutS: number; owner: string | null; name: string; cases: CaseInput[] }
export type WorkerOut =
  | { type: 'ready' }
  | { type: 'init-error'; message: string }
  | { type: 'result'; id: number; result: TraceResult }
  | { type: 'cases-result'; id: number; report: CasesReport }
  | { type: 'fatal'; id: number; message: string }

/** Something to tell the user that is not simply "a step". */
export interface Issue {
  tone: 'error' | 'warning' | 'info'
  title: string
  message: string
  error?: PyError
}
