import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildMcpServer } from '../src/server.js';
import { NotFoundError, AmbiguousError } from '../src/client.js';

// A stub REST client: `known` is the set of drug names the fake dataset contains (lower-cased).
function stubClient({
  rows = [], known = [], drug = null, searchRows = null,
  listRows = null, listTotal = null, listCounts = null,
  duplications = [],
  unpublished = [],
  sameIngredient = [], ambiguous = [], entries = [], combination = null, ambiguousDrug = null,
  heldBack = [],
  classList = null, medicineList = null, medicine = null, product = null,
} = {}) {
  listRows = listRows || rows;
  const calls = [];
  const missing = (names) => names.filter((n) => !known.includes(String(n).toLowerCase()));

  return {
    calls,
    async checkInteractions(drugs, products = []) {
      calls.push(['checkInteractions', drugs, ...(products.length ? [products] : [])]);
      const vague = ambiguous.map((a) => a.name.toLowerCase());
      const unresolved = missing(drugs).filter((n) => !vague.includes(String(n).toLowerCase()));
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
        // Forced higher than the rows, to simulate a big set.
        total: listTotal ?? all.length,
        counts: listCounts ?? counts,
        limit,
        offset,
      };
    },
  };
}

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