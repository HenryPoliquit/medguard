import { describe, expect, it } from 'vitest'
import { formularyLine } from './formulary'
import { inWords, monthYear } from './dates'

const SEPT = { source: 'pndf', label: 'September 2026' }
const NOV = { source: 'pndf-2022-11', label: 'November 2022' }
const listed = (formularyRecord, sections = [{ section: null }]) => ({ formulary: true, sections, formularyRecord })

// The medicine page's formulary line (docs/audit/2026-10-31-formulary-record-spec.md §1).
describe('formularyLine', () => {
  it('says nothing when the September 2026 list does not list the medicine', () => {
    expect(formularyLine({ formulary: false, sections: [{ section: null }], formularyRecord: { editions: [NOV], added: null } })).toBeNull()
  })

  it('says nothing at the top when only a route section is listed', () => {
    expect(formularyLine(listed({ editions: [SEPT], added: null }, [{ section: 'ophthalmic' }]))).toBeNull()
  })

  it('dates a medicine a recorded circular added, before anything else', () => {
    const added = { circular: 'DC 2023-0169', issued: '2023-04-11', url: 'https://hta.dost.gov.ph/dc.pdf' }
    expect(formularyLine(listed({ editions: [SEPT], added }))).toEqual({
      kind: 'added', circular: '2023-0169', url: 'https://hta.dost.gov.ph/dc.pdf', date: '11 April 2023',
    })
  })

  it('names both editions when both list it', () => {
    expect(formularyLine(listed({ editions: [NOV, SEPT], added: null })))
      .toEqual({ kind: 'editions', text: 'in November 2022 and in September 2026' })
  })

  it('keeps the plain line when the documents show nothing more', () => {
    expect(formularyLine(listed({ editions: [SEPT], added: null }))).toEqual({ kind: 'plain' })
    // An API from before the record: still the plain line.
    expect(formularyLine(listed(undefined))).toEqual({ kind: 'plain' })
  })
})

describe('dates', () => {
  it('reads a date in words, whatever the reader\'s time zone', () => {
    expect(inWords('2023-04-11')).toBe('11 April 2023')
    expect(monthYear('2023-04-11')).toBe('April 2023')
  })
})
