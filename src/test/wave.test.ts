import { describe, expect, it } from 'vitest'
import { waveMotion, wavePath } from '../lib/wave'

function radii(d: string, cx = 100, cy = 100) {
  return [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => Math.hypot(Number(x) - cx, Number(y) - cy))
}

describe('wavePath', () => {
  it('is a closed path with the requested number of points', () => {
    const d = wavePath(100, 100, 70, 4, 6, 0, 48)
    expect(d.startsWith('M')).toBe(true)
    expect(d.endsWith('Z')).toBe(true)
    expect(radii(d)).toHaveLength(48)
  })

  it('is a plain circle when amplitude is zero', () => {
    for (const r of radii(wavePath(100, 100, 70, 0, 6, 1.2))) expect(r).toBeCloseTo(70, 1)
  })

  it('ripples within ±amp of the base radius, and actually ripples', () => {
    const rs = radii(wavePath(100, 100, 70, 5, 6, 0.4))
    expect(Math.min(...rs)).toBeGreaterThanOrEqual(65 - 0.01)
    expect(Math.max(...rs)).toBeLessThanOrEqual(75 + 0.01)
    expect(Math.max(...rs) - Math.min(...rs)).toBeGreaterThan(4)
  })

  it('moves when the phase advances', () => {
    expect(wavePath(100, 100, 70, 5, 6, 0)).not.toBe(wavePath(100, 100, 70, 5, 6, 0.5))
  })
})

describe('waveMotion', () => {
  it('only waves while listening, hearing or speaking', () => {
    for (const s of ['idle', 'connecting', 'thinking', 'searching', 'error'] as const) expect(waveMotion(s, 1).amp).toBe(0)
    expect(waveMotion('listening', 0).amp).toBeGreaterThan(0) // visible even in a silent room
  })

  it('grows with voice level and is livelier when someone is talking', () => {
    expect(waveMotion('speaking', 0.8).amp).toBeGreaterThan(waveMotion('speaking', 0).amp)
    expect(waveMotion('hearing', 0.5).amp).toBeGreaterThan(waveMotion('listening', 0.5).amp)
    expect(waveMotion('speaking', 0).speed).toBeGreaterThan(waveMotion('listening', 0).speed)
    expect(waveMotion('speaking', 5).amp).toBe(waveMotion('speaking', 1).amp) // level is clamped
  })
})
