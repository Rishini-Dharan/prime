import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'

const HEALTH = {
  status: 'ok',
  title: 'The Midlife Recovery Reset',
  author: 'Alpa Raval',
  description: '',
  chunk_count: 163,
  starters: ['Why does morning light matter for sleep?'],
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => vi.restoreAllMocks())

describe('App (single book)', () => {
  it('opens straight on the book in voice mode, with no upload anywhere', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(HEALTH))
    render(<App />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Server Online' })).toBeInTheDocument())
    expect(screen.getAllByText('The Midlife Recovery Reset').length).toBeGreaterThan(0)
    expect(screen.getByRole('tab', { name: /Live voice/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: /Start conversation/ })).toBeInTheDocument()
    expect(screen.queryByLabelText(/upload/i)).toBeNull()
    expect(screen.queryByText(/different document/i)).toBeNull()
  })

  it('text chat offers the book starters from the server', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json(HEALTH))
    render(<App />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Server Online' })).toBeInTheDocument())
    await act(async () => fireEvent.click(screen.getByRole('tab', { name: /Text chat/ })))
    expect(screen.getByRole('button', { name: 'Why does morning light matter for sleep?' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Ask the book…')).toBeInTheDocument()
  })

  it('shows a clear offline message when the server is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))
    render(<App />)
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/isn't responding/))
  })
})
