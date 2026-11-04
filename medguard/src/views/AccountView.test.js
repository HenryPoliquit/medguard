import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'

const { stores } = vi.hoisted(() => ({ stores: {} }))
vi.mock('@/stores/store', () => ({
  useAuthStore: () => stores.auth,
  useMedicationsStore: () => stores.meds,
}))
const { push } = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push }),
  RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
}))
vi.mock('@/util/firebase', () => ({ POPUP_CANCELLED: new Set() }))

import AccountView from './AccountView.vue'

const field = {
  inheritAttrs: false,
  props: ['modelValue', 'errorMessages'],
  emits: ['update:modelValue'],
  template: `<div>
    <input v-bind="$attrs" :value="modelValue" @input="$emit('update:modelValue', $event.target.value)">
    <p v-if="errorMessages" class="field-said">{{ errorMessages }}</p>
  </div>`,
}
const stubs = {
  'v-btn': { template: '<button @click="$emit(\'click\')"><slot /></button>', emits: ['click'] },
  'v-text-field': field,
  'v-dialog': true,
}

beforeEach(() => {
  stores.auth = reactive({
    user: { email: 'ana@example.com' }, isPharmacist: false,
    pharmacistStatus: null, decisionReason: null, isPasswordAccount: true,
    applyForPharmacist: vi.fn(async () => 'pending'),
  })
  stores.meds = { clear: vi.fn() }
})

const mountPage = async () => {
  const w = mount(AccountView, { global: { stubs } })
  await flushPromises()
  return w
}

describe('Applying for professional access', () => {
  it('sets the account out as facts, label and value', async () => {
    const w = await mountPage()
    expect(w.find('.facts').exists()).toBe(true)
    expect(w.findAll('.facts > div > dt').map((d) => d.text())).toContain('Professional access')
    expect(w.findAll('.facts > div > dt').map((d) => d.text())).toContain('Delete your account')
    expect(w.find('.facts .delete-trigger').exists()).toBe(true)
  })

  it('asks doctors, nurses and pharmacists, and offers exactly those three', async () => {
    const w = await mountPage()
    expect(w.find('.access-block').text()).toMatch(/doctor, nurse or pharmacist/i)
    await w.find('.access-block button').trigger('click')
    const options = w.findAll('#apply-profession option').map((o) => o.element.value).filter(Boolean)
    expect(options).toEqual(['doctor', 'nurse', 'pharmacist'])
    expect(w.text()).toContain('Name, exactly as on your PRC licence')
  })

  it('sends the profession with the application', async () => {
    const w = await mountPage()
    await w.find('.access-block button').trigger('click')
    await w.find('#apply-profession').setValue('nurse')
    const inputs = w.findAll('.access-block input')
    await inputs[0].setValue('Ana Reyes')
    await inputs[1].setValue('0123456')
    await w.findAll('.access-block button').find((b) => b.text() === 'Submit').trigger('click')
    await flushPromises()
    expect(stores.auth.applyForPharmacist).toHaveBeenCalledWith(
      expect.objectContaining({ profession: 'nurse', fullName: 'Ana Reyes', licenceNo: '0123456' }))
  })

  // Owner, 2026-11-02: a button left grey says nothing about what it is waiting for.
  it('can be pressed before it is filled in, says what is missing, and sends nothing', async () => {
    const w = await mountPage()
    await w.find('.access-block button').trigger('click')
    const submit = w.findAll('.access-block button').find((b) => b.text() === 'Submit')
    expect(submit.attributes('disabled')).toBeUndefined()
    await submit.trigger('click')
    await flushPromises()
    expect(w.findAll('.field-said').map((p) => p.text())).toEqual(['Enter your name as it is on your licence.', 'Enter your PRC licence number.'])
    expect(w.find('.field-error').text()).toBe('Choose your profession.')
    expect(w.find('#apply-profession').attributes('aria-invalid')).toBe('true')
    expect(stores.auth.applyForPharmacist).not.toHaveBeenCalled()
  })

  it('takes each message away as its field is filled, and never asks for the workplace', async () => {
    const w = await mountPage()
    await w.find('.access-block button').trigger('click')
    await w.findAll('.access-block button').find((b) => b.text() === 'Submit').trigger('click')
    await w.find('#apply-profession').setValue('nurse')
    await w.find('#apply-name').setValue('Ana Reyes')
    expect(w.find('.field-error').exists()).toBe(false)
    expect(w.find('#apply-profession').attributes('aria-invalid')).toBeUndefined()
    expect(w.findAll('.field-said').map((p) => p.text())).toEqual(['Enter your PRC licence number.'])
  })

  it('counts a licence number of only spaces as missing', async () => {
    const w = await mountPage()
    await w.find('.access-block button').trigger('click')
    await w.find('#apply-profession').setValue('nurse')
    await w.find('#apply-name').setValue('Ana Reyes')
    await w.find('#apply-licence').setValue('   ')
    await w.findAll('.access-block button').find((b) => b.text() === 'Submit').trigger('click')
    await flushPromises()
    expect(stores.auth.applyForPharmacist).not.toHaveBeenCalled()
    expect(w.findAll('.field-said').map((p) => p.text())).toEqual(['Enter your PRC licence number.'])
  })

  it('says an application failed in the words every page uses, keeping a reason the API gave', async () => {
    const submit = async (error) => {
      stores.auth.applyForPharmacist = vi.fn(async () => { throw error })
      const w = await mountPage()
      await w.find('.access-block button').trigger('click')
      await w.find('#apply-profession').setValue('nurse')
      const inputs = w.findAll('.access-block input')
      await inputs[0].setValue('Ana Reyes')
      await inputs[1].setValue('0012345')
      await w.findAll('.access-block button').find((b) => b.text() === 'Submit').trigger('click')
      await flushPromises()
      return w.find('.access-block .error-strip').text()
    }
    expect(await submit(Object.assign(new Error('Failed to fetch'), { kind: 'offline' }))).toContain("You're offline")
    expect(await submit(Object.assign(new Error('That licence is already on file.'), { status: 400, kind: 'invalid' }))).toBe('That licence is already on file.')
  })

  it('tells a rejected applicant, with the reason, and lets them apply again', async () => {
    stores.auth.pharmacistStatus = 'rejected'
    stores.auth.decisionReason = 'Licence number not on the PRC register'
    const w = await mountPage()
    const card = w.find('.access-block')
    expect(card.text()).toContain('was not approved')
    expect(card.text()).toContain('Licence number not on the PRC register')
    expect(card.findAll('button').some((b) => b.text().includes('Apply again'))).toBe(true)
  })

  it('tells an approved professional they have access, and never offers to apply', async () => {
    stores.auth.isPharmacist = true
    stores.auth.pharmacistStatus = 'approved'
    const w = await mountPage()
    expect(w.find('.access-block').text()).toContain('You have professional access')
    expect(w.find('.access-block').text()).not.toMatch(/apply/i)
  })

  it('names the profession, and leaves it out for access by work-email domain', async () => {
    stores.auth.isPharmacist = true
    stores.auth.profession = 'nurse'
    expect((await mountPage()).find('.access-block').text()).toContain('You have professional access as a nurse:')
    stores.auth.profession = null
    expect((await mountPage()).find('.access-block').text()).toContain('You have professional access:')
  })

  it('speaks of professional access, not pharmacist access', async () => {
    const w = await mountPage()
    expect(w.find('.access-block dt').text()).toBe('Professional access')
  })
})

describe('Deleting the account', () => {
  // The page is kept alive, so a dialog left open after the delete followed the reader home.
  it('closes the confirmation once everything is deleted', async () => {
    stores.auth.deleteAccount = vi.fn(async () => {})
    const dialog = { props: ['modelValue'], template: '<div v-if="modelValue" class="dialog"><slot /></div>' }
    const w = mount(AccountView, { global: { stubs: { ...stubs, 'v-dialog': dialog } } })
    await flushPromises()
    await w.find('.delete-trigger').trigger('click')
    await w.find('#delete-password').setValue('secret')
    await w.findAll('.dialog button').find((b) => b.text() === 'Delete it all').trigger('click')
    await flushPromises()
    expect(stores.auth.deleteAccount).toHaveBeenCalledWith('secret')
    expect(w.find('.dialog').exists()).toBe(false)
  })
})

// Owner, 2026-11-04: a phone has no account menu and no long footer, so this page holds them.
describe('Account on a phone', () => {
  const phonePage = async () => {
    window.matchMedia = () => ({ matches: true })
    return mountPage()
  }
  afterEach(() => { delete window.matchMedia })

  it('lists the pages the tab bar leaves out', async () => {
    const w = await phonePage()
    const to = w.findAll('.account-rows a').map((a) => a.attributes('href'))
    expect(to).toEqual(['/about', '/faq', '/contact', '/privacy', '/terms'])
  })

  it('offers Admin only to the administrator, with how many wait', async () => {
    Object.assign(stores.auth, { isAdmin: true, pendingApplications: 2 })
    const w = await phonePage()
    const admin = w.find('.account-rows a[href="/admin"]')
    expect(admin.text()).toContain('Admin')
    expect(admin.text()).toContain('2 waiting')
    stores.auth.isAdmin = false
    expect((await phonePage()).find('.account-rows a[href="/admin"]').exists()).toBe(false)
  })

  it('signs out and goes home', async () => {
    stores.auth.logout = vi.fn(async () => {})
    const w = await phonePage()
    await w.find('.account-signout').trigger('click')
    await flushPromises()
    expect(stores.auth.logout).toHaveBeenCalled()
    expect(push).toHaveBeenCalledWith('/')
  })

  it('shows none of this on a wider screen, which has the menu and the footer', async () => {
    const w = await mountPage()
    expect(w.find('.account-rows').exists()).toBe(false)
    expect(w.find('.account-signout').exists()).toBe(false)
  })
})
