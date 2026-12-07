# Search

Vault Notes contributes `note` and `vault-folder` projections to Greenfield
unified search.

The note projection indexes:

- title;
- plain-text projection;
- tags;
- folder name;
- permitted saved-source title and author;
- created and updated timestamps.

It does not index version-history snapshots, deleted notes as active content,
private attachment data, unsupported structured metadata or secrets.

All search documents are account-scoped by default.

## Matching and ranking

A query is tokenized into lower-cased terms (`tokenizeSearchQuery`). Every
term must occur in at least one field (AND, not one adjacent substring), so
`platform architecture` finds a note whose title says "Architecture" and whose
body mentions "platform". Matches score by field: title terms weigh most, then
tags and folder name, then body text, then property values and attachment
names (`scoreSearchMatch`). A query with no explicit sort ranks by that score,
then by most recently updated; an explicit sort always wins, so cursor
pagination over a caller-chosen order stays stable.

## Snippets

When a query is supplied, the projection attaches a `snippet` excerpt around
the best match — a title match wins, otherwise the best body excerpt — with
`snippetMatchStart` / `snippetMatchLength` offsets inside the excerpt so the
host can highlight the match. Excerpts are word-boundary aware, capped at 220
characters, and marked with ellipses where text was trimmed. The index-time
projection (no query) carries no snippet. Snippets follow the same privacy
rule as the body: withheld for deleted notes and for sensitive notes unless
their body is opted in.

## Derived metadata

Search metadata also carries `wordCount`, `characterCount`,
`readingTimeMinutes` (200 words per minute, one-minute floor), and
`checklistDone` / `checklistTotal` (finished items over all checklist blocks),
under the same privacy rule as the body. The Search screen renders folder,
word count, and reading time on each result row.
