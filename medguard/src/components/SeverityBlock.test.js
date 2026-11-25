import { afterEach, describe, expect, it } from 'vitest'
import { RouterLinkStub, mount } from '@vue/test-utils'
import SeverityBlock from './SeverityBlock.vue'
import { setPhNames } from '@/util/phNames'

const base = { drug_1: 'Warfarin', drug_2: 'Aspirin', severity: 'critical', level: 'Major' }
const row = (over = {}, props = {}) => mount(SeverityBlock, {
  props: { interaction: { ...base, ...over }, ...props },
  global: { stubs: { 'v-icon': true, RouterLink: RouterLinkStub } },
})

describe('compact interaction row', () => {
  it('shows badge, pair and DDInter level on one line', () => {
    const head = row().find('summary').text()
    expect(head).toContain('Critical')
    expect(head).toContain('Warfarin + Aspirin')
    expect(head).toContain('Major')
  })

  it('reads an ungraded DDInter row as not graded, in the dashed form', () => {
    const w = row({ severity: 'caution', level: 'Unknown' })
    expect(w.find('summary').text()).toContain('Not graded')
    expect(w.find('.sev-badge').classes()).toContain('sev-badge--ungraded')
    // DDInter's own word for it, "Unknown", beside the badge would say it twice, in two ways.
    expect(w.find('summary').text()).not.toContain('Unknown')
  })

  // Each medicine in a finding opens its page (spec §6 item 3): by DDInter's name, which the
  // page canonicalises (a route entry opens its base's section), under the name it was picked by.
  // The row's own line is the control that opens it, so it holds no links (review, 2026-10-27:
  // links inside a <summary> are interactive content inside a button, and clicking a name to
  // open the row navigated away instead). The opened row links each medicine, in a new tab, so
  // the check behind it is never lost.
  it("links each medicine to its page from the opened row, by DDInter's name, in a new tab", () => {
    const w = row({
      drug_1: 'Diclofenac (topical)', drug_2: 'Warfarin',
      class_atc_1: 'M02AA', class_name_1: 'Antiinflammatory preparations, non-steroids for topical use',
      class_atc_2: 'B01AA', class_name_2: 'Vitamin K antagonists',
    })
    expect(w.find('summary').findAllComponents(RouterLinkStub)).toHaveLength(0)
    const links = w.find('.class-list').findAllComponents(RouterLinkStub)
    expect(links.map((l) => [l.text(), l.props('to'), l.attributes('target'), l.attributes('rel')])).toEqual([
      ['Diclofenac (topical)', '/medicines/Diclofenac%20(topical)', '_blank', 'noopener'],
      ['Warfarin', '/medicines/Warfarin', '_blank', 'noopener'],
    ])
  })

  it('keeps the name it was picked by as the link text', () => {
    const w = row({ drug_1: 'Acetylsalicylic acid', drug_2: 'Warfarin' }, { labels: { 'Acetylsalicylic acid': 'Aspirin' } })
    const links = w.find('.class-list').findAllComponents(RouterLinkStub)
    expect(links.map((l) => [l.text(), l.props('to')])).toEqual([
      ['Aspirin', '/medicines/Acetylsalicylic%20acid'], ['Warfarin', '/medicines/Warfarin'],
    ])
    expect(w.find('.sev-pair-ref').text()).toBe('Acetylsalicylic acid + Warfarin')
  })

  it("names DDInter's mechanism in DDInter's words, and nothing when it gives none", () => {
    expect(row({ mechanism: 'metabolism;synergistic_effect' }).find('.sev-mechanism').text())
      .toBe('Mechanism (DDInter): Metabolism, Synergy')
    expect(row().find('.sev-mechanism').exists()).toBe(false)
    expect(row({ mechanism: null }).find('.sev-mechanism').exists()).toBe(false)
  })

  it('links both medicines even when neither has a class on file', () => {
    const w = row()
    expect(w.findAll('.class-list dd').map((d) => d.text())).toEqual(['No class on file', 'No class on file'])
    expect(w.find('.class-list').findAllComponents(RouterLinkStub)).toHaveLength(2)
  })

  it('marks a pair the last re-check added, and only then', () => {
    expect(row().find('.sev-new').exists()).toBe(false)
    const fresh = row({}, { fresh: true })
    expect(fresh.find('.sev-new').text()).toBe('New')
    expect(fresh.classes()).toContain('is-fresh')
  })

  it('headlines the names the medicines were picked by, with the reference names beneath', () => {
    const w = row(
      { drug_1: 'Acetylsalicylic acid', drug_2: 'Warfarin', class_atc_1: 'B01AC', class_name_1: 'Platelet aggregation inhibitors' },
      { labels: { 'Acetylsalicylic acid': 'Aspirin' } },
    )
    expect(w.find('.sev-pair-names').text()).toBe('Aspirin + Warfarin')
    expect(w.find('.sev-pair-ref').text()).toBe('Acetylsalicylic acid + Warfarin')
    expect(w.find('.class-list dt').text()).toBe('Aspirin')
    expect(w.find('.class-list dd').text()).toBe('Platelet aggregation inhibitors B01AC')
  })

  it('adds no second line when every name is already the reference name', () => {
    expect(row().find('.sev-pair-names').text()).toBe('Warfarin + Aspirin')
    expect(row().find('.sev-pair-ref').exists()).toBe(false)
  })

  it('names the products that bring the pair together, and the one holding it too', () => {
    const w = row({
      drug_1: 'Acetaminophen', drug_2: 'Chlorpheniramine', severity: 'caution', level: 'Unknown',
      between: [['Biogesic', 'Neozep']], inside: ['Neozep'],
    })
    expect(w.find('.sev-pair-via').text()).toBe('Biogesic + Neozep; also inside Neozep')
  })

  it('lists every pair of products that brings it together', () => {
    const w = row({
      drug_1: 'Acetaminophen', drug_2: 'Ibuprofen', severity: 'caution', level: 'Unknown',
      between: [['Biogesic', 'Medicol'], ['Medicol', 'Neozep']], inside: [],
    })
    expect(w.find('.sev-pair-via').text()).toBe('Biogesic + Medicol; Medicol + Neozep')
  })

  it('adds no products line for two medicines entered as themselves', () => {
    // The line would only repeat the pair.
    const w = row({ between: [['Aspirin', 'Warfarin']], inside: [] })
    expect(w.find('.sev-pair-via').exists()).toBe(false)
  })

  it('keeps the classes and the note behind the disclosure', () => {
    const w = row({ class_atc_1: 'B01AA', class_name_1: 'Vitamin K antagonists' })
    expect(w.find('summary').text()).not.toContain('Vitamin K antagonists')
    expect(w.find('.sev-row-body').text()).toContain('Vitamin K antagonists')
  })
})

describe('Philippine names', () => {
  afterEach(() => setPhNames({}))

  it("heads the pair by them, with DDInter's pair beneath and the links on DDInter's names", () => {
    setPhNames({ Acetaminophen: 'Paracetamol' })
    const w = row({ drug_1: 'Acetaminophen', drug_2: 'Warfarin' })
    expect(w.find('summary').text()).toContain('Paracetamol + Warfarin')
    expect(w.find('.sev-pair-ref').text()).toBe('Acetaminophen + Warfarin')
    const links = w.find('.class-list').findAllComponents(RouterLinkStub)
    expect(links.map((l) => [l.text(), l.props('to')])).toEqual([
      ['Paracetamol', '/medicines/Acetaminophen'], ['Warfarin', '/medicines/Warfarin'],
    ])
  })

  it('names a drug entered as itself by them in the line of what brought the pair together', () => {
    setPhNames({ Acetaminophen: 'Paracetamol' })
    const w = row({ drug_1: 'Acetaminophen', drug_2: 'Warfarin', between: [['Acetaminophen', 'Warfarin'], ['Biogesic', 'Warfarin']] })
    expect(w.text()).toContain('Paracetamol + Warfarin; Biogesic + Warfarin')
  })

  it('lets the name the reader picked it by win', () => {
    setPhNames({ Acetaminophen: 'Paracetamol' })
    const w = row({ drug_1: 'Acetaminophen', drug_2: 'Warfarin' }, { labels: { Acetaminophen: 'Tylenol' } })
    expect(w.find('summary').text()).toContain('Tylenol + Warfarin')
  })
})
