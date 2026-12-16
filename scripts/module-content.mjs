import {createHash} from 'node:crypto'
import {lstatSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {gzipSync, gunzipSync} from 'node:zlib'
import {isDeepStrictEqual} from 'node:util'

export const contentPath = 'distribution/module-content.tgz'
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const paths = [
  'LICENSE', 'assets/icon/icon-1024.png', 'frontend/frontend.manifest.json',
  'schemas/attachment.schema.json', 'schemas/folder.schema.json', 'schemas/note-link.schema.json',
  'schemas/note-version.schema.json', 'schemas/note.schema.json', 'schemas/saved-search.schema.json',
  'schemas/saved-source.schema.json', 'schemas/tag.schema.json', 'schemas/template.schema.json',
  'schemas/vault-export.v1.schema.json', 'schemas/vault-settings.v1.schema.json',
]

// Strict USTAR regular files only. No path, timestamp, owner or mode comes from the caller.
function entry(path, bytes) {
  const header = Buffer.alloc(512)
  const octal = (value, offset, width) => header.write(value.toString(8).padStart(width - 1, '0') + '\0', offset, 'ascii')
  header.write(path, 0, 'ascii')
  octal(0o644, 100, 8)
  octal(0, 108, 8)
  octal(0, 116, 8)
  octal(bytes.length, 124, 12)
  octal(0, 136, 12)
  header.fill(32, 148, 156)
  header[156] = 48
  header.write('ustar\0', 257, 'ascii')
  header.write('00', 263, 'ascii')
  octal(header.reduce((sum, byte) => sum + byte, 0), 148, 8)
  return Buffer.concat([header, bytes, Buffer.alloc((512 - bytes.length % 512) % 512)])
}

function inventory(root) {
  const files = {}
  let installedBytes = 0
  const entries = paths.map(path => {
    const file = join(root, path)
    if (!lstatSync(file).isFile()) throw new Error('Expected regular file ' + path)
    const bytes = readFileSync(file)
    files[path] = digest(bytes)
    installedBytes += bytes.length
    return entry(path, bytes)
  })
  const index = Buffer.from(JSON.stringify({schema: 'modula.package-files.1', files}, null, 2) + '\n')
  const tar = Buffer.concat([...entries, entry('package.files.json', index), Buffer.alloc(1024)])
  return {tar, installedBytes: installedBytes + index.length}
}

function distribution(product, bytes, installedBytes) {
  return {
    schema: 'modula.package.1', category: 'module',
    artifact: {
      path: contentPath, mediaType: 'application/gzip', sha256: digest(bytes),
      compressedSizeBytes: bytes.length, installedSizeEstimateBytes: installedBytes,
    },
    minimumHostVersion: product.compatibility.host, platforms: product.compatibility.platforms,
    // These are static files. The declarative frontend separately declares its host UI requirements.
    dependencies: [], requiredCapabilities: [], cachePolicy: 'retain-while-owned', sharing: 'account-private',
  }
}

export function buildContent(root, product) {
  const {tar, installedBytes} = inventory(root)
  const bytes = gzipSync(tar, {level: 9})
  return {bytes, distribution: distribution(product, bytes, installedBytes)}
}

export function verifyContent(root, product, bytes) {
  const {tar, installedBytes} = inventory(root)
  if (!isDeepStrictEqual(product.distribution, distribution(product, bytes, installedBytes))) {
    throw new Error('Device content differs from the signed manifest')
  }
  // Compare the entire inventory and every member without depending on the local gzip version.
  if (!gunzipSync(bytes, {maxOutputLength: tar.length}).equals(tar)) {
    throw new Error('Device content differs from the reviewed frontend or assets')
  }
}
