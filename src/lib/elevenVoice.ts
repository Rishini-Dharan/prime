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
  private stopped = false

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
        onModeChange: ({ mode }) =>
          this.server({ type: mode === 'speaking' ? 'output_audio_buffer.started' : 'output_audio_buffer.stopped' }),
        onMessage: (m) => {
          const id = `el-${++this.turn}`
          if (m.role === 'user') {
            this.server({ type: 'conversation.item.input_audio_transcription.completed', item_id: id, transcript: m.message })
          } else {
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
    void this.conv?.endSession()
    this.conv = null
    this.dispatch({ kind: 'ended' })
  }
}
