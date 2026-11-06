import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createEngine } from './engine/index.js'
import type { Engine, IdentifyOptions, IdentifyResult } from './types.js'

// Resolves next to the compiled file: <root>/patterns in both src/ and dist/ layouts.
const BUILTIN_DB = join(dirname(fileURLToPath(import.meta.url)), '..', 'patterns')

let defaultEngine: Engine | undefined

/** One entry point (docs/API.md §2): classify a value with the built-in pattern DB. */
export function identify(input: string, options?: IdentifyOptions): IdentifyResult {
  defaultEngine ??= createEngine(BUILTIN_DB)
  return defaultEngine.identify(input, options)
}

export { createEngine, normalize, makePreview } from './engine/index.js'
export { loadDatabase, loadUserDb, mergeEntries, listDatabaseFiles } from './db/loader.js'
export { runSelftest } from './selftest.js'
export type {
  Severity,
  Validity,
  LengthSpec,
  Validators,
  TestVector,
  PatternEntry,
  DbIndex,
  Match,
  IdentifyStats,
  IdentifyResult,
  IdentifyOptions,
  Engine,
  SelftestFailure,
  SelftestReport
} from './types.js'
