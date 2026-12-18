import type { ReactNode } from 'react'
import { SPEEDS } from '../hooks/usePlayback'

interface Props {
  total: number
  index: number
  playing: boolean
  disabled: boolean
  canReset: boolean
  speedIdx: number
  onFirst: () => void
  onPrev: () => void
  onNext: () => void
  onToggle: () => void
  onReset: () => void
  onScrub: (i: number) => void
  onSpeed: (i: number) => void
}

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
    <path d={d} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

function Btn({ children, onClick, disabled, title, primary, keys }: { children: ReactNode; onClick: () => void; disabled?: boolean; title: string; primary?: boolean; keys?: string }) {
  return (
    <button type="button" className={`btn${primary ? ' btn--primary-soft' : ''}`} onClick={onClick} disabled={disabled} title={title} aria-keyshortcuts={keys}>
      {children}
    </button>
  )
}

export function Controls(p: Props) {
  const none = p.disabled || p.total === 0
  const atStart = p.index <= 0
  const atEnd = p.index >= p.total - 1
  const pct = p.total > 1 ? (p.index / (p.total - 1)) * 100 : p.total === 1 ? 100 : 0
  return (
    <div className="controls" role="group" aria-label="Playback controls">
      <div className="controls-row">
        <Btn onClick={p.onFirst} disabled={none || atStart} title="Jump to the first step (Home)" keys="Home">
          <Icon d="M6 5v14M18 6l-8 6 8 6z" /> First
        </Btn>
        <Btn onClick={p.onPrev} disabled={none || atStart} title="Go back one step (Left arrow)" keys="ArrowLeft">
          <Icon d="M15 6l-6 6 6 6" /> Previous
        </Btn>
        <Btn onClick={p.onToggle} disabled={none} primary title={p.playing ? 'Pause playback' : 'Play through the steps automatically'}>
          {p.playing ? <Icon d="M8 5v14M16 5v14" /> : <Icon d="M7 5l12 7-12 7z" />} {p.playing ? 'Pause' : atEnd && p.total > 0 ? 'Replay' : 'Play'}
        </Btn>
        <Btn onClick={p.onNext} disabled={none || atEnd} title="Go forward one step (Right arrow)" keys="ArrowRight">
          Next <Icon d="M9 6l6 6-6 6" />
        </Btn>
        <Btn onClick={p.onReset} disabled={!p.canReset} title="Clear the trace, output and errors, and start over. Your code is kept.">
          <Icon d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5" /> Reset
        </Btn>
        <label className="speed">
          <span>Speed</span>
          <select value={p.speedIdx} onChange={(e) => p.onSpeed(Number(e.target.value))} aria-label="Playback speed">
            {SPEEDS.map((s, i) => <option key={s.label} value={i}>{s.label}</option>)}
          </select>
        </label>
      </div>
      <div className="progress">
        <span className="progress-count" aria-live="off">
          {p.total === 0 ? 'No steps yet' : <>Step <strong>{p.index + 1}</strong> of {p.total}</>}
        </span>
        <input
          type="range"
          className="progress-range"
          min={0}
          max={Math.max(p.total - 1, 0)}
          value={Math.min(p.index, Math.max(p.total - 1, 0))}
          onChange={(e) => p.onScrub(Number(e.target.value))}
          disabled={none}
          aria-label="Step position"
          aria-valuetext={p.total ? `Step ${p.index + 1} of ${p.total}` : 'No steps'}
          style={{ ['--pct' as string]: `${pct}%` }}
        />
      </div>
    </div>
  )
}
