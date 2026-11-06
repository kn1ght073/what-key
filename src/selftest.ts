import type { Engine, PatternEntry, SelftestReport } from './types.js'

/**
 * Runs every test vector in every entry against the engine — the same checks the
 * vitest suite performs, available offline at runtime via `what-key --selftest`
 * (CLI.md §5: a package you can audit on your own machine).
 */
export function runSelftest(entries: PatternEntry[], engine: Engine): SelftestReport {
  const perEntry: { id: string; passed: number; total: number }[] = []
  const failures: SelftestReport['failures'] = []
  let total = 0
  let passed = 0

  for (const entry of entries) {
    let entryTotal = 0
    let entryPassed = 0
    for (const vector of entry.testVectors ?? []) {
      entryTotal++
      total++
      const r = engine.identify(vector.value)
      const match = r.matches.find((m) => m.typeId === entry.id)
      if (vector.expect.validity === 'no-match') {
        if (match === undefined) {
          passed++
          entryPassed++
        } else {
          failures.push({
            entryId: entry.id,
            vector,
            reason: `expected no match, got '${match.validity}'`
          })
        }
        continue
      }
      if (match === undefined) {
        failures.push({
          entryId: entry.id,
          vector,
          reason: `expected '${vector.expect.validity}', got no candidate`
        })
        continue
      }
      if (match.validity !== vector.expect.validity) {
        failures.push({
          entryId: entry.id,
          vector,
          reason: `expected validity '${vector.expect.validity}', got '${match.validity}'`
        })
        continue
      }
      if (
        vector.kind === 'positive' &&
        vector.expect.confidence !== undefined &&
        Math.abs(match.confidence - vector.expect.confidence) >= 0.005
      ) {
        failures.push({
          entryId: entry.id,
          vector,
          reason: `expected confidence ${vector.expect.confidence}, got ${match.confidence}`
        })
        continue
      }
      passed++
      entryPassed++
    }
    perEntry.push({ id: entry.id, passed: entryPassed, total: entryTotal })
  }

  return { entries: entries.length, total, passed, failed: failures.length, perEntry, failures }
}
