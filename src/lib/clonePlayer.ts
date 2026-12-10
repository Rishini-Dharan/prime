/**
 * Speaks Prime's streamed text in the cloned voice. Text arrives in small deltas; whole
 * sentences are sent to /api/tts as soon as they complete (fetched in parallel), and the
 * audio plays strictly in order. The first sentence is short-circuited so speech starts early.
 */

/** Split off complete sentences. Returns [sentences, remainder].
 *  `clause` also splits at a comma, semicolon, colon or dash: used for the very first piece of a
 *  reply, so Prime starts talking after "Hi, " instead of waiting for the whole first sentence. */
export function takeSentences(buf: string, minLen = 40, clause = false): [string[], string] {
  const out: string[] = []
  let start = 0
  // Sentence ends: Latin . ! ? …, Hindi/Devanagari danda । ॥, and CJK full-width 。！？ (no space after those).
  const end = String.raw`(?:[.!?…]["”')\]]*\s+|[।॥]\s*|[。！？]\s*)`
  const re = new RegExp(clause ? String.raw`(?:${end}|[,;:—،，]\s+)` : end, 'g')
  let m: RegExpExecArray | null
  while ((m = re.exec(buf))) {
    const end = m.index + m[0].length
    // Merge very short sentences ("Sure.") into the next one: fewer requests, smoother prosody.
    if (end - start >= minLen) {
      out.push(buf.slice(start, end).trim())
      start = end
    }
  }
  return [out, buf.slice(start)]
}

/** Split a long sentence at the comma/semicolon nearest its middle, so the first half is voiced
 *  (and starts playing) while the second is still being generated: no pause mid-answer. */
export function splitLong(s: string, max = 120): string[] {
  if (s.length <= max) return [s]
  const mid = s.length / 2
  let best = -1
  for (const m of s.matchAll(/[,;:—]\s/g)) {
    const i = m.index! + 1
    if (i >= 30 && s.length - i >= 30 && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i
  }
  return best < 0 ? [s] : [s.slice(0, best).trim(), ...splitLong(s.slice(best).trim(), max)]
}

/** Strip what shouldn't be read aloud: citation markers like [1][2], markdown symbols. */
export function speakable(s: string): string {
  return s
    .replace(/\[\d+\]/g, '')
    .replace(/[*_#`>]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim()
}

const MAX_IN_FLIGHT = 2

type Fetcher =(text: string, signal: AbortSignal) => Promise<ArrayBuffer>

export class ClonePlayer {
  private buf = ''
  private queue: Promise<AudioBuffer | null>[] = []
  private playing = false
  private source: AudioBufferSourceNode | null = null
  private abort = new AbortController()
  private gen = 0
  private textDone = false

  constructor(
    private ctx: AudioContext,
    private out: AudioNode,
    private fetchAudio: Fetcher,
    private on: { started: () => void; stopped: () => void; failed: (msg: string) => void },
  ) {}

  /** A delta of Prime's reply text. */
  push(delta: string) {
    this.textDone = false
    const first = !this.queue.length && !this.playing
    const [sentences, rest] = first ? takeSentences(this.buf + delta, 12, true) : takeSentences(this.buf + delta, 40)
    this.buf = rest
    sentences.flatMap((s) => splitLong(s)).forEach((s) => this.enqueue(s))
  }

  /** The reply's text is complete: speak whatever is left. */
  finish() {
    if (this.buf.trim()) splitLong(this.buf.trim()).forEach((s) => this.enqueue(s))
    this.buf = ''
    this.textDone = true
    if (!this.playing && !this.queue.length) this.on.stopped()
  }

  /** The user interrupted: drop everything queued and silence the current sentence. */
  clear() {
    this.gen++
    this.abort.abort()
    this.abort = new AbortController()
    this.queue = []
    this.buf = ''
    try {
      this.source?.stop()
    } catch {
      /* already stopped */
    }
    this.source = null
    if (this.playing) {
      this.playing = false
      this.on.stopped()
    }
  }

  get speaking() {
    return this.playing
  }

  /** At most MAX_IN_FLIGHT requests at once: the GPU speaks one sentence at a time anyway, and
   *  every extra parallel request would start (and wait for) a cold serverless backend copy. */
  private inFlight = 0
  private waiting: (() => void)[] = []
  private async limited(text: string, signal: AbortSignal) {
    if (this.inFlight >= MAX_IN_FLIGHT) await new Promise<void>((r) => this.waiting.push(r))
    this.inFlight++
    try {
      if (signal.aborted) throw new DOMException('aborted', 'AbortError')
      return await this.fetchAudio(text, signal)
    } finally {
      this.inFlight--
      this.waiting.shift()?.()
    }
  }

  private enqueue(raw: string) {
    const text = speakable(raw)
    if (!text) return
    const signal = this.abort.signal
    this.queue.push(
      this.limited(text, signal)
        .then((bytes) => this.ctx.decodeAudioData(bytes))
        .catch((err) => {
          if (!signal.aborted) this.on.failed((err as Error).message)
          return null
        }),
    )
    if (!this.playing) void this.drain()
  }

  private async drain() {
    const gen = this.gen
    this.playing = true
    this.on.started()
    while (this.queue.length && gen === this.gen) {
      const audio = await this.queue.shift()!
      if (gen !== this.gen) return
      if (audio) await this.play(audio)
    }
    if (gen !== this.gen) return
    this.playing = false
    // More text may still be streaming in; only report silence once the reply is complete.
    if (this.textDone || !this.buf) this.on.stopped()
  }

  private play(audio: AudioBuffer) {
    return new Promise<void>((resolve) => {
      const src = (this.source = this.ctx.createBufferSource())
      src.buffer = audio
      src.connect(this.out)
      src.onended = () => resolve()
      src.start()
    })
  }
}
