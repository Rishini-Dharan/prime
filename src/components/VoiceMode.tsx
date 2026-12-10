import { AnimatePresence, motion } from 'framer-motion'
import { BookOpen, ChevronDown, Mic, MicOff, PhoneOff, Square } from 'lucide-react'
import { useEffect, useReducer, useRef, useState } from 'react'
import { voiceStatus } from '../lib/api'
import { ElevenVoice } from '../lib/elevenVoice'
import { RealtimeVoice } from '../lib/realtime'
import { initialVoiceState, statusLabel, voiceReducer, type VoiceStatus } from '../lib/voiceState'
import { waveMotion, wavePath } from '../lib/wave'

// Three wavy rings around the orb (viewBox units; the orb's own radius is 62.5).
const RINGS = [
  { R: 67, k: 5, speed: 1, opacity: 0.7, width: 1.6 },
  { R: 74, k: 7, speed: -0.8, opacity: 0.45, width: 1.3 },
  { R: 81, k: 4, speed: 0.6, opacity: 0.25, width: 1.1 },
]

export function VoiceMode({ onActiveChange }: { onActiveChange?: (active: boolean) => void }) {
  const [state, dispatch] = useReducer(voiceReducer, initialVoiceState)
  const [muted, setMuted] = useState(false)
  const [drawer, setDrawer] = useState(true)
  const client = useRef<RealtimeVoice | ElevenVoice | null>(null)
  const orb = useRef<HTMLDivElement>(null)
  const transcriptList = useRef<HTMLOListElement>(null)
  // Follow new transcript lines only while the reader is at the bottom of the transcript.
  const followTranscript = useRef(true)
  const noun = 'book'
  const active = !['idle', 'error'].includes(state.status)
  const shownStatus: VoiceStatus = muted && active ? 'thinking' : state.status
  // The animation loop reads the latest status without restarting on every change.
  const statusRef = useRef(shownStatus)
  statusRef.current = shownStatus
  const wavePaths = useRef<(SVGPathElement | null)[]>([])

  // Braced bodies on purpose: an effect must return nothing or a cleanup function.
  useEffect(() => {
    onActiveChange?.(active)
  }, [active, onActiveChange])

  // One frame loop drives both the orb's size (--lvl) and the wavy rings, straight to the DOM,
  // so React never re-renders per frame.
  useEffect(() => {
    const flat = (R: number) => wavePath(100, 100, R, 0, 1, 0)
    if (!active) {
      orb.current?.style.setProperty('--lvl', '0')
      wavePaths.current.forEach((p, i) => p?.setAttribute('d', flat(RINGS[i].R)))
      return
    }
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    let raf = 0
    let smooth = 0
    let amp = 0
    let phase = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const lvl = client.current?.level() ?? 0
      smooth += (lvl - smooth) * 0.25
      orb.current?.style.setProperty('--lvl', smooth.toFixed(3))
      const m = waveMotion(statusRef.current, smooth)
      amp += ((still ? 0 : m.amp) - amp) * 0.12 // ease between states instead of snapping
      phase += m.speed * dt
      wavePaths.current.forEach((p, i) => {
        const r = RINGS[i]
        p?.setAttribute('d', wavePath(100, 100, r.R, amp * (1 - i * 0.18), r.k, phase * r.speed + i * 1.9))
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [active])

  useEffect(() => () => client.current?.stop(), [])
  // Wake the cloned-voice server as soon as voice mode opens: it can take a minute to boot,
  // and until it answers the call quietly uses the standard voice.
  useEffect(() => {
    // Wake the voice server, and warm two backend copies (the clone player keeps two requests in flight).
    voiceStatus().catch(() => {})
    voiceStatus().catch(() => {})
  }, [])
  // Scroll only the transcript box, never the page: scrollIntoView would also scroll every
  // ancestor and drag the orb out of view on each new word.
  useEffect(() => {
    const list = transcriptList.current
    if (list && followTranscript.current) list.scrollTop = list.scrollHeight
  }, [state.transcript])

  function start() {
    setMuted(false)
    client.current?.stop()
    // Test path: ?voice=eleven runs the call on ElevenLabs Agents instead of OpenAI Realtime.
    const eleven = new URLSearchParams(window.location.search).get('voice') === 'eleven'
    client.current = eleven ? new ElevenVoice(dispatch) : new RealtimeVoice(dispatch)
    void client.current.start()
  }
  function end() {
    client.current?.stop()
    client.current = null
  }
  function toggleMute() {
    const next = !muted
    setMuted(next)
    client.current?.setMuted(next)
  }

  const turns = state.transcript.filter((t) => t.text || !t.final)

  return (
    <div className="scroll-thin flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col items-center px-4 pb-6 pt-[4vh] sm:px-6">
        {/* Orb */}
        <div className="relative flex w-full flex-col items-center">
          <div className="relative grid place-items-center py-8">
            {/* Stage holds state + live level; the wavy rings sit outside the orb so they aren't scaled with it. */}
            <div
              ref={orb}
              className="orb-stage"
              data-state={shownStatus}
              data-testid="orb"
              role="img"
              aria-label={`Voice assistant: ${statusLabel(state, noun)}`}
            >
              <svg className="orb-waves" viewBox="0 0 200 200" aria-hidden="true">
                {RINGS.map((r, i) => (
                  <path
                    key={i}
                    ref={(el) => {
                      wavePaths.current[i] = el
                    }}
                    d={wavePath(100, 100, r.R, 0, 1, 0)}
                    fill="none"
                    strokeWidth={r.width}
                    strokeOpacity={r.opacity}
                    strokeLinejoin="round"
                  />
                ))}
              </svg>
              <div className="orb" />
              {state.status === 'searching' && <span className="orb-ring" />}
            </div>
          </div>

          <p className="mt-2 font-serif text-[26px] leading-tight text-forest-deep" aria-live="polite">
            {muted && active ? 'Muted' : statusLabel(state, noun)}
          </p>
          {/* Cloned voice holds the mic closed while Prime speaks, so interrupting is a tap. */}
          {state.status === 'speaking' && client.current?.cloned && (
            <button className="btn mt-2 min-h-[40px] border border-forest/25 px-3 text-[14px] text-forest hover:bg-forest/5" onClick={() => client.current?.interrupt()}>
              <Square size={14} />
              Stop speaking
            </button>
          )}

          {/* Search indicator: what was searched, then where in the book it landed. */}
          <div className="mt-3 flex min-h-[36px] items-center justify-center">
            <AnimatePresence mode="wait">
              {state.search && (
                <motion.div
                  key={state.search.found ?? 'q'}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="inline-flex max-w-[92vw] items-center gap-2 rounded-btn border border-copper/40 bg-paper-card px-3 py-1.5 text-[13px] text-forest"
                >
                  <BookOpen size={14} className="shrink-0 text-copper" />
                  <span className="truncate">
                    {state.search.found ? (
                      <>
                        Found in <span className="font-mono font-bold">{state.search.found}</span>
                      </>
                    ) : (
                      <>Searching “{state.search.query || `the ${noun}`}”</>
                    )}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Controls */}
        <div className="mt-4 flex w-full max-w-sm flex-col items-center gap-3">
          {!active ? (
            <>
              <button className="btn-primary h-14 w-full text-[16px]" onClick={start}>
                <Mic size={20} />
                {state.status === 'error' ? 'Try again' : 'Start conversation'}
              </button>
              <p className="text-center text-[13px] leading-relaxed text-ink-muted">
                {state.status === 'error' ? (
                  <span className="text-terracotta" role="alert">
                    {state.error}
                  </span>
                ) : (
                  `Talk naturally. Prime looks things up in the ${noun} before it answers. Your browser will ask for the microphone.`
                )}
              </p>
            </>
          ) : (
            <div className="flex w-full gap-3">
              <button
                className={`btn h-14 flex-1 border ${muted ? 'border-terracotta bg-terracotta/10 text-terracotta' : 'border-forest/25 text-forest hover:bg-forest/5'}`}
                onClick={toggleMute}
                disabled={state.status === 'connecting'}
                aria-pressed={muted}
              >
                {muted ? <MicOff size={20} /> : <Mic size={20} />}
                {muted ? 'Unmute' : 'Mute'}
              </button>
              <button className="btn h-14 flex-1 bg-terracotta text-paper-card hover:bg-[#9c4722]" onClick={end}>
                <PhoneOff size={20} />
                End call
              </button>
            </div>
          )}
        </div>

        {/* Transcript drawer */}
        {turns.length > 0 && (
          <section className="mt-8 w-full rounded-card border border-paper-sand bg-paper-card">
            <button className="flex min-h-[48px] w-full items-center justify-between px-4" onClick={() => setDrawer((d) => !d)} aria-expanded={drawer}>
              <span className="label">Live transcript</span>
              <ChevronDown size={18} className={`text-ink-muted transition-transform ${drawer ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
              {drawer && (
                <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
                  <ol
                    ref={transcriptList}
                    data-testid="transcript"
                    onScroll={(e) => {
                      const el = e.currentTarget
                      followTranscript.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
                    }}
                    className="scroll-thin max-h-[30dvh] space-y-3 overflow-y-auto overscroll-contain border-t border-paper-sand px-4 py-4"
                  >
                    {turns.map((t) => (
                      <li key={t.id} className="text-[15px] leading-relaxed">
                        <span className={`label mr-2 ${t.role === 'user' ? 'text-teal' : 'text-terracotta'}`}>{t.role === 'user' ? 'You' : 'Prime'}</span>
                        <span className={t.text ? 'text-ink' : 'italic text-ink-muted'}>{t.text || '…'}</span>
                      </li>
                    ))}
                  </ol>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        )}
      </div>
    </div>
  )
}
