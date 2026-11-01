import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import UsLabelNote from './UsLabelNote.vue'

// A US label's boxed warning, as FDA prints it (docs/audit/2026-10-29-us-labels-plan.md, Task 3).
const SET = '19a69a72-ac5d-45d5-a94d-a5aaecbe4730'
const short = 'WARNING: BLEEDING RISK Warfarin Sodium can cause major or fatal bleeding [see Warnings and Precautions (5.1) ].'
const long = `${short} Perform regular monitoring of INR in all treated patients [see Dosage and Administration (2.1) ]. `
  + 'Drugs, dietary changes, and other factors affect INR levels achieved with Warfarin Sodium therapy [see Drug Interactions (7) ]. '
  + 'Instruct patients about prevention measures to minimize risk of bleeding and to report signs and symptoms of bleeding '
  + '[see Patient Counseling Information (17) ]. WARNING: BLEEDING RISK See full prescribing information for complete boxed warning. '
  + 'Warfarin Sodium can cause major or fatal bleeding. ( 5.1 ) Perform regular monitoring of INR in all treated patients. ( 2.1 )'

const note = (text) => mount(UsLabelNote, { props: { text, setId: SET, effective: '2025-07-08' } })

describe('UsLabelNote', () => {
  it('says every time that it is the US label, and not to act on it alone', () => {
    const w = note(short)
    expect(w.text()).toContain('From the US prescribing label (FDA). Labels in the Philippines and Singapore may differ.')
    expect(w.text()).toContain('Do not stop or change a medicine because of this. Talk to your pharmacist or doctor.')
    expect(w.text()).toContain(short)
  })

  it('is drawn in ink, never in a severity colour', () => {
    const w = note(short)
    const classes = [w.classes(), ...w.findAll('*').map((e) => e.classes())].flat()
    expect(classes.filter((c) => c.startsWith('sev-'))).toEqual([])
    expect(w.classes()).toContain('us-label-box')
  })

  it('links the label on DailyMed in a new tab, dated in words', () => {
    const a = note(short).find('a')
    expect(a.attributes('href')).toBe(`https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=${SET}`)
    expect(a.attributes('target')).toBe('_blank')
    expect(a.attributes('rel')).toBe('noopener noreferrer')
    expect(a.text()).toContain('8 July 2025')
  })

  it('folds a long warning after whole sentences, and Show the full warning reveals all of it', async () => {
    expect(long.length).toBeGreaterThan(600)
    const w = note(long)
    // By its style: isVisible() keeps its first answer for an element.
    const rest = w.find('.us-label-rest').element
    expect(rest.style.display).toBe('none')
    expect(w.find('.us-label-lead').text()).toMatch(/\.$/)
    const button = w.find('button')
    expect(button.text()).toBe('Show the full warning')
    expect(button.attributes('aria-expanded')).toBe('false')
    await button.trigger('click')
    expect(rest.style.display).toBe('')
    expect(w.find('.us-label-text').text().replace(/\s+/g, ' ')).toBe(long)
    expect(button.attributes('aria-expanded')).toBe('true')
  })

  it('shows a short warning whole, with nothing to unfold', () => {
    const w = note(short)
    expect(w.find('button').exists()).toBe(false)
    expect(w.find('.us-label-text').text()).toBe(short)
  })
})
