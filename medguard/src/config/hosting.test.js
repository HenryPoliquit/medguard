import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cwd } from 'node:process'
import { describe, expect, it } from 'vitest'

const { hosting } = JSON.parse(readFileSync(resolve(cwd(), 'firebase.json'), 'utf-8'))

// Firebase matches a header rule on the address asked for, before any rewrite, so a rule on
// /index.html never reached /contact: every deep page was kept for an hour after a release.
describe('What a browser may keep', () => {
  it('asks again for every page, and keeps only the hashed files for a year', () => {
    const rules = hosting.headers.map((r) => [r.source, r.headers.find((h) => h.key === 'Cache-Control').value])
    // In this order: rules apply as written, and the later one sets a hashed file's header.
    expect(rules).toEqual([
      ['**', 'no-cache'],
      ['/assets/**', 'public, max-age=31536000, immutable'],
    ])
  })
})
