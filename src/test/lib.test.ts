import { describe, expect, it } from 'vitest'
import { displayUrl, parseRoute, routeHash, shareUrl } from '../lib/config'
import { createNdjsonParser } from '../lib/ndjson'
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
  it('carries the open document over to the short URL so a scan lands on it', () => {
    expect(shareUrl('https://tinyurl.com/x', 'https://u.github.io/prime/#doc=abc123')).toBe('https://tinyurl.com/x#doc=abc123')
    expect(shareUrl('https://tinyurl.com/x#old', 'https://u.github.io/prime/#sample')).toBe('https://tinyurl.com/x#sample')
    expect(shareUrl('', 'https://u.github.io/prime/#doc=abc123')).toBe('https://u.github.io/prime/#doc=abc123')
  })
})

describe('routes', () => {
  it('parses and builds hash routes', () => {
    expect(parseRoute('#doc=0123abcdef')).toEqual({ kind: 'doc', id: '0123abcdef' })
    expect(parseRoute('#sample')).toEqual({ kind: 'sample' })
    expect(parseRoute('')).toEqual({ kind: 'home' })
    expect(parseRoute('#doc=x')).toEqual({ kind: 'home' }) // too short to be an id
    expect(parseRoute('#doc=../../etc')).toEqual({ kind: 'home' })
    expect(routeHash({ kind: 'doc', id: 'abc123' })).toBe('#doc=abc123')
    expect(routeHash({ kind: 'home' })).toBe('')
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
