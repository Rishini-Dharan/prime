import { FileUp, Loader2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { uploadDocument, type DocMeta } from '../lib/api'

const ACCEPT = '.pdf,.epub,.txt,.md,application/pdf,application/epub+zip,text/plain,text/markdown'

/** Drop zone + file picker. Calls onIndexed once the backend has indexed the file. */
export function UploadPanel({ onIndexed, size = 'regular' }: { onIndexed: (d: DocMeta) => void; size?: 'regular' | 'hero' }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  async function handle(file: File | undefined) {
    if (!file || busy) return
    setError(null)
    setBusy(file.name)
    try {
      onIndexed(await uploadDocument(file))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
      if (input.current) input.current.value = ''
    }
  }

  const hero = size === 'hero'
  return (
    <div>
      <button
        type="button"
        disabled={!!busy}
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
        className={`flex w-full flex-col items-center justify-center gap-2.5 rounded-card border-2 border-dashed px-5 text-center transition-colors disabled:cursor-progress ${
          hero ? 'min-h-[220px] sm:min-h-[260px]' : 'min-h-[160px]'
        } ${drag ? 'border-teal bg-teal/5' : 'border-forest/20 bg-paper-card hover:border-forest/45 hover:bg-white/60'}`}
      >
        {busy ? <Loader2 className="animate-spin text-copper" size={30} /> : <FileUp className="text-forest" size={30} />}
        <span className={`font-medium text-forest-deep ${hero ? 'text-[17px]' : 'text-[15px]'}`}>
          {busy ? 'Reading and indexing…' : 'Choose a file or drop it here'}
        </span>
        {busy ? (
          <span className="max-w-full truncate text-[13px] text-ink-muted">{busy} · large books take up to a minute</span>
        ) : (
          <span className="label">PDF · EPUB · TXT · MD · up to 15 MB</span>
        )}
      </button>
      <input ref={input} type="file" accept={ACCEPT} className="sr-only" aria-label="Upload a document" onChange={(e) => handle(e.target.files?.[0])} />
      {error && (
        <p role="alert" className="mt-3 text-[14px] text-terracotta">
          {error}
        </p>
      )}
    </div>
  )
}
