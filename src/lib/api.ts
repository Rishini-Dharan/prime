import { API_BASE } from './config'
import { createNdjsonParser } from './ndjson'

export interface Source {
  chunk_id: number
  chapter_num: number | null
  chapter_title: string
  section: string
  location: string
  position_pct: number
  /** Real page number (PDF uploads only). */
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
  sample_starters?: string[]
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

export async function searchBook(query: string, indexId?: string | null, topK = 4) {
  const r = await fetch(`${API_BASE}/api/rag/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, top_k: topK, index_id: indexId || null }),
  })
  if (!r.ok) throw new Error(await errorText(r))
  return (await r.json()) as { results: Source[]; low_confidence: boolean }
}

export async function streamChat(
  messages: ChatMessage[],
  onEvent: (e: ChatEvent) => void,
  opts: { indexId?: string | null; signal?: AbortSignal } = {},
) {
  const r = await fetch(`${API_BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, index_id: opts.indexId || null }),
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

export async function createRealtimeSession(indexId?: string | null) {
  const r = await fetch(`${API_BASE}/api/realtime/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ index_id: indexId || null }),
  })
  if (!r.ok) throw new Error(await errorText(r))
  return (await r.json()) as { client_secret: string; model: string }
}

export interface DocMeta {
  index_id: string
  title: string
  author: string
  chunk_count: number
  /** Questions generated from this document's content; may be empty. */
  starters: string[]
}

export async function uploadDocument(file: File): Promise<DocMeta> {
  const fd = new FormData()
  fd.append('file', file)
  const r = await fetch(`${API_BASE}/api/upload`, { method: 'POST', body: fd })
  if (!r.ok) throw new Error(await errorText(r))
  return r.json()
}

/** Re-open an uploaded document from a shared link. Throws if it has expired. */
export async function getDoc(indexId: string): Promise<DocMeta> {
  const r = await fetch(`${API_BASE}/api/doc/${encodeURIComponent(indexId)}`)
  if (!r.ok) throw new Error(await errorText(r))
  return r.json()
}
