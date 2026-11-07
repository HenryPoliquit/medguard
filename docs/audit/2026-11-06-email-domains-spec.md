# Work-email domains managed from the website (spec, 2026-11-06)

Agreed with the owner on 2026-11-06, the day the admin area went live. The mockup is in `.superpowers/brainstorm/` (gitignored), `domains-crud.html`; the owner chose its layout A.

## Why

A verified email on a work-email domain gives professional access without a licence check. Today the domains are read-only on `/admin/domains` and changed only from the command line, because on 2026-10-27 the owner chose to "keep the wall": the database stops the API's login from writing `medguard.pharmacist_domains`, so no fault in the API can list a domain and promote everyone on it (`docs/audit/2026-10-27-professional-access-spec.md` §7). Now the owner wants to add and remove domains from the website, with each change that matters behind a dialog. They also found the page's look poor: a bare list of domains.

## Goals

- The administrator adds a domain from the website. It saves as a **draft**, which changes nobody's access.
- **Publish** makes a draft live. **Unpublish** takes a live domain back, and it can be published again. **Delete** removes a draft or an unpublished domain for good. Delete and Unpublish are separate actions.
- Publish, Unpublish and Delete each open a dialog first, which says what will happen to real accounts.
- Unpublishing takes away the access that came only from that domain. Nobody the administrator approved through an application loses access.
- The database still refuses public mail domains and anything that is not a proper domain, whatever the API asks.
- The page reads well: grouped by state, the live ones first.

## Non-goals

- Changing how applications, approvals or revokes work, apart from Unpublish's own effect below.
- Telling the affected people by email or in the site. MedGuard sends no notifications.
- Importing domains in bulk, or checking that an institution owns a domain.
- Any change to the MCP, the agent, or the reference data.
- Phase 2 of the box photos.

## Anti-goals: a failure even if it works

- **A public mail domain is ever live**, through the page, the API or a fault in either.
- **A person approved through an application loses access** because a domain was unpublished.
- **A live domain changes without its dialog.** That covers editing it as well as unpublishing it.
- **A count the page could not read shows as 0** in a dialog or a row. A failed read is a failure, as everywhere on the site.
- **Any page outside `/admin/domains` moves.**

## Decided by the owner (2026-11-06)

- "We will make it so that you don't directly remove or add just by clicking. We have a draft first for adding. Then admin can decide to publish or unpublish. This way, delete and unpublish is separate. Clicking both publish, unpublish and delete will open a dialog."
- Layout A: grouped by state, Published first, then Drafts, then Unpublished, each group with only the buttons that fit it ("I agree with A").
- Take the wall down, keeping a lower one: the API's login may write the domains, and the database itself refuses public mail and malformed domains ("Yes that's a good approach").
- Unpublishing removes the access that came only from that domain ("lose it, go with your recommendation").

## How it behaves

### States and what each allows

| State | Live? | Buttons | Dialog |
|---|---|---|---|
| Draft | No | Edit, Delete, Publish | Delete, Publish |
| Published | Yes | Unpublish | Unpublish |
| Unpublished | No | Edit, Delete, Publish | Delete, Publish |

- **Add** saves a new domain as a draft. It has no dialog, since it changes nobody's access.
- **Edit** changes the domain, the institution or the note of a draft or an unpublished domain. It has no dialog, for the same reason. A published domain cannot be edited or deleted: it is unpublished first, so the only way to take access away is the one with the warning.
- The API refuses an edit, a delete or a second publish that the state does not allow, whatever the page sends.

### What Publish and Unpublish do to accounts

- **Publish:** the role rule (`roleFor` in `medguard-api/src/services/users.js`) reads only published domains. An account whose verified email is on the domain, signed in with a password, becomes a professional on its next request, as a listed domain does today.
- **Unpublish:** in the same transaction as the state change, every professional record that came only from this domain is taken back.
  - **A domain approval is marked as one when it is written** (the domain path in `getOrProvisionUser`), and only such a marked record, for an account whose email is on the domain, is taken back. `decided_at IS NULL` alone is not enough: approvals made with `db/approve-pharmacist.js` before 2026-10-27, when `decided_at` was added, have no decision date either (builder check).
  - **Existing records are marked at release only when they are plainly domain approvals:** `status = 'approved'`, `decided_at IS NULL` and no licence number, since an application always carries one. An approved record with a licence number and no decision date is ambiguous, so it is treated as a human approval and never taken back. A person the administrator approved can therefore never lose access through an unpublish. The cost is that an older domain approval of someone who had also applied keeps its access, and the administrator can revoke it on Applications. Before release, count these on Cloud SQL, read-only, and report the number.
  - A marked record holding application details (a licence number), which means the person had applied before the domain approved them, goes back to **pending**, so their application waits for the administrator again.
  - Any other marked record is deleted. The account is a patient on its next request.
  - A sign-in that lands during an unpublish must not approve the person again from the domain being unpublished.
  - Nothing is blocked: if the domain is published again, those people are approved again.
- **Delete** of a draft or an unpublished domain changes no account.

### The dialogs

- In the site's existing dialog style (`AccountView`'s delete dialog: `v-dialog`, `.paper-card`), with Cancel and the action.
- **Publish:** "Publish northgen.ph?" Then what happens: anyone with a verified email on the domain who signs in with a password becomes a professional on their next visit. Then how many accounts have an email on it now.
- **Unpublish:** "Unpublish pgh.gov.ph?" Then how many people got access only through it and lose it on their next visit, that anyone the administrator approved keeps theirs, and that it can be published again.
- **Delete:** "Delete eastclinic.ph?" Then that it goes for good, and that it is not live, so no account changes.
- The counts come from the server when the dialog opens. If they cannot be read, the dialog says so and still allows Cancel. The action itself never depends on the count.

### The page (`/admin/domains`, layout A)

- `PageHeader` "Work-email domains", with a description saying that a verified email on a published domain gets professional access without a licence check.
- One primary button, **Add a domain**. It opens the add form in place: Domain, Institution, and a Note only the administrator sees. **Save as draft** saves it.
- Then three groups, in order: **Published**, **Drafts**, **Unpublished**, each with its count. A group with nothing in it is left out, except Published, which says when nothing is live.
- Each row shows the domain (`.data-token`), the institution, and a line beneath: for a published domain, how many people have access through it; for a draft, how many accounts have an email on it; for an unpublished domain, when it was unpublished. Its buttons are on the right, or beneath it on a phone.
- Delete is `.btn-danger-ghost`. Publish and Unpublish are `.btn-secondary`; the page's one `.btn-primary` is Add a domain.
- A field the server refuses shows its reason beneath that field (the site's rule since 2026-11-03), for example "This is a public mail domain, so it can never give access." or "This domain is already on the list."
- Loading, failure and empty follow the site's states: `LoadingLine`, `FailedState` with Try again, and never an empty list for one that could not be read.

### The lower wall (database)

- The API's login (`medguard_app`) gets INSERT, UPDATE and DELETE on `medguard.pharmacist_domains` (`db/grants.sql`). Reference data stays read-only to it.
- A `CHECK` on the table refuses:
  - anything that is not a lower-case domain name of at least two labels (letters, digits and hyphens);
  - a list of public mail domains, at least: gmail.com, googlemail.com, yahoo.com, yahoo.com.ph, ymail.com, outlook.com, hotmail.com, live.com, msn.com, icloud.com, me.com, mac.com, aol.com, proton.me, protonmail.com, gmx.com, mail.com, zoho.com, yandex.com.
- The API checks the same two things first, so it can say why in words. The database is the wall, and the API's check only gives the reason.
- Each row records its state, and who last published or unpublished it and when. The rows already in the table, the seeded `medguard.demo` and any others, become **published**, so no one's access changes on release.
- `schema.sql` seeds `medguard.demo` as published **only into an empty table**, so a fresh clone's demo login works but a domain the administrator deleted is not put back by the next `db:schema` (builder check: `ON CONFLICT DO NOTHING` would bring a deleted one back live). On the page it is a domain like any other.
- The integration test "THE API LOGIN CANNOT WRITE REFERENCE DATA OR ALLOWLIST A DOMAIN" changes to prove the new wall: through the API's login, a public mail domain and a malformed one are refused by the database, and reference data is still unwritable.

### API

All behind `authenticateAdmin`, so anyone else gets 403. Each new route goes into the OpenAPI spec (`npm run openapi`).

- `GET /api/admin/domains`: every domain with its state, institution, note, who changed its state and when, and its two counts.
- `POST /api/admin/domains`: add a draft. It answers 409 for a duplicate and 400 with the field's reason for a refused domain.
- `PATCH /api/admin/domains/:id`: edit a draft or an unpublished domain. It answers 409 for a published one.
- `POST /api/admin/domains/:id/publish` and `/unpublish`: change the state, and on unpublish take back the domain-only approvals in the same transaction. It answers 409 when the state does not allow it.
- `DELETE /api/admin/domains/:id`: a draft or an unpublished domain only. It answers 409 for a published one.

## Rules it keeps

- Every rule in `medguard/CLAUDE.md` and `medguard-api/CLAUDE.md`. Sizes from `--step-*`, spacing from `--space-*`, radius tokens, no capitalised labels, no `→`, no middle dots, hover gated. A state is shown in words and position, never by colour alone. No `--sev-*` colour, since nothing here is a finding.
- The tier boundary in `roleFor` stays as it is, apart from reading only published domains. A professional still signs in with a password, and the domain path still needs a verified email.
- Before `db:*` on Cloud SQL, read `medguard-api/db/CLAUDE.md` and `docs/audit/deployments.md`, take a backup, and confirm the reference fingerprint is unchanged afterwards.

## Tests and proof

- **Database (integration, through the API's login):**
  - A public mail domain and a malformed one are refused.
  - Reference data is still unwritable.
  - A draft and an unpublished domain grant nothing; a published one does.
  - Unpublish takes back only marked domain approvals: a person approved through an application keeps access, a domain-approved person who had applied goes back to pending, and an approved record with a licence and no decision date (the pre-2026-10-27 shape) keeps access.
  - Publishing again approves them again.
  - The release step marks only approved records with no decision date and no licence.
  - The seed adds `medguard.demo` to an empty table only.
  - Tests that approve a person do it through `decide()`, never with a bare `UPDATE status = 'approved'`, which would leave the same ambiguous shape.
- **API:**
  - Each route is refused to anyone but the administrator.
  - Each state change that is not allowed answers 409.
  - A duplicate answers 409, and a refused domain answers 400 with its field.
- **Website:**
  - The three groups and their buttons by state.
  - Each dialog opens before its action, and Cancel does nothing.
  - The counts are shown, and a failed count is a failure, not a 0.
  - A refused field shows its reason beneath it.
  - Add saves a draft.
- **In a browser** at 320, 390, 768 and 1440px on the local stack, as an administrator: add, publish, unpublish and delete for real against the local database.

## Release

- Count the ambiguous approved records on Cloud SQL, read-only (see Unpublish above), and report the number. Then take a backup, run `db:schema` and the grants on Cloud SQL, then deploy the API, then the website.
- Update `medguard-api/CLAUDE.md` (the tier boundary, the admin routes, the wall), `medguard/CLAUDE.md` (the Admin area section) and the comments in `db/grants.sql` and `db/schema.sql`.
- Add a line to Releases in `docs/audit/deployments.md`.
- Add the reasoning to `docs/audit/report-notes.md`: the wall taken down at the owner's request, and the lower wall kept. It bears on the report's security chapter.

## Calls I made (the owner may overrule)

1. A published domain cannot be edited or deleted until it is unpublished.
2. Add and Edit have no dialog, since neither changes anyone's access.
3. The dialogs give the counts; a count that cannot be read is said so, and does not block the action.
4. The list of public mail domains above, held in the database.
5. The rows already in the table become published.
6. A domain-approved person who had applied returns to pending on unpublish, rather than being deleted.
7. The page records only the last publish or unpublish, not a full history.
8. Domain approvals are marked when written; an older approval with a licence and no decision date counts as a human one and is never taken back (from the builder check).
9. The demo domain is seeded only into an empty table, and is managed on the page like any other (from the builder check).

## Left to the builder

- Column and constraint names, and how the state is stored.
- The exact wording of each dialog and refusal, within the meaning above.
- Whether the add and edit forms share a component.
- How the counts are computed. Email domains compare lower-cased.
