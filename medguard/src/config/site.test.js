import { describe, expect, it } from 'vitest'
import { marketForTimeZone, ALL_MARKETS } from './site'

describe('marketForTimeZone', () => {
  it('opens on the country a reader is in, when MedGuard covers it', () => {
    expect(marketForTimeZone('Asia/Manila')).toBe('PH')
    expect(marketForTimeZone('Asia/Singapore')).toBe('SG')
    for (const tz of ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix',
      'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu', 'America/Indiana/Indianapolis',
      'America/Kentucky/Louisville', 'America/Detroit', 'America/Boise', 'US/Eastern']) {
      expect(marketForTimeZone(tz), tz).toBe('US')
    }
  })

  it('shows every country to a reader elsewhere, or whose zone is unknown', () => {
    // America/Toronto and America/Mexico_City are not the US: a zone name's continent is
    // not a country.
    for (const tz of ['Europe/London', 'Asia/Kuala_Lumpur', 'Asia/Tokyo', 'America/Toronto',
      'America/Mexico_City', 'UTC', '', undefined]) {
      expect(marketForTimeZone(tz), String(tz)).toBe(ALL_MARKETS)
    }
  })
})
