// Copies the Pyodide runtime files from node_modules into public/pyodide so the
// app serves Python itself (works offline, no CDN needed at runtime).
import { cpSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'node_modules', 'pyodide')
const dest = join(root, 'public', 'pyodide')
const files = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']

if (!existsSync(src)) {
  console.warn('[pystep] node_modules/pyodide not found - run `npm install` first.')
  process.exit(0)
}
mkdirSync(dest, { recursive: true })
let copied = 0
for (const f of files) {
  const from = join(src, f)
  const to = join(dest, f)
  if (!existsSync(from)) {
    console.warn(`[pystep] missing ${f} in the pyodide package (the app will fall back to the CDN)`)
    continue
  }
  if (!existsSync(to) || statSync(to).size !== statSync(from).size) {
    cpSync(from, to)
    copied++
  }
}
const v = JSON.parse(readFileSync(join(src, 'package.json'), 'utf8')).version
console.log(`[pystep] Pyodide ${v}: ${copied} file(s) copied to public/pyodide`)
