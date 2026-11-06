# what-key

> Paste any token. Find out what it is — offline, in one call.

`what-key` answers a question every developer hits weekly: _"I found this string — is it an API key? Whose? Is it well-formed?"_

It is a **value-based credential identifier**: give it any string and it tells you which service the string looks like it belongs to, whether the format is internally valid, and — for structured formats like JWTs — what is inside. It runs **100% offline**: no network calls, ever, by design.

## Why this exists

- **Triage** — you find a string in a log, a screenshot, a config, or a ticket. Before you can rotate, report, or ignore it, you need to know what it is.
- **Generator testing** — building tooling that mints tokens? Verify your output matches the real format.
- **The foundation for safe logging** — the same pattern database powers a planned sister package, `redact()`, which masks credential _values_ wherever they appear in logs and errors — not just the fields you remembered to configure.

The landscape gap: mature secret _scanners_ (gitleaks, trufflehog, GitGuardian) keep their detector databases locked inside Go binaries and SaaS products. `secretlint` lints source files. Nothing on npm offers the primitive underneath all of them: _given this value, classify it._

## Principles (non-negotiable)

| #   | Principle                          | Why                                                                                                                                     |
| --- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Offline forever**                | Users paste live secrets into a classifier. Trust is the product. No network-capable import will ever ship in the core; CI enforces it. |
| 2   | **Value-based detection**          | Classify the bytes in front of you — not the field name they arrived under.                                                             |
| 3   | **Never echo the input**           | Results carry a redacted preview by default (`ghp_****…9f2a`), never the full string, unless explicitly opted in.                       |
| 4   | **Never throw**                    | `identify()` always returns a result record, even for garbage input.                                                                    |
| 5   | **The database is data, not code** | A versioned JSON pattern DB, reusable by other tools — including our own `redact()`.                                                    |
| 6   | **One core, two faces**            | First-class library and CLI, sharing the same engine and the same pattern DB.                                                           |

## Status

**v0.1.0 development.** The engine, the pattern DB, and the CLI are implemented and passing CI (lint, typecheck, unit + selftest, build, network-free bundle assertions). Current DB coverage: GitHub (3 types), OpenAI (2), Anthropic (1) — the full 15-type seed corpus and npm publishing are next. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Architecture at a glance

![what-key identification pipeline](assets/what-key-architecture.png)

Six-stage pipeline (NORMALIZE → MATCH → VALIDATE → DECODE → SCORE → REPORT) driven by a data-only pattern database. Full detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Usage

CLI (from a checkout — `npm install && npm run build` first):

```console
$ node dist/cli.js 'ghp_000000000000000000000000000000000000'   # synthetic example

  provider    GitHub — classic personal access token
  validity    structurally valid
  confidence  0.85   (prefix-exact · length-exact · charset-clean)
  severity    high
  preview     ghp_****…0000
  reference   https://docs.github.com/en/authentication
```

Three input modes — argument, `echo "$TOKEN" | what-key -` (stdin), or bare `what-key` for a masked prompt — keep values out of shell history. Flags: `--json`, `--best`, `--db <path>`, `--echo`, `--list`, `--selftest`. Exit codes: `0` match, `1` no match, `2` usage error, `3` selftest/internal failure. Full spec: [docs/CLI.md](docs/CLI.md).

Library:

```ts
import { identify } from 'what-key'

// synthetic example token — all zeros, not a real credential
const result = identify('Bearer ghp_000000000000000000000000000000000000')

result.best.provider // 'GitHub'
result.best.label // 'classic personal access token'
result.best.validity // 'structurally-valid'
result.best.confidence // 0.85
result.best.confidenceFactors // ['prefix-exact', 'length-exact', 'charset-clean']
result.preview // 'ghp_****…0000' — the input is never echoed back
```

Custom patterns merge over the built-in set, per call or per engine:

```ts
identify('tst_abcd', { db: [{ id: 'my-token', prefix: 'tst_' /* … */ }] })
```

Specifications: [docs/API.md](docs/API.md) · [docs/CLI.md](docs/CLI.md).

## Repository layout

```
docs/ARCHITECTURE.md   pipeline design, guarantees, performance budget
docs/PATTERN-DB.md     entry schema + the 18 seed credential types
docs/API.md            library interface specification
docs/CLI.md            command-line specification and exit codes
docs/ROADMAP.md        v0.1.0 → v1.0.0
docs/DECISIONS.md      architecture decision records (ADRs)
docs/SOURCES.md        landscape study: what exists, what was borrowed, what is missing
src/                   engine, db loader, selftest, CLI (TypeScript, zero runtime deps)
patterns/              the pattern DB itself — data, not code
test/                  unit tests + the DB vector selftest
assets/                rendered diagrams
```

## License

MIT — see [LICENSE](LICENSE).
