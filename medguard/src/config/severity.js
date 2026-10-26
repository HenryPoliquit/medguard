import { mdiAlert, mdiAlertOctagon, mdiCheckDecagram } from '@mdi/js'
// DISPLAY mapping for interaction severity.
//
// The severity VALUE is decided once, server-side, by a fixed DDInter lookup
// (medguard-api/src/util/severity.js). This file only decides how an
// already-decided severity looks: a distinct shape (mdi icon) + a text label that
// reads without relying on colour — satisfying "severity shown by text and shape,
// not colour alone". It holds NO clinical logic; never derive severity from here.

export const severityDisplay = {
  critical: {
    label: 'Critical',
    icon: mdiAlertOctagon, // octagon shape
    tone: 'critical',
    rank: 0, // most severe first when ordering
    note: 'Contraindicated or high-risk. Review before dispensing.',
  },
  caution: {
    label: 'Caution',
    icon: mdiAlert, // triangle shape
    tone: 'caution',
    rank: 1,
    note: 'Interaction on record. Weigh against the clinical context.',
  },
  compatible: {
    label: 'Compatible',
    icon: mdiCheckDecagram, // badge/check shape
    tone: 'ok',
    rank: 2,
    note: 'No interaction recorded in the reference data.',
  },
}

// DDInter's own "Unknown" level: the source lists the pair without grading it (18.6% of
// stored rows). The severity stays caution, decided server-side; only the badge differs,
// so an ungraded row is never read as a graded Moderate one. Reading `level` here is
// display, not derivation: nothing in this file changes a severity.
const NOT_GRADED = {
  ...severityDisplay.caution,
  label: 'Not graded',
  tone: 'ungraded',
  note: 'Listed by DDInter without a severity grade. An interaction is on record.',
}

// Falls back to caution for an unrecognised value so an unknown severity is never
// rendered as reassuring.
export function severityFor(severity) {
  return severityDisplay[severity] || severityDisplay.caution
}

// The badge for one interaction row: its severity's display, or "Not graded" when DDInter
// lists the pair at level Unknown.
export function badgeFor(interaction) {
  const display = severityFor(interaction?.severity)
  return display === severityDisplay.caution && interaction?.level === 'Unknown' ? NOT_GRADED : display
}

// Sort key for "most severe first". Reads the display rank of an already-decided
// severity; never derives severity itself.
export function severityRank(severity) {
  return severityFor(severity).rank
}

// Within one severity, DDInter's own grading: Moderate before Minor, an ungraded row last.
// Display order only.
const LEVEL_ORDER = { Major: 0, Moderate: 1, Minor: 2, Unknown: 3 }
export function levelRank(level) {
  return LEVEL_ORDER[level] ?? LEVEL_ORDER.Unknown
}

// Counts an interaction list for the results summary. Pure display aggregation — no
// clinical logic. Not-graded rows are counted apart from graded cautions, so the numbers
// in the summary match the badges on the rows.
const COUNT_KEY = { critical: 'critical', caution: 'caution', ungraded: 'notGraded', ok: 'compatible' }
export function severitySummary(interactions = []) {
  const counts = { critical: 0, caution: 0, notGraded: 0, compatible: 0, total: 0 }
  for (const it of interactions) {
    counts[COUNT_KEY[badgeFor(it).tone]] += 1
    counts.total += 1
  }
  return counts
}

// A pair's identity, whichever way round the API names it.
export function pairKey(it) {
  return [it.drug_1, it.drug_2].sort().join('\u0001')
}

// Pairs in `next` that `prev` did not hold: what the last re-check added. It marks a
// change the pharmacist caused and says nothing about severity.
export function freshPairs(prev = [], next = []) {
  const before = new Set(prev.map(pairKey))
  return new Set(next.map(pairKey).filter((k) => !before.has(k)))
}

// "A", "A and B", "A, B and C".
export const joinAnd = (xs) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

// A pair no two entered medicines bring together: both drugs came in one product, which
// its maker combined (the API's `between` is empty, `inside` names it). Shown apart from
// what the reader combined, and never counted among it.
export const insideOnly = (it) => !(it.between || []).length && (it.inside || []).length > 0

// Each entered combination's own pairs that no two entries bring together, grouped by
// product: { product, pairs: [{ drug_1, drug_2, row, gap }] }. `row` is DDInter's row for
// the pair, `gap` says no lookup of it was possible, and neither means no known
// interaction. Pairs WITH a row come first, most severe first. No severity is derived here.
export function insideGroups(entries = [], interactions = [], unpublished = []) {
  const holders = new Map()
  for (const e of entries) {
    for (const d of e.ingredients || []) holders.set(d, (holders.get(d) || 0) + 1)
  }
  const rows = new Map(interactions.map((r) => [pairKey(r), r]))
  const gaps = new Set(unpublished.map(pairKey))
  const order = (p) => (p.row ? severityRank(p.row.severity) * 4 + levelRank(p.row.level) : p.gap ? 20 : 21)
  const groups = []
  for (const e of entries) {
    const drugs = [...(e.ingredients || [])].sort()
    const pairs = []
    for (let i = 0; i < drugs.length; i += 1) {
      for (let j = i + 1; j < drugs.length; j += 1) {
        // Either drug in another entry too: two entries bring the pair together, so it
        // is in the main list instead.
        if (holders.get(drugs[i]) > 1 || holders.get(drugs[j]) > 1) continue
        const pair = { drug_1: drugs[i], drug_2: drugs[j] }
        pairs.push({ ...pair, row: rows.get(pairKey(pair)) ?? null, gap: gaps.has(pairKey(pair)) })
      }
    }
    if (pairs.length) groups.push({ product: e.name, pairs: pairs.sort((a, b) => order(a) - order(b)) })
  }
  return groups
}

// One entry that holds two or more ingredients: a combination checked on its own, whose maker
// combined its ingredients (owner, 2026-10-27: Alaxan alone checked nothing). Check and the shelf
// show its findings although only one medicine was entered.
export const loneCombination = (entries) =>
  Array.isArray(entries) && entries.length === 1 && (entries[0]?.ingredients?.length ?? 0) > 1

