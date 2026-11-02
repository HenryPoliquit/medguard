import { describe, expect, it } from 'vitest'
import { failureMessage, failureWords } from './states'

// One wording per failure, for every page (docs/audit/2026-11-02-ui-redesign-spec.md, States).
describe('failureMessage', () => {
  it('says the data could not be reached when a request failed', () => {
    expect(failureMessage({ kind: 'failed' })).toBe('MedGuard could not reach its data.')
  })

  it('says a rate limit is a limit, and when to retry', () => {
    expect(failureMessage({ kind: 'rate-limited' }))
      .toBe('Too many lookups from this network in the last minute. Wait a moment, then try again.')
  })

  it('says the device is offline', () => {
    expect(failureMessage({ kind: 'offline' })).toBe("You're offline. MedGuard needs a connection to look medicines up.")
  })

  it('treats an error of no known kind as a failed request', () => {
    expect(failureMessage(new Error('boom'))).toBe('MedGuard could not reach its data.')
    expect(failureMessage(undefined)).toBe('MedGuard could not reach its data.')
  })
})

// An action's failure: the API's reason when it refused something, the shared words otherwise.
describe('failureWords', () => {
  it('keeps what the API says when it refused the request', () => {
    expect(failureWords({ kind: 'invalid', message: 'That name is not one of its own.' })).toBe('That name is not one of its own.')
    expect(failureWords({ kind: 'denied', message: 'Professional access is needed.' })).toBe('Professional access is needed.')
  })

  it('words a limit, no connection and a server failure as every page does', () => {
    expect(failureWords({ kind: 'rate-limited', message: 'Rate limit exceeded, retry in 1 minute' })).toContain('Too many lookups')
    expect(failureWords({ kind: 'offline', message: 'Failed to fetch' })).toContain("You're offline")
    expect(failureWords({ kind: 'failed', message: 'Internal Server Error' })).toBe('MedGuard could not reach its data.')
    expect(failureWords(new Error('Failed to fetch'))).toBe('MedGuard could not reach its data.')
  })
})
