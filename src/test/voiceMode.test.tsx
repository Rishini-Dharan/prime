import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { VoiceAction } from '../lib/voiceState'

// Fake WebRTC client: lets the test push server events the way the data channel would.
let dispatchRef: ((a: VoiceAction) => void) | null = null
vi.mock('../lib/realtime', () => ({
  RealtimeVoice: class {
    constructor(dispatch: (a: VoiceAction) => void) {
      dispatchRef = dispatch
    }
    async start() {
      dispatchRef!({ kind: 'connecting' })
      dispatchRef!({ kind: 'connected' })
    }
    stop() {
      dispatchRef!({ kind: 'ended' })
    }
    setMuted() {}
    level() {
      return 0
    }
  },
}))

import { VoiceMode } from '../components/VoiceMode'

const server = (type: string, extra: object = {}) => act(() => dispatchRef!({ kind: 'server', event: { type, ...extra } }))

afterEach(() => {
  Element.prototype.scrollIntoView = () => {}
})

describe('VoiceMode', () => {
  it('survives transcript updates when scrollIntoView returns a Promise (current Chrome)', async () => {
    // Regression: an effect that implicitly returned this Promise crashed React → blank screen.
    Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as any
    const onActive = vi.fn()
    const { unmount } = render(<VoiceMode onActiveChange={onActive} />)

    await act(async () => fireEvent.click(screen.getByRole('button', { name: /start conversation/i })))
    expect(onActive).toHaveBeenLastCalledWith(true)

    server('input_audio_buffer.speech_started', { item_id: 'u1' })
    server('conversation.item.input_audio_transcription.completed', { item_id: 'u1', transcript: 'What is day four?' })
    server('response.function_call_arguments.done', { name: 'search_book', arguments: '{"query":"day 4"}' })
    expect(screen.getByText(/Searching “day 4”/)).toBeInTheDocument()
    server('response.output_audio_transcript.delta', { item_id: 'a1', delta: 'Day four is about breathing space.' })
    server('output_audio_buffer.started')

    expect(screen.getByText('What is day four?')).toBeInTheDocument()
    expect(screen.getByText('Day four is about breathing space.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /end call/i })).toBeInTheDocument()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: /end call/i })))
    expect(screen.getByRole('button', { name: /start conversation/i })).toBeInTheDocument()
    unmount() // runs every effect cleanup; must not throw
  })

  it('animates the orb per state and never scrolls the page to the transcript', async () => {
    const pageScroll = vi.fn()
    Element.prototype.scrollIntoView = pageScroll
    render(<VoiceMode />)
    const orb = screen.getByTestId('orb')
    expect(orb).toHaveAttribute('data-state', 'idle')

    await act(async () => fireEvent.click(screen.getByRole('button', { name: /start conversation/i })))
    expect(orb).toHaveAttribute('data-state', 'listening')
    // three wavy rings, each a closed SVG path the frame loop redraws
    const rings = orb.querySelectorAll('svg.orb-waves path')
    expect(rings).toHaveLength(3)
    rings.forEach((p) => expect(p.getAttribute('d')).toMatch(/^M.*Z$/))

    server('input_audio_buffer.speech_started', { item_id: 'u1' })
    expect(orb).toHaveAttribute('data-state', 'hearing')
    server('response.output_audio_transcript.delta', { item_id: 'a1', delta: 'First line.' })
    server('output_audio_buffer.started')
    expect(orb).toHaveAttribute('data-state', 'speaking')

    // The transcript follows inside its own box...
    const list = screen.getByTestId('transcript')
    Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 500 })
    Object.defineProperty(list, 'clientHeight', { configurable: true, value: 200 })
    server('response.output_audio_transcript.delta', { item_id: 'a1', delta: ' Second line.' })
    expect(list.scrollTop).toBe(500)

    // ...stops following once the reader scrolls up in it...
    list.scrollTop = 100
    fireEvent.scroll(list)
    server('response.output_audio_transcript.delta', { item_id: 'a1', delta: ' Third line.' })
    expect(list.scrollTop).toBe(100)

    // ...and never scrolls the page (which would push the orb out of view).
    expect(pageScroll).not.toHaveBeenCalled()
  })
})
