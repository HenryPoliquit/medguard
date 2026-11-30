import { mdiAlert, mdiAlertOctagon, mdiCheckDecagram } from '@mdi/js'
// DISPLAY only: the severity value is decided server-side (medguard-api/src/util/severity.js).
// Never derive it here.

export const severityDisplay = {
  critical: {
    label: 'Critical',
    icon: mdiAlertOctagon,
    tone: 'critical',
    rank: 0,
    note: 'Contraindicated or high-risk. Review before dispensing.',
  },
  caution: {
    label: 'Caution',
    icon: mdiAlert,
    tone: 'caution',
    rank: 1,
    note: 'Interaction on record. Weigh against the clinical context.',
  },
  compatible: {
    label: 'Compatible',
    icon: mdiCheckDecagram,
    tone: 'ok',
    rank: 2,
    note: 'No interaction recorded in the reference data.',
  },
}

// DDInter's "Unknown" level (18.6% of rows) gets its own badge, so it is never read as a graded
// Moderate.
const NOT_GRADED = {
  ...severityDisplay.caution,
  label: 'Not graded',
  tone: 'ungraded',
  note: 'Listed by DDInter without a severity grade. An interaction is on record.',
}

// An unknown severity is never rendered as reassuring.
export function severityFor(severity) {
  return severityDisplay[severity] || severityDisplay.caution
}

export function badgeFor(interaction) {
  const display = severityFor(interaction?.severity)
  return display === severityDisplay.caution && interaction?.level === 'Unknown' ? NOT_GRADED : display
}

export function severityRank(severity) {
  return severityFor(severity).rank
}

const LEVEL_ORDER = { Major: 0, Moderate: 1, Minor: 2, Unknown: 3 }
export function levelRank(level) {
  return LEVEL_ORDER[level] ?? LEVEL_ORDER.Unknown
}

// Not-graded rows are counted apart, so the summary matches the badges.
const COUNT_KEY = { critical: 'critical', caution: 'caution', ungraded: 'notGraded', ok: 'compatible' }
export function severitySummary(interactions = []) {
  const counts = { critical: 0, caution: 0, notGraded: 0, compatible: 0, total: 0 }
  for (const it of interactions) {
    counts[COUNT_KEY[badgeFor(it).tone]] += 1
    counts.total += 1
  }
  return counts
}

export function pairKey(it) {
  return [it.drug_1, it.drug_2].sort().join('\u0001')
}

export function freshPairs(prev = [], next = []) {
  const before = new Set(prev.map(pairKey))
  return new Set(next.map(pairKey).filter((k) => !before.has(k)))
}

export const joinAnd = (xs) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

export const insideOnly = (it) => !(it.between || []).length && (it.inside || []).length > 0

// Neither `row` nor `gap` means no known interaction.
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
        if (holders.get(drugs[i]) > 1 || holders.get(drugs[j]) > 1) continue
        const pair = { drug_1: drugs[i], drug_2: drugs[j] }
        pairs.push({ ...pair, row: rows.get(pairKey(pair)) ?? null, gap: gaps.has(pairKey(pair)) })
      }
    }
    if (pairs.length) groups.push({ product: e.name, pairs: pairs.sort((a, b) => order(a) - order(b)) })
  }
  return groups
}

// A combination alone is checked: its maker combined its ingredients.
export const loneCombination = (entries) =>
  Array.isArray(entries) && entries.length === 1 && (entries[0]?.ingredients?.length ?? 0) > 1

