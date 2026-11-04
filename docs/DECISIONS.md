# Architecture Decision Records

Compact ADRs. Format: **Context → Decision → Consequences**. Decisions are reversible only by writing a new ADR that supersedes the old one.

---

### ADR-001 — Value-based detection, not field-name-based

**Context.** Existing redaction tooling (pino's `redact`, `fast-redact`) configures _field paths_ to mask. Secrets arrive under unknown field names, naked inside error messages, or as pasted text with no field at all.

**Decision.** `what-key` classifies the value itself — pattern, charset, length, structure — independent of where the value was found.

**Consequences.** Detection works on pasted text and mislabeled fields. Field names may later serve as tiebreakers (ROADMAP v0.3), never as the primary signal.

---

### ADR-002 — Offline forever

**Context.** The product classifies strings that are frequently live secrets. Any network capability makes it a leak vector and destroys the trust the product depends on.

**Decision.** No network-capable import (`http`, `https`, `net`, `dgram`, `tls`, `undici`, global `fetch`) in the core, ever. CI enforces via lint rule + bundle assertion (ARCHITECTURE.md §6.1). No telemetry, no update pings, no exception reporting.

**Consequences.** Live key verification is permanently off the table (API.md §5). Everything the tool knows ships in the package.

---

### ADR-003 — The pattern database is data, not code

**Context.** gitleaks and trufflehog keep detector logic inside Go codebases; nothing reusable reaches the npm ecosystem. The planned `redact()` package needs the same detection knowledge.

**Decision.** Patterns, validators, decoders, and confidence weights live in versioned JSON, mergeable at runtime, with their own schema semver and changelog.

**Consequences.** Two consumers from day one (engine + future `redact()`), plus third-party reuse for free. Schema changes need migrations; the payoff is the flywheel.

---

### ADR-004 — Dual distribution: library and CLI

**Context.** Trailguard-style tools demonstrated the pattern: one engine, two faces. A CLI proves the tool to humans; a library gets it embedded where it matters.

**Decision.** The CLI is a thin skin over the library — no CLI-only logic, shared pattern DB, identical results.

**Consequences.** Two test surfaces, one engine. Feature requests sort cleanly: engine features land in the library first, CLI wraps them.

---

### ADR-005 — Zero runtime dependencies in the core

**Context.** A classification utility that asks for a dependency tree is a hard sell next to "paste and run". Supply-chain surface is also a security-statement issue for this product in particular.

**Decision.** The engine is hand-rolled: regex discipline, validators, small decoders. Dev dependencies are unconstrained (tests, benchmarks, linters).

**Consequences.** More code to own (JWT/PEM structure readers). In exchange: instant install, trivial audit, and the repo's own supply-chain story stays clean.

---

### ADR-006 — TypeScript, ESM-first with CJS build, Node ≥ 18

**Context.** Types double as documentation for a shape-heavy API; ESM is the ecosystem's direction; Node 18 is the realistic floor for maintained runtimes.

**Decision.** TypeScript source of truth, generated `types`, dual ESM/CJS publish.

**Consequences.** Slightly heavier build config; broad consumption.

---

### ADR-007 — Confidence is explicit and factor-based

**Context.** A magic confidence number is unauditable and untunable. Different consumers need to reason about why a string scored what it scored.

**Decision.** Confidence = sum of earned factor weights (prefix-exact .45, length-exact .25, charset-clean .15, structure-decoded .10, checksum-pass .05). Weights live in the DB as data; factors are returned alongside the score.

**Consequences.** Test vectors assert expected confidences, so weight changes are review-visible. Tuning is a data change, not a code change.

---

### ADR-008 — Synthetic test vectors only

**Context.** A repo full of format-correct tokens is indistinguishable from a leak, to scanners and to humans skimming issues.

**Decision.** Every vector is generated (zeros, sequential patterns, jwt.io-style textbook examples), never harvested. Fixtures that match scanner patterns carry suppression directives (`gitleaks:allow`) so the repo's clean-scan claim stays honest.

**Consequences.** Vectors can't accidentally leak anything. The repo scans clean under gitleaks and secretlint — the tool's world, applied to itself.

---

### ADR-009 — Never echo the input; redacted previews by default

**Context.** Results get logged, screenshotted, and pasted into tickets. A tool that echoes the secret it was asked about creates the very incident it exists to prevent.

**Decision.** `preview` = first 4 + last 4 characters, fixed elision; full echo only behind explicit opt-in (`echoInput` / `--echo`).

**Consequences.** Trivially safe logging of results. The opt-in exists for generator-testing workflows and is documented with a warning.

---

### ADR-010 — MIT license

**Context.** Adoption is the goal; the value is the database, which benefits from contribution.

**Decision.** MIT.

**Consequences.** Maximum reuse, including by the closed-source tools this project complements. Acceptable — the mission is better classification everywhere.
