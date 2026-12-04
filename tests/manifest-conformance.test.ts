import {createHash} from 'node:crypto'
import {existsSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {describe, expect, it} from 'vitest'
import {validateModulaModuleManifest} from '@modula/module-validator'

const root = new URL('..', import.meta.url).pathname

function sha256(path: string): string {
  return createHash('sha256').update(readFileSync(join(root, path))).digest('hex')
}

describe('Vault Notes presentation assets (Module Standard required files)', () => {
  const product = JSON.parse(readFileSync(join(root, 'modula.product.json'), 'utf8'))
  const packageJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

  it('ships the canonical cover at assets/cover.png with a matching checksum', () => {
    expect(product.presentation.cover.path).toBe('assets/cover.png')
    expect(existsSync(join(root, 'assets/cover.png'))).toBe(true)
    expect(sha256('assets/cover.png')).toBe(product.presentation.cover.sha256)
  })

  it('ships every declared presentation asset with a matching checksum', () => {
    for (const asset of [product.presentation.icon, product.presentation.cover, ...product.presentation.screenshots]) {
      expect(existsSync(join(root, asset.path))).toBe(true)
      expect(sha256(asset.path)).toBe(asset.sha256)
    }
  })

  it('ships a vector icon entry point backed by the founder-confirmed PNG', () => {
    const svg = readFileSync(join(root, 'assets/icon.svg'), 'utf8')
    expect(svg).toContain('<svg')
    expect(svg).toContain('icon/icon-1024.png')
    expect(existsSync(join(root, 'assets/icon/icon-1024.png'))).toBe(true)
    expect(sha256('assets/icon/icon-1024.png')).toBe(product.presentation.icon.sha256)
  })

  it('does not ship the unwired icon candidate in the package', () => {
    expect(packageJson.files).toContain('!assets/icon/icon-candidate.png')
  })
})

describe('Vault Notes manifest shape (Module Standard 2.1)', () => {
  // The generator validator asks for root fields the Standard 2.1 schema does
  // not define (moduleId, version, productUiVersion, category, routes, assets,
  // privacy). Adding them makes the pinned Standard 2.1 validator return
  // valid:false with UNKNOWN_ROOT_PROPERTY and breaks pnpm verify. They stay
  // out until a standard version defines them.
  it('does not carry generator-only root fields the 2.1 schema does not define', () => {
    const manifest = JSON.parse(readFileSync(join(root, 'modula.module.json'), 'utf8'))
    for (const field of ['moduleId', 'version', 'productUiVersion', 'category', 'routes', 'assets', 'privacy']) {
      expect(manifest).not.toHaveProperty(field)
    }
    const result = validateModulaModuleManifest(manifest)
    expect(result.valid).toBe(true)
  })
})
