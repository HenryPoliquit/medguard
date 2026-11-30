import { findDuplications, findUnpublishedCategoryDrugs } from './classes.js';
import { heldBackFor } from './heldBack.js';
import { resolveEntries } from './resolve.js';
import { attributePairs, sameIngredient } from './attribution.js';

// Severity was fixed at import (severityFromLevel); no row means no known interaction.

const INTERACTION_COLS = `
  d1.drug_name AS drug_1,
  d2.drug_name AS drug_2,
  d1.class_atc AS class_atc_1,
  d1.class_name AS class_name_1,
  d2.class_atc AS class_atc_2,
  d2.class_name AS class_name_2,
  i.severity,
  i.level,
  i.mechanism
`;

// A combination brings several drugs, and every one joins the pairwise query.
const MAX_INGREDIENTS = 60;

// An empty `interactions` means no recorded interaction ONLY when `unresolved` and `ambiguous` are
// empty too.
async function checkInteractions(pg, drugNames, productIds = [], { includeRetired = false } = {}) {
  const names = Array.isArray(drugNames) ? drugNames : [];
  const none = {
    interactions: [], unresolved: [], ambiguous: [], duplications: [], unpublished: [],
    sameIngredient: [], entries: [], heldBack: [],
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
  // It also says why, so the reader does not think it was misspelt.
  const held = unresolved.length ? await heldBackFor(pg, unresolved) : new Map();
  const heldBack = unresolved.filter((n) => held.has(n.trim().toLowerCase()))
    .map((name) => ({ name, products: held.get(name.trim().toLowerCase()) }));
  const found = { ...none, unresolved, ambiguous, entries, sameIngredient: sameIngredient(entries), heldBack };
  if (ids.length < 2) return found;
  // Reuses the ids so the two answers never disagree on which drugs were found.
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
  const entered = (rows) => attributePairs(rows, entries).filter((r) => r.between.length || r.inside.length);
  return {
    ...found,
    interactions: entered(res.rows),
    duplications,
    unpublished: entered(await unpublishedPairs(pg, ids, res.rows)),
  };
}

// The third negative: both drugs wholly in DDInter's unpublished ATC letters, and its website gave
// nothing, so an absence proves nothing.
// Reported beside the interactions, with no severity.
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


// Unknown and no-interaction are opposite answers, so the misses are returned. Only the other drug
// is projected (~37% of the payload).
// Most-severe-first, or paging buries every critical (alphabetically 'caution' < 'critical').
const ONE_MEDICINE = ' AND NOT (i.drug_id_1 = ANY($1) AND i.drug_id_2 = ANY($1))';

async function listForDrug(pg, name, { severity, limit = 20, offset = 0 } = {}) {
  const none = {
    interactions: [], total: 0, counts: { critical: 0, caution: 0 }, unresolved: [], ambiguous: [], combination: null,
  };
  const { entries, unresolved, ambiguous } = await resolveEntries(pg, { names: [name] });
  if (ambiguous.length) return { ...none, ambiguous };
  const combo = entries.find((e) => e.ingredients.length > 1);
  if (combo) {
    return { ...none, combination: { name: combo.name, ingredients: combo.ingredients.map((i) => i.drugName) } };
  }
  const ids = [...new Set(entries.flatMap((e) => e.ingredients.map((i) => i.drugId)))];
  if (!ids.length) return { ...none, unresolved };

  const params = [ids];
  let filter = '';
  if (severity) {
    params.push(severity);
    filter = ` AND i.severity = $${params.length}`;
  }

  const tally = await pg.query(
    `SELECT i.severity, count(*)::int AS n
       FROM medguard.interactions i
      WHERE (i.drug_id_1 = ANY($1) OR i.drug_id_2 = ANY($1))${ONE_MEDICINE}${filter}
      GROUP BY i.severity`,
    params
  );
  const counts = { critical: 0, caution: 0 };
  for (const r of tally.rows) counts[r.severity] = r.n;
  const total = counts.critical + counts.caution;

  const pageParams = [...params, limit, offset];
  const res = await pg.query(
    `SELECT CASE WHEN i.drug_id_1 = ANY($1) THEN d2.drug_name  ELSE d1.drug_name  END AS drug,
            CASE WHEN i.drug_id_1 = ANY($1) THEN d2.class_atc  ELSE d1.class_atc  END AS class_atc,
            CASE WHEN i.drug_id_1 = ANY($1) THEN d2.class_name ELSE d1.class_name END AS class_name,
            i.severity,
            i.level
       FROM medguard.interactions i
       JOIN medguard.drugs d1 ON i.drug_id_1 = d1.drug_id
       JOIN medguard.drugs d2 ON i.drug_id_2 = d2.drug_id
      WHERE (i.drug_id_1 = ANY($1) OR i.drug_id_2 = ANY($1))${ONE_MEDICINE}${filter}
      ORDER BY (i.severity = 'critical') DESC, 1
      LIMIT $${pageParams.length - 1} OFFSET $${pageParams.length}`,
    pageParams
  );
  return { ...none, interactions: res.rows, total, counts, unresolved };
}

export { checkInteractions, listForDrug, MAX_INGREDIENTS };