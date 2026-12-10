import { describe, expect, it } from 'vitest'
import { BargeIn } from '../lib/bargeIn'

const run = (b: BargeIn, levels: number[]) => levels.map((l) => b.update(l, 50))

describe('BargeIn', () => {
  it('ignores Prime’s own steady echo', () => {
    const b = new BargeIn()
    expect(run(b, Array(100).fill(0.03).map((l, i) => l + (i % 3) * 0.005)).some(Boolean)).toBe(false)
  })

  it('fires when the user talks clearly over the echo for a moment', () => {
    const b = new BargeIn()
    run(b, Array(20).fill(0.02))
    const out = run(b, Array(6).fill(0.12))
    expect(out.slice(0, 4).some(Boolean)).toBe(false) // not on the first loud frames
    expect(out.at(-1)).toBe(true) // after 250 ms
  })

  it('ignores a short click or cough', () => {
    const b = new BargeIn()
    run(b, Array(20).fill(0.02))
    expect(run(b, [0.3, 0.3, 0.02, 0.02, 0.3, 0.02]).some(Boolean)).toBe(false)
  })

  it('does not act before it has learned the echo level', () => {
    expect(run(new BargeIn(), Array(7).fill(0.2)).some(Boolean)).toBe(false)
  })
})
