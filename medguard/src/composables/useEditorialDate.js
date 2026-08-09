// Editorial date strings, shared by the masthead and the ledger meta lines.
//   long  → "18 JULY 2026"  (masthead)
//   short → "18 JUL 2026"   (dashboard / compact meta)

export function formatEditorialDate(date = new Date(), style = 'long') {
  const month = style === 'short' ? 'short' : 'long'
  return date
    .toLocaleDateString('en-GB', { day: '2-digit', month, year: 'numeric' })
    .toUpperCase()
}

export function useEditorialDate(date = new Date()) {
  return {
    long: formatEditorialDate(date, 'long'),
    short: formatEditorialDate(date, 'short'),
  }
}
