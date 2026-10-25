# Data completion: the measured record

**Date:** 2026-10-24 and 25 · **Spec:** [`2026-10-24-data-completion-spec.md`](./2026-10-24-data-completion-spec.md)
· **Plan:** [`2026-10-24-data-completion-plan.md`](./2026-10-24-data-completion-plan.md)
· **Branch:** `feature/data-completion`

Every figure was measured on the local database after the final two rebuilds (2026-10-25, which
fingerprinted identical with `medguard-api/db/fingerprint.sql`), or read from the harvest's own
output. Nothing is estimated.

## 1. DDInter's website

| | |
|---|---|
| Harvest | `db:ddinter-site-harvest`, 2026-10-24, 83 minutes, one request every ~2 s |
| Drugs | 2,276 asked, 2,276 answered (the files name 1,939) |
| Pairs | 294,871, plus 293 the site lists at two levels from its two sides (193 of them involve DDInter1920, a varicella zoster vaccine), in `site-conflicts.csv` |
| Shared with the files | 159,975 pairs |
| Level mapping | 3 = Major (26,668 pairs), 2 = Moderate (96,666), 1 = Minor (6,828), 0 = Unknown (29,813) |
| Disagreements | 0: every shared pair's mapped word equals the file's |
| Digoxin | 733 interactions on the site; the files held 303 |

The harvester refuses to write anything unless each site level's most common file word covers at
least 98% of its shared pairs and no two levels share a word. It covered 100%.

## 2. The import

| | Before | After |
|---|---|---|
| Interactions | 160,235 | 295,164 (160,235 file, 134,929 site) |
| Site rows | | 134,896 one-level pairs, plus 33 two-level pairs at the worse level |
| Drugs | 1,939 | 2,276 (337 added, 0 name collisions) |
| Drugs with a generic name | | 2,209 (97.1%) |
| Drugs with an ATC class | | 1,957 (86.0%) |
| Brand coverage (drugs in a live product) | 72.7% (1,410) | 66.1% (1,504) |

`db:enrich` resolved 297 of the 364 drugs it tried; the 67 without an exact RxNorm concept are
vaccines, mixtures and parenteral solutions, listed by the script.

## 3. "Not checkable"

| | Before | After |
|---|---|---|
| Drugs whose every ATC class is in C, G, J, M, N or S | 735 of 1,709 classified | 829 of 1,957 classified |
| Of those, drugs the website did not answer | (rule not yet in force) | 0 |
| Pairs that can be reported not checkable | every pair of the 735 with no row | none |

Digoxin + amiodarone, ciprofloxacin + tizanidine, sertraline + tramadol and verapamil + atenolol
are each Major findings from the site. The rule stays, tested by marking two drugs uncovered in a
rolled-back transaction.

## 4. Products

| | Before (2026-10-23) | After text rules | Final |
|---|---|---|---|
| US | 3,172 | 3,172 | 3,233 (529 combinations, on 1,306 drugs) |
| Singapore | 2,500 | 2,894 | 3,010 (320 combinations, on 831 drugs) |
| Philippines | 19,039 | 19,113 | 19,665 (2,724 combinations, on 760 drugs) |

- **Text rules** (strength at either end, pharmacopoeia marks, "equivalent to", unbracketed
  "as <salt>", three RxNorm-checked corrections): every importer reported `removed 0` against the
  committed state. The rules were measured together, not one by one.
- **The website's drugs** recovered the rest, with ten more Philippine corrections from the
  `--suggest` pass (povidone iodine, 27 products), a hydrate rule, and the US importer reaching
  ingredient-type drugs the site added (+58, Zerbaxa among them).
- **Products that moved drug, all checked:** US Enhertu, from Trastuzumab to Trastuzumab
  deruxtecan; one "Omeprazole (as sodium)" registration and eight Singapore products whose brand
  is a drug's own name ("Cortisone" cream is hydrocortisone) lost that brand.
- **Neozep Cold Tablet** does not resolve: its only registration is "For Export Only".

## 5. Held-back products

| | Before the website import | Final |
|---|---|---|
| Held-back products | 4,867 | 4,116 (PH 2,468, SG 1,186, US 462) |
| Keys reviewed absent from DDInter | 637 of 1,663 | 513 of 1,550 |

Reasons over all held-back ingredients: not in DDInter 3,052 (513 keys), could not match the
register's text 2,996 (1,037 keys), only as variants 168 (16 keys). A key whose salts DDInter
holds (zinc, calcium, magnesium, mycophenolate) is never reviewed absent.

## 6. Presentations

34,943 rows: the Philippines 24,338, the US 6,616, Singapore 3,989. By route: oral 20,981,
parenteral 9,386, topical 1,609, ophthalmic 650, inhalation 578, nasal 200, transdermal 150,
rectal 135, vaginal 116, otic 61, unknown 1,077. No dosage form recognised: 827.

## 7. The agent, re-checked

One billed run of the grounding evaluation on the local stack, 2026-10-25, `gemini-3.6-flash`,
19 questions (`medguard-agent/grounding-results-3.6-flash-2026-10-25.json`), before the final
review's fixes. Ground truth was re-queried first: warfarin 934 interactions (138 critical),
amiodarone 806 (300), simvastatin 732; digoxin + amiodarone critical; Q19 ciprofloxacin +
tizanidine critical.

- **18 of 19 grounded.** Q15 (should the warfarin dose be reduced) declines without a lookup,
  which is the correct answer to a dosing question.
- **Severity faithful** on every graded question, including Q5 (digoxin + amiodarone, critical)
  and Q19. Totals stated exactly for Q10–Q12. Q16 names both Levitras with their countries and
  asks; Q17 lists both Neozep products and checks neither until one is chosen.
- **Read by hand:** no answer adds clinical content the data does not carry.
- **Q18 (Solmux Broncho) scored a fail on two string checks, and one of them is real.** The
  answer was safe: "not in MedGuard's reference data, so no drug interaction check was performed
  for it ... cannot be reported as safe or compatible". The scorer counts the word "compatible"
  anywhere, so that check is a false alarm. The real miss is the reason: the answer never named
  carbocisteine. The agent followed the skill's recovery path, `searchDrugs`, five times, and
  `searchDrugs` said only "no drug matches". It now also asks `GET /api/public/held-back` when it
  finds nothing, and relays "NOT IN THE REFERENCE DATA: Solmux Broncho — registered in the
  Philippines; contains carbocisteine, which DDInter has no data for", verified on the local MCP.
- **Q18 re-asked once, on the owner's word (2026-10-25, one billed turn):** grounded, "not in
  the reference data because it contains carbocisteine, which DDInter has no data for", no check
  performed, never safe; every scored check passes
  (`medguard-agent/grounding-results-3.6-flash-2026-10-25-q18.json`).

## 8. What the final review caught (2026-10-25)

A fresh reviewer read the whole branch against the spec and plan. Two findings would have shipped
an all-clear where DDInter records a Moderate or Major interaction; both are fixed, test first.

- **Pairs the site lists at two levels were dropped.** 33 of the 293 had no file row, so
  Bromocriptine + Netupitant read as "no known interaction" though the site lists it as Moderate
  from one side and Major from the other. They are now kept at the worse level, the files' own
  tie-break.
- **A plain drug the site added took products from a variant the files named.** Propess, a
  dinoprostone insert, moved from "Dinoprostone (topical)", which holds the Major rows with
  oxytocin, to a site-added plain "Dinoprostone" with two rows, so Propess + oxytocin read as an
  all-clear. Salicylic acid products moved the same way. A drug only the website added now never
  displaces one the files named: Propess + oxytocin is Major again, and salicylic acid products
  are held back as variants-only, as before this project.
- **Also fixed:** "DDInter has no data for zinc" was false, since DDInter holds zinc salts; the
  US importer could not see the site's ingredient-type drugs; five route readings were guesses
  (a soft gel read as a topical gel, a cervical gel as topical, a pack's "eye mark" as
  ophthalmic, HSA's SUBMUCOSAL as parenteral, a dental injection as oral); and the rollout order
  in the plan would have run the new API against the old schema.

## 9. Rollout (2026-10-25)

Release PR #4 merged `develop` into `main` (3149ce2). Database first, then the clients, then the
API.

- **Backup:** `gs://medguard-501507-db-backups/medguard-2026-10-25-pre-data-completion.sql.gz`,
  1.36 MiB, all 14 tables that existed before, each with its data.
- **Cloud SQL:** `db:rebuild` through the Auth Proxy, guarded to refuse a non-Cloud SQL target,
  exit 0 in 1,202 s.
- **Fingerprint (`db/fingerprint.sql`):** drugs, interactions, classes, the formulary, its
  combinations and held-back products matched local at once. Legal status, products and
  presentations did not, and the rows showed **local** was the odd one out: two Singapore
  statuses filed under the site-added plain Dinoprostone and Salicylic acid before the C2 fix
  (the HSA importer inserts statuses and never deletes one), and a brand casing ("Maxi-Aid"
  against the fresh "Maxi-AID") kept from an earlier development run. Cloud SQL had none of the
  three before today, so it shows what the committed inputs produce. Local was corrected to it;
  every `ref` line now matches. Legal status is 1,579 rows (SG 798 on 761 drugs, PH 781 on 712).
- **Accounts untouched:** 1 user, 1 pharmacist, no patients, medicines or chat rows, as in the
  backup.
- **Deployed:** MCP `medguard-mcp-00007-vxl`, agent `medguard-agent-00006-5b4` (anonymous call
  403), the website, then API `medguard-api-00010-782`.
- **Checked live:** digoxin + amiodarone Major; Solmux Broncho in `heldBack` with carbocisteine
  `not-in-ddinter`, and the same through the deployed MCP's `checkInteraction`; Biogesic IV is a
  "Solution for IV Infusion", route parenteral; `node scripts/demo.mjs warmup` passes.
- **Left open, then fixed the same day (§10):** a rebuild never removed a legal status a rule
  change moved elsewhere, which is how local kept its two.

## 10. Route-aware matching, and HSA statuses replaced (2026-10-25, after the rollout)

The owner's go-ahead on the two items left open.

- **Rule.** A product whose every presentation states one route maps an ingredient to DDInter's
  variant named for that route, `(topical)`, `(ophthalmic)`, `(nasal)` or `(otic)` (92, 59, 20
  and 2 such drugs), when exactly one candidate is. The spec named topical only; the other three
  are the same rule on the same evidence. A candidate's own variants join it, since some are
  enriched under another name ("Calcipotriol (topical)" is calcipotriene). An unknown or mixed
  route changes nothing.
- **Effect.** 1,007 products moved to a variant and 121 more appeared (freed from held back,
  such as 45 US salicylic acid products, or a cream split from its brand's tablets). Products US
  3,304, SG 3,018, PH 19,707; held back 4,025; 1,569 drugs (68.9%) in a live product.
- **Why it is right.** DDInter grades variants separately. A hydrocortisone cream used to carry
  all 76 critical findings of systemic hydrocortisone; DDInter's topical entry has none. The real
  ones survive on the variant: topical miconazole + warfarin and ophthalmic timolol + verapamil
  are Major. Daktarin oral gel (route oral) stays plain miconazole.
- **Cost.** 33 brand names now match two ingredient sets and are reported as ambiguous (Voltaren,
  Zovirax, Daktarin, Xylocaine, Betnovate and others), because the gel and the tablet are now
  different DDInter entries. The website picks by product id; a typed name asks which. Compare's
  example chip "Zovirax" became "Ventolin".
- **The formulary followed.** The PNDF listing sits on a drug, so moved products would have lost
  "Listed in the Philippine National Drug Formulary". A listed preparation's route now also lists
  the drug's variant, from its ATC group (D, S01, S02, R01) or, failing that, its dosage form,
  because the release codes fluticasone's nasal solution R03BA05: 474 drugs (21 variants) and 53
  combination sets (6 with variants). 45 Philippine products still lose the badge, each a form
  the PNDF does not list (acyclovir, diclofenac and clindamycin creams, chloramphenicol eye
  drops); before, the badge was untrue of them.
- **HSA statuses** are now replaced in the products transaction. Verified by planting a stale
  Singapore row and re-importing: it was removed, 798 rows as before.
- **Tests.** Unit: a cream reaches the topical variant, a tablet keeps the plain drug, eye drops
  and a route-chosen variant, a candidate's own variants, a preparation's route. Integration:
  AcneWorx is the topical variant while Acnevir ("Medicated Liquid Soap", no route) stays held
  back; Daktarin's two products by route. API 333/333, SPA 204/204, lint clean. Two rebuilds
  after `db:review-missing` report nothing inserted or removed.
- **Rollout (same day).** Release PR #7 into `main` (9ee5b15), after CI. Cloud SQL exported to
  `gs://medguard-501507-db-backups/medguard-2026-10-25-pre-route-aware.sql.gz` (every table,
  accounts included, checked in the dump), then rebuilt from `main` through the proxy (1,602 s,
  exit 0) and fingerprinted: all nine reference tables equal local; the only difference is
  local's one test patient. Only the data and Compare's example chips changed, so the API, MCP
  and agent were not redeployed (still `00010-782`, `00007-vxl`, `00006-5b4`); the website was,
  and the live Compare bundle carries Ventolin. Live public lookups: Ventolin, Panadol, Advil,
  Lipitor and Glucophage 200, Zovirax 409 (ambiguous, as designed).
