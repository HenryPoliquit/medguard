import { describe, expect, it } from 'vitest'
import { formatEditorialDate, useEditorialDate } from './useEditorialDate'

// Local midnight so the calendar date is stable regardless of time zone.
const d = new Date('2026-07-18T00:00:00')

describe('useEditorialDate', () => {
  it('formats a long masthead date', () => {
    expect(formatEditorialDate(d, 'long')).toBe('18 JULY 2026')
  })

  it('formats a short ledger date', () => {
    expect(formatEditorialDate(d, 'short')).toBe('18 JUL 2026')
  })

  it('exposes both styles', () => {
    const { long, short } = useEditorialDate(d)
    expect(long).toBe('18 JULY 2026')
    expect(short).toBe('18 JUL 2026')
  })
})
