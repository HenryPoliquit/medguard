import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cwd } from 'node:process'
import { describe, expect, it } from 'vitest'

const { hosting } = JSON.parse(readFileSync(resolve(cwd(), 'firebase.json'), 'utf-8'))

// Firebase matches a header rule on the address asked for, before any rewrite.
describe('What a browser may keep', () => {
  it('asks again for every page, and keeps only the hashed files for a year', () => {
    const rules = hosting.headers.map((r) => [r.source, r.headers.find((h) => h.key === 'Cache-Control').value])
    // Rules apply as written, and the later one sets a hashed file's header.
    expect(rules).toEqual([
      ['**', 'no-cache'],
      ['/assets/**', 'public, max-age=31536000, immutable'],
    ])
  })
})

describe('Who may frame a page', () => {
  it('every page refuses any frame but MedGuard itself, and sends nosniff and a referrer policy', () => {
    const all = Object.fromEntries(hosting.headers.find((r) => r.source === '**').headers.map((h) => [h.key, h.value]))
    expect(all['Content-Security-Policy']).toBe(
      "frame-ancestors 'self' https://medguard-516004.web.app https://medguard-516004.firebaseapp.com",
    )
    expect(all['X-Content-Type-Options']).toBe('nosniff')
    expect(all['Referrer-Policy']).toBe('strict-origin-when-cross-origin')
  })
})
