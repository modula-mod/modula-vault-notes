import type {VaultWorksheetLocale} from '../types.js'

/**
 * Living maths in a note (find 456). A small deterministic parser — never
 * eval, never AI guessing. Variables are scoped to the worksheet, may be
 * used before the line that defines them, and dependent lines recompute
 * because results are never stored: only the expression lines are kept.
 *
 * Grammar: + - * / ^ (right-associative), parentheses, unary minus,
 * postfix % (50% is 0.5, there is no modulo), and min/max/round/abs with
 * ';' between arguments so a Romanian decimal comma is never ambiguous.
 * Currency symbols (£ € $) before a number are read as a plain number:
 * money lines are bookkeeping only, with no conversion and no balances.
 * Locale decides the separators: en-GB 1,234.5 and ro-RO 1.234,5.
 */
export type WorksheetErrorCode =
  | 'SYNTAX' | 'UNKNOWN_VARIABLE' | 'CYCLE' | 'DUPLICATE_VARIABLE'
  | 'DIVISION_BY_ZERO' | 'UNKNOWN_FUNCTION' | 'NOT_FINITE'

export type WorksheetLineResult = {
  line: string
  status: 'value' | 'error' | 'blank' | 'comment'
  name?: string
  value?: number
  error?: WorksheetErrorCode
}

class WorksheetError extends Error {
  readonly code: WorksheetErrorCode
  constructor(code: WorksheetErrorCode) { super(code); this.code = code }
}

type Token = {kind: 'number'; value: number} | {kind: 'name'; value: string} | {kind: 'op'; value: string}

const NAME = /^[\p{L}_][\p{L}\p{N}_]*/u

function tokenise(source: string, locale: VaultWorksheetLocale): Token[] {
  const decimal = locale === 'ro-RO' ? ',' : '.'
  const group = locale === 'ro-RO' ? '.' : ','
  const tokens: Token[] = []
  let rest = source
  while (rest.length > 0) {
    rest = rest.replace(/^\s+/, '')
    if (rest.length === 0) break
    const ch = rest[0]!
    if ('£€$'.includes(ch)) { rest = rest.slice(1); continue }
    if ('+-*/^()% ;'.includes(ch) && ch !== ' ') { tokens.push({kind: 'op', value: ch}); rest = rest.slice(1); continue }
    if (/[0-9]/.test(ch)) {
      // Digits with this locale's group separator, then an optional fraction.
      const esc = (c: string) => (c === '.' ? '\\.' : c)
      const match = new RegExp(`^[0-9]+(?:${esc(group)}[0-9]{3})*(?:${esc(decimal)}[0-9]+)?`).exec(rest)
      if (!match) throw new WorksheetError('SYNTAX')
      const raw = match[0]
      // A trailing separator or a malformed group (1,23 in en-GB) is an
      // error, not a guess: the next character must not continue a number.
      const after = rest[raw.length]
      if (after !== undefined && (after === decimal || after === group)) throw new WorksheetError('SYNTAX')
      tokens.push({kind: 'number', value: Number(raw.split(group).join('').replace(decimal, '.'))})
      rest = rest.slice(raw.length); continue
    }
    const name = NAME.exec(rest)
    if (name) { tokens.push({kind: 'name', value: name[0]}); rest = rest.slice(name[0].length); continue }
    throw new WorksheetError('SYNTAX')
  }
  return tokens
}

const FUNCTIONS: Record<string, (args: number[]) => number> = {
  min: args => Math.min(...args),
  max: args => Math.max(...args),
  abs: args => { if (args.length !== 1) throw new WorksheetError('SYNTAX'); return Math.abs(args[0]!) },
  round: args => {
    if (args.length < 1 || args.length > 2) throw new WorksheetError('SYNTAX')
    const places = args[1] ?? 0
    if (!Number.isInteger(places) || places < 0 || places > 10) throw new WorksheetError('SYNTAX')
    const factor = 10 ** places
    return Math.round(args[0]! * factor) / factor
  },
}

class Parser {
  private at = 0
  private tokens: Token[]
  private resolve: (name: string) => number
  constructor(tokens: Token[], resolve: (name: string) => number) {
    this.tokens = tokens; this.resolve = resolve
  }
  private peek(): Token | undefined { return this.tokens[this.at] }
  private eatOp(op: string): boolean {
    const t = this.peek()
    if (t?.kind === 'op' && t.value === op) { this.at += 1; return true }
    return false
  }
  parse(): number {
    const value = this.expression()
    if (this.at !== this.tokens.length) throw new WorksheetError('SYNTAX')
    return value
  }
  private expression(): number {
    let value = this.term()
    for (;;) {
      if (this.eatOp('+')) value += this.term()
      else if (this.eatOp('-')) value -= this.term()
      else return value
    }
  }
  private term(): number {
    let value = this.unary()
    for (;;) {
      if (this.eatOp('*')) value *= this.unary()
      else if (this.eatOp('/')) {
        const divisor = this.unary()
        if (divisor === 0) throw new WorksheetError('DIVISION_BY_ZERO')
        value /= divisor
      } else return value
    }
  }
  private unary(): number {
    if (this.eatOp('-')) return -this.unary()
    if (this.eatOp('+')) return this.unary()
    return this.power()
  }
  private power(): number {
    let base = this.atom()
    while (this.eatOp('%')) base /= 100
    // Right-associative, and binds tighter than unary minus: -2^2 is -4.
    return this.eatOp('^') ? base ** this.unary() : base
  }
  private atom(): number {
    const token = this.peek()
    if (!token) throw new WorksheetError('SYNTAX')
    if (token.kind === 'number') { this.at += 1; return token.value }
    if (token.kind === 'op' && token.value === '(') {
      this.at += 1
      const value = this.expression()
      if (!this.eatOp(')')) throw new WorksheetError('SYNTAX')
      return value
    }
    if (token.kind === 'name') {
      this.at += 1
      if (this.eatOp('(')) {
        const name = token.value.toLowerCase()
        const fn = Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : undefined
        if (!fn) throw new WorksheetError('UNKNOWN_FUNCTION')
        const args = [this.expression()]
        while (this.eatOp(';')) args.push(this.expression())
        if (!this.eatOp(')')) throw new WorksheetError('SYNTAX')
        return fn(args)
      }
      return this.resolve(token.value)
    }
    throw new WorksheetError('SYNTAX')
  }
}

export function evaluateWorksheet(lines: string[], locale: VaultWorksheetLocale = 'en-GB'): WorksheetLineResult[] {
  const definitions = new Map<string, {source: string; index: number}>()
  const parsed = lines.map((line, index) => {
    const trimmed = line.trim()
    if (trimmed === '') return {line, kind: 'blank' as const}
    if (trimmed.startsWith('#')) return {line, kind: 'comment' as const}
    const assignment = new RegExp(`^(${NAME.source.slice(1)})\\s*=\\s*(.+)$`, 'u').exec(trimmed)
    if (assignment) {
      const name = assignment[1]!
      if (definitions.has(name)) return {line, kind: 'duplicate' as const, name}
      definitions.set(name, {source: assignment[2]!, index})
      return {line, kind: 'assignment' as const, name, source: assignment[2]!}
    }
    return {line, kind: 'expression' as const, source: trimmed}
  })

  const values = new Map<string, number>()
  const visiting = new Set<string>()
  const resolve = (name: string): number => {
    if (values.has(name)) return values.get(name)!
    const definition = definitions.get(name)
    if (!definition) throw new WorksheetError('UNKNOWN_VARIABLE')
    if (visiting.has(name)) throw new WorksheetError('CYCLE')
    visiting.add(name)
    try {
      const value = new Parser(tokenise(definition.source, locale), resolve).parse()
      if (!Number.isFinite(value)) throw new WorksheetError('NOT_FINITE')
      values.set(name, value)
      return value
    } finally { visiting.delete(name) }
  }

  return parsed.map(entry => {
    if (entry.kind === 'blank' || entry.kind === 'comment') return {line: entry.line, status: entry.kind}
    if (entry.kind === 'duplicate') return {line: entry.line, status: 'error', name: entry.name, error: 'DUPLICATE_VARIABLE'}
    try {
      const value = entry.kind === 'assignment'
        ? resolve(entry.name!)
        : new Parser(tokenise(entry.source!, locale), resolve).parse()
      if (!Number.isFinite(value)) throw new WorksheetError('NOT_FINITE')
      return {line: entry.line, status: 'value', name: entry.name, value}
    } catch (error) {
      return {line: entry.line, status: 'error', name: entry.name,
        error: error instanceof WorksheetError ? error.code : 'SYNTAX'}
    }
  })
}

export function formatWorksheetValue(value: number, locale: VaultWorksheetLocale = 'en-GB'): string {
  return new Intl.NumberFormat(locale, {maximumFractionDigits: 10}).format(value)
}

/** Export/projection text: the expression is kept, the result beside it. */
export function worksheetPlainText(lines: string[], locale: VaultWorksheetLocale = 'en-GB'): string {
  return evaluateWorksheet(lines, locale).map(result => {
    if (result.status === 'blank') return ''
    if (result.status === 'comment') return result.line.trim()
    if (result.status === 'error') return `${result.line.trim()} → !${result.error}`
    return `${result.line.trim()} → ${formatWorksheetValue(result.value!, locale)}`
  }).join('\n')
}
