import { useEffect, useRef } from 'react'
import * as monaco from 'monaco-editor'
// Direct file path (not a package specifier) so it works whatever the installed Monaco's `exports` map says.
import EditorWorker from '../../node_modules/monaco-editor/esm/vs/editor/editor.worker.js?worker'

// Monaco needs its core worker; bundle it locally (no CDN).
;(self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
}

monaco.editor.defineTheme('pystep', {
  base: 'vs',
  inherit: true,
  rules: [
    { token: 'keyword', foreground: '6d28d9', fontStyle: 'bold' },
    { token: 'comment', foreground: '5f5f5f', fontStyle: 'italic' },
    { token: 'string', foreground: '00694a' },
    { token: 'number', foreground: 'b45309' },
  ],
  colors: {
    'editor.background': '#ffffff',
    'editorLineNumber.foreground': '#555555',
    'editorLineNumber.activeForeground': '#111111',
    'editor.lineHighlightBackground': '#00000000',
    'editor.lineHighlightBorder': '#00000000',
  },
})

export type Highlight = { line: number; kind: 'line' | 'return' | 'error' | 'syntax' } | null

interface Props {
  value: string
  onChange: (value: string) => void
  onRun: () => void
  highlight: Highlight
  readOnly: boolean
}

export function CodeEditor({ value, onChange, onRun, highlight, readOnly }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const decorations = useRef<monaco.editor.IEditorDecorationsCollection | null>(null)
  const onChangeRef = useRef(onChange)
  const onRunRef = useRef(onRun)
  onChangeRef.current = onChange
  onRunRef.current = onRun

  useEffect(() => {
    if (!host.current) return
    const editor = monaco.editor.create(host.current, {
      value,
      language: 'python',
      theme: 'pystep',
      automaticLayout: true,
      lineNumbers: 'on',
      glyphMargin: true,
      minimap: { enabled: false },
      fontSize: 14,
      lineHeight: 22,
      tabSize: 4,
      insertSpaces: true,
      scrollBeyondLastLine: false,
      renderLineHighlight: 'none',
      padding: { top: 10, bottom: 10 },
      wordWrap: 'on',
      ariaLabel: 'Python code editor. Press Control+M (Control+Shift+M on Mac) to let the Tab key move focus out of the editor.',
      accessibilitySupport: 'auto',
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace",
    })
    editorRef.current = editor
    decorations.current = editor.createDecorationsCollection()
    const sub = editor.onDidChangeModelContent(() => onChangeRef.current(editor.getValue()))
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => onRunRef.current())
    return () => {
      sub.dispose()
      editor.dispose()
      editorRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Controlled value (used when an example is loaded or the code is replaced).
  useEffect(() => {
    const editor = editorRef.current
    if (editor && editor.getValue() !== value) editor.setValue(value)
  }, [value])

  useEffect(() => {
    editorRef.current?.updateOptions({ readOnly })
  }, [readOnly])

  // Current-line highlight.
  useEffect(() => {
    const editor = editorRef.current
    const coll = decorations.current
    if (!editor || !coll) return
    const total = editor.getModel()?.getLineCount() ?? 0
    if (!highlight || highlight.line < 1 || highlight.line > total) {
      coll.clear()
      return
    }
    const cls = `pystep-line pystep-line--${highlight.kind}`
    coll.set([
      {
        range: new monaco.Range(highlight.line, 1, highlight.line, 1),
        options: {
          isWholeLine: true,
          className: cls,
          glyphMarginClassName: `pystep-glyph pystep-glyph--${highlight.kind}`,
          glyphMarginHoverMessage: { value: highlight.kind === 'line' ? 'About to run' : highlight.kind === 'return' ? 'Returning' : 'Error' },
        },
      },
    ])
    editor.revealLineInCenterIfOutsideViewport(highlight.line)
  }, [highlight])

  return <div className="editor-host" ref={host} />
}
