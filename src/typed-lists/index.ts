import type {VaultTypedList, VaultTypedListKind, VaultTypedListSection} from '../types.js'

/**
 * Self-sorting typed lists (find 460). Categorisation is an on-device
 * dictionary suggestion in English and Romanian — no cloud profiling, no
 * model. A manual move is remembered per identity in a correction store
 * the caller keeps on the device, and a correction always beats the
 * dictionary. Unknown items land in Unsorted rather than a wrong guess.
 * Coverage is stated honestly: groceries and packing, en + ro terms below.
 */
export const UNSORTED_SECTION_ID = 'unsorted'

const DICTIONARY: Record<VaultTypedListKind, Array<{id: string; name: string; terms: string[]}>> = {
  groceries: [
    {id: 'produce', name: 'Fruit and vegetables', terms: ['apple', 'apples', 'banana', 'bananas', 'potato', 'potatoes', 'onion', 'onions', 'tomato', 'tomatoes', 'carrot', 'carrots', 'lettuce', 'lemon', 'lemons', 'garlic', 'pepper', 'peppers', 'cucumber', 'mar', 'mere', 'banane', 'cartofi', 'ceapa', 'rosii', 'morcovi', 'salata', 'lamaie', 'usturoi', 'ardei', 'castraveti']},
    {id: 'dairy', name: 'Dairy and eggs', terms: ['milk', 'cheese', 'yoghurt', 'yogurt', 'butter', 'eggs', 'egg', 'cream', 'lapte', 'branza', 'cascaval', 'iaurt', 'unt', 'oua', 'smantana', 'telemea']},
    {id: 'bakery', name: 'Bakery', terms: ['bread', 'rolls', 'croissant', 'croissants', 'cake', 'paine', 'chifle', 'covrigi', 'prajitura', 'cozonac']},
    {id: 'meat', name: 'Meat and fish', terms: ['chicken', 'beef', 'pork', 'sausages', 'salmon', 'fish', 'ham', 'pui', 'vita', 'porc', 'carnati', 'somon', 'peste', 'sunca', 'mici']},
    {id: 'pantry', name: 'Pantry', terms: ['rice', 'pasta', 'flour', 'sugar', 'salt', 'oil', 'coffee', 'tea', 'cereal', 'orez', 'paste', 'faina', 'zahar', 'sare', 'ulei', 'cafea', 'ceai', 'malai', 'fasole']},
    {id: 'frozen', name: 'Frozen', terms: ['ice cream', 'frozen', 'inghetata', 'congelat', 'congelate']},
    {id: 'drinks', name: 'Drinks', terms: ['water', 'juice', 'cola', 'beer', 'wine', 'apa', 'suc', 'bere', 'vin', 'mineral']},
    {id: 'household', name: 'Household', terms: ['soap', 'shampoo', 'toilet paper', 'detergent', 'bin bags', 'sapun', 'sampon', 'hartie igienica', 'detergent de rufe']},
  ],
  packing: [
    {id: 'clothes', name: 'Clothes', terms: ['shirt', 'shirts', 'trousers', 'shoes', 'jacket', 'socks', 'camasa', 'camasi', 'pantaloni', 'pantofi', 'geaca', 'sosete', 'tricou']},
    {id: 'documents', name: 'Documents', terms: ['passport', 'tickets', 'ticket', 'insurance', 'pasaport', 'bilete', 'bilet', 'asigurare', 'buletin']},
    {id: 'toiletries', name: 'Toiletries', terms: ['toothbrush', 'toothpaste', 'shampoo', 'soap', 'periuta', 'pasta de dinti', 'sampon', 'sapun']},
    {id: 'electronics', name: 'Electronics', terms: ['charger', 'laptop', 'headphones', 'cable', 'incarcator', 'casti', 'cablu', 'telefon']},
  ],
}

/** Lowercase, diacritics folded (ș/ş, ă, î…), punctuation to spaces. */
export function normaliseListText(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export type ListCorrection = {sectionId: string; sectionName: string}
/** Keyed by identity first: one identity's corrections never teach another. */
export type ListCorrectionStore = {
  version: '1.0.0'
  byIdentity: Record<string, Record<string, ListCorrection>>
}

export function emptyCorrectionStore(): ListCorrectionStore {
  return {version: '1.0.0', byIdentity: {}}
}

export function defaultSections(kind: VaultTypedListKind): VaultTypedListSection[] {
  return [...DICTIONARY[kind].map(({id, name}) => ({id, name})),
    {id: UNSORTED_SECTION_ID, name: 'Unsorted'}]
}

export function createTypedList(kind: VaultTypedListKind): VaultTypedList {
  return {kind, sections: defaultSections(kind), items: []}
}

/** Dictionary suggestion only; undefined when nothing matches. Longest term
 * wins so "ice cream" is frozen, not dairy via "cream". */
export function suggestSection(kind: VaultTypedListKind, text: string): string | undefined {
  const normalised = ` ${normaliseListText(text)} `
  let best: {id: string; length: number} | undefined
  for (const section of DICTIONARY[kind]) {
    for (const term of section.terms) {
      if (normalised.includes(` ${term} `) && (!best || term.length > best.length)) {
        best = {id: section.id, length: term.length}
      }
    }
  }
  return best?.id
}

function correctionKey(kind: VaultTypedListKind, text: string): string {
  return `${kind}:${normaliseListText(text)}`
}

export function addTypedListItem(
  list: VaultTypedList, item: {id: string; text: string},
  store: ListCorrectionStore, identityId: string,
): VaultTypedList {
  const text = item.text.trim()
  if (text === '' || list.items.some(existing => existing.id === item.id)) return list
  const correction = store.byIdentity[identityId]?.[correctionKey(list.kind, text)]
  let sections = list.sections
  let sectionId: string
  let placedBy: VaultTypedList['items'][number]['placedBy']
  if (correction) {
    sectionId = correction.sectionId
    placedBy = 'manual'
    if (!sections.some(section => section.id === sectionId)) {
      sections = [...sections, {id: sectionId, name: correction.sectionName, custom: true}]
    }
  } else {
    const suggested = suggestSection(list.kind, text)
    sectionId = suggested && sections.some(s => s.id === suggested) ? suggested : UNSORTED_SECTION_ID
    placedBy = sectionId === UNSORTED_SECTION_ID ? 'unsorted' : 'suggestion'
    if (!sections.some(s => s.id === UNSORTED_SECTION_ID) && sectionId === UNSORTED_SECTION_ID) {
      sections = [...sections, {id: UNSORTED_SECTION_ID, name: 'Unsorted'}]
    }
  }
  return {...list, sections,
    items: [...list.items, {id: item.id, text, sectionId, checked: false, placedBy}]}
}

/** One drag to fix: moves the item and remembers it for this identity. */
export function moveTypedListItem(
  list: VaultTypedList, itemId: string, sectionId: string,
  store: ListCorrectionStore, identityId: string,
): {list: VaultTypedList; store: ListCorrectionStore} {
  const item = list.items.find(candidate => candidate.id === itemId)
  const section = list.sections.find(candidate => candidate.id === sectionId)
  if (!item || !section) return {list, store}
  const nextList = {...list, items: list.items.map(candidate =>
    candidate.id === itemId ? {...candidate, sectionId, placedBy: 'manual' as const} : candidate)}
  const forIdentity = {...(store.byIdentity[identityId] ?? {}),
    [correctionKey(list.kind, item.text)]: {sectionId, sectionName: section.name}}
  return {list: nextList, store: {...store, byIdentity: {...store.byIdentity, [identityId]: forIdentity}}}
}

export function addCustomSection(list: VaultTypedList, section: {id: string; name: string}): VaultTypedList {
  const name = section.name.trim()
  if (name === '' || list.sections.some(s => s.id === section.id)) return list
  return {...list, sections: [...list.sections, {id: section.id, name, custom: true}]}
}

export function typedListPlainText(list: VaultTypedList): string {
  return list.sections.flatMap(section => {
    const items = list.items.filter(item => item.sectionId === section.id)
    return items.length === 0 ? [] :
      [`${section.name}:`, ...items.map(item => `${item.checked ? '[x]' : '[ ]'} ${item.text}`)]
  }).join('\n')
}
