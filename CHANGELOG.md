# Changelog

## 2.1.0-rc.8 (candidate)

- Include a separate downloadable package with the declarative frontend, icon, record schemas and licence. Check the inventory and the archive against the release before publication.
- Keep the same note actions, data schema and permission requests as rc.7.

## 2.1.0-rc.7 (private candidate)

- Review a template’s title and body before creating a separate note. Replace any date placeholders during review.
- Use the device date for the daily note and open the note returned by the governed action.
- Keep attachments on the note editor’s existing media control.

## Unreleased — next development (not a release, version unchanged)

- Search is now relevance-ranked with match snippets: multi-word queries match every term wherever it occurs (AND, not one adjacent substring), title matches rank above tag/folder matches, which rank above body matches, and each result carries a `snippet` excerpt around the best match with `snippetMatchStart` / `snippetMatchLength` offsets for host highlighting. An explicit sort still wins over relevance so cursor pagination over a caller-chosen order stays stable. Snippets follow the same privacy rule as the body — withheld for deleted notes and for sensitive notes unless their body is opted in.
- Checklist progress and reading time are now computed and projected: `checklistProgress` (done/total over checklist blocks) and `readingTimeMinutes` (200 words per minute, one-minute floor) join word/character counts in search metadata under the same privacy rule.
- Search results now show folder, word count, and reading time, and the Search screen gains the filter control every other collection already has (tag, folder, property, attachment state, dates, pinned, favourite, archive state).
- The open note now shows related notes (deterministic shared tags, stable links, and folder signals) below its metadata, using the existing `relatedTo` query and `RelatedNotes` surface that previously had no screen.
- Adds an Archive / Unarchive toggle to the note detail More menu (`record.toggle` on `archived`), matching the Pin and Favourite toggles. The store already archived and unarchived notes and the declarative view already declared both actions; the compiled frontend now exposes them, including unarchiving from an archived note.
- Adds the sort control to every note collection — Pinned, Recent, Favourites, Archived, Folder, and Tag — not only Home and Search. The queries already carried `sortParam: "sort"`; the control was simply not rendered.
- Adds word and character counts: pure `countWords` / `countCharacters` / `documentCounts` helpers over the plain-text projection, projected as `wordCount` / `characterCount` in search metadata. Counts follow the same privacy rule as the body — withheld for deleted notes and for sensitive notes unless their body is opted in. This backs the existing `showWordCount` / `showCharacterCount` settings with real computed data.

## 2.1.0-rc.6 — re-issue of the rc.5 re-cut (unsigned, unpublished)

- Re-issues the 2.1.0-rc.5 candidate (PR #23, source 6471879a) as 2.1.0-rc.6. The version string 2.1.0-rc.5 is claimed by two different sources (worktree a945e5b and PR #23 2e4f457), so rc.5 is superseded; it was never published.
- Binds `modula.module.json` `release.checksum` to the canonical Greenfield manifest checksum. It was an all-zero placeholder in every release, including 2.0.2.
- Recomputes the Greenfield manifest checksum after the version bump.
- Builds against the product-ui vault-compat surface (record.toggle, media actions, record revisions). That surface is in mainline MPS 1.0 (vault-compat merged as MPS PR #11, 2026-11-09).

## 2.1.0-rc.5 — integration candidate, not published

- Renders the `shareNote` action in the note's More menu and binds it to the open note (`recordIdBinding: note`). Sharing still depends on the host's `share.native@1` support.
- Makes `restoreNote` the Trash row action, since some hosts dispatch only a row's primary action, and shows a visible "Restore" label on each row. No permanent-delete control is rendered in the row.
- Adds short notices on the Folder, Tag, History, and Saved Searches screens saying the list may be empty or incomplete, or that saved searches can't be opened yet.
- Adds the MODULE-REFERENCE-01 functionality matrix report (re-cut of #21).
- `2.1.0-rc.4` stays as it was, because its frontend hash is pinned by fixtures. This candidate is a new identity and is still unsigned and unpublished.

## 2.1.0-rc.4 — integration candidate, not published

- Expands the compiled product frontend to 26 routes and screens, including folder and tag create/edit flows.
- Makes every declared route reachable through rendered Product UI controls and gives each non-entry screen a rendered return to Notes.
- Preserves record-scoped note, revision, folder, and tag route parameters through the compiled navigation graph.
- Carries forward the account-scoped privacy and structured-content integrity corrections from the reconciled mainline base.
- Remains unsigned and unpublished; development artwork still requires founder approval.

## 2.0.2

- Notes are stored in this account's module records. Create, edit, and trash use the generic record API, so later notes changes ship as a module download.
- The home, open note, and editor drop contract copy and keep the writing actions.
- Publishes three product-hub screenshots: the notes list, an open note, and the editor.

## 2.0.1

- Home is a notes list: search, new note, and the collection shortcuts. The table and board contract notes are no longer on the home screen.
- The editor opens on title, body, organization, attachments, and privacy. Typed-property diagnostics stay out of the writing surface.
- Adds delete permissions for tags, note links, note versions, and saved sources.
- Requests `notifications:create`, temporary file read and write, `jobs:create`, and `widgets:register` for reminders, import and export, background work, and a home-screen widget.

## 2.0.0 — private preview candidate, not published

- Reconciles Vault Notes with frozen GreenField v1 contracts for settings, sync, history, reverse references, search, media bindings, record sharing, governed functions/actions, and intelligence policy.
- Adds explicit `settings:read` and `settings:write` requests; upgrading from 1.8 requires a real permission review.
- Requests record-scoped media and sharing permissions without treating asset IDs or share IDs as authority.
- Declares signed-cursor background sync, mutation-ID replay, expected-revision conflicts, and bounded tombstone semantics.
- Keeps final `2.0.0` unsigned, unregistered, and unpublished while the RC is visually and functionally reviewed.

## 2.0.0-rc.1 — candidate, not published

- Replaces the single frontend source file with a product-owned multi-surface architecture: 22 routes, 22 screens, reusable Vault components, feature domains, hooks, capability-aware states, and artifact-level frontend tests.
- Reduces `frontend/index.tsx` to the bounded ModuleHost registration boundary and adds a source reachability/file-size architecture guard.
- Adds module surfaces for folders, tags, templates, Daily Note, revisions, attachments, saved searches, graph projection, structured-view status, local intelligence, and grouped settings without host special cases.
- Documents exact `@modula/product-ui` support, limitations, missing primitives, and SDK extraction candidates.
- Adds backward-compatible portable note fields for content format, typed properties, attachments, sensitivity, templates, and daily-note identity.
- Adds deterministic templates, daily-note creation, stable note links, backlinks, related-note ranking, and graph data.
- Adds bounded attachment metadata associations without exposing filesystem paths.
- Adds revision restore that creates a new revision and preserves intervening history.
- Adds rich account-scoped search/filter helpers, saved searches, import, and a versioned portable backup/export contract.
- Adds local-intelligence request contracts with fail-closed `localOnly` handling for sensitive notes.
- Adds Pinned and Recent declarative views and aligns module-owned settings with the published settings schema.
- Does not publish, alter production data, or claim generic sync, sharing, widget, media-upload, or local-intelligence runtime support.

## 1.8.0

- Ship the new Vault Notes product icon (1024 px PNG) and editorial cover (1600x900 JPEG) as hash-bound registry presentation assets.
- Rebuild the declarative product frontend for the 1.8.0 release identity; note behaviour, records, and schemas are unchanged from 1.7.0.

## 1.7.0

- Give New Note and Edit Note distinct product-owned screens and actions.
- Keep the create and update flows compact when rendered by the generic Product Host.
- Preserve structured folder and tag fields for the host's native picker and token controls.

## 1.6.0

- Make note creation compatible with Greenfield-owned record IDs, revisions, and timestamps so the product editor can save without fabricating platform metadata.
- Simplify the product-authored editor copy and structure for the generic mobile Product Host.
- Provide a deterministic empty rich-text document for new notes.

## 1.5.0

- Replaces hand-authored frontend JSON with typed TSX product source compiled by `@modula/product-ui-compiler`.
- Keeps the installed artifact deterministic and declarative; raw TSX is never packaged or executed by the host.

## 1.4.0

- Move the complete Vault Notes experience into a product-owned MPS frontend artifact.
- Add deterministic routes and views for notes, detail/edit, search, favourites, archive, trash, folders, and product settings.
- Bind the compiled frontend hash into product release provenance and package the source plus immutable artifact.
- Continue using Greenfield-hosted records and the generic Modula Product Host; no product-specific shell implementation or arbitrary remote code is introduced.

## 1.3.0

- Add canonical MPS 1.0-RC `modula.product.json` as the product source of truth.
- Declare Vault family `digital.modula.vault`, provider role `notes.provider`, and MPS extension-point IDs.
- Add AGENTS.md, PRODUCT.md, PRIVACY.md, and provisional first-party presentation assets. Artwork is not founder-approved final branding.
- Keep Module Standard 2.1 `modula.module.json` and Greenfield `module.manifest.json` as compatibility adapters for historical releases.

## 1.2.0

- Evolve the manifest to Modula Module Standard 2.1 and declare twelve governed extension points.
- Remove embedded AI declarations and source; optional AI is now owned by the separate Vault AI add-on.
- Publish versioned Vault Notes events for declarative extension subscribers.

## Unreleased

- Align source identity with the canonical Product Hub module ID
  `digital.modula.vault-notes`. This is not a new product version and does not
  invent 1.2.0. Tagged current release remains `vault-notes-v1.1.0`.
- README states this repository is the canonical source for
  `digital.modula.vault-notes`.

## 1.1.0

- Declare optional provider-neutral AI product actions for summaries, title suggestions, selection rewrites, action-item extraction and tag suggestions.
- Add immutable prompt definitions and result schemas.
- Keep Vault Notes operational without AI permissions or provider availability.

## 1.0.0

- Initial Vault Notes Standard 1.0 reference module.
- Declares note, folder, tag, note-link, note-version and saved-source records.
- Adds declarative views, actions, settings, events, search projection metadata,
  diagnostics and immutable release packaging.
