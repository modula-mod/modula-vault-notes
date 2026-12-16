import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {gunzipSync, gzipSync} from 'node:zlib'
import {describe, expect, it} from 'vitest'
import {buildContent, contentPath, verifyContent} from '../scripts/module-content.mjs'

const root = new URL('..', import.meta.url).pathname
const product = JSON.parse(readFileSync(join(root, 'modula.product.json'), 'utf8'))
const archive = readFileSync(join(root, contentPath))

describe('Device distribution', () => {
  it('ships the reviewed content and rebuilds the same inventory', () => {
    verifyContent(root, product, archive)
    const built = buildContent(root, product)
    expect(gunzipSync(archive).equals(gunzipSync(built.bytes))).toBe(true)
    expect(product.distribution.sharing).toBe('account-private')
    expect(product.distribution.minimumHostVersion).toBe(product.compatibility.host)
  })

  it('rejects altered bytes before unpacking', () => {
    expect(() => verifyContent(root, product, archive.subarray(5))).toThrow(/signed manifest/)
  })

  it('rejects changes even when a new digest and compressed size are supplied', () => {
    const tar = gunzipSync(archive)
    const index = tar.indexOf('frontend/frontend.manifest.json')
    expect(index).toBeGreaterThan(0)
    tar[index + 512] ^= 1
    const modified = gzipSync(tar)
    const changed = structuredClone(product)
    changed.distribution.artifact.sha256 = createHash('sha256').update(modified).digest('hex')
    changed.distribution.artifact.compressedSizeBytes = modified.length
    expect(() => verifyContent(root, changed, modified)).toThrow(/reviewed frontend/)
  })
})
