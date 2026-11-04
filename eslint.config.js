import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist/', 'coverage/', 'node_modules/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'test/**/*.ts'],
    rules: {
      // ADR-002 — offline forever: no network-capable imports or globals in the core.
      // CI fails any PR that introduces one of these into src/ or test/.
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'http', message: 'ADR-002: what-key is offline forever.' },
            { name: 'https', message: 'ADR-002: what-key is offline forever.' },
            { name: 'net', message: 'ADR-002: what-key is offline forever.' },
            { name: 'dgram', message: 'ADR-002: what-key is offline forever.' },
            { name: 'tls', message: 'ADR-002: what-key is offline forever.' },
            { name: 'undici', message: 'ADR-002: what-key is offline forever.' },
            { name: 'node:http', message: 'ADR-002: what-key is offline forever.' },
            { name: 'node:https', message: 'ADR-002: what-key is offline forever.' },
            { name: 'node:net', message: 'ADR-002: what-key is offline forever.' },
            { name: 'node:dgram', message: 'ADR-002: what-key is offline forever.' },
            { name: 'node:tls', message: 'ADR-002: what-key is offline forever.' }
          ]
        }
      ],
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'ADR-002: what-key is offline forever.' },
        { name: 'XMLHttpRequest', message: 'ADR-002: what-key is offline forever.' },
        { name: 'WebSocket', message: 'ADR-002: what-key is offline forever.' }
      ]
    }
  }
)
