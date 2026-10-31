import { joinAnd } from '@/config/severity'
import { inWords } from '@/util/dates'

// The formulary line at the top of a medicine page: what the published documents show about
// the base medicine's PNDF listing (docs/audit/2026-10-31-formulary-record-spec.md §1). Added by
// a recorded circular, dated as printed; listed in more than one edition; else the plain line.
// Nothing when the September 2026 list does not list the plain medicine, as before: a route
// section keeps its own plain line. Never "removed" or "discontinued".
export function formularyLine(medicine) {
  if (!medicine.formulary || medicine.sections[0].section !== null) return null
  const { editions = [], added = null } = medicine.formularyRecord ?? {}
  if (added) return { kind: 'added', circular: added.circular.replace(/^DC /, ''), url: added.url, date: inWords(added.issued) }
  if (editions.length > 1) return { kind: 'editions', text: joinAnd(editions.map((e) => `in ${e.label}`)) }
  return { kind: 'plain' }
}
