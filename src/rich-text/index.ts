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
 * Per-type field allowlists. A block is rebuilt from only the fields its
 * type legitimately carries, so stray or unknown fields — a paragraph
 * smuggling targetNoteId, worksheet lines, a typed list, an attachment
 * or source reference — can never travel to another surface. Nested
 * worksheet/list data is deep-copied field by field for the same reason.
 */
function sanitiseBlock(block: VaultDocumentBlock, surface: RichTextSurface): VaultDocumentBlock {
  const clean: VaultDocumentBlock = {id: block.id, type: block.type}
  const text = () => { if (typeof block.text === 'string') clean.text = block.text }
  const title = () => { if (typeof block.title === 'string') clean.title = block.title }
  const inlines = () => { if (block.inlines) clean.inlines = sanitiseInlines(block.inlines, surface) }
  const items = () => { if (Array.isArray(block.items)) clean.items = [...block.items] }
  const url = () => { if (safeUrl(block.url)) clean.url = block.url }
  const reference = () => {
    if (typeof block.attachmentId === 'string' && RECORD_ID_PATTERN.test(block.attachmentId)) clean.attachmentId = block.attachmentId
    if (typeof block.sourceRef === 'string' && RECORD_ID_PATTERN.test(block.sourceRef)) clean.sourceRef = block.sourceRef
    if (typeof block.mimeType === 'string') clean.mimeType = block.mimeType
    if (typeof block.alt === 'string') clean.alt = block.alt
    title()
  }
  switch (block.type) {
    case 'paragraph': case 'quote': text(); inlines(); break
    case 'heading':
      text(); inlines()
      if (block.level === 1 || block.level === 2 || block.level === 3) clean.level = block.level
      break
    case 'bullet-list': case 'numbered-list': items(); break
    case 'checklist':
      items()
      if (Array.isArray(block.checked)) clean.checked = [...block.checked]
      break
    case 'code':
      text()
      if (typeof block.language === 'string') clean.language = block.language
      break
    case 'divider': break
    case 'callout': text(); title(); inlines(); break
    case 'link-preview': url(); title(); text(); break
    case 'image-reference': case 'file-reference': reference(); break
    case 'audio-reference':
      reference()
      if (typeof block.durationMs === 'number') clean.durationMs = block.durationMs
      break
    case 'note-reference':
      if (typeof block.targetNoteId === 'string' && RECORD_ID_PATTERN.test(block.targetNoteId)) clean.targetNoteId = block.targetNoteId
      title()
      break
    case 'table':
      if (Array.isArray(block.columns)) clean.columns = [...block.columns]
      if (Array.isArray(block.rows)) clean.rows = block.rows.map(row => [...row])
      break
    case 'worksheet':
      if (Array.isArray(block.lines)) clean.lines = [...block.lines]
      if (block.locale === 'en-GB' || block.locale === 'ro-RO') clean.locale = block.locale
      break
    case 'typed-list':
      if (block.list) clean.list = {
        kind: block.list.kind,
        sections: block.list.sections.map(section => ({
          id: section.id, name: section.name,
          ...(section.custom === undefined ? {} : {custom: section.custom}),
        })),
        items: block.list.items.map(item => ({
          id: item.id, text: item.text, sectionId: item.sectionId,
          checked: item.checked, placedBy: item.placedBy,
        })),
      }
      break
  }
  return clean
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
    return [sanitiseBlock(block, surface)]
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
