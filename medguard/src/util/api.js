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

async function request(path, { method = 'GET', body } = {}) {
  // Only a request that carries a body may say it is JSON: Fastify answers 400 to a
  // declared JSON body that is empty, which is what every DELETE used to send.
  const headers = { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(await authHeaders()) }
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  // The status travels with the error: a 409 (a name matching several products) is an
  // answer the caller words differently from a 404.
  if (!res.ok) throw Object.assign(new Error(json.error || `Request failed (${res.status})`), { status: res.status })
  return json
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body }),
  // The account routes are the only ones that write. DELETE is already in the API's
  // CORS methods list; PATCH is not, so don't reach for it.
  del: (path) => request(path, { method: 'DELETE' }),
}
