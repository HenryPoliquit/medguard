import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PrivacyView from './PrivacyView.vue'

// The notice must say what a professional application keeps, including the email
// fingerprint that outlives a deleted account (professional-access spec §10).
describe('Privacy notice', () => {
  const text = () => mount(PrivacyView, { global: { stubs: { 'router-link': true, RouterLink: true, 'v-icon': true } } }).text()

  // Owner, 2026-11-03: say that MedGuard gives no advice, not that none is generated.
  it('says MedGuard does not give medical advice', () => {
    expect(text()).toContain('MedGuard does not give medical advice.')
    expect(text()).not.toMatch(/generated/i)
  })

  // Owner, 2026-11-03: for transparency. Nothing is kept here, but the question does leave MedGuard.
  it("says a chat question goes to Google's model to be answered", () => {
    expect(text()).toContain("Each question is sent to Google's Gemini model to be answered.")
  })

  // Owner, 2026-11-04: a follow-up sends the earlier turns again, so the notice has to say so.
  it('says a follow-up goes with the earlier turns of its conversation', () => {
    expect(text()).toContain('A follow-up is sent with up to three earlier questions and answers from that conversation, so it can be understood.')
  })

  it('says what an application for professional access keeps', () => {
    expect(text()).toContain('the name, PRC licence number, profession and workplace you give')
  })

  // A sent photo can show a dispensed box, so the notice says how long it is kept and what is kept of it.
  it('says what a box photo sent for review keeps, and when it is deleted', () => {
    const said = text()
    expect(said).toContain('If a professional sends a photo of a box, MedGuard keeps it until it has been reviewed, and deletes it if it is not used.')
    expect(said).toContain('It keeps which account sent it, the date and the decision, and the reason if one was given.')
    expect(said).toContain('A photo that is in use shows no name, and stays on the site if that account is deleted.')
    expect(said).toContain('A photo still waiting is deleted with the account.')
    expect(said).toContain('A sender can withdraw a photo that is still waiting, on their Account page, and it is deleted at once.')
    expect(said).toContain("If a professional's access ends, the photos they sent that are still waiting are deleted too.")
  })

  // app_users keeps created_at and last_seen_at, and the review queue shows who sent a photo.
  it('says what else is kept: account dates, who sent a waiting photo, and backups', () => {
    const said = text()
    expect(said).toContain('when it was created and last used')
    expect(said).toContain("While it waits, the administrator sees the sender's name, profession and licence number beside it.")
    expect(said).toContain('The one copy that outlives a deletion is a backup of the database')
    expect(said).not.toContain('no hidden copies')
  })

  it('says a refused email is kept only as a one-way fingerprint, and why', () => {
    expect(text()).toContain('a one-way fingerprint of the email address (never the address itself)')
  })
})
