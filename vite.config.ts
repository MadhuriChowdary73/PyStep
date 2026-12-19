import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'


import react from '@vitejs/plugin-react'

const pyodideVersion: string = JSON.parse(
  readFileSync(new URL('./node_modules/pyodide/package.json', import.meta.url), 'utf8'),
).version

// NOTE: keep `base` as an absolute path ('/' or '/subdir/'). The worker resolves
// the bundled Pyodide files from `BASE_URL + 'pyodide/'`.
export default defineConfig({
  base: '/PyStep/',
  plugins: [react()],
  define: {
    __PYODIDE_VERSION__: JSON.stringify(pyodideVersion),
  },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 6000 },
})
