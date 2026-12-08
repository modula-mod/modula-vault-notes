import {describe, expect, it} from 'vitest'
import {checklistProgress, createDocumentFromText, readingTimeMinutes} from '../src/document/index.js'
import {VaultNotesStore} from '../src/records/store.js'
import {projectNoteForSearch} from '../src/search/index.js'

function store() {
  return new VaultNotesStore({accountId: 'acct-1', actorId: 'actor-1', requestId: 'req-1', correlationId: 'corr-1'})
}

describe('checklist progress', () => {
  it('counts finished items over all checklist blocks', () => {
    const document = {
      schemaVersion: '1.0.0' as const,
      blocks: [
        {id: 'b1', type: 'checklist' as const, items: ['One', 'Two', 'Three'], checked: [true, false, true]},
        {id: 'b2', type: 'paragraph' as const, text: 'Not a checklist'},
        {id: 'b3', type: 'checklist' as const, items: ['Four'], checked: [false]},
      ],
    }
    expect(checklistProgress(document)).toEqual({done: 2, total: 4})
  })

  it('reports zero of zero for notes without checklists', () => {
    expect(checklistProgress(createDocumentFromText('Hello world'))).toEqual({done: 0, total: 0})
    expect(checklistProgress({schemaVersion: '1.0.0', blocks: []})).toEqual({done: 0, total: 0})
  })

  it('never counts past the items a block can account for', () => {
    const document = {
      schemaVersion: '1.0.0' as const,
      blocks: [{id: 'b1', type: 'checklist' as const, items: ['One'], checked: [true, true, true]}],
    }
    expect(checklistProgress(document)).toEqual({done: 1, total: 1})
  })
})

describe('reading time', () => {
  it('reads at 200 words per minute with a one-minute floor', () => {
    expect(readingTimeMinutes(0)).toBe(0)
    expect(readingTimeMinutes(1)).toBe(1)
    expect(readingTimeMinutes(200)).toBe(1)
    expect(readingTimeMinutes(201)).toBe(2)
    expect(readingTimeMinutes(400)).toBe(2)
    expect(readingTimeMinutes(1000)).toBe(5)
  })
})

describe('checklist and reading-time projection', () => {
  it('projects progress and reading time into search metadata for ordinary notes', () => {
    const vault = store()
    const document = {
      schemaVersion: '1.0.0' as const,
      blocks: [
        {id: 'b1', type: 'paragraph' as const, text: 'Hello world'},
        {id: 'b2', type: 'checklist' as const, items: ['One', 'Two'], checked: [true, false]},
      ],
    }
    const note = vault.createNote({title: 'Progress', document, idempotencyKey: 'progress-1'})
    const projected = projectNoteForSearch(note, 'acct-1')
    expect(projected.metadata.checklistDone).toBe(1)
    expect(projected.metadata.checklistTotal).toBe(2)
    expect(projected.metadata.readingTimeMinutes).toBe(1)
    expect(projected.metadata.wordCount).toBe(4)
  })

  it('withholds progress and reading time for sensitive notes unless opted in, and for deleted notes', () => {
    const vault = store()
    const document = {
      schemaVersion: '1.0.0' as const,
      blocks: [{id: 'b1', type: 'checklist' as const, items: ['Secret task'], checked: [true]}],
    }
    const sensitive = vault.createNote({title: 'Secret', document, sensitive: true, idempotencyKey: 'progress-sensitive'})
    const withheld = projectNoteForSearch(sensitive, 'acct-1').metadata
    expect(withheld.checklistDone).toBeUndefined()
    expect(withheld.checklistTotal).toBeUndefined()
    expect(withheld.readingTimeMinutes).toBeUndefined()
    const optedIn = projectNoteForSearch(sensitive, 'acct-1', undefined, [], {includeSensitiveBody: true}).metadata
    expect(optedIn.checklistDone).toBe(1)
    expect(optedIn.checklistTotal).toBe(1)

    const deleted = vault.softDeleteNote(vault.createNote({title: 'Gone', document, idempotencyKey: 'progress-deleted'}).id)
    const gone = projectNoteForSearch(deleted, 'acct-1').metadata
    expect(gone.checklistDone).toBeUndefined()
    expect(gone.readingTimeMinutes).toBeUndefined()
  })
})
