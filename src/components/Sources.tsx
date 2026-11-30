import { AnimatePresence, motion } from 'framer-motion'
import { BookOpen, ChevronDown } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Source } from '../lib/api'
import { positionLabel, sourceLabel } from '../lib/citations'

interface Props {
  sources: Source[]
  msgId: string
  lowConfidence: boolean
  /** Set when a citation chip is tapped; nonce re-triggers for the same number. */
  focus?: { i: number; nonce: number } | null
  noun?: string
}

export function Sources({ sources, msgId, lowConfidence, focus, noun = 'book' }: Props) {
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState<number | null>(null)

  useEffect(() => {
    if (!focus) return
    setOpen(true)
    setExpanded(focus.i - 1)
    const t = setTimeout(() => document.getElementById(`${msgId}-src-${focus.i}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 260)
    return () => clearTimeout(t)
  }, [focus, msgId])
  if (!sources.length) return null
  const chapters = [...new Set(sources.map((s) => (s.chapter_num ? `Ch. ${s.chapter_num}` : s.chapter_title)))]

  return (
    <div className="mt-3">
      <button
        className="group inline-flex min-h-[36px] items-center gap-2 rounded-btn border border-paper-sand bg-paper px-3 text-[13px] font-medium text-forest transition-colors hover:border-forest/30"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <BookOpen size={15} className="text-copper" />
        <span>{lowConfidence ? 'Closest passages' : `Sources from the ${noun}`}</span>
        <span className="font-mono text-[11px] text-ink-muted">{chapters.slice(0, 3).join(' · ')}</span>
        <ChevronDown size={15} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ol
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="mt-2 space-y-2 overflow-hidden"
          >
            {sources.map((s, i) => {
              const isOpen = expanded === i
              return (
                <li key={s.chunk_id} id={`${msgId}-src-${i + 1}`} className={`scroll-mt-24 rounded-card border bg-paper-card p-3 transition-colors ${
                    isOpen && focus ? 'border-copper' : 'border-paper-sand'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <span className="cite mt-0.5 shrink-0 translate-y-0">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-[11.5px] font-medium text-forest">{sourceLabel(s)}</p>
                      <p className="text-[13px] leading-snug text-ink-muted">{s.chapter_title}</p>
                    </div>
                    <span className="label shrink-0" title={s.page ? 'Page in the original document' : `How far through the ${noun} this passage is`}>
                      {positionLabel(s)}
                    </span>
                  </div>
                  <p className={`mt-2 text-[14px] leading-relaxed text-ink/85 ${isOpen ? '' : 'line-clamp-3'}`}>{s.text}</p>
                  {s.text.length > 220 && (
                    <button className="mt-1 text-[13px] font-medium text-teal hover:underline" onClick={() => setExpanded(isOpen ? null : i)}>
                      {isOpen ? 'Show less' : 'Read full passage'}
                    </button>
                  )}
                </li>
              )
            })}
          </motion.ol>
        )}
      </AnimatePresence>
    </div>
  )
}
