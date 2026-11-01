import { describe, expect, it } from 'vitest'
import { failureMessage } from './states'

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
