# Improvement audit: what is left, the PNF list, brand, security, layout, motion

**Date:** 2026-10-10 · **Type:** audit · **Status:** findings only. No product code was changed.

> **Decisions taken after this audit (2026-10-10, owner):**
> - **Model: `gemini-3.6-flash` ships.** Done in the agent's code defaults, `.env.example`,
>   README, `CLAUDE.md`, the progress tracker and the report Markdown (§5.5, Appendix D). The
>   `.docx` still needs the hand carry-across.
> - **Cloud SQL is out of scope for now.** Fix the local database first, then rebuild Cloud SQL
>   from scratch. §1.4 and the Cloud SQL halves of S5 wait for that.
> - **The name stays.** It comes from the original project this one improves on, so §3.3 is
>   answered. `medguard.app` still is not ours: S4 and L13 stand.
> - **Brand: palette A "Prescription ink", logo 1 "Split M-shield", the two-register layout and
>   the motion plan, all approved.** Options and live demos:
>   https://claude.ai/artifact/G2UzSdq4LYHvki3fvgsvvL. Spec:
>   [`2026-10-10-brand-redesign-spec.md`](./2026-10-10-brand-redesign-spec.md).
> - **S5 done locally:** the API now logs in as `medguard_app` (read reference data, write
>   accounts only); scripts and fixtures use `DB_ADMIN_*`. 137 API tests pass on it.
> - **Rebuild rehearsed** (`npm run db:rebuild`, 47 s, into a scratch database, then dropped):
>   drugs and all 160,235 interactions reproduce exactly. It also exposed wrong drug identities in
>   the committed RxNorm cache (Hydrocortisone recorded as "lactate", Chlorpheniramine as
>   "chlorine", Omeprazole as esomeprazole, among others), present locally and on Cloud SQL. That
>   must be fixed before the fresh deploy; see the `CLAUDE.md` gotcha.
> - **Identity errors fixed (2026-10-11), locally; Cloud SQL still holds them until the fresh
>   deploy.**
>   - A rescan of all 1,939 drugs found more than the rehearsal had: 18 generics shared by
>     different drugs, and a further 101 entries anchored on a salt form with partial brand
>     lists.
>   - Enrichment now trusts exact RxNorm matches only and takes name, brands and classes from
>     the concept matched. The HSA importer assigns a shared ingredient by rule.
>   - The local enrichment was re-derived from the corrected cache: generic 98.6% (was 96.4%),
>     ATC class 90.4% (was 87.9%), US brands 73.9% (was 72.0%).
>   - The report still quotes the old figures (abstract, §5.4, the conclusion and the
>     data-provenance appendix); that update is the owner's call.
> - **S1, S2 and S3 fixed (2026-10-11), on `fix/security`; not yet deployed.**
>   - S1: deletion re-authenticates, then erases the rows, then the Firebase sign-in.
>     Verified end to end with throwaway accounts.
>   - S2: `trustProxy` trusts only the immediate peer. The audit's suggested `1` would have
>     been wrong: Fastify 5.12 treats a hop count as "trust nothing", one shared bucket.
>   - S3: patches applied (the API and MCP have no production advisory left, the API through
>     firebase-admin 14); Node 24 in the images, CI and `engines`. The website's four
>     remaining highs are Firestore's bundled gRPC, which no Firebase release fixes and
>     which the build was checked not to contain.
>   - Found while verifying: no DELETE from the website ever reached the API (an empty JSON
>     body with a JSON content type is a 400 in Fastify), so neither account deletion nor
>     removing a medicine had ever worked; and a reload of a signed-in page redirected to
>     /login, because the router started before the session was restored. Both fixed.
> - **Redesign implemented** per [the plan](./2026-10-10-brand-redesign-plan.md) on `feature/prescription-ink`: answers L1, L4 (Ask), L5–L9 and M1–M8. Still open from §5: L4 (Compare and typeahead), L10–L15.
> - **L2 fixed 2026-10-11** in `db:enrich`: the display class is chosen on a rule. The rule,
>   in order: the route a variant is named for; then systemic before route-specific; then a
>   named group before an "Other …" catch-all; then the code. 79 drugs changed, each one
>   reviewed. Ibuprofen and indomethacin are NSAIDs again, celecoxib a coxib rather than an
>   antineoplastic, and 70 route variants show their route's class (topical lidocaine was an
>   antiarrhythmic, eye-drop chloramphenicol a gynaecological antibiotic). The PNF's ATC can
>   still take precedence for PNF drugs on 23 October (§2.8). Applied to Cloud SQL the same
>   day; its display classes match local, and the live API serves them.
> - **L3 / plan A3 decided and built 2026-10-11**, without a `display_name` column: after a
>   search, every surface shows the name the medicine was found by (Biogesic, Aspirin) with
>   the reference name beneath. The shelf keeps it as `patient_medications.label`, stored only
>   if it names the same drug. Cloud SQL rebuilt the same day from committed inputs; its
>   reference data matches local in content.

Six questions, answered from commands rather than documents: what is still open, what the
Philippine National Formulary (PNF-EML, November 2022 PDF) tells us before the Excel arrives on
**23 October**, whether to redraw the logo or recolour the site, and what to improve in security,
layout and motion.

How it was measured: the four test suites on this branch; the local database; a production build;
the SPA driven in headless Chrome at 1440 and 390 px wide (including a faked signed-in state fed a
real `/api/interactions/check` envelope from the local API); read-only `gcloud` reads of the
deployed configuration; and three unauthenticated GETs against the deployed API. Screenshots and
scripts are in the session scratchpad, not committed.

---

## 0. The short version

Ranked by value per hour. Each links to its finding.

| # | Do this | Why | Effort |
|---|---|---|---|
| 1 | Start Cloud SQL and take an export (§1.4) | The deployed API answers 503 on `/health` and 500 on every public route. It was also found stopped on 20 September, and the usability study needs it running | 10 min |
| 2 | Fix account deletion (S1) | "Delete my account and data" never deletes the Firebase account, so the email survives and signing in again recreates the account. The privacy page says otherwise | 1 h |
| 3 | `trustProxy: 1` (S2) | Every per-IP rate limit, including the public routes, can be bypassed with a fake `X-Forwarded-For`. **Confirmed on the deployed API** | 15 min + verify |
| 4 | Remove the paper overlay from on top of content (L1) | Text in the bottom 40% of long pages is washed out: measured ink (74,67,56) becomes (152,144,130). This includes the last findings on `/check` | 15 min |
| 5 | Stop showing ibuprofen as a "cardiac preparation" (L2) | The public Compare page tells the public that Advil is "Other cardiac preparations" (C01EB) | 1–2 h |
| 6 | Seed about 20 PNF aliases now (§2.4) | "Sodium valproate", "Aciclovir", "Suxamethonium", "Calcium folinate" and others are what Philippine prescriptions say, and today they are "not in the reference data" | 1 h + pharmacist check |
| 7 | Patch dependencies, move off Node 20 (S3) | 2 high production advisories in the API with non-breaking fixes. Node 20 reached end of life on 30 April 2026 | 1 h |
| 8 | Fix the contact address and the privacy notice (S4) | `contact@medguard.app` is on another company's domain, which has no mail server. The notice says "no name" but the pharmacist application stores name and PRC licence number | 1 h |
| 9 | Decide the logo (§3) | Three different renderings of one raster mark, none in the site's palette | decision, then about 2 h |
| 10 | Shorten page transitions, fix the underline animation (M1, M2) | Every navigation costs 800 ms of fading. The hero underline squashes its own text | 30 min |

---

## 1. What is left

### 1.1 This branch, `feature/generic-first-search`

- **Built, uncommitted, green.** A1 (brand demoted to subtitle), A2 (generic-first ordering) and A5
  (tests) from [`2026-10-02-pharmacist-feedback-plan.md`](./2026-10-02-pharmacist-feedback-plan.md).
  The suites pass on the working tree: **API 135, SPA 78, MCP 42, agent 14 = 269**, lint clean.
  The report's Appendix F says 266, and the 3 extra tests come from this branch.
- **Two lockfiles are modified for unrelated reasons** (`medguard-mcp/package-lock.json`: `hono`
  4.13.1 → 4.13.7; `medguard/package-lock.json`). Commit them separately from the feature.
- **A3 (preferred display name) is undecided**, and it is now the most visible problem in the UI,
  not a nicety. See L3.
- **A4 (widen the INN aliases) is unblocked by the PDF.** See §2.4. It does not need to wait for
  23 October.
- The feedback plan's own file is untracked. Commit it with this audit.

### 1.2 Data

- **PNF Excel, 23 October.** Plan C in the feedback plan stands. The PDF answers most of what was
  "unverified" (§2): generic names, controlled-drug markers (A1/A2), bioequivalence (B), reserve
  antimicrobials. It has **no ATC codes**, so the class work (plan B) still needs the Excel.
- **Philippine brands are still zero.** The PNF is generic-only, so the import fixes names and
  coverage flags, not brands. The critique's Finding C stays open until a PH FDA source is
  imported, or until the report's claim is narrowed.

### 1.3 The report (separate repository at `docs/report/`, clean working tree)

| Item | State on 2026-10-10 | Verify |
|---|---|---|
| Length | **11,931 / 10,000, over by 1,931.** It was 1,027 over on 20 September. Evaluation is 3,765 against 2,000 | `python docs/report/wordcount.py` |
| Usability study (Objective 6) | Not run. Results table empty (P1–P5). Decision on asynchronous delivery still deferred | `appendices/usability-protocol.md` |
| Grounding criterion 4 | "not yet scored" in Appendix D | read the 30 answers, no model calls |
| Report says flash-lite ships | **The deployed agent runs `gemini-3.6-flash`** (Cloud Run env `MEDGUARD_AGENT_MODEL`). §5.5 says "MedGuard ships gemini-3.1-flash-lite". One of the two has to change | `gcloud run services describe medguard-agent` |
| Phase 1 corrections | Done in the Markdown. Still to carry into the hand-edited `.docx` | PLAN §1.8 |
| Screenshots (F4) | Still cited by nothing. Decision pending | `grep -i screenshot 0*.md` |
| Table of contents, signature | Manual, at submission | `CLAUDE.md` one-way flow |

### 1.4 Deployment

- **Cloud SQL `medguard-db` is STOPPED** (activation policy `NEVER`), as the report's PLAN also
  found on 20 September. Deployed `/health` → `503 {"db":"down"}`, `/api/public/drugs` → `500`.
  Last export `medguard-2026-09-20.sql.gz`.
  Restart before any demo or study session (report PLAN §0.2 has the commands), and either leave
  it running or correct `CLAUDE.md`.
- **Agent model drift**: see the table above. If flash-lite is still the decision, redeploy with
  `MEDGUARD_AGENT_MODEL=gemini-3.1-flash-lite`. Otherwise update `CLAUDE.md` and §5.5.
- **Leftover "Gemini API Key"** with no application restriction, and the Generative Language API
  still enabled, although the agent uses Vertex. See S7.

### 1.5 Before the repository goes public (unchanged since 20 September, none done)

1. No `LICENSE`, no `medguard-api/db/data/README.md` (the repo ships all eight DDInter CSVs under
   CC BY-NC-SA 4.0).
2. `pharmacist@medguard.demo` still to delete or rotate. The Firebase browser key still has **no
   HTTP-referrer restriction**.
3. Remote migration: `main` is 32 ahead of `origin/main`; `develop` has diverged (29 ahead, 19
   behind) because of the history rewrite.

### 1.6 Where `CLAUDE.md` is wrong today

Each of these is contradicted by the live configuration, so they mislead the next session.

| `CLAUDE.md` says | Actually |
|---|---|
| "Client-side self-signup is DISABLED … and it must stay that way" | `client.permissions` is empty: **signup is enabled**, and `SignupView.vue` exists to use it. With the two tiers, signup is no longer the access boundary, so enabled may be right. But the doc, the login page ("Request access") and the code have to agree |
| "Google sign-in … the provider is not enabled yet" | The `google.com` IdP is **enabled** |
| Cloud SQL "Left RUNNING deliberately since 2026-09-05" | **STOPPED** |
| Shipping model is flash-lite, "what `MEDGUARD_AGENT_MODEL` should be set to on Cloud Run" | Cloud Run runs **gemini-3.6-flash** |
| `InteractionReadout.vue:101` comment: "no bulk file for four ATC categories" | Six |

The progress tracker (`docs/progress-tracker.md`) still carries unticked proposal-stage items
(§2, §3, "Proposal submitted and approved"). Tick them or drop them.

---

## 2. The PNF-EML PDF, measured against MedGuard

### 2.1 Method, and its limits

The PDF (66 pages, "as of November 02, 2022", 8th edition list) was text-extracted with `pypdf`.
The alphabetical list on pages 15–63 was parsed heuristically: entry names run up to the route
label (`Oral:`, `Inj.:` …), parenthetical synonyms are kept, `+` splits combinations, and flags
are stripped. Each name was matched **exactly, case-insensitively, on `drug_name`, `generic_name`
and `alt_names`**, which is the three-column rule `import-hsa.js` uses and plan C adopts. Brand
names were not used. Absences were confirmed against the raw DDInter CSVs, not just the database:
none of the absent drugs below appear anywhere in `db/data/ddinter/*.csv` (warfarin, as a
control, appears on 1,256 lines).

The parse is heuristic. Counts are ±a few entries, and every name in the tables below was checked
by hand.

### 2.2 Results

| Measure | Value |
|---|---|
| Entries parsed | 642 (plus 12 "see" cross-references, e.g. *Adrenaline (see Epinephrine)*) |
| Not drugs MedGuard could hold (vaccines, sera, IV fluids, nutrition, contrast media, herbal) | 136 |
| Drug entries | about 505 |
| **Resolve today** | **443 (88%)** |
| Differ only in naming (fixable with aliases or corrections, §2.4–2.5) | 18 (4%) |
| **Absent from all eight DDInter files** (§2.6) | 44 (9%) |
| Distinct MedGuard drugs the PNF resolves to | 415 |
| Of those with an ATC class, wholly inside C/G/J/M/N/S | 206 of 407 (51%) |
| Possible pairs among the 415 | 85,905 |
| Recorded interactions among them | 20,615 (1,247 critical, 19,368 caution) |
| **Pairs MedGuard reports as not checkable** (both drugs wholly unpublished, no row) | **20,360 (23.7%)** |

**What it means.** On the Philippine essential-medicines list, about one pair in four that
MedGuard can name is a pair it cannot check, and MedGuard says so through the third negative
rather than clearing it. That is the design working. It is also the clearest single number for
§5.4 and the critique's Finding A, now measured on a Philippine list rather than on DDInter itself.

The 44 absent drugs include things a Philippine community pharmacy dispenses daily:
**gliclazide, domperidone, betahistine, cinnarizine, butamirate, dydrogesterone, trimetazidine,
mebeverine, eperisone, tenofovir, permethrin**, plus carbidopa, tazobactam and sulbactam inside
common combinations. Each is correctly reported as "not in the reference data". It is a source
gap, not a bug.

### 2.3 Not an import bug

All 44 were grepped in the eight raw CSVs: zero lines each. The drugs are not in what DDInter
publishes for A B D H L P R V. For the ones whose class is in C/G/J/M/N/S (tenofovir, carbidopa,
betahistine …) that is the six unpublished files. Gliclazide (A10BB) and domperidone (A03FA) sit
in category A, which *is* published, so DDInter simply does not carry them.

### 2.4 Alias candidates (keys are exact `drug_name` values, as `inn-aliases.json` requires)

| Key in `medguard.drugs` | Add | Why |
|---|---|---|
| `Acyclovir` | Aciclovir | INN; PNF and BNF name |
| `Valproic acid` | Sodium valproate, Valproate sodium | How Philippine prescriptions write it |
| `Leucovorin` | Calcium folinate, Folinic acid | INN |
| `Clavulanic acid` | Potassium clavulanate | Salt as listed |
| `Succinylcholine` | Suxamethonium | INN/BAN |
| `Methimazole` | Thiamazole | INN |
| `Proparacaine (ophthalmic)` | Proxymetacaine | INN/BAN |
| `Leuprolide` | Leuprorelin | INN (PNF spells it "Leuproreline") |
| `Glycerin` | Glycerol | INN |
| `Phylloquinone` | Phytomenadione, Phytonadione | INN / USAN. Note the key: "vitamin K1" is already an alias of `Phylloquinone` |
| `Vitamin A` | Retinol | INN |
| `Isosorbide mononitrate` | Isosorbide-5-mononitrate | BAN form |
| `Aminosalicylic acid` | Para-aminosalicylic acid, PAS | Common name |
| `Edetate calcium disodium anhydrous` | Sodium calcium edetate | INN |
| `Ethanol` | Ethyl alcohol | Pharmacist to decide whether bare "Alcohol" belongs |
| `Pralidoxime`, `Sevelamer` | Pralidoxime chloride, Sevelamer carbonate | Salt forms as listed |

**Divalproex** → `Valproic acid` is pharmacologically defensible (same moiety) but needs a
pharmacist's yes. Two more fit better in matching code than in the alias file:

- **Punctuation**: "Interferon alfa 2B" vs `Interferon alfa-2b`, "Peginterferon alfa 2A",
  "Conjugated estrogen" vs `Conjugated estrogens`, "Phenoxymethyl penicillin". Compare on a
  normalised key with hyphens and spaces stripped, or accept these as importer corrections.
- **Salt suffixes**: "Atorvastatin calcium", "Rabeprazole sodium", "Timolol maleate",
  "Thiopental sodium", "Sodium nitroprusside", "Sodium hyaluronate", "Bedaquiline fumarate". These
  appear in the PNF and on Philippine prescriptions. A curated list is safer than a general
  salt-stripping rule, because salt sometimes is the drug (magnesium sulfate, potassium chloride).

### 2.5 PNF spelling errors: an importer correction map, not aliases

Anastrazole → Anastrozole · Lumefantrin → Lumefantrine · Latanoporst → Latanoprost · Polymixin B →
Polymyxin B · Ceftaxidime → Ceftazidime · Chlopheniramine → Chlorpheniramine · benyzylpenicillin →
benzylpenicillin. Check whether the Excel repeats them. A typo must never become a searchable
alias.

### 2.6 Must not be aliased (different drugs that look alike)

Hyoscine **butylbromide** ≠ scopolamine (hyoscine hydrobromide) · prothionamide ≠ ethionamide ·
N-acetylpenicillamine ≠ penicillamine · DMPS (unithiol) ≠ dimercaprol · epoetin beta ≠ epoetin
alfa · benzathine benzylpenicillin vs benzylpenicillin is a pharmacist's call.

Mapping any of these would be a false statement about the medicine, the same class of error the
alias-vs-brand rule exists to prevent.

### 2.7 Combination products need a decision, not an alias

"Co-amoxiclav" and "Co-trimoxazole" are what Philippine prescriptions say. Each names **two**
DDInter drugs (amoxicillin + clavulanic acid; sulfamethoxazole + trimethoprim). An alias maps one
name to one drug, so today both names come back unresolved, and so does pasted text containing
them. Options:

1. **A combination table** (name → ingredient list) expanded at resolution time, so the check runs
   both ingredients and reports the expansion visibly. This is still a fixed lookup: no severity
   is invented, the pair rows are DDInter's.
2. **Leave them unresolved** and have the "not in the reference data" message suggest the
   ingredients.

Recommendation: 1, scoped to the PNF's own combinations. `feature-research.md` already covers
combination products.

### 2.8 What to do now, and on 23 October

- **Now**: seed §2.4 after a pharmacist reads the list. Re-run `node db/seed-aliases.js` (it
  reports any key that matches nothing) and the integration tests. Answers the feedback plan's A4.
- **23 October**: confirm the Excel's columns, then build `db/import-pnf.js` as planned
  (three-column resolution, `--dry-run`, unmatched names reported). Use the §2.5 map for
  corrections, `drug_formulary` for the PNF/EML flag, and its ATC column to fill missing classes
  **and to pick the display class** for PNF drugs (L2).

---

## 3. Logo or palette

### 3.1 What is actually on screen

The mark is a raster: `medguard-logo.svg` is a Canva export wrapping two 1024 px PNGs, each
embedded twice, behind a luminance mask. 467 KB, 329 KB gzipped. It is a lavender-to-peach
gradient shield with an ECG trace and a slate-blue "MedGuard" wordmark. None of those colours exist
in the site, so each page bends it with a different CSS filter:

| Where | Treatment | What it looks like |
|---|---|---|
| Home hero (`HomeView.vue:200-206`) | `sepia(0.4) hue-rotate(70deg) saturate(0.7) brightness(0.85)` + multiply | Mauve-brown and sage |
| Login and signup aside (`LoginView.vue:248-253`, `SignupView.vue:211-216`) | `invert(95%) sepia(20%) saturate(300%)` | Green and orange, with the wordmark repeated directly under it |
| Favicon (`public/favicon.png`, 500 px, 131 KB) | none | The original purple, wordmark unreadable at 16 px |
| Navbar, empty states, figure stamp | an amber **℞** set in Fraunces | Already the site's real mark |

The home caption says "a shield, a pill, a promise". There is no pill. An ECG trace means cardiac
monitoring, not interactions.

### 3.2 Why redraw the mark rather than recolour the site

- The site's palette carries meaning: moss, amber and crimson are the severity scale, and the
  four tokens appear in 17 source files, the print sheet and the Vuetify theme. Recolouring means
  re-checking every severity contrast. Redrawing the mark touches one SVG and one favicon.
- The current mark cannot be used as a mark: it is not vector, not one-colour, and does not survive
  16 px or a printed sheet.
- `CLAUDE.md` already commits to preserving the Apothecary Editorial identity. Keeping it and
  ending the mismatch only works if the mark is what changes.

**One honest caveat about that identity.** Cream paper (#F4EFE6), a high-contrast serif and a
terracotta-like accent is one of the most common looks generated pages land on today, and the home
page's tracked uppercase eyebrows and "A · B · C" meta lines are its tells. Redrawing the mark is
the moment to make the identity specific to this product rather than to the style. The ℞ is
already that hook.

### 3.3 Decide the name first

`medguard.app` is live and belongs to someone else: "MedGuard – Medication Safety Scanner",
"AI-powered medication safety verification for nurses". Same name, adjacent product. The feedback
plan already lists the trademark check as "not researched", so this is the evidence. Two
consequences now: the contact address and the sitemap both point at that domain (S4, L13). Before
spending on a logo, decide whether "MedGuard" stays. A mark built on ℞ survives a rename. A
wordmark does not.

### 3.4 Options

| Option | Effort | Recommendation |
|---|---|---|
| **A. Redraw the mark in the existing palette.** A vector ℞ monogram in a square dispensing-label frame: one colour (forest), amber only as an accent. Favicon is the ℞ alone. Delete the three CSS filters and the 467 KB asset | ~2 h incl. favicon set | **Recommended** |
| B. Recolour the site to the logo (lavender, peach, slate) | Tokens + theme + severity contrast re-check across every view | No. The logo would still be a raster |
| C. Rename, then rebrand | Larger, and only if 3.3 says so | Decide 3.3 first |

The token change in L8 (a darker amber for text) is worth doing under any option.

---

## 4. Security and privacy

| # | Sev. | Finding | Fix |
|---|---|---|---|
| S1 | **High** | **Account deletion is incomplete.** `DashboardView.vue:251-261` calls `DELETE /api/me`, then signs out. Nothing calls Firebase `deleteUser`, and the API does not either (`routes/me.js:268-271` says "deleted by the client"). The email stays in Firebase Auth, and the next sign-in re-provisions an empty account. `PrivacyView` promises erasure. Under UK GDPR Art. 17 this is the gap a marker will find | Call `deleteUser(auth.currentUser)` after the API call, handle `auth/requires-recent-login` by asking for re-authentication, and add an error path (today a failed API call is unhandled). Or delete server-side with `admin.auth().deleteUser(uid)`, which needs `roles/firebaseauth.admin` on the API's service account |
| S2 | **High** | **Rate limits keyed on a client-chosen IP.** `app.js:23` sets `trustProxy: true`, so Fastify takes the left-most `X-Forwarded-For`, which the client writes. Verified locally (6 of 6 requests pass a limit of 2) and **on the deployed API**: the same fake IP counted 29 → 28, a new one reset to 29. The public routes' 30/min and the global 600/min are both bypassable, and every authenticated request runs a write transaction (`getOrProvisionUser`) on a `db-f1-micro`. With self-signup on, accounts are free | `trustProxy: 1` (Cloud Run appends the real address last). Verify after deploy by logging `request.ip` with a spoofed header. Consider skipping the provisioning upsert when nothing changed |
| S3 | **High** | **Patched releases exist and are not applied.** API production tree: 2 high (`@fastify/busboy`, `@grpc/grpc-js`) and `fastify` < 5.12.5 (DoS), all fixed by a non-breaking `npm audit fix`. 8 moderates clear with `firebase-admin` 14.5 (major, but the app only calls `initializeApp` and `verifyIdToken`). MCP: critical `proxy-addr`, high `@modelcontextprotocol/sdk` (both non-breaking fixes). SPA: high `vue`/`@vue/server-renderer` (fixable; no SSR here). The API and MCP images pin **`node:20.18.1-slim`, and Node 20 reached end of life on 30 April 2026** | `npm audit fix` in all three. Move images and CI to Node 22 LTS (`process.loadEnvFile` is fine there). Re-date report §5.3 |
| S4 | Medium | **The privacy notice is inaccurate in five places.** (1) "Two things, and nothing else" and "holds no name": the pharmacist application stores **full name, PRC licence number and workplace**, plus `chat_usage`, `last_seen_at` and `created_at`. (2) Request logs: Fastify logs IP and URL, including `/api/public/drugs?q=…` searches. (3) Backups: GCS exports have no lifecycle rule, so a deleted account persists in old exports indefinitely. (4) **"Last revised" is today's date** on Privacy and Terms (`useEditorialDate()`), so the revision date changes daily. (5) **`contact@medguard.app` cannot receive mail.** The domain has no MX record and belongs to another product (§3.3), yet the notice sends data-subject requests there | Rewrite the "What is stored" list. Add logs and backups with a retention period (and a bucket lifecycle rule to match). Fix the revision date as a constant. Use an address you control |
| S5 | Medium | **Least privilege.** The API connects as **`postgres`** (Cloud SQL superuser). All three services run as one service account holding `cloudsql.client` and `aiplatform.user`, so the API and MCP can call Vertex and the agent and MCP can reach Cloud SQL | A `medguard_app` role with `SELECT` on reference tables and DML only on account tables. That makes "the API never writes reference data" a database fact, in the project's own idiom. One service account per service |
| S6 | Medium | **The SPA is served with no security headers** apart from HSTS: no CSP, no `frame-ancestors`/`X-Frame-Options` (the login page can be framed), no `nosniff`, no `Referrer-Policy`. `/` is cached `max-age=3600` because the `no-cache` rule matches `/index.html` and not `/`. After a deploy, a cached shell can request asset hashes that no longer exist | Add a `headers` block for `**` in `firebase.json`: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, then a CSP shipped as `Content-Security-Policy-Report-Only` first. Starting point: `script-src 'self'`; `style-src 'self' 'unsafe-inline' fonts.googleapis.com` (Vuetify injects its theme stylesheet at runtime, and `theme.cspNonce` can replace the `'unsafe-inline'`); `font-src fonts.gstatic.com`; `img-src 'self' data:`; `connect-src` the API, `identitytoolkit`/`securetoken.googleapis.com`; `frame-src` the auth domain and `apis.google.com` for the Google popup. Make `**` no-cache and keep `/assets/**` immutable |
| S7 | Medium | **Unused credentials.** A "Gemini API Key" exists with no application restriction, and the Generative Language API is enabled. The agent uses Vertex, so both are dead weight that can bill if the key ever leaks. The Firebase browser key has **no referrer restriction** (audit §4 item 2, still open) | Delete the key, disable the API, add referrers to the browser key |
| S8 | Medium | **Account policy.** No password policy (Firebase default: 6 characters, matching `validation.js:22`), MFA disabled, self-signup enabled. That is fine for patients if intended, but it contradicts the docs (§1.6) | Set a password policy (12+ characters) and enforce it. Decide signup on purpose and say so in one place |
| S9 | Low | `auth.js:30` falls back to `projectId 'medguard-dev'` when `FIREBASE_PROJECT_ID` is unset: fail-open to a project ID you do not own. The comment at `auth.js:19-23` still describes the retired emulator and a key file | Throw in production when unset, as `CORS_ORIGIN` already does. Fix the comment |
| S10 | Low | `grounded` means "a curated tool ran", not "every claim came from it". A model can call `searchDrugs` and then free-write a severity. Only tool *arguments* are returned, not results. The agent's `InMemoryRunner` sessions are never deleted (`server.py:55-57`), so memory grows per question | Return the tool *results* and render the looked-up severities with `SeverityBlock` beside the prose, so the number the pharmacist reads is the API's, not the model's. Delete the session after each turn |
| S11 | Low | `/api/classes/:atc` passes `%` and `_` through to `LIKE`, and labels a prefix query with the first row's level-4 name (`classes.js:11,18`) | Escape wildcards. Label from an ATC names file (plan B) |
| S12 | Low | The public MCP endpoint shares one egress IP towards the API. Unauthenticated tool calls still consume that IP's bucket, which can starve the agent's lookups | Rate-limit in the MCP, or exempt the service-key path from the IP limiter |
| S13 | Low | MCP responses carry no security headers. `/health` echoes the upstream URL | `nosniff` is enough |

**Verified clean or right as is:** service-key comparison is constant-time; the tier boundary
(approved PRC record, verified domain, password provider) is enforced server-side and recomputed
per request; `/api/me/*` never takes another user's ID; the agent is private (`run.invoker` only
for the runtime account); helmet headers are on the API; no Firestore database exists behind the
enabled API; email-enumeration protection is on.

---

## 5. Layout, content and accessibility

| # | Sev. | Finding | Fix |
|---|---|---|---|
| L1 | **High** | **The paper overlay paints on top of content.** `.paper-bg::before` (`medguard.css:130-136`) is absolutely positioned with no `z-index`, so it covers every non-positioned element in `<v-main>`, fading to 60% `--paper-deep` at the bottom. Measured on Compare: brand-chip ink is (74,67,56) at the top of the list and **(152,144,130) at the bottom**. On `/check` with 10 criticals, the first card's title ink is (38,35,35) and **the tenth's is (88,83,79)**; positioned `.paper-card` panels are unaffected. The Dashboard's "Delete my account" link renders pink | Put the gradient into `.paper-bg`'s own `background-image` list and delete the pseudo-element. Or `isolation: isolate` on `.paper-bg` and `z-index: -1` on `::before` |
| L2 | **High** | **Wrong class shown, including on the public page.** The display class is `drugs.class_atc`, the first RxClass hit. Ibuprofen shows **"Other cardiac preparations" (C01EB)** on Compare and in every `/check` card. The data has the right class (M01AE); the display picks the wrong one | Choose the display class on a rule: skip the route-specific groups duplication already excludes (`^(D|S|M02|G02C|R02|A01)`) and indication-specific ones such as C01EB, or take the PNF's ATC when present |
| L3 | **High (PH)** | **The US name is the headline everywhere after search.** Typing *Panadol* on Compare shows "You looked up **Acetaminophen** / active ingredient acetaminophen". The patient shelf lists "Acetaminophen". `/check` results say "**Acetylsalicylic acid** + Warfarin" when the slot said Aspirin. For a Philippine reader the name they know disappears at exactly the point of the answer | This is plan A3 (`display_name`), and it is the most visible defect in the product. "You looked up" should echo what was typed |
| L4 | Medium | **Failures read as "not found",** the conflation the project forbids for clinical negatives. Compare's profile lookup turns any error (429, 500, offline) into "We couldn't find that medicine. Check the spelling" (`usePublicDrugProfile.js:110-113`). The typeahead empties its list on error (`useDrugSearch.js:40`) and has no stale-response guard. Chat shows a 502 ("No lookup was performed") with an *info* icon (`ChatView.vue:38-41,70-72`). The public limit is 30/min **per IP**, and a study room behind one NAT shares it, so the deployed outage (§1.4) currently shows as "couldn't find" | Distinguish 404 from failure in both composables and use `.error-strip` for failures. Add a sequence guard to `fetchItems` like the one in `usePublicDrugProfile`. Raise the public limit, or key it differently, before the study |
| L5 | Medium | **Mobile `/check`: the answer is below the fold.** With 8 medicines, the first finding starts about 1,600 px down, after every slot, with nothing near the inputs to say results exist | A compact summary ("25 interactions · 10 critical — View") under the slot stack on narrow screens, linking to the readout |
| L6 | Medium | **Low density where it matters most.** 10 criticals take about 2,000 px on desktop and 3,300 px on mobile. Every card repeats the same Severity / DDInter level / Source rows ("Critical / Major / DDInter 2.0"), and the CRITICAL tag already says the first | Compact rows: pair, level, classes. State the source once. The print sheet benefits too |
| L7 | Medium | **Chat answers lose their structure.** The answer is one `<p>`, so paragraphs and list items collapse into a run-on line (seen with a two-finding answer). `remaining` (daily quota) is returned and never shown. A 3–8 s wait shows only "Asking…" on the button | `white-space: pre-line` at minimum. Better: render the lookups (S10). Show "N questions left today" |
| L8 | Medium | **Contrast below AA on small text.** `--ink-mute` is 3.31:1 on paper. It is used for eyebrows, hints, the caution fold label and **the DISCLAIMER line itself** (`ReferenceNote` line variant, 0.66 rem). Amber text is 3.09:1 (kicker, `.slot-note.amber`, prose links). The **CAUTION tag** (paper on amber) is 3.31:1 | `--ink-mute: #6B6357` (5.17:1). A new `--amber-ink: #9C5A1F` (4.71:1 on paper, 5.04:1 on paper-warm) for text and the caution tag. Keep `--amber` for rules and borders. Mirror both in `vuetify.js` |
| L9 | Low | **CSS selector bug in Compare:** `.ingredient-label,` is grouped with `.market + .market` across a comment (`CompareView.vue:369-376`). The label gets a stray top rule and padding, and loses the uppercase label style its neighbours have | Give `.ingredient-label` the `.brands-label` rule |
| L10 | Low | **Copy describes an older product.** Login says "Welcome back, *Pharmacist*" and "Sign in to open the interaction checker" to everyone. "No account? Request access" goes to Contact while `/signup` exists and nothing links to it. Signup says the route in is an institutional address (it is now the PRC application). Home says "Restricted access" | Rewrite after deciding S8 and §1.6 |
| L11 | Low | The print sheet's "Produced …" time is captured when the page mounts (`InteractionReadout.vue:202-204`), not when the check ran or the page printed | Set it on `beforeprint` |
| L12 | Low | **White screen until auth resolves.** `main.js` mounts only after Firebase *and* `/api/auth/me` answer. That was 0.2–0.7 s locally, but a signed-in user hitting a cold Cloud Run waits seconds on a blank page | A static splash inside `#app` in `index.html` (replaced on mount). No JavaScript needed |
| L13 | Low | **Placeholders and wrong domain.** Footer and Contact "GitHub" and "LinkedIn" link to the sites' home pages. `robots.txt` and `sitemap.xml` advertise `https://medguard.app/…`, another company's site. `index.html` has no meta description | Real links or remove them. Point the sitemap at the deployed host |
| L14 | Low | Dashboard shelf shows raw ATC codes (`B01AA03`) to patients. The disabled "Add to my list" renders as a heavy grey slab | Class name (plan B). A lighter disabled style |
| L15 | Low | Tap targets: slot and shelf remove buttons are 18 px icons with no padding (WCAG 2.5.8 asks for 24 px) | Pad to 24–44 px |

No horizontal overflow on any captured page (Home, Compare, Login and `/check` at both 390 and
1440 px; Signup, About, Dashboard and Ask at 1440; Privacy at 390).

---

## 6. Motion

Audited against `improve-animations`' catalogue. Recon: plain CSS keyframes and transitions plus
Vuetify's built-ins. No motion library and no easing tokens: five hand-typed curves. Personality:
quiet, clinical reference. Highest-frequency motion: page navigation, nav hover, the typeahead,
re-checks.

| # | Sev. | Category | Location | Finding | Fix summary |
|---|---|---|---|---|---|
| M1 | **High** | Purpose & frequency, duration | `App.vue:6`, `medguard.css:286-287` | `mode="out-in"` with `opacity 0.4s ease`: every navigation fades out for 400 ms, then in for 400 ms. On task pages `.ink-rise` (900 ms) then runs as well, so content settles about 1.3 s after a click, tens of times a day | Drop `out-in` and use 150 ms `cubic-bezier(0.23, 1, 0.32, 1)` on enter only, or no page transition at all |
| M2 | **High** | Physicality, performance | `medguard.css:271-283`, `HomeView.vue:25` | `underline-grow` animates `transform: scaleX(0→1)` on the **span**, so the words themselves are squashed. Captured at about 700 ms with "second set of eyes." visibly narrower and a gap before "Built". It also scales from 0 | Draw the underline on `::after` and scale that, with origin left, 600 ms ease-out, once |
| M3 | Medium | Purpose & frequency | `.ink-rise` on `LoginView.vue:3`, `SignupView.vue:3`, About/Contact/Privacy/Terms containers; five staggered sections on Home | 900 ms rise-ins on forms and reading pages delay the moment of use. On Home, five separate entrances plus the stamp plus the underline compete. One orchestrated moment lands better | Keep one entrance on Home (masthead). Remove it from task pages, or cap it at 200 ms opacity-only |
| M4 | Medium | Cohesion, timing | `medguard.css:264-269`, `HomeView.vue:40-41` | `.stamp` overshoots (`cubic-bezier(.4,1.6,.6,1)`, scale 1.4 → 0.95 → 1) at t = 0, while its parent is still invisible (`ink-rise delay-4` begins at 0.44 s). Most of it is never seen, and a bounce is out of character for this product | Remove it. If the logo card stays, let the parent's entrance carry it |
| M5 | Medium | Missed opportunity (teleport) | `InteractionsView.vue:94-97`, `DashboardView.vue:130` | Every slot change swaps the whole readout for "Cross-checking…" and back. With 25 findings the page collapses and regrows, and scroll position jumps | Keep the last results, dim them (`opacity: .55`, 150 ms), show the status inline, then swap |
| M6 | Low | Easing & duration | `NavBar.vue:132` | Nav underline: 350 ms on a slow-start curve (`.7,.1,.2,1`) for a hover | 200 ms `cubic-bezier(0.23, 1, 0.32, 1)` |
| M7 | Low | Accessibility, physicality | `medguard.css:153-155` | `.btn-ink` hover lift is not gated by `(hover: hover)`, so it sticks after a tap on touch screens. No `:active` press feedback anywhere | Gate the hover. `:active { transform: scale(0.97) }` with 160 ms ease-out |
| M8 | Low | Cohesion & tokens | `InteractionsView.vue:282,292`, `InteractionReadout.vue:277` | The same fold-mark rotation at 150 ms and 200 ms. Five near-miss curves across the CSS | `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`, `--dur-fast: 150ms` in `:root`, used everywhere |

**Reduced motion is handled** (a global rule cuts every duration). That is acceptable here. Fewer,
gentler motions would be more correct, but nothing in this product depends on motion to be
understood.

**Missed opportunities, kept to two:** (a) when a re-check adds a finding, tint the new card for
about 600 ms so the pharmacist sees what their last change caused; (b) a thin indeterminate line
under the chat question during the 3–8 s model wait.

Plans per finding go in `plans/` once you pick which ones to do.

---

## 7. Performance

| Asset | Size (min / gzip) | Cause | Fix |
|---|---|---|---|
| Main JS | 752 KB / 226 KB | `plugins/vuetify.js` imports `* as components` and `* as directives`, about 20 used | Import the used components explicitly. No new dependency |
| Main CSS | 491 KB / 65 KB | Every component's stylesheet, for the same reason | Falls out of the above |
| Logo | 467 KB / 329 KB | Raster in an SVG wrapper, on Home (the largest visible element), Login and Signup | §3 |
| Fonts | not measured | Fraunces requested over its full `opsz 9–144`, `wght 300–900`, `SOFT 0–100`, `WONK` axes | Request the ranges actually used |

Everything emitted totals about 1.8 MB, matching the tracker's figure. The logo alone is a quarter
of it. Re-measure with `npx vite build` after each change.

---

## 8. Suggested order of work

**This week, before anyone else uses the deployed system:** §1.4 restart and export, S1, S2, S3,
L1, L4 (error vs not-found, and the public limit), S4 (contact address and revision date at
least). All small, and S1, S2 and S4 are the ones a marker or participant can stumble on.

**By 23 October:** commit this branch (§1.1). Decide A3 and build it (L3). Seed the §2.4 aliases
after a pharmacist reads them. Fix L2's display-class rule. Decide the logo (§3) and the name
(§3.3). Do M1 and M2.

**After the Excel:** plan C import with the §2.5 corrections, plan B classes, then re-run §2's
measurement for the report.

**Report track, in parallel:** the length cut (1,931 words), criterion 4, the usability-study
decision, and the flash-lite vs 3.6-flash statement.

**Before going public:** §1.5.

---

## 9. Re-running this audit

```
cd medguard-api && npm test && npm audit --omit=dev
cd ../medguard && npx vitest run && npm run lint && npx vite build
cd ../medguard-mcp && npm test && npm audit --omit=dev
cd ../medguard-agent && .venv/Scripts/python -m pytest -q
python docs/report/wordcount.py
gcloud sql instances describe medguard-db --project medguard-501507 --format="value(state)"
gcloud run services describe medguard-agent --project medguard-501507 --region asia-southeast1 \
  --format="value(spec.template.spec.containers[0].env)"
curl -s https://medguard-api-807470056955.asia-southeast1.run.app/health
```

The S2 check: send two requests to a public route with different `X-Forwarded-For` values and
compare `x-ratelimit-remaining`. It must not reset. The §2 numbers came from a one-off parser over
the PDF and a read-only export of `medguard.drugs`. Re-measure from the Excel once it is imported
rather than re-running the PDF parse.
