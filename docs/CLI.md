# CLI Specification — `what-key`

Version 0.1 (draft) · the CLI is a thin skin over the library (ADR-004): same engine, same pattern DB, no CLI-only logic.

## 1. Usage

```
what-key [input] [options]
```

| Input mode  | Example                       | Notes                                                   |
| ----------- | ----------------------------- | ------------------------------------------------------- |
| argument    | `what-key 'ghp_…'`            | quote the value — shells eat unquoted special chars     |
| stdin       | `echo "$TOKEN" \| what-key -` | keeps the value out of `ps` output and shell history    |
| interactive | `what-key` (no args, tty)     | masked prompt — paste + Enter, nothing echoed to screen |

The stdin and masked-prompt modes exist because a credential-identification tool should not force you to put the credential in your shell history.

## 2. Options

| Flag                  | Effect                                                              |
| --------------------- | ------------------------------------------------------------------- |
| `--json`              | machine-readable result (full `IdentifyResult`)                     |
| `--best`              | print only the best match (default: all survivors)                  |
| `--db <path>`         | merge a user pattern DB over the built-in set                       |
| `--echo`              | ⚠ include the full input in output (default: redacted preview only) |
| `--list`              | list known credential types from the DB, with references            |
| `--selftest`          | run every DB test vector; report pass/fail (exit 3 on failure)      |
| `--no-color`          | disable color (auto-detected off for pipes)                         |
| `--version`, `--help` | standard                                                            |

## 3. Output

Human (default) — synthetic example:

```console
$ what-key 'ghp_000000000000000000000000000000000000'

  provider    GitHub — classic personal access token
  validity    structurally valid
  confidence  0.85   (prefix-exact · length-exact · charset-clean)
  severity    high
  reference   https://docs.github.com/en/authentication
```

Machine (`--json`):

```json
{
  "preview": "ghp_****…0000",
  "matches": [
    {
      "typeId": "github-pat-classic",
      "provider": "GitHub",
      "label": "classic personal access token",
      "severity": "high",
      "validity": "structurally-valid",
      "confidence": 0.85,
      "confidenceFactors": ["prefix-exact", "length-exact", "charset-clean"],
      "references": [
        "https://docs.github.com/en/authentication",
        "https://github.com/gitleaks/gitleaks"
      ]
    }
  ],
  "best": { "…": "same shape as matches[0]" },
  "stats": { "candidatesConsidered": 1, "elapsedNs": 184000 }
}
```

## 4. Exit codes

| Code | Meaning                                                 |
| ---- | ------------------------------------------------------- |
| `0`  | at least one match identified                           |
| `1`  | no match (unknown string)                               |
| `2`  | usage error (bad flags, unreadable stdin, missing file) |
| `3`  | internal error / selftest failure                       |

Exit codes make the CLI pipeable: `what-key "$V" --best --json && rotate` is a legitimate one-liner.

## 5. Design notes

- **Redaction is the default in every output mode** — the human table and `--json` both print the preview, never the input, unless `--echo` is passed.
- `--list` doubles as documentation: every shipped credential type, with the provider and provenance references from its DB entry.
- `--selftest` runs the DB's own test vectors (positive, negative, adversarial) — a package you can audit on your own machine, offline, in seconds.
