import { describe, expect, it } from 'vitest'
import { badgeFor, freshPairs, levelRank, loneCombination, pairKey, severityDisplay, severityFor, severityRank, severitySummary } from './severity'

describe('severity display map', () => {
  it('gives each known severity a distinct shape so it reads without colour', () => {
    const icons = ['critical', 'caution', 'compatible'].map((k) => severityDisplay[k].icon)
    expect(new Set(icons).size).toBe(3)
  })

  it('labels and tones match the design intent', () => {
    expect(severityDisplay.critical.label).toBe('Critical')
    expect(severityDisplay.critical.tone).toBe('critical')
    expect(severityDisplay.caution.tone).toBe('caution')
    expect(severityDisplay.compatible.tone).toBe('ok')
  })

  it('severityFor falls back to caution for an unknown value', () => {
    expect(severityFor('critical')).toBe(severityDisplay.critical)
    expect(severityFor('nonsense')).toBe(severityDisplay.caution)
    expect(severityFor(undefined)).toBe(severityDisplay.caution)
  })

  it('ranks most-severe-first for ordering', () => {
    const order = ['compatible', 'critical', 'caution'].sort(
      (a, b) => severityRank(a) - severityRank(b),
    )
    expect(order).toEqual(['critical', 'caution', 'compatible'])
    // unknown ranks with caution (its fallback), never as reassuring
    expect(severityRank('nonsense')).toBe(severityRank('caution'))
  })

  it('summarises interaction counts by severity', () => {
    const s = severitySummary([
      { severity: 'critical' },
      { severity: 'caution' },
      { severity: 'caution' },
      { severity: 'compatible' },
      { severity: 'nonsense' }, // unknown counted as caution
    ])
    expect(s).toEqual({ critical: 1, caution: 3, notGraded: 0, compatible: 1, total: 5 })
    expect(severitySummary()).toEqual({ critical: 0, caution: 0, notGraded: 0, compatible: 0, total: 0 })
  })

  it('labels DDInter Unknown as not graded without changing the severity', () => {
    const row = { severity: 'caution', level: 'Unknown' }
    expect(badgeFor(row).label).toBe('Not graded')
    expect(badgeFor(row).tone).toBe('ungraded')
    expect(badgeFor(row).rank).toBe(severityRank('caution'))
    expect(badgeFor({ severity: 'caution', level: 'Moderate' })).toBe(severityDisplay.caution)
    expect(badgeFor({ severity: 'critical', level: 'Major' })).toBe(severityDisplay.critical)
  })

  it('counts not-graded rows apart, and every row exactly once', () => {
    const s = severitySummary([
      { severity: 'caution', level: 'Moderate' },
      { severity: 'caution', level: 'Unknown' },
      { severity: 'critical', level: 'Major' },
    ])
    expect(s).toEqual({ critical: 1, caution: 1, notGraded: 1, compatible: 0, total: 3 })
    expect(s.critical + s.caution + s.notGraded + s.compatible).toBe(s.total)
  })

  it('orders DDInter levels worst first, an ungraded row last', () => {
    const order = ['Unknown', 'Minor', 'Moderate'].sort((a, b) => levelRank(a) - levelRank(b))
    expect(order).toEqual(['Moderate', 'Minor', 'Unknown'])
    expect(levelRank(undefined)).toBe(levelRank('Unknown'))
  })

  it('names a pair the same whichever way round it comes', () => {
    expect(pairKey({ drug_1: 'Warfarin', drug_2: 'Aspirin' }))
      .toBe(pairKey({ drug_1: 'Aspirin', drug_2: 'Warfarin' }))
  })

  it('marks only the pairs a re-check added', () => {
    const a = { drug_1: 'Warfarin', drug_2: 'Aspirin' }
    const b = { drug_1: 'Warfarin', drug_2: 'Simvastatin' }
    expect([...freshPairs([a], [b, a])]).toEqual([pairKey(b)])
    expect(freshPairs([a, b], [a]).size).toBe(0) // removing a medicine adds nothing
    expect(freshPairs([a], [a]).size).toBe(0)
  })
})

// One medicine can still be checked when it is a combination: its maker combined its ingredients
// (owner, 2026-10-27: Alaxan alone checked nothing).
describe('loneCombination', () => {
  it('is one entry holding two or more ingredients', () => {
    expect(loneCombination([{ ingredients: ['Acetaminophen', 'Ibuprofen'] }])).toBe(true)
  })

  it('is not one single medicine, nor two medicines, nor nothing', () => {
    expect(loneCombination([{ ingredients: ['Acetaminophen'] }])).toBe(false)
    expect(loneCombination([{ ingredients: ['A', 'B'] }, { ingredients: ['C'] }])).toBe(false)
    expect(loneCombination([])).toBe(false)
    expect(loneCombination(undefined)).toBe(false)
    expect(loneCombination([{ kind: 'drug' }])).toBe(false)
  })
})
