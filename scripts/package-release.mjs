#!/usr/bin/env node
import {execFileSync} from 'node:child_process'
import {constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {inspectPackedRelease, verifyPackedRelease, verifyReleaseTree} from './release-integrity.mjs'

const root = process.cwd()
// Release artifacts live outside the module tree so the validator
// (which measures the whole tree against the 10 MiB package limit) is not
// broken by the packer's own output. Override with MODULA_RELEASE_DIR.
const releaseDir = resolve(process.env.MODULA_RELEASE_DIR ?? join(root, '..', 'vault-notes-releases'))
mkdirSync(releaseDir, {recursive: true})

execFileSync('pnpm', ['build'], {cwd: root, stdio: 'inherit'})

const tree = verifyReleaseTree({root})
const {product, standard, version, sourceCommit} = tree
const packageFile = `modula-vault-notes-${version}.tgz`
const commit = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim()
const tag = `vault-notes-v${version}`
const standardRoot = resolve(root, '../modula-module-standard')
const standardTag = `mms-v${standard.standardVersion}`
const standardCommit = execFileSync('git', ['rev-list', '-n', '1', standardTag], {cwd: standardRoot, encoding: 'utf8'}).trim()
const temporaryDir = mkdtempSync(join(releaseDir, '.pack-'))

try {
  execFileSync('pnpm', ['pack', '--pack-destination', temporaryDir], {cwd: root, stdio: 'inherit'})
  const temporaryArchive = join(temporaryDir, packageFile)
  const packed = inspectPackedRelease(temporaryArchive)
  const provenance = {
    productId: product.identity.id,
    kind: product.identity.kind,
    version,
    mpsVersion: product.productStandard,
    moduleStandardVersion: standard.standardVersion,
    manifestSchemaVersion: standard.manifestSchemaVersion,
    dataSchemaVersion: standard.dataSchemaVersion,
    repository: 'modula-mod/modula-vault-notes',
    sourceCommit,
    releaseCommit: commit,
    releaseTag: tag,
    packageFile,
    packageChecksum: packed.packageChecksum,
    productManifestChecksum: packed.productManifestRawChecksum,
    standardManifestChecksum: packed.standardManifestChecksum,
    greenfieldManifestChecksum: packed.greenfieldManifestChecksum,
    frontendArtifact: product.frontend.artifact.path,
    frontendChecksum: packed.frontendChecksum,
    standardReleaseTag: standardTag,
    standardReleaseCommit: standardCommit,
    channel: product.release.channel,
    generatedAt: new Date().toISOString(),
  }
  verifyPackedRelease({archivePath: temporaryArchive, provenance, root})

  const destinationArchive = join(releaseDir, packageFile)
  const destinationProvenance = join(releaseDir, `${tag}.provenance.json`)
  if (existsSync(destinationArchive) || existsSync(destinationProvenance)) {
    throw new Error('Refusing to overwrite an existing release archive or provenance file.')
  }
  const temporaryProvenance = join(temporaryDir, `${tag}.provenance.json`)
  writeFileSync(temporaryProvenance, `${JSON.stringify(provenance, null, 2)}\n`)
  copyFileSync(temporaryArchive, destinationArchive, constants.COPYFILE_EXCL)
  copyFileSync(temporaryProvenance, destinationProvenance, constants.COPYFILE_EXCL)
  verifyPackedRelease({archivePath: destinationArchive, provenance, root})
  console.log(JSON.stringify(provenance, null, 2))
} finally {
  rmSync(temporaryDir, {recursive: true, force: true})
}
