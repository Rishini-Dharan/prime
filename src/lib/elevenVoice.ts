import { Conversation, type VoiceConversation } from '@elevenlabs/client'
import { createElevenSession } from './api'
import type { VoiceAction } from './voiceState'

/**
 * Voice call run entirely by ElevenLabs Agents: listening, turn-taking, the reply and the author's
 * cloned voice, with echo cancellation and interruptions handled by their SDK over WebRTC.
 * It drives the same reducer as the OpenAI client by translating SDK callbacks into the
 * event names that reducer already understands, so the orb and transcript work unchanged.
 */
export class ElevenVoice {
  readonly cloned = false // no "Stop speaking" button: talking over Prime interrupts it
  private conv: VoiceConversation | null = null
  private turn = 0
  /** Unique per call, so transcript ids from one call never match another's. */
  private readonly callId = Math.random().toString(36).slice(2, 8)
  private stopped = false
  /** Set from the moment the caller interrupts until Prime's next answer starts. */
  private silenced: 'no' | 'tail' | 'ready' = 'no'
  private unsilenceTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private dispatch: (a: VoiceAction) => void) {}

  private server(event: { type: string; [k: string]: unknown }) {
    this.dispatch({ kind: 'server', event })
  }

  async start() {
    this.dispatch({ kind: 'connecting' })
    try {
      const { conversation_token } = await createElevenSession()
      const conv = (await Conversation.startSession({
        conversationToken: conversation_token,
        connectionType: 'webrtc',
        onConnect: () => this.dispatch({ kind: 'connected' }),
        onDisconnect: () => {
          if (!this.stopped) this.dispatch({ kind: 'ended' })
        },
        onError: (message) => this.fail(`Voice error: ${message}`),
        onInterruption: () => this.silence(),
        onModeChange: ({ mode }) => {
          // After an interruption, the first 'speaking' once the caller's words are transcribed
          // is Prime's new answer, so it gets the volume back. Earlier 'speaking' is the old tail.
          if (mode === 'speaking' && this.silenced === 'ready') this.unsilence()
          this.server({ type: mode === 'speaking' ? 'output_audio_buffer.started' : 'output_audio_buffer.stopped' })
        },
        onMessage: (m) => {
          const id = `el-${this.callId}-${++this.turn}`
          if (m.role === 'user') {
            if (this.silenced === 'tail') this.silenced = 'ready'
            this.server({ type: 'conversation.item.input_audio_transcription.completed', item_id: id, transcript: m.message })
          } else {
            // The new answer's text arrives as it starts: unmute even if no fresh 'speaking' event comes.
            if (this.silenced === 'ready') this.unsilence()
            this.server({ type: 'response.output_text.done', item_id: id, text: m.message })
          }
        },
        onAgentToolRequest: (t) => {
          if (t.tool_name === 'search_book') this.server({ type: 'response.function_call_arguments.done', arguments: '{}' })
        },
        onAgentToolResponse: () => this.dispatch({ kind: 'searchResult', found: null }),
      })) as VoiceConversation
      if (this.stopped) {
        await conv.endSession()
        return
      }
      this.conv = conv
    } catch (err) {
      this.fail((err as Error).message || 'Could not start the voice call.')
    }
  }

  /**
   * WebRTC plays the agent's audio as a live stream, so when ElevenLabs registers an interruption
   * the audio already sent keeps playing (the SDK's own fade-and-flush only works over WebSocket).
   * Mute it the instant the caller cuts in, and turn it back up when the next answer begins.
   */
  private silence() {
    if (!this.conv) return
    this.conv.setVolume({ volume: 0 })
    this.silenced = 'tail'
    this.server({ type: 'output_audio_buffer.cleared' })
    if (this.unsilenceTimer) clearTimeout(this.unsilenceTimer)
    // Safety net: never leave Prime mute if a mode event goes missing.
    this.unsilenceTimer = setTimeout(() => this.unsilence(), 15000)
  }

  private unsilence() {
    if (this.unsilenceTimer) clearTimeout(this.unsilenceTimer)
    this.unsilenceTimer = null
    this.silenced = 'no'
    this.conv?.setVolume({ volume: 1 })
  }

  setMuted(muted: boolean) {
    this.conv?.setMicMuted(muted)
  }

  /** Talking over Prime already interrupts it; kept for parity with the OpenAI client. */
  interrupt() {}

  level(): number {
    if (!this.conv) return 0
    return Math.max(this.conv.getInputVolume(), this.conv.getOutputVolume())
  }

  private fail(message: string) {
    this.dispatch({ kind: 'error', message })
    void this.conv?.endSession()
    this.conv = null
  }

  stop() {
    this.stopped = true
    if (this.unsilenceTimer) clearTimeout(this.unsilenceTimer)
    void this.conv?.endSession()
    this.conv = null
    this.dispatch({ kind: 'ended' })
  }
}
