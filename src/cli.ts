#!/usr/bin/env node
import { argv, exit, stderr, stdin, stdout } from 'node:process'
import { readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createEngine } from './engine/index.js'
import { runSelftest } from './selftest.js'
import type { IdentifyResult, Match, PatternEntry, SelftestReport } from './types.js'

export interface CliOptions {
  json: boolean
  best: boolean
  echo: boolean
  list: boolean
  selftest: boolean
  db?: string
}

const here = dirname(fileURLToPath(import.meta.url))
const BUILTIN_DB = join(here, '..', 'patterns')

const USAGE = `usage: what-key [input] [options]

identify what service a key, token, or credential belongs to — offline.

input modes:
  what-key 'ghp_…'              argument (quote it — shells eat special chars)
  echo "$TOKEN" | what-key -    stdin, keeps the value out of shell history
  what-key                      no argument + terminal: masked prompt

options:
  --json          full IdentifyResult as JSON
  --best          print only the best match (default: every survivor)
  --db <path>     merge a user pattern DB (file or directory) over the built-in set
  --echo          ⚠ include the full input in the output (default: redacted preview)
  --list          list the known credential types, with references
  --selftest      run every DB test vector; exit 3 on any failure
  --no-color      accepted for scripting; output is plain by default
  -h, --help      show this help
  -v, --version   print the version

exit codes:
  0   at least one match identified
  1   no match
  2   usage error (bad flags, unreadable stdin, missing DB file)
  3   internal error or selftest failure`

export interface ParsedCli {
  value?: string
  options: CliOptions
  help?: boolean
  version?: boolean
  error?: string
}

export function parseArgs(args: string[]): ParsedCli {
  const options: CliOptions = {
    json: false,
    best: false,
    echo: false,
    list: false,
    selftest: false
  }
  const positional: string[] = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === undefined) break
    if (arg === '--') {
      positional.push(...args.slice(i + 1))
      break
    }
    if (arg === '-h' || arg === '--help') return { options, help: true }
    if (arg === '-v' || arg === '--version') return { options, version: true }
    if (arg === '--json') {
      options.json = true
      continue
    }
    if (arg === '--best') {
      options.best = true
      continue
    }
    if (arg === '--echo') {
      options.echo = true
      continue
    }
    if (arg === '--list') {
      options.list = true
      continue
    }
    if (arg === '--selftest') {
      options.selftest = true
      continue
    }
    if (arg === '--no-color') continue
    if (arg === '--db') {
      const next = args[i + 1]
      if (next === undefined) return { options, error: '--db requires a path (file or directory)' }
      options.db = next
      i++
      continue
    }
    if (arg.startsWith('--')) return { options, error: `unknown option: ${arg}` }
    positional.push(arg)
  }
  if (positional.length > 1)
    return { options, error: `expected one input value, got ${positional.length}` }
  return { value: positional[0], options }
}

function row(label: string, value: string): string {
  return `  ${label.padEnd(10)}  ${value}`
}

function formatDuration(ns: number): string {
  return ns < 1_000_000 ? `${(ns / 1000).toFixed(1)}µs` : `${(ns / 1_000_000).toFixed(2)}ms`
}

export function formatMatchBlock(m: Match, preview: string, echoedInput?: string): string {
  const references =
    m.references.length === 0
      ? '—'
      : `${m.references[0]}${m.references.length > 1 ? ` (+${m.references.length - 1} more)` : ''}`
  const validity = m.validity === 'structurally-valid' ? 'structurally valid' : m.validity
  return [
    row('provider', `${m.provider} — ${m.label}`),
    row('validity', validity),
    row('confidence', `${m.confidence.toFixed(2)}   (${m.confidenceFactors.join(' · ')})`),
    row('severity', m.severity),
    row(echoedInput === undefined ? 'preview' : 'input', echoedInput ?? preview),
    row('reference', references)
  ].join('\n')
}

export function formatReport(result: IdentifyResult, options: CliOptions): string {
  if (result.matches.length === 0) {
    return [
      'no known pattern matched',
      row('preview', result.preview),
      row(
        'considered',
        `${result.stats.candidatesConsidered} patterns in ${formatDuration(result.stats.elapsedNs)}`
      )
    ].join('\n')
  }
  const shown: Match[] = options.best ? (result.best ? [result.best] : []) : result.matches
  return shown.map((m) => formatMatchBlock(m, result.preview, result.input)).join('\n\n')
}

export function formatList(entries: PatternEntry[]): string {
  const width = Math.max(...entries.map((e) => e.id.length), 0)
  const lines = [`${entries.length} known credential type${entries.length === 1 ? '' : 's'}`]
  for (const e of entries) {
    lines.push(
      `  ${e.id.padEnd(width)}  ${e.provider} · ${e.label} · tier ${e.tier} · ${e.severity}`
    )
    for (const ref of e.references) lines.push(`      ${ref}`)
  }
  return lines.join('\n')
}

export function formatSelftest(report: SelftestReport): string {
  const width = Math.max(...report.perEntry.map((e) => e.id.length), 0)
  const lines = [`selftest: ${report.total} vectors across ${report.entries} entries`]
  for (const e of report.perEntry) {
    lines.push(`  ${e.id.padEnd(width)}  ${e.passed}/${e.total}`)
  }
  if (report.failed > 0) {
    lines.push('  failures:')
    for (const f of report.failures) {
      lines.push(`    ${f.entryId} [${f.vector.kind}] ${f.vector.value.slice(0, 24)} — ${f.reason}`)
    }
  }
  lines.push(
    report.failed > 0
      ? `${report.passed}/${report.total} vectors passed, ${report.failed} FAILED`
      : `${report.total}/${report.total} vectors passed`
  )
  return lines.join('\n')
}

function readVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8')) as {
      version?: string
    }
    return pkg.version ?? '0.0.0'
  } catch {
    return '0.0.0'
  }
}

/** Masked prompt via raw mode — only called when stdin is a TTY (CLI.md §1). */
function promptMasked(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    stdout.write(prompt)
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    let value = ''
    const cleanup = () => {
      stdin.removeListener('data', onData)
      stdin.setRawMode(false)
      stdin.pause()
    }
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          cleanup()
          stdout.write('\n')
          resolve(value)
          return
        }
        if (ch === '\u0003') {
          cleanup()
          stdout.write('^C\n')
          exit(130)
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value.length > 0) {
            value = value.slice(0, -1)
            stdout.write('\b \b')
          }
          continue
        }
        if (ch >= ' ') {
          value += ch
          stdout.write('*')
        }
      }
    }
    stdin.on('data', onData)
  })
}

export async function main(): Promise<number> {
  const parsed = parseArgs(argv.slice(2))
  if (parsed.help) {
    stdout.write(USAGE + '\n')
    return 0
  }
  if (parsed.version) {
    stdout.write(readVersion() + '\n')
    return 0
  }
  if (parsed.error) {
    stderr.write(`what-key: ${parsed.error}\n\n${USAGE}\n`)
    return 2
  }

  let engine
  try {
    engine = createEngine(BUILTIN_DB, parsed.options.db)
  } catch (err) {
    stderr.write(`what-key: cannot load pattern database: ${(err as Error).message}\n`)
    return 2
  }

  if (parsed.options.list) {
    const out = parsed.options.json
      ? JSON.stringify(engine.entries(), null, 2)
      : formatList(engine.entries())
    stdout.write(out + '\n')
    return 0
  }

  if (parsed.options.selftest) {
    const report = runSelftest(engine.entries(), engine)
    const out = parsed.options.json ? JSON.stringify(report, null, 2) : formatSelftest(report)
    stdout.write(out + '\n')
    return report.failed > 0 ? 3 : 0
  }

  let value: string
  if (parsed.value === '-') {
    try {
      value = readFileSync(0, 'utf8').trim()
    } catch {
      stderr.write('what-key: cannot read stdin\n')
      return 2
    }
    if (value === '') {
      stderr.write('what-key: stdin was empty\n')
      return 2
    }
  } else if (parsed.value === undefined) {
    if (stdin.isTTY) {
      value = await promptMasked('value (input hidden): ')
      if (value === '') {
        stderr.write('what-key: no input given\n')
        return 2
      }
    } else {
      stderr.write(`what-key: no input given\n\n${USAGE}\n`)
      return 2
    }
  } else {
    value = parsed.value
  }

  const result = engine.identify(value, { echoInput: parsed.options.echo })
  if (result.stats.error) {
    stderr.write(`what-key: engine degraded: ${result.stats.error}\n`)
    if (parsed.options.json) stdout.write(JSON.stringify(result, null, 2) + '\n')
    return 3
  }
  if (parsed.options.json) stdout.write(JSON.stringify(result, null, 2) + '\n')
  else stdout.write(formatReport(result, parsed.options) + '\n')
  return result.best ? 0 : 1
}

function invokedAsScript(): boolean {
  if (!argv[1]) return false
  try {
    return import.meta.url === pathToFileURL(realpathSync(argv[1])).href
  } catch {
    return false
  }
}

if (invokedAsScript()) {
  void main().then((code) => exit(code))
}
