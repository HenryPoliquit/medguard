import { auth } from './firebase'

// Thin fetch wrapper for the MedGuard REST API. Attaches the current user's
// Firebase ID token as a Bearer credential and unwraps the { success, data, ... }
// envelope, throwing on non-2xx so callers can try/catch.
const BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000'

async function authHeaders() {
  const user = auth.currentUser
  if (!user) return {}
  const token = await user.getIdToken()
  return { Authorization: `Bearer ${token}` }
}

async function request(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) }
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`)
  return json
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body }),
}
