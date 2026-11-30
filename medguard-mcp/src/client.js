// Holds NO credential: the caller's token is forwarded verbatim. Severity is passed through as the
// API returned it, never computed or re-mapped.
// A 404 can be the "not in the reference data" finding, so NotFoundError tells it apart from a
// transport failure.

class NotFoundError extends Error {
  constructor(message, heldBack = []) {
    super(message);
    this.name = 'NotFoundError';
    this.heldBack = heldBack;
  }
}

// An answer, not a failure: the caller is told which products to choose from.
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
    // Never invent a credential or fall back to someone else's.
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

    // Only the API's envelope is an answer; anything else read as {} would turn a failure into a
    // finding.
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
    searchDrugs: (q, limit) => request(`/api/drugs${qs({ q, limit })}`),
    searchHeldBack: (q) => request(`/api/public/held-back${qs({ q, limit: 5 })}`),

    getDrug: (name) => request(`/api/drugs/${encodeURIComponent(name)}`),

    // Callers MUST surface `unresolved`. DDInter's `mechanism` is dropped: a model would be invited
    // to explain it.
    checkInteractions: async (drugs, products = []) => {
      const res = await request('/api/interactions/check', {
        method: 'POST', body: products.length ? { drugs, products } : { drugs },
      });
      return { ...res, data: res.data.map(({ mechanism, ...row }) => row) };
    },

    // Paged server-side so this layer never forwards hundreds of rows to a model.
    listForDrug: (drug, { severity, limit, offset } = {}) =>
      request(`/api/interactions/${encodeURIComponent(drug)}${qs({ severity, limit, offset })}`),

    listClass: (atc, { country, limit, offset } = {}) =>
      request(`/api/classes/${encodeURIComponent(atc)}${qs({ country, limit, offset })}`),

    listMedicines: ({ group, country, letter, limit, offset } = {}) =>
      request(`/api/public/medicines${qs({ group, country, letter, limit, offset })}`),

    getMedicine: (key) => request(`/api/public/medicines/${encodeURIComponent(key)}`),

    getProduct: (id) => request(`/api/public/products/${encodeURIComponent(id)}`),
  };
}

export { createClient, NotFoundError, AmbiguousError };