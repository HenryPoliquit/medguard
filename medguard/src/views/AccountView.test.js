import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { h, KeepAlive, nextTick, reactive, ref } from 'vue'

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
vi.mock('@/util/api', () => ({ api: { get: vi.fn(), del: vi.fn() } }))

import { api } from '@/util/api'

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
enableAutoUnmount(afterEach)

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

// The page is kept alive, so it reads the list each time it is shown: onActivated runs only inside KeepAlive.
describe('Photos you have sent', () => {
  const shown = ref(true)
  const Host = { setup: () => () => h(KeepAlive, null, [shown.value ? h(AccountView) : null]) }
  const sentPhoto = (over = {}) => ({
    submissionId: 41, ref: 'DR-1', brand: 'Biogesic', presentation: '500 mg Tablet', status: 'pending', reason: null,
    submittedAt: '2026-11-12T08:00:00.000Z', ...over,
  })
  async function show(list) {
    api.get.mockResolvedValue({ data: list })
    const w = mount(Host, { attachTo: document.body, global: { stubs: { ...stubs, 'v-icon': true } } })
    await flushPromises()
    return w
  }
  beforeEach(() => {
    shown.value = true
    api.get.mockReset()
    stores.auth.isAuthenticated = true
  })

  it("a person's sent photos show their status and any reason", async () => {
    const w = await show([
      sentPhoto(),
      sentPhoto({ submissionId: 42, ref: 'SIN1', presentation: null, status: 'approved' }),
      sentPhoto({ submissionId: 43, ref: 'DR-3', status: 'rejected', reason: 'The number was not on the box.' }),
      sentPhoto({ submissionId: 44, ref: 'DR-4', status: 'rejected', reason: null }),
      sentPhoto({ submissionId: 45, ref: 'DR-5', brand: null, presentation: null, status: 'pending' }),
    ])
    expect(api.get).toHaveBeenCalledWith('/api/me/photo-submissions')
    expect(w.findAll('.facts > div > dt').map((d) => d.text())).toContain('Photos you have sent')
    const rows = w.findAll('.sent-photo')
    expect(rows).toHaveLength(5)
    expect(rows[0].text()).toContain('Biogesic, 500 mg Tablet')
    expect(rows[0].text()).toContain('DR-1')
    expect(rows[0].text()).toContain('Sent 12 Nov 2026')
    expect(rows[0].find('.sent-status').text()).toBe('Waiting for review')
    expect(rows[1].text()).toContain('Biogesic')
    expect(rows[1].find('.sent-status').text()).toBe('Approved')
    expect(rows[2].find('.sent-status').text()).toBe('Not approved')
    expect(rows[2].find('.decision-reason').text()).toBe('The number was not on the box.')
    expect(rows[3].find('.decision-reason').exists()).toBe(false)
    // A registration that has left the register still names its number.
    expect(rows[4].text()).toContain('No longer on the register')
    expect(rows[4].text()).toContain('DR-5')
  })

  it('the section is absent for someone who has sent none', async () => {
    const w = await show([])
    expect(w.findAll('.facts > div > dt').map((d) => d.text())).not.toContain('Photos you have sent')
    expect(w.find('.sent-photo').exists()).toBe(false)
    expect(w.text()).toContain('Delete your account')
  })

  // An extra, like the photos on a Brand page: it claims nothing when it cannot be read.
  it('says nothing, and breaks nothing, when the list cannot be read', async () => {
    api.get.mockRejectedValue(Object.assign(new Error('down'), { kind: 'failed' }))
    const w = mount(Host, { global: { stubs: { ...stubs, 'v-icon': true } } })
    await flushPromises()
    expect(w.find('.sent-photo').exists()).toBe(false)
    expect(w.find('.access-block').exists()).toBe(true)
    expect(w.find('.error-strip').exists()).toBe(false)
  })

  it('reads the list again when the page comes back, so a decision shows', async () => {
    const w = await show([sentPhoto()])
    expect(w.find('.sent-status').text()).toBe('Waiting for review')
    api.get.mockResolvedValue({ data: [sentPhoto({ status: 'approved' })] })
    shown.value = false
    await nextTick()
    shown.value = true
    await flushPromises()
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(w.find('.sent-status').text()).toBe('Approved')
  })

  // A read still in flight at sign-out must not refill the list the sign-out has just emptied: the
  // page is kept alive, so the next account would see it until its own read landed.
  it('a read that lands after sign-out leaves the list empty', async () => {
    stores.auth.user = { uid: 'ana', email: 'ana@example.com' }
    let land
    api.get.mockImplementation(() => new Promise((resolve) => { land = resolve }))
    const w = mount(Host, { global: { stubs: { ...stubs, 'v-icon': true } } })
    await flushPromises()
    // As the store's setSession does at sign-out.
    stores.auth.isAuthenticated = false
    stores.auth.user = null
    await nextTick()
    land({ data: [sentPhoto()] })
    await flushPromises()
    expect(w.find('.sent-photo').exists()).toBe(false)
    expect(w.findAll('.facts > div > dt').map((d) => d.text())).not.toContain('Photos you have sent')
  })

  it("does not show one person's photos to the next, whatever the next read does", async () => {
    const w = await show([sentPhoto()])
    stores.auth.isAuthenticated = false
    await nextTick()
    expect(w.find('.sent-photo').exists()).toBe(false)
  })

  // Owner, 2026-11-14: a sender takes back a photo that is still waiting. It asks first, in place,
  // as Remove does on Box photos, and one question at a time.
  describe('withdrawing a waiting photo', () => {
    const two = [
      sentPhoto(),
      sentPhoto({ submissionId: 42, ref: 'SIN1', brand: 'Tempra', status: 'pending' }),
      sentPhoto({ submissionId: 43, ref: 'DR-3', status: 'approved' }),
      sentPhoto({ submissionId: 44, ref: 'DR-4', status: 'rejected', reason: 'Blurred' }),
    ]
    const confirm = (w) => w.findAll('.withdraw-confirm button').find((b) => b.text() === 'Withdraw photo')
    const cancel = (w) => w.findAll('.withdraw-confirm button').find((b) => b.text() === 'Cancel')
    const press = async (w) => {
      await w.find('.withdraw').trigger('click')
      await confirm(w).trigger('click')
      await flushPromises()
    }
    beforeEach(() => { api.del.mockReset() })

    it('offers Withdraw only on a waiting photo, and its name says which box', async () => {
      const w = await show(two)
      const rows = w.findAll('.sent-photo')
      expect(rows.map((r) => r.find('.withdraw').exists())).toEqual([true, true, false, false])
      expect(rows[0].find('.withdraw').text()).toBe('Withdraw the photo of Biogesic, 500 mg Tablet DR-1')
      expect(rows[1].find('.withdraw').text()).toContain('Tempra')
      expect(w.find('.withdraw-confirm').exists()).toBe(false)
      // A 44px target: the shared button height, not the small one a list's row may use.
      for (const b of w.findAll('.withdraw')) expect(b.classes()).not.toContain('btn-small')
    })

    it('asks before it deletes anything, and Cancel puts the focus back on the button', async () => {
      const w = await show(two)
      const first = w.find('.withdraw')
      await first.trigger('click')
      expect(w.find('.withdraw-confirm').text()).toContain('Withdraw this photo? It is deleted at once.')
      expect(w.findAll('.withdraw-confirm button').map((b) => b.text())).toEqual(['Withdraw photo', 'Cancel'])
      expect(confirm(w).classes()).toContain('btn-danger')
      expect(api.del).not.toHaveBeenCalled()
      await cancel(w).trigger('click')
      await flushPromises()
      expect(w.find('.withdraw-confirm').exists()).toBe(false)
      expect(api.del).not.toHaveBeenCalled()
      expect(document.activeElement).toBe(first.element)
    })

    it('asks one question at a time', async () => {
      const w = await show(two)
      const [a, b] = w.findAll('.withdraw')
      await a.trigger('click')
      await b.trigger('click')
      expect(w.findAll('.withdraw-confirm')).toHaveLength(1)
      expect(w.findAll('.sent-photo')[1].find('.withdraw-confirm').exists()).toBe(true)
    })

    it('deletes on confirming, drops the row, says so, and puts the focus on what it says', async () => {
      api.del.mockResolvedValue({ success: true })
      const w = await show(two)
      await press(w)
      expect(api.del).toHaveBeenCalledWith('/api/me/photo-submissions/41')
      expect(w.findAll('.sent-photo')).toHaveLength(3)
      expect(w.text()).not.toContain('DR-1')
      expect(w.find('.withdraw-confirm').exists()).toBe(false)
      const note = w.find('.sent-note')
      expect(note.text()).toBe('Photo withdrawn.')
      expect(note.attributes('role')).toBe('status')
      expect(note.attributes('aria-live')).toBe('polite')
      expect(document.activeElement).toBe(note.element)
    })

    it('says so after the last photo too, when the list itself is gone', async () => {
      api.del.mockResolvedValue({ success: true })
      const w = await show([sentPhoto()])
      await press(w)
      expect(w.find('.sent-photo').exists()).toBe(false)
      expect(w.find('.sent-note').text()).toBe('Photo withdrawn.')
      expect(document.activeElement).toBe(w.find('.sent-note').element)
    })

    it.each([
      ['the bucket refused', 502, 'failed', 'The photo could not be deleted. Try again.'],
      ['it was reviewed meanwhile', 409, 'ambiguous', 'This photo has already been reviewed.'],
      ['it is not found', 404, 'not-found', 'Photo not found'],
    ])('keeps the row and shows the API words when %s', async (_why, status, kind, message) => {
      api.del.mockRejectedValue(Object.assign(new Error(message), { status, kind }))
      const w = await show(two)
      await press(w)
      const alert = w.find('.withdraw-confirm .error-strip')
      expect(alert.text()).toBe(message)
      expect(alert.attributes('role')).toBe('alert')
      expect(w.findAll('.sent-photo')).toHaveLength(4)
      expect(w.find('.sent-note').text()).toBe('')
      expect(confirm(w).attributes('disabled')).toBeUndefined()
    })

    it('says plainly when the request could not be made at all, and keeps the row', async () => {
      api.del.mockRejectedValue(Object.assign(new Error('Failed to fetch'), { kind: 'offline' }))
      const w = await show(two)
      await press(w)
      expect(w.find('.withdraw-confirm .error-strip').text()).toContain("You're offline")
      expect(w.findAll('.sent-photo')).toHaveLength(4)
    })
  })
})
