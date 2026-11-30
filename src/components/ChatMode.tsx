import { motion } from 'framer-motion'
import { ArrowUp, RotateCcw, Square } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { streamChat, type Source } from '../lib/api'
import { linkCitations } from '../lib/citations'
import { Sources } from './Sources'

export interface UiMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources?: Source[]
  lowConfidence?: boolean
  streaming?: boolean
  error?: string
}

// Sample-book starters, each verified to retrieve the right section (backend/test_rag.py).
// The backend sends the same list in /api/health; this copy covers a slow or failed health check.
export const SAMPLE_STARTERS = [
  'Why am I exhausted even when I eat well and exercise?',
  'What do I do on Day 4 of the Seven-Day Reset?',
  'Why does morning light matter for sleep?',
  'Which breathing practices calm stress?',
]

let seq = 0
const uid = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`

function AssistantMessage({ m, noun }: { m: UiMessage; noun: string }) {
  const [focus, setFocus] = useState<{ i: number; nonce: number } | null>(null)
  const md = linkCitations(m.content, m.sources?.length ?? 0)
  return (
    <div>
      {m.content ? (
        <div className={`prose-answer ${m.streaming ? 'caret' : ''}`}>
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              a: ({ href, children }) => {
                const n = href?.match(/^#src-(\d+)$/)?.[1]
                if (n)
                  return (
                    <button className="cite" aria-label={`Show source ${n}`} onClick={() => setFocus({ i: Number(n), nonce: Date.now() })}>
                      {children}
                    </button>
                  )
                return (
                  <a href={href} target="_blank" rel="noreferrer" className="text-teal underline">
                    {children}
                  </a>
                )
              },
            }}
          >
            {md}
          </ReactMarkdown>
        </div>
      ) : m.streaming ? (
        <p className="flex items-center gap-2 text-[15px] text-ink-muted">
          <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-copper" />
          {m.sources ? 'Reading the passages…' : `Searching the ${noun}…`}
        </p>
      ) : null}
      {m.error && <p className="mt-2 rounded-card border border-terracotta/30 bg-terracotta/5 px-3 py-2 text-[14px] text-terracotta">{m.error}</p>}
      {m.sources && !m.streaming && <Sources sources={m.sources} msgId={m.id} lowConfidence={!!m.lowConfidence} focus={focus} noun={noun} />}
    </div>
  )
}

interface Props {
  messages: UiMessage[]
  setMessages: React.Dispatch<React.SetStateAction<UiMessage[]>>
  indexId: string | null
  bookTitle: string
  /** Suggested first questions: the sample's list, or ones generated from the upload. */
  starters: string[]
}

export function ChatMode({ messages, setMessages, indexId, bookTitle, starters }: Props) {
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const stickRef = useRef(true)
  // Uploaded files are 'documents'; the built-in title is 'the book'.
  const noun = indexId ? 'document' : 'book'

  // Follow the stream only while the reader is at the bottom; don't yank them back if they scrolled up.
  useEffect(() => {
    if (stickRef.current) endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages])

  useEffect(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`
    ta.style.overflowY = ta.scrollHeight > 140 ? 'auto' : 'hidden'
  }, [input])

  async function send(text: string) {
    const q = text.trim()
    if (!q || busy) return
    stickRef.current = true
    const user: UiMessage = { id: uid(), role: 'user', content: q }
    const bot: UiMessage = { id: uid(), role: 'assistant', content: '', streaming: true }
    const history = [...messages.filter((m) => !m.error || m.content), user].map((m) => ({ role: m.role, content: m.content }))
    setMessages((ms) => [...ms, user, bot])
    setInput('')
    setBusy(true)
    const ctl = new AbortController()
    abortRef.current = ctl
    const patch = (p: Partial<UiMessage> | ((m: UiMessage) => Partial<UiMessage>)) =>
      setMessages((ms) => ms.map((m) => (m.id === bot.id ? { ...m, ...(typeof p === 'function' ? p(m) : p) } : m)))
    try {
      await streamChat(
        history,
        (e) => {
          if (e.type === 'sources') patch({ sources: e.sources, lowConfidence: e.low_confidence })
          else if (e.type === 'delta') patch((m) => ({ content: m.content + e.text }))
          else if (e.type === 'error') patch({ error: e.message })
        },
        { indexId, signal: ctl.signal },
      )
    } catch (err) {
      if ((err as Error).name !== 'AbortError')
        patch({ error: `Couldn't reach Prime: ${(err as Error).message}. Check your connection and try again.` })
    } finally {
      patch({ streaming: false })
      setBusy(false)
      abortRef.current = null
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send(input)
    }
  }

  const empty = messages.length === 0
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className="scroll-thin min-h-0 flex-1 overflow-y-auto"
        onScroll={(e) => {
          const el = e.currentTarget
          stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }}
      >
        <div className="mx-auto w-full max-w-[720px] px-4 pb-6 pt-6 sm:px-6">
          {empty ? (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="pt-[6vh]">
              <p className="label">Ask the {noun}</p>
              <h2 className="mt-2 font-serif text-[34px] leading-[1.1] text-forest-deep sm:text-[44px]">
                What would you like to know from <em className="text-terracotta">{bookTitle}</em>?
              </h2>
              <p className="mt-3 max-w-[52ch] text-[15px] leading-relaxed text-ink-muted">
                Every answer comes from the {noun}, with where it came from. If the {noun} doesn't cover something, Prime will say so.
              </p>
              {starters.length > 0 && (
              <ul className="mt-7 grid gap-2.5 sm:grid-cols-2">
                {starters.map((s) => (
                  <li key={s}>
                    <button
                      onClick={() => send(s)}
                      className="flex h-full min-h-[56px] w-full items-center rounded-card border border-paper-sand bg-paper-card px-4 py-3 text-left text-[15px] leading-snug text-forest-deep transition-colors hover:border-forest/35 hover:bg-white"
                    >
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
              )}
            </motion.div>
          ) : (
            <ol className="space-y-7">
              {messages.map((m) => (
                <motion.li key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                  {m.role === 'user' ? (
                    <div className="flex justify-end">
                      <p className="max-w-[85%] whitespace-pre-wrap rounded-card rounded-br-[2px] bg-forest px-4 py-2.5 text-[15.5px] leading-relaxed text-paper-card">
                        {m.content}
                      </p>
                    </div>
                  ) : (
                    <AssistantMessage m={m} noun={noun} />
                  )}
                </motion.li>
              ))}
            </ol>
          )}
          <div ref={endRef} />
        </div>
      </div>

      <div className="pb-safe border-t border-paper-sand bg-paper/95 backdrop-blur supports-[backdrop-filter]:bg-paper/80">
        <form
          className="mx-auto flex w-full max-w-[720px] items-end gap-2 px-4 pt-3 sm:px-6"
          onSubmit={(e) => {
            e.preventDefault()
            void send(input)
          }}
        >
          {!empty && !busy && (
            <button type="button" className="icon-btn shrink-0 text-ink-muted" onClick={() => setMessages([])} aria-label="Start a new conversation" title="New conversation">
              <RotateCcw size={18} />
            </button>
          )}
          <label className="sr-only" htmlFor="ask">
            Ask a question about the {noun}
          </label>
          <textarea
            id="ask"
            ref={taRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKey}
            placeholder={`Ask the ${noun}…`}
            className="max-h-[140px] min-h-[46px] flex-1 resize-none overflow-hidden rounded-card border border-paper-sand bg-paper-card px-4 py-[11px] text-[16px] leading-snug text-ink placeholder:text-ink-muted/80 focus:border-teal focus:outline-none"
          />
          {busy ? (
            <button type="button" className="btn-outline h-[46px] w-[46px] shrink-0 px-0" onClick={() => abortRef.current?.abort()} aria-label="Stop answering">
              <Square size={16} fill="currentColor" />
            </button>
          ) : (
            <button type="submit" className="btn-primary h-[46px] w-[46px] shrink-0 px-0" disabled={!input.trim()} aria-label="Send">
              <ArrowUp size={20} />
            </button>
          )}
        </form>
      </div>
    </div>
  )
}
