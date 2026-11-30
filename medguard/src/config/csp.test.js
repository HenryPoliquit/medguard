import { describe, expect, it } from 'vitest'
import { contentSecurityPolicy } from './csp'

describe('The content security policy', () => {
  const policy = contentSecurityPolicy('https://medguard-api-hzy6gu4h7q-as.a.run.app/', 'medguard-516004.firebaseapp.com')
  const directive = (name) => policy.split('; ').find((d) => d.startsWith(`${name} `))

  it('runs only its own scripts and Google sign-in, and never an inline one', () => {
    expect(directive('script-src')).toBe("script-src 'self' https://apis.google.com")
    expect(policy).not.toContain("'unsafe-eval'")
  })

  it('talks only to its own API, by origin, and to Firebase sign-in', () => {
    expect(directive('connect-src')).toContain(" https://medguard-api-hzy6gu4h7q-as.a.run.app ")
    expect(directive('connect-src')).toContain('https://identitytoolkit.googleapis.com')
    expect(directive('connect-src')).not.toContain('*')
  })

  it('frames only the sign-in domain, and loads no plugins', () => {
    expect(directive('frame-src')).toBe('frame-src https://medguard-516004.firebaseapp.com https://accounts.google.com')
    expect(directive('object-src')).toBe("object-src 'none'")
  })
})
