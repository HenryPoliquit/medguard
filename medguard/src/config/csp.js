// The Content-Security-Policy of a built page: where it may load code, styles, fonts and images from,
// and whom it may talk to. Anything else is refused, so a script slipped into the page has nowhere to
// load from and nowhere to send what it reads.
//
// Set by a <meta> tag that only the production build adds (vite.config.js), not a Hosting header: the
// header would also reach Firebase's own sign-in pages under /__/, which this policy does not describe.
// frame-ancestors cannot be set by a <meta>, so it stays a header in firebase.json.
//
// Google sign-in is Firebase's popup: it loads apis.google.com's script, frames the auth domain, and
// talks to Identity Toolkit and Secure Token. Vuetify sets inline styles, hence 'unsafe-inline' for
// styles only; there is no inline script.
export function contentSecurityPolicy(apiBase, authDomain) {
  const api = new URL(apiBase).origin
  return [
    "default-src 'self'",
    "script-src 'self' https://apis.google.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://firebasestorage.googleapis.com",
    `connect-src 'self' ${api} https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://apis.google.com`,
    `frame-src https://${authDomain} https://accounts.google.com`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
}
