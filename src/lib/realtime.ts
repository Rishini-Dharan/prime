import { createRealtimeSession, searchBook, speak } from './api'
import { BargeIn } from './bargeIn'
import { ClonePlayer } from './clonePlayer'
import { echoLoopback } from './echoLoopback'
import { sourceLabel } from './citations'
import type { VoiceAction } from './voiceState'

const CALLS_URL = 'https://api.openai.com/v1/realtime/calls'

/** Translate getUserMedia / network failures into something a person can act on. */
export function micErrorMessage(err: unknown): string {
  const name = (err as { name?: string })?.name
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
    return 'Voice needs a secure (https) link. Open the shared link rather than a local network address.'
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Microphone access is blocked. Allow the microphone for this site in your browser settings, then tap Start again.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found on this device.'
  if (name === 'NotReadableError') return 'Your microphone is in use by another app. Close it and try again.'
  return (err as Error)?.message || 'Could not start the voice call.'
}

/**
 * Browser ⇄ OpenAI Realtime over WebRTC. Audio flows peer-to-peer; events and
 * tool calls flow over the "oai-events" data channel. search_book is executed
 * here, against our FAISS backend, and the result is handed back to the model.
 */
export class RealtimeVoice {
  private pc: RTCPeerConnection | null = null
  private dc: RTCDataChannel | null = null
  private mic: MediaStream | null = null
  private micTap: MediaStream | null = null
  private cloneOut: { el: HTMLAudioElement; close: () => void } | null = null
  private audioEl: HTMLAudioElement | null = null
  private ctx: AudioContext | null = null
  private micAnalyser: AnalyserNode | null = null
  private outAnalyser: AnalyserNode | null = null
  private buf = new Uint8Array(256)
  /** Set when this call speaks in the cloned voice: OpenAI sends text, we voice it. */
  private clone: ClonePlayer | null = null
  private userMuted = false
  private bargeIn = new BargeIn()
  private bargeTimer: ReturnType<typeof setInterval> | null = null

  constructor(
    private dispatch: (a: VoiceAction) => void,
  ) {}

  async start() {
    this.dispatch({ kind: 'connecting' })
    try {
      // Everything that needs a user gesture on iOS happens first, synchronously-ish.
      this.audioEl = document.createElement('audio')
      this.audioEl.autoplay = true
      this.audioEl.setAttribute('playsinline', '')
      const Ctx = window.AudioContext || (window as any).webkitAudioContext
      this.ctx = Ctx ? new Ctx() : null
      void this.ctx?.resume()

      this.mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      if (this.ctx) {
        this.micAnalyser = this.ctx.createAnalyser()
        this.micAnalyser.fftSize = 512
        // Its own copy of the mic: the copy sent to OpenAI is switched off while the cloned voice
        // plays, and a switched-off track is silent, which would hide the user talking over Prime.
        this.micTap = this.mic.clone()
        this.ctx.createMediaStreamSource(this.micTap).connect(this.micAnalyser)
      }

      const { client_secret, voice, tts_token } = await createRealtimeSession()
      if (voice === 'clone' && tts_token && this.ctx) this.clone = await this.makeClonePlayer(this.ctx, tts_token)

      const pc = (this.pc = new RTCPeerConnection())
      pc.ontrack = (ev) => {
        const stream = ev.streams[0]
        this.audioEl!.srcObject = stream
        void this.audioEl!.play().catch(() => {})
        if (this.ctx) {
          this.outAnalyser = this.ctx.createAnalyser()
          this.outAnalyser.fftSize = 512
          this.ctx.createMediaStreamSource(stream).connect(this.outAnalyser)
        }
      }
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') this.fail('The connection dropped. Check your network and start again.')
      }
      this.mic.getTracks().forEach((t) => pc.addTrack(t, this.mic!))

      const dc = (this.dc = pc.createDataChannel('oai-events'))
      dc.onopen = () => {
        this.dispatch({ kind: 'connected' })
        // Prime speaks first. No per-response instructions here on purpose: they would replace
        // the session's, dropping the server-side greeting wording and the guardrails for this turn.
        this.send({ type: 'response.create' })
      }
      dc.onmessage = (m) => this.onServerEvent(JSON.parse(m.data))

      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      const r = await fetch(CALLS_URL, {
        method: 'POST',
        body: offer.sdp,
        headers: { Authorization: `Bearer ${client_secret}`, 'Content-Type': 'application/sdp' },
      })
      if (!r.ok) throw new Error(`OpenAI refused the call (${r.status}).`)
      await pc.setRemoteDescription({ type: 'answer', sdp: await r.text() })
    } catch (err) {
      this.fail(micErrorMessage(err))
    }
  }

  private send(e: object) {
    if (this.dc?.readyState === 'open') this.dc.send(JSON.stringify(e))
  }

  private async makeClonePlayer(ctx: AudioContext, token: string) {
    this.outAnalyser = ctx.createAnalyser()
    this.outAnalyser.fftSize = 512
    // Play through a local WebRTC hop so the browser's echo canceller removes Prime from the mic
    // (it ignores plain Web Audio output); fall back to direct playback if that isn't possible.
    try {
      const dest = ctx.createMediaStreamDestination()
      this.outAnalyser.connect(dest)
      const loop = await echoLoopback(dest.stream)
      const el = document.createElement('audio')
      el.autoplay = true
      el.setAttribute('playsinline', '')
      el.srcObject = loop.stream
      void el.play().catch(() => {})
      this.cloneOut = { el, close: loop.close }
    } catch (err) {
      console.warn('[Prime voice] echo loopback unavailable, playing directly', err)
      this.outAnalyser.disconnect()
      this.outAnalyser.connect(ctx.destination)
    }
    return new ClonePlayer(ctx, this.outAnalyser, (text, signal) => speak(text, token, signal), {
      // Reuse OpenAI's own playback events so the state machine needs no clone-specific states.
      started: () => {
        this.applyMic()
        this.watchForBargeIn(true)
        this.dispatch({ kind: 'server', event: { type: 'output_audio_buffer.started' } })
      },
      stopped: () => {
        this.watchForBargeIn(false)
        this.applyMic()
        this.dispatch({ kind: 'server', event: { type: 'output_audio_buffer.stopped' } })
      },
      failed: (msg) => console.warn('[Prime voice]', msg),
    })
  }

  /**
   * In clone mode Prime's audio is played by the page, not the WebRTC track, so the browser's
   * echo canceller may not remove it and Prime would hear itself. The mic is held closed while
   * Prime speaks. The user interrupts by talking over it (detected locally, see BargeIn) or with Stop speaking.
   */
  private applyMic() {
    const open = !this.userMuted && !this.clone?.speaking
    this.mic?.getAudioTracks().forEach((t) => (t.enabled = open))
  }

  /** While the cloned voice plays, listen locally (the mic is closed to OpenAI) for the user talking over it. */
  private watchForBargeIn(on: boolean) {
    if (this.bargeTimer) clearInterval(this.bargeTimer)
    this.bargeTimer = null
    if (!on || !this.micAnalyser) return
    this.bargeIn.reset()
    let ticks = 0
    this.bargeTimer = setInterval(() => {
      const lvl = this.rms(this.micAnalyser)
      const hit = !this.userMuted && this.bargeIn.update(lvl, 50)
      // One line a second (and on a hit), so a real-device problem can be read from the console.
      if (hit || ++ticks % 20 === 0) {
        const st = this.bargeIn.state
        console.debug(`[Prime barge-in] mic=${lvl.toFixed(3)} echo=${st.echo.toFixed(3)} need>${st.threshold.toFixed(3)}${hit ? ' -> INTERRUPT' : ''}`)
      }
      if (hit) this.interrupt()
    }, 50)
  }

  /** Cut Prime off mid-answer (clone mode). */
  interrupt() {
    if (!this.clone) return
    this.watchForBargeIn(false)
    this.clone.clear()
    this.send({ type: 'response.cancel' })
  }

  get cloned() {
    return this.clone !== null
  }

  private async onServerEvent(e: { type: string; [k: string]: any }) {
    this.dispatch({ kind: 'server', event: e })
    if (this.clone) {
      if (e.type === 'response.output_text.delta') this.clone.push(e.delta || '')
      else if (e.type === 'response.output_text.done') this.clone.finish()
      else if (e.type === 'input_audio_buffer.speech_started') this.clone.clear()
    }
    if (e.type === 'response.function_call_arguments.done' && e.name === 'search_book') {
      let query = ''
      try {
        query = JSON.parse(e.arguments || '{}').query || ''
      } catch {
        /* fall through with empty query */
      }
      let output: object
      try {
        const res = await searchBook(query, 4)
        this.dispatch({ kind: 'searchResult', found: res.results[0] ? sourceLabel(res.results[0]) : null })
        output = {
          low_confidence: res.low_confidence,
          passages: res.results.map((p) => ({ where: p.location, text: p.text })),
        }
      } catch (err) {
        this.dispatch({ kind: 'searchResult', found: null })
        output = { error: `Book search failed: ${(err as Error).message}` }
      }
      this.send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: e.call_id, output: JSON.stringify(output) } })
      this.send({ type: 'response.create' })
    }
  }

  setMuted(muted: boolean) {
    this.userMuted = muted
    this.applyMic()
  }

  /** 0..1 loudness of whoever is talking, for the orb. */
  private rms(a: AnalyserNode | null) {
    if (!a) return 0
    a.getByteTimeDomainData(this.buf)
    let sum = 0
    for (let i = 0; i < this.buf.length; i++) {
      const v = (this.buf[i] - 128) / 128
      sum += v * v
    }
    return Math.sqrt(sum / this.buf.length)
  }

  level(): number {
    const rms = (a: AnalyserNode | null) => this.rms(a)
    // Speech RMS sits around 0.02–0.15; a square-root curve lifts quiet speech so the orb visibly reacts.
    // A small noise floor keeps a quiet room from holding the orb slightly inflated.
    const raw = Math.max(0, Math.max(rms(this.micAnalyser), rms(this.outAnalyser)) - 0.008)
    return Math.min(1, Math.sqrt(raw * 6))
  }

  private fail(message: string) {
    this.teardown()
    this.dispatch({ kind: 'error', message })
  }

  stop() {
    this.teardown()
    this.dispatch({ kind: 'ended' })
  }

  private teardown() {
    this.watchForBargeIn(false)
    this.clone?.clear()
    this.clone = null
    this.dc?.close()
    this.pc?.getSenders().forEach((s) => s.track?.stop())
    this.pc?.close()
    this.mic?.getTracks().forEach((t) => t.stop())
    this.micTap?.getTracks().forEach((t) => t.stop())
    this.micTap = null
    if (this.cloneOut) {
      this.cloneOut.el.srcObject = null
      this.cloneOut.close()
      this.cloneOut = null
    }
    if (this.audioEl) this.audioEl.srcObject = null
    void this.ctx?.close().catch(() => {})
    this.pc = this.dc = this.mic = this.audioEl = this.ctx = this.micAnalyser = this.outAnalyser = null
  }
}
