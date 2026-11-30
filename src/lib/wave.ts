import type { VoiceStatus } from './voiceState'

/**
 * Closed wavy ring as an SVG path: the radius ripples around the circle.
 * r(θ) = R + amp · (0.65·sin(kθ + φ) + 0.35·sin((k+3)θ − 1.7φ))
 * Two summed sines read as organic and voice-like instead of a regular gear.
 */
export function wavePath(cx: number, cy: number, R: number, amp: number, k: number, phase: number, points = 96): string {
  let d = ''
  for (let i = 0; i < points; i++) {
    const t = (i / points) * Math.PI * 2
    const r = R + amp * (0.65 * Math.sin(k * t + phase) + 0.35 * Math.sin((k + 3) * t - 1.7 * phase))
    d += `${i ? 'L' : 'M'}${(cx + r * Math.cos(t)).toFixed(2)} ${(cy + r * Math.sin(t)).toFixed(2)}`
  }
  return d + 'Z'
}

export interface WaveMotion {
  /** Peak displacement in viewBox units (0 hides the waves). */
  amp: number
  /** Phase speed in radians per second. */
  speed: number
}

/**
 * How much the rings move for a given call state and live audio level (0..1).
 * Listening breathes gently even in a silent room; your voice and Prime's voice push it further.
 */
export function waveMotion(status: VoiceStatus, level: number): WaveMotion {
  const lvl = Math.max(0, Math.min(1, level))
  switch (status) {
    case 'listening':
      return { amp: 1.6 + lvl * 5, speed: 0.9 }
    case 'hearing':
      return { amp: 2.4 + lvl * 9, speed: 1.8 }
    case 'speaking':
      return { amp: 3 + lvl * 10, speed: 2.6 }
    default:
      return { amp: 0, speed: 0 }
  }
}
