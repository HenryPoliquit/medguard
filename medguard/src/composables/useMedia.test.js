import { afterEach, describe, expect, it } from 'vitest'
import { effectScope } from 'vue'
import { PHONE, useMedia } from './useMedia'

afterEach(() => { delete window.matchMedia })

// A screen whose width can change, as a phone's does when it is turned.
function screen(matches) {
  const listeners = new Set()
  const list = {
    matches,
    addEventListener: (_, f) => listeners.add(f),
    removeEventListener: (_, f) => listeners.delete(f),
  }
  window.matchMedia = () => list
  return { listeners, turn: (m) => listeners.forEach((f) => f({ matches: m })) }
}

describe('useMedia', () => {
  it('reads as not matching where the browser cannot say', () => {
    expect(useMedia(PHONE).value).toBe(false)
  })

  it('follows the screen as it changes, and stops listening when it is done', () => {
    const s = screen(true)
    const scope = effectScope()
    const phone = scope.run(() => useMedia(PHONE))
    expect(phone.value).toBe(true)
    s.turn(false)
    expect(phone.value).toBe(false)
    scope.stop()
    expect(s.listeners.size).toBe(0)
  })
})
