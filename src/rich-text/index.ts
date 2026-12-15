import {plainTextProjection} from '../document/index.js'
import type {
  VaultDocumentBlock, VaultDocumentBlockType, VaultDocumentInline,
  VaultInlineMark, VaultInlineMarkType, VaultRecordKind, VaultStructuredDocument,
} from '../types.js'

/**
 * Semantic rich text (find 452). Modula's own cross-platform attribute
 * schema is the document model itself: a record-reference mark carries a
 * typed kind and the real record ID, so Kotlin, Svelte, RN and Swift all
 * read the same JSON — no platform attributed-string format is stored.
 * Per-surface rules say what each surface accepts; sanitising a paste
 * keeps the words, drops marks the surface may not carry, and never lets
 * a private note/task reference travel into a post.
 */
export type RichTextSurface = 'vault-note' | 'long-form' | 'post'

export const RECORD_ID_PATTERN = /^[A-Za-z0-9._:-]{1,180}$/
export const RECORD_KINDS: VaultRecordKind[] = ['mention', 'task', 'place', 'module', 'note']

const ALL_BLOCKS: VaultDocumentBlockType[] = ['paragraph', 'heading', 'bullet-list',
  'numbered-list', 'checklist', 'quote', 'code', 'divider', 'callout', 'link-preview',
  'image-reference', 'file-reference', 'audio-reference', 'note-reference', 'table',
  'worksheet', 'typed-list']
const ALL_MARKS: VaultInlineMarkType[] = ['bold', 'italic', 'underline',
  'strikethrough', 'code', 'link', 'note-reference', 'record-reference']

export const SURFACE_RULES: Record<RichTextSurface, {
  blocks: VaultDocumentBlockType[]; marks: VaultInlineMarkType[]; recordKinds: VaultRecordKind[]
}> = {
  'vault-note': {blocks: ALL_BLOCKS, marks: ALL_MARKS, recordKinds: RECORD_KINDS},
  // Long-form is published writing: worksheets, typed lists and private
  // note/task references stay in the note; their words may travel as text.
  'long-form': {
    blocks: ALL_BLOCKS.filter(b => !['worksheet', 'typed-list', 'note-reference'].includes(b)),
    marks: ALL_MARKS.filter(m => m !== 'note-reference'),
    recordKinds: ['mention', 'place', 'module'],
  },
  post: {
    blocks: ['paragraph', 'heading', 'bullet-list', 'numbered-list', 'quote',
      'divider', 'link-preview', 'image-reference'],
    marks: ['bold', 'italic', 'link', 'record-reference'],
    recordKinds: ['mention', 'place', 'module'],
  },
}

function safeUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > 2048) return false
  try { return ['https:', 'http:', 'mailto:'].includes(new URL(value).protocol) }
  catch { return false }
}

function sanitiseMark(mark: VaultInlineMark, surface: RichTextSurface): VaultInlineMark | undefined {
  const rules = SURFACE_RULES[surface]
  if (!mark || !rules.marks.includes(mark.type)) return undefined
  if (mark.type === 'link') return safeUrl(mark.href) ? {type: 'link', href: mark.href} : undefined
  if (mark.type === 'note-reference') {
    return typeof mark.noteId === 'string' && RECORD_ID_PATTERN.test(mark.noteId)
      ? {type: 'note-reference', noteId: mark.noteId} : undefined
  }
  if (mark.type === 'record-reference') {
    return mark.recordKind !== undefined && rules.recordKinds.includes(mark.recordKind)
      && typeof mark.recordId === 'string' && RECORD_ID_PATTERN.test(mark.recordId)
      ? {type: 'record-reference', recordKind: mark.recordKind, recordId: mark.recordId}
      : undefined
  }
  return {type: mark.type}
}

function sanitiseInlines(inlines: VaultDocumentInline[] | undefined, surface: RichTextSurface) {
  return inlines?.map(inline => {
    const marks = (inline.marks ?? []).flatMap(mark => {
      const clean = sanitiseMark(mark, surface)
      return clean ? [clean] : []
    })
    return marks.length > 0 ? {text: inline.text, marks} : {text: inline.text}
  })
}

/**
 * Paste/import sanitising for a surface. A block the surface cannot hold
 * becomes a paragraph of its plain text (a worksheet keeps expression and
 * result, a checklist pasted into a post becomes bullets) — words are
 * never silently deleted, styling and private references are.
 */
export function sanitiseForSurface(
  document: VaultStructuredDocument, surface: RichTextSurface,
): VaultStructuredDocument {
  const rules = SURFACE_RULES[surface]
  const blocks: VaultDocumentBlock[] = document.blocks.flatMap(block => {
    if (block.type === 'checklist' && !rules.blocks.includes('checklist')) {
      return [{id: block.id, type: 'bullet-list' as const, items: block.items ?? []}]
    }
    if (!rules.blocks.includes(block.type)) {
      const text = plainTextProjection({schemaVersion: '1.0.0', blocks: [block]})
      return text === '' ? [] : [{id: block.id, type: 'paragraph' as const, text}]
    }
    const clean: VaultDocumentBlock = {...block}
    if (clean.url !== undefined && !safeUrl(clean.url)) delete clean.url
    if (block.inlines) clean.inlines = sanitiseInlines(block.inlines, surface)
    return [clean]
  })
  return {schemaVersion: '1.0.0', blocks}
}

/** Every real record a document points at, deduplicated, in first-seen order. */
export function collectRecordReferences(
  document: VaultStructuredDocument,
): Array<{kind: VaultRecordKind; recordId: string}> {
  const seen = new Set<string>()
  const references: Array<{kind: VaultRecordKind; recordId: string}> = []
  const add = (kind: VaultRecordKind, recordId: string | undefined) => {
    if (!recordId || !RECORD_ID_PATTERN.test(recordId)) return
    const key = `${kind}:${recordId}`
    if (!seen.has(key)) { seen.add(key); references.push({kind, recordId}) }
  }
  for (const block of document.blocks) {
    if (block.type === 'note-reference') add('note', block.targetNoteId)
    for (const inline of block.inlines ?? []) {
      for (const mark of inline.marks ?? []) {
        if (mark.type === 'record-reference' && mark.recordKind) add(mark.recordKind, mark.recordId)
        if (mark.type === 'note-reference') add('note', mark.noteId)
      }
    }
  }
  return references
}
