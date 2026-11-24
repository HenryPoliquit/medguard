import { auth } from './firebase'

// Thin fetch wrapper for the MedGuard REST API. Attaches the current user's
// Firebase ID token as a Bearer credential and unwraps the { success, data, ... }
// envelope, throwing on non-2xx so callers can try/catch.
const BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000'

// A prod build with no API base silently hits localhost (and fails as mixed content
// on HTTPS). Surface the misconfiguration loudly instead of failing mysteriously.
if (!import.meta.env.VITE_API_BASE_URL) {
  const msg = 'VITE_API_BASE_URL is not set; falling back to http://localhost:3000'
  if (import.meta.env.PROD) console.error(`[api] ${msg} — this is almost certainly wrong in production.`)
  else console.warn(`[api] ${msg}`)
}

async function authHeaders() {
  const user = auth.currentUser
  if (!user) return {}
  const token = await user.getIdToken()
  return { Authorization: `Bearer ${token}` }
}

// What kind of failure an answer is, so every page words it the same way (util/states.js).
function kindOf(status) {
  if (status === 429) return 'rate-limited'
  if (status === 401 || status === 403) return 'denied'
  if (status === 404) return 'not-found'
  if (status === 409) return 'ambiguous'
  if (status >= 500) return 'failed'
  return 'invalid'
}

// A request that never answers would leave its page loading for good. One limit for every
// call: longer than the API's own 60 s wait on the chat agent, and than a photo upload on a
// slow phone.
const TIMEOUT_MS = 90000

// Only the API's own { success } envelope is an answer.
const isEnvelope = (json, ok) => json !== null && typeof json === 'object' && json.success === ok

async function request(path, { method = 'GET', body } = {}) {
  // Only a request that carries a body may say it is JSON: Fastify answers 400 to a
  // declared JSON body that is empty, which is what every DELETE used to send.
  const headers = { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(await authHeaders()) }
  let res
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      // Safari 14 and 15, which this build still serves, have no AbortSignal.timeout: no limit there,
      // rather than every request failing.
      signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(TIMEOUT_MS) : undefined,
    })
  } catch (err) {
    // No answer at all: the device is offline, the API could not be reached, or it took too long.
    const message = err.name === 'TimeoutError' ? 'MedGuard did not answer in time.' : err.message
    throw Object.assign(new Error(message), { status: undefined, kind: navigator.onLine === false ? 'offline' : 'failed' })
  }
  const json = await res.json().catch(() => null)
  // A 200 that is not the envelope (an empty body, a proxy's page) would read as an empty result.
  if (res.ok && !isEnvelope(json, true)) {
    throw Object.assign(new Error(`MedGuard's answer could not be read (${res.status})`), { status: res.status, kind: 'failed' })
  }
  // The status travels with the error: a 409 (a name matching several products) is an
  // answer the caller words differently from a 404. Neither is one unless the API sent it:
  // a 404 from anything else (a wrong address, a proxy) would read as "not found".
  if (!res.ok) {
    const own = isEnvelope(json, false)
    const kind = kindOf(res.status)
    throw Object.assign(new Error((own && json.error) || `Request failed (${res.status})`), {
      status: res.status,
      kind: !own && (kind === 'not-found' || kind === 'ambiguous') ? 'failed' : kind,
      candidates: own ? json.candidates : undefined,
      fields: own ? json.fields : undefined,
    })
  }
  return json
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body }),
  // DELETE and PUT are in the API's CORS methods list; PATCH is not, so don't reach for it.
  // PUT edits a work-email domain (the admin's Email domains page).
  put: (path, body) => request(path, { method: 'PUT', body }),
  del: (path) => request(path, { method: 'DELETE' }),
}
