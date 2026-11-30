/**
 * Turn the model's inline citations "[2]" or "[1][3]" into markdown links "#src-2"
 * so the renderer can show them as tappable chips. Only numbers that match a real
 * source are linked; anything else (e.g. "[note]") is left alone.
 * Code spans are skipped so "[0]" in code stays code.
 */
export function linkCitations(md: string, sourceCount: number): string {
  return md
    .split(/(`[^`]*`)/)
    .map((part) =>
      part.startsWith('`')
        ? part
        : part.replace(/\[(\d{1,2})\](?!\()/g, (m, n) => {
            const i = Number(n)
            return i >= 1 && i <= sourceCount ? `[${i}](#src-${i})` : m
          }),
    )
    .join('')
}

/** Short label for a source: "Ch. 6 · Action Steps", "Ch. 2 · p. 14" or "Introduction". */
export function sourceLabel(s: { chapter_num: number | null; chapter_title: string; section: string; page?: number | null }): string {
  const head = s.chapter_num ? `Ch. ${s.chapter_num}` : s.chapter_title
  const parts = [head]
  if (s.section && s.section !== 'Body') parts.push(s.section)
  if (s.page) parts.push(`p. ${s.page}`)
  return parts.join(' · ')
}

/** Where in the document: a real page when we have one, else how far through. */
export function positionLabel(s: { page?: number | null; position_pct: number }): string {
  return s.page ? `Page ${s.page}` : `${s.position_pct}% in`
}
