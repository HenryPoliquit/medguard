# MedGuard — design records and audits

Index only. Every document here is dated, and the ones that describe a system MedGuard no longer
is have moved to [`archive/`](./archive/).

**Read these. Skip the archive unless something below sends you there.**

---

## Current

- **[`deployments.md`](./deployments.md) — what is live and how it got there.** Every release, GCP,
  Firebase, Cloud SQL and backups. Read it before any deploy or Cloud SQL work.
- **[`2026-10-24-data-completion-spec.md`](./2026-10-24-data-completion-spec.md) — data
  completion before the November demo.** DDInter's website harvested and imported beside its
  files, products recovered by checked text rules, held-back products stored with a truthful
  reason, every product's strength, form and route, and a demo that fails plainly. Built to
  its [plan](./2026-10-24-data-completion-plan.md) on 2026-10-24 and 25; the measured
  [record](./2026-10-25-data-completion.md) holds the figures. Demo-day steps:
  [`demo-runbook.md`](./demo-runbook.md).
- **[`2026-10-31-formulary-record-spec.md`](./2026-10-31-formulary-record-spec.md) — the
  formulary record.** A medicine page says what the published documents show about its PNDF
  listing, and a Formulary page lists the changes by DOH circular and every name in either
  edition. Built to its [plan](./2026-10-31-formulary-record-plan.md); the circulars read, and
  what was left out and why, are the [record](./2026-10-31-formulary-record.md).
- **[`2026-11-02-ui-redesign-spec.md`](./2026-11-02-ui-redesign-spec.md) — the UI redesign.** One
  type family, a highlighter-pink accent, every state designed, and each page's layout chosen from
  a reference for that kind of page. The [audit](./2026-11-01-ui-audit.md) is why; built to its
  [plan](./2026-11-02-ui-redesign-plan.md). Website only.
- **[`2026-11-04-phone-tablet-spec.md`](./2026-11-04-phone-tablet-spec.md) — phones and tablets.**
  The research, the tab bar and the rules for each width, and where the build differs from the
  mockups. The desktop did not move.
- **[`2026-11-05-medicine-photos-plan.md`](./2026-11-05-medicine-photos-plan.md) — box photos.**
  A photo of a registered box on its Brand page, the administrator's page to manage them, then
  professionals sending photos for review. Its own spec, in two phases released separately.
  Phase 2 was built to the [photo contributions plan](./2026-11-14-photo-contributions-plan.md).
- **[`2026-10-26-data-presentation-spec.md`](./2026-10-26-data-presentation-spec.md) — data
  presentation.** Compare with forms and strengths, Check saying what was entered, and the public
  Medicines section. Built to three plans: [Check](./2026-10-26-check-plan.md),
  [Compare](./2026-10-26-compare-plan.md) and [Medicines](./2026-10-26-medicines-plan.md).
- **[`2026-10-27-professional-access-spec.md`](./2026-10-27-professional-access-spec.md) —
  professional access.** Doctors, nurses and pharmacists, and the administrator's page that
  decides applications. Built to its [plan](./2026-10-27-professional-access-plan.md).
- **[`2026-10-27-combination-names-spec.md`](./2026-10-27-combination-names-spec.md) —
  combination names** such as Co-amoxiclav. Built to its
  [plan](./2026-10-27-combination-names-plan.md).
- **[`2026-10-29-brand-page-and-history-spec.md`](./2026-10-29-brand-page-and-history-spec.md) —
  the brand page, formulary history and US label facts.** Built to three plans: the
  [brand page](./2026-10-29-brand-page-plan.md), the
  [November 2022 formulary](./2026-10-29-pndf-2022-plan.md) and
  [US labels](./2026-10-29-us-labels-plan.md).
- **[`2026-10-31-page-reorganisation-spec.md`](./2026-10-31-page-reorganisation-spec.md) — each
  page does one job.** The [page audit](./2026-10-31-page-audit.md) is why; built to its
  [plan](./2026-10-31-page-reorganisation-plan.md).
- **[`2026-11-01-deferred-items-plan.md`](./2026-11-01-deferred-items-plan.md) — the deferred
  review items fixed before the demo.**
- **[`2026-11-06-admin-area-spec.md`](./2026-11-06-admin-area-spec.md) — the admin area**, a side
  panel and an Overview. Built to its [plan](./2026-11-06-admin-area-plan.md).
- **[`2026-11-06-email-domains-spec.md`](./2026-11-06-email-domains-spec.md) — work-email domains
  managed from the website.** Built to its [plan](./2026-11-06-email-domains-plan.md).
- **[`report-notes.md`](./report-notes.md) — running notes for the December report**, one
  entry per change as it lands.
- **[`2026-11-24-consistency-sweep.md`](./2026-11-24-consistency-sweep.md) — statements that no
  longer matched the system**, what each now says, and what is not live yet.

- **[`2026-10-22-ph-fda-brands-spec.md`](./2026-10-22-ph-fda-brands-spec.md) — Philippine brands
  from the FDA register, designed and built.** Project 2 of 2: every current Philippine drug
  registration whose ingredients DDInter holds becomes a product, with the FDA's supply classes,
  and Compare opens on the Philippines and says "registered". Approved by the owner on
  2026-10-22, built to its [plan](./2026-10-22-ph-fda-brands-plan.md) on
  `feature/ph-fda-brands`, merged into `main` and `develop` with the repository migration of
  2026-10-24, and on Cloud SQL and deployed since 2026-10-23. The
  [import record](./2026-10-23-ph-fda-import.md) holds the harvest, the funnel, the 66 checked
  corrections, what was held back and the coverage.

- **[`2026-10-21-combination-products-spec.md`](./2026-10-21-combination-products-spec.md) —
  combination products, designed and built.** One product model, so that a brand can hold
  several ingredients:
  - every brand source is rebuilt into it;
  - Check and Compare are redesigned for combinations;
  - two products holding the same ingredient raise a warning;
  - ingredients DDInter lacks are kept on a list.

  Project 1 of 2; the Philippine FDA import is project 2. Approved by the owner on 2026-10-21.
  Built on 2026-10-22 to its [plan](./2026-10-21-combination-products-plan.md) and rolled out
  the same day; §10 records the result, the final review, the measured figures and the rollout.

- **[`2026-10-21-pndf-import.md`](./2026-10-21-pndf-import.md) — the DOH formulary, imported.**
  The record covers:
  - what the September 2026 PNDF release contains;
  - the matching rules;
  - the measured result: 443 drugs flagged, and 20.8% of their pairs not checkable;
  - the names still open for a pharmacist;
  - the source errors worth reporting to DOH.

  On Cloud SQL and deployed since 2026-10-21.

- **[`2026-10-21-pndf-names-spec.md`](./2026-10-21-pndf-names-spec.md) — the PNDF's names,
  corrected.** The owner's "Wrong spellings we correct" made into a design:
  - every name swept against RxNorm, and ten misspellings checked against WHO's ATC index;
  - identity through RxNorm, with the PNDF's ATC class as a second key;
  - the generated alias file that makes the PNDF's names searchable.

  Its [plan](./2026-10-21-pndf-names-plan.md) has seven tasks.

- **[`2026-10-10-improvement-audit.md`](./2026-10-10-improvement-audit.md) — what is left, and
  what to improve.** Status board (branch, data, report, deployment, release blockers, where
  `CLAUDE.md` is now wrong); the PNF-EML PDF measured against MedGuard (88% of drug entries
  resolve, 44 absent from DDInter, about 20 alias candidates, 23.7% of PNF pairs not checkable);
  the logo-versus-palette decision; ranked security, layout and motion findings.

- **[`2026-10-10-brand-redesign-spec.md`](./2026-10-10-brand-redesign-spec.md) — the approved
  redesign.** "Prescription ink" palette (brand hue chosen away from every clinical colour),
  split M-shield logo, working pages as an instrument, motion only where it explains a change.
  Its [implementation plan](./2026-10-10-brand-redesign-plan.md) has eight tasks with exact code, plus the
  choices the spec left open.

- [`2026-10-02-pharmacist-feedback-plan.md`](./2026-10-02-pharmacist-feedback-plan.md) — generic
  names first, categories, more sources (PNF, dm+d). Steps A1, A2 and A5 are built on
  `feature/generic-first-search`.

- **[`2026-09-20-audit.md`](./2026-09-20-audit.md) — the measured state as of 20 September.** Every figure the
  project asserts about itself, re-measured by command: 253 tests, the data counts, 11,027 report
  words. Carries the drift it found and fixed, the verification that no credential has ever been
  committed, **the record that `docs/report/` is now its own git repository**, and the
  **pending public-release migration** — rename the remote, push the rewritten history to a fresh
  one at the same URL, and the licence and demo-account blockers that come first.

- **[`2026-09-20-critique.md`](./2026-09-20-critique.md) — read before defending the premise.**
  Adversarial pass on what MedGuard is rather than what it says. Four measured findings: the third
  negative it does not distinguish (four of ten well-known pairs return "no known interaction"),
  the 18.6% of amber resting on DDInter's own "Unknown", the absence of any Philippine data in a
  tool built for Philippine pharmacies, and the ceiling the CC BY-NC-SA licence puts on the
  product. §7 lists what is right and must not be "improved".

- **[`2026-08-31-patient-data-boundary.md`](./2026-08-31-patient-data-boundary.md) — read before
  touching anything named "patient".** The word does two incompatible jobs in this repo. A
  **MedGuard patient** is an account holder recording their own medicines, and is stored; **a
  pharmacist's patient** is a person at a counter, and is never stored. Carries the vocabulary, the
  invariant, why a pharmacist-managed patient table was rejected, the exact login-gating map, the
  honest limitations, and the alternatives already considered so they are not re-litigated.

- **[`2026-08-30-work-plan.md`](./2026-08-30-work-plan.md) — start here to do work.** The ordered
  task list T1–T9, all complete, each with what was done and what it found. Its live half is the
  **"What is left"** backlog at the end: the F-items, the A/B items, and the operational notes.
  Also carries the T2a record — the deployed database had three tables instead of eight because
  `db:schema` had never been run against Cloud SQL, and nothing detected it.

- [`2026-08-30-audit-and-roadmap.md`](./2026-08-30-audit-and-roadmap.md) — third full pass. What to
  remove, what to improve, and what is deliberate and must be left alone. The A- and B-numbered
  findings the work plan's backlog refers to are defined here.

- [`2026-08-30-feature-research.md`](./2026-08-30-feature-research.md) — proposed features with the
  data-source research behind each: multi-jurisdiction brand names (PH · SG · UK · US), combination
  products, legal supply status, a second interaction source for the ATC categories DDInter omits,
  offline support, Filipino localisation, a printable counselling sheet, and registration
  verification. The PH FDA licence question lives here.

---

## Archive

[`archive/`](./archive/) holds the **2026-07-25** audit: the pass narrative plus its four detailed
reports. It describes a MedGuard that stored no personal data, had no account tiers, no
country-scoped brands, and was not deployed. Almost every finding in it is marked **Fixed**.

**Do not read it to understand the current system.** Go there only for:

| You need | Read |
|---|---|
| The agent→MCP authentication decision and its rejected alternatives | [`archive/infra-docs.md`](./archive/infra-docs.md) |
| Evidence of project management for report Appendix F | [`archive/2026-07-25-audit.md`](./archive/2026-07-25-audit.md) |
| What the July remediation roadmap contained, and why some items were left unapplied | [`archive/2026-07-25-audit.md`](./archive/2026-07-25-audit.md) |

For the current system, `CLAUDE.md` is the source of truth.
