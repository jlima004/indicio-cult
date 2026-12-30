import assert from 'node:assert/strict'
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs'
import { serve } from './process.mjs'
import { closed } from './http.mjs'

const root = mkdtempSync('/tmp/catalog-closed-')
const audit = root + '/audit'
try {
  for (const env of [
    {},
    { CATALOG_LOCAL: '1' },
    { CATALOG_LOCAL: '', NEXT_PUBLIC_CATALOG_LOCAL: '1' },
    { CATALOG_LOCAL: 'true' },
  ]) {
    const fd = openSync(audit, 'w')
    try {
      await serve(
        '.next/standalone',
        { ...env, NEXT_PUBLIC_SITE_URL: 'http://127.0.0.1:3000' },
        ['ignore', 'inherit', 'inherit', 'ignore', 'ignore', fd],
        closed,
      )
      assert.equal(readFileSync(audit, 'utf8'), 'control\n')
    } finally {
      closeSync(fd)
    }
  }
} finally {
  rmSync(root, { recursive: true })
}
