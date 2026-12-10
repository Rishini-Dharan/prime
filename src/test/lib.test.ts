import { describe, expect, it, vi } from 'vitest'
import { displayUrl, shareUrl } from '../lib/config'
import { createNdjsonParser } from '../lib/ndjson'
import { ClonePlayer, speakable, splitLong, takeSentences } from '../lib/clonePlayer'
import { linkCitations, positionLabel, sourceLabel } from '../lib/citations'

describe('displayUrl', () => {
  it('strips scheme, www, hash and trailing slash for typing', () => {
    expect(displayUrl('https://tinyurl.com/book-ai')).toBe('tinyurl.com/book-ai')
    expect(displayUrl('http://www.example.org/prime/#/chat')).toBe('example.org/prime')
    expect(displayUrl('  https://user.github.io/prime/  ')).toBe('user.github.io/prime')
  })
})

describe('shareUrl', () => {
  it('prefers the configured short URL, else the current page', () => {
    expect(shareUrl('https://tinyurl.com/x', 'https://here/')).toBe('https://tinyurl.com/x')
    expect(shareUrl('', 'https://here/')).toBe('https://here/')
    expect(shareUrl('   ', 'https://here/')).toBe('https://here/')
    expect(shareUrl(undefined, 'https://here/')).toBe('https://here/')
  })
})

describe('ndjson parser', () => {
  it('handles events split across network chunks', () => {
    const got: any[] = []
    const p = createNdjsonParser((e) => got.push(e))
    p.push('{"type":"sources","sources":[]}\n{"type":"del')
    p.push('ta","text":"Hel')
    p.push('lo"}\n\n{"type":"done"}')
    expect(got.map((e) => e.type)).toEqual(['sources', 'delta'])
    p.flush()
    expect(got.map((e) => e.type)).toEqual(['sources', 'delta', 'done'])
    expect(got[1].text).toBe('Hello')
  })
})

describe('linkCitations', () => {
  it('links only citations that match a real source', () => {
    expect(linkCitations('Sleep matters [1][3].', 3)).toBe('Sleep matters [1](#src-1)[3](#src-3).')
    expect(linkCitations('See [7] and [note].', 3)).toBe('See [7] and [note].')
    expect(linkCitations('Existing [1](#x) link', 3)).toBe('Existing [1](#x) link')
  })
  it('leaves code spans alone', () => {
    expect(linkCitations('use `arr[1]` here [2]', 2)).toBe('use `arr[1]` here [2](#src-2)')
  })
})

describe('sourceLabel', () => {
  it('formats chapter + section', () => {
    expect(sourceLabel({ chapter_num: 6, chapter_title: 'Sleep', section: 'Action Steps' })).toBe('Ch. 6 · Action Steps')
    expect(sourceLabel({ chapter_num: null, chapter_title: 'Introduction', section: 'Body' })).toBe('Introduction')
  })
  it('adds the real page for PDF sources', () => {
    expect(sourceLabel({ chapter_num: 2, chapter_title: 'Pests', section: 'Body', page: 14 })).toBe('Ch. 2 · p. 14')
    expect(sourceLabel({ chapter_num: null, chapter_title: 'Garden Guide', section: 'Body', page: 3 })).toBe('Garden Guide · p. 3')
  })
})

describe('positionLabel', () => {
  it('prefers a real page, else falls back to progress through the book', () => {
    expect(positionLabel({ page: 14, position_pct: 40 })).toBe('Page 14')
    expect(positionLabel({ page: null, position_pct: 68 })).toBe('68% in')
    expect(positionLabel({ position_pct: 5 })).toBe('5% in')
  })
})

describe('cloned voice text chunking', () => {
  it('splits whole sentences and keeps the unfinished tail', () => {
    const [done, rest] = takeSentences('Morning light sets your clock for the day. It helps you sleep later. And', 12)
    expect(done).toEqual(['Morning light sets your clock for the day.', 'It helps you sleep later.'])
    expect(rest).toBe('And')
  })
  it('merges short sentences so each request is a natural phrase', () => {
    const [done] = takeSentences('Sure. Day four is about breathing space and rest. ', 40)
    expect(done).toEqual(['Sure. Day four is about breathing space and rest.'])
  })
  it('does not read citations or markdown aloud', () => {
    expect(speakable('**Get light** early [1][2].')).toBe('Get light early.')
  })
})

describe('ClonePlayer request limit', () => {
  it('keeps at most two sentence requests in flight', async () => {
    let live = 0
    let peak = 0
    const fetcher = async () => {
      live++
      peak = Math.max(peak, live)
      await new Promise((r) => setTimeout(r, 5))
      live--
      return new ArrayBuffer(8)
    }
    const ctx = {
      decodeAudioData: async () => ({}) as AudioBuffer,
      createBufferSource: () => {
        const src = { buffer: null, connect() {}, onended: null as null | (() => void), start() { setTimeout(() => src.onended?.(), 0) } }
        return src
      },
    } as unknown as AudioContext
    let stopped = false
    const p = new ClonePlayer(ctx, {} as AudioNode, fetcher, { started() {}, stopped: () => { stopped = true }, failed() {} })
    p.push('First sentence is here. Second sentence is here too. Third one follows now. Fourth closes it. ')
    p.finish()
    await vi.waitFor(() => expect(stopped).toBe(true), { timeout: 2000 })
    expect(peak).toBe(2)
  })
})

describe('first piece splits at a clause', () => {
  it('breaks at a comma only when asked', () => {
    expect(takeSentences('Sure thing, morning light resets your body clock', 12, true)).toEqual([['Sure thing,'], 'morning light resets your body clock'])
    expect(takeSentences('Sure thing, morning light resets your body clock', 12)).toEqual([[], 'Sure thing, morning light resets your body clock'])
    expect(takeSentences('Hi, I am Prime. Ask me', 12, true)[0]).toEqual(['Hi, I am Prime.'])
  })
})

describe('splitLong', () => {
  it('keeps short sentences whole and halves long ones at a comma', () => {
    expect(splitLong('Short and sweet.')).toEqual(['Short and sweet.'])
    const long = 'Add two or three one-minute breath pauses, and during them, notice your jaw, breath, pace, and reactivity, while continuing the earlier anchors.'
    const parts = splitLong(long)
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.join(' ')).toBe(long)
    parts.forEach((p) => expect(p.length).toBeLessThanOrEqual(120))
  })
})

describe('sentence ends in other scripts', () => {
  it('splits Hindi at the danda and Chinese at full-width stops', () => {
    expect(takeSentences('Day 4 का फोकस है breathing space बनाना। दिन में दो या तीन', 12)[0]).toEqual(['Day 4 का फोकस है breathing space बनाना।'])
    expect(takeSentences('早晨的光线帮助你更好地入睡。然后', 5)[0]).toEqual(['早晨的光线帮助你更好地入睡。'])
  })
})
