import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/util/firebase', () => ({ auth: { currentUser: null } }))

import { api } from './api'

// Fastify refuses a request that declares a JSON body and sends none (400, "Body cannot
// be empty when content-type is set to 'application/json'"). Every DELETE did exactly
// that, so "Delete my account" and removing a medicine never reached their handlers.
describe('api requests', () => {
  let sent
  beforeEach(() => {
    sent = []
    globalThis.fetch = vi.fn(async (url, init) => {
      sent.push(init)
      return { ok: true, json: async () => ({ success: true }) }
    })
  })

  it('a request without a body does not declare a JSON one', async () => {
    await api.del('/api/me')
    expect(sent[0].headers['Content-Type']).toBeUndefined()
  })

  it('a name matching several products carries the products', async () => {
    const candidates = [{ productId: 1, brand: 'Voltaren', countryCodes: ['SG'], ingredients: ['Diclofenac'] }]
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false, status: 409, json: async () => ({ success: false, error: 'ambiguous', candidates }),
    })))
    await expect(api.get('/api/public/drugs/Voltaren')).rejects.toMatchObject({ status: 409, candidates })
  })

  it('carries what a refusal says about each field', async () => {
    const fields = { licenceNo: 'Enter your PRC licence number.' }
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: false, status: 400, json: async () => ({ success: false, error: fields.licenceNo, fields }),
    })))
    await expect(api.post('/api/me/pharmacist-application', {})).rejects.toMatchObject({ kind: 'invalid', fields })
  })

  it('a refused request carries its status, so a caller can tell an ambiguity from a miss', async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: false, status: 409, json: async () => ({ success: false, error: 'ambiguous' }),
    }))
    await expect(api.get('/api/public/drugs/Excedrin')).rejects.toMatchObject({ status: 409, message: 'ambiguous' })
  })

  // Every page words a failure the same way from the kind (docs/audit/2026-11-02-ui-redesign-spec.md).
  it.each([
    [429, 'rate-limited'], [401, 'denied'], [403, 'denied'], [404, 'not-found'], [409, 'ambiguous'],
    [400, 'invalid'], [500, 'failed'], [503, 'failed'],
  ])('a %i answer is a %s failure', async (status, kind) => {
    globalThis.fetch = vi.fn(async () => ({ ok: false, status, json: async () => ({ success: false, error: 'no' }) }))
    await expect(api.get('/api/public/medicines')).rejects.toMatchObject({ status, kind })
  })

  it('no answer at all is a failure while online, and offline while offline', async () => {
    globalThis.fetch = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    await expect(api.get('/api/public/medicines')).rejects.toMatchObject({ kind: 'failed', status: undefined })
    const online = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine')
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    try {
      await expect(api.get('/api/public/medicines')).rejects.toMatchObject({ kind: 'offline' })
    } finally {
      delete navigator.onLine
      if (online) Object.defineProperty(Navigator.prototype, 'onLine', online)
    }
  })

  // The API answers 400 to a POST that declares JSON and sends nothing, which a decision on a sent
  // photo would be if it carried no body. Approving sends {}; rejecting sends {} or its reason.
  it('a decision sends an empty object as JSON, and a post with nothing sends no content type', async () => {
    await api.post('/api/admin/photo-submissions/7/approve', {})
    expect(sent[0].headers['Content-Type']).toBe('application/json')
    expect(sent[0].body).toBe('{}')
    await api.post('/api/admin/photo-submissions/7/reject', { reason: 'A label shows' })
    expect(sent[1].body).toBe('{"reason":"A label shows"}')
    await api.post('/api/admin/photo-submissions/7/approve')
    expect(sent[2].headers['Content-Type']).toBeUndefined()
    expect(sent[2].body).toBeUndefined()
  })

  // Only the API's own envelope is an answer: anything else read as {} made a 200 an empty
  // result and a 404 "not found", a failure shown as a finding.
  it('a 200 whose body cannot be read, or lacks the envelope, is a failure', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad') } }))
    await expect(api.get('/api/me/medications')).rejects.toMatchObject({ kind: 'failed', status: 200 })
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }))
    await expect(api.get('/api/me/medications')).rejects.toMatchObject({ kind: 'failed' })
  })

  it("a 404 or 409 that is not the API's own answer is a failure, not a miss", async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ message: 'Route not found', statusCode: 404 }) }))
    await expect(api.get('/api/public/medicines/x')).rejects.toMatchObject({ kind: 'failed', status: 404 })
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 409, json: async () => { throw new SyntaxError('html') } }))
    await expect(api.get('/api/public/drugs/x')).rejects.toMatchObject({ kind: 'failed' })
  })

  it('an unreadable refusal keeps the kind its status gives, apart from a miss', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: false, status: 429, json: async () => { throw new SyntaxError('html') } }))
    await expect(api.get('/api/public/medicines')).rejects.toMatchObject({ kind: 'rate-limited' })
  })

  it('every request has a time limit, and running out is a failure', async () => {
    globalThis.fetch = vi.fn(async (url, init) => {
      expect(init.signal).toBeInstanceOf(AbortSignal)
      throw new DOMException('The operation timed out.', 'TimeoutError')
    })
    await expect(api.get('/api/public/medicines')).rejects.toMatchObject({ kind: 'failed', message: expect.stringMatching(/did not answer in time/) })
  })

  it('a browser without AbortSignal.timeout still makes its requests', async () => {
    const timeout = AbortSignal.timeout
    delete AbortSignal.timeout
    try {
      await api.get('/api/public/medicines')
      expect(sent[0].signal).toBeUndefined()
    } finally {
      AbortSignal.timeout = timeout
    }
  })

  it('a request with a body still declares it as JSON', async () => {
    await api.post('/api/me/medications', { drug: 'Warfarin' })
    expect(sent[0].headers['Content-Type']).toBe('application/json')
    expect(sent[0].body).toBe('{"drug":"Warfarin"}')
  })
})
