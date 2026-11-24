# Capstone audit of MedGuard: what to improve, remove, update, and whether to grow

Started 2026-11-25 at the owner's request: "do a full audit that critics the project itself ...
think outside the current project. Do we need to expand the scope". Run as a self-paced loop,
2 to 5 iterations. **A new session resumes from the "Loop state" section at the end.**

This audit is about the system and the capstone, not the report (the report loop ended at
88/100 on 2026-11-24; see `docs/report/LOOP-STATE.md`). It changes no code. Each finding says
how it was verified; anything not yet verified is marked *(unverified)*.

## 1. What MedGuard is on 2026-11-25

- Four packages: website (Vue, ~9,800 lines), API (Fastify, ~6,100 lines plus ~6,600 lines of
  data pipeline), MCP server (~1,300), agent (Python, ~480). About 22,000 lines of tests; 1,808
  tests pass (2026-11-24). 540 commits.
- Data: DDInter 2.0, 2,276 drugs and 295,164 interactions (bulk files plus website harvest);
  products from RxNorm (US), HSA (Singapore), the Philippine FDA register; the Philippine
  National Drug Formulary; openFDA boxed warnings.
- Surfaces: Check (professionals), Reference chat (professionals, Gemini on Vertex), My list
  (members of the public, own medicines), public Medicines, brand, Formulary and Compare pages,
  an admin area (applications, work-email domains, box photographs).
- Live on Cloud Run + Cloud SQL (`db-f1-micro`) + Firebase Hosting, US$25/month budget alert.
- Measured: correctness (tests), latency on a desktop, coverage against SmPC pairs and the
  Phansalkar list (336/384 critical), grounding over six runs. **Not measured: usability with
  any user, the deployed stack's performance, a real phone.**

## 2. Scoring rubric for the project as a capstone (100)

| Criterion | Weight | Now | Why not higher |
|---|---:|---:|---|
| Problem and value to the user | 15 | 12 | A severity with no "what to do" is half a decision (5.1); no user has confirmed the value |
| Architecture and technical depth | 20 | 18 | Strong and unusual; the agent's static key (4.10) is the one known compromise |
| Data quality and coverage | 15 | 13 | Measured honestly; single interaction source; no management text, no drug-disease |
| Safety and honesty | 15 | 14 | Four negatives kept distinct; My list shows severities to laypeople |
| Evaluation evidence | 15 | 8 | No usability evidence; the deployed stack never load-tested |
| UX and accessibility | 10 | 8 | Built to rules and tests, never watched in use; real-phone test owed |
| Engineering practice | 10 | 9 | Tests, CI, audits, release records; one orphaned cloud resource (4.1) |
| **Total** | **100** | **82** | |

## 3. Improve

**3.1 Run the usability sessions (Objective 6). Highest value of anything here.** It is the
only objective unmet and the template's explicit expectation of a user-facing project. Five
think-aloud sessions of about 40 minutes each, materials ready (report Appendix C, Task 4
updated 24 November). Without it the Evaluation criterion cannot pass about 10/15 whatever else
is done. *(Verified: report Table 8; owner said 24 Nov they will run them.)*

**3.2 Load-test the deployed stack once.** Every latency figure is from a desktop i7. The live
API runs one Cloud Run instance on the smallest Cloud SQL tier, which allows about 25
connections. A ten-minute run at 1, 10 and 25 connections against the live API with the
service key would replace an assumption with a number. It touches production, so it is the
owner's call. *(Verified: deployments.md line 76-77; report 5.2 says it was not measured.)*

**3.3 Say DDInter's own caution in DDInter's words.** DDInter's terms page says: "the absence
of an interaction does not necessarily mean no interactions exist". That is MedGuard's central
caution, from the source itself, and attributable. Check's no-known-interaction state could
quote it. An hour's work. *(Verified: https://ddinter2.scbdd.com/terms/, read 2026-11-25.)*

**3.4 The owed live checks:** one real Google sign-in, one live chat question, the Amiodipine
wording on Check, a real-phone test. *(Verified: memory `open-items.md`.)*

## 4. Remove

**4.1 The unused Vertex AI Agent Engine copy.** `reasoningEngines/6450324546766503936` in
`asia-southeast1`, created 5 September to prove the packaged path, never wired to the API, and
running agent code from before every change since (Philippine brands, refusals, follow-ups, the
all-data tools). Its billing was never checked (tracker item still open). Delete it and its
staging bucket `gs://medguard-501507-agent-staging`, then drop "a second copy on Agent Engine"
from the root `CLAUDE.md`. Deleting is irreversible, so it is the owner's call. *(Verified:
listed through the Vertex AI REST API on 2026-11-25.)*

**4.3 An option to narrow, not a recommendation: severities on My list.** My list shows a
severity to a member of the public, the weakest point in the safety argument (report 1.4) and
the one surface a regulator would look at first. It could show "Ask your pharmacist about these
two" with the count instead. The report argues the current design deliberately (4.12), so this
is the owner's call; it is named here so it is weighed rather than inherited.

**4.2 Stop investing in the photo feature.** Box photographs (admin and professional
submissions) are built, tested and live, and no real photograph has gone through them. They
serve none of the three aims. Keep them, but nothing more should go into them before
submission. *(Verified: memory `medicine-photos-plan.md`.)*

## 5. Update

**5.1 The open-source blocker on the website harvest can probably be closed.** The root
`CLAUDE.md` lists "whether DDInter's website terms allow republishing the `site-*.csv` harvest
is unchecked" as a blocker to going public. DDInter's terms page says "The DDInter data is made
available under a Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International
license", for the service as a whole, not only the download page. The same section continues: "Except as
otherwise provided in any additional terms for a service, you may print or download content
from the services for your own personal, non-commercial, informational or scholarly use." Read
together, the data sentence plausibly covers what the CSVs hold (pairs, levels, mechanisms), so
the harvest carries the same obligations as the bulk files. Page *content*, such as the
description and management texts of 7.1 and 7.2, may fall under the narrower second sentence;
that is for the owner to weigh, with both sentences in front of them. Update the blocker list; the other two blockers (the demo
login, the Firebase key's referrer restriction) stand. *(Verified: terms page, 2026-11-25.)*

## 6. Scope: should MedGuard grow?

Each option is judged on value to a pharmacist, value to the capstone, cost, and whether it
keeps the rule that nothing generates a clinical value. Costs are first estimates, to be firmed
up in later iterations.

| # | Option | Value | Cost | Keeps the rule? | First view |
|---|---|---|---|---|---|
| S1 | **Management and description text per pair**, verbatim from DDInter's pair pages | High: answers "what do I do", the biggest gap a pharmacist would name | Harvest of up to 295k pages, schema, UI; 2 to 4 days | Yes, if shown verbatim and attributed | Strong candidate; verify coverage and copyright first |
| S2 | **Drug-disease (8,359) and drug-food (857) interactions** from DDInter 2.0 | Medium-high: counselling ("ibuprofen with kidney disease") | Website harvest only (no bulk file), new input on Check; 3 to 5 days | Yes | Good, but second to S1 |
| S3 | **CDS Hooks service**: MedGuard answering an EHR's "medication-prescribe" hook with cards | High for the capstone: turns "future work: EHR integration" into a working standard interface | One endpoint over `checkInteractions`, tested in the public sandbox; 1 to 2 days | Yes | Strong candidate; cheap and differentiating |
| S4 | DDInter's 6,033 curated therapeutic duplications in place of MedGuard's ATC rule | Medium: MedGuard's duplication check is a rule MedGuard wrote, the one place it computes a finding | Harvest + swap; 1 to 2 days | Improves it | Worth verifying |
| S5 | UK brands from dm+d (assessed in the UK) | Medium | TRUD registration by the owner, loader, 2 to 3 days | Yes | Already researched (2026-08-30); after S1/S3 |
| S6 | Filipino-language public pages | Medium social value | Translation of UI strings; medical terms need a qualified reviewer | Yes | Only with a reviewer |
| S7 | Offline counter mode (PWA) | Low-medium | High: licence, auth and data on device | Risky | No |
| S8 | A second interaction source | High long-term | Licence-blocked (no free curated source) | Only attributed, never merged | Future work, as the report says |

**The time question.** The report is due in December and the usability sessions are not
optional. Anything chosen from section 6 must fit around them, and every feature added also
costs report words that are already at 9,999 of 10,000. The likely shape is: usability first,
then at most one or two of S1, S3, S4.

## 7a. Open questions from iteration 1 (answered in section 7)

1. S1: what share of pairs carry a management text, and how often is it "-"? Sample pairs
   across Major, Moderate, Minor and Unknown. Whose text is it (the references cite US product
   information); does DDInter's CC licence cover it?
2. S2 and S4: which website endpoints serve drug-disease, drug-food and duplication records,
   and how many requests a harvest needs.
3. S3: the current CDS Hooks specification version, the hook and card shapes, and whether the
   public sandbox can call a service with authentication.
4. A Lighthouse accessibility and performance pass on the live public pages (no sign-in needed).
5. Firm up every cost in section 6 into a ranked plan against the December date.

## 7. Iteration 2: what the scope options really cost (verified 2026-11-25)

**7.1 S1, management text, measured.** 80 pair pages chosen at random
(`/server/interact/<n>/`, one request a second, MedGuard's harvest user agent):

| DDInter level | Pairs sampled | With a description | With management text |
|---|---:|---:|---:|
| Major | 15 | 15 | 15 |
| Moderate | 52 | 52 | 52 |
| Minor | 2 | 2 | 0 |
| Unknown | 11 | 0 (the page says "None") | 0 |

Every graded pair in the sample carries both texts (median 572 and 433 characters). Examples:
vardenafil with isosorbide mononitrate, "considered contraindicated ... at least 12 hours after the last
dose of avanafil and 48 hours after the last dose of tadalafil"; vemurafenib with azithromycin,
"ECG and serum electrolytes ... should be monitored". This is the "what do I do" a pharmacist
needs, and Unknown pairs having none fits the existing Not graded label.

**The cheap route found on the way.** The per-drug feed MedGuard already harvests
(`/server/interact-with/<id>/`) returns an `interaction_id` for every pair, and the October
harvest discarded it. Re-running the harvest with that one field kept (about a day unattended,
as on 23 October) lets Check link each finding to DDInter's own page for it. That costs no
copied text, no copyright question and almost no UI work.

**The question the verbatim route raises.** The texts' references follow a commercial
compendium's citation style ('"Product Information. Ziagen (abacavir)." Glaxo Wellcome (2001)'),
so the wording may originate with a third party rather than DDInter. DDInter licenses it as CC
BY-NC-SA. A non-commercial academic deployment showing it verbatim, attributed and linked is
defensible; anything public or lasting should first ask DDInter's authors, and section 5.1 quotes the terms
sentence that may limit page content to personal or scholarly use. *(Origin unverified.)* A full verbatim harvest of Major and Moderate pairs is about 240,000 pages, 67
hours at one request a second, or 14 hours for Major alone.

**7.2 S2, drug-disease and drug-food, much cheaper than estimated.** Both come from per-drug
feeds like the one already harvested: `/server/interact-with-dis/<id>/` (disease name, level,
text, references) and `/server/interact-with-food/<id>/` (food, level, interaction and
management text, references). About 4,550 requests, a few hours. Abacavir, for example, returns
"Liver Diseases" (level 3) and "Cardiovascular Diseases" (level 2), and alcohol. The work is
the schema and the UI: Check would take a patient's conditions as input, never stored, and
diseases are DDInter's broad categories (472). Revised cost: 2 to 3 days. Same copyright
question as 7.1.

**7.3 S4, curated duplications: not found.** No duplication endpoint appears on a drug page;
DDInter 2.0's 6,033 duplication records may sit elsewhere (`/server/other_interaction/`).
*(Unverified; low priority.)*

**7.4 S3, CDS Hooks: a standard exists for exactly this.** CDS Hooks 2.0 is HL7's published
release: a discovery endpoint at `{base}/cds-services` and one endpoint per service, fired by
an EHR at `order-select` or `order-sign` with the draft medication orders, answered with cards.
HL7 also publishes a **Potential Drug-Drug Interaction (PDDI) CDS implementation guide** built
on it (build.fhir.org/ig/HL7/PDDI-CDS). A MedGuard service would read the RxNorm codes of the
draft orders (MedGuard already holds RxNorm identifiers), run `checkInteractions`, and return a
card per finding with DDInter's level and source, keeping every negative distinct. The cost
driver is authentication: CDS Hooks expects the EHR to sign a JWT the service verifies, a
second mechanism beside Firebase. Revised cost: 2 to 3 days including a test against a public
sandbox. *(Sandbox availability unverified.)*

**7.5 The live site, measured with Lighthouse (mobile).** Home and the warfarin medicine page:
accessibility 100, best practices 100, SEO 100. Warfarin page on an emulated phone (Fast 4G,
4x CPU): largest contentful paint 1.87 s (under the 2.5 s "good" line); **cumulative layout
shift 0.20**, in the "needs improvement" band (0.1 to 0.25), caused by content arriving after
the first paint. Fix: reserve the space the loaded sections take. Half a day.

## 8. Ranked recommendations (iteration 2)

| Rank | Do | Why | Cost | Who decides |
|---:|---|---|---|---|
| 1 | Run the five usability sessions | The one unmet objective; caps Evaluation | 5 x 40 min + write-up | Owner (recruiting) |
| 2 | Link each finding to DDInter's own pair page (re-harvest with `interaction_id`) | Gives "what to do" with no copied text; small, safe | 1 day unattended + half a day | Loop can build; owner approves the harvest |
| 3 | Quote DDInter's own disclaimer on the no-known-interaction state | The source's words for MedGuard's central caution | 1 hour | Loop can build |
| 4 | Delete the orphaned Agent Engine copy | Stale code, unknown billing | 10 minutes | Owner (irreversible) |
| 5 | CDS Hooks service per HL7's PDDI guide | Turns "EHR integration" from future work into a working standard interface; strong capstone signal | 2 to 3 days | Owner (scope) |
| 6 | Drug-disease checks on Check | Counselling value; cheap data | 2 to 3 days | Owner (scope; copyright question) |
| 7 | Fix layout shift on medicine pages | Measured 0.20 | Half a day | Loop can build |
| 8 | Load-test the deployed API once | Replaces a desktop figure with a live one | 1 hour | Owner (production) |
| 9 | Verbatim management text | Best answer to "what do I do" | 2 to 4 days | Owner, after asking DDInter |
| - | Offline mode, a second interaction source, Filipino pages | Too costly or too risky before December | - | Future work |

**What not to add.** Each new feature costs report words at 9,999 of 10,000. Ranks 2, 3 and 7
need almost none (one sentence each). Ranks 5 and 6 need a paragraph each, paid for by cutting.

## 9. Open questions for the next iteration

1. Does the public CDS Hooks sandbox still exist, and can it call an authenticated service?
2. Re-check the 82/100 score against the iteration 2 evidence, and decide whether any finding
   in sections 3 to 5 changes.
3. A short critique of the project from a pharmacist's point of view: the first-run experience
   on Check, with nothing explained, as a newcomer meets it.

## 10. Iteration 3: the pharmacist's view, and data MedGuard holds but hides

**10.1 Mechanism data is stored and never shown.** 122,292 of the 295,164 stored interactions
(41%; 24,050 of the 24,080 critical pairs from the website) carry DDInter's mechanism flags:
synergistic effect 60,663, metabolism 26,435, other 18,737, antagonistic effect 9,072, absorption
3,538, excretion 1,339. The API never returns them, because the comment in
`medguard-api/src/services/interactions.js` (lines 23 to 26) says the column "is NULL for all
138,628 rows". That was true of the bulk files and stopped being true on 24 October, when the
website pairs were imported with their flags. The comment itself says re-adding the column "is
the whole change". *(Verified on the local database, which matches Cloud SQL.)*

**No harvest is needed for most of it.** The committed `db/data/ddinter/site-pairs.csv` holds
flags for 252,454 pairs, including 130,162 of the 160,235 pairs imported from the bulk files,
whose flags were dropped at import because the file row won. Carrying them across gives a
mechanism for 252,454 of 295,164 pairs (86%) and for 50,718 of the 50,994 critical pairs (99.5%).
*(Verified 2026-11-25 by joining the CSV to the local database on DDInter IDs.)*

What to show, and what not to: DDInter's own label ("Mechanism (DDInter): metabolism"), shown
as DDInter's classification, **and nothing MedGuard derives from it**. Saying what a category
implies for practice would be MedGuard interpreting a finding, which the project forbids at
every layer. If an explanation is wanted, DDInter's `/explanation/` page defines each category
(section 5.3 Metabolism, 5.5 Synergy, 5.6 Antagonism, and so on); its definitions can be quoted
verbatim and attributed.

**10.2 Check, read as a first-time pharmacist would** (from the code, since Check needs a
professional sign-in). It starts plainly ("Add two or more medicines and MedGuard checks every
pair"), takes names or a pasted prescription with what was read marked, keeps the four
negatives apart, and ranks criticals first. What a pharmacist would still ask, in order:

1. *Why is it critical, and what do I do?* Nothing on screen answers. Mechanism (10.1) answers
   the first half from data already held; the link or text of 7.1 answers the second.
2. *Does my patient's kidney disease matter?* Not answerable (S2).
3. *Is this the same as what my usual reference says?* MedGuard names one source and says so;
   nothing to change.

**10.3 The CDS Hooks sandbox is live** (`sandbox.cds-hooks.org` answers 200, checked
2026-11-25), and the 2.0 specification defines the JWT the client signs (`kid`, `jku`, `iss`),
so the S3 estimate of 2 to 3 days stands.

**10.4 Score, re-checked.** The project still scores **82/100**: nothing in the system changed
during this audit, and the evidence confirmed rather than moved each criterion. If ranks 1 to 3
of section 11 are done and written up, the expected score is about 89: Evaluation 8 to 13, Value
12 to 14. Rank 5 (CDS Hooks) would add about a point of technical depth.

## 11. Ranked recommendations (final unless iteration 4 changes them)

| Rank | Do | Why | Cost | Who decides |
|---:|---|---|---|---|
| 1 | Run the five usability sessions | The one unmet objective; caps Evaluation | 5 x 40 min + write-up | Owner |
| 2a | Carry the committed mechanism flags onto the file-sourced pairs and show DDInter's label on each finding | Answers "why" from data already in the repository; 99.5% of criticals | About a day (import join, projection, UI, tests) | Loop can build |
| 2b | Re-harvest the per-drug feed only to keep each pair's `interaction_id`, and link every finding to DDInter's own page (description and management) | Points to "what to do" with no copied text | Harvest about a day unattended; code half a day | Owner approves the harvest |
| 3 | Quote DDInter's own disclaimer on the no-known-interaction state | The source's words for MedGuard's central caution | 1 hour | Loop can build |
| 4 | Delete the orphaned Agent Engine copy and its staging bucket | Stale code, unchecked billing | 10 minutes | Owner (irreversible) |
| 5 | CDS Hooks service per HL7's PDDI guide | EHR integration as a working standard; strong capstone signal | 2 to 3 days | Owner (scope) |
| 6 | Drug-disease checks on Check | Counselling value; data a few hours away | 2 to 3 days | Owner (scope; text origin) |
| 7 | Fix the 0.20 layout shift on medicine pages | Measured | Half a day | Loop can build |
| 8 | Load-test the deployed API once | Replaces a desktop figure | 1 hour | Owner (production) |
| 9 | Verbatim management text | Best answer to "what do I do" | 2 to 4 days | Owner, after asking DDInter |
| 10 | Update the stale `interactions.js` comment and the open-source blocker list (5.1) | Both are wrong today | Minutes | Loop can build |

**Suggested order against December:** 1 (book the sessions now, since they depend on other people), then 2a, 3, 7 and 10 together as
one release, then 2b, then 5 or 6 if time remains; 4 and 8
whenever the owner is at the console.

## Loop state

- **Iteration 1 (2026-11-25): done, score 82/100.** Sections 1 to 7 written; findings 3.3, 4.1
  and 5.1 verified live today.
- **Iteration 2 (2026-11-25): done.** Sections 7 to 9: S1 measured on 80 pages, S2 endpoints
  found, CDS Hooks and HL7's PDDI guide located, Lighthouse run, recommendations ranked.
- **Iteration 3 (2026-11-25): done.** Section 10 (mechanism data hidden, pharmacist's view,
  sandbox live, score re-checked) and section 11 (final ranking).
- After the advisor's review: rank 2 split into 2a (no harvest: the committed CSV already holds
  mechanisms for 86% of pairs) and 2b (harvest for page links); 10.1 no longer suggests what a
  mechanism implies; 5.1 quotes both terms sentences; 4.3 names My list as an option.

## Loop outcome

**Ended after iteration 3 (2026-11-25).** The stop rule was met for the *audit* (findings
verified, options costed, recommendations ranked). The *project* still scores 82/100; section
10.4 estimates about 89 once ranks 1 to 3 are done. Owner decisions needed: book the usability
sessions (1), approve the 2b harvest, delete the Agent Engine copy (4), choose S3 or S6 (5, 6),
and the production load test (8). Items the loop can build without the owner: 2a, 3, 7, 10.
Branch `docs/capstone-audit` is local only (not pushed, no PR).
- Stop rule: findings verified, recommendations ranked, scope options costed; or 5 iterations.
