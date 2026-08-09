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
    color: 'error',
    blockClass: 'danger',
    rank: 0, // most severe first when ordering
    note: 'Contraindicated or high-risk. Review before dispensing.',
  },
  caution: {
    label: 'Caution',
    icon: mdiAlert, // triangle shape
    color: 'warning',
    blockClass: 'warn',
    rank: 1,
    note: 'Interaction on record. Weigh against the clinical context.',
  },
  compatible: {
    label: 'Compatible',
    icon: mdiCheckDecagram, // badge/check shape
    color: 'success',
    blockClass: '',
    rank: 2,
    note: 'No interaction recorded in the reference data.',
  },
}

// Falls back to caution for an unrecognised value so an unknown severity is never
// rendered as reassuring.
export function severityFor(severity) {
  return severityDisplay[severity] || severityDisplay.caution
}

// Sort key for "most severe first". Reads the display rank of an already-decided
// severity; never derives severity itself.
export function severityRank(severity) {
  return severityFor(severity).rank
}

// Counts an interaction list by its (already-decided) severity, for the results
// summary header. Pure display aggregation — no clinical logic.
export function severitySummary(interactions = []) {
  const counts = { critical: 0, caution: 0, compatible: 0, total: 0 }
  for (const it of interactions) {
    const key = it && it.severity in severityDisplay ? it.severity : 'caution'
    counts[key] += 1
    counts.total += 1
  }
  return counts
}
