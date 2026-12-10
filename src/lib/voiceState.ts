/** Pure state machine for the live voice call. The WebRTC client feeds it events. */

export type VoiceStatus = 'idle' | 'connecting' | 'listening' | 'hearing' | 'thinking' | 'searching' | 'speaking' | 'error'

export interface Turn {
  id: string
  role: 'user' | 'assistant'
  text: string
  final: boolean
}

export interface VoiceState {
  status: VoiceStatus
  transcript: Turn[]
  /** The search in flight, or the last one's result label while it is shown. */
  search: { query: string; found: string | null } | null
  error: string | null
}

export type VoiceAction =
  | { kind: 'connecting' }
  | { kind: 'connected' }
  | { kind: 'server'; event: { type: string; [k: string]: any } }
  | { kind: 'searchResult'; found: string | null }
  | { kind: 'error'; message: string }
  | { kind: 'ended' }

export const initialVoiceState: VoiceState = { status: 'idle', transcript: [], search: null, error: null }

function upsert(list: Turn[], id: string, role: Turn['role'], patch: (t: Turn) => Partial<Turn>): Turn[] {
  const i = list.findIndex((t) => t.id === id)
  if (i === -1) {
    const fresh: Turn = { id, role, text: '', final: false }
    return [...list, { ...fresh, ...patch(fresh) }]
  }
  const next = list.slice()
  next[i] = { ...list[i], ...patch(list[i]) }
  return next
}

export function voiceReducer(s: VoiceState, a: VoiceAction): VoiceState {
  switch (a.kind) {
    case 'connecting':
      // Every call starts fresh: a reconnect never shows (or overwrites) the previous call's lines.
      return { ...s, status: 'connecting', error: null, search: null, transcript: [] }
    case 'connected':
      return { ...s, status: 'listening' }
    case 'ended':
      return { ...s, status: 'idle', search: null }
    case 'error':
      return { ...s, status: 'error', error: a.message, search: null }
    case 'searchResult':
      return s.search ? { ...s, search: { ...s.search, found: a.found }, status: 'thinking' } : s
    case 'server':
      return serverEvent(s, a.event)
  }
}

function serverEvent(s: VoiceState, e: { type: string; [k: string]: any }): VoiceState {
  if (s.status === 'idle' || s.status === 'error') return s
  switch (e.type) {
    case 'input_audio_buffer.speech_started':
      // Placeholder keeps the user's turn in spoken order even though its text arrives later.
      return { ...s, status: 'hearing', transcript: upsert(s.transcript, e.item_id, 'user', () => ({})) }
    case 'input_audio_buffer.speech_stopped':
      return { ...s, status: 'thinking' }
    case 'conversation.item.input_audio_transcription.delta':
      return { ...s, transcript: upsert(s.transcript, e.item_id, 'user', (t) => ({ text: t.text + (e.delta || '') })) }
    case 'conversation.item.input_audio_transcription.completed':
      return { ...s, transcript: upsert(s.transcript, e.item_id, 'user', () => ({ text: (e.transcript || '').trim(), final: true })) }
    case 'response.function_call_arguments.done': {
      let query = ''
      try {
        query = JSON.parse(e.arguments || '{}').query || ''
      } catch {
        /* malformed arguments: show a generic search */
      }
      return { ...s, status: 'searching', search: { query, found: null } }
    }
    case 'response.output_text.delta': // cloned voice: OpenAI sends text, the page speaks it
    case 'response.output_audio_transcript.delta':
      return { ...s, transcript: upsert(s.transcript, e.item_id, 'assistant', (t) => ({ text: t.text + (e.delta || '') })) }
    case 'response.output_audio_transcript.done':
    case 'response.output_text.done':
      return { ...s, transcript: upsert(s.transcript, e.item_id, 'assistant', () => ({ text: e.transcript ?? e.text ?? '', final: true })) }
    case 'output_audio_buffer.started':
      return { ...s, status: 'speaking', search: null }
    case 'output_audio_buffer.stopped':
    case 'output_audio_buffer.cleared':
      return { ...s, status: 'listening' }
    case 'error':
      // Non-fatal server errors (e.g. a cancelled response) shouldn't end the call.
      return s
    default:
      return s
  }
}

/** Plain-language status for the UI. */
export function statusLabel(s: VoiceState, noun = 'book'): string {
  switch (s.status) {
    case 'idle':
      return 'Ready when you are'
    case 'connecting':
      return 'Connecting…'
    case 'listening':
      return 'Listening'
    case 'hearing':
      return 'Hearing you…'
    case 'thinking':
      return 'Thinking…'
    case 'searching':
      return `Searching the ${noun}…`
    case 'speaking':
      return 'Speaking'
    case 'error':
      return 'Call ended'
  }
}
