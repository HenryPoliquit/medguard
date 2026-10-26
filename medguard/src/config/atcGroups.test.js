import { describe, expect, it } from 'vitest'
import { ATC_GROUPS } from './atcGroups'

describe('ATC_GROUPS', () => {
  // WHO's fourteen first-level groups in plain words, and a key for a medicine with no class.
  it('names the fourteen first-level groups and "none", and nothing else', () => {
    expect(Object.keys(ATC_GROUPS)).toHaveLength(15)
    expect(Object.keys(ATC_GROUPS).filter((k) => k !== 'none').join('')).toBe('ABCDGHJLMNPRSV')
    expect(ATC_GROUPS.none).toBe('No class on file')
  })

  it('says each in the words a reader knows it by', () => {
    expect(ATC_GROUPS.N).toBe('Nervous system')
    expect(ATC_GROUPS.D).toBe('Skin')
    expect(ATC_GROUPS.J).toBe('Anti-infectives')
    expect(Object.values(ATC_GROUPS).every((v) => v && v === v.trim())).toBe(true)
  })
})
