import { Check, Copy } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useState } from 'react'
import { displayUrl, shareUrl } from '../lib/config'
import { Modal } from './Modal'

export function ShareModal({ open, onClose, url = shareUrl() }: { open: boolean; onClose: () => void; url?: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(t)
  }, [copied])

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      // Older iOS / insecure context: fall back to a hidden textarea.
      const ta = Object.assign(document.createElement('textarea'), { value: url })
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
    setCopied(true)
  }

  const shown = displayUrl(url)
  return (
    <Modal open={open} onClose={onClose} title="Open Prime on your phone" wide>
      <div className="flex flex-col items-center px-6 pb-7 pt-6 sm:px-10">
        <p className="mb-5 text-center font-serif text-[26px] leading-tight text-forest-deep sm:text-[30px]">Scan to ask the book.</p>
        {/* Pure white tile + quiet zone: QR readers need contrast more than they need brand colour. */}
        <div className="rounded-card bg-white p-5 shadow-[0_1px_0_#e2d9c4,0_12px_30px_-18px_rgba(31,44,36,0.4)]">
          <QRCodeSVG value={url} size={240} level="M" marginSize={0} fgColor="#1A1916" bgColor="#FFFFFF" className="h-[min(60vw,240px)] w-[min(60vw,240px)]" title="QR code for Prime" />
        </div>
        <p className="label mt-6">or type</p>
        <p
          className="mt-1.5 select-all break-all text-center font-mono text-[clamp(20px,5.4vw,30px)] font-bold leading-tight text-ink"
          data-testid="short-url"
        >
          {shown}
        </p>
        <button className={`${copied ? 'btn bg-teal text-paper-card' : 'btn-primary'} mt-5 w-full sm:w-auto`} onClick={copy} data-autofocus>
          {copied ? <Check size={18} /> : <Copy size={18} />}
          <span aria-live="polite">{copied ? 'Copied!' : 'Copy link'}</span>
        </button>
      </div>
    </Modal>
  )
}
