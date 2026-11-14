import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import FaqView from './FaqView.vue'
import routes from '@/router/index.js?raw'
import sitemap from '../../public/sitemap.xml?raw'
import { footerLinks } from '@/config/site'

// Owner, 2026-11-04. A public page, so these hold it to the rules every public page keeps, and to
// the one question that started it.
const view = () => mount(FaqView, {
  global: {
    stubs: {
      RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
      'v-icon': true,
    },
  },
})

describe('FAQ', () => {
  it('can be reached: a route, the footer and the sitemap', () => {
    expect(routes).toContain("path: '/faq'")
    expect(footerLinks[0].links).toContainEqual({ label: 'FAQ', to: '/faq' })
    expect(sitemap).toContain('/faq</loc>')
  })

  it('has one title, and a contents link to every section', () => {
    const w = view()
    expect(w.findAll('h1')).toHaveLength(1)
    const sections = w.findAll('.prose h2').map((h) => h.attributes('id'))
    expect(sections.length).toBeGreaterThan(0)
    expect(w.findAll('.page-contents a').map((a) => a.attributes('href'))).toEqual(sections.map((id) => `#${id}`))
  })

  it('says a box photo is an example and says nothing about the medicine', () => {
    const text = view().text()
    expect(text).toContain('Why do some boxes have a photo?')
    expect(text).toContain('says nothing about how good or common a medicine is')
    expect(text).toContain('read its label')
  })

  it('says who can send a photo of a box, and that each is reviewed first', () => {
    const text = view().text()
    expect(text).toContain('Can I send a photo of a box?')
    expect(text).toContain('Only a doctor, nurse or pharmacist whose application for professional access the administrator approved can send one')
    expect(text).toContain('Each photo is reviewed before it appears, and one that is not used is deleted.')
    expect(text).toContain('You can withdraw a photo you sent from your Account page while it is still waiting, and it is deleted at once.')
  })

  it('says why the chat will not name a medicine for a fever, and sends the reader to someone who can', () => {
    const text = view().text()
    expect(text).toContain('MedGuard does not record what medicines are used for, and it does not choose between them.')
    expect(text).toContain('For which medicine suits you, ask your pharmacist or doctor.')
  })

  it('says MedGuard gives no medical advice, in the words Privacy uses', () => {
    expect(view().text()).toContain('MedGuard does not give medical advice.')
    expect(view().text()).not.toMatch(/generated/i)
  })

  it('says what leaves MedGuard when a question is asked, and to leave out names', () => {
    const text = view().text()
    expect(text).toContain('sent to Google’s Gemini model to be answered')
    expect(text).toContain('up to three earlier questions and answers')
    expect(text).toContain('leave out anyone’s name')
  })

  it('never says registered of the US, and keeps it to sold there', () => {
    const text = view().text()
    expect(text).toContain('The US list records products sold, so MedGuard says “sold” there.')
    expect(text).not.toMatch(/registered in (the )?(US|United States)/i)
  })

  it('marks a boxed warning as the US label and says not to act on it alone', () => {
    const text = view().text()
    expect(text).toContain('Philippine and Singapore labels may differ')
    expect(text).toContain('Do not stop or change a medicine because of it.')
  })

  it('keeps the negatives apart, and calls none of them safe', () => {
    const text = view().text()
    expect(text).toContain('MedGuard does not know the name, so nothing was checked')
    expect(text).toContain('DDInter holds nothing on these medicines, so no check was possible')
    expect(text).toContain('Neither one says a combination is safe.')
  })

  it('never says discontinued or removed, and names no interacting pair', () => {
    const text = view().text()
    expect(text).not.toMatch(/discontinued|delisted|removed from/i)
    expect(text).not.toMatch(/warfarin|aspirin/i)
  })
})

// Owner, 2026-11-04: a phone folds each answer under its question.
describe('FAQ on a phone', () => {
  afterEach(() => { delete window.matchMedia })

  it('folds every answer, opens the first, and loses no question or word', () => {
    const wide = view()
    const questions = wide.findAll('.prose h3').map((h) => h.text())
    const words = wide.find('.prose').text()
    window.matchMedia = () => ({ matches: true })
    const w = view()
    const folds = w.findAll('.prose details')
    expect(folds.map((d) => d.find('h3').text())).toEqual(questions)
    expect(folds.filter((d) => d.attributes('open') !== undefined)).toHaveLength(1)
    expect(folds[0].attributes('open')).toBeDefined()
    expect(w.find('.prose').text().replace(/\s+/g, '')).toBe(words.replace(/\s+/g, ''))
  })
})
