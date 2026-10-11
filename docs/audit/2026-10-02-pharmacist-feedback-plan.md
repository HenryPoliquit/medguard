# Pharmacist feedback: generic-first names, categories, more sources (PH + UK)

Date: 2026-10-02. Status: **plan only, nothing built.**

## Context

A pharmacist reviewing MedGuard asked for three things: (1) categorise medicines, (2) put generic names first, (3) find more sources, e.g. books. Scope was narrowed to the **Philippines and UK**, so the naming convention is **INN/BAN** (paracetamol, salbutamol, adrenaline), not the US names DDInter uses (acetaminophen, albuterol, epinephrine).

## Findings (what exists today)

**1. Categorisation: partly.**
- ATC classes are stored: `drug_classes` (2,419 rows / 1,704 drugs, 87.9% coverage), `schema.sql:133-146`. `class_name` is whatever RxClass returned, at ATC level 4 only.
- Shown on `/check` (`SeverityBlock.vue:12-18`) and `/compare` (`CompareView.vue:102`). The dashboard shows the raw code only (`DashboardView.vue:52`).
- Missing: no readable ATC hierarchy (e.g. `M01` -> "Antiinflammatory and antirheumatic products"); class never shown in search results; **no browse or filter anywhere**. `GET /api/classes/:atc` exists but is pharmacist-only, nothing in the SPA calls it, and nothing lists the available classes.

**2. Generic-first: no.**
- `useDrugSearch.js:26`: `title = matched_brand || matched_alias || drug_name`. Type a brand and the brand is the headline, the generic a grey subtitle. A drug with no INN alias shows the US name.
- `services/drugs.js:48`: `ORDER BY (drug_name ILIKE 'q%') DESC, drug_name`, with no exact-match tier and no generic-before-brand tier.
- `drug_name` is already ingredient-level in DDInter, so this is a display and ordering fix. The real gap is INN/BAN spelling: only 53 seeded aliases (`db/data/inn-aliases.json`), which is thin for PH + UK.

**3. Sources: no open "book" exists.**

| Source | Licence / access | Verdict |
|---|---|---|
| **PNF (Philippine National Formulary) Excel**, DOH FOI portal | Government FOI release; columns reportedly classification, group, generic name, route, dose, **ATC code (WHO 2023)**. No interactions. Not downloaded (403 to the fetcher), so columns and terms are unverified. | **Do.** PH generic spellings, a PNF/Essential-Medicines flag, ATC for drugs RxClass missed. |
| **UK dm+d** (NHS TRUD) | Assessed in `feature-research.md:293` as adding no restriction beyond DDInter's. | **Later**, as the UK BAN-name source. Needs a TRUD account. |
| **DailyMed / openFDA labels** | Public domain. Section 7 "Drug interactions" is free text with no severity. | **Not now.** Could appear as a quoted, cited excerpt, never as a severity. Large effort. |
| **Zenodo DDI dataset (2026, from DailyMed)** | CC BY 4.0. 399k rows, 92 interaction labels, NLP-extracted. What the 92 labels mean is not stated and no accuracy figures are given. | **Reject for now.** A severity from an unvalidated extraction breaks the fixed-lookup rule. |
| **ONC High-Priority list (Pittsburgh)** | Repo has no LICENSE; binary, not graded. Already planned as F4 for the six-category gap. | Unchanged: ask the maintainers. |
| **Books: Stockley's, BNF, Martindale** | Copyright Pharmaceutical Press, licensed through their integration service on quote. Scanning or OCR would infringe. | **Cannot implement.** Use as the pharmacist's verification reference. A paid licence is the only route, and the only thing that would lift DDInter's non-commercial limit. |
| **WHO ATC/DDD index** | Web terms: no commercial copying, no manipulation, must attribute. File costs EUR 200. | Already used via RxClass. **Do not buy.** Confirm attribution is on the About page (not yet verified). |

## Changes

### A. Generic-first (do first)
1. `medguard/src/composables/useDrugSearch.js:26`: title = INN/BAN-or-generic, subtitle = "Brand: X" when a brand matched. `value` stays the canonical `drug_name`.
2. `medguard-api/src/services/drugs.js:48`: order exact match (on `drug_name`/alias) first, then prefix on `drug_name`, then name. Brand-only hits last. Keep the alias-vs-brand separation (`integration.test.js:190-196`).
3. INN-first headline: **not done, and the first design was wrong.** `inn-aliases.json` runs in both directions (DDInter uses the US name for Acetaminophen, Epinephrine, Lidocaine, Furosemide, but the INN for Salbutamol, Rifampicin, Isoprenaline, Mesalazine), and some aliases are not INNs at all (Aspirin, Vitamin C). So `alt_names` cannot say which name is the Philippine/UK one; it needs a curated preferred name per drug (a `display_name` column seeded from the JSON, plus the schema step on Cloud SQL). **Decided 2026-10-11, differently:** no curated column. Every surface echoes the name the medicine was found by (Biogesic, Aspirin, Paracetamol) with the reference name beneath, so the reader's own name survives to the answer; see the improvement audit's decisions block.
   - Steps 1, 2 and 5 are built on branch `feature/generic-first-search` (brand demoted to subtitle, generic-first ordering, tests).
4. Widen `inn-aliases.json` for PH + UK from the PNF generic names (section C); `seed-aliases.js` already reports any key that matches no drug.
5. Update `useDrugSearch.test.js:22-51` (breaks by design) and add one ordering assertion to `integration.test.js`.

### B. Categories
1. Committed `db/data/atc-names.json` (14 level-1 and ~94 level-2 names), generated once from RxClass (the API `enrich-rxnorm.js` already uses; confirm the `classTypes` filter at build time). A file rather than a table: static reference data, regenerable, no migration.
2. Public, interaction-free endpoints in `src/routes/public.js`: `GET /api/public/classes` (tree with drug counts) and a `class` filter on `GET /api/public/drugs`. Reuse `classes.js` services.
3. SPA: readable class name in the search subtitle and on the dashboard shelf (replacing the bare code); a public `/browse` view (category list -> drugs) using `DrugSearchField` / `EditorialEmptyState`, in the existing editorial style.
4. Mark the six unpublished categories (C G J M N S) in the tree as "no interaction file published", reusing `UNPUBLISHED_ATC` (`classes.js:78`), so browsing never implies coverage.

### C. PNF import
1. **Owner downloads the PNF Excel** from the DOH FOI page and places it at `medguard-api/db/data/pnf.xlsx`. Columns and terms stay unverified until then.
2. `db/import-pnf.js`, modelled on `import-hsa.js`: resolve on **three** columns (not `brand_names`), idempotent, `--dry-run`, report unmatched names, never skip them silently.
3. Writes: PH generic spellings -> `alt_names`; ATC codes -> `drug_classes` only where the drug has none (source = `PNF`); the PNF/EML flag in a **country-scoped** table `drug_formulary(drug_id, country_code, source)` (added to idempotent `schema.sql`), so UK dm+d can slot in later with no redesign. Exact columns confirmed once the file is in hand.
4. Add PNF attribution to the About page and `db/data/README.md`; update `data-provenance.md` and `CLAUDE.md` (Commands, Stack).

### D. Two domains, one deployment (later, after A-C)
The idea: `medguard.ph` and `medguard.uk`. One codebase, one API, one database; the domains are a presentation layer. A separate API and DB per country was rejected: it roughly doubles Cloud SQL (~US$10/mo) and ops for data that is global (DDInter).
1. SPA reads `location.hostname` and picks a country profile in `src/config/site.js` (metadata, nav, footer, disclaimers, regulator links). Unknown host (localhost, `*.web.app`) falls back to PH.
2. API takes an explicit `country` param (not derived from `Origin`) for the `drug_brands` and `drug_legal_status` filters and for `drug_formulary`.
3. Add both domains to Firebase authorized domains and to `CORS_ORIGIN` (needs the `^@^` delimiter on Cloud Run). One Firebase project, so accounts are shared across both sites.
4. Per-domain legal text: UK GDPR for `.uk`, PH Data Privacy Act for `.ph`.
5. **Out of scope until decided:** a UK pharmacist tier. The application flow is built around a PRC number; GPhC would need a country-aware credential field.
6. **To check before launch (not researched):** domain availability, "MedGuard" trademark conflicts, and whether UK rules treat an interaction checker as medical device software.

## Not doing
No book ingestion, no Zenodo/DailyMed severities, no ATC purchase, no UK dm+d yet (offer after PNF lands).

## Verification (for when this is built)
- `cd medguard-api; npm test`; `cd medguard; npm run test; npm run lint; npm run build`.
- `node db/pipeline-stats.js` before and after the import: ATC coverage must rise above 87.9%; record both numbers.
- Manual: search "Biogesic" -> headline Paracetamol, brand in subtitle; "Salbutamol" resolves; `/browse` lists categories with counts and flags C G J M N S.
- Nothing here calls Gemini, so no billing approval is needed.
