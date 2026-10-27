# Professional access: doctors, nurses and pharmacists, and an admin page — design

Status: approved by the owner, 2026-10-27, with the decisions in §11.

## 1. Intent

MedGuard's professional side (Check and Ask) was for pharmacists. The owner wants doctors and
nurses to use it too, at the same moment a pharmacist does: checking interactions before
prescribing or giving a medicine. Their licences are verified by hand today through a command
line and the database proxy, which the owner calls too inefficient. The owner wants an admin page,
which only they can open, to do it.

## 2. Goals, non-goals, anti-goals

- **Goals**
  - Doctors, nurses and pharmacists can apply.
  - The owner approves or rejects each application from a web page in one click, after a quick
    PRC lookup.
  - The sign-in and sign-up pages speak to patients and all three professions.
- **Non-goals**
  - Automatic PRC verification. The PRC publishes no API; its public lookup may sit behind a
    CAPTCHA, lags behind renewals and sanctions, is sometimes unavailable, and grants no
    permission for automated use (research, 2026-10-27).
  - Paid identity-verification vendors.
  - Reframing the report: it stays pharmacist-focused (owner), with one line saying doctors and
    nurses can use the tool too.
- **Anti-goals**
  - **Any path that lets someone other than the owner approve, or lets an applicant approve
    themselves.**
  - A page that shows applicants' personal data to anyone but the owner.
  - Weakening "a Google sign-in can never hold the professional tier".

## 3. Who is a professional

- Doctors, nurses and pharmacists, each verified by their **PRC licence** (owner, 2026-10-27).
- The tier keeps its internal name, `pharmacist` (role value, `pharmacists` table,
  `authenticatePharmacist`). Only the words people see change, to "healthcare professional" or
  "professional". *Builder's call: renaming touches the schema, every tier test, the ERD and the
  report, for no gain to anyone using the site.*
- An approved record or an allowlisted verified work domain grants the tier; email-and-password
  accounts only. **The owner's decision wins over a domain** (owner, 2026-10-27): a person the owner
  rejected or revoked stays out even when their verified email is on an allowlisted domain. The
  domain approves only people the owner has not decided about. Today provisioning re-approves a
  domain match on every request, so `roleFor` must read a `rejected` row before the domain check, and
  provisioning must stop overwriting a decided row. A capital-letter test pins it: A REVOKED
  PROFESSIONAL STAYS OUT, EVEN ON AN ALLOWLISTED DOMAIN.

## 4. Applying

- The form (on the account's dashboard, today headed "My list") asks for:
  - the **profession** (doctor, nurse or pharmacist);
  - the **name exactly as on the PRC licence**;
  - the **licence number**;
  - optionally, the institution.
- Stored on the existing `pharmacists` row, with a new `profession` column (CHECK
  `profession IN ('doctor', 'nurse', 'pharmacist')`).
- Still writes only a **pending** row. The applicant sees "pending", then "approved", or
  "not approved" with the owner's short reason, if one was given. A rejected applicant may apply
  again; the new details replace the old.

## 5. Who is the admin

- The owner's account, named by its **Firebase UID** in the API's configuration (`ADMIN_UIDS`, a
  Cloud Run environment variable; empty means no admin, never "everyone").
- A request is admin only when all of these hold:
  - the token's UID is listed;
  - it signed in with email and password;
  - its email is verified.
- A new `authenticateAdmin` decorator enforces it and answers **403** otherwise, like
  `authenticatePharmacist`.
- **No route, page or database row can make anyone an admin.** Changing the admin means editing
  the setting and redeploying.

## 6. The admin page (`/admin`)

It uses the instrument look of the working pages. There is no menu entry for anyone else, and
the route guard sends non-admins away. That guard is a courtesy: the API's 403 is the control.

- **Pending.** Each application shows its name as on the licence, profession, licence number,
  institution, the account's email and the date applied. It has:
  - **Look up on the PRC site**, which opens the PRC's verification page in a new tab;
  - **Approve**;
  - **Reject**, with an optional reason the applicant sees.

  The page shows a count of pending applications, and the owner sees the same count beside an
  Admin link in the menu.
- **Approved.** The same details, with the approval date and **Revoke**.
  - Revoking returns the account to a patient; its own list is untouched.
  - *Builder's call:* a revoke sets the application to `rejected`, with an optional reason the
    person sees ("not approved"), and they may apply again. `db/approve-pharmacist.js --revoke`
    does the same, so the page and the fallback script agree; it no longer sets `pending`.
- **Work-email domains.** The allowlisted domains, shown **read-only** (§7).
- Each decision records who made it and when (`decided_by`, `decided_at`), shown on the row.

## 7. The boundary, and the one decision for the owner

Today the API's database login can already update `pharmacists`. It is the API's **code** that
writes only pending rows. So approving from the page needs no new database permission: new admin
routes, behind `authenticateAdmin`, set the status.

The domain allowlist is different. **The database itself** stops the API from writing
`pharmacist_domains`, so a fault anywhere in the API cannot allowlist a domain and promote
everyone on it. A test pins this: "THE API LOGIN CANNOT WRITE REFERENCE DATA OR ALLOWLIST A
DOMAIN".

**Decided (owner, 2026-10-27): keep the wall.** Domains stay a rare command-line task, and the page
shows them read-only. The test stays as it is.

## 8. Notifications

- The count on the page and in the owner's menu is the notification (owner).
- **An email per new application**, as an extra (owner). It says only "A new application is
  waiting", with a link to `/admin`, and carries no name or licence, so no personal data leaves
  MedGuard in an email. It needs a transactional email service, an account and a key in Secret
  Manager, and is called with `fetch`: no new dependency. **Decided (owner, 2026-10-27): off for
  now.** It is added when the owner picks a service; nothing else waits on it.

## 9. Words

- **Sign-in page:** neutral. "Sign in", for patients and professionals alike. The pharmacist quote
  and "Welcome back, Pharmacist" go.
- **Sign-up page:** "Doctors, nurses and pharmacists: create an account, then apply with your
  PRC licence."
- **Disclaimers and footer:** "The healthcare professional remains responsible for every
  decision". The footer tagline becomes "A drug-interaction reference for healthcare
  professionals".
- **Unchanged:**
  - **The PUBLIC_DISCLAIMER:** "ask a pharmacist or doctor" stays.
  - **Home and About keep their pharmacist voice**, as the report does. *Builder's call;
    flagged to the owner.*

## 10. Data and privacy

- The application holds a name, a licence number, a profession and an institution. It is
  personal data about the account holder, the same category as today.
- The admin page is the only place another person sees it, and that person is the owner.
- A rejected application keeps its details until the applicant re-applies or deletes the account;
  deleting the account still cascades.
- Privacy notice: "applications are reviewed by the site's administrator against the PRC's
  public register".
- **Added in the build (security review, 2026-10-27):** a reject or revoke writes `domain_blocks`,
  a SHA-256 fingerprint of the lowered email with any `+tag` dropped, never the address. It
  outlives account deletion, since otherwise deleting the account and signing up again on an
  allowlisted domain would undo a revoke; an approval removes it. The privacy notice says so.

## 11. Decided by the owner (2026-10-27)

1. **The owner's decision wins over a domain** (§3).
2. **Domains on the admin page are read-only**; the database wall stays (§7).
3. **The new-application email is off for now** (§8).

## 12. Testing

- **Tests in capitals** pin the boundary:
  - only a listed, password, verified account passes `authenticateAdmin`;
  - an approved professional is refused;
  - an applicant's own routes still write only pending rows;
  - the domain wall test stays, under the recommended option.
- **Integration tests:**
  - approve, reject with a reason, and revoke change the role on the next request;
  - an application's profession is stored and validated;
  - the counts.
- **Website tests:**
  - the sign-in page has no "Pharmacist";
  - the application form sends the profession;
  - `/admin` is absent from a non-admin's menu.

## 13. Rollout

- Schema: `profession`, `decided_by`, `decided_at` and a reason column on `pharmacists`, and a
  `rejected` status. Applied to Cloud SQL with `db:schema` (no rebuild needed).
- `ADMIN_UIDS` set on Cloud Run.
- Deploy the API, then the website.
- `db/approve-pharmacist.js` stays as the fallback.
