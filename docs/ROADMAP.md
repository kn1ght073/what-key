# Roadmap

Version 0.1 (draft) · small, shipped increments — each release is usable on its own.

## v0.1.0 — the engine and the seed database

**Scope**

- Six-stage pipeline (ARCHITECTURE.md §3): NORMALIZE → MATCH → VALIDATE → DECODE → SCORE → REPORT.
- Pattern DB v1: the **15 v0.1 seed types** (PATTERN-DB.md §4) with full test vectors.
- Library: `identify()` per [API.md](API.md); TypeScript, ESM + CJS, Node ≥ 18.
- CLI: argument, stdin, and masked-prompt input; `--json`, `--best`, `--db`, `--list`, `--selftest` per [CLI.md](CLI.md); exit codes 0/1/2/3.

**Acceptance criteria**

- Every DB entry passes all its vectors; `--selftest` exits 0.
- `identify()` under 1 ms typical, 5 ms worst case (benchmarked in CI).
- Every pattern survives the 10k-char adversarial backtracking test.
- The no-network lint rule exists and passes: zero network-capable imports in `src/`.
- The repo scans clean under gitleaks **and** secretlint (synthetic vectors carry suppression directives — PATTERN-DB.md §6).
- Zero runtime dependencies in the core.

## v0.2.0 — validators, decoding, files

- The 3 deferred seed types (aws-secret via entropy assistance, stripe-restricted, telegram-bot).
- Entropy-assisted generic detector: "no known format, but high-entropy base64" as a low-confidence result.
- `identifyFile(path)` — classify candidate strings in a user-pointed file.
- DECODE expansions driven by real-world paste patterns seen in issues.

## v0.3.0 — performance and plugins

- Benchmark harness published with the repo; regression gates on the perf budget.
- Plugin entry packs (beyond JSON merging).
- DB v2 schema candidates: context hints (nearby field names as a _tiebreaker_, never as the primary signal — ADR-001).

## v1.0.0 — the stable core

- API freeze for `identify()` / `IdentifyResult`.
- 50+ credential types via the contribution process (PATTERN-DB.md §5 sourcing rules).
- Pattern DB graduates to `@what-key/patterns` if the multi-consumer case has proven out (ARCHITECTURE.md §8).
- **`redact()` sister package, alpha** — the same DB masking credential values in logs and serialized errors. This was the original motivation; v1.0 is where the flywheel closes.

## Non-goals (permanent)

- **Live verification against provider APIs** — turns a classifier into an attack tool; breaks the offline guarantee (API.md §5).
- **Repository-scale secret scanning** — `secretlint` owns that; `what-key` is the classification primitive underneath.
- **Secret storage, rotation, or brokerage** — out of scope, forever.
