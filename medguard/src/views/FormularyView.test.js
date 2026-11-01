import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

vi.mock('vue-router', () => ({
  RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>' },
}))
vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))

import { api } from '@/util/api'
import { PUBLIC_DISCLAIMER } from '@/config/site'
import FormularyView from './FormularyView.vue'

enableAutoUnmount(afterEach)

// The Formulary page (docs/audit/2026-10-31-formulary-record-spec.md §2), on the shape
// GET /api/public/formulary answers with.
const SEPT = { source: 'pndf', label: 'September 2026', title: 'PNDF Data Release (September 2026)', url: null }
const NOV = {
  source: 'pndf-2022-11', label: 'November 2022',
  title: 'Philippine National Formulary Essential Medicines List, 8th edition (as of November 02, 2022)',
  url: 'https://www.philhealth.gov.ph/partners/providers/pdf/PNF-EML_11022022.pdf',
}
const changes = [
  {
    circular: 'DC 2025-0341', issued: '2025-08-11', url: 'https://hta.dost.gov.ph/dc2025-0341.pdf',
    added: [{ name: 'Pancreatin', drugName: null }, { name: 'Pretomanid', drugName: 'Pretomanid' }],
  },
  {
    circular: 'DC 2023-0169', issued: '2023-04-11', url: 'https://hta.dost.gov.ph/dc2023-0169.pdf',
    added: [{ name: 'Dapagliflozin', drugName: 'Dapagliflozin' }],
  },
]
const name = (n, drugName = null, extra = {}) => ({ name: n, drugName, parts: null, added: null, ...extra })
const latest = {
  edition: 'pndf', editions: [SEPT, NOV], changes,
  names: [
    name('0.9% Sodium Chloride'),
    name('Amoxicillin + Clavulanic Acid (as Potassium)', null, {
      parts: [{ name: 'Amoxicillin', drugName: 'Amoxicillin' }, { name: 'Clavulanic Acid (as Potassium)', drugName: 'Clavulanic acid' }],
    }),
    name('Dapagliflozin', 'Dapagliflozin', { added: '2023-04-11' }),
    name('Losartan (as Potassium)', 'Losartan'),
    name('Pancreatin', null, { added: '2025-08-11' }),
    name('Paracetamol', 'Acetaminophen'),
  ],
}
const older = { ...latest, edition: 'pndf-2022-11', names: [name('Calcium'), name('Paracetamol', 'Acetaminophen')] }

async function show(...answers) {
  for (const a of answers) api.get.mockResolvedValueOnce({ data: a })
  const w = mount(FormularyView, { global: { stubs: { 'v-icon': true } } })
  await flushPromises()
  return w
}
const filter = async (w, q) => { await w.find('input[type="search"]').setValue(q); await flushPromises() }
const shown = (w) => w.findAll('.frm-name').map((r) => r.find('.frm-name-text').text())

beforeEach(() => vi.clearAllMocks())

describe('Formulary page', () => {
  it('asks for the latest edition and lists the editions latest first, each naming its document', async () => {
    const w = await show(latest, older)
    expect(api.get).toHaveBeenCalledWith('/api/public/formulary')
    const buttons = w.findAll('[aria-label="Edition"] button')
    expect(buttons.map((b) => b.text())).toEqual(['September 2026', 'November 2022'])
    expect(buttons[0].attributes('aria-pressed')).toBe('true')
    expect(w.find('.frm-source').text()).toContain('PNDF Data Release (September 2026)')
    expect(w.find('.frm-source a').exists()).toBe(false)
    await buttons[1].trigger('click')
    await flushPromises()
    const doc = w.find(`.frm-source a[href="${NOV.url}"]`)
    expect(doc.text()).toBe(NOV.title)
    expect(doc.attributes('rel')).toBe('noopener noreferrer')
  })

  it('lists the changes newest first, each circular linked in a new tab, its medicines linked when matched', async () => {
    const w = await show(latest)
    expect(w.text()).toContain('Changes since November 2022')
    const items = w.findAll('.frm-change')
    const circulars = items.map((i) => i.find('a[target="_blank"]'))
    expect(circulars.map((a) => a.text())).toEqual(['DOH Department Circular 2025-0341', 'DOH Department Circular 2023-0169'])
    expect(circulars[0].attributes('href')).toBe('https://hta.dost.gov.ph/dc2025-0341.pdf')
    expect(circulars[0].attributes('rel')).toBe('noopener noreferrer')
    expect(items[0].find('.frm-change-head').text()).toBe('DOH Department Circular 2025-0341 · 11 August 2025')
    expect(items[0].find('a[href="/medicines/Pretomanid"]').text()).toBe('Pretomanid')
    expect(items[0].text()).toContain('Pancreatin')
    expect(items[0].find('a[href="/medicines/Pancreatin"]').exists()).toBe(false)
  })

  it("lists every name, a matched one linked to its page and an unmatched one as text, a combination's parts each on its own", async () => {
    const w = await show(latest)
    expect(w.text()).toContain('Names in the September 2026 edition')
    expect(shown(w)).toEqual(latest.names.map((n) => n.name))
    expect(w.find('a[href="/medicines/Acetaminophen"]').text()).toBe('Paracetamol')
    expect(w.findAll('.frm-name')[0].find('a').exists()).toBe(false)
    // By attribute, not selector: jsdom's selectors do not match a "%" in an attribute value.
    const links = (row) => row.findAll('a').map((a) => [a.attributes('href'), a.text()])
    expect(links(w.findAll('.frm-name')[1])).toEqual([
      ['/medicines/Amoxicillin', 'Amoxicillin'],
      ['/medicines/Clavulanic%20acid', 'Clavulanic Acid (as Potassium)'],
    ])
  })

  it('counts the names and narrows them as you type, brackets and percent signs included', async () => {
    const w = await show(latest)
    expect(w.find('.frm-count').text()).toBe('6 names in this edition')
    await filter(w, '0.9%')
    expect(shown(w)).toEqual(['0.9% Sodium Chloride'])
    await filter(w, '(as')
    expect(shown(w)).toEqual(['Amoxicillin + Clavulanic Acid (as Potassium)', 'Losartan (as Potassium)'])
    await filter(w, '+')
    expect(shown(w)).toEqual(['Amoxicillin + Clavulanic Acid (as Potassium)'])
    await filter(w, 'zzz')
    expect(shown(w)).toEqual([])
    expect(w.text()).toContain('No name in this edition matches “zzz”.')
  })

  it('marks a name a circular added', async () => {
    const w = await show(latest)
    const dapa = w.findAll('.frm-name')[2]
    expect(dapa.find('.frm-added').text()).toBe('Added April 2023')
    expect(w.findAll('.frm-name')[5].find('.frm-added').exists()).toBe(false)
  })

  it('picking an edition asks for it, and keeps the changes', async () => {
    const w = await show(latest, older)
    await w.findAll('[aria-label="Edition"] button')[1].trigger('click')
    await flushPromises()
    expect(api.get).toHaveBeenLastCalledWith('/api/public/formulary?edition=pndf-2022-11')
    expect(shown(w)).toEqual(['Calcium', 'Paracetamol'])
    expect(w.find('.frm-count').text()).toBe('2 names in this edition')
    expect(w.findAll('.frm-change')).toHaveLength(2)
    expect(w.text()).toContain('Names in the November 2022 edition')
  })

  it('reads as loading until the answer comes', async () => {
    api.get.mockReturnValueOnce(new Promise(() => {}))
    const w = mount(FormularyView, { global: { stubs: { 'v-icon': true } } })
    await flushPromises()
    expect(w.find('[role="status"]').text()).toBe('Loading…')
  })

  it('says when the formulary could not be looked up, and Try again asks again', async () => {
    api.get.mockRejectedValueOnce(new Error('Network down'))
    const w = mount(FormularyView, { global: { stubs: { 'v-icon': true } } })
    await flushPromises()
    expect(w.find('.error-strip').text()).toContain('MedGuard could not look that up.')
    api.get.mockResolvedValueOnce({ data: latest })
    await w.find('.error-strip button').trigger('click')
    await flushPromises()
    expect(api.get).toHaveBeenLastCalledWith('/api/public/formulary')
    expect(w.find('.error-strip').exists()).toBe(false)
    expect(shown(w)).toHaveLength(6)
  })

  it('while an edition loads, says which and dims the list it is replacing', async () => {
    const w = await show(latest)
    let answer
    api.get.mockReturnValueOnce(new Promise((r) => { answer = r }))
    await w.findAll('[aria-label="Edition"] button')[1].trigger('click')
    await flushPromises()
    expect(w.find('.frm-count').text()).toBe('Loading the November 2022 edition…')
    expect(w.find('.frm-names').classes()).toContain('is-updating')
    expect(shown(w)).toHaveLength(6)
    answer({ data: older })
    await flushPromises()
    expect(w.find('.frm-count').text()).toBe('2 names in this edition')
    expect(w.find('.frm-names').classes()).not.toContain('is-updating')
  })

  it('picking the shown edition while another loads keeps the shown one', async () => {
    const w = await show(latest)
    let late
    api.get.mockReturnValueOnce(new Promise((r) => { late = r }))
    const buttons = w.findAll('[aria-label="Edition"] button')
    await buttons[1].trigger('click')
    api.get.mockResolvedValueOnce({ data: latest })
    await buttons[0].trigger('click')
    await flushPromises()
    late({ data: older })
    await flushPromises()
    expect(api.get).toHaveBeenLastCalledWith('/api/public/formulary?edition=pndf')
    expect(w.text()).toContain('Names in the September 2026 edition')
    expect(shown(w)).toHaveLength(6)
  })

  it('a failed switch keeps the list on screen, and Try again asks for that edition again', async () => {
    const w = await show(latest)
    api.get.mockRejectedValueOnce(new Error('Network down'))
    await w.findAll('[aria-label="Edition"] button')[1].trigger('click')
    await flushPromises()
    expect(w.find('.error-strip').text()).toContain('MedGuard could not look that up.')
    expect(shown(w)).toHaveLength(6)
    expect(w.find('.frm-count').text()).toBe('6 names in this edition')
    api.get.mockResolvedValueOnce({ data: older })
    await w.find('.error-strip button').trigger('click')
    await flushPromises()
    expect(api.get).toHaveBeenLastCalledWith('/api/public/formulary?edition=pndf-2022-11')
    expect(w.find('.error-strip').exists()).toBe(false)
    expect(shown(w)).toEqual(['Calcium', 'Paracetamol'])
  })

  it('a long name wraps at its slash, never inside a word, and reads unchanged; a ratio stays whole', async () => {
    const long = 'Amino Acid Solutions for Immunonutrition/Immunoenhancement'
    const ratio = 'Biphasic Isophane Human Insulin 70/30'
    const w = await show({ ...latest, names: [name(long), name(ratio)] })
    const [row, insulin] = w.findAll('.frm-name-text')
    expect(row.find('wbr').exists()).toBe(true)
    expect(row.text()).toBe(long)
    expect(insulin.find('wbr').exists()).toBe(false)
    expect(insulin.text()).toBe(ratio)
  })

  it('puts the safety note under the heading and what the formulary is, before the editions', async () => {
    const w = await show(latest)
    const before = (a, b) => Boolean(a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING)
    const note = w.find('.page-note')
    expect(note.text()).toContain(PUBLIC_DISCLAIMER)
    expect(before(w.find('.frm-purpose'), note) && before(note, w.find('.frm-tabs'))).toBe(true)
  })

  it('never says removed or discontinued, and carries the public disclaimer', async () => {
    const w = await show(latest, older)
    await w.findAll('[aria-label="Edition"] button')[1].trigger('click')
    await flushPromises()
    expect(w.text()).not.toMatch(/removed|discontinued/i)
    expect(w.text()).toContain(PUBLIC_DISCLAIMER)
  })

  it('says what the formulary is, in DOH\'s words, naming the circular', async () => {
    const w = await show(latest)
    expect(w.find('.frm-purpose').text()).toContain(
      'the mandatory basis for the procurement of drug products by the Department of Health (DOH) and all government entities')
    expect(w.find('.frm-purpose a').text()).toBe('DOH Department Circular 2025-0341')
  })
})
