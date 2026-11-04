import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DbIndex, PatternEntry } from '../types.js'

/**
 * Loads the pattern database: index.json + one JSON file per provider family.
 * The DB is data, not code (ADR-003) — this loader only reads JSON, never evals.
 */
export function loadDatabase(dir: string): {
  weights: Record<string, number>
  entries: PatternEntry[]
} {
  const index: DbIndex = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'))
  const entries: PatternEntry[] = []
  for (const { file } of index.entries) {
    const family = JSON.parse(readFileSync(join(dir, file), 'utf8')) as { entries: PatternEntry[] }
    entries.push(...family.entries)
  }
  // Tier order first, then longest literal prefix within a tier (PATTERN-DB.md §7).
  entries.sort((a, b) => a.tier - b.tier || b.pattern.length - a.pattern.length)
  return { weights: index.weights, entries }
}

/** Lists available provider-family files in a database directory. */
export function listDatabaseFiles(dir: string): string[] {
  return readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json')
}
