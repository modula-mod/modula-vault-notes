# Saved source status (find 484) — core, not a surface yet

`src/sources/index.ts` is the tested pure core for warning when a saved
source falls over. Honest state: Vault Notes has **no saved-sources
collection or screen yet**, the declarative host cannot call a status
provider (`function.invoke` unavailable), and **no retraction dataset is
bundled, scraped or contacted** — a provider must be injected by a host
holding a licence for it, and an undeclared licence is refused.

Rules enforced: DOI/PMID normalisation; no identifier = `not-checked`,
never clean (there is no "clean" status — only `no-record-found` in one
named dataset with stated coverage); retracted / corrected /
expression-of-concern where licensed data supports them; a provider answer
about a different identifier is a mismatch; checks carry the identifier
only, never note text or identity; citation warns and allows deliberate
citation with explicit confirmation (the core returns
`deliberateDespiteWarning`; recording that choice is owed by the caller);
append-only, fail-safe history where `not-checked`, a failed check and
`no-record-found` never erase a known retraction, correction or expression
of concern. Absence in a different or narrower dataset is not clearance;
only a later positive licensed record can change one flag to another.
Blank provider name/coverage is refused, and notice links must be https
with a real calendar date.

Owed before anyone sees this: a licensed dataset decision (licence,
coverage, attribution), a host/server check path with privacy-preserving
batching and caching, the saved-sources collection and screens, alerts,
review, an explicit product decision on whether citing a never-checked
source should warn (today the core allows it without a warning), and
device proof. Nothing here is published or downloadable as a
feature.
