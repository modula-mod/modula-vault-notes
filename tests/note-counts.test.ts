import {describe, expect, it} from 'vitest'
import {countCharacters, countWords, createDocumentFromText, documentCounts} from '../src/document/index.js'
import {VaultNotesStore} from '../src/records/store.js'
import {projectNoteForSearch} from '../src/search/index.js'

function store() {
  return new VaultNotesStore({accountId: 'acct-1', actorId: 'actor-1', requestId: 'req-1', correlationId: 'corr-1'})
}

describe('note word and character counts', () => {
  it('counts whitespace-separated words and ignores empty text', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('   \n\t  ')).toBe(0)
    expect(countWords('one')).toBe(1)
    expect(countWords('two words')).toBe(2)
    expect(countWords('one\ntwo\n\nthree')).toBe(3)
    expect(countWords('hello,  world!')).toBe(2)
  })

  it('counts characters as Unicode code points', () => {
    expect(countCharacters('')).toBe(0)
    expect(countCharacters('abc')).toBe(3)
    expect(countCharacters('a😀b')).toBe(3)
  })

  it('derives counts from a structured document through its plain-text projection', () => {
    const counts = documentCounts(createDocumentFromText('Hello world\n\nSecond paragraph'))
    expect(counts).toEqual({wordCount: 4, characterCount: 'Hello world\nSecond paragraph'.length})
    expect(documentCounts(createDocumentFromText(''))).toEqual({wordCount: 0, characterCount: 0})
  })

  it('projects counts into search metadata for ordinary notes', () => {
    const vault = store()
    const note = vault.createNote({title: 'Counted', document: createDocumentFromText('Hello world'), idempotencyKey: 'count-1'})
    const projected = projectNoteForSearch(note, 'acct-1')
    expect(projected.metadata.wordCount).toBe(2)
    expect(projected.metadata.characterCount).toBe('Hello world'.length)
  })

  it('withholds counts for sensitive notes unless their body is opted in, and for deleted notes', () => {
    const vault = store()
    const sensitive = vault.createNote({title: 'Secret', document: createDocumentFromText('Do not count this'), sensitive: true, idempotencyKey: 'count-sensitive'})
    expect(projectNoteForSearch(sensitive, 'acct-1').metadata.wordCount).toBeUndefined()
    expect(projectNoteForSearch(sensitive, 'acct-1').metadata.characterCount).toBeUndefined()
    expect(projectNoteForSearch(sensitive, 'acct-1', undefined, [], {includeSensitiveBody: true}).metadata.wordCount).toBe(4)

    const deleted = vault.softDeleteNote(vault.createNote({title: 'Gone', document: createDocumentFromText('Gone body'), idempotencyKey: 'count-deleted'}).id)
    const projected = projectNoteForSearch(deleted, 'acct-1')
    expect(projected.status).toBe('deleted')
    expect(projected.body).toBeUndefined()
    expect(projected.metadata.wordCount).toBeUndefined()
    expect(projected.metadata.characterCount).toBeUndefined()
  })
})
