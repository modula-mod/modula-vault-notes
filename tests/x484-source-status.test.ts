import { describe, expect, it } from 'vitest'
import { applyStatus, checkSource, citationDecision, currentStatus, normaliseDoi, normalisePmid, type LicensedStatusProvider } from '../src/sources/index.js'

const provider = (kind: string, seen: unknown[] = []): LicensedStatusProvider => ({
  name: 'Licensed Example Dataset', licence: 'host agreement 2026', coverage: 'retractions it has indexed',
  lookup: async (req) => { seen.push(req); return { identifier: req, kind: kind as never, noticeDate: '2026-01-02' } },
})
const src = { id: '1', title: 'A paper', doi: 'https://doi.org/10.1000/XYZ.1', note: 'private note text' }

describe('find 484 source status', () => {
  it('normalises identifiers and rejects junk', () => {
    expect(normaliseDoi('doi: 10.1000/ABC')).toBe('10.1000/abc')
    expect(normaliseDoi('not a doi')).toBeNull()
    expect(normalisePmid('PMID: 12345')).toBe('12345')
    expect(normalisePmid('0123')).toBeNull()
  })
  it('no identifier is not checked, never clean', async () => {
    const s = await checkSource({ id: '2', title: 'A book' }, provider('no-record-found'))
    expect(s.kind).toBe('not-checked'); expect(s.reason).toMatch(/not a clean/)
  })
  it('no licensed provider means not checked; unlicensed is refused', async () => {
    expect((await checkSource(src, null)).kind).toBe('not-checked')
    expect((await checkSource(src, { ...provider('retracted'), licence: ' ' })).kind).toBe('not-checked')
  })
  it('sends the identifier only', async () => {
    const seen: unknown[] = []
    await checkSource(src, provider('retracted', seen), () => '2026-12-15T00:00:00Z')
    expect(seen).toEqual([{ type: 'doi', value: '10.1000/xyz.1' }])
  })
  it('no record found is not proof of soundness', async () => {
    const s = await checkSource(src, provider('no-record-found'))
    expect(s.kind).toBe('no-record-found'); expect(s.reason).toMatch(/not proof/)
  })
  it('a different identifier is a mismatch, not a result', async () => {
    const p = provider('retracted'); p.lookup = async () => ({ identifier: { type: 'doi', value: '10.1000/other' }, kind: 'retracted' })
    expect((await checkSource(src, p)).kind).toBe('check-failed')
  })
  it('warns at citation, deliberate citation stays possible', async () => {
    const s = await checkSource(src, provider('retracted'))
    expect(citationDecision(s).allowed).toBe(false)
    expect(citationDecision(s).warning).toMatch(/deliberately/)
    const d = citationDecision(s, true)
    expect(d.allowed).toBe(true); expect(d.deliberateDespiteWarning).toBe(true)
  })
  it('a failed check never erases a known flag', async () => {
    const flagged = await checkSource(src, provider('retracted'))
    const p = provider('retracted'); p.lookup = async () => { throw new Error('down') }
    const failed = await checkSource(src, p)
    expect(currentStatus(applyStatus([flagged], failed)).kind).toBe('retracted')
    expect(currentStatus([]).kind).toBe('not-checked')
  })
  it('disconnecting the dataset never erases a known retraction', async () => {
    const flagged = await checkSource(src, provider('retracted'))
    const disconnected = await checkSource(src, null)
    const current = currentStatus(applyStatus([flagged], disconnected))
    expect(disconnected.kind).toBe('not-checked')
    expect(current.kind).toBe('retracted')
    expect(citationDecision(current).allowed).toBe(false)
    expect(citationDecision(current).warning).toMatch(/retracted/)
  })
  it('absence in a narrower dataset never clears a known flag', async () => {
    for (const kind of ['retracted', 'expression-of-concern', 'corrected']) {
      const flagged = await checkSource(src, provider(kind))
      const narrower = { ...provider('no-record-found'), name: 'Narrower Dataset', coverage: 'one publisher only' }
      const absent = await checkSource(src, narrower)
      expect(currentStatus([flagged, absent]).kind).toBe(kind)
      expect(currentStatus([flagged, absent, await checkSource(src, null)]).kind).toBe(kind)
    }
  })
  it('a later positive licensed record can update a flag', async () => {
    const concern = await checkSource(src, provider('expression-of-concern'))
    const retracted = await checkSource(src, provider('retracted'))
    expect(currentStatus([concern, retracted]).kind).toBe('retracted')
  })
  it('blank provider name or coverage is refused', async () => {
    expect((await checkSource(src, { ...provider('retracted'), name: ' ' })).kind).toBe('not-checked')
    expect((await checkSource(src, { ...provider('retracted'), coverage: '' })).kind).toBe('not-checked')
  })
  it('unsafe notice links and impossible dates are dropped', async () => {
    const p = provider('retracted')
    p.lookup = async (req) => ({ identifier: req, kind: 'retracted', noticeDate: '2026-02-30', noticeUrl: 'javascript:alert(1)' })
    const s = await checkSource(src, p)
    expect(s.noticeDate).toBeUndefined(); expect(s.noticeUrl).toBeUndefined()
    p.lookup = async (req) => ({ identifier: req, kind: 'retracted', noticeDate: '2026-01-02', noticeUrl: 'https://example.org/notice' })
    const ok = await checkSource(src, p)
    expect(ok.noticeDate).toBe('2026-01-02'); expect(ok.noticeUrl).toBe('https://example.org/notice')
  })
})
