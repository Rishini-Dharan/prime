import { describe, expect, it } from 'vitest'
import { initialVoiceState, statusLabel, voiceReducer, type VoiceAction, type VoiceState } from '../lib/voiceState'

const run = (actions: VoiceAction[], s: VoiceState = initialVoiceState) => actions.reduce(voiceReducer, s)
const ev = (type: string, extra: object = {}): VoiceAction => ({ kind: 'server', event: { type, ...extra } })

describe('voiceReducer', () => {
  it('walks a full turn: listening → hearing → thinking → searching → speaking → listening', () => {
    const seen: string[] = []
    let s = initialVoiceState
    for (const a of [
      { kind: 'connecting' } as VoiceAction,
      { kind: 'connected' } as VoiceAction,
      ev('input_audio_buffer.speech_started', { item_id: 'u1' }),
      ev('input_audio_buffer.speech_stopped'),
      ev('response.function_call_arguments.done', { arguments: '{"query":"morning light"}' }),
      { kind: 'searchResult', found: 'Ch. 6' } as VoiceAction,
      ev('output_audio_buffer.started'),
      ev('output_audio_buffer.stopped'),
    ]) {
      s = voiceReducer(s, a)
      seen.push(s.status)
    }
    expect(seen).toEqual(['connecting', 'listening', 'hearing', 'thinking', 'searching', 'thinking', 'speaking', 'listening'])
  })

  it('records the search query and its result, then clears it when speech starts', () => {
    let s = run([{ kind: 'connecting' }, { kind: 'connected' }, ev('response.function_call_arguments.done', { arguments: '{"query":"protein"}' })])
    expect(s.search).toEqual({ query: 'protein', found: null })
    expect(statusLabel(s)).toBe('Searching the book…')
    s = voiceReducer(s, { kind: 'searchResult', found: 'Ch. 8 · Key Takeaways' })
    expect(s.search?.found).toBe('Ch. 8 · Key Takeaways')
    s = voiceReducer(s, ev('output_audio_buffer.started'))
    expect(s.search).toBeNull()
  })

  it('keeps the user turn in spoken order even when its transcript arrives late', () => {
    const s = run([
      { kind: 'connecting' },
      { kind: 'connected' },
      ev('input_audio_buffer.speech_started', { item_id: 'u1' }),
      ev('response.output_audio_transcript.delta', { item_id: 'a1', delta: 'Morning ' }),
      ev('response.output_audio_transcript.delta', { item_id: 'a1', delta: 'light helps.' }),
      ev('conversation.item.input_audio_transcription.completed', { item_id: 'u1', transcript: ' Why light? ' }),
      ev('response.output_audio_transcript.done', { item_id: 'a1', transcript: 'Morning light helps.' }),
    ])
    expect(s.transcript.map((t) => [t.role, t.text, t.final])).toEqual([
      ['user', 'Why light?', true],
      ['assistant', 'Morning light helps.', true],
    ])
  })

  it('tolerates malformed tool arguments', () => {
    const s = run([{ kind: 'connecting' }, { kind: 'connected' }, ev('response.function_call_arguments.done', { arguments: '{oops' })])
    expect(s.status).toBe('searching')
    expect(s.search?.query).toBe('')
  })

  it('ignores server events after the call ends and keeps errors readable', () => {
    let s = run([{ kind: 'connecting' }, { kind: 'error', message: 'Mic blocked' }])
    expect(s.error).toBe('Mic blocked')
    s = voiceReducer(s, ev('output_audio_buffer.started'))
    expect(s.status).toBe('error')
    s = run([{ kind: 'connecting' }, { kind: 'connected' }, { kind: 'ended' }])
    expect(voiceReducer(s, ev('input_audio_buffer.speech_started', { item_id: 'x' })).status).toBe('idle')
  })

  it('starts each new call with an empty transcript', () => {
    const s = run([
      { kind: 'connecting' },
      { kind: 'connected' },
      ev('conversation.item.input_audio_transcription.completed', { item_id: 'a', transcript: 'first call' }),
      { kind: 'ended' },
      { kind: 'connecting' },
    ])
    expect(s.transcript).toEqual([])
  })
})
