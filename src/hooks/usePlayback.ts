import { useCallback, useEffect, useState } from 'react'

export const SPEEDS = [
  { label: '0.5×', ms: 1600 },
  { label: '1×', ms: 800 },
  { label: '2×', ms: 400 },
  { label: '4×', ms: 200 },
  { label: '8×', ms: 100 },
] as const

export function usePlayback(total: number) {
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speedIdx, setSpeedIdx] = useState(1)
  const last = Math.max(total - 1, 0)

  useEffect(() => {
    if (!playing) return
    if (index >= last) {
      setPlaying(false)
      return
    }
    const id = setTimeout(() => setIndex((i) => Math.min(i + 1, last)), SPEEDS[speedIdx].ms)
    return () => clearTimeout(id)
  }, [playing, index, last, speedIdx])

  const goTo = useCallback((i: number) => setIndex(Math.min(Math.max(i, 0), last)), [last])
  const first = useCallback(() => { setPlaying(false); setIndex(0) }, [])
  const prev = useCallback(() => { setPlaying(false); setIndex((i) => Math.max(i - 1, 0)) }, [])
  const next = useCallback(() => { setPlaying(false); setIndex((i) => Math.min(i + 1, last)) }, [last])
  const scrub = useCallback((i: number) => { setPlaying(false); goTo(i) }, [goTo])
  const toggle = useCallback(() => {
    setPlaying((p) => {
      if (p) return false
      if (total === 0) return false
      setIndex((i) => (i >= last ? 0 : i))
      return true
    })
  }, [last, total])
  /** Called when a new trace arrives (or the old one is cleared). */
  const restart = useCallback(() => { setPlaying(false); setIndex(0) }, [])

  return { index, playing, speedIdx, setSpeedIdx, first, prev, next, scrub, toggle, restart }
}
