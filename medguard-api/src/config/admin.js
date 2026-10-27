// The site administrator (docs/audit/2026-10-27-professional-access-spec.md §5): the owner's
// account, named by its Firebase UID in ADMIN_UIDS, and only when it signed in with a password and
// a verified email. No route, page or row can make anyone an admin; changing it means editing the
// setting and redeploying. An empty or unset list means nobody, never everyone.

// ADMIN_UIDS as written ("uidA, uidB"): split on commas, trimmed, empty entries dropped.
export const parseAdminUids = (raw) =>
  new Set(String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean));

export function isAdmin({ uid, signInProvider, emailVerified }, uids) {
  return Boolean(uid) && uids.has(uid) && signInProvider === 'password' && emailVerified === true;
}
