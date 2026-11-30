// The admin: a UID in ADMIN_UIDS, signed in with a password and a verified email. Empty means
// nobody.

export const parseAdminUids = (raw) =>
  new Set(String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean));

export function isAdmin({ uid, signInProvider, emailVerified }, uids) {
  return Boolean(uid) && uids.has(uid) && signInProvider === 'password' && emailVerified === true;
}
