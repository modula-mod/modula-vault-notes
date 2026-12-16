import {mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {buildContent, contentPath} from './module-content.mjs'
import {canonicalProductManifestChecksum} from './release-integrity.mjs'

const product = JSON.parse(readFileSync('modula.product.json', 'utf8'))
const {bytes, distribution} = buildContent(process.cwd(), product)
product.distribution = distribution
product.release.provenance.manifestSha256 = canonicalProductManifestChecksum(product)
mkdirSync(dirname(contentPath), {recursive: true})
writeFileSync(contentPath + '.tmp', bytes, {flag: 'wx'})
renameSync(contentPath + '.tmp', contentPath)
writeFileSync('modula.product.json', JSON.stringify(product, null, 2) + '\n')
console.log(contentPath, distribution.artifact.sha256)
