import PyodideWorker from '../worker/pyodide.worker?worker'
import { HARD_KILL_GRACE_MS, INIT_TIMEOUT_MS, MAX_STEPS, RUN_TIMEOUT_MS } from '../config'
import type { CaseInput, Entry, RunOutcome, RunnerState, WorkerIn, WorkerOut } from '../types'

interface Pending {
  id: number
  resolve: (o: RunOutcome) => void
  hardTimer: ReturnType<typeof setTimeout>
}

/**
 * Owns the Web Worker that hosts Pyodide. At most one run at a time.
 * A worker that times out, crashes or is cancelled is terminated and replaced
 * (and begins loading Python again) so the app always stays usable.
 */
export class PyRunner {
  private worker: Worker | null = null
  private state: RunnerState = { phase: 'loading', message: 'Loading Python…' }
  private listeners = new Set<() => void>()
  private pending: Pending | null = null
  private initTimer: ReturnType<typeof setTimeout> | null = null
  private nextId = 1
  private disposed = false

  constructor() {
    this.spawn()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getState = (): RunnerState => this.state

  private setState(phase: RunnerState['phase'], message = '') {
    this.state = { phase, message }
    this.listeners.forEach((l) => l())
  }

  private clearInitTimer() {
    if (this.initTimer) clearTimeout(this.initTimer)
    this.initTimer = null
  }

  private spawn() {
    if (this.disposed) return
    this.setState('loading', 'Loading Python…')
    let worker: Worker
    try {
      worker = new PyodideWorker()
    } catch (e) {
      this.setState('failed', `Could not start the Python worker: ${String(e)}`)
      return
    }
    this.worker = worker
    this.initTimer = setTimeout(() => {
      if (this.worker === worker && this.state.phase === 'loading') {
        this.killWorker()
        this.setState('failed', 'Python took too long to load. Check your connection and try again.')
      }
    }, INIT_TIMEOUT_MS)

    worker.onmessage = (ev: MessageEvent<WorkerOut>) => {
      if (this.worker !== worker) return
      const msg = ev.data
      switch (msg.type) {
        case 'ready':
          this.clearInitTimer()
          this.setState('ready')
          break
        case 'init-error':
          this.clearInitTimer()
          this.killWorker()
          this.setState('failed', msg.message)
          break
        case 'result':
          this.finish(msg.id, { kind: 'result', result: msg.result })
          break
        case 'cases-result':
          this.finish(msg.id, { kind: 'cases', report: msg.report })
          break
        case 'fatal':
          this.finish(msg.id, { kind: 'crash', message: msg.message })
          break
      }
    }
    worker.onerror = (ev) => {
      if (this.worker !== worker) return
      ev.preventDefault()
      const message = ev.message || 'The Python worker stopped unexpectedly.'
      if (this.pending) {
        const p = this.pending
        this.clearPending()
        this.replaceWorker()
        p.resolve({ kind: 'crash', message })
      } else {
        this.clearInitTimer()
        this.killWorker()
        this.setState('failed', message)
      }
    }
    worker.onmessageerror = () => {
      if (this.worker !== worker) return
      if (this.pending) {
        const p = this.pending
        this.clearPending()
        this.replaceWorker()
        p.resolve({ kind: 'crash', message: 'The result could not be sent back from the Python worker.' })
      }
    }
  }

  private killWorker() {
    this.clearInitTimer()
    if (this.worker) {
      this.worker.onmessage = null
      this.worker.onerror = null
      this.worker.terminate()
      this.worker = null
    }
  }

  private replaceWorker() {
    this.killWorker()
    this.spawn()
  }

  private clearPending() {
    if (this.pending) clearTimeout(this.pending.hardTimer)
    this.pending = null
  }

  private finish(id: number, outcome: RunOutcome) {
    if (!this.pending || this.pending.id !== id) return
    const p = this.pending
    this.clearPending()
    if (this.state.phase === 'running') this.setState('ready')
    p.resolve(outcome)
  }

  /** Trace `code` (optionally calling one function with test input). Never rejects. */
  run(code: string, entry: Entry | null = null): Promise<RunOutcome> {
    return this.send((id) => ({ type: 'run', id, code, maxSteps: MAX_STEPS, timeoutS: RUN_TIMEOUT_MS / 1000, entry }))
  }

  /** Run many test cases without recording steps (like a judge's "Submit"). */
  runCases(code: string, owner: string | null, name: string, cases: CaseInput[]): Promise<RunOutcome> {
    return this.send((id) => ({ type: 'cases', id, code, timeoutS: RUN_TIMEOUT_MS / 1000, owner, name, cases }))
  }

  private send(make: (id: number) => WorkerIn): Promise<RunOutcome> {
    if (this.state.phase === 'running' || this.pending) return Promise.resolve({ kind: 'busy' })
    if (this.state.phase !== 'ready' || !this.worker) {
      return Promise.resolve({ kind: 'not-ready', message: this.state.message || 'Python is not ready yet.' })
    }
    const id = this.nextId++
    const worker = this.worker
    return new Promise<RunOutcome>((resolve) => {
      const hardTimer = setTimeout(() => {
        // The worker did not answer in time (e.g. stuck inside a C call): kill and replace it.
        if (this.pending?.id !== id) return
        this.clearPending()
        this.replaceWorker()
        resolve({ kind: 'killed', reason: 'timeout' })
      }, RUN_TIMEOUT_MS + HARD_KILL_GRACE_MS)
      this.pending = { id, resolve, hardTimer }
      this.setState('running')
      try {
        worker.postMessage(make(id))
      } catch (e) {
        this.clearPending()
        this.replaceWorker()
        resolve({ kind: 'crash', message: String(e) })
      }
    })
  }

  /** Stop the current run: the worker is terminated and replaced. */
  cancel() {
    if (!this.pending) return
    const p = this.pending
    this.clearPending()
    this.replaceWorker()
    p.resolve({ kind: 'killed', reason: 'cancelled' })
  }

  /** Try again after a failed start. */
  retry() {
    if (this.state.phase === 'failed') this.replaceWorker()
  }

  dispose() {
    this.disposed = true
    this.clearPending()
    this.killWorker()
    this.listeners.clear()
  }
}
