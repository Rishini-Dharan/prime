import { FileUp, Loader2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { uploadDocument } from '../lib/api'
import { Modal } from './Modal'

export interface ActiveDoc {
  indexId: string
  title: string
  chunks: number
}

export function UploadModal({ open, onClose, onIndexed }: { open: boolean; onClose: () => void; onIndexed: (d: ActiveDoc) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  async function handle(file: File | undefined) {
    if (!file) return
    setError(null)
    setBusy(true)
    try {
      const r = await uploadDocument(file)
      onIndexed({ indexId: r.index_id, title: r.title, chunks: r.chunk_count })
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <Modal open={open} onClose={busy ? () => {} : onClose} title="Ask a different document">
      <div className="px-5 pb-6 pt-5">
        <p className="text-[15px] leading-relaxed text-ink-muted">
          Prime will index the file for this session only. Nothing is saved, and you can switch back to the book at any time.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            void handle(e.dataTransfer.files[0])
          }}
          className={`mt-5 flex min-h-[160px] w-full flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed px-4 text-center transition-colors ${
            drag ? 'border-teal bg-teal/5' : 'border-paper-sand bg-paper hover:border-forest/30'
          }`}
        >
          {busy ? <Loader2 className="animate-spin text-copper" size={28} /> : <FileUp className="text-forest" size={28} />}
          <span className="text-[15px] font-medium text-forest-deep">{busy ? 'Reading and indexing…' : 'Choose a file or drop it here'}</span>
          <span className="label">PDF · EPUB · TXT · MD · up to 15 MB</span>
        </button>
        <input ref={input} type="file" accept=".pdf,.epub,.txt,.md,application/pdf,application/epub+zip,text/plain,text/markdown" className="sr-only" onChange={(e) => handle(e.target.files?.[0])} />
        {error && (
          <p role="alert" className="mt-3 text-[14px] text-terracotta">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
