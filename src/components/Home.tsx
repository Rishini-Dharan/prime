import { motion } from 'framer-motion'
import { BookOpen } from 'lucide-react'
import type { DocMeta } from '../lib/api'
import { UploadPanel } from './UploadPanel'

interface Props {
  onIndexed: (d: DocMeta) => void
  onSample: () => void
  notice?: string | null
}

/** First screen: the user's own document is the point; the sample book is the fallback. */
export function Home({ onIndexed, onSample, notice }: Props) {
  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="mx-auto w-full max-w-[640px] px-4 pb-10 pt-[5vh] sm:px-6 sm:pt-[8vh]"
      >
        <h1 className="font-serif text-[40px] leading-[1.05] text-forest-deep sm:text-[56px]">Ask any book or document.</h1>
        <p className="mt-4 max-w-[52ch] text-[16px] leading-relaxed text-ink-muted">
          Upload a PDF, EPUB or text file. Prime reads it, then answers your questions by voice or text, citing the page or chapter each answer
          came from.
        </p>

        {notice && (
          <p role="status" className="mt-5 rounded-card border border-copper/40 bg-paper-card px-3 py-2 text-[14px] text-forest-deep">
            {notice}
          </p>
        )}

        <div className="mt-7">
          <UploadPanel onIndexed={onIndexed} size="hero" />
          <p className="mt-2.5 text-[13px] text-ink-muted">Files stay in memory for this session only. Nothing is saved.</p>
        </div>

        <div className="mt-10 border-t border-paper-sand pt-6">
          <p className="label">No file to hand?</p>
          <button
            onClick={onSample}
            className="group mt-3 flex w-full items-center gap-4 rounded-card border border-paper-sand bg-paper-card p-4 text-left transition-colors hover:border-forest/35 hover:bg-white/60"
          >
            <span className="grid h-12 w-10 shrink-0 place-items-center rounded-[3px] bg-forest text-paper-card">
              <BookOpen size={18} />
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-forest-deep">Try the sample book</span>
              <span className="block truncate text-[14px] text-ink-muted">The Midlife Recovery Reset · Dr. Alpa Raval, PhD</span>
            </span>
          </button>
        </div>
      </motion.div>
    </div>
  )
}
