/// <reference types="vite/client" />

declare const __PYODIDE_VERSION__: string

declare module '*.py?raw' {
  const source: string
  export default source
}
