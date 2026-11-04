# what-key — Architecture

Version 0.1 (draft, planning phase) · this document precedes any implementation and is the contract the implementation will be reviewed against.

## 1. Purpose and scope

`what-key` answers one question, well: **given an arbitrary string, which credential format does it belong to, and is it well-formed?**

- **In**: any string — a candidate secret pasted from a ticket, a value found in a log, or the output of a generator under test.
- **Out**: a structured result record — provider, type, validity, confidence (with the explicit factors that produced it), and, for structured formats, the decoded contents.

Explicitly out of scope (see §7): live verification against provider APIs (rejected permanently, §6.1), repository-scale secret scanning (that is `secretlint`'s job — `what-key` is the classification primitive such tools sit on), and secret storage, rotation, or brokerage of any kind.

## 2. Design principles

1. **Offline forever.** The product classifies strings that are often live secrets. A classifier that phones home is a leak with extra steps. No network-capable module will ever appear in the core; CI enforces this mechanically (§6.1).
2. **Value-based detection.** Existing redaction tooling configures _field names_ to mask (`fast-redact`, pino). Secrets arrive under unknown field names, naked inside error messages, or in pasted text — so `what-key` classifies the value itself, wherever it appears.
3. **Never echo the input.** Result records carry a redacted preview (`ghp_****…9f2a`) by default. The full input is returned only behind an explicit opt-in.
4. **Never throw.** `identify()` accepts garbage gracefully. Classification failure is a _result_, not an exception.
5. **The database is data, not code.** Patterns, validators, decoders, and confidence weights live in versioned JSON — loadable, mergeable, and reusable by other tools, including the planned `redact()` sister package.
6. **One core, two faces.** Library and CLI share the same engine; no CLI-only logic exists.

## 3. The identification pipeline

Six stages. Every stage is a pure function of its input plus the pattern database — no stage touches the network, the filesystem (outside explicitly requested file input), or global state.

```
INPUT ──► NORMALIZE ──► MATCH ──► VALIDATE ──► DECODE ──► SCORE ──► REPORT
                          ▲           ▲           ▲
                          └────── PATTERN DATABASE (JSON) ─────┘
```

### 3.1 NORMALIZE — make real-world input classifiable

People paste tokens wrapped in quotes, prefixed with auth schemes, or base64-encoded by whatever tool copied them. Normalization peels those layers off, in order:

1. Trim surrounding whitespace; strip matching wrapping quotes (`'`, `"`, backtick).
2. Strip a leading auth scheme: `Bearer `, `token `, `Basic `.
3. For `Basic ` only: attempt one bounded base64 decode and re-enter the pipeline on the decoded value (recursion depth capped at 1 — no decode loops).

If nothing peels off, the input passes through unchanged. Normalization never mutates the original input string held for the opt-in echo.

### 3.2 MATCH — run the ordered pattern database

The MATCH stage executes the database's ordered regex set against the normalized input and **collects every candidate**, not just the first hit. Ambiguity is a fact of credential formats (`sk-` alone could be several providers); the pipeline surfaces ambiguity and resolves it by scoring, never by hiding it.

Ordering discipline (declared in the DB, not hard-coded):

1. **Prefix-anchored literal patterns first** — cheap and highly specific (`ghp_`, `sk_live_`, `xoxb-`, `glpat-`).
2. **Structural regexes second** — charset-and-shape patterns (`AKIA[0-9A-Z]{16}`, `SG\.`…`\.`…).
3. **Generic detectors last** — only in v0.2+ (high-entropy blob heuristics).

Within a tier, longer prefixes win: `sk-ant-api03-` is tested before a generic `sk-` rule, `github_pat_` before any short-prefix rule. Every pattern in the DB must anchor at the start of the string (or at a declared offset), which both speeds matching and prevents mid-string false positives.

### 3.3 VALIDATE — is the candidate internally well-formed?

Each candidate runs through its entry's validators — cheap, allocation-free checks:

- **charset** — every character legal for the format (base62, hex, base64url, `[0-9A-Z]`);
- **length** — within the format's min/max (exact where the format is fixed);
- **structure** — internal shape (segment counts, separators at legal positions);
- **checksum** — where the format defines one (rare among credential formats, but when it exists it is decisive evidence).

A candidate that fails validation is not discarded silently — it is retained with `validity: 'invalid'`, because "looks like a GitHub token but contains illegal characters" is itself a useful answer (malformed paste, corrupted value, or a test fixture).

### 3.4 DECODE — read what is inside structured formats

For formats with internal structure, DECODE extracts readable contents:

- **JWT** — split the three base64url segments; parse header and payload as JSON (`alg`, `sub`, `iss`, `exp`, …).
- **URL with credentials** — parse with the standard URL parser; extract `username:password` and the scheme/host they leak into.
- **PEM blocks** — read the `-----BEGIN …-----` header line and body structure.

**Identification only, never signature verification.** Verifying a JWT signature is an authenticity question, not an identification question, and pulls in key management `what-key` deliberately does not have.

### 3.5 SCORE — turn evidence into an explicit confidence

Confidence is the sum of the weights of every factor the candidate earned — nothing more mystical than that:

| Factor              | Weight | Earned when                                                   |
| ------------------- | ------ | ------------------------------------------------------------- |
| `prefix-exact`      | 0.45   | the input begins with the format's literal prefix             |
| `length-exact`      | 0.25   | the length matches the format exactly (or its declared range) |
| `charset-clean`     | 0.15   | every character is legal for the format                       |
| `structure-decoded` | 0.10   | internal structure parsed successfully (JWT, URL, PEM)        |
| `checksum-pass`     | 0.05   | the format's internal checksum verified (where one exists)    |

Weights live in the database configuration — they are data, versioned and tunable, not compiled into the engine. When multiple candidates survive scoring, each keeps its own confidence and the result preserves all of them; `best` points at the highest, with ties broken by pattern order (more specific first).

### 3.6 REPORT — build the result record

REPORT assembles the `IdentifyResult` (shape specified in [API.md](API.md)): the redacted preview, every surviving match, the best match, and pipeline stats. This is the only stage that formats output, which keeps the CLI a thin skin over the library.

## 4. The pattern database

The database is the product; the pipeline is just its engine. It is JSON, split one file per provider family, with an index, a schema version, and a changelog. Users can merge their own entries at runtime (`options.db`). Entries carry their own references (provider documentation plus scanner provenance) and their own synthetic test vectors.

Full specification — entry schema, the 18 seed types, sourcing rules, ambiguity policy, versioning: [PATTERN-DB.md](PATTERN-DB.md).

## 5. Performance budget

- `identify()` completes in **< 1 ms** for typical inputs and **< 5 ms** worst case on commodity hardware.
- Every pattern in the database is regression-tested against 10,000-character adversarial inputs in CI — catastrophic backtracking is a shipping blocker, not a tuning note.
- The core ships **zero runtime dependencies**: the engine is hand-rolled regex discipline plus validators. Dev dependencies are unconstrained.
- The database loads once and is shared; per-call cost is matching + validation only.

## 6. Guarantees and their enforcement

Principles are cheap; this section is about how each one is _mechanically_ enforced.

### 6.1 Offline forever

- The core forbids imports of `http`, `https`, `net`, `dgram`, `tls`, `undici`, and the global `fetch`.
- A CI rule (lint / dependency-cruiser style) fails any PR that introduces a network-capable import into `src/`.
- A test asserts the built bundle contains no network module identifiers.

### 6.2 Never echo the input

- Previews are constructed from the first 4 and last 4 characters with a fixed elision in between; inputs shorter than 12 characters preview as `****`.
- Full-echo exists only behind an explicit option (`echoInput: true` / `--echo`), documented with a warning.

### 6.3 Never throw

- `identify()` wraps all pipeline stages; an internal failure degrades to `validity: 'unknown'` plus a note in `stats.error` — the caller always gets a record.

## 7. Future extensions

- **`identifyFile(path)`** (v0.2) — classify every candidate string found in a user-pointed file.
- **Entropy-assisted generic detector** (v0.2) — "no known format, but 40 chars of high-entropy base64" as a low-confidence result.
- **`redact()` sister package** — consumes the same pattern DB to mask credential values in logs and serialized errors; the original motivation for this database.
- **Plugin rules** (v0.3+) — user-supplied entry packs beyond plain JSON merging.

## 8. Open questions

- Is `checksum-pass` at 0.05 weighted correctly? Almost no seed format has a checksum, so the factor is nearly theoretical today; revisit when a checksummed format enters the DB.
- Should `severity` (secret vs publishable key, e.g. `sk_live_` vs `pk_live_`) influence ordering of `best`, or remain informational only? Current plan: informational only.
- Database distribution: ship inside the package, or as a versioned sub-package (`@what-key/patterns`) the engine resolves? Leaning sub-package at v1.0 scale; inside the package until then.
