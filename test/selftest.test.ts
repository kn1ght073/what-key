import { describe, expect, it } from 'vitest'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createEngine } from '../src/engine/index.js'
import { runSelftest } from '../src/selftest.js'
import { formatSelftest } from '../src/cli.js'
import type { Engine, PatternEntry } from '../src/types.js'

const PATTERNS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'patterns')

/** An engine whose active entry set is `entries` — via the identify() db option. */
function engineOver(base: Engine, entries: PatternEntry[]): Engine {
  return {
    entries: () => entries,
    identify: (input, options) => base.identify(input, { ...options, db: entries })
  }
}

describe('runSelftest', () => {
  it('passes every vector on the shipped DB', () => {
    const engine = createEngine(PATTERNS_DIR)
    const report = runSelftest(engine.entries(), engine)
    expect(report.total).toBeGreaterThan(30)
    expect(report.failed).toBe(0)
    expect(report.passed).toBe(report.total)
    expect(report.perEntry).toHaveLength(6)
  })

  it('detects broken entries instead of vacuously passing', () => {
    const base = createEngine(PATTERNS_DIR)
    const broken = base
      .entries()
      .map((e) =>
        e.id === 'github-pat-classic'
          ? { ...e, validators: { ...e.validators, length: { min: 1, max: 1 } } }
          : e
      )
    const report = runSelftest(broken, engineOver(base, broken))
    expect(report.failed).toBeGreaterThan(0)
    expect(report.failures[0]?.entryId).toBe('github-pat-classic')
  })

  it('formats a passing report', () => {
    const engine = createEngine(PATTERNS_DIR)
    const out = formatSelftest(runSelftest(engine.entries(), engine))
    expect(out).toContain('vectors passed')
    expect(out).toContain('github-pat-classic')
  })

  it('formats a failing report with reasons', () => {
    const base = createEngine(PATTERNS_DIR)
    const broken = base
      .entries()
      .map((e) => (e.id === 'anthropic-api-key' ? { ...e, prefix: 'zzz-' } : e))
    const out = formatSelftest(runSelftest(broken, engineOver(base, broken)))
    expect(out).toContain('FAILED')
    expect(out).toContain('anthropic-api-key')
  })
})
