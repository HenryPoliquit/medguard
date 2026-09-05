# The patient data boundary — what MedGuard stores about whom, and why

**Date:** 2026-08-31 · **Type:** design decision record · **Status:** decided, not provisional

This exists because the word *patient* was doing two incompatible jobs in conversation, in the
schema, and in the report. One of them is a thing MedGuard stores. The other is a thing MedGuard
deliberately refuses to store. Reading a sentence with the wrong sense of the word inverts its
meaning, so the vocabulary comes first.

---

## 1. Vocabulary — use these terms and no others

| Term | Means | Does MedGuard store data about them? |
|---|---|---|
| **MedGuard patient** | A signed-in account holder on the patient tier, recording the medicines **they themselves** take | **Yes.** This is the `patients` / `patient_medications` row |
| **A pharmacist's patient** | A real person receiving care from a pharmacist at a counter | **No. Never. By design.** |
| **Third party** | Anyone with no MedGuard account | **No.** A pharmacist's patient is always a third party to MedGuard |

A MedGuard patient is a **user of the software**. A pharmacist's patient is a **person in the
world**. They are not the same category of thing, and MedGuard models only the first.

**Naming hazard, left in place deliberately.** The `patients` table means *MedGuard patient*. It
does not mean a pharmacist's patient, and it never has. Renaming it to something unambiguous
(`account_profiles`, say) would touch the schema, the service layer, the integration tests, the ERD
figure and three report sections for a cosmetic gain, so the decision is to **document rather than
rename**. Any future reader of `schema.sql` should read the table name through this section.

---

## 2. The invariant

> **Every row of health data in MedGuard describes the person holding the account that created it.**

Stated the other way: **MedGuard stores health data about account holders only, never about third
parties.** This is a structural invariant of the same kind as *"no component above the import can
produce a severity"* — it is checkable by looking at the schema, because `patient_medications`
reaches an account through `patients → app_users` and there is no other path into the table.

Everything below is a consequence of that one line.

---

## 3. Why a pharmacist's patients are refused

The proposal was a pharmacist dashboard listing "their patients" in a table, with the patient
accounts deliberately unlinked. It is refused for three independent reasons, any one of which
would be sufficient.

### 3.1 Structural — MedGuard would become a processor with no agreement

Consent is **not** the relevant objection, and framing it that way is wrong. A pharmacy holding
medication records does not rely on consent; it relies on healthcare-provision and legal-obligation
grounds, and in most jurisdictions is *required* to keep dispensing records. Asking a patient to
consent to something the pharmacist must record by law would be incoherent.

The objection is about **who holds that basis**. In a pharmacy software relationship:

- the **pharmacy** is the controller — it decides why the data is held and holds the lawful basis
- the **software** is the processor — it has no basis of its own and acts on documented instructions

MedGuard currently avoids that split entirely, because the data subject and the account holder are
the same person. Storing a pharmacist's patients would make MedGuard a processor of someone else's
patient data, which requires: a written processing agreement with every pharmacy; assistance with
data-subject requests; breach notification to the controller; sub-processor disclosure (MedGuard
runs on Google Cloud); and deletion or return of all data at the end of the relationship.

None of that is unreasonable for a real product. It is simply not executable by an undergraduate
project — you cannot sign processing agreements with pharmacies — and without them the *pharmacy*
would be outsourcing unlawfully. The correct statement is not "the pharmacist needs consent". It is
**"MedGuard cannot lawfully be the place that data lives until it can be a processor, and it
cannot be one yet."**

### 3.2 Rights — an unlinked record is one its subject cannot reach

Leaving patient accounts unlinked was proposed as the *simpler* option. It is the more dangerous
one. A pharmacist's patient with no account:

- has given no consent, and cannot — the pharmacist cannot consent on their behalf
- cannot see what is held about them
- cannot correct it
- cannot erase it
- may never learn the record exists

Linking accounts would at least restore visibility and an erasure path. Not linking removes both.
In-person verbal consent does not fix this: MedGuard would have no record of it, no way to verify
it, and the rights gap survives regardless.

### 3.3 Clinical — a stored regimen goes stale, and a stale clean result is a false one

This objection has nothing to do with law and may be the strongest of the three.

"We only store what they already manage" describes a **second copy** of a medication list whose
authoritative version lives elsewhere — the pharmacy's own system, or paper, or the patient's
memory. Nothing keeps the copy current. A prescription changes; the pharmacy's record updates;
MedGuard's does not. Weeks later the pharmacist opens the row, runs the check, and gets a clean
result describing a regimen the person is no longer on.

MedGuard exists to keep two answers apart: *"no known interaction"* (the data was consulted) and
*"not in the reference data"* (no lookup happened). A stale list introduces a third:

> **a lookup happened, against the wrong facts.**

It renders identically to a finding and is not one. A tool that stores regimens it cannot keep
current manufactures that answer on purpose.

### 3.4 Scope

No objective in the report asks for it. Objectives 1–7 cover the import, the severity rule, the
API/MCP/frontend, the enquiry layer, testing and performance, usability and security, and a
restricted public view. A pharmacist-managed patient list is not among them.

---

## 4. Why the MedGuard patient's own list *is* fine

Judged on its own, the patient dashboard is lawful and not marginally so:

| Property | How it is achieved |
|---|---|
| Data subject **is** the account holder | `patient_medications → patients → app_users` |
| Consent by affirmative act | The user adds a medicine to their own list |
| Withdrawal as easy as giving | Remove the medicine, or `DELETE /api/me` and everything cascades |
| No bundling | `/compare` works with no account at all, so declining costs only the feature that needs the data |
| Minimisation | No column for name, DOB, address, contact number, national identifier, dose, frequency or prescriber |
| Not free text | A recorded medicine is a foreign key into the public `drugs` table |
| Access control | Every route derives the owner from the verified token, never from the request |
| Erasure | Outright row deletion — no soft delete, no history of prior contents |

**The recognisable comparator:** legally, this is a *self-tracking health app* — the same category
as a symptom diary or a fitness tracker, where a person records their own health data for their own
use. It is **not** a clinical record system. The difference is entirely in who does the recording.

### 4.1 "They typed it themselves" is not the rule

Self-entry is necessary but **not sufficient**, and this distinction should survive into the report.

Self-entry buys exactly two things:

1. a lawful basis is *available*, because a data subject is present to give it
2. data-subject rights are *exercisable*, because it is their account

Those are the two the pharmacist version fails. Every other obligation applies regardless of who
typed the data: **minimisation**, **purpose limitation**, **security**, **retention**.

The test that shows why: a user could voluntarily type their full name, address, prescriber and
diagnosis into a free-text field. They "inputted it themselves." That would not make holding it
lawful — it would be excessive collection, producing a far higher-risk dataset for no purpose.
Consent does not launder unnecessary data.

---

## 5. What the login actually gates

Measured against the routes, not from memory.

| Level | Decorator | Routes |
|---|---|---|
| **None** | — | `GET /health`; `GET /api/public/drugs`; `GET /api/public/drugs/:name` (identity only, never the interactions table) |
| **Any account** | `authenticate` | `GET /api/auth/me`; `GET\|POST\|DELETE /api/me/medications`; `GET /api/me/medications/check`; `POST /api/me/pharmacist-application`; `DELETE /api/me` |
| **Pharmacist** | `authenticateClient` (pharmacist token **or** service key) | `GET /api/drugs`, `/api/drugs/:name`; `POST /api/drugs/parse`; `POST /api/interactions/check`; `GET /api/interactions/:drug`; `GET /api/classes/:atc` |
| **Pharmacist, service key refused** | `authenticatePharmacist` | `POST /api/chat` |

**What is gated is scope, not secrecy.** All three levels get the same severity values from the
same fixed lookup. What changes is the width of question permitted:

- anonymous — no interaction questions at all
- MedGuard patient — interactions among the medicines they declared themselves
- pharmacist — any drugs, any combination, plus natural-language enquiry

**The two gates exist for two different reasons**, which is what justifies having two rather than
one:

- the **patient login is a privacy control** — nothing behind it is dangerous to the person holding
  the account, since it is their own list. It protects their data from other people.
- the **pharmacist gate is a safety and ethics control** — Section 1.5 argues that severity is not
  something a layperson can act on safely at arbitrary scope. The DDInter non-commercial licence
  also argues against exposing the whole interaction table anonymously.

### 5.1 One asymmetry worth knowing

`authenticatePharmacist` guards exactly one route: `POST /api/chat`. Everything else
pharmacist-facing uses `authenticateClient`, which also accepts the service key.

That is deliberate. The agent must reach the **data** routes with the service key — that is the
whole MCP topology. Nothing should reach the **chat** route with it, or the agent could call back
into itself, and any service-key holder could burn model tokens. Data routes are cheap and
idempotent; the enquiry route costs money per call and must be attributable to a real person.

Not currently written down anywhere. Worth a sentence in report §4.4.

---

## 6. Honest limitations to state rather than fix

Neither is a defect. Both should be stated plainly rather than overclaimed.

**The shelf is a speed bump, not a wall.** Nothing prevents an account holder adding two arbitrary
drugs and using the dashboard as a general interaction checker, up to the 25-drug `MAX_SHELF` cap.
The real constraint is *"arbitrary querying requires an invited, attributable account, and is
capped"* — not *"a patient can only ask about their own regimen."* Claiming the stronger version
would be the kind of overstatement the report is otherwise careful to avoid.

**Staleness applies here too, less severely.** A MedGuard patient's own list can also drift out of
date. The difference is degree, not kind: the account holder knows what they currently take and is
the one person positioned to notice the list is wrong, where a pharmacist checking a row last
touched months ago has no such signal. `added_at` is already stored, so surfacing the date is the
cheap mitigation whenever the feature freeze lifts.

---

## 7. Open items

| Sev | Item | Fix |
|---|---|---|
| **L** | `patient_medications.note VARCHAR(200)` — a free-text column on the health-data table. Nothing writes it, but `services/users.js:167` selects it and `routes/me.js:31` declares it in the response schema, so it is in the published OpenAPI contract | **Drop the column** and remove it from the query and route schema. It is the one place the minimisation claim leaks, and deleting it makes report §1.4 and Appendix I exactly true rather than nearly true. A data-protection fix, not a feature |
| **M** | No usability task covers `/dashboard`. A whole user tier has no evidence behind it | Add a task to `appendices/usability-protocol.md` **before** the sessions run. Costs an edit and nothing else — the highest-value item here |
| **L** | Report §5.3 says "patient records were removed" while `patients` and `patient_medications` exist in Figure 2 | One clarifying clause wherever the phrase appears, using the §1 vocabulary. What was removed was third-party records; what exists is a person's own list |
| **L** | The patient dashboard is not in objectives 1–7 | A paragraph in Appendix A, which already records three things the proposal got wrong |

---

## 8. Alternatives considered and rejected

Recorded so a later session does not re-litigate them.

| Proposal | Verdict | Reason |
|---|---|---|
| Pharmacist dashboard listing their patients | **Rejected** | §3 above. Also rebuilds the table whose removal §5.3 claims credit for |
| Split the patient surface into a separate website | **Rejected for now** | Copies the WebMD/Medscape and NHS/BNF pattern without the commercial forces that produced it. Does not remove the health-data burden, it relocates it across two deployments with the same obligations. The underlying problem was a missing objectives paragraph, not an architecture fault. **Belongs in Future Work**, where it reads well |
| Remove login entirely and ship a pure reference tool | **Rejected** | Fails Objective 3 outright ("authentication on every route that exposes interaction data") and half of Objective 6. Would delete §5.3's tier reasoning, §1.4's data-protection analysis, Appendix I, §4.10's credential constraint, and a large share of the API test suite. Also contradicts §1.5, which argues severity is unsafe for a layperson at arbitrary scope |
| Saved regimens under a pharmacist-chosen label, no patient identity | **Viable, not scheduled** | Dodges §3.1 and §3.2 structurally: the account holder remains the data subject, so no processor relationship arises. Reuses the shelf storage, `MAX_SHELF` and `InteractionReadout` — roughly a day. Residual risk: a free-text label is a field someone can type a real name into, so the boundary is a design intent rather than a guarantee. **Only after the ethics and grounding evaluations are unblocked** |

---

## 9. Ready-to-paste report text

Not inserted — the main body is over the word limit and what to spend words on is the author's call.

**For §1.4 (Legal), ~70 words:**

> Storing a pharmacist's own patient list was considered and rejected. Consent is the wrong lens,
> since a pharmacy's records rest on healthcare-provision and legal-obligation grounds; but that
> basis belongs to the pharmacy as controller, and MedGuard would hold the data as its processor, a
> role requiring a processing agreement with each pharmacy that this project cannot execute.
> Independently, a stored regimen nothing keeps current would let the tool return a clean result
> against facts that had changed.

**For §1.4 or Appendix I, the sufficiency point, ~45 words:**

> The medicine list is lawful to hold because the data subject and the account holder are the same
> person: consent is given by an affirmative act, withdrawal is a single deletion the user performs
> themselves, and the schema restricts what is recorded to a foreign key into the public drug
> table. Self-entry is what makes consent available and rights exercisable; it is not on its own
> what makes the processing lawful.

**For §4.4, the decorator asymmetry, ~40 words:**

> The enquiry route is the only one refusing the service key. The agent must reach the data routes
> with it, but nothing should reach the enquiry route with it: the agent could otherwise call back
> into itself, and a key holder could incur model costs that no person is accountable for.
