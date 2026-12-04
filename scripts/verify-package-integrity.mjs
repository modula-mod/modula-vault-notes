#!/usr/bin/env node
import {readFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {verifyPackedRelease} from './release-integrity.mjs'

const root = process.cwd()
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
const releaseDir = resolve(process.env.MODULA_RELEASE_DIR ?? join(root, '..', 'vault-notes-releases'))
const archivePath = resolve(process.argv[2] ?? join(releaseDir, `modula-vault-notes-${version}.tgz`))
const provenancePath = resolve(process.argv[3] ?? join(releaseDir, `vault-notes-v${version}.provenance.json`))
const provenance = JSON.parse(readFileSync(provenancePath, 'utf8'))
const result = verifyPackedRelease({archivePath, provenance, root})

console.log(JSON.stringify({
  ok: true,
  version: result.version,
  sourceCommit: result.sourceCommit,
  releaseCommit: provenance.releaseCommit,
  packageChecksum: result.packageChecksum,
  greenfieldManifestChecksum: result.greenfieldManifestChecksum,
  productManifestChecksum: result.productManifestRawChecksum,
  standardManifestChecksum: result.standardManifestChecksum,
  frontendChecksum: result.frontendChecksum,
  archiveEntryCount: result.archiveEntryCount,
}, null, 2))
