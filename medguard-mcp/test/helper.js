import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildMcpServer } from '../src/server.js';
import { NotFoundError, AmbiguousError } from '../src/client.js';

// A stub MedGuard REST client. Tests declare what the API would answer, so the tool
// layer is exercised without a network or a database — the same role test/helper.js
// played with a mocked `pg` back when the tools lived inside the API.
//
// `known` is the set of drug names the fake dataset contains (lower-cased), which is
// what lets a test express "this drug exists, that one doesn't" — the distinction the
// whole grounding invariant rests on.
function stubClient({
  rows = [], known = [], drug = null, searchRows = null,
  // listForDrug is paged, so it gets its own knobs: the rows a page can draw from,
  // and optional overrides to simulate a set far larger than the fixtures.
  listRows = null, listTotal = null, listCounts = null,
  // Shared-class findings the API returns alongside the interactions.
  duplications = [],
  // Pairs whose absence carries no information, because DDInter publishes no file
  // that could have held them. See the third-negative tests.
  unpublished = [],
  // The product model (docs/audit/2026-10-21-combination-products-spec.md): one drug
  // through two entries, names that match several products, what was entered, a
  // combination asked about as one drug, and a profile lookup that is ambiguous.
  sameIngredient = [], ambiguous = [], entries = [], combination = null, ambiguousDrug = null,
  // Registered products MedGuard holds back ({ name, products }), beside unresolved names.
  heldBack = [],
  // The lists and records: what GET /api/classes/:atc, /api/public/medicines, one medicine's
  // page and one product's profile answer. Null is the API's 404.
  classList = null, medicineList = null, medicine = null, product = null,
} = {}) {
  listRows = listRows || rows;
  const calls = [];
  const missing = (names) => names.filter((n) => !known.includes(String(n).toLowerCase()));

  return {
    calls,
    async checkInteractions(drugs, products = []) {
      calls.push(['checkInteractions', drugs, ...(products.length ? [products] : [])]);
      // An ambiguous name is reported as ambiguous, not as unresolved, as the API does.
      const vague = ambiguous.map((a) => a.name.toLowerCase());
      const unresolved = missing(drugs).filter((n) => !vague.includes(String(n).toLowerCase()));
      // Mirror the real API: fewer than two resolved entries means nothing was compared.
      const resolved = drugs.length - unresolved.length - vague.length + products.length;
      const data = resolved >= 2 ? rows : [];
      return {
        success: true, data, count: data.length, unresolved, ambiguous, duplications, unpublished,
        sameIngredient, entries, heldBack: heldBack.filter((h) => unresolved.includes(h.name)),
      };
    },
    async searchDrugs(q, limit) {
      calls.push(['searchDrugs', q, limit]);
      const data = searchRows || [];
      return { success: true, data, count: data.length };
    },
    async searchHeldBack(q) {
      calls.push(['searchHeldBack', q]);
      const data = heldBack.filter((h) => h.name.toLowerCase().includes(String(q).toLowerCase())).flatMap((h) => h.products);
      return { success: true, data, count: data.length };
    },
    async getDrug(name) {
      calls.push(['getDrug', name]);
      if (ambiguousDrug) throw new AmbiguousError('ambiguous', ambiguousDrug);
      if (!drug) throw new NotFoundError('Drug not found', heldBack.find((h) => h.name === name)?.products ?? []);
      return { success: true, data: drug };
    },
    async listClass(atc, options = {}) {
      calls.push(['listClass', atc, options]);
      if (!classList) throw new NotFoundError('Class not found');
      return { success: true, data: classList };
    },
    async listMedicines(options = {}) {
      calls.push(['listMedicines', options]);
      return { success: true, ...medicineList };
    },
    async getMedicine(key) {
      calls.push(['getMedicine', key]);
      if (!medicine) throw new NotFoundError('Medicine not found');
      return { success: true, data: medicine };
    },
    async getProduct(id) {
      calls.push(['getProduct', id]);
      if (!product) throw new NotFoundError('Drug not found');
      return { success: true, data: product };
    },
    // Mirrors the paged REST shape: a page of rows plus totals for the WHOLE set, so a
    // test can tell "showing 2 of 800" apart from "there are only 2".
    async listForDrug(name, { severity, limit = 20, offset = 0 } = {}) {
      calls.push(['listForDrug', name, { severity, limit, offset }]);
      if (ambiguousDrug) throw new AmbiguousError('ambiguous', ambiguousDrug);
      if (missing([name]).length) {
        throw new NotFoundError(`Drug not found in the reference data: ${name}`, heldBack.find((h) => h.name === name)?.products ?? []);
      }
      if (combination) {
        return {
          success: true, data: [], count: 0, total: 0, counts: { critical: 0, caution: 0 }, limit, offset, combination,
        };
      }
      const src = listRows.length ? listRows : [];
      const all = severity ? src.filter((r) => r.severity === severity) : src;
      const counts = { critical: 0, caution: 0 };
      for (const r of all) counts[r.severity] += 1;
      const page = all.slice(offset, offset + limit);
      return {
        success: true,
        data: page,
        count: page.length,
        // `total` can be forced higher than the rows supplied, to simulate a big set
        // without inventing hundreds of fixtures.
        total: listTotal ?? all.length,
        counts: listCounts ?? counts,
        limit,
        offset,
      };
    },
  };
}

// A client whose every call fails, for the upstream-unreachable path.
function failingClient(message = 'connect ECONNREFUSED') {
  const fail = async () => { throw new Error(message); };
  return {
    checkInteractions: fail, searchDrugs: fail, getDrug: fail, listForDrug: fail,
    listClass: fail, listMedicines: fail, getMedicine: fail, getProduct: fail,
  };
}

async function connect(client) {
  const server = buildMcpServer(client);
  const [ct, st] = InMemoryTransport.createLinkedPair();
  const mcp = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([server.connect(st), mcp.connect(ct)]);
  return mcp;
}

const CRITICAL_ROW = {
  drug_1: 'Warfarin', drug_2: 'Acetylsalicylic acid',
  severity: 'critical', level: 'Major', mechanism: null,
};
const CAUTION_ROW = {
  drug_1: 'Warfarin', drug_2: 'Simvastatin',
  severity: 'caution', level: 'Minor', mechanism: null,
};

export { stubClient, failingClient, connect, CRITICAL_ROW, CAUTION_ROW };