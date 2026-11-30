import { motion } from 'framer-motion'
import { MessageSquareText, Mic, QrCode } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { ChatMode, SAMPLE_STARTERS, type UiMessage } from './components/ChatMode'
import { ErrorBoundary } from './components/ErrorBoundary'
import { ShareModal } from './components/ShareModal'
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
  const [callActive, setCallActive] = useState(false)
  const [messages, setMessages] = useState<UiMessage[]>([])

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

  const title = health?.title ?? FALLBACK_TITLE
  const byline = `Dr. ${health?.author || 'Alpa Raval'}, PhD`
  const starters = health?.starters ?? SAMPLE_STARTERS

  return (
    <div className="flex h-[100dvh] flex-col">
      <header className="pt-safe sticky top-0 z-30 border-b border-paper-sand bg-paper/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1080px] items-center gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 flex-1 items-baseline gap-3">
            <span className="font-serif text-[26px] leading-none text-forest-deep">Prime</span>
            <span className="hidden h-4 w-px self-center bg-paper-sand sm:block" />
            <p className="hidden min-w-0 truncate text-[14px] font-semibold text-forest-deep sm:block">{title}</p>
          </div>
          <StatusPill conn={conn} onRetry={checkHealth} />
          <button className="btn-primary min-h-[40px] px-3.5 text-[14px]" onClick={() => setShare(true)}>
            <QrCode size={17} />
            <span>Share</span>
          </button>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1080px] px-4 pt-4 sm:px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          {/* Once a chat is under way on a phone, give the reading area the space. */}
          <div className={`min-w-0 sm:hidden ${mode === 'text' && messages.length > 0 ? 'hidden' : ''}`}>
            <p className="label">Book companion</p>
            <p className="mt-0.5 truncate font-serif text-[22px] leading-tight text-forest-deep">{title}</p>
            <p className="truncate text-[13px] text-ink-muted">{byline}</p>
          </div>
          <div className="hidden min-w-0 sm:block">
            <p className="label truncate">Book companion · {byline}</p>
          </div>
          <ModeToggle mode={mode} onChange={setMode} lockVoice={callActive} />
        </div>
        {conn === 'offline' && (
          <p role="alert" className="mt-3 rounded-card border border-terracotta/30 bg-terracotta/5 px-3 py-2 text-[14px] text-terracotta">
            Prime's server isn't responding. It may be waking up, which takes up to a minute.{' '}
            <button className="font-semibold underline" onClick={checkHealth}>
              Try again
            </button>
          </p>
        )}
      </div>

      <main className="flex min-h-0 flex-1 flex-col">
        <ErrorBoundary key={mode} onReset={() => setCallActive(false)}>
          {mode === 'voice' ? (
            <VoiceMode onActiveChange={setCallActive} />
          ) : (
            <ChatMode messages={messages} setMessages={setMessages} bookTitle={title} starters={starters} />
          )}
        </ErrorBoundary>
      </main>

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
