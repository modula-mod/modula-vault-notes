# Vault Notes

Vault Notes is a portable notes core and a governed extension host. It works without optional products. The 2.1 candidate uses GreenField's generic mutation IDs, expected revisions, signed sync cursor, ordered changes, and tombstones; a Native host may add an encrypted local queue without changing the server contract. AI, voice, formatting, automation, connectors, functions, tools, and widgets attach through declared Modula Module Standard 2.1 extension points and capability grants; they do not import Vault Notes internals or access its database directly.

Canonical source repository for `digital.modula.vault-notes`.

The 2.1 candidate frontend is a statically compiled multi-surface application. Its entrypoint only registers application composition; screens, product components, feature boundaries, hooks, and truthful capability fallbacks live under `frontend/`. See `docs/architecture/frontend.md`.

There is one Vault Notes product. This GitHub repository name does not have to
equal the module ID.

Vault Notes is the first complete independently versioned module for Modula
Module Standard 2.1. It proves the Standard outside the main app through an
external repository, immutable release package, Greenfield registry import,
generic record persistence and declarative module host rendering.

## Identity

- product: Vault Notes
- module ID: `digital.modula.vault-notes`
- publisher: Modula
- slug: `vault-notes`
- module version: `2.1.0-rc.8`
- product standard: MPS 1.0 (`modula.product.json` is canonical)
- standard version: `2.1.0`
- manifest schema version: `2.1.0`
- data schema version: `1.0.0`
- release identity: `vault-notes-v2.1.0-rc.8`
- product-owned frontend source: typed TSX compiled to a validated artifact (immutable release lines; earlier tags are never mutated)

Legacy module ID `modula.vault-notes` is a migration alias only. It must not
appear as a second Product Hub product.

Legacy source `modula-mod/modula-module-vault-notes` is archive/redirect only.

## Scope

Vault Notes 2.1 preserves the 1.8 document and data-schema contract while adding templates, daily notes, typed properties, stable references and backlinks, deterministic related notes, graph data, attachment metadata, revision restore, saved searches, richer filters, portable import/export, sensitive-note policy, and generic local-intelligence requests. The product frontend adds pinned and recent collections, folder and tag lifecycle routes, and the candidate settings surface. Optional AI is supplied by separate governed capabilities; core Vault does not execute a provider or send note content remotely.

GreenField sync, record sharing, media binding, reverse references, immutable history/restore, generic search, settings, functions, and inter-module action limits are platform contracts consumed by this candidate. Generic widgets and device-local intelligence execution remain host capabilities; when absent they fail closed without a Vault-specific backend branch.

## Device package

The outer release contains `distribution/module-content.tgz`. The app downloads that inner archive using the verified package plan. It contains only the compiled frontend, the icon, JSON schemas, a licence and their SHA-256 inventory. The frontend keeps its own host capability requirements. Notes and attachments stay out of both archives.

When preparing a new release, run `pnpm content:build` after updating the version. Review the content and manifest changes before binding the source commit. Normal verification reads the checked-in archive and refuses drift. Publish the outer release and its provenance together. Keep the inner archive inside the release.

## Verification

Run:

```sh
pnpm install --frozen-lockfile
pnpm frontend:build
pnpm test:frontend
pnpm test:frontend:performance
pnpm build
pnpm test
pnpm test:scale
pnpm verify
```

MPS (from `modula-product-standard`):

```sh
pnpm mps verify /path/to/modula-vault-notes
pnpm mps-frontend preview /path/to/modula-vault-notes --path /note/example-note
```

The package consumes `@modula/module-standard`, `@modula/module-validator` and
`@modula/module-sdk` from the external Standard repository. It does not copy
Standard source into this repository.
