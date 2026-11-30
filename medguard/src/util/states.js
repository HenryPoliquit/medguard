const MESSAGES = {
  'rate-limited': 'Too many lookups from this network in the last minute. Wait a moment, then try again.',
  offline: "You're offline. MedGuard needs a connection to look medicines up.",
}

export const failureMessage = (err) => MESSAGES[err?.kind] ?? 'MedGuard could not reach its data.'

// Never a limiter's or a browser's raw text.
const REFUSALS = new Set(['invalid', 'denied', 'not-found', 'ambiguous'])
export const failureWords = (err) => (REFUSALS.has(err?.kind) && err.message ? err.message : failureMessage(err))
