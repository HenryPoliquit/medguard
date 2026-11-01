// The words for a request that did not work, by its kind (util/api.js), the same on every page
// (docs/audit/2026-11-02-ui-redesign-spec.md, States). A page adds what it kept, if anything.
const MESSAGES = {
  'rate-limited': 'Too many lookups from this network in the last minute. Wait a moment, then try again.',
  offline: "You're offline. MedGuard needs a connection to look medicines up.",
}

export const failureMessage = (err) => MESSAGES[err?.kind] ?? 'MedGuard could not reach its data.'
