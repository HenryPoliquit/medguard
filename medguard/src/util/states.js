// The words for a request that did not work, by its kind (util/api.js), the same on every page
// (docs/audit/2026-11-02-ui-redesign-spec.md, States). A page adds what it kept, if anything.
const MESSAGES = {
  'rate-limited': 'Too many lookups from this network in the last minute. Wait a moment, then try again.',
  offline: "You're offline. MedGuard needs a connection to look medicines up.",
}

export const failureMessage = (err) => MESSAGES[err?.kind] ?? 'MedGuard could not reach its data.'

// An action's failure, where the reason can be the reader's to fix: the API's own words when it
// refused the request, and otherwise the shared ones, never a limiter's or a browser's raw text.
const REFUSALS = new Set(['invalid', 'denied', 'not-found', 'ambiguous'])
export const failureWords = (err) => (REFUSALS.has(err?.kind) && err.message ? err.message : failureMessage(err))
