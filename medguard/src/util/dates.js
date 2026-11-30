// Read as UTC so the reader's time zone never moves it a day.
const utc = (iso) => new Date(`${iso}T00:00:00Z`)
export const inWords = (iso) => utc(iso)
  .toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
export const monthYear = (iso) => utc(iso)
  .toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
