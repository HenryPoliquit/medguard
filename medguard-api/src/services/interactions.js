import { findDuplications } from './classes.js';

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

// Resolve input names to canonical drug_ids, matching name / generic / brand,
// case-insensitively — so brand names ("Ziagen") and casing variants resolve.
//
// Returns { ids, unresolved }. Reporting the misses is not optional bookkeeping:
// "this drug isn't in the reference data" and "this drug has no interaction" are
// clinically opposite answers, and a caller that only sees `ids` cannot tell them
// apart — it silently renders a typo as reassurance. Every caller below therefore
// propagates `unresolved` up into the REST envelope, from which medguard-mcp's tool
// text and the SPA's /check view both carry it onward.
async function resolveDrugIds(pg, names) {
  const lowered = names.map((n) => String(n).toLowerCase());
  const res = await pg.query(
    // Report which supplied name each row answered, so a miss can be named back to
    // the user in the spelling they typed rather than as a bare count.
    // alt_names carries INN/BAN aliases the source data lacks, so "Paracetamol"
    // resolves to the row DDInter files under "Acetaminophen". See db/seed-aliases.js.
    `SELECT d.drug_id, q.name AS matched_query
       FROM unnest($1::text[]) AS q(name)
       JOIN medguard.drugs d
         ON lower(d.drug_name) = q.name
         OR lower(d.generic_name) = q.name
         OR EXISTS (SELECT 1 FROM unnest(d.brand_names) b WHERE lower(b) = q.name)
         OR EXISTS (SELECT 1 FROM unnest(d.alt_names) a WHERE lower(a) = q.name)`,
    [lowered]
  );
  const matched = new Set(res.rows.map((r) => r.matched_query));
  // De-duplicate ids (two inputs can be brand + generic of one drug) but keep the
  // caller's original spelling for anything that matched nothing.
  return {
    ids: [...new Set(res.rows.map((r) => r.drug_id))],
    unresolved: names.filter((n) => !matched.has(String(n).toLowerCase())),
  };
}

// Every known interaction among the supplied drug names (candidate + regimen).
// Names are resolved to canonical drugs first, so brand/generic/case all work;
// returned drug_1/drug_2 are the canonical names.
//
// Returns { interactions, unresolved }. An empty `interactions` means "no recorded
// interaction" ONLY when `unresolved` is empty too — otherwise part of the input
// was never looked up at all.
async function checkInteractions(pg, drugNames) {
  if (!Array.isArray(drugNames) || drugNames.length < 1) {
    return { interactions: [], unresolved: [], duplications: [] };
  }
  const { ids, unresolved } = await resolveDrugIds(pg, drugNames);
  if (ids.length < 2) return { interactions: [], unresolved, duplications: [] };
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
  return { interactions: res.rows, unresolved, duplications };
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
async function listForDrug(pg, name, { severity, limit = 20, offset = 0 } = {}) {
  const { ids, unresolved } = await resolveDrugIds(pg, [name]);
  if (!ids.length) {
    return { interactions: [], total: 0, counts: { critical: 0, caution: 0 }, unresolved };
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
  return { interactions: res.rows, total, counts, unresolved };
}

export { checkInteractions, listForDrug };