# Sources and Landscape Study

What was studied while shaping this plan, what was borrowed, and what is deliberately being built because it is missing. Reviewed during the planning conversations (web search + npm/GitHub pages); no download-count or popularity claims are made here because the numbers were not verified at that granularity.

## The gap, in one paragraph

Mature secret scanners (gitleaks, trufflehog, GitGuardian) keep their detector knowledge inside Go binaries and SaaS products. npm-side tooling covers adjacent jobs: `secretlint` lints source files, `fast-redact` masks configured field paths, `@visulima/redact` masks PII categories. **No npm package offers the underlying primitive — given a value, classify it.** That is the slot `what-key` takes, and its database (ADR-003) is the asset that makes it more than a one-off.

## Landscape table

| Tool                   | Link                                                       | What it is                                            | What we took / left                                                                                          |
| ---------------------- | ---------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| gitleaks               | https://github.com/gitleaks/gitleaks                       | Go secret scanner; large curated rule set             | Took: rule shapes as _provenance hints_ (PATTERN-DB.md §5). Left: the Go runtime.                            |
| trufflehog             | https://github.com/trufflesecurity/trufflehog              | Go scanner; detectors as code; live verification mode | Took: detectors as a reference corpus. Left (permanently): live verification — ADR-002.                      |
| GitGuardian            | https://docs.gitguardian.com                               | SaaS detection; public docs on leak prevalence        | Took: the threat model context (why value classification matters). Left: the SaaS.                           |
| secretlint             | https://github.com/secretlint/secretlint                   | npm source linter with a rule-plugin architecture     | Took: plugin discipline, and it's the designated partner for repo scanning (we're the primitive underneath). |
| sshpk                  | https://github.com/TritonDataCenter/node-sshpk             | Node lib for SSH key parse/convert/fingerprint        | Reference for per-format key handling — exactly the one-format silo pattern `what-key`'s DB avoids.          |
| jose                   | https://github.com/panva/jose                              | JOSE toolkit (JWT/JWK/PEM-SPKI)                       | Proves key-format pain is daily on npm; scoped to the JOSE family only.                                      |
| fast-redact            | https://github.com/pinojs/fast-redact                      | Path-based redaction for pino                         | The incumbent approach `redact()` will complement by detecting _values_ (ADR-001).                           |
| @visulima/redact       | https://www.npmjs.com/package/@visulima/redact             | PII-category redaction                                | Same complement relationship; credential-value detection is unoccupied.                                      |
| helmet                 | https://github.com/helmetjs/helmet                         | Express security headers                              | Took: zero-config defaults with opt-outs as a UX model.                                                      |
| lockfile-lint          | https://github.com/lirantal/lockfile-lint                  | Lockfile integrity gate for CI                        | Took: "guard rail in the pipeline" placement.                                                                |
| eslint-plugin-security | https://github.com/eslint-community/eslint-plugin-security | Dangerous-pattern lint rules                          | Took: detection-as-suggestions tone.                                                                         |
| is-my-node-vulnerable  | https://github.com/RafaelGSS/is-my-node-vulnerable         | One-command vuln check                                | Took: zero-friction, no-config UX bar to aim for.                                                            |

## Method notes

- Landscape reviewed via web search and package/repository pages during planning (2026-11); URLs above are the references actually consulted.
- Credential-format facts in PATTERN-DB.md are planning-level sketches; each entry must be verified against provider documentation at implementation time before entering the database (PATTERN-DB.md §5) — scanner rule sets are hints, not ground truth.
- The `identify()` no-throw / no-echo / offline guarantees were shaped by the classification use case itself (users paste live secrets), not borrowed from a specific tool.
