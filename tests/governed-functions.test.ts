import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {describe, expect, it} from 'vitest'

const root = new URL('..', import.meta.url).pathname

const moduleId = 'digital.modula.vault-notes'
// D1 (function.invoke): governed-invoke resolves a function only when the
// installed release declares it with an exact version and executionMode.
// These two functions are the ones the UI invokes (Create from template,
// Open today's note) and the ones with a reviewed server implementation.
const GOVERNED = ['note.create', 'note.create-daily'] as const

function greenfieldManifest() {
  return JSON.parse(readFileSync(join(root, 'module.manifest.json'), 'utf8'))
}

function standardManifest() {
  return JSON.parse(readFileSync(join(root, 'modula.module.json'), 'utf8'))
}

describe('Vault Notes governed functions (D1 function.invoke)', () => {
  it('declares note.create and note.create-daily as governed server functions', () => {
    const manifest = greenfieldManifest()
    const functions = manifest.contributions.functions as Array<Record<string, unknown>>
    for (const name of GOVERNED) {
      const functionId = `${moduleId}.function.${name}`
      const entry = functions.find(item => item.functionId === functionId)
      expect(entry, `${functionId} must be declared`).toBeDefined()
      expect(entry!.version).toBe('1.0.0')
      expect(entry!.executionMode).toBe('server')
      expect(entry!.executionRequired).toBe(true)
      expect(entry!.mutating).toBe(true)
      expect(typeof entry!.timeoutMs).toBe('number')
      expect(entry!.inputSchema).toMatchObject({type: 'object'})
      expect(entry!.outputSchema).toMatchObject({
        type: 'object',
        required: ['id', 'title', 'revision'],
      })
      expect(entry!.requiredCapabilities).toContain(`records:module.${moduleId}.note:write`)
      expect(entry).not.toHaveProperty('mode')
      expect(entry).not.toHaveProperty('inputSchemaRef')
      expect(entry).not.toHaveProperty('outputSchemaRef')
    }
    const daily = functions.find(item => item.functionId === `${moduleId}.function.note.create-daily`)!
    expect(daily.requiredCapabilities).toContain(`records:module.${moduleId}.note:read`)
    expect(daily.inputSchema).toMatchObject({required: ['idempotencyKey']})
  })

  it('leaves every other function declarative until its execution path exists', () => {
    const manifest = greenfieldManifest()
    const functions = manifest.contributions.functions as Array<Record<string, unknown>>
    for (const entry of functions) {
      const name = String(entry.functionId).slice(`${moduleId}.function.`.length)
      if ((GOVERNED as readonly string[]).includes(name)) continue
      expect(entry, `${entry.functionId} must stay legacy`).not.toHaveProperty('executionMode')
      expect(entry.mode).toBe('declarative')
    }
  })

  it('carries version and executionMode on the Standard 2.1 declarations too', () => {
    const manifest = standardManifest()
    const functions = manifest.functions as Array<Record<string, unknown>>
    for (const name of GOVERNED) {
      const entry = functions.find(item => item.id === `${moduleId}.function.${name}`)
      expect(entry, `${moduleId}.function.${name} must be declared`).toBeDefined()
      expect(entry!.version).toBe('1.0.0')
      expect(entry!.executionMode).toBe('server')
    }
  })

  it('declares the governed-invoke capabilities so installs can grant them', () => {
    const manifest = greenfieldManifest()
    const permissions = (manifest.permissions as Array<Record<string, unknown>>).map(item => item.permission)
    for (const name of GOVERNED) {
      expect(permissions).toContain(`functions:${moduleId}.function.${name}:invoke`)
    }
  })

  it('keeps the governed contracts identical in both manifests', () => {
    const greenfield = greenfieldManifest()
    const standard = standardManifest()
    const greenfieldFunctions = greenfield.contributions.functions as Array<Record<string, unknown>>
    const standardFunctions = standard.functions as Array<Record<string, unknown>>
    for (const name of GOVERNED) {
      const functionId = `${moduleId}.function.${name}`
      const governed = greenfieldFunctions.find(item => item.functionId === functionId)!
      const declared = standardFunctions.find(item => item.id === functionId)!
      expect(governed.inputSchema).toEqual(declared.inputSchema)
      expect(governed.outputSchema).toEqual(declared.outputSchema)
      expect(governed.timeoutMs).toBe(declared.timeoutMs)
    }
  })
})
