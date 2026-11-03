// After a release an open tab still asks for the pieces of its own build, which have gone, and
// Firebase answers with the page instead of a script, so a click on a link did nothing. This loads
// the new build at the address the reader asked for.
const GONE = /dynamically imported module|module script|preload CSS/i
const KEY = 'medguard-new-build-at'
const WITHIN_MS = 10_000

export function openNewBuild(error, to, { storage, go = (path) => window.location.assign(path), now = Date.now() } = {}) {
  if (!GONE.test(error?.message ?? '')) return false
  try {
    const kept = storage ?? window.sessionStorage
    // Loaded a moment ago and failed again: another load will not help, so stop rather than loop.
    const at = kept.getItem(KEY)
    if (at && now - Number(at) < WITHIN_MS) return false
    kept.setItem(KEY, String(now))
  } catch {
    return false
  }
  go(to.fullPath)
  return true
}
