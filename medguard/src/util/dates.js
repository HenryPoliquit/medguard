// A date the API sends as text ("2030-06-05") in words, read as UTC so the reader's time zone
// never moves it a day: "5 June 2030", and "June 2030".
const utc = (iso) => new Date(`${iso}T00:00:00Z`)
export const inWords = (iso) => utc(iso)
  .toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
export const monthYear = (iso) => utc(iso)
  .toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
