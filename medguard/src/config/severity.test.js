import { describe, expect, it } from 'vitest'
import { severityDisplay, severityFor } from './severity'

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
})
