// After a release, an old tab's chunks are gone and Firebase answers with the page; this loads the
// new build.
const GONE = /dynamically imported module|module script|preload CSS/i
const KEY = 'medguard-new-build-at'
const WITHIN_MS = 10_000

export function openNewBuild(error, to, { storage, go = (path) => window.location.assign(path), now = Date.now() } = {}) {
  if (!GONE.test(error?.message ?? '')) return false
  try {
    const kept = storage ?? window.sessionStorage
    const at = kept.getItem(KEY)
    if (at && now - Number(at) < WITHIN_MS) return false
    kept.setItem(KEY, String(now))
  } catch {
    return false
  }
  go(to.fullPath)
  return true
}
