export const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, '')

/**
 * The link people should open: the configured short URL, else this page.
 * The current hash (#doc=<id> / #sample) is carried over so a scan opens the same document.
 */
export function shareUrl(
  configured: string | undefined = import.meta.env.VITE_SHORT_URL,
  here = window.location.href,
): string {
  const v = (configured || '').trim()
  if (!v) return here
  const hash = here.includes('#') ? here.slice(here.indexOf('#')) : ''
  return v.replace(/#.*$/, '') + hash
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

export type Route = { kind: 'home' } | { kind: 'sample' } | { kind: 'doc'; id: string }

/** Parse the app's hash route: "#doc=<id>", "#sample", or anything else = home. */
export function parseRoute(hash: string): Route {
  const h = hash.replace(/^#/, '')
  if (h === 'sample') return { kind: 'sample' }
  const m = h.match(/^doc=([A-Za-z0-9_-]{6,64})$/)
  return m ? { kind: 'doc', id: m[1] } : { kind: 'home' }
}

export function routeHash(r: Route): string {
  return r.kind === 'sample' ? '#sample' : r.kind === 'doc' ? `#doc=${r.id}` : ''
}
