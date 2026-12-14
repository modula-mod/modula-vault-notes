import {checklistProgress, countCharacters, countWords, readingTimeMinutes} from '../document/index.js'
import type {VaultAttachmentRecord, VaultFolderRecord, VaultNoteRecord} from '../types.js'

export type VaultNotesSearchDocument = {
  entityType: 'note' | 'vault-folder'
  entityId: string
  accountId: string
  title: string
  body?: string
  tags: string[]
  status: 'active' | 'deleted'
  sourceVersion: number
  metadata: Record<string, unknown>
}

/**
 * Case- and diacritic-folded text, so "invat" finds "învăț" and "scoala"
 * finds "Școală". Romanian (and most European) notes are routinely typed
 * with diacritics and searched without them.
 */
export function foldSearchText(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** Folded text plus, for each folded code unit, its offset in the original. */
function foldWithMap(text: string): {folded: string; map: number[]} {
  let folded = ''
  const map: number[] = []
  for (let index = 0; index < text.length; index += 1) {
    const piece = foldSearchText(text[index] ?? '')
    for (let at = 0; at < piece.length; at += 1) map.push(index)
    folded += piece
  }
  return {folded, map}
}

/** Folded, de-duplicated search terms; an empty query yields no terms. */
export function tokenizeSearchQuery(query: string): string[] {
  return [...new Set(foldSearchText(query).split(/\s+/).filter(Boolean))]
}

export type SearchSnippet = {
  /** Excerpt around the best match, with ellipses where text was trimmed. */
  text: string
  /** Offset of the match inside `text`, for host-side highlighting. */
  matchStart: number
  /** Length of the matched term inside `text`. */
  matchLength: number
}

const SNIPPET_CONTEXT = 60
const SNIPPET_MAX_LENGTH = 220

/**
 * Best excerpt of `text` for the given terms: the window around the earliest
 * match, expanded to word boundaries and capped in length. Returns undefined
 * when no term occurs in the text.
 */
export function buildSearchSnippet(text: string, terms: string[]): SearchSnippet | undefined {
  if (!text || terms.length === 0) return undefined
  const {folded, map} = foldWithMap(text)
  let best: {start: number; length: number} | undefined
  for (const rawTerm of terms) {
    const term = foldSearchText(rawTerm)
    if (!term) continue
    const at = folded.indexOf(term)
    if (at === -1) continue
    // Map back to original offsets so highlighting lands on the real
    // (diacritic-carrying) characters, including trailing combining marks.
    const start = map[at] ?? 0
    let end = (map[at + term.length - 1] ?? start) + 1
    while (end < text.length && /[\u0300-\u036f]/.test(text[end] ?? '')) end += 1
    if (!best || start < best.start) best = {start, length: end - start}
  }
  if (!best) return undefined
  let start = Math.max(0, best.start - SNIPPET_CONTEXT)
  let end = Math.min(text.length, best.start + best.length + SNIPPET_CONTEXT)
  // Expand to word boundaries so the excerpt never starts or ends mid-word.
  while (start > 0 && !/\s/.test(text[start - 1] ?? '')) start -= 1
  while (end < text.length && !/\s/.test(text[end] ?? '')) end += 1
  if (end - start > SNIPPET_MAX_LENGTH) {
    // A very long unbroken token can expand the window far past the cap;
    // re-centre on the match so the cap never cuts the match itself out.
    const cap = Math.max(SNIPPET_MAX_LENGTH, best.length)
    start = Math.max(0, Math.min(best.start - Math.floor((cap - best.length) / 2), text.length - cap))
    end = Math.min(text.length, start + cap)
  }
  const raw = text.slice(start, end)
  const trimmedLeading = raw.length - raw.trimStart().length
  const excerpt = raw.trim()
  const leading = start > 0 ? '…' : ''
  const trailing = end < text.length ? '…' : ''
  // The match offset is measured inside the trimmed excerpt, so a window
  // that opened on whitespace still highlights the right characters.
  return {text: `${leading}${excerpt}${trailing}`, matchStart: leading.length + (best.start - start) - trimmedLeading, matchLength: best.length}
}

export type SearchableNoteFields = {
  title: string
  body: string
  tags: string
  folderName: string
  properties: string
  attachments: string
}

/**
 * Relevance for AND matching: every term must occur in at least one field.
 * Title terms weigh most, then tags and folder, then body, then properties
 * and attachment names. Zero means the note does not match.
 */
export function scoreSearchMatch(fields: SearchableNoteFields, terms: string[]): number {
  if (terms.length === 0) return 0
  const haystacks = {
    title: foldSearchText(fields.title),
    tags: foldSearchText(fields.tags),
    folder: foldSearchText(fields.folderName),
    body: foldSearchText(fields.body),
    properties: foldSearchText(fields.properties),
    attachments: foldSearchText(fields.attachments),
  }
  let score = 0
  for (const rawTerm of terms) {
    const term = foldSearchText(rawTerm)
    let termScore = 0
    if (haystacks.title.includes(term)) termScore += 10
    if (haystacks.tags.includes(term)) termScore += 5
    if (haystacks.folder.includes(term)) termScore += 5
    if (haystacks.body.includes(term)) termScore += 3
    if (haystacks.properties.includes(term)) termScore += 1
    if (haystacks.attachments.includes(term)) termScore += 1
    if (termScore === 0) return 0
    score += termScore
  }
  return score
}

/** Snippet for a note: a title match wins, otherwise the best body excerpt. */
export function snippetForNote(title: string, body: string | undefined, terms: string[]): SearchSnippet | undefined {
  if (terms.length === 0) return undefined
  const titleSnippet = buildSearchSnippet(title, terms)
  if (titleSnippet) return titleSnippet
  return body === undefined ? undefined : buildSearchSnippet(body, terms)
}

export function projectNoteForSearch(
  note: VaultNoteRecord,
  accountId: string,
  folder?: VaultFolderRecord,
  attachments: VaultAttachmentRecord[] = [],
  options: {includeSensitiveBody?: boolean; query?: string} = {},
): VaultNotesSearchDocument {
  const attachmentNames = attachments.filter(attachment => attachment.noteId === note.id).map(attachment => attachment.name)
  const propertyText = (note.properties?.values ?? []).flatMap(property => Array.isArray(property.value) ? property.value : [property.value]).filter(value => value !== null).join(' ')
  const body = [note.plainTextProjection, propertyText, attachmentNames.join(' ')].filter(Boolean).join('\n')
  // Word and character counts describe the note's own body text only, and
  // follow the same privacy rule as the body: no counts for deleted notes,
  // and none for sensitive notes unless the caller opted into their body.
  const countableBody = note.deletedAt || (note.sensitive && !options.includeSensitiveBody) ? undefined : note.plainTextProjection
  const checklist = countableBody === undefined ? undefined : checklistProgress(note.document)
  const snippet = countableBody === undefined || !options.query ? undefined : snippetForNote(note.title, body, tokenizeSearchQuery(options.query))
  return {
    entityType: 'note',
    entityId: note.id,
    accountId,
    title: note.title,
    body: note.deletedAt || (note.sensitive && !options.includeSensitiveBody) ? undefined : body,
    tags: note.tagIds,
    status: note.deletedAt ? 'deleted' : 'active',
    sourceVersion: note.revision,
    metadata: {
      moduleId: 'digital.modula.vault-notes',
      folderId: note.folderId,
      folderName: folder?.name,
      sourceTitle: note.source?.title,
      sourceAuthor: note.source?.authorDisplayName,
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
      archived: note.archived,
      pinned: note.pinned,
      favourite: note.favourite,
      sensitive: note.sensitive === true,
      hasAttachment: attachmentNames.length > 0 || Boolean(note.attachmentIds?.length),
      attachmentNames: note.deletedAt || (note.sensitive && !options.includeSensitiveBody) ? [] : attachmentNames,
      contentFormat: note.contentFormat ?? 'blocks-v1',
      wordCount: countableBody === undefined ? undefined : countWords(countableBody),
      characterCount: countableBody === undefined ? undefined : countCharacters(countableBody),
      readingTimeMinutes: countableBody === undefined ? undefined : readingTimeMinutes(countWords(countableBody)),
      checklistDone: checklist?.done,
      checklistTotal: checklist?.total,
      snippet: snippet?.text,
      snippetMatchStart: snippet?.matchStart,
      snippetMatchLength: snippet?.matchLength,
    },
  }
}

export function projectFolderForSearch(folder: VaultFolderRecord, accountId: string): VaultNotesSearchDocument {
  return {
    entityType: 'vault-folder',
    entityId: folder.id,
    accountId,
    title: folder.name,
    tags: [],
    status: 'active',
    sourceVersion: Number.isFinite(Date.parse(folder.updatedAt)) ? Date.parse(folder.updatedAt) : 0,
    metadata: {
      moduleId: 'digital.modula.vault-notes',
      parentFolderId: folder.parentFolderId,
      position: folder.position,
      createdAt: folder.createdAt,
      updatedAt: folder.updatedAt,
    },
  }
}
