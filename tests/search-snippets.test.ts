import {describe, expect, it} from 'vitest'
import {createDocumentFromText} from '../src/document/index.js'
import {VaultNotesStore} from '../src/records/store.js'
import {buildSearchSnippet, scoreSearchMatch, snippetForNote, tokenizeSearchQuery} from '../src/search/index.js'
import {projectNoteForSearch} from '../src/search/index.js'

function store() {
  return new VaultNotesStore({accountId: 'acct-1', actorId: 'actor-1', requestId: 'req-1', correlationId: 'corr-1'})
}

const FIELDS = {
  title: 'Platform Architecture',
  body: 'GreenField is the contract boundary beneath Modula Native.',
  tags: 'architecture v1',
  folderName: 'Projects',
  properties: 'status draft',
  attachments: 'topology.pdf',
}

describe('search query tokenizing', () => {
  it('lower-cases, splits on whitespace, and de-duplicates terms', () => {
    expect(tokenizeSearchQuery('  Platform  ARCHITECTURE platform ')).toEqual(['platform', 'architecture'])
    expect(tokenizeSearchQuery('')).toEqual([])
    expect(tokenizeSearchQuery('   ')).toEqual([])
  })
})

describe('search relevance scoring', () => {
  it('ranks title matches above body matches', () => {
    const titleHit = scoreSearchMatch({...FIELDS, title: 'Platform notes', body: 'nothing relevant here'}, ['platform'])
    const bodyHit = scoreSearchMatch({...FIELDS, title: 'Unrelated title', body: 'the platform contract'}, ['platform'])
    expect(titleHit).toBeGreaterThan(bodyHit)
    expect(bodyHit).toBeGreaterThan(0)
  })

  it('requires every term (AND) and scores tag and folder matches', () => {
    expect(scoreSearchMatch(FIELDS, ['platform', 'architecture'])).toBeGreaterThan(0)
    expect(scoreSearchMatch(FIELDS, ['platform', 'missing'])).toBe(0)
    expect(scoreSearchMatch({...FIELDS, title: 'Other', body: 'other'}, ['v1'])).toBeGreaterThan(0)
    expect(scoreSearchMatch({...FIELDS, title: 'Other', body: 'other'}, ['projects'])).toBeGreaterThan(0)
  })

  it('returns zero with no terms', () => {
    expect(scoreSearchMatch(FIELDS, [])).toBe(0)
  })
})

describe('search snippets', () => {
  it('returns undefined when nothing matches', () => {
    expect(buildSearchSnippet('Hello world', ['missing'])).toBeUndefined()
    expect(buildSearchSnippet('Hello world', [])).toBeUndefined()
    expect(buildSearchSnippet('', ['hello'])).toBeUndefined()
  })

  it('points match offsets at the term inside the excerpt', () => {
    const snippet = buildSearchSnippet('GreenField is the contract boundary beneath Modula Native.', ['contract'])
    expect(snippet).toBeDefined()
    expect(snippet!.text.slice(snippet!.matchStart, snippet!.matchStart + snippet!.matchLength)).toBe('contract')
    expect(snippet!.text.startsWith('GreenField')).toBe(true)
  })

  it('trims far-away context with ellipses and keeps the offsets honest', () => {
    const body = `${'filler text '.repeat(20)}needle${' more filler'.repeat(20)}`
    const snippet = buildSearchSnippet(body, ['needle'])
    expect(snippet).toBeDefined()
    expect(snippet!.text.startsWith('…')).toBe(true)
    expect(snippet!.text.endsWith('…')).toBe(true)
    expect(snippet!.text.slice(snippet!.matchStart, snippet!.matchStart + snippet!.matchLength)).toBe('needle')
    expect(snippet!.text.length).toBeLessThanOrEqual(222)
  })

  it('prefers a title match over a body excerpt', () => {
    const snippet = snippetForNote('Platform Architecture', 'The platform contract is frozen.', ['architecture'])
    expect(snippet?.text).toBe('Platform Architecture')
    expect(snippetForNote('Other title', 'The platform contract is frozen.', ['platform'])?.text).toContain('platform')
  })
})

describe('store search with ranking and snippets', () => {
  it('matches all terms anywhere (AND) instead of one adjacent substring', () => {
    const vault = store()
    vault.createNote({title: 'Architecture', document: createDocumentFromText('The platform contract is frozen.'), idempotencyKey: 'snip-and-1'})
    vault.createNote({title: 'Unrelated', document: createDocumentFromText('Nothing about either word.'), idempotencyKey: 'snip-and-2'})
    const results = vault.search('platform architecture')
    expect(results).toHaveLength(1)
    expect(results[0]?.title).toBe('Architecture')
  })

  it('ranks a title match above a body-only match', () => {
    const vault = store()
    vault.createNote({title: 'Daily notes', document: createDocumentFromText('The platform contract.'), idempotencyKey: 'snip-rank-1'})
    vault.createNote({title: 'Platform overview', document: createDocumentFromText('Something else entirely.'), idempotencyKey: 'snip-rank-2'})
    const results = vault.search('platform')
    expect(results.map(result => result.title)).toEqual(['Platform overview', 'Daily notes'])
  })

  it('keeps an explicit sort stable for cursor pagination, even with a query', () => {
    const vault = store()
    for (const title of ['Fixture 0002', 'Fixture 0001', 'Fixture 0000']) {
      vault.createNote({title, document: createDocumentFromText(`Body ${title}`), idempotencyKey: `sort-${title}`})
    }
    const page = vault.queryNotes({query: 'Fixture', limit: 2, sort: 'title', direction: 'asc'})
    expect(page.items.map(note => note.title)).toEqual(['Fixture 0000', 'Fixture 0001'])
    expect(page.nextCursor).toBe('2')
    const rest = vault.queryNotes({query: 'Fixture', cursor: page.nextCursor ?? undefined, limit: 2, sort: 'title', direction: 'asc'})
    expect(rest.items.map(note => note.title)).toEqual(['Fixture 0002'])
  })

  it('attaches a snippet with honest match offsets to each result', () => {
    const vault = store()
    vault.createNote({title: 'Drill', document: createDocumentFromText('The production architecture can be reconstructed from clean storage.'), idempotencyKey: 'snip-meta-1'})
    const [result] = vault.search('reconstructed')
    expect(result?.metadata.snippet).toContain('reconstructed')
    const start = result?.metadata.snippetMatchStart as number
    const length = result?.metadata.snippetMatchLength as number
    expect((result?.metadata.snippet as string).slice(start, start + length)).toBe('reconstructed')
  })

  it('leaves snippets out of the index-time projection and withholds them like the body', () => {
    const vault = store()
    const plain = vault.createNote({title: 'Counted', document: createDocumentFromText('Hello world'), idempotencyKey: 'snip-opt-1'})
    expect(projectNoteForSearch(plain, 'acct-1').metadata.snippet).toBeUndefined()
    expect(projectNoteForSearch(plain, 'acct-1', undefined, [], {query: 'hello'}).metadata.snippet).toContain('Hello')

    const sensitive = vault.createNote({title: 'Secret', document: createDocumentFromText('Do not snippet this'), sensitive: true, idempotencyKey: 'snip-opt-2'})
    expect(projectNoteForSearch(sensitive, 'acct-1', undefined, [], {query: 'snippet'}).metadata.snippet).toBeUndefined()
    expect(projectNoteForSearch(sensitive, 'acct-1', undefined, [], {query: 'snippet', includeSensitiveBody: true}).metadata.snippet).toContain('snippet')

    const deleted = vault.softDeleteNote(vault.createNote({title: 'Gone', document: createDocumentFromText('Gone body'), idempotencyKey: 'snip-opt-3'}).id)
    expect(projectNoteForSearch(deleted, 'acct-1', undefined, [], {query: 'gone'}).metadata.snippet).toBeUndefined()
  })
})

describe('diacritic-insensitive search (2026-12-14)', () => {
  it('finds Romanian diacritics from a plain query, offsets on the real text', () => {
    expect(tokenizeSearchQuery('Învăț ȘCOALĂ')).toEqual(['invat', 'scoala'])
    const snippet = buildSearchSnippet('Mergem la Școală mâine dimineață.', ['scoala'])
    expect(snippet).toBeDefined()
    expect(snippet!.text.slice(snippet!.matchStart, snippet!.matchStart + snippet!.matchLength)).toBe('Școală')
    expect(scoreSearchMatch({...FIELDS, title: 'Învățare', body: 'x'}, ['invat'])).toBeGreaterThan(0)
  })
  it('never caps the match itself out of a snippet', () => {
    const body = `${'x'.repeat(500)}needle${'y'.repeat(500)}`
    const snippet = buildSearchSnippet(body, ['needle'])
    expect(snippet!.text.slice(snippet!.matchStart, snippet!.matchStart + snippet!.matchLength)).toBe('needle')
  })
  it('withholds attachment names for deleted notes like the body', () => {
    const vault = store()
    const note = vault.createNote({title: 'Gone', document: createDocumentFromText('body'), idempotencyKey: 'del-att-1'})
    const deleted = vault.softDeleteNote(note.id)
    const attachment = {id: 'a1', noteId: note.id, name: 'secret.pdf'} as never
    expect(projectNoteForSearch(deleted, 'acct-1', undefined, [attachment]).metadata.attachmentNames).toEqual([])
  })
})
