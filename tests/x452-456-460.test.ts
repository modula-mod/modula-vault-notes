import {describe, expect, it} from 'vitest'
import {
  addCustomSection, addTypedListItem, collectRecordReferences, createTypedList,
  emptyCorrectionStore, evaluateWorksheet, moveTypedListItem, plainTextProjection,
  sanitiseForSurface, suggestSection, validateStructuredDocument,
  type VaultStructuredDocument,
} from '../src/index.js'

const doc: VaultStructuredDocument = {schemaVersion: '1.0.0', blocks: [
  {id: 'p1', type: 'paragraph', inlines: [
    {text: 'Ask '},
    {text: 'Andrei', marks: [{type: 'record-reference', recordKind: 'mention', recordId: 'identity-1'}]},
    {text: ' about '},
    {text: 'the task', marks: [{type: 'record-reference', recordKind: 'task', recordId: 'task-9'}]},
    {text: ' in '},
    {text: 'King\u2019s Lynn', marks: [{type: 'record-reference', recordKind: 'place', recordId: 'place-kl'}]},
    {text: ' and '},
    {text: 'Vault Notes', marks: [{type: 'record-reference', recordKind: 'module', recordId: 'digital.modula.vault-notes'}]},
    {text: ' bad', marks: [{type: 'link', href: 'javascript:alert(1)'}]},
  ]},
  {id: 'w1', type: 'worksheet', locale: 'en-GB', lines: ['rent = 1200', 'total = rent + 50']},
  {id: 'c1', type: 'checklist', items: ['one'], checked: [true]},
]}

describe('452 semantic rich text', () => {
  it('validates typed record references and rejects id-less ones', () => {
    // The fixture's only fault is its deliberate javascript: link.
    expect(validateStructuredDocument(doc).issues).toEqual(['BLOCK_0_INLINE_8_UNSAFE_LINK'])
    const bad = {schemaVersion: '1.0.0', blocks: [{id: 'p', type: 'paragraph',
      inlines: [{text: 'x', marks: [{type: 'record-reference', recordKind: 'mention'}]}]}]}
    expect(validateStructuredDocument(bad).issues).toContain('BLOCK_0_INLINE_0_INVALID_RECORD_REFERENCE')
  })
  it('collects real record IDs in order', () => {
    expect(collectRecordReferences(doc)).toEqual([
      {kind: 'mention', recordId: 'identity-1'}, {kind: 'task', recordId: 'task-9'},
      {kind: 'place', recordId: 'place-kl'}, {kind: 'module', recordId: 'digital.modula.vault-notes'}])
  })
  it('a post cannot import note-only styling or private references, words kept', () => {
    const post = sanitiseForSurface(doc, 'post')
    expect(collectRecordReferences(post).map(r => r.kind)).toEqual(['mention', 'place', 'module'])
    expect(post.blocks.map(b => b.type)).toEqual(['paragraph', 'paragraph', 'bullet-list'])
    expect(post.blocks[1]!.text).toContain('total = rent + 50 → 1,250')
    expect(JSON.stringify(post)).not.toContain('javascript:')
    expect(plainTextProjection(post)).toContain('the task')
    expect(validateStructuredDocument(post).valid).toBe(true)
  })
  it('stray private fields on an allowed block never travel (review regression)', () => {
    const dirty = {schemaVersion: '1.0.0', blocks: [
      {id: 'p', type: 'paragraph', text: 'hello', targetNoteId: 'secret-note',
        attachmentId: 'secret-attachment', sourceRef: 'secret-source',
        lines: ['rent = 1200'], locale: 'en-GB', url: 'https://example.com',
        list: {kind: 'groceries', sections: [{id: 's', name: 'S'}], items: []},
        columns: ['a'], rows: [['b']], items: ['x'], checked: [true], level: 1,
        unknownField: 'secret-unknown'},
      {id: 'h', type: 'heading', text: 'Title', level: 2, targetNoteId: 'secret-note'},
      {id: 'i', type: 'image-reference', attachmentId: 'img-1', alt: 'A cat',
        targetNoteId: 'secret-note', lines: ['x = 1']},
    ]} as unknown as VaultStructuredDocument
    for (const surface of ['post', 'long-form', 'vault-note'] as const) {
      const clean = sanitiseForSurface(dirty, surface)
      expect(clean.blocks[0]).toEqual({id: 'p', type: 'paragraph', text: 'hello'})
      expect(clean.blocks[1]).toEqual({id: 'h', type: 'heading', text: 'Title', level: 2})
      expect(clean.blocks[2]).toEqual({id: 'i', type: 'image-reference', attachmentId: 'img-1', alt: 'A cat'})
      expect(JSON.stringify(clean)).not.toContain('secret-')
    }
  })
  it('prototype names are unknown functions, not callables', () => {
    expect(evaluateWorksheet(['constructor(1)', '__proto__(1)', 'toString(1)']).map(r => r.error))
      .toEqual(['UNKNOWN_FUNCTION', 'UNKNOWN_FUNCTION', 'UNKNOWN_FUNCTION'])
  })
  it('vault-note keeps everything valid', () => {
    expect(sanitiseForSurface(doc, 'vault-note').blocks.map(b => b.type))
      .toEqual(['paragraph', 'worksheet', 'checklist'])
  })
})

describe('456 living maths', () => {
  it('variables, dependency order, dependents update on change', () => {
    const lines = ['total = rent + bills', 'rent = 1200', 'bills = 180', 'total / 2']
    expect(evaluateWorksheet(lines).map(r => r.value)).toEqual([1380, 1200, 180, 690])
    expect(evaluateWorksheet(['total = rent + bills', 'rent = 1300', 'bills = 180'])[0]!.value).toBe(1480)
  })
  it('deterministic grammar: precedence, power, percent, functions, currency as plain number', () => {
    const values = evaluateWorksheet(['2 + 3 * 4', '(2 + 3) * 4', '2 ^ 3 ^ 2', '200 * 15%',
      'max(3; 9; 4)', 'round(1.2345; 2)', '£1,200 + 50', '-5 + 2', '-2 ^ 2', '2 ^ -1']).map(r => r.value)
    expect(values).toEqual([14, 20, 512, 30, 9, 1.23, 1250, -3, -4, 0.5])
  })
  it('Romanian decimals and grouping; ambiguous separators error, never guess', () => {
    expect(evaluateWorksheet(['1.234,5 + 0,5'], 'ro-RO')[0]!.value).toBe(1235)
    expect(evaluateWorksheet(['1,23'], 'en-GB')[0]!.error).toBe('SYNTAX')
    expect(evaluateWorksheet(['1.23'], 'ro-RO')[0]!.error).toBe('SYNTAX')
  })
  it('honest error states, expression kept in projection', () => {
    const results = evaluateWorksheet(['a = b + 1', 'b = a + 1', 'nope + 1', '1 / 0',
      'a = 5', 'wat(1)', '2 +', '# note', ''])
    expect(results.map(r => r.error ?? r.status)).toEqual(['CYCLE', 'CYCLE',
      'UNKNOWN_VARIABLE', 'DIVISION_BY_ZERO', 'DUPLICATE_VARIABLE', 'UNKNOWN_FUNCTION',
      'SYNTAX', 'comment', 'blank'])
    expect(plainTextProjection({schemaVersion: '1.0.0', blocks: [
      {id: 'w', type: 'worksheet', lines: ['x = 6 * 7', '1 / 0']}]})).toBe('x = 6 * 7 → 42\n1 / 0 → !DIVISION_BY_ZERO')
  })
  it('no eval surface: code-like input is a syntax or name error', () => {
    expect(evaluateWorksheet(['process.exit(1)'])[0]!.status).toBe('error')
    expect(evaluateWorksheet(['10 ^ 400'])[0]!.error).toBe('NOT_FINITE')
  })
})

describe('460 self-sorting typed lists', () => {
  it('suggests in English and Romanian, diacritics folded, longest term wins', () => {
    expect(suggestSection('groceries', 'Oat milk')).toBe('dairy')
    expect(suggestSection('groceries', 'Lapte și ouă')).toBe('dairy')
    expect(suggestSection('groceries', 'Roșii')).toBe('produce')
    expect(suggestSection('groceries', 'Ice cream')).toBe('frozen')
    expect(suggestSection('groceries', 'Înghețată')).toBe('frozen')
    expect(suggestSection('packing', 'Pașaport')).toBe('documents')
    expect(suggestSection('groceries', 'Mystery thing')).toBeUndefined()
  })
  it('unknown lands unsorted; a manual move is remembered per identity only', () => {
    let store = emptyCorrectionStore()
    let list = createTypedList('groceries')
    list = addCustomSection(list, {id: 'market', name: 'Market stall'})
    list = addTypedListItem(list, {id: 'i1', text: 'Milk'}, store, 'identity-a')
    list = addTypedListItem(list, {id: 'i2', text: 'Mystery thing'}, store, 'identity-a')
    expect(list.items.map(i => [i.sectionId, i.placedBy]))
      .toEqual([['dairy', 'suggestion'], ['unsorted', 'unsorted']])
    ;({list, store} = moveTypedListItem(list, 'i1', 'market', store, 'identity-a'))
    // Same identity, fresh list: correction beats the dictionary and the
    // custom section is recreated. Another identity is not taught.
    const again = addTypedListItem(createTypedList('groceries'), {id: 'i3', text: 'milk'}, store, 'identity-a')
    expect(again.items[0]).toMatchObject({sectionId: 'market', placedBy: 'manual'})
    expect(again.sections.some(s => s.id === 'market' && s.custom)).toBe(true)
    const other = addTypedListItem(createTypedList('groceries'), {id: 'i4', text: 'Milk'}, store, 'identity-b')
    expect(other.items[0]!.sectionId).toBe('dairy')
  })
  it('typed-list blocks validate and project by section', () => {
    const list = addTypedListItem(createTypedList('groceries'), {id: 'i1', text: 'Pâine'},
      emptyCorrectionStore(), 'identity-a')
    const document: VaultStructuredDocument = {schemaVersion: '1.0.0',
      blocks: [{id: 'l1', type: 'typed-list', list}]}
    expect(validateStructuredDocument(document).valid).toBe(true)
    expect(plainTextProjection(document)).toBe('Bakery:\n[ ] Pâine')
    const broken = structuredClone(document)
    broken.blocks[0]!.list!.items[0]!.sectionId = 'nowhere'
    expect(validateStructuredDocument(broken).valid).toBe(false)
  })
})
