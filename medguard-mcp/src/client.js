// Thin fetch wrapper over the MedGuard REST API.
//
// Same shape as the SPA's client (medguard/src/util/api.js): unwrap the
// { success, data, ... } envelope, throw on non-2xx. Two differences:
//
//   1. The bearer token is supplied per instance rather than read from Firebase.
//      This server holds NO credential of its own — over HTTP the token is the
//      caller's, forwarded verbatim, so the MCP layer is a pure protocol adapter
//      and every request is attributed to whoever made it.
//   2. A 404 is not always an error. `GET /api/interactions/:drug` answers 404 for
//      a drug the dataset doesn't contain, and that IS the "not in the reference
//      data" finding the tools must relay — not a failure. NotFoundError carries
//      that case so callers can tell it apart from a transport problem.
//
// This file performs no interpretation of the data it fetches. Severity values are
// passed through exactly as the API returned them; nothing here computes, defaults,
// or re-maps one. That is the point of the split.

class NotFoundError extends Error {
  // heldBack: registered products of that name the API holds back, with why (may be empty).
  constructor(message, heldBack = []) {
    super(message);
    this.name = 'NotFoundError';
    this.heldBack = heldBack;
  }
}

// A 409 that names candidates: the name matches several products with different
// ingredients. An answer, not a failure: the caller is told which products to choose from.
class AmbiguousError extends Error {
  constructor(message, candidates) {
    super(message);
    this.name = 'AmbiguousError';
    this.candidates = candidates;
  }
}

function createClient({ baseUrl, token, fetchImpl = fetch } = {}) {
  if (!baseUrl) throw new Error('MEDGUARD_API_URL is required');
  const base = baseUrl.replace(/\/+$/, '');

  async function request(path, { method = 'GET', body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    // No token = no Authorization header. Let the API decide; never invent a
    // credential, and never fall back to one belonging to somebody else.
    if (token) headers.Authorization = `Bearer ${token}`;

    let res;
    try {
      res = await fetchImpl(`${base}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      throw new Error(`Could not reach the MedGuard API at ${base}: ${err.message}`, { cause: err });
    }

    // Only the API's own envelope is an answer. Anything else (an empty body, a proxy's HTML
    // page, Fastify's reply for a route that does not exist) read as {} would make a 200 an
    // empty result and a 404 "not in the reference data": a failure turned into a finding.
    const json = await res.json().catch(() => null);
    const envelope = json !== null && typeof json === 'object' && typeof json.success === 'boolean';
    if (!envelope || res.ok !== json.success) {
      throw new Error(`The MedGuard API's answer could not be read (${res.status})`);
    }
    if (res.status === 404) throw new NotFoundError(json.error || 'Not found', json.held_back ?? []);
    if (res.status === 409 && Array.isArray(json.candidates)) {
      throw new AmbiguousError(json.error || 'ambiguous', json.candidates);
    }
    if (!res.ok) throw new Error(json.error || `MedGuard API request failed (${res.status})`);
    return json;
  }

  const qs = (params) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
    }
    const s = q.toString();
    return s ? `?${s}` : '';
  };

  return {
    // GET /api/drugs — search by name / generic / brand.
    searchDrugs: (q, limit) => request(`/api/drugs${qs({ q, limit })}`),
    // Registered products MedGuard holds back, by brand: why a name found nothing.
    searchHeldBack: (q) => request(`/api/public/held-back${qs({ q, limit: 5 })}`),

    // GET /api/drugs/:name — full profile incl. class tags. Throws NotFoundError.
    getDrug: (name) => request(`/api/drugs/${encodeURIComponent(name)}`),

    // POST /api/interactions/check — every interaction among the supplied names.
    // The envelope carries `unresolved`, which callers MUST surface: it names the
    // drugs that were never looked up, and dropping it turns a typo into an all-clear.
    // `products` are product ids from searchDrugs: the unambiguous way to name a brand
    // that matches several products.
    // DDInter's `mechanism` is dropped here: the website shows it as DDInter's label, and a
    // model handed it would be invited to explain what it means, which nothing here may do.
    checkInteractions: async (drugs, products = []) => {
      const res = await request('/api/interactions/check', {
        method: 'POST', body: products.length ? { drugs, products } : { drugs },
      });
      return { ...res, data: res.data.map(({ mechanism, ...row }) => row) };
    },

    // GET /api/interactions/:drug — one PAGE of what a drug interacts with, plus
    // `total` and `counts` for the whole set. Paging happens server-side precisely so
    // this layer never holds — or forwards to a model — hundreds of rows nobody asked
    // for. Throws NotFoundError when the drug is absent from the reference data.
    listForDrug: (drug, { severity, limit, offset } = {}) =>
      request(`/api/interactions/${encodeURIComponent(drug)}${qs({ severity, limit, offset })}`),

    // GET /api/classes/:atc — one page of the drugs tagged with an ATC code or prefix.
    listClass: (atc, { country, limit, offset } = {}) =>
      request(`/api/classes/${encodeURIComponent(atc)}${qs({ country, limit, offset })}`),

    // GET /api/public/medicines — one page of the base medicines, by body system, letter, country.
    listMedicines: ({ group, country, letter, limit, offset } = {}) =>
      request(`/api/public/medicines${qs({ group, country, letter, limit, offset })}`),

    // GET /api/public/medicines/:key — one medicine's page, every brand with its presentations.
    getMedicine: (key) => request(`/api/public/medicines/${encodeURIComponent(key)}`),

    // GET /api/public/products/:id — one product's identity and each register's record of it.
    getProduct: (id) => request(`/api/public/products/${encodeURIComponent(id)}`),
  };
}

export { createClient, NotFoundError, AmbiguousError };