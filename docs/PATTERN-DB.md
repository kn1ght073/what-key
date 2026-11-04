# Pattern Database Specification

The database is the product; the pipeline is just its engine. Everything the engine knows lives here, as data.

## 1. Shape on disk

```
patterns/
  index.json          # schema version, entry list, load order
  github.json         # one file per provider family
  stripe.json
  aws.json
  ...
```

- Loaded once at library import (or CLI start); user-supplied entries merge at runtime via `options.db`.
- Two consumers from day one: the `what-key` engine, and (later) the `redact()` sister package. Nothing in the schema may assume a single consumer.

## 2. Entry schema

| Field          | Req. | Type       | Notes                                                                                                                                                                                      |
| -------------- | ---- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`           | ✔    | `string`   | stable slug, e.g. `github-pat-classic`                                                                                                                                                     |
| `provider`     | ✔    | `string`   | display name, e.g. `GitHub`                                                                                                                                                                |
| `label`        | ✔    | `string`   | human type name, e.g. `classic personal access token`                                                                                                                                      |
| `category`     | ✔    | `string`   | `api-key` · `oauth-token` · `private-key` · `signed-token` · `url-credentials`                                                                                                             |
| `severity`     | ✔    | `string`   | `high` (secret) · `medium` · `low` (publishable key)                                                                                                                                       |
| `pattern`      | ✔    | `string`   | regex source, start-anchored                                                                                                                                                               |
| `patternFlags` |      | `string[]` | defaults to none; no `g` (single classification per string)                                                                                                                                |
| `tier`         | ✔    | `integer`  | match order: 1 prefix-anchored, 2 structural, 3 generic/entropy                                                                                                                            |
| `prefix`       | ✔    | `string`   | literal prefix the value must start with; validators apply to the payload **after** it                                                                                                     |
| `pattern`      | ✔    | `string`   | regex source, start-anchored, deliberately loose (`^ghp_.+$`) — exact lengths live in `validators`, so malformed values surface as `invalid` candidates instead of dying silently at MATCH |
| `validators`   | ✔    | `object`   | see below                                                                                                                                                                                  |
| `decoder`      |      | `string`   | decoder id: `jwt` · `url-credentials` · `pem-header` · none                                                                                                                                |
| `references`   | ✔    | `string[]` | ≥ 1 provider doc + ≥ 1 provenance link                                                                                                                                                     |
| `testVectors`  | ✔    | `object[]` | see §6                                                                                                                                                                                     |

`validators`:

| Field       | Type           | Notes                                                     |
| ----------- | -------------- | --------------------------------------------------------- |
| `charset`   | `string`       | regex character class the **entire** payload must satisfy |
| `length`    | `{ min, max }` | exact when `min === max`                                  |
| `forbidden` | `string[]`     | substrings that disqualify (e.g. whitespace)              |
| `structure` | `string`       | named structural check id, if any                         |
| `checksum`  | `string`       | named checksum fn id, if the format has one (rare)        |

## 3. Example entry

```json
{
  "id": "github-pat-classic",
  "provider": "GitHub",
  "label": "classic personal access token",
  "category": "api-key",
  "severity": "high",
  "tier": 1,
  "prefix": "ghp_",
  "pattern": "^ghp_.+$",
  "validators": {
    "charset": "[A-Za-z0-9]",
    "length": { "min": 36, "max": 36 }
  },
  "references": [
    "https://docs.github.com/en/authentication",
    "https://github.com/gitleaks/gitleaks"
  ],
  "testVectors": [
    {
      "kind": "positive",
      "value": "ghp_000000000000000000000000000000000000",
      "expect": { "validity": "structurally-valid", "confidence": 0.85 }
    },
    { "kind": "negative", "value": "ghp_short", "expect": { "validity": "invalid" } },
    {
      "kind": "adversarial",
      "value": "ghp_00000000000000000000000000000000000!",
      "expect": { "validity": "invalid" }
    }
  ]
}
```

## 4. Seed corpus — 18 types

15 ship in v0.1.0; 3 more in v0.2.0. Format sketches below are planning-level (verified against provider docs at implementation time — see §5).

| #   | id                        | format sketch                                                      | v   |
| --- | ------------------------- | ------------------------------------------------------------------ | --- |
| 1   | `aws-access-key-id`       | `AKIA` / `ASIA` + 16 `[0-9A-Z]`                                    | 0.1 |
| 2   | `aws-secret-access-key`   | 40 chars, charset-valid — **entropy-assisted**, no literal anchor  | 0.2 |
| 3   | `github-token-family`     | `ghp_` `gho_` `ghu_` `ghs_` `ghr_` + 36 base62                     | 0.1 |
| 4   | `github-fine-grained-pat` | `github_pat_` + long base62-ish                                    | 0.1 |
| 5   | `stripe-secret-key`       | `sk_live_` / `sk_test_` + 24+ alnum                                | 0.1 |
| 6   | `stripe-restricted-key`   | `rk_live_` / `rk_test_` + 24+ alnum                                | 0.2 |
| 7   | `stripe-publishable-key`  | `pk_live_` / `pk_test_` + 24+ alnum (severity: low)                | 0.1 |
| 8   | `slack-token-family`      | `xoxb-` `xoxa-` `xoxp-` `xoxr-` `xoxs-` `xoxe-` + long tail        | 0.1 |
| 9   | `openai-api-key`          | `sk-` + 48 alnum (legacy) · `sk-proj-…` · `sk-svcacct-…`           | 0.1 |
| 10  | `anthropic-api-key`       | `sk-ant-api03-…` — ordered **before** generic `sk-`                | 0.1 |
| 11  | `google-api-key`          | `AIza` + 35 `[0-9A-Za-z_-]`                                        | 0.1 |
| 12  | `sendgrid-api-key`        | `SG.` + 22 + `.` + 43 (`[A-Za-z0-9_-]`)                            | 0.1 |
| 13  | `npm-access-token`        | `npm_` + 36 `[A-Za-z0-9]`                                          | 0.1 |
| 14  | `gitlab-pat`              | `glpat-` + 20+ `[A-Za-z0-9_-]`                                     | 0.1 |
| 15  | `twilio-api-key`          | `SK` + 32 hex                                                      | 0.1 |
| 16  | `telegram-bot-token`      | 8–10 digits + `:AA` + 33 `[A-Za-z0-9_-]`                           | 0.2 |
| 17  | `pem-private-key-block`   | `-----BEGIN (RSA \|EC \|OPENSSH \|PGP )?PRIVATE KEY( BLOCK)?-----` | 0.1 |
| 18  | `jwt`                     | `eyJ…` 3 base64url segments (decoder: `jwt`)                       | 0.1 |

## 5. Sourcing rules

- Every entry carries **two kinds of references**: an authoritative one (the provider's own documentation of the format) and a provenance one (a gitleaks rule, trufflehog detector, or GitGuardian documentation) showing the format is recognized by existing scanners.
- Formats are **verified against provider documentation at implementation time** — scanner rule sets are treated as hints, not ground truth (scanners carry legacy formats and over-broad rules).
- A format that cannot be traced to provider documentation does not enter the database, however well a scanner seems to know it.

## 6. Test vector policy

- Every entry ships **≥ 3 positive, ≥ 3 negative, and ≥ 1 adversarial (near-miss)** vector.
- **All vectors are synthetic** — generated, never harvested. The repo must be scannable by gitleaks and secretlint and come back clean; fixtures that match scanner patterns carry the scanners' suppression directives (e.g. `gitleaks:allow`) so the clean-scan claim stays honest rather than achieved by not scanning.
- Vectors assert not just validity but the **expected confidence**, so weight changes that shift scores are caught in review.

## 7. Ambiguity policy

- **Ordering is data.** Tier and intra-tier order live in `index.json`; longest-literal-prefix wins within a tier (`sk-ant-api03-` before `sk-`, `github_pat_` before short prefixes).
- **Families, not silos.** Prefix variants of one provider collapse into a family entry (`github-token-family`) with the variant captured as a named group.
- **Ambiguity is surfaced, not hidden.** If two candidates survive scoring, both appear in `matches`; `best` is the higher confidence, tie-broken by pattern order. Consumers (like `redact()`) may treat "any high-severity survivor" as actionable.

## 8. Versioning

- `index.json` carries `schemaVersion` (semver). Additive changes (new entries, new optional fields) bump minor; breaking schema changes bump major and ship alongside a migration note.
- A `CHANGELOG` per database release lists added/changed/retired entries — a retired format (provider rotates token shapes) is a notable event for downstream consumers.
