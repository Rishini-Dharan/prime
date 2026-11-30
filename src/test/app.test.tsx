import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'

const HEALTH = { status: 'ok', title: 'The Midlife Recovery Reset', author: 'Alpa Raval', description: '', chunk_count: 163, sample_starters: ['Sample Q?'] }
const DOC = { index_id: 'abc123def456', title: 'garden guide', author: '', chunk_count: 4, starters: ['How do I stop aphids?', 'What soil do tomatoes need?'] }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function mockApi(routes: Record<string, () => Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    const hit = Object.keys(routes).find((k) => url.includes(k))
    if (!hit) throw new Error(`unexpected fetch ${url}`)
    return routes[hit]()
  })
}

beforeEach(() => history.replaceState(null, '', '/'))
afterEach(() => vi.restoreAllMocks())

describe('App (upload-first)', () => {
  it('opens on the upload screen with the sample book as a fallback', async () => {
    mockApi({ '/api/health': () => json(HEALTH) })
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Ask any book or document.' })).toBeInTheDocument()
    expect(screen.getByLabelText('Upload a document')).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).toBeNull() // no chat UI until there's something to ask

    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Try the sample book/ })))
    expect(location.hash).toBe('#sample')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sample Q?' })).toBeInTheDocument())
  })

  it('uploads a file, shows generated starters, and puts the doc in the URL for sharing', async () => {
    mockApi({ '/api/health': () => json(HEALTH), '/api/upload': () => json(DOC), '/api/doc/': () => json(DOC) })
    render(<App />)
    const file = new File(['Aphids dislike garlic.'], 'garden guide.txt', { type: 'text/plain' })
    await act(async () => fireEvent.change(screen.getByLabelText('Upload a document'), { target: { files: [file] } }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'How do I stop aphids?' })).toBeInTheDocument())
    expect(location.hash).toBe('#doc=abc123def456')
    expect(screen.getByPlaceholderText('Ask the document…')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sample Q?' })).toBeNull()

    // "Open a different document" returns to the upload screen
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Open a different document' })))
    expect(screen.getByRole('heading', { name: 'Ask any book or document.' })).toBeInTheDocument()
  })

  it('opens a shared #doc link on another device', async () => {
    history.replaceState(null, '', '/#doc=abc123def456')
    mockApi({ '/api/health': () => json(HEALTH), '/api/doc/abc123def456': () => json(DOC) })
    render(<App />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'What soil do tomatoes need?' })).toBeInTheDocument())
  })

  it('explains an expired shared link and falls back to upload', async () => {
    history.replaceState(null, '', '/#doc=deadbeef0000')
    mockApi({ '/api/health': () => json(HEALTH), '/api/doc/': () => json({ detail: 'expired' }, 404) })
    render(<App />)
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/no longer loaded/))
    expect(location.hash).toBe('')
    expect(screen.getByLabelText('Upload a document')).toBeInTheDocument()
  })
})
