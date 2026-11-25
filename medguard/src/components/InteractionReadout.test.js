import { afterEach, describe, expect, it } from 'vitest'
import { RouterLinkStub, mount } from '@vue/test-utils'
import InteractionReadout from './InteractionReadout.vue'
import { setPhNames } from '@/util/phNames'

// Vuetify's <v-icon> is the only Vuetify component in here; stub it so these mount
// without the plugin.
const stubs = { 'v-icon': true, RouterLink: RouterLinkStub }

const critical = { drug_1: 'Warfarin', drug_2: 'Aspirin', severity: 'critical', level: 'Major' }
const caution = { drug_1: 'Metformin', drug_2: 'Warfarin', severity: 'caution', level: 'Moderate' }

function readout(props) {
  return mount(InteractionReadout, {
    props: { interactions: [], unresolved: [], duplications: [], ...props },
    global: { stubs },
  })
}

describe('ordering', () => {
  it('puts criticals before cautions whatever order they arrive in', () => {
    // The bug this guards: the patient dashboard sorted rank DESCENDING under a comment
    // saying "Criticals first". rank is 0 = critical, 1 = caution, so descending showed
    // cautions above criticals — the same trap the backend documents for ORDER BY severity,
    // on the one surface a non-clinician reads.
    const w = readout({ interactions: [caution, critical], foldCautions: false })
    const blocks = w.findAllComponents({ name: 'SeverityBlock' })
    expect(blocks).toHaveLength(2)
    expect(blocks[0].props('interaction').severity).toBe('critical')
    expect(blocks[1].props('interaction').severity).toBe('caution')
  })

  it('orders the same way for both tones', () => {
    for (const tone of ['pharmacist', 'patient']) {
      const w = readout({ interactions: [caution, critical], tone })
      const first = w.findAllComponents({ name: 'SeverityBlock' })[0]
      expect(first.props('interaction').severity, tone).toBe('critical')
    }
  })
})

describe('the two negatives stay distinct', () => {
  it('shows no all-clear when a name was never looked up', () => {
    // "Not in the reference data" is not "no known interaction". An all-clear panel
    // beside an unresolved name would contradict it.
    const w = readout({ interactions: [], unresolved: ['Blorbovir'] })
    expect(w.text()).toContain('Blorbovir')
    expect(w.find('.cleared-panel').exists()).toBe(false)
  })

  it('shows the all-clear only when everything resolved', () => {
    const w = readout({ interactions: [], unresolved: [] })
    expect(w.find('.cleared-panel').exists()).toBe(true)
  })

  it('reports unresolved names even when interactions were found', () => {
    // A partial check must not read as a complete one.
    const w = readout({ interactions: [critical], unresolved: ['Blorbovir'] })
    expect(w.find('.unresolved-strip').exists()).toBe(true)
    expect(w.find('.cleared-panel').exists()).toBe(false)
  })
})

describe('wording is a prop, rules are not', () => {
  it('never tells a patient an unresolved name is safe', () => {
    const w = readout({ interactions: [], unresolved: ['Blorbovir'], tone: 'patient' })
    expect(w.text()).toMatch(/does not mean it is safe/i)
  })

  it('uses the pharmacist wording by default and for an unknown tone', () => {
    expect(readout({ unresolved: ['X'] }).text()).toMatch(/not the same as being safe/i)
    expect(readout({ unresolved: ['X'], tone: 'nonsense' }).text()).toMatch(/not the same as being safe/i)
  })
})

describe('duplications', () => {
  const dup = { atc_code: 'M01AE', class_name: 'Propionic acid derivatives', drugs: ['Ibuprofen', 'Naproxen'] }

  it('shows beside findings and carries no severity language', () => {
    const w = readout({ interactions: [critical], duplications: [dup] })
    const panel = w.find('.dup-panel')
    expect(panel.exists()).toBe(true)
    expect(panel.text()).toContain('M01AE')
    expect(panel.text()).not.toMatch(/critical|severity level|dangerous/i)
  })

  it('shows even when there is nothing else to report', () => {
    // It is an independent finding, not a decoration on an interaction result.
    const w = readout({ interactions: [], duplications: [dup] })
    expect(w.find('.dup-panel').exists()).toBe(true)
    expect(w.find('.cleared-panel').exists()).toBe(true)
  })
})

describe('cautions are never hidden behind a fold when they are the only findings', () => {
  it('opens the fold when there is no critical to lead with', () => {
    const w = readout({ interactions: [caution], foldCautions: true })
    expect(w.find('.caution-fold').attributes('open')).toBeDefined()
  })

  it('closes it when criticals are there to be seen first', () => {
    const w = readout({ interactions: [critical, caution], foldCautions: true })
    expect(w.find('.caution-fold').attributes('open')).toBeUndefined()
  })
})

describe('the printed sheet', () => {
  it('carries the disclaimer it was given', () => {
    const w = readout({ interactions: [critical], disclaimer: 'Not advice. Ask a pharmacist.' })
    expect(w.find('.print-disclaimer').text()).toBe('Not advice. Ask a pharmacist.')
  })

  it('states when it was produced and what it came from', () => {
    // A sheet outlives its context; without a date and a source it reads as timeless fact.
    const meta = readout({ interactions: [critical] }).find('.print-meta')
    expect(meta.text()).toMatch(/Produced/)
    expect(meta.text()).toMatch(/DDInter 2\.0/)
  })

  it('is in the DOM rather than aria-hidden, since none of it is decorative', () => {
    const meta = readout({ interactions: [critical] }).find('.print-meta')
    expect(meta.exists()).toBe(true)
    expect(meta.attributes('aria-hidden')).toBeUndefined()
  })
})

describe('the third negative: absence that carries no information', () => {
  // DDInter holds nothing for these drugs, in its files or on its website, so the pair is
  // absent whatever the evidence says. On screen that looks exactly like an all-clear,
  // which is the one thing it must never be read as.
  const gap = [{ drug_1: 'Digoxin', drug_2: 'Amiodarone' }]

  it('suppresses the all-clear panel, as an unresolved name does', () => {
    const w = readout({ interactions: [], unpublished: gap })
    expect(w.find('.cleared-panel').exists()).toBe(false)
    expect(w.text()).toContain('Digoxin')
    expect(w.text()).toContain('Amiodarone')
  })

  it('still shows the all-clear when the source could have published the pair', () => {
    // Otherwise the caveat leaks onto every empty result and stops meaning anything.
    const w = readout({ interactions: [], unpublished: [] })
    expect(w.find('.cleared-panel').exists()).toBe(true)
  })

  it('says DDInter holds nothing for the drugs, in its files or on its website', () => {
    const text = readout({ interactions: [], unpublished: gap }).find('.gap-panel').text()
    expect(text).toMatch(/in its files or on its website/)
  })

  it('never calls the gap compatible, safe, or a severity', () => {
    const text = readout({ interactions: [], unpublished: gap }).text().toLowerCase()
    expect(text).not.toContain('no interactions found')
    expect(text).not.toMatch(/\bcompatible\b/)
    expect(text).not.toMatch(/\bcritical\b|\bcaution\b/)
  })

  it('shows beside real findings rather than replacing them', () => {
    // A regimen can hold both: a genuine critical pair and a pair nothing could check.
    const w = readout({ interactions: [critical], unpublished: gap, foldCautions: false })
    expect(w.findAllComponents({ name: 'SeverityBlock' })).toHaveLength(1)
    expect(w.text()).toContain('Digoxin')
  })

  it('words it for the reader, like every other finding', () => {
    const pharm = readout({ interactions: [], unpublished: gap, tone: 'pharmacist' }).text()
    const pat = readout({ interactions: [], unpublished: gap, tone: 'patient' }).text()
    expect(pharm).not.toBe(pat)
  })
})

describe('the summary bar', () => {
  it('counts ungraded rows apart and names the source once, not on every row', () => {
    const ungraded = { drug_1: 'Aspirin', drug_2: 'Amiodarone', severity: 'caution', level: 'Unknown' }
    const w = readout({ interactions: [critical, caution, ungraded] })
    const bar = w.find('.summary-bar').text()
    expect(bar).toMatch(/1 Critical/)
    expect(bar).toMatch(/1 Caution/)
    expect(bar).toMatch(/1 Not graded/)
    // Once in the summary line, once in the print header; never per row.
    expect(w.text().match(/DDInter 2.0/g)).toHaveLength(2)
  })

  // "Not graded" said nothing until a row was opened (owner, 2026-10-26: amlodipine,
  // losartan and metformin read as three Not graded and no reason why).
  it('says what Not graded means, beside the count, only when there is one', () => {
    const ungraded = { drug_1: 'Aspirin', drug_2: 'Amiodarone', severity: 'caution', level: 'Unknown' }
    const note = (rows) => readout({ interactions: rows }).find('.summary-bar .ungraded-note')
    expect(note([critical, ungraded]).text())
      .toBe('Not graded: DDInter lists an interaction for the pair but gives it no severity grade.')
    expect(note([critical, caution]).exists()).toBe(false)
  })

  // An ungraded pair is not known to be non-critical: DDInter gave it no grade. The fold
  // names what it holds by the badges' own words (owner, 2026-10-26).
  it('never calls an ungraded pair non-critical in the fold', () => {
    const ungraded = { drug_1: 'Aspirin', drug_2: 'Amiodarone', severity: 'caution', level: 'Unknown' }
    const fold = (rows) => readout({ interactions: rows, foldCautions: true }).find('.caution-fold summary').text()
    expect(fold([ungraded])).toBe('▸ 1 Not graded')
    expect(fold([critical, caution, ungraded])).toBe('▸ 1 Caution, 1 Not graded')
    expect(fold([caution])).not.toMatch(/non-critical/)
  })

  it('puts a graded caution above an ungraded one', () => {
    const ungraded = { drug_1: 'Aspirin', drug_2: 'Amiodarone', severity: 'caution', level: 'Unknown' }
    const w = readout({ interactions: [ungraded, caution], foldCautions: false })
    const levels = w.findAllComponents({ name: 'SeverityBlock' }).map((b) => b.props('interaction').level)
    expect(levels).toEqual(['Moderate', 'Unknown'])
  })
})

describe('re-checking', () => {
  it('marks nothing on the first result, then only the pairs a re-check added', async () => {
    const w = readout({ interactions: [critical] })
    expect(w.findAll('.sev-new')).toHaveLength(0)
    await w.setProps({ interactions: [critical, caution] })
    const fresh = w.findAllComponents({ name: 'SeverityBlock' }).filter((b) => b.props('fresh'))
    expect(fresh).toHaveLength(1)
    expect(fresh[0].props('interaction')).toEqual(caution)
  })

  it('keeps the last result on screen, dimmed, and says it is updating', async () => {
    const w = readout({ interactions: [critical], updating: true })
    expect(w.classes()).toContain('is-updating')
    expect(w.findAllComponents({ name: 'SeverityBlock' })).toHaveLength(1)
    expect(w.find('.updating-line').attributes('role')).toBe('status')
    expect(w.find('.updating-line').text()).toBe('Updating…')
    await w.setProps({ updating: false })
    expect(w.find('.updating-line').text()).toBe('')
  })
})

describe('printing', () => {
  it('opens every closed disclosure for the sheet and closes them again after', () => {
    // A closed <details> prints closed: without this the folded cautions, and the classes
    // behind every row, would be missing from the paper with nothing to say so.
    const w = readout({ interactions: [critical, caution], foldCautions: true })
    const closed = () => w.findAll('details').filter((d) => !d.element.open).length
    expect(closed()).toBe(3) // the critical row, the fold, the caution row inside it
    window.dispatchEvent(new Event('beforeprint'))
    expect(closed()).toBe(0)
    window.dispatchEvent(new Event('afterprint'))
    expect(closed()).toBe(3)
    w.unmount()
  })
})

describe('the names the medicines were picked by', () => {
  // A3: a reader who picked "Aspirin" must not find it renamed "Acetylsalicylic acid" in the
  // answer. The reference name still shows, beneath, so nothing is hidden.
  const labels = { 'Acetylsalicylic acid': 'Aspirin' }

  it('passes them to every row', () => {
    const w = readout({ interactions: [{ ...critical, drug_2: 'Acetylsalicylic acid' }], labels })
    expect(w.findComponent({ name: 'SeverityBlock' }).props('labels')).toEqual(labels)
  })

  it('uses them in the not-checkable and same-class panels', () => {
    const w = readout({
      unpublished: [{ drug_1: 'Digoxin', drug_2: 'Acetylsalicylic acid' }],
      duplications: [{ atc_code: 'B01AC', class_name: 'Platelet aggregation inhibitors', drugs: ['Acetylsalicylic acid', 'Clopidogrel'] }],
      labels,
    })
    expect(w.find('.gap-panel').text()).toContain('Digoxin + Aspirin')
    expect(w.find('.dup-panel').text()).toContain('Aspirin + Clopidogrel')
  })
})

// The spec's worked example (combination-products spec §5.2), with DDInter's real answers:
// Biogesic is acetaminophen, Neozep acetaminophen + chlorphenamine + phenylephrine, Medicol
// ibuprofen. The three graded pairs are all Unknown; phenylephrine has no row at all.
// Every drug a finding names opens its page (spec §6 item 3): the same-ingredient strip and
// the panels, under the name the reader picked it by.
// A combination checked on its own: its ingredients, not "these 1 medicines".
describe('one combination on its own', () => {
  const alaxan = [{ name: 'Alaxan', kind: 'product', productId: 4, ingredients: ['Acetaminophen', 'Ibuprofen'] }]

  it('says what was checked when nothing came back, in each tone', () => {
    const pharm = readout({ entries: alaxan, subjectCount: 1, tone: 'pharmacist' })
    expect(pharm.find('.cleared-sub').text()).toBe('No recorded interaction between its 2 ingredients in the reference data. As DDInter puts it, "the absence of an interaction does not necessarily mean no interactions exist."')
    const pat = readout({ entries: alaxan, subjectCount: 1, tone: 'patient' })
    expect(pat.find('.cleared-sub').text()).toContain('No interaction is recorded between the ingredients of this medicine.')
  })

  it('counts one medicine as one on the printed sheet', () => {
    expect(readout({ entries: alaxan, subjectCount: 1 }).find('.print-meta').text()).toMatch(/, 1 medicine(?!s)/)
    expect(readout({ subjectCount: 3 }).find('.print-meta').text()).toContain(', 3 medicines')
  })
})

describe('links to the medicine pages', () => {
  const hrefs = (wrapper) => wrapper.findAllComponents(RouterLinkStub).map((l) => [l.text(), l.props('to')])

  it("links the same-ingredient strip's drug, and not the products it names", () => {
    const w = readout({ sameIngredient: [{ drug: 'Acetaminophen', entries: ['Biogesic', 'Neozep'] }], labels: { Acetaminophen: 'Paracetamol' } })
    expect(hrefs(w.find('.same-strip'))).toEqual([['Paracetamol', '/medicines/Acetaminophen']])
    expect(w.find('.same-strip').text()).toBe('Paracetamol is in Biogesic and Neozep.')
  })

  it('links both drugs of a pair no lookup could reach, and of a shared class', () => {
    const w = readout({
      unpublished: [{ drug_1: 'Digoxin', drug_2: 'Acetylsalicylic acid' }],
      duplications: [{ atc_code: 'B01AC', class_name: 'Platelet aggregation inhibitors', drugs: ['Acetylsalicylic acid', 'Clopidogrel'] }],
      labels: { 'Acetylsalicylic acid': 'Aspirin' },
    })
    expect(hrefs(w.find('.gap-panel'))).toEqual([['Digoxin', '/medicines/Digoxin'], ['Aspirin', '/medicines/Acetylsalicylic%20acid']])
    expect(hrefs(w.find('.dup-panel'))).toEqual([['Aspirin', '/medicines/Acetylsalicylic%20acid'], ['Clopidogrel', '/medicines/Clopidogrel']])
    expect(w.find('.gap-panel').text()).toContain('Digoxin + Aspirin')
  })

  // A check's page is not kept when it is left: every link out of it opens a new tab.
  it('opens every medicine link in a new tab, so the check stays', () => {
    const w = readout({
      sameIngredient: [{ drug: 'Acetaminophen', entries: ['Biogesic', 'Neozep'] }],
      unpublished: [{ drug_1: 'Digoxin', drug_2: 'Acetylsalicylic acid' }],
      duplications: [{ atc_code: 'B01AC', class_name: 'Platelet aggregation inhibitors', drugs: ['Acetylsalicylic acid', 'Clopidogrel'] }],
    })
    const links = w.findAllComponents(RouterLinkStub)
    expect(links.length).toBe(5)
    expect(links.every((l) => l.attributes('target') === '_blank' && l.attributes('rel') === 'noopener')).toBe(true)
  })

  it("links a pair inside one product that has no row, and a route entry opens its base's section", () => {
    const entries = [{ name: 'Neozep', kind: 'product', productId: 2, ingredients: ['Chlorpheniramine', 'Phenylephrine (nasal)'] }]
    const w = readout({ entries, subjectCount: 2, interactions: [] })
    expect(hrefs(w.find('.inside-fold .panel-row'))).toEqual([
      ['Chlorpheniramine', '/medicines/Chlorpheniramine'], ['Phenylephrine (nasal)', '/medicines/Phenylephrine%20(nasal)'],
    ])
  })
})

describe('products: Biogesic, Neozep and Medicol', () => {
  const entries = [
    { name: 'Biogesic', kind: 'product', productId: 1, ingredients: ['Acetaminophen'] },
    { name: 'Neozep', kind: 'product', productId: 2, ingredients: ['Acetaminophen', 'Chlorpheniramine', 'Phenylephrine'] },
    { name: 'Medicol', kind: 'product', productId: 3, ingredients: ['Ibuprofen'] },
  ]
  const ungraded = { severity: 'caution', level: 'Unknown' }
  const interactions = [
    { drug_1: 'Acetaminophen', drug_2: 'Chlorpheniramine', ...ungraded, between: [['Biogesic', 'Neozep']], inside: ['Neozep'] },
    { drug_1: 'Acetaminophen', drug_2: 'Ibuprofen', ...ungraded, between: [['Biogesic', 'Medicol'], ['Medicol', 'Neozep']], inside: [] },
    { drug_1: 'Chlorpheniramine', drug_2: 'Ibuprofen', ...ungraded, between: [['Medicol', 'Neozep']], inside: [] },
  ]
  const sameIngredient = [{ drug: 'Acetaminophen', entries: ['Biogesic', 'Neozep'] }]
  const checked = (over = {}) =>
    readout({ interactions, sameIngredient, entries, subjectCount: 3, foldCautions: false, ...over })
  const pairsIn = (w) => w.findAllComponents({ name: 'SeverityBlock' }).map((b) => b.find('.sev-pair-names').text())

  it('says first that one ingredient is in two of the products', () => {
    const w = checked()
    expect(w.find('.same-strip').text()).toBe('Acetaminophen is in Biogesic and Neozep.')
    // Before the interactions, and in no severity colour or badge.
    const html = w.html()
    expect(html.indexOf('same-strip')).toBeLessThan(html.indexOf('summary-bar'))
    expect(w.find('.same-strip .sev-badge').exists()).toBe(false)
  })

  it('lists each ingredient pair once, with the products that bring it together', () => {
    const w = checked()
    expect(w.text()).toContain('Biogesic + Neozep; also inside Neozep')
    expect(w.find('.summary-bar').text()).toMatch(/3 interactions found/)
  })

  it('keeps a pair only one product holds in its own fold, never among the findings', () => {
    const w = checked()
    const fold = w.find('.inside-fold')
    expect(fold.find('summary').text()).toContain('Only inside one combination')
    expect(fold.text()).toContain('Neozep')
    // No DDInter row: no known interaction, in the outlined form.
    expect(fold.text()).toContain('Chlorpheniramine + Phenylephrine')
    expect(fold.find('.sev-badge--ok').exists()).toBe(true)
    expect(pairsIn(w).join(' ')).not.toMatch(/Phenylephrine/)
  })

  it('puts a row the maker combined in the fold, with its own severity, and does not count it', () => {
    const alaxan = { name: 'Alaxan', kind: 'product', productId: 4, ingredients: ['Acetaminophen', 'Ibuprofen'] }
    const w = readout({
      entries: [alaxan, { name: 'Losartan', kind: 'drug', productId: null, ingredients: ['Losartan'] }],
      interactions: [{ drug_1: 'Acetaminophen', drug_2: 'Ibuprofen', ...ungraded, between: [], inside: ['Alaxan'] }],
      subjectCount: 2,
    })
    expect(w.find('.summary-bar').exists()).toBe(false)
    const fold = w.find('.inside-fold')
    expect(fold.find('.sev-pair-names').text()).toBe('Acetaminophen + Ibuprofen')
    expect(fold.text()).toContain('Not graded')
    // Nothing else leads, so the fold is open; and something came back, so no all-clear.
    expect(fold.attributes('open')).toBeDefined()
    expect(w.find('.cleared-panel').exists()).toBe(false)
  })

  it('shows a pair inside one product that no lookup could reach as not checkable, in the fold', () => {
    const w = readout({
      entries: [
        { name: 'Combo', kind: 'product', productId: 5, ingredients: ['Amiodarone', 'Digoxin'] },
        { name: 'Warfarin', kind: 'drug', productId: null, ingredients: ['Warfarin'] },
      ],
      unpublished: [{ drug_1: 'Digoxin', drug_2: 'Amiodarone', between: [], inside: ['Combo'] }],
    })
    expect(w.find('.inside-fold .sev-badge--gap').exists()).toBe(true)
    expect(w.find('.gap-panel').exists()).toBe(false)
    expect(w.find('.cleared-panel').exists()).toBe(false)
  })

  it('never shows the all-clear beside one ingredient taken twice', () => {
    const w = readout({
      entries: [entries[0], { name: 'Panadol', kind: 'product', productId: 6, ingredients: ['Acetaminophen'] }],
      sameIngredient: [{ drug: 'Acetaminophen', entries: ['Biogesic', 'Panadol'] }],
    })
    expect(w.find('.same-strip').text()).toBe('Acetaminophen is in Biogesic and Panadol.')
    expect(w.find('.cleared-panel').exists()).toBe(false)
  })

  it('says "also in" when the ingredient was entered on its own as well', () => {
    const w = readout({
      entries: [entries[1], { name: 'Acetaminophen', kind: 'drug', productId: null, ingredients: ['Acetaminophen'] }],
      sameIngredient: [{ drug: 'Acetaminophen', entries: ['Acetaminophen', 'Neozep'] }],
      labels: { Acetaminophen: 'Paracetamol' },
    })
    expect(w.find('.same-strip').text()).toBe('Paracetamol is also in Neozep.')
  })

  it('reports a name that matches several products as not checked, and shows no all-clear', () => {
    const w = readout({ ambiguous: [{ name: 'Excedrin', candidates: [] }] })
    const strip = w.find('.ambiguous-strip')
    expect(strip.classes()).toContain('warn-strip')
    expect(strip.text()).toContain('Excedrin')
    expect(strip.text()).toMatch(/several products/)
    expect(w.find('.cleared-panel').exists()).toBe(false)
  })
})

// A medicine nobody typed, such as the paracetamol inside Biogesic, reads by its Philippine name.
describe('Philippine names', () => {
  afterEach(() => setPhNames({}))

  it('titles the same-ingredient strip by it, and still links by DDInter\'s name', () => {
    setPhNames({ Acetaminophen: 'Paracetamol' })
    const w = readout({ sameIngredient: [{ drug: 'Acetaminophen', entries: ['Biogesic', 'Neozep'] }] })
    expect(w.find('.same-strip').text()).toBe('Paracetamol is in Biogesic and Neozep.')
    expect(w.find('.same-strip').findComponent(RouterLinkStub).props('to')).toBe('/medicines/Acetaminophen')
  })

  it('lets the name the reader picked it by win', () => {
    setPhNames({ Acetaminophen: 'Paracetamol' })
    const w = readout({
      sameIngredient: [{ drug: 'Acetaminophen', entries: ['Biogesic', 'Neozep'] }],
      labels: { Acetaminophen: 'Acetaminophen' },
    })
    expect(w.find('.same-strip').text()).toBe('Acetaminophen is in Biogesic and Neozep.')
  })

  it('uses it on a pair only inside one combination that has no row', () => {
    setPhNames({ Acetaminophen: 'Paracetamol' })
    const w = readout({
      entries: [{ name: 'Neozep', kind: 'product', productId: 1, ingredients: ['Acetaminophen', 'Phenylephrine'] }],
    })
    expect(w.find('.inside-group .panel-drugs').text()).toBe('Paracetamol + Phenylephrine')
  })
})
