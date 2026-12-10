import { API_BASE } from './config'
import { createNdjsonParser } from './ndjson'

export interface Source {
  chunk_id: number
  chapter_num: number | null
  chapter_title: string
  section: string
  location: string
  position_pct: number
  /** Real page number when the indexed book is a PDF; null for this EPUB. */
  page?: number | null
  score: number
  text: string
}

export interface Health {
  status: string
  title: string
  author: string
  description: string
  chunk_count: number
  starters?: string[]
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export type ChatEvent =
  | { type: 'sources'; sources: Source[]; low_confidence: boolean }
  | { type: 'delta'; text: string }
  | { type: 'error'; message: string }
  | { type: 'done' }

async function errorText(r: Response): Promise<string> {
  try {
    const j = await r.json()
    return typeof j.detail === 'string' ? j.detail : `Request failed (${r.status})`
  } catch {
    return `Request failed (${r.status})`
  }
}

export async function getHealth(signal?: AbortSignal): Promise<Health> {
  const r = await fetch(`${API_BASE}/api/health`, { signal })
  if (!r.ok) throw new Error(await errorText(r))
  return r.json()
}

export async function searchBook(query: string, topK = 4) {
  const r = await fetch(`${API_BASE}/api/rag/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: query.slice(0, 500), top_k: topK }),
  })
  if (!r.ok) throw new Error(await errorText(r))
  return (await r.json()) as { results: Source[]; low_confidence: boolean }
}

export async function streamChat(messages: ChatMessage[], onEvent: (e: ChatEvent) => void, opts: { signal?: AbortSignal } = {}) {
  const r = await fetch(`${API_BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages }),
    signal: opts.signal,
  })
  if (!r.ok || !r.body) throw new Error(await errorText(r))
  const parser = createNdjsonParser<ChatEvent>(onEvent)
  const reader = r.body.getReader()
  const dec = new TextDecoder()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parser.push(dec.decode(value, { stream: true }))
  }
  parser.flush()
}

export async function createRealtimeSession() {
  const r = await fetch(`${API_BASE}/api/realtime/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  })
  if (!r.ok) throw new Error(await errorText(r))
  return (await r.json()) as { client_secret: string; model: string; voice?: 'openai' | 'clone'; tts_token?: string | null }
}

/** Wakes the cloned-voice server if it's asleep, so it's ready by the time the user taps Start. */
export async function voiceStatus() {
  const r = await fetch(`${API_BASE}/api/voice/status`, { method: 'POST' })
  if (!r.ok) throw new Error(await errorText(r))
  return (await r.json()) as { provider: 'openai' | 'clone'; ready: boolean; server: string }
}

/** One sentence of Prime's answer, spoken in the cloned voice (WAV bytes). */
export async function speak(text: string, token: string, signal?: AbortSignal) {
  const r = await fetch(`${API_BASE}/api/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: text.slice(0, 600), token }),
    signal,
  })
  if (!r.ok) throw new Error(await errorText(r))
  return r.arrayBuffer()
}

/** A one-call token for the ElevenLabs voice agent (test path). The API key stays on the server. */
export async function createElevenSession() {
  const r = await fetch(`${API_BASE}/api/eleven/session`, { method: 'POST' })
  if (!r.ok) throw new Error(await errorText(r))
  return (await r.json()) as { conversation_token: string }
}
