// The page canonicalises its own address, so the route rule lives only in the API.
export const medicineLink = (drugName) => `/medicines/${encodeURIComponent(drugName)}`
