import { auth } from './firebase'

// Attaches the Firebase ID token and unwraps { success, data }, throwing on non-2xx.
const BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000'

// A prod build with no API base would silently hit localhost.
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

function kindOf(status) {
  if (status === 429) return 'rate-limited'
  if (status === 401 || status === 403) return 'denied'
  if (status === 404) return 'not-found'
  if (status === 409) return 'ambiguous'
  if (status >= 500) return 'failed'
  return 'invalid'
}

// Longer than the API's own 60 s chat wait and a slow phone's photo upload.
const TIMEOUT_MS = 90000

const isEnvelope = (json, ok) => json !== null && typeof json === 'object' && json.success === ok

async function request(path, { method = 'GET', body } = {}) {
  // Fastify answers 400 to a declared JSON body that is empty.
  const headers = { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(await authHeaders()) }
  let res
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      // Safari 14-15 have no AbortSignal.timeout: no limit there, rather than every request
      // failing.
      signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(TIMEOUT_MS) : undefined,
    })
  } catch (err) {
    const message = err.name === 'TimeoutError' ? 'MedGuard did not answer in time.' : err.message
    throw Object.assign(new Error(message), { status: undefined, kind: navigator.onLine === false ? 'offline' : 'failed' })
  }
  const json = await res.json().catch(() => null)
  // A 200 that is not the envelope would read as an empty result.
  if (res.ok && !isEnvelope(json, true)) {
    throw Object.assign(new Error(`MedGuard's answer could not be read (${res.status})`), { status: res.status, kind: 'failed' })
  }
  // A 404 or 409 counts only when the API sent it; a proxy's 404 is a failure.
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
  // PATCH is not in the API's CORS methods.
  put: (path, body) => request(path, { method: 'PUT', body }),
  del: (path) => request(path, { method: 'DELETE' }),
}
