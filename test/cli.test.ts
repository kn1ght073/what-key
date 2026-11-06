import { describe, expect, it } from 'vitest'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createEngine } from '../src/engine/index.js'
import { formatList, formatReport, parseArgs } from '../src/cli.js'
import type { CliOptions } from '../src/cli.js'

const PATTERNS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'patterns')
const noFlags: CliOptions = { json: false, best: false, echo: false, list: false, selftest: false }

describe('parseArgs', () => {
  it('takes a bare value', () => {
    const p = parseArgs(['ghp_x'])
    expect(p.value).toBe('ghp_x')
    expect(p.error).toBeUndefined()
  })

  it('parses every documented flag', () => {
    const p = parseArgs(['--json', '--best', '--echo', '--list', '--selftest', '--no-color', 'v'])
    expect(p.options).toMatchObject({
      json: true,
      best: true,
      echo: true,
      list: true,
      selftest: true
    })
    expect(p.value).toBe('v')
  })

  it('parses --db with a path', () => {
    expect(parseArgs(['--db', '/tmp/db', 'v']).options.db).toBe('/tmp/db')
  })

  it('rejects --db without a path', () => {
    expect(parseArgs(['--db']).error).toMatch(/--db requires/)
  })

  it('rejects unknown options', () => {
    expect(parseArgs(['--nope', 'v']).error).toMatch(/unknown option/)
  })

  it('rejects two values', () => {
    expect(parseArgs(['a', 'b']).error).toMatch(/one input value/)
  })

  it('allows no value (masked prompt is decided by the caller, not the parser)', () => {
    const p = parseArgs([])
    expect(p.value).toBeUndefined()
    expect(p.error).toBeUndefined()
  })

  it('passes everything after -- positionally', () => {
    const p = parseArgs(['--', '--json'])
    expect(p.value).toBe('--json')
    expect(p.options.json).toBe(false)
  })

  it('recognizes help and version', () => {
    expect(parseArgs(['-h']).help).toBe(true)
    expect(parseArgs(['--version']).version).toBe(true)
  })
})

describe('formatReport', () => {
  const engine = createEngine(PATTERNS_DIR)

  it('renders the spec human format for a match', () => {
    const r = engine.identify('ghp_000000000000000000000000000000000000')
    const out = formatReport(r, noFlags)
    expect(out).toContain('provider    GitHub — classic personal access token')
    expect(out).toContain('validity    structurally valid')
    expect(out).toContain('confidence  0.85')
    expect(out).toContain('severity    high')
    expect(out).toContain('preview     ghp_****…0000')
  })

  it('renders every survivor by default and only the best with --best', () => {
    const r = engine.identify('sk-proj-0000000000000000000000000000000000000000')
    expect(r.matches).toHaveLength(2) // project key (valid) + legacy sk- candidate (invalid)
    expect(formatReport(r, noFlags).split('\n\n')).toHaveLength(2)
    const best = formatReport(r, { ...noFlags, best: true })
    expect(best.split('\n\n')).toHaveLength(1)
    expect(best).toContain('project-scoped')
  })

  it('renders the no-match case', () => {
    const out = formatReport(engine.identify('hello world'), noFlags)
    expect(out).toContain('no known pattern matched')
    expect(out).toContain('considered')
  })

  it('echoes the input only when --echo was passed', () => {
    const value = 'ghp_000000000000000000000000000000000000'
    const echoed = formatReport(engine.identify(value, { echoInput: true }), {
      ...noFlags,
      echo: true
    })
    expect(echoed).toContain(`input       ${value}`)
    const redacted = formatReport(engine.identify(value), noFlags)
    expect(redacted).not.toContain(value)
    expect(redacted).toContain('preview')
  })
})

describe('formatList', () => {
  it('lists entries with references', () => {
    const out = formatList(createEngine(PATTERNS_DIR).entries())
    expect(out).toContain('github-pat-classic')
    expect(out).toContain('https://docs.github.com')
  })
})
