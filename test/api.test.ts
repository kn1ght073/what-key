import { describe, expect, it } from 'vitest'
import { identify } from '../src/index.js'
import type { PatternEntry } from '../src/types.js'

const inlineEntry: PatternEntry = {
  id: 'test-custom-scheme',
  provider: 'TestCo',
  label: 'inline test token',
  category: 'api-key',
  severity: 'low',
  tier: 1,
  prefix: 'tst_',
  pattern: '^tst_.+$',
  validators: { charset: '[a-z]', length: { min: 4, max: 4 } },
  references: ['https://example.com/docs'],
  testVectors: []
}

describe('identify() one-shot API (docs/API.md)', () => {
  it('uses the built-in DB', () => {
    const r = identify('ghp_000000000000000000000000000000000000')
    expect(r.best?.provider).toBe('GitHub')
    expect(r.best?.validity).toBe('structurally-valid')
  })

  it('never throws on garbage or empty input', () => {
    for (const garbage of ['', '   ', 'hello world', '🏁🏁🏁']) {
      const r = identify(garbage)
      expect(r.best).toBeNull()
      expect(r.stats.error).toBeUndefined()
    }
  })

  it('merges an inline db over the built-in set', () => {
    const r = identify('tst_abcd', { db: [inlineEntry] })
    expect(r.best?.typeId).toBe('test-custom-scheme')
    // built-ins are still present after a merge, not replaced
    expect(identify('ghp_000000000000000000000000000000000000').best?.provider).toBe('GitHub')
  })

  it('echoes the input only on request', () => {
    const value = 'ghp_000000000000000000000000000000000000'
    expect(identify(value).input).toBeUndefined()
    expect(identify(value, { echoInput: true }).input).toBe(value)
  })

  it('allMatches: false keeps only the best match', () => {
    const r = identify('sk-proj-0000000000000000000000000000000000000000', {
      allMatches: false
    })
    expect(r.matches).toHaveLength(1)
    expect(r.best?.typeId).toBe('openai-project-key')
  })
})
