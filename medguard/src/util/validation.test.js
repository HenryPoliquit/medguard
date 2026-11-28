import { describe, expect, it } from 'vitest'
import { passwordChecks, validateNewPassword, validatePassword } from './validation'

describe('Signing in', () => {
  // Accounts made before 2026-11-28 may have a 6-character password; Firebase still takes it.
  it('asks only that a password is there', () => {
    expect(validatePassword('')).toBe('Enter your password.')
    expect(validatePassword('abcdef')).toBe(true)
  })
})

describe('Creating a password', () => {
  it('says what is wrong with it', () => {
    expect(validateNewPassword('', 'ana@example.com')).toBe('Create a password.')
    expect(validateNewPassword('short', 'ana@example.com')).toBe('Use at least 8 characters.')
    expect(validateNewPassword(' ANA@example.com ', 'ana@example.com')).toBe('Use something other than your email address.')
    expect(validateNewPassword('a long passphrase', 'ana@example.com')).toBe(true)
  })

  it('ticks off each rule as it is met, and none while empty', () => {
    expect(passwordChecks('', '')).toEqual([
      { text: 'At least 8 characters', met: false },
      { text: 'Not your email address', met: false },
    ])
    expect(passwordChecks('ana@example.com', 'ana@example.com').map((c) => c.met)).toEqual([true, false])
    expect(passwordChecks('a long passphrase', 'ana@example.com').map((c) => c.met)).toEqual([true, true])
  })
})
