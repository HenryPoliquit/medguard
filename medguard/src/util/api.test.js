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

  it('a refused request carries its status, so a caller can tell an ambiguity from a miss', async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: false, status: 409, json: async () => ({ success: false, error: 'ambiguous' }),
    }))
    await expect(api.get('/api/public/drugs/Excedrin')).rejects.toMatchObject({ status: 409, message: 'ambiguous' })
  })

  it('a request with a body still declares it as JSON', async () => {
    await api.post('/api/me/medications', { drug: 'Warfarin' })
    expect(sent[0].headers['Content-Type']).toBe('application/json')
    expect(sent[0].body).toBe('{"drug":"Warfarin"}')
  })
})
