import {createHash} from 'node:crypto'
import {execFileSync, spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {basename, join, resolve} from 'node:path'
import {contentPath, verifyContent} from './module-content.mjs'
import {manifestChecksum} from '@modula/module-standard'
import {validateModulaModuleManifest} from '@modula/module-validator'

const SHA256 = /^[a-f0-9]{64}$/
const COMMIT_SHA = /^[a-f0-9]{40}$/
const REPOSITORY = 'modula-mod/modula-vault-notes'

export class ReleaseIntegrityError extends Error {
  constructor(code, message) {
    super(`${code}: ${message}`)
    this.name = 'ReleaseIntegrityError'
    this.code = code
  }
}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function canonicalGreenfieldManifestChecksum(manifest) {
  return manifestChecksum({...manifest, integrity: {...manifest.integrity, manifestSha256: ''}})
}

export function assertCanonicalGreenfieldManifest(manifest) {
  const declared = manifest?.integrity?.manifestSha256
  const computed = canonicalGreenfieldManifestChecksum(manifest)
  if (!SHA256.test(declared ?? '') || declared !== computed) {
    throw new ReleaseIntegrityError(
      'GREENFIELD_MANIFEST_CHECKSUM_MISMATCH',
      `module.manifest.json declares ${declared ?? '<missing>'} but canonical content is ${computed}`,
    )
  }
  return computed
}

export function canonicalProductManifestChecksum(manifest) {
  const value = structuredClone(manifest)
  value.release = {
    ...value.release,
    provenance: {...value.release?.provenance, manifestSha256: ''},
  }
  return sha256(Buffer.from(`${JSON.stringify(sortJson(value), null, 2)}\n`))
}

export function assertReleaseManifests({packageJson, product, standard, greenfield, frontendBytes}) {
  const frontend = parseJson(frontendBytes, 'frontend/frontend.manifest.json')
  const version = packageJson.version
  const productId = product.identity?.id
  const sourceCommit = product.source?.commit
  const tag = `vault-notes-v${version}`
  const packageFile = `modula-vault-notes-${version}.tgz`

  assert(version && version === product.identity?.version, 'VERSION_MISMATCH', 'package.json and modula.product.json versions disagree')
  assert(version === standard.moduleVersion, 'VERSION_MISMATCH', 'package.json and modula.module.json versions disagree')
  assert(version === greenfield.version, 'VERSION_MISMATCH', 'package.json and module.manifest.json versions disagree')
  assert(version === frontend.releaseVersion, 'VERSION_MISMATCH', 'package.json and frontend release versions disagree')
  assert(productId === 'digital.modula.vault-notes', 'PRODUCT_ID_MISMATCH', 'canonical Vault Notes product identity changed')
  assert(frontend.productId === productId && greenfield.moduleId === productId, 'PRODUCT_ID_MISMATCH', 'frontend or GreenField product identity changed')

  assert(COMMIT_SHA.test(sourceCommit ?? ''), 'SOURCE_COMMIT_INVALID', 'source commit is missing or is not a full commit SHA')
  for (const [label, value] of [
    ['product provenance source', product.release?.provenance?.sourceCommit],
    ['product provenance frontend', product.release?.provenance?.frontendCommit],
    ['Module Standard release', standard.release?.commitSha],
    ['GreenField source', greenfield.source?.commit],
  ]) {
    assert(value === sourceCommit, 'SOURCE_BINDING_MISMATCH', `${label} commit does not match modula.product.json source commit`)
  }
  assert(product.source?.repository === REPOSITORY, 'SOURCE_REPOSITORY_MISMATCH', 'product source repository changed')
  assert(standard.release?.repository === REPOSITORY, 'SOURCE_REPOSITORY_MISMATCH', 'Module Standard release repository changed')
  assert(greenfield.source?.repository === REPOSITORY, 'SOURCE_REPOSITORY_MISMATCH', 'GreenField source repository changed')
  assert(greenfield.source?.manifestPath === 'module.manifest.json', 'SOURCE_BINDING_MISMATCH', 'GreenField manifest path changed')
  assert(greenfield.source?.releaseTag === tag, 'RELEASE_METADATA_MISMATCH', 'GreenField release tag is stale or inconsistent')
  assert(greenfield.source?.releaseAssetName === packageFile, 'RELEASE_METADATA_MISMATCH', 'GreenField release asset name is stale or inconsistent')
  assert(greenfield.extensions?.marketplace?.release?.source?.tag === tag, 'RELEASE_METADATA_MISMATCH', 'Marketplace release tag is stale or inconsistent')
  assert(greenfield.extensions?.marketplace?.release?.source?.asset === packageFile, 'RELEASE_METADATA_MISMATCH', 'Marketplace release asset is stale or inconsistent')

  const standardValidation = validateModulaModuleManifest(standard)
  assert(
    standardValidation.valid,
    'STANDARD_MANIFEST_INVALID',
    standardValidation.issues.map(issue => `${issue.code} ${issue.path}`).join('; ') || 'Module Standard validation failed',
  )

  const greenfieldManifestChecksum = assertCanonicalGreenfieldManifest(greenfield)
  const productManifestChecksum = canonicalProductManifestChecksum(product)
  assert(
    product.release?.provenance?.manifestSha256 === productManifestChecksum,
    'PRODUCT_MANIFEST_CHECKSUM_MISMATCH',
    'modula.product.json canonical checksum does not match its provenance binding',
  )

  const frontendChecksum = sha256(frontendBytes)
  assert(product.frontend?.mode === 'declarative', 'FRONTEND_METADATA_MISMATCH', 'product frontend mode is not declarative')
  assert(product.frontend?.artifact?.path === 'frontend/frontend.manifest.json', 'FRONTEND_METADATA_MISMATCH', 'frontend artifact path changed')
  assert(product.frontend?.artifact?.sha256 === frontendChecksum, 'FRONTEND_CHECKSUM_MISMATCH', 'product frontend checksum does not match actual bytes')
  assert(product.release?.provenance?.frontendSha256 === frontendChecksum, 'FRONTEND_CHECKSUM_MISMATCH', 'release frontend provenance does not match actual bytes')

  return {version, productId, sourceCommit, tag, packageFile, greenfieldManifestChecksum, productManifestChecksum, frontendChecksum}
}

export function verifyReleaseTree({root, verifyGit = true}) {
  const absoluteRoot = resolve(root)
  const packageJson = readJson(join(absoluteRoot, 'package.json'))
  const product = readJson(join(absoluteRoot, 'modula.product.json'))
  const standard = readJson(join(absoluteRoot, 'modula.module.json'))
  const greenfield = readJson(join(absoluteRoot, 'module.manifest.json'))
  const frontendBytes = readFileSync(join(absoluteRoot, 'frontend/frontend.manifest.json'))
  const facts = assertReleaseManifests({packageJson, product, standard, greenfield, frontendBytes})

  verifyContent(absoluteRoot, product, readFileSync(join(absoluteRoot, contentPath)))
  if (verifyGit) {
    assertGitReleaseState(absoluteRoot, facts.sourceCommit)
  }

  return {
    ...facts,
    packageJson,
    product,
    standard,
    greenfield,
    frontendBytes,
    productManifestRawChecksum: sha256(readFileSync(join(absoluteRoot, 'modula.product.json'))),
    standardManifestChecksum: sha256(readFileSync(join(absoluteRoot, 'modula.module.json'))),
  }
}

export function inspectPackedRelease(archivePath) {
  const absoluteArchive = resolve(archivePath)
  const inventory = archiveInventory(absoluteArchive)
  for (const expected of [
    'package/package.json',
    'package/modula.product.json',
    'package/modula.module.json',
    'package/module.manifest.json',
    'package/frontend/frontend.manifest.json',
    'package/' + contentPath,
  ]) {
    assert(inventory.files.has(expected), 'ARCHIVE_CONTENT_MISSING', `packed archive does not contain ${expected}`)
  }

  const packageBytes = readFileSync(absoluteArchive)
  const packageJsonBytes = readArchiveMember(absoluteArchive, 'package/package.json')
  const productBytes = readArchiveMember(absoluteArchive, 'package/modula.product.json')
  const standardBytes = readArchiveMember(absoluteArchive, 'package/modula.module.json')
  const greenfieldBytes = readArchiveMember(absoluteArchive, 'package/module.manifest.json')
  const frontendBytes = readArchiveMember(absoluteArchive, 'package/frontend/frontend.manifest.json')
  const deviceBytes = readArchiveMember(absoluteArchive, 'package/' + contentPath)
  const packageJson = parseJson(packageJsonBytes, 'package/package.json')
  const product = parseJson(productBytes, 'package/modula.product.json')
  assert(
    product.distribution?.artifact?.path === contentPath &&
      product.distribution.artifact.sha256 === sha256(deviceBytes) &&
      product.distribution.artifact.compressedSizeBytes === deviceBytes.length,
    'DEVICE_CONTENT_MISMATCH',
    'packed device content differs from modula.product.json',
  )
  const standard = parseJson(standardBytes, 'package/modula.module.json')
  const greenfield = parseJson(greenfieldBytes, 'package/module.manifest.json')
  const facts = assertReleaseManifests({packageJson, product, standard, greenfield, frontendBytes})

  return {
    ...facts,
    archivePath: absoluteArchive,
    archiveEntryCount: inventory.entries.length,
    packageChecksum: sha256(packageBytes),
    productManifestRawChecksum: sha256(productBytes),
    standardManifestChecksum: sha256(standardBytes),
    packageJson,
    product,
    standard,
    greenfield,
  }
}

export function verifyPackedRelease({archivePath, provenance, root}) {
  const packed = inspectPackedRelease(archivePath)
  const releaseCommit = provenance.releaseCommit

  assert(provenance.productId === packed.productId, 'PROVENANCE_MISMATCH', 'provenance product ID does not match packed content')
  assert(provenance.version === packed.version, 'PROVENANCE_MISMATCH', 'provenance version does not match packed content')
  assert(provenance.repository === REPOSITORY, 'PROVENANCE_MISMATCH', 'provenance repository changed')
  assert(provenance.sourceCommit === packed.sourceCommit, 'PROVENANCE_MISMATCH', 'provenance source commit does not match packed manifests')
  assert(provenance.releaseTag === packed.tag, 'PROVENANCE_MISMATCH', 'provenance release tag does not match packed manifests')
  assert(provenance.packageFile === basename(archivePath), 'PROVENANCE_MISMATCH', 'provenance package filename does not match actual archive')
  assert(provenance.packageChecksum === packed.packageChecksum, 'PACKAGE_CHECKSUM_MISMATCH', 'provenance package checksum does not match actual packed bytes')
  assert(provenance.productManifestChecksum === packed.productManifestRawChecksum, 'PRODUCT_MANIFEST_CHECKSUM_MISMATCH', 'provenance product manifest checksum does not match packed bytes')
  assert(provenance.standardManifestChecksum === packed.standardManifestChecksum, 'STANDARD_MANIFEST_CHECKSUM_MISMATCH', 'provenance standard manifest checksum does not match packed bytes')
  assert(provenance.greenfieldManifestChecksum === packed.greenfieldManifestChecksum, 'GREENFIELD_MANIFEST_CHECKSUM_MISMATCH', 'provenance GreenField manifest checksum does not match packed canonical content')
  assert(provenance.frontendChecksum === packed.frontendChecksum, 'FRONTEND_CHECKSUM_MISMATCH', 'provenance frontend checksum does not match packed bytes')
  assert(COMMIT_SHA.test(releaseCommit ?? ''), 'RELEASE_COMMIT_INVALID', 'provenance release commit is missing or invalid')
  assert(releaseCommit !== packed.sourceCommit, 'SOURCE_RELEASE_COMMIT_COLLISION', 'source implementation commit must be distinct from final release metadata commit')

  if (root) {
    const absoluteRoot = resolve(root)
    verifyContent(absoluteRoot, packed.product, readArchiveMember(resolve(archivePath), 'package/' + contentPath))
    const head = git(absoluteRoot, ['rev-parse', 'HEAD'])
    assert(head === releaseCommit, 'RELEASE_COMMIT_MISMATCH', 'provenance release commit is not the packed checkout HEAD')
    assertGitCommitAvailable(absoluteRoot, releaseCommit, 'release')
    assertGitCommitAvailable(absoluteRoot, packed.sourceCommit, 'source')
    assert(
      spawnSync('git', ['merge-base', '--is-ancestor', packed.sourceCommit, releaseCommit], {cwd: absoluteRoot, stdio: 'ignore'}).status === 0,
      'SOURCE_ANCESTRY_MISMATCH',
      'source implementation commit is not an ancestor of the release commit',
    )
  }

  return packed
}

function assertGitReleaseState(root, sourceCommit) {
  assertGitCommitAvailable(root, sourceCommit, 'source')
  const head = git(root, ['rev-parse', 'HEAD'])
  assert(
    spawnSync('git', ['merge-base', '--is-ancestor', sourceCommit, head], {cwd: root, stdio: 'ignore'}).status === 0,
    'SOURCE_ANCESTRY_MISMATCH',
    'declared source commit is not an ancestor of the release checkout',
  )
  const changedAfterSource = git(root, ['diff', '--name-only', `${sourceCommit}..${head}`])
    .split('\n')
    .filter(Boolean)
  assert(
    !changedAfterSource.some(path => /^(?:frontend|schemas|src)\//.test(path) && !path.startsWith('frontend/tests/')),
    'STALE_SOURCE_BINDING',
    'product implementation changed after the declared source commit',
  )
  const trackedStatus = git(root, ['status', '--porcelain', '--untracked-files=no'])
  assert(trackedStatus === '', 'DIRTY_RELEASE_CHECKOUT', 'tracked release checkout changes are not committed')
}

function assertGitCommitAvailable(root, commit, label) {
  assert(
    spawnSync('git', ['cat-file', '-e', `${commit}^{commit}`], {cwd: root, stdio: 'ignore'}).status === 0,
    'SOURCE_COMMIT_UNAVAILABLE',
    `${label} commit is not available in the release repository`,
  )
}

function archiveInventory(archivePath) {
  const entries = execFileSync('tar', ['-tzf', archivePath], {encoding: 'utf8', maxBuffer: 16 * 1024 * 1024})
    .split('\n')
    .filter(Boolean)
  const verbose = execFileSync('tar', ['-tvzf', archivePath], {encoding: 'utf8', maxBuffer: 16 * 1024 * 1024})
    .split('\n')
    .filter(Boolean)
  assert(entries.length === verbose.length, 'ARCHIVE_INVENTORY_INVALID', 'archive path and type inventories disagree')

  const seen = new Set()
  const files = new Set()
  entries.forEach((entry, index) => {
    assert(!seen.has(entry), 'ARCHIVE_DUPLICATE_PATH', `archive contains duplicate path ${entry}`)
    seen.add(entry)
    assert(entry.startsWith('package/'), 'ARCHIVE_PATH_INVALID', `archive path is outside package/: ${entry}`)
    assert(!entry.startsWith('/') && !entry.includes('\\') && !entry.split('/').includes('..'), 'ARCHIVE_PATH_INVALID', `archive path is unsafe: ${entry}`)
    const type = verbose[index]?.[0]
    assert(type === '-' || type === 'd', 'ARCHIVE_LINK_REJECTED', `archive contains unsupported link or entry type at ${entry}`)
    if (type === '-') files.add(entry)
  })
  return {entries, files}
}

function readArchiveMember(archivePath, member) {
  return execFileSync('tar', ['-xOzf', archivePath, member], {encoding: 'buffer', maxBuffer: 64 * 1024 * 1024})
}

function readJson(path) {
  return parseJson(readFileSync(path), path)
}

function parseJson(bytes, label) {
  try {
    return JSON.parse(Buffer.from(bytes).toString('utf8'))
  } catch (error) {
    throw new ReleaseIntegrityError('INVALID_JSON', `${label} is not valid JSON: ${error.message}`)
  }
}

function sortJson(value) {
  if (Array.isArray(value)) return value.map(sortJson)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, child]) => [key, sortJson(child)]))
}

function git(root, args) {
  return execFileSync('git', args, {cwd: root, encoding: 'utf8'}).trim()
}

function assert(condition, code, message) {
  if (!condition) throw new ReleaseIntegrityError(code, message)
}
