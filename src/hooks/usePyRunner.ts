import { useEffect, useRef, useSyncExternalStore } from 'react'
import { PyRunner } from '../lib/runner'

/** Creates one PyRunner for the lifetime of the component (React StrictMode is intentionally not used,
 *  so Pyodide is not initialised twice in development). */
export function usePyRunner() {
  const ref = useRef<PyRunner | null>(null)
  if (!ref.current) ref.current = new PyRunner()
  const runner = ref.current
  useEffect(() => () => runner.dispose(), [runner])
  const state = useSyncExternalStore(runner.subscribe, runner.getState)
  return { runner, state }
}
