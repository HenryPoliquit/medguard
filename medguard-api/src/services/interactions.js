import { findDuplications, findUnpublishedCategoryDrugs } from './classes.js';
import { resolveEntries } from './resolve.js';
import { attributePairs, sameIngredient } from './attribution.js';

// Interaction lookups. Single source of truth; the REST routes call these, and
// everything else (the SPA, medguard-mcp, the agent) reaches them through REST.
// Severity was derived once at import time via severityFromLevel() and stored on
// each row (see db/import-ddinter.js). DDInter only lists interactions, so a pair
// with no row means "no known interaction" = compatible — callers treat an empty
// result that way.

const INTERACTION_COLS = `
  d1.drug_name AS drug_1,
  d2.drug_name AS drug_2,
  d1.class_atc AS class_atc_1,
  d1.class_name AS class_name_1,
  d2.class_atc AS class_atc_2,
  d2.class_name AS class_name_2,
  i.severity,
  i.level
`;
// `mechanism` is deliberately not projected: it is NULL for all 138,628 rows because
// DDInter's bulk export carries no per-pair mechanism. Selecting it cost ~8% of every
// interaction payload to say nothing. The column remains in the schema, so if
// mechanism data is ever sourced, re-adding it here is the whole change.

// Resolve input names to canonical drug_ids: a drug's own names first, then product
// brands, so "Ziagen" and "Augmentin" resolve to the drugs they contain
// (src/services/resolve.js).
//
// Returns { ids, unresolved }. Reporting the misses is not optional bookkeeping:
// "this drug isn't in the reference data" and "this drug has no interaction" are
// clinically opposite answers, and a caller that only sees `ids` cannot tell them
// apart — it silently renders a typo as reassurance. Every caller below therefore
// propagates `unresolved` up into the REST envelope, from which medguard-mcp's tool
// text and the SPA's /check view both carry it onward. An ambiguous name is reported
// the same way here, because nothing was looked up for it either.
async function resolveDrugIds(pg, names) {
  const { entries, unresolved, ambiguous } = await resolveEntries(pg, { names });
  return {
    ids: [...new Set(entries.flatMap((e) => e.ingredients.map((i) => i.drugId)))],
    unresolved: [...unresolved, ...ambiguous.map((a) => a.name)],
  };
}

// A check's ceiling on DISTINCT ingredients, beside the 25-entry cap on what is entered:
// a combination brings several drugs, and every one joins the pairwise query.
const MAX_INGREDIENTS = 60;

// Every known interaction among what was entered (candidate + regimen): drug names,
// brand names, and the product ids the website sends for what the user picked. Each is
// resolved to an entry first (src/services/resolve.js), so a combination is checked by
// checking its ingredients; returned drug_1/drug_2 are the canonical drug names.
//
// Returns { interactions, unresolved, ambiguous, duplications, unpublished,
// sameIngredient, entries }. An empty `interactions` means "no recorded interaction"
// ONLY when `unresolved` and `ambiguous` are empty too — otherwise part of the input was
// never looked up at all. Each interaction and unpublished pair says which entries
// brought it together (`between`) and which hold it themselves (`inside`); a drug reached
// through two entries is a same-ingredient finding. Neither is a severity.
// `includeRetired` lets a shelf's own check include a product its source has since
// stopped listing (src/services/resolve.js); no other caller passes it.
async function checkInteractions(pg, drugNames, productIds = [], { includeRetired = false } = {}) {
  const names = Array.isArray(drugNames) ? drugNames : [];
  const none = {
    interactions: [], unresolved: [], ambiguous: [], duplications: [], unpublished: [],
    sameIngredient: [], entries: [],
  };
  if (!names.length && !productIds.length) return none;
  const { entries, unresolved, ambiguous } = await resolveEntries(pg, { names, productIds, includeRetired });
  const ids = [...new Set(entries.flatMap((e) => e.ingredients.map((i) => i.drugId)))];
  if (ids.length > MAX_INGREDIENTS) {
    const err = new Error(
      `These medicines contain ${ids.length} different ingredients; one check takes at most ${MAX_INGREDIENTS}.`
    );
    err.statusCode = 400;
    throw err;
  }
  const found = { ...none, unresolved, ambiguous, entries, sameIngredient: sameIngredient(entries) };
  if (ids.length < 2) return found;
  // Shared-class duplication is a second, independent finding over the same resolved
  // set. It reuses these ids rather than resolving again, so the two answers can never
  // disagree about which drugs were actually found.
  const duplications = await findDuplications(pg, ids);
  const res = await pg.query(
    `SELECT ${INTERACTION_COLS}
       FROM medguard.interactions i
       JOIN medguard.drugs d1 ON i.drug_id_1 = d1.drug_id
       JOIN medguard.drugs d2 ON i.drug_id_2 = d2.drug_id
      WHERE i.drug_id_1 = ANY($1) AND i.drug_id_2 = ANY($1)
      ORDER BY d1.drug_name, d2.drug_name`,
    [ids]
  );
  return {
    ...found,
    interactions: attributePairs(res.rows, entries),
    duplications,
    unpublished: attributePairs(await unpublishedPairs(pg, ids, res.rows), entries),
  };
}

// The THIRD negative, and the reason it exists.
//
// Two are already kept apart everywhere: "no known interaction" (the data was consulted
// and holds nothing) and "not in the reference data" (no lookup happened). There is a
// third that looks exactly like the first and means the second. DDInter ships eight of the
// fourteen ATC top-level files, so when both drugs of a pair sit wholly inside the six it
// omits (C, G, J, M, N, S — see UNPUBLISHED_ATC), the absence of a row is not evidence of
// anything: no file that could have carried that pair was ever downloaded. Digoxin with
// amiodarone is the worked example, and the SmPC for amiodarone says to halve the digoxin
// dose.
//
// Reporting that as an all-clear is the same error as reporting a typo as compatible,
// committed in the categories a community pharmacy dispenses most. So it is reported
// beside the interactions, never among them, and carries NO severity: it is a statement
// about the source's coverage, not about the drugs, and a grade here would be a severity
// nothing looked up.
//
// Pairs that DID return a row are excluded — a finding needs no caveat — and so is any
// pair with a published drug on either side, because there the empty result is real.
async function unpublishedPairs(pg, ids, rows) {
  const drugs = await findUnpublishedCategoryDrugs(pg, ids);
  if (drugs.length < 2) return [];
  const pairKey = (a, b) => [a, b].sort().join('\u0000');
  const found = new Set(rows.map((r) => pairKey(r.drug_1, r.drug_2)));
  const out = [];
  for (let i = 0; i < drugs.length; i += 1) {
    for (let j = i + 1; j < drugs.length; j += 1) {
      const [a, b] = [drugs[i].drug_name, drugs[j].drug_name];
      if (!found.has(pairKey(a, b))) out.push({ drug_1: a, drug_2: b });
    }
  }
  return out;
}

// There is deliberately no pairwise function here. checkPair() existed only for the
// MCP server that used to live in this package; now that medguard-mcp is separate and
// reaches the data over REST, a pair is just checkInteractions() with two names, and a
// second code path for it would be a second thing to keep correct.

// All interactions involving one drug, optionally filtered by severity, PAGED.
// Resolves the name to canonical drug_ids first (name / generic / brand),
// consistent with checkInteractions.
//
// Returns { interactions, total, counts, unresolved } — an unknown drug is still
// distinguishable from one with nothing on record.
//
// Two things differ from checkInteractions, both because this list can be huge
// (Warfarin alone has 864 rows):
//
//   1. Only the OTHER drug is projected. The queried drug sits on one side of every
//      row, so returning both sides repeats it — and its ATC class — once per row.
//      That was ~37% of the payload, paid by whoever consumes it (currently an LLM
//      agent, where it is paid in context tokens).
//   2. `counts` is computed by a separate aggregate so a caller can ask "how many,
//      and how bad?" without fetching a single row.
//
// Ordering is most-severe-first and must stay that way: with paging, alphabetical
// ordering ('caution' < 'critical') would bury every critical past row 700.
//
// A combination is not one drug, so it gets no list: the answer names its ingredients
// (`combination`) for the caller to ask about each, or to check them together.
async function listForDrug(pg, name, { severity, limit = 20, offset = 0 } = {}) {
  const { entries } = await resolveEntries(pg, { names: [name] });
  const combo = entries.find((e) => e.kind === 'product' && e.ingredients.length > 1);
  if (combo) {
    return {
      interactions: [], total: 0, counts: { critical: 0, caution: 0 }, unresolved: [],
      combination: { name: combo.name, ingredients: combo.ingredients.map((i) => i.drugName) },
    };
  }
  const { ids, unresolved } = await resolveDrugIds(pg, [name]);
  if (!ids.length) {
    return { interactions: [], total: 0, counts: { critical: 0, caution: 0 }, unresolved, combination: null };
  }

  const params = [ids];
  let filter = '';
  if (severity) {
    params.push(severity);
    filter = ` AND i.severity = $${params.length}`;
  }

  // Totals first: cheap, indexed, and the whole answer for "how many?" questions.
  const tally = await pg.query(
    `SELECT i.severity, count(*)::int AS n
       FROM medguard.interactions i
      WHERE (i.drug_id_1 = ANY($1) OR i.drug_id_2 = ANY($1))${filter}
      GROUP BY i.severity`,
    params
  );
  const counts = { critical: 0, caution: 0 };
  for (const r of tally.rows) counts[r.severity] = r.n;
  const total = counts.critical + counts.caution;

  const pageParams = [...params, limit, offset];
  const res = await pg.query(
    // The queried drug is on one side; project the other side only.
    `SELECT CASE WHEN i.drug_id_1 = ANY($1) THEN d2.drug_name  ELSE d1.drug_name  END AS drug,
            CASE WHEN i.drug_id_1 = ANY($1) THEN d2.class_atc  ELSE d1.class_atc  END AS class_atc,
            CASE WHEN i.drug_id_1 = ANY($1) THEN d2.class_name ELSE d1.class_name END AS class_name,
            i.severity,
            i.level
       FROM medguard.interactions i
       JOIN medguard.drugs d1 ON i.drug_id_1 = d1.drug_id
       JOIN medguard.drugs d2 ON i.drug_id_2 = d2.drug_id
      WHERE (i.drug_id_1 = ANY($1) OR i.drug_id_2 = ANY($1))${filter}
      ORDER BY (i.severity = 'critical') DESC, 1
      LIMIT $${pageParams.length - 1} OFFSET $${pageParams.length}`,
    pageParams
  );
  return { interactions: res.rows, total, counts, unresolved, combination: null };
}

export { checkInteractions, listForDrug, MAX_INGREDIENTS };