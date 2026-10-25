# Data completion: the measured record

**Date:** 2026-10-24 and 25 · **Spec:** [`2026-10-24-data-completion-spec.md`](./2026-10-24-data-completion-spec.md)
· **Plan:** [`2026-10-24-data-completion-plan.md`](./2026-10-24-data-completion-plan.md)
· **Branch:** `feature/data-completion`

Every figure here was measured on the local database after the last `db:rebuild`, or read from
the harvest's own output. Nothing is estimated.

## 1. DDInter's website

| | |
|---|---|
| Harvest | `db:ddinter-site-harvest`, 2026-10-24, 83 minutes, one request every ~2 s |
| Drugs | 2,276 asked, 2,276 answered (the files name 1,939) |
| Pairs | 294,871; 293 set aside because the two sides of the pair gave different levels (193 of them involve DDInter1920, a varicella zoster vaccine) |
| Shared with the files | 159,975 pairs |
| Level mapping | 3 = Major (26,668 pairs), 2 = Moderate (96,666), 1 = Minor (6,828), 0 = Unknown (29,813) |
| Disagreements | 0: every shared pair's mapped word equals the file's |
| Digoxin | 733 interactions on the site; the files held 303 |

The harvester refuses to write anything unless each site level's most common file word covers at
least 98% of its shared pairs and no two levels share a word. It covered 100%.

## 2. The import

| | Before | After |
|---|---|---|
| Interactions | 160,235 | 295,131 (160,235 file, 134,896 site) |
| Site rows by level | | Major 24,050, Moderate 92,733, Minor 5,511, Unknown 12,602 |
| Drugs | 1,939 | 2,276 (337 added, 0 name collisions) |
| Drugs with a generic name | | 2,209 (97.1%) |
| Drugs with an ATC class | | 1,957 (86.0%) |
| Brand coverage (drugs in a live product) | 72.7% (1,410) | 65.3% (1,487) |

`db:enrich` resolved 297 of the 364 drugs it tried; the 67 without an exact RxNorm concept are
vaccines, mixtures and parenteral solutions, listed by the script. Two rebuilds after the import
reported inserted 0 and removed 0 for every product source.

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

| | Before (2026-10-23) | After text rules | After the website's drugs |
|---|---|---|---|
| US | 3,172 | 3,172 | 3,246 |
| Singapore | 2,500 | 2,894 | 3,010 |
| Philippines | 19,039 | 19,113 | 19,673 |

- **Text rules** (strength at either end, pharmacopoeia marks, "equivalent to", unbracketed
  "as <salt>", three RxNorm-checked corrections): every importer reported `removed 0` against the
  committed state. The rules were measured together, not one by one.
- **The website's drugs** recovered the rest, with ten more Philippine corrections from the
  `--suggest` pass (povidone iodine, 27 products) and a hydrate rule. Products that moved drug:
  salicylic acid and dinoprostone products, from a route variant to the plain drug the site added;
  eight Singapore products whose brand is now a drug's own name ("Cortisone" cream is
  hydrocortisone) lost that brand.
- **Neozep Cold Tablet** does not resolve: its only registration is "For Export Only".

## 5. Held-back products

| | Before the website import | After |
|---|---|---|
| Held-back products | 4,867 | 4,097 (PH 2,462, SG 1,186, US 449) |
| Keys reviewed absent from DDInter | 637 of 1,663 | 529 of 1,586 |

Reasons over all held-back ingredients after the import: not in DDInter 3,598 (529 keys),
could not match the register's text 2,596 (1,057 keys), only as variants 64 (14 keys).

## 6. Presentations

34,948 rows: the Philippines 24,347, the US 6,612, Singapore 3,989. By route: oral 20,920,
parenteral 9,373, topical 1,697, ophthalmic 649, inhalation 578, nasal 200, transdermal 153,
rectal 135, vaginal 115, otic 57, unknown 1,071. No dosage form recognised: 830.

## 7. The agent, re-checked

One billed run of the grounding evaluation on the local stack, 2026-10-25, `gemini-3.6-flash`,
19 questions (`medguard-agent/grounding-results-3.6-flash-2026-10-25.json`). Ground truth was
re-queried first: warfarin 934 interactions (138 critical), amiodarone 806 (300), simvastatin 732;
digoxin + amiodarone critical; Q19 ciprofloxacin + tizanidine critical.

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
  Q18 has not been re-asked: that is a billed turn beyond the one approved run.
