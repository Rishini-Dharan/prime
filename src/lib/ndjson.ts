/**
 * Incremental NDJSON parser. Network chunks split lines anywhere, so keep the
 * unfinished tail in a buffer and only parse complete lines.
 */
export function createNdjsonParser<T = unknown>(onEvent: (e: T) => void) {
  let buf = ''
  return {
    push(chunk: string) {
      buf += chunk
      let nl: number
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim()
        buf = buf.slice(nl + 1)
        if (line) onEvent(JSON.parse(line) as T)
      }
    },
    flush() {
      const line = buf.trim()
      buf = ''
      if (line) onEvent(JSON.parse(line) as T)
    },
  }
}
