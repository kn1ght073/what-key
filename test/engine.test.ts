import { describe, expect, it } from 'vitest'
import { join, dirname } from 'node:path'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createEngine } from '../src/engine/index.js'
import type { PatternEntry, TestVector } from '../src/types.js'

const PATTERNS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'patterns')

function loadAllEntries(): PatternEntry[] {
  const files = readdirSync(PATTERNS_DIR).filter((f) => f.endsWith('.json') && f !== 'index.json')
  const all: PatternEntry[] = []
  for (const f of files) {
    const family = JSON.parse(readFileSync(join(PATTERNS_DIR, f), 'utf8')) as {
      entries: PatternEntry[]
    }
    all.push(...family.entries)
  }
  return all
}

describe('engine smoke', () => {
  it('identifies a GitHub classic PAT', () => {
    const engine = createEngine(PATTERNS_DIR)
    const r = engine.identify('ghp_000000000000000000000000000000000000')
    expect(r.best?.provider).toBe('GitHub')
    expect(r.best?.validity).toBe('structurally-valid')
  })

  it('strips a Bearer prefix before matching', () => {
    const engine = createEngine(PATTERNS_DIR)
    const r = engine.identify('Bearer ghp_000000000000000000000000000000000000')
    expect(r.best?.typeId).toBe('github-pat-classic')
  })

  it('prefers the more specific Anthropic pattern over generic sk-', () => {
    const engine = createEngine(PATTERNS_DIR)
    const r = engine.identify('sk-ant-api03-0000000000000000000000000000000000000000')
    expect(r.best?.typeId).toBe('anthropic-api-key')
  })

  it('returns no best match for garbage', () => {
    const engine = createEngine(PATTERNS_DIR)
    const r = engine.identify('hello world')
    expect(r.best).toBeNull()
    expect(r.preview).toBe('****')
  })

  it('redacts the preview instead of echoing input', () => {
    const engine = createEngine(PATTERNS_DIR)
    const r = engine.identify('ghp_000000000000000000000000000000000000')
    expect(r.preview).toBe('ghp_****…0000')
    expect(r.preview).not.toContain('00000000000000000000')
  })
})

describe('pattern database selftest (every test vector)', () => {
  const entries = loadAllEntries()

  it('database has entries', () => {
    expect(entries.length).toBeGreaterThan(0)
  })

  for (const entry of entries) {
    describe(entry.id, () => {
      const engine = createEngine(PATTERNS_DIR)
      for (const vector of entry.testVectors as TestVector[]) {
        it(`${vector.kind}: ${vector.value.slice(0, 20)}…`, () => {
          const r = engine.identify(vector.value)
          if (vector.expect.validity === 'no-match') {
            const match = r.matches.find((m) => m.typeId === entry.id)
            expect(match).toBeUndefined()
          } else {
            const match = r.matches.find((m) => m.typeId === entry.id)
            expect(match).toBeDefined()
            expect(match?.validity).toBe(vector.expect.validity)
            if (vector.kind === 'positive' && vector.expect.confidence !== undefined) {
              expect(match?.confidence).toBeCloseTo(vector.expect.confidence ?? 0, 2)
            }
          }
        })
      }
    })
  }
})
