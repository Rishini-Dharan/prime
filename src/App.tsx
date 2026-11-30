import { motion } from 'framer-motion'
import { FilePlus2, MessageSquareText, Mic, QrCode } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { ChatMode, SAMPLE_STARTERS, type UiMessage } from './components/ChatMode'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Home } from './components/Home'
import { ShareModal } from './components/ShareModal'
import { VoiceMode } from './components/VoiceMode'
import { getDoc, getHealth, type DocMeta, type Health } from './lib/api'
import { parseRoute, routeHash, type Route } from './lib/config'

type Mode = 'voice' | 'text'
type Conn = 'checking' | 'online' | 'offline'

/** What Prime is answering from: nothing yet, the sample book, or an uploaded document. */
export type Active = { kind: 'none' } | { kind: 'sample' } | { kind: 'upload'; doc: DocMeta }

const SAMPLE_TITLE = 'The Midlife Recovery Reset'

export default function App() {
  const [mode, setMode] = useState<Mode>('text')
  const [health, setHealth] = useState<Health | null>(null)
  const [conn, setConn] = useState<Conn>('checking')
  const [share, setShare] = useState(false)
  const [active, setActive] = useState<Active>({ kind: 'none' })
  const [notice, setNotice] = useState<string | null>(null)
  const [callActive, setCallActive] = useState(false)
  // One history per document, so switching back restores the earlier conversation.
  const [chats, setChats] = useState<Record<string, UiMessage[]>>({})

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
  useEffect(() => {
    checkHealth()
  }, [checkHealth])

  // The URL hash is the source of truth, so a shared link / QR opens the same document.
  const go = useCallback((r: Route, replace = false) => {
    const url = `${location.pathname}${location.search}${routeHash(r)}`
    if (replace) history.replaceState(null, '', url)
    else history.pushState(null, '', url)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  }, [])

  useEffect(() => {
    let cancelled = false
    async function sync() {
      const r = parseRoute(location.hash)
      if (r.kind === 'home') return setActive({ kind: 'none' })
      if (r.kind === 'sample') return setActive({ kind: 'sample' })
      setActive((a) => (a.kind === 'upload' && a.doc.index_id === r.id ? a : { kind: 'none' }))
      try {
        const doc = await getDoc(r.id)
        if (!cancelled) setActive({ kind: 'upload', doc })
      } catch {
        if (cancelled) return
        setNotice('That shared document is no longer loaded on the server (uploads last for one session). Upload it again to continue.')
        history.replaceState(null, '', `${location.pathname}${location.search}`)
        setActive({ kind: 'none' })
      }
    }
    void sync()
    window.addEventListener('hashchange', sync)
    window.addEventListener('popstate', sync)
    return () => {
      cancelled = true
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('popstate', sync)
    }
  }, [])

  function openUpload(doc: DocMeta) {
    setNotice(null)
    // Seed state before navigating so the hash sync doesn't refetch what we already have.
    setActive({ kind: 'upload', doc })
    go({ kind: 'doc', id: doc.index_id })
  }

  const key = active.kind === 'upload' ? active.doc.index_id : active.kind
  const indexId = active.kind === 'upload' ? active.doc.index_id : null
  const title = active.kind === 'upload' ? active.doc.title : health?.title ?? SAMPLE_TITLE
  const byline =
    active.kind === 'upload'
      ? [active.doc.author, `${active.doc.chunk_count} passages indexed`].filter(Boolean).join(' · ')
      : `Sample book · ${health?.author ? `Dr. ${health.author}, PhD` : 'Dr. Alpa Raval, PhD'}`
  const starters = active.kind === 'upload' ? active.doc.starters : health?.sample_starters ?? SAMPLE_STARTERS

  const setMessages: React.Dispatch<React.SetStateAction<UiMessage[]>> = (v) =>
    setChats((c) => ({ ...c, [key]: typeof v === 'function' ? v(c[key] ?? []) : v }))

  return (
    <div className="flex h-[100dvh] flex-col">
      <header className="pt-safe sticky top-0 z-30 border-b border-paper-sand bg-paper/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1080px] items-center gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 flex-1 items-baseline gap-3">
            <button className="font-serif text-[26px] leading-none text-forest-deep" onClick={() => !callActive && go({ kind: 'home' })} disabled={callActive}>
              Prime
            </button>
            {active.kind !== 'none' && (
              <>
                <span className="hidden h-4 w-px self-center bg-paper-sand sm:block" />
                <p className="hidden min-w-0 truncate text-[14px] font-semibold text-forest-deep sm:block">{title}</p>
              </>
            )}
          </div>

          <StatusPill conn={conn} onRetry={checkHealth} />
          {active.kind !== 'none' && (
            <button
              className="icon-btn -mx-1 disabled:opacity-40"
              onClick={() => go({ kind: 'home' })}
              disabled={callActive}
              aria-label="Open a different document"
              title={callActive ? 'End the call to change documents' : 'Open a different document'}
            >
              <FilePlus2 size={20} />
            </button>
          )}
          <button className="btn-primary min-h-[40px] px-3.5 text-[14px]" onClick={() => setShare(true)}>
            <QrCode size={17} />
            <span>Share</span>
          </button>
        </div>
      </header>

      {conn === 'offline' && (
        <div className="mx-auto w-full max-w-[1080px] px-4 pt-3 sm:px-6">
          <p role="alert" className="rounded-card border border-terracotta/30 bg-terracotta/5 px-3 py-2 text-[14px] text-terracotta">
            Prime's server isn't responding. It may be waking up, which takes up to a minute.{' '}
            <button className="font-semibold underline" onClick={checkHealth}>
              Try again
            </button>
          </p>
        </div>
      )}

      {active.kind === 'none' ? (
        <main className="flex min-h-0 flex-1 flex-col">
          <Home onIndexed={openUpload} onSample={() => go({ kind: 'sample' })} notice={notice} />
        </main>
      ) : (
        <>
          <div className="mx-auto w-full max-w-[1080px] px-4 pt-4 sm:px-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              {/* Once a chat is under way on a phone, give the reading area the space. */}
              <div className={`min-w-0 sm:hidden ${mode === 'text' && (chats[key]?.length ?? 0) > 0 ? 'hidden' : ''}`}>
                <p className="label">{active.kind === 'sample' ? 'Sample book' : 'Your document'}</p>
                <p className="mt-0.5 truncate font-serif text-[22px] leading-tight text-forest-deep">{title}</p>
                <p className="truncate text-[13px] text-ink-muted">{byline}</p>
              </div>
              <div className="hidden min-w-0 sm:block">
                <p className="label truncate">{byline}</p>
              </div>
              <ModeToggle mode={mode} onChange={setMode} lockVoice={callActive} />
            </div>
          </div>

          <main className="flex min-h-0 flex-1 flex-col">
            <ErrorBoundary key={`${mode}-${key}`} onReset={() => setCallActive(false)}>
              {mode === 'voice' ? (
                <VoiceMode key={key} indexId={indexId} onActiveChange={setCallActive} />
              ) : (
                <ChatMode messages={chats[key] ?? []} setMessages={setMessages} indexId={indexId} bookTitle={title} starters={starters} />
              )}
            </ErrorBoundary>
          </main>
        </>
      )}

      <ShareModal open={share} onClose={() => setShare(false)} />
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
    { id: 'text', label: 'Text chat', Icon: MessageSquareText },
    { id: 'voice', label: 'Live voice', Icon: Mic },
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
