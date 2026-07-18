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
    icon: 'mdi-alert-octagon', // octagon shape
    color: 'error',
    blockClass: 'danger',
    note: 'Contraindicated or high-risk. Review before dispensing.',
  },
  caution: {
    label: 'Caution',
    icon: 'mdi-alert', // triangle shape
    color: 'warning',
    blockClass: 'warn',
    note: 'Interaction on record. Weigh against the clinical context.',
  },
  compatible: {
    label: 'Compatible',
    icon: 'mdi-check-decagram', // badge/check shape
    color: 'success',
    blockClass: '',
    note: 'No interaction recorded in the reference data.',
  },
}

// Falls back to caution for an unrecognised value so an unknown severity is never
// rendered as reassuring.
export function severityFor(severity) {
  return severityDisplay[severity] || severityDisplay.caution
}
