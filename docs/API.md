# API Specification — `what-key` library

Version 0.1 (draft) · the contract for the v0.1.0 implementation.

## 1. Philosophy

- **One entry point** (`identify`) covers the common case; everything else is an option.
- **No throws, ever** — classification failure is a result, not an exception (ARCHITECTURE.md §6.3).
- **No echoes** — results carry a redacted preview by default (ARCHITECTURE.md §6.2).
- **Types are the documentation** — the shapes below ship as exported TypeScript types.

## 2. `identify(input, options?)`

```ts
import { identify } from 'what-key'

const result = identify(input: string, options?: IdentifyOptions): IdentifyResult
```

### `IdentifyOptions`

| Option       | Type                       | Default     | Notes                                                                       |
| ------------ | -------------------------- | ----------- | --------------------------------------------------------------------------- |
| `allMatches` | `boolean`                  | `true`      | populate `matches` with every surviving candidate                           |
| `maxMatches` | `number`                   | `10`        | cap on `matches` length                                                     |
| `db`         | `string \| PatternEntry[]` | built-in DB | path to a user DB file, or inline entries, **merged** over the built-in set |
| `echoInput`  | `boolean`                  | `false`     | ⚠ include the full input string in the result                               |

### `IdentifyResult`

```ts
interface IdentifyResult {
  preview: string // "ghp_****…0000" — first 4 + last 4, elided
  matches: Match[] // every candidate that survived MATCH
  best: Match | null // highest confidence; ties broken by pattern order
  stats: {
    candidatesConsidered: number
    elapsedNs: number // high-res timer; performance is a spec, not a hope
    error?: string // set only when a stage degraded (never throws)
  }
}
```

### `Match`

```ts
interface Match {
  typeId: string // "github-pat-classic" — the DB entry id
  provider: string // "GitHub"
  label: string // "classic personal access token"
  category: string // "api-key" | "oauth-token" | "private-key" | ...
  severity: 'high' | 'medium' | 'low'
  validity: 'valid' | 'structurally-valid' | 'invalid' | 'unknown'
  confidence: number // 0..1, sum of earned factor weights
  confidenceFactors: string[] // e.g. ["prefix-exact", "length-exact", "charset-clean"]
  decoded?: Record<string, unknown> // JWT header/payload, URL credentials, PEM header
  references: string[] // provider doc + provenance links from the DB entry
}
```

### `validity` semantics

| Value                | Meaning                                                                          |
| -------------------- | -------------------------------------------------------------------------------- |
| `valid`              | format correct **and** internal checksum (where the format defines one) verified |
| `structurally-valid` | prefix, length, charset all correct; nothing further exists to verify            |
| `invalid`            | matched by pattern but failed a validator (corrupted paste, malformed value)     |
| `unknown`            | weak signal only (e.g. future entropy detector), or a stage degraded             |

## 3. Example

```ts
// synthetic example token — all zeros, not a real credential
const r = identify('Bearer ghp_000000000000000000000000000000000000')

r.preview // "ghp_****…0000"
r.best?.provider // "GitHub"
r.best?.validity // "structurally-valid"
r.best?.confidence // 0.85
r.best?.confidenceFactors
// ["prefix-exact", "length-exact", "charset-clean"]
r.stats.elapsedNs // e.g. 184_000 — < 1 ms budget from ARCHITECTURE.md §5
```

JWT input, showing `decoded`:

```ts
// synthetic textbook JWT (jwt.io-style example, not a real token)
const r = identify('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SYNTHETICexamp1eSignature')
r.best?.typeId // "jwt"
r.best?.decoded // { header: { alg: "HS256" }, payload: { sub: "1234567890" } }
r.best?.confidence // 0.70  (prefix-exact + charset-clean + structure-decoded)
```

## 4. Package plan

- **TypeScript**, source of truth; `types` generated, not hand-maintained.
- **ESM-first** with a CommonJS build; **Node ≥ 18**.
- **Zero runtime dependencies** in the core (ADR-005).
- The pattern DB ships inside the package until v1.0, when it may graduate to `@what-key/patterns` (ARCHITECTURE.md §8).

## 5. Explicit non-goals

- **Live verification** — no method will ever check a key against the provider's API. It would turn a classifier into an attack tool and break the offline guarantee in one move.
- **Secret management** — no storage, no rotation, no brokerage.
- **Streaming/async** — the pipeline is synchronous and fast by design; an async wrapper adds nothing.
