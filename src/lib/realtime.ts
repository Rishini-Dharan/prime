import { createRealtimeSession, searchBook } from './api'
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
  private audioEl: HTMLAudioElement | null = null
  private ctx: AudioContext | null = null
  private micAnalyser: AnalyserNode | null = null
  private outAnalyser: AnalyserNode | null = null
  private buf = new Uint8Array(256)

  constructor(
    private dispatch: (a: VoiceAction) => void,
    private indexId: string | null,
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
        this.ctx.createMediaStreamSource(this.mic).connect(this.micAnalyser)
      }

      const { client_secret } = await createRealtimeSession(this.indexId)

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
        // Greet first so the demo starts with a voice, not silence.
        this.send({
          type: 'response.create',
          response: { instructions: 'Greet the listener in one short, warm sentence and invite a question about the book. Do not search yet.' },
        })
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

  private async onServerEvent(e: { type: string; [k: string]: any }) {
    this.dispatch({ kind: 'server', event: e })
    if (e.type === 'response.function_call_arguments.done' && e.name === 'search_book') {
      let query = ''
      try {
        query = JSON.parse(e.arguments || '{}').query || ''
      } catch {
        /* fall through with empty query */
      }
      let output: object
      try {
        const res = await searchBook(query, this.indexId, 4)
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
    this.mic?.getAudioTracks().forEach((t) => (t.enabled = !muted))
  }

  /** 0..1 loudness of whoever is talking, for the orb. */
  level(): number {
    const rms = (a: AnalyserNode | null) => {
      if (!a) return 0
      a.getByteTimeDomainData(this.buf)
      let sum = 0
      for (let i = 0; i < this.buf.length; i++) {
        const v = (this.buf[i] - 128) / 128
        sum += v * v
      }
      return Math.sqrt(sum / this.buf.length)
    }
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
    this.dc?.close()
    this.pc?.getSenders().forEach((s) => s.track?.stop())
    this.pc?.close()
    this.mic?.getTracks().forEach((t) => t.stop())
    if (this.audioEl) this.audioEl.srcObject = null
    void this.ctx?.close().catch(() => {})
    this.pc = this.dc = this.mic = this.audioEl = this.ctx = this.micAnalyser = this.outAnalyser = null
  }
}
