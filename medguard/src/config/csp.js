// Set by a <meta> only the production build adds: a header would also reach Firebase's /__/ pages.
// frame-ancestors stays a header in firebase.json. 'unsafe-inline' is for Vuetify's styles only.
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
