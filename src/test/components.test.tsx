import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChatMode, SAMPLE_STARTERS as STARTERS, type UiMessage } from '../components/ChatMode'
import { ShareModal } from '../components/ShareModal'

afterEach(() => vi.restoreAllMocks())

describe('ShareModal', () => {
  it('shows a typeable short URL and copies the full link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<ShareModal open onClose={() => {}} url="https://tinyurl.com/prime-book" />)
    expect(screen.getByTestId('short-url')).toHaveTextContent('tinyurl.com/prime-book')
    expect(screen.getByTitle('QR code for Prime')).toBeInTheDocument()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /copy link/i })))
    expect(writeText).toHaveBeenCalledWith('https://tinyurl.com/prime-book')
    expect(screen.getByText('Copied!')).toBeInTheDocument()
  })

  it('closes on Escape', () => {
    const onClose = vi.fn()
    render(<ShareModal open onClose={onClose} url="https://x.y/z" />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
})

function streamResponse(lines: object[]) {
  const enc = new TextEncoder()
  const body = lines.map((l) => JSON.stringify(l) + '\n').join('')
  // Split mid-line to prove the client buffers partial events.
  const parts = [body.slice(0, 37), body.slice(37)]
  return new Response(
    new ReadableStream({
      start(c) {
        parts.forEach((p) => c.enqueue(enc.encode(p)))
        c.close()
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } },
  )
}

function Harness({ indexId = null, title = 'The Midlife Recovery Reset', starters = STARTERS }: { indexId?: string | null; title?: string; starters?: string[] }) {
  const [messages, setMessages] = useState<UiMessage[]>([])
  return <ChatMode messages={messages} setMessages={setMessages} indexId={indexId} bookTitle={title} starters={starters} />
}

describe('ChatMode wording', () => {
  it('talks about "the book" and offers book starters by default', () => {
    render(<Harness />)
    expect(screen.getByPlaceholderText('Ask the book…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: STARTERS[0] })).toBeInTheDocument()
  })

  it('talks about "the document" and hides book-specific starters for uploads', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      streamResponse([
        { type: 'sources', low_confidence: false, sources: [{ chunk_id: 1, chapter_num: 2, chapter_title: 'Pests', section: 'Body', location: 'x', position_pct: 90, page: 4, score: 0.7, text: 'Aphids dislike garlic spray.' }] },
        { type: 'delta', text: 'Use garlic spray [1].' },
        { type: 'done' },
      ]),
    )
    render(<Harness indexId="abc" title="garden guide" starters={[]} />)
    expect(screen.getByPlaceholderText('Ask the document…')).toBeInTheDocument()
    expect(screen.getByText('Ask the document')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: STARTERS[0] })).toBeNull()

    fireEvent.change(screen.getByLabelText('Ask a question about the document'), { target: { value: 'aphids?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(screen.getByText('Sources from the document')).toBeInTheDocument())
    fireEvent.click(screen.getByText('Sources from the document'))
    await waitFor(() => expect(screen.getByText('Page 4')).toBeInTheDocument())
    expect(screen.getByText('Ch. 2 · p. 4')).toBeInTheDocument()
  })
})

describe('ChatMode', () => {
  it('streams an answer from a starter chip, links citations, and reveals sources', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      streamResponse([
        {
          type: 'sources',
          low_confidence: false,
          sources: [
            { chunk_id: 74, chapter_num: 6, chapter_title: 'Sleep as the Ultimate Recovery Tool', section: 'Action Steps', location: 'x', position_pct: 46, score: 0.6, text: 'Get morning light within an hour of waking.' },
          ],
        },
        { type: 'delta', text: 'Morning light sets your rhythm ' },
        { type: 'delta', text: '[1].' },
        { type: 'done' },
      ]),
    )
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: STARTERS[2] }))

    await waitFor(() => expect(screen.getByText(/Morning light sets your rhythm/)).toBeInTheDocument())
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)
    expect(body.messages).toEqual([{ role: 'user', content: STARTERS[2] }])

    const chip = await screen.findByRole('button', { name: 'Show source 1' })
    fireEvent.click(chip)
    await waitFor(() => expect(screen.getByText('Get morning light within an hour of waking.')).toBeInTheDocument())
    expect(screen.getByText('Ch. 6 · Action Steps')).toBeInTheDocument()
  })

  it('shows a readable error when the server is unreachable', async () => {
    Element.prototype.scrollIntoView = vi.fn()
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))
    render(<Harness />)
    fireEvent.change(screen.getByLabelText(/ask a question/i), { target: { value: 'Hello?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(screen.getByText(/Couldn't reach Prime: Failed to fetch/)).toBeInTheDocument())
  })
})
