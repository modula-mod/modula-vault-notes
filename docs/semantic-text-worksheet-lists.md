# Semantic text, worksheets and typed lists (X finds 452, 456, 460)

What is real here, in the Vault Notes document model and its pure logic:

- 452: a `record-reference` inline mark carrying a typed kind (mention,
  task, place, module, note) and the real record ID. This JSON is Modula's
  own cross-platform attribute schema; no platform attributed-string format
  is stored. `SURFACE_RULES` plus `sanitiseForSurface` define what a vault
  note, long-form piece and post each accept: a post cannot import
  note-only blocks or private task/note references, unsafe links are
  dropped, and the words are kept as text. `collectRecordReferences`
  lists what a document points at.
- 456: a `worksheet` block whose lines are kept verbatim and recomputed by
  a deterministic parser (never eval, never AI). Note-scoped variables,
  any definition order, dependents update because results are not stored,
  en-GB and ro-RO separators, honest per-line errors. Currency symbols are
  plain numbers: money lines are bookkeeping only, no conversion, no
  balances. Plain-text export keeps expression and result.
- 460: a `typed-list` block (groceries, packing). Categorisation is an
  on-device English/Romanian dictionary suggestion; unknown items stay
  Unsorted. A manual move is remembered per identity in a correction store
  the host keeps on the device; custom sections are supported. No cloud
  profiling.

What is NOT here, stated plainly: the declarative host capability
`ui.richText@1` does not yet render or edit record-reference marks,
worksheet blocks or typed lists, so no button or screen claims them.
Wiring needs that host vocabulary (and shared-list conflict rules for
460, which are a host sync decision), then this model renders as-is.
