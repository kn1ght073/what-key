import { join } from 'node:path'
import type { IdentifyOptions, IdentifyResult, Match } from '../types.js'
import { loadDatabase } from '../db/loader.js'

const DEFAULT_PATTERNS_DIR = join('patterns')
const PREVIEW_MIN = 12

/** Redacted preview: first 4 + last 4, fixed elision. Never echoes more by default (ADR-009). */
export function makePreview(input: string): string {
  if (input.length < PREVIEW_MIN) return '****'
  return `${input.slice(0, 4)}****…${input.slice(-4)}`
}

/** NORMALIZE: trim, strip wrapping quotes, strip auth schemes, bounded Basic re-entry. */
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

export interface Engine {
  identify(input: string, options?: IdentifyOptions): IdentifyResult
}

/** Creates an engine bound to a pattern database directory. */
export function createEngine(dbPath?: string): Engine {
  const dir = dbPath ?? DEFAULT_PATTERNS_DIR
  const { weights, entries } = loadDatabase(dir)
  const compiled = entries.map((entry) => ({ entry, re: new RegExp(entry.pattern) }))

  return {
    identify(input: string, options: IdentifyOptions = {}): IdentifyResult {
      const start = process.hrtime.bigint()
      const normalized = normalize(input ?? '')
      const matches: Match[] = []
      let considered = 0
      let error: string | undefined

      try {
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
          if (matches.length >= (options.maxMatches ?? 10)) break
        }
      } catch (e) {
        // Never throw (ARCHITECTURE.md §6.3) — degrade to a result record.
        error = e instanceof Error ? e.message : String(e)
      }

      const elapsedNs = Number(process.hrtime.bigint() - start)
      const sorted = matches.sort((a, b) => b.confidence - a.confidence)
      const list = options.allMatches === false ? [] : sorted
      return {
        preview: makePreview(input ?? ''),
        matches: list,
        best: sorted[0] ?? null,
        stats: { candidatesConsidered: considered, elapsedNs, error }
      }
    }
  }
}
