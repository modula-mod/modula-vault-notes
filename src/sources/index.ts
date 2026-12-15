/**
 * Saved sources that warn when they fall over (find 484).
 *
 * Pure core only: Vault Notes has no saved-sources surface yet, the
 * declarative host cannot call a status provider, and NO licensed
 * retraction dataset is bundled or contacted here. A provider must be
 * injected by a host that holds a licence for it; an undeclared licence is
 * refused rather than scraped around.
 *
 * Honesty rules, enforced by the types and tests:
 * - No identifier means `not-checked`, never clean. There is no "clean"
 *   status at all: the best a check can say is `no-record-found` in one
 *   named dataset, on one date, within its stated coverage.
 * - A provider answer about a different identifier is a mismatch, not a
 *   result (false matches must not flag or clear a source).
 * - A warning never silently blocks: deliberate citation stays possible
 *   with an explicit confirmation, which is recorded.
 * - Checks carry the identifier only — never note text, titles or identity.
 */

export interface SavedSource {
  id: string
  title: string
  doi?: string
  pmid?: string
  note?: string
}

export type SourceStatusKind =
  | 'not-checked'
  | 'no-record-found'
  | 'retracted'
  | 'corrected'
  | 'expression-of-concern'
  | 'check-failed'

export interface SourceStatus {
  kind: SourceStatusKind
  /** Why, in plain words safe to show. */
  reason: string
  identifier?: { type: 'doi' | 'pmid'; value: string }
  provider?: string
  checkedAt?: string
  /** Provider notice date/link where the licensed data supplies them. */
  noticeDate?: string
  noticeUrl?: string
}

export interface LicensedStatusProvider {
  name: string
  /** The licence or agreement the host holds. Empty means: do not use. */
  licence: string
  coverage: string
  lookup(request: { type: 'doi' | 'pmid'; value: string }): Promise<{
    identifier: { type: 'doi' | 'pmid'; value: string }
    kind: 'no-record-found' | 'retracted' | 'corrected' | 'expression-of-concern'
    noticeDate?: string
    noticeUrl?: string
  } | null>
}

/** Normalise a DOI: strip resolver/doi: prefixes, lowercase, validate. */
export function normaliseDoi(raw?: string): string | null {
  if (!raw) return null
  const v = raw.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').toLowerCase()
  return /^10\.\d{4,9}\/\S+$/.test(v) ? v : null
}

export function normalisePmid(raw?: string): string | null {
  if (!raw) return null
  const v = raw.trim().replace(/^pmid:\s*/i, '')
  return /^[1-9]\d*$/.test(v) ? v : null
}

export function sourceIdentifier(s: SavedSource): { type: 'doi' | 'pmid'; value: string } | null {
  const doi = normaliseDoi(s.doi)
  if (doi) return { type: 'doi', value: doi }
  const pmid = normalisePmid(s.pmid)
  return pmid ? { type: 'pmid', value: pmid } : null
}

export async function checkSource(
  s: SavedSource,
  provider: LicensedStatusProvider | null,
  now: () => string = () => new Date().toISOString(),
): Promise<SourceStatus> {
  const identifier = sourceIdentifier(s)
  if (!identifier) {
    return { kind: 'not-checked', reason: 'No DOI or PMID, so this source has not been checked. That is not a clean bill of health.' }
  }
  if (!provider || !provider.licence.trim()) {
    return { kind: 'not-checked', identifier, reason: 'No licensed status dataset is connected, so this source has not been checked.' }
  }
  let answer
  try {
    // Identifier only: no title, note text or identity leaves the device/host.
    answer = await provider.lookup({ ...identifier })
  } catch {
    return { kind: 'check-failed', identifier, provider: provider.name, checkedAt: now(), reason: 'The check could not be completed. The previous status, if any, still stands.' }
  }
  if (!answer) {
    return { kind: 'check-failed', identifier, provider: provider.name, checkedAt: now(), reason: 'The dataset returned no answer for this identifier.' }
  }
  const same = answer.identifier.type === identifier.type &&
    (identifier.type === 'doi' ? normaliseDoi(answer.identifier.value) : normalisePmid(answer.identifier.value)) === identifier.value
  if (!same) {
    return { kind: 'check-failed', identifier, provider: provider.name, checkedAt: now(), reason: 'The dataset answered about a different identifier, so nothing was changed.' }
  }
  const reason = answer.kind === 'no-record-found'
    ? `No retraction or correction record in ${provider.name} (${provider.coverage}). Coverage is not complete, so this is not proof the source is sound.`
    : `${provider.name} records this source as ${answer.kind.replace(/-/g, ' ')}.`
  return { kind: answer.kind, identifier, provider: provider.name, checkedAt: now(), noticeDate: answer.noticeDate, noticeUrl: answer.noticeUrl, reason }
}

export interface CitationDecision {
  allowed: boolean
  warning: string | null
  /** Set when the person cited deliberately despite a warning. */
  deliberateDespiteWarning: boolean
}

/** Warn at citation time; never a silent block. */
export function citationDecision(status: SourceStatus, confirmedDespiteWarning = false): CitationDecision {
  const warn = status.kind === 'retracted' || status.kind === 'expression-of-concern' || status.kind === 'corrected'
  if (!warn) return { allowed: true, warning: null, deliberateDespiteWarning: false }
  return {
    allowed: confirmedDespiteWarning,
    warning: `${status.reason} You can still cite it deliberately — for example to discuss the retraction itself.`,
    deliberateDespiteWarning: confirmedDespiteWarning,
  }
}

/** Append-only status history; a failed check never erases a known flag. */
export function applyStatus(history: SourceStatus[], next: SourceStatus): SourceStatus[] {
  return [...history, next]
}
export function currentStatus(history: SourceStatus[]): SourceStatus {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].kind !== 'check-failed') return history[i]
  }
  return history[history.length - 1] ?? { kind: 'not-checked', reason: 'This source has not been checked.' }
}
