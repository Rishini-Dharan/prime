export const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '')

/** The link people should open: the configured short URL, else this page. */
export function shareUrl(configured: string | undefined = import.meta.env.VITE_SHORT_URL, here = window.location.href): string {
  const v = (configured || '').trim()
  return v || here.replace(/#.*$/, '')
}

/** What people should type: no scheme, no "www.", no hash, no trailing slash. */
export function displayUrl(url: string): string {
  return url
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/#.*$/, '')
    .replace(/\/+$/, '')
}
