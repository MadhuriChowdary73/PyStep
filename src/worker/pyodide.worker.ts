/// <reference lib="webworker" />
// Runs Pyodide off the main thread. Protocol (see types.ts):
//   worker -> main: ready | init-error | result | fatal
//   main -> worker: run
// The whole trace is computed inside Python and sent back as ONE message.
import tracerSource from '../python/tracer.py?raw'
import type { WorkerIn, WorkerOut } from '../types'

const ctx = self as unknown as DedicatedWorkerGlobalScope

type RunTrace = (code: string, maxSteps: number, timeoutS: number, entry: string) => string
type RunCases = (code: string, cases: string, timeoutS: number) => string
let runTrace: RunTrace | null = null
let runCases: RunCases | null = null

function post(msg: WorkerOut) {
  ctx.postMessage(msg)
}

async function loadFrom(baseUrl: string) {
  const mod = await import(/* @vite-ignore */ baseUrl + 'pyodide.mjs')
  return mod.loadPyodide({ indexURL: baseUrl })
}

async function init() {
  const local = new URL(import.meta.env.BASE_URL + 'pyodide/', ctx.location.origin).href
  const cdn = `https://cdn.jsdelivr.net/pyodide/v${__PYODIDE_VERSION__}/full/`
  let pyodide
  try {
    pyodide = await loadFrom(local)
  } catch (localError) {
    try {
      pyodide = await loadFrom(cdn)
    } catch (cdnError) {
      throw new Error(
        `Could not load the bundled Pyodide files (${String(localError)}) ` +
          `or the CDN copy (${String(cdnError)}).`,
      )
    }
  }
  pyodide.runPython(tracerSource)
  runTrace = pyodide.globals.get('run_trace') as RunTrace
  runCases = pyodide.globals.get('run_cases') as RunCases
}

ctx.onmessage = (event: MessageEvent<WorkerIn>) => {
  const msg = event.data
  if (!runTrace || !runCases) {
    post({ type: 'fatal', id: msg.id, message: 'Python is not ready yet.' })
    return
  }
  try {
    if (msg.type === 'run') {
      const json = runTrace(msg.code, msg.maxSteps, msg.timeoutS, msg.entry ? JSON.stringify(msg.entry) : '')
      post({ type: 'result', id: msg.id, result: JSON.parse(json) })
    } else if (msg.type === 'cases') {
      const spec = JSON.stringify({ owner: msg.owner, name: msg.name, cases: msg.cases })
      post({ type: 'cases-result', id: msg.id, report: JSON.parse(runCases(msg.code, spec, msg.timeoutS)) })
    }
  } catch (e) {
    post({ type: 'fatal', id: msg.id, message: e instanceof Error ? e.message : String(e) })
  }
}

init().then(
  () => post({ type: 'ready' }),
  (e) => post({ type: 'init-error', message: e instanceof Error ? e.message : String(e) }),
)
