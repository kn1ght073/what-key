import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Engine, IdentifyOptions, IdentifyResult, Match, PatternEntry } from '../types.js'
import { loadDatabase, loadUserDb, mergeEntries } from '../db/loader.js'

// Resolves next to the compiled file: <root>/patterns in both src/ and dist/ layouts.
const DEFAULT_PATTERNS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'patterns')
const PREVIEW_MIN = 12
const DEFAULT_MAX_MATCHES = 10

/** Redacted preview: first 4 + last 4, fixed elision. Never echoes more by default (ADR-009). */
export function makePreview(input: string): string {
  if (input.length < PREVIEW_MIN) return '****'
  return `${input.slice(0, 4)}****…${input.slice(-4)}`
}

/** NORMALIZE: trim, strip wrapping quotes, strip auth schemes. */
export function normalize(input: string): string {
  let s = input.trim()
  const quotePairs: Array<[string, string]> = [
    ["'", "'"],
    ['"', '"'],
    ['`', '`']
  ]
  for (const [open, close] of quotePairs) {
    if (s.startsWith(open) && s.endsWith(close) && s.length >= 2) {
      s = s.slice(1, -1)
      break
    }
  }
  const schemes = ['Bearer ', 'bearer ', 'token ', 'Token ']
  for (const scheme of schemes) {
    if (s.startsWith(scheme)) {
      s = s.slice(scheme.length)
      break
    }
  }
  return s.trim()
}

function validateCharset(payload: string, charset: string): boolean {
  const re = new RegExp(`^${charset}+$`)
  return re.test(payload)
}

function validateLength(payload: string, spec: { min: number; max: number }): boolean {
  return payload.length >= spec.min && payload.length <= spec.max
}

/** SCORE: confidence = sum of earned factor weights (ADR-007). Factors apply to the payload. */
function scoreMatch(
  payload: string,
  validators: { charset: string; length: { min: number; max: number } },
  weights: Record<string, number>
): { confidence: number; factors: string[] } {
  const factors: string[] = ['prefix-exact']
  if (validateLength(payload, validators.length)) factors.push('length-exact')
  if (validateCharset(payload, validators.charset)) factors.push('charset-clean')
  let confidence = 0
  for (const f of factors) confidence += weights[f] ?? 0
  return { confidence: Math.min(confidence, 1), factors }
}

interface Compiled {
  entry: PatternEntry
  re: RegExp
}

function compile(entries: PatternEntry[]): Compiled[] {
  return entries.map((entry) => ({ entry, re: new RegExp(entry.pattern) }))
}

/** Tier order first, then longest literal prefix within a tier (PATTERN-DB.md §7). */
function sortEntries(entries: PatternEntry[]): PatternEntry[] {
  return [...entries].sort((a, b) => a.tier - b.tier || b.pattern.length - a.pattern.length)
}

/**
 * Creates an engine bound to a pattern database directory, optionally merged with a
 * user DB (CLI --db). The identify() `db` option merges the same way, per call.
 */
export function createEngine(dbPath?: string, userDbPath?: string): Engine {
  const base = loadDatabase(dbPath ?? DEFAULT_PATTERNS_DIR)
  const initial = userDbPath ? loadUserDb(userDbPath) : undefined
  const staticEntries = sortEntries(
    initial ? mergeEntries(base.entries, initial.entries) : base.entries
  )
  const staticWeights = initial ? { ...base.weights, ...initial.weights } : base.weights
  const staticCompiled = compile(staticEntries)
  let mergedCache:
    { key: string; compiled: Compiled[]; weights: Record<string, number> } | undefined

  function activeSet(db: string | PatternEntry[] | undefined): {
    compiled: Compiled[]
    weights: Record<string, number>
  } {
    if (db === undefined) return { compiled: staticCompiled, weights: staticWeights }
    if (mergedCache && mergedCache.key === (typeof db === 'string' ? db : JSON.stringify(db)))
      return mergedCache
    const user = typeof db === 'string' ? loadUserDb(db) : { weights: {}, entries: db }
    mergedCache = {
      key: typeof db === 'string' ? db : JSON.stringify(db),
      compiled: compile(sortEntries(mergeEntries(staticEntries, user.entries))),
      weights: { ...staticWeights, ...user.weights }
    }
    return mergedCache
  }

  return {
    entries: () => staticEntries,

    identify(input: string, options: IdentifyOptions = {}): IdentifyResult {
      const start = process.hrtime.bigint()
      const normalized = normalize(input ?? '')
      const matches: Match[] = []
      let considered = 0
      let error: string | undefined

      try {
        const { compiled, weights } = activeSet(options.db)
        for (const { entry, re } of compiled) {
          considered++
          // MATCH: prefix + loose shape; malformed tokens must still surface as
          // candidates so VALIDATE can mark them invalid (ARCHITECTURE.md §3.3).
          if (!entry.prefix || !normalized.startsWith(entry.prefix) || !re.test(normalized))
            continue
          const payload = normalized.slice(entry.prefix.length)
          const { confidence, factors } = scoreMatch(payload, entry.validators, weights)
          const lengthOk = validateLength(payload, entry.validators.length)
          const charsetOk = validateCharset(payload, entry.validators.charset)
          matches.push({
            typeId: entry.id,
            provider: entry.provider,
            label: entry.label,
            category: entry.category,
            severity: entry.severity,
            validity: lengthOk && charsetOk ? 'structurally-valid' : 'invalid',
            confidence: lengthOk && charsetOk ? confidence : 0,
            confidenceFactors: factors,
            references: entry.references
          })
          if (matches.length >= (options.maxMatches ?? DEFAULT_MAX_MATCHES)) break
        }
      } catch (e) {
        // Never throw (ARCHITECTURE.md §6.3) — degrade to a result record.
        error = e instanceof Error ? e.message : String(e)
      }

      const elapsedNs = Number(process.hrtime.bigint() - start)
      const sorted = matches.sort((a, b) => b.confidence - a.confidence)
      const result: IdentifyResult = {
        preview: makePreview(normalized),
        matches: options.allMatches === false ? sorted.slice(0, 1) : sorted,
        best: sorted[0] ?? null,
        stats: { candidatesConsidered: considered, elapsedNs, error }
      }
      if (options.echoInput) result.input = input
      return result
    }
  }
}
