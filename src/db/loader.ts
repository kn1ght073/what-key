import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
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
  return { weights: index.weights, entries }
}

/** Lists available provider-family files in a database directory. */
export function listDatabaseFiles(dir: string): string[] {
  return readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json')
}

export interface UserDb {
  weights: Record<string, number>
  entries: PatternEntry[]
}

/**
 * Loads a user-supplied DB for merging over the built-in set (CLI --db, API db option).
 * Accepts a directory (index.json + family files like the built-in DB, or just family
 * files) or a single JSON file ({ entries, weights? } or a bare entries array).
 */
export function loadUserDb(path: string): UserDb {
  if (statSync(path).isDirectory()) {
    if (existsSync(join(path, 'index.json'))) return loadDatabase(path)
    const entries: PatternEntry[] = []
    for (const file of listDatabaseFiles(path).sort()) {
      const family = JSON.parse(readFileSync(join(path, file), 'utf8')) as {
        entries?: PatternEntry[]
      }
      entries.push(...(family.entries ?? []))
    }
    return { weights: {}, entries }
  }
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as
    PatternEntry[] | { entries?: PatternEntry[]; weights?: Record<string, number> }
  if (Array.isArray(parsed)) return { weights: {}, entries: parsed }
  return { weights: parsed.weights ?? {}, entries: parsed.entries ?? [] }
}

/** Merge user entries over base entries — same id replaces, new ids append. */
export function mergeEntries(base: PatternEntry[], user: PatternEntry[]): PatternEntry[] {
  const byId = new Map(base.map((e) => [e.id, e]))
  for (const e of user) byId.set(e.id, e)
  return [...byId.values()]
}
