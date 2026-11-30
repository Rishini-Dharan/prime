import { motion } from 'framer-motion'
import { FileUp, MessageSquareText, Mic, QrCode, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { ChatMode, type UiMessage } from './components/ChatMode'
import { ErrorBoundary } from './components/ErrorBoundary'
import { ShareModal } from './components/ShareModal'
import { UploadModal, type ActiveDoc } from './components/UploadModal'
import { VoiceMode } from './components/VoiceMode'
import { getHealth, type Health } from './lib/api'

type Mode = 'voice' | 'text'
type Conn = 'checking' | 'online' | 'offline'

const FALLBACK_TITLE = 'The Midlife Recovery Reset'

export default function App() {
  const [mode, setMode] = useState<Mode>('voice')
  const [health, setHealth] = useState<Health | null>(null)
  const [conn, setConn] = useState<Conn>('checking')
  const [share, setShare] = useState(false)
  const [upload, setUpload] = useState(false)
  const [doc, setDoc] = useState<ActiveDoc | null>(null)
  const [callActive, setCallActive] = useState(false)
  // Separate histories per document: switching back to the book restores its conversation.
  const [chats, setChats] = useState<Record<string, UiMessage[]>>({})
  const chatKey = doc?.indexId ?? 'book'

  const checkHealth = useCallback(() => {
    setConn('checking')
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), 60000) // free-tier backends can take ~50s to wake
    getHealth(ctl.signal)
      .then((h) => {
        setHealth(h)
        setConn('online')
      })
      .catch(() => setConn('offline'))
      .finally(() => clearTimeout(t))
  }, [])
  useEffect(checkHealth, [checkHealth])

  const title = doc?.title ?? health?.title ?? FALLBACK_TITLE
  const byline = doc ? `Your document · ${doc.chunks} passages indexed` : health?.author ? `Dr. ${health.author}, PhD` : 'Dr. Alpa Raval, PhD'

  const setMessages: React.Dispatch<React.SetStateAction<UiMessage[]>> = (v) =>
    setChats((c) => ({ ...c, [chatKey]: typeof v === 'function' ? v(c[chatKey] ?? []) : v }))

  return (
    <div className="flex h-[100dvh] flex-col">
      <header className="pt-safe sticky top-0 z-30 border-b border-paper-sand bg-paper/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1080px] items-center gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 flex-1 items-baseline gap-3">
            <span className="font-serif text-[26px] leading-none text-forest-deep">Prime</span>
            <span className="hidden h-4 w-px self-center bg-paper-sand sm:block" />
            <div className="hidden min-w-0 sm:block">
              <p className="truncate text-[14px] font-semibold text-forest-deep">{title}</p>
            </div>
          </div>

          <StatusPill conn={conn} onRetry={checkHealth} />
          {/* Same place on every screen size and in both modes. Locked during a call. */}
          <button
            className="icon-btn -mx-1 disabled:opacity-40"
            onClick={() => setUpload(true)}
            disabled={callActive}
            aria-label="Ask a different document"
            title={callActive ? 'End the call to change documents' : 'Ask a different document (PDF, EPUB, TXT)'}
          >
            <FileUp size={20} />
          </button>
          <button className="btn-primary min-h-[40px] px-3.5 text-[14px]" onClick={() => setShare(true)}>
            <QrCode size={17} />
            <span>Share</span>
          </button>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1080px] px-4 pt-4 sm:px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          {/* Once a chat is under way on a phone, give the reading area the space. */}
          <div className={`min-w-0 sm:hidden ${mode === 'text' && (chats[chatKey]?.length ?? 0) > 0 ? 'hidden' : ''}`}>
            <p className="label">Book companion</p>
            <p className="mt-0.5 font-serif text-[22px] leading-tight text-forest-deep">{title}</p>
            <p className="text-[13px] text-ink-muted">{byline}</p>
          </div>
          <div className="hidden sm:block">
            <p className="label">Book companion · {byline}</p>
          </div>
          <ModeToggle mode={mode} onChange={setMode} lockVoice={callActive} />
        </div>

        {doc && (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-card border border-copper/40 bg-paper-card px-3 py-2 text-[14px]">
            <span className="min-w-0 truncate text-forest-deep">
              Answering from <strong className="font-semibold">{doc.title}</strong>
            </span>
            <button className="inline-flex shrink-0 items-center gap-1 font-medium text-teal hover:underline" onClick={() => setDoc(null)} disabled={callActive}>
              <X size={15} /> Back to the book
            </button>
          </div>
        )}
        {conn === 'offline' && (
          <p role="alert" className="mt-3 rounded-card border border-terracotta/30 bg-terracotta/5 px-3 py-2 text-[14px] text-terracotta">
            Prime's server isn't responding. It may be waking up. <button className="font-semibold underline" onClick={checkHealth}>Try again</button>
          </p>
        )}
      </div>

      <main className="flex min-h-0 flex-1 flex-col">
        <ErrorBoundary key={mode} onReset={() => setCallActive(false)}>
          {mode === 'voice' ? (
            <VoiceMode key={chatKey} indexId={doc?.indexId ?? null} onActiveChange={setCallActive} />
          ) : (
            <ChatMode messages={chats[chatKey] ?? []} setMessages={setMessages} indexId={doc?.indexId ?? null} bookTitle={title} />
          )}
        </ErrorBoundary>
      </main>

      <ShareModal open={share} onClose={() => setShare(false)} />
      <UploadModal open={upload} onClose={() => setUpload(false)} onIndexed={setDoc} />
    </div>
  )
}

function StatusPill({ conn, onRetry }: { conn: Conn; onRetry: () => void }) {
  const map = {
    checking: { dot: 'bg-copper', text: 'Connecting' },
    online: { dot: 'bg-teal-light', text: 'Online' },
    offline: { dot: 'bg-terracotta', text: 'Offline' },
  }[conn]
  return (
    <button
      onClick={conn === 'offline' ? onRetry : undefined}
      className="inline-flex h-8 items-center gap-1.5 rounded-btn border border-paper-sand bg-paper-card px-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-forest"
      aria-label={`Server ${map.text}`}
      tabIndex={conn === 'offline' ? 0 : -1}
    >
      <span className={`h-2 w-2 rounded-full ${map.dot}`} />
      <span className="hidden min-[380px]:inline">{map.text}</span>
    </button>
  )
}

function ModeToggle({ mode, onChange, lockVoice }: { mode: Mode; onChange: (m: Mode) => void; lockVoice: boolean }) {
  const opts: { id: Mode; label: string; Icon: typeof Mic }[] = [
    { id: 'voice', label: 'Live voice', Icon: Mic },
    { id: 'text', label: 'Text chat', Icon: MessageSquareText },
  ]
  return (
    <div role="tablist" aria-label="Conversation mode" className="relative grid w-full grid-cols-2 rounded-card border border-paper-sand bg-paper-card p-1 sm:w-[300px]">
      {opts.map(({ id, label, Icon }) => {
        const on = mode === id
        const disabled = lockVoice && id === 'text'
        return (
          <button
            key={id}
            role="tab"
            aria-selected={on}
            disabled={disabled}
            title={disabled ? 'End the call to switch to text' : undefined}
            onClick={() => onChange(id)}
            className={`relative z-10 inline-flex min-h-[40px] items-center justify-center gap-2 rounded-[4px] text-[14px] font-medium transition-colors disabled:opacity-40 ${
              on ? 'text-paper-card' : 'text-forest hover:text-forest-deep'
            }`}
          >
            {on && <motion.span layoutId="mode-pill" className="absolute inset-0 -z-10 rounded-[4px] bg-forest" transition={{ type: 'spring', damping: 30, stiffness: 400 }} />}
            <Icon size={17} />
            {label}
          </button>
        )
      })}
    </div>
  )
}
