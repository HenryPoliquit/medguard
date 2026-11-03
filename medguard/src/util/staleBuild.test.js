import { describe, expect, it, vi } from 'vitest'
import { openNewBuild } from './staleBuild'

const memory = () => {
  const held = {}
  return { getItem: (k) => held[k] ?? null, setItem: (k, v) => { held[k] = v } }
}
const TO = { fullPath: '/medicines/warfarin?a=1' }

describe('A link whose page belongs to a build that has gone', () => {
  it.each([
    ['Chrome', 'Failed to fetch dynamically imported module: https://x/assets/A-1.js'],
    ['Firefox', 'error loading dynamically imported module: https://x/assets/A-1.js'],
    ['Safari', 'Importing a module script failed.'],
    ['a page style', 'Unable to preload CSS for /assets/A-1.css'],
  ])('loads the address the reader asked for: %s', (_, message) => {
    const go = vi.fn()
    expect(openNewBuild(new Error(message), TO, { storage: memory(), go, now: 1000 })).toBe(true)
    expect(go).toHaveBeenCalledWith('/medicines/warfarin?a=1')
  })

  it('stops rather than loops if the new build fails as well', () => {
    const go = vi.fn()
    const storage = memory()
    const stale = new Error('Failed to fetch dynamically imported module')
    expect(openNewBuild(stale, TO, { storage, go, now: 100_000 })).toBe(true)
    expect(openNewBuild(stale, TO, { storage, go, now: 105_000 })).toBe(false)
    expect(go).toHaveBeenCalledTimes(1)
    // The next release, later on the same tab, is a new reason to load.
    expect(openNewBuild(stale, TO, { storage, go, now: 200_000 })).toBe(true)
  })

  it('stays put when the browser keeps no storage, since it could not tell a loop', () => {
    const go = vi.fn()
    const storage = { getItem: () => { throw new Error('blocked') }, setItem: vi.fn() }
    expect(openNewBuild(new Error('Importing a module script failed.'), TO, { storage, go })).toBe(false)
    expect(go).not.toHaveBeenCalled()
  })

  it('leaves any other navigation error alone', () => {
    const go = vi.fn()
    expect(openNewBuild(new Error('a guard threw'), TO, { storage: memory(), go })).toBe(false)
    expect(go).not.toHaveBeenCalled()
  })
})
