export type Severity = 'high' | 'medium' | 'low'
export type Validity = 'valid' | 'structurally-valid' | 'invalid' | 'unknown' | 'no-match'

export interface LengthSpec {
  min: number
  max: number
}

export interface Validators {
  charset: string
  length: LengthSpec
  forbidden?: string[]
  structure?: string
  checksum?: string
}

export interface TestVector {
  kind: 'positive' | 'negative' | 'adversarial'
  value: string
  expect: { validity: Validity; confidence?: number }
}

export interface PatternEntry {
  id: string
  provider: string
  label: string
  category: string
  severity: Severity
  tier: number
  prefix: string
  pattern: string
  validators: Validators
  decoder?: string
  references: string[]
  testVectors: TestVector[]
}

export interface DbIndex {
  schemaVersion: string
  generated: string
  weights: Record<string, number>
  entries: { file: string }[]
}

export interface Match {
  typeId: string
  provider: string
  label: string
  category: string
  severity: Severity
  validity: Validity
  confidence: number
  confidenceFactors: string[]
  decoded?: Record<string, unknown>
  references: string[]
}

export interface IdentifyStats {
  candidatesConsidered: number
  elapsedNs: number
  error?: string
}

export interface IdentifyResult {
  preview: string
  matches: Match[]
  best: Match | null
  stats: IdentifyStats
}

export interface IdentifyOptions {
  allMatches?: boolean
  maxMatches?: number
  db?: string | PatternEntry[]
  echoInput?: boolean
}
