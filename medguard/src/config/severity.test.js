import { describe, expect, it } from 'vitest'
import { severityDisplay, severityFor, severityRank, severitySummary } from './severity'

describe('severity display map', () => {
  it('gives each known severity a distinct shape so it reads without colour', () => {
    const icons = ['critical', 'caution', 'compatible'].map((k) => severityDisplay[k].icon)
    expect(new Set(icons).size).toBe(3)
  })

  it('labels and block classes match the design intent', () => {
    expect(severityDisplay.critical.label).toBe('Critical')
    expect(severityDisplay.critical.blockClass).toBe('danger')
    expect(severityDisplay.caution.blockClass).toBe('warn')
    expect(severityDisplay.compatible.blockClass).toBe('')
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
    expect(s).toEqual({ critical: 1, caution: 3, compatible: 1, total: 5 })
    expect(severitySummary()).toEqual({ critical: 0, caution: 0, compatible: 0, total: 0 })
  })
})
