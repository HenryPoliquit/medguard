// The address of a medicine's page, by DDInter's drug name as it stands ("Diclofenac (topical)").
// The page canonicalises its own address (a route entry opens its base medicine at the
// section's anchor), so the route rule lives only in the API's src/services/medicines.js and
// nothing here knows it.
export const medicineLink = (drugName) => `/medicines/${encodeURIComponent(drugName)}`
