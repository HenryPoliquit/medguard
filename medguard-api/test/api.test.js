import { test } from 'node:test';
import assert from 'node:assert';
import { buildApp, AUTH } from './helper.js';
import { DOMAIN_WORDS } from '../src/config/domains.js';
import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import config from '../src/config/index.js';
import errorHandler from '../src/plugins/errorHandler.js';
import publicRoutes from '../src/routes/public.js';
import medicinesRoutes from '../src/routes/medicines.js';
import formularyRoutes from '../src/routes/formulary.js';

test('protected route rejects requests without a token', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const res = await app.inject({ method: 'GET', url: '/api/drugs' });
  assert.equal(res.statusCode, 401);
});

test('auth/me echoes the decoded Firebase user', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const res = await app.inject({ method: 'GET', url: '/api/auth/me', headers: AUTH });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.payload);
  assert.equal(body.user.email, 'pharmacist@example.com');
});

test('drugs search passes through service rows', async () => {
  const rows = [{ drug_id: 1, drug_name: 'Warfarin', generic_name: 'warfarin' }];
  // The drug query answers; the combination-name and product-brand queries that follow find nothing.
  const app = buildApp(async (text) => (text.includes('FROM medguard.products p') || text.includes('medguard.combination_names')
    ? { rows: [], rowCount: 0 } : { rows, rowCount: rows.length }));
  const res = await app.inject({ method: 'GET', url: '/api/drugs?q=warf', headers: AUTH });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.payload);
  assert.equal(body.count, 1);
  assert.equal(body.data[0].drug_name, 'Warfarin');
});

// checkInteractions first resolves names (src/services/resolve.js): a drug-name pass
// that reports which supplied name each row answered, then a brand pass for the names
// no drug answered. Then the interactions query. Build a mock that branches on which
// one is being asked, resolving only `resolvable` names, as drugs.
function interactionsMock(rows, resolvable, { tally = null } = {}) {
  return async (text, params) => {
    if (text.includes('AS q(name)') && text.includes('JOIN medguard.drugs d')) {
      const asked = params[0];
      const hits = asked
        .filter((n) => resolvable.includes(n))
        // Named as the interaction rows name them, as the real table does: a pair is attributed
        // to the entries holding its drugs, by name, and one nothing entered is dropped.
        .map((n, i) => ({ name: n, drug_id: i + 1, drug_name: n[0].toUpperCase() + n.slice(1) }));
      return { rows: hits, rowCount: hits.length };
    }
    if (text.includes('JOIN medguard.products p')) return { rows: [], rowCount: 0 };
    if (text.includes('medguard.combination_names')) return { rows: [], rowCount: 0 };
    if (text.includes('medguard.held_back_products')) return { rows: [], rowCount: 0 };
    // listForDrug runs a severity tally before fetching the page; branch on it so a
    // test can make `total` differ from the rows returned.
    if (text.includes('count(*)::int')) {
      const t = tally || [{ severity: 'critical', n: rows.length }];
      return { rows: t, rowCount: t.length };
    }
    return { rows, rowCount: rows.length };
  };
}

// Shaped as the service actually projects it: both sides with their ATC class (the
// SPA renders all of it), and DDInter's `mechanism` flags.
const CHECK_ROWS = [
  {
    drug_1: 'Warfarin', drug_2: 'Acetylsalicylic acid',
    class_atc_1: 'B01AA', class_name_1: 'Vitamin K antagonists',
    class_atc_2: 'A01AD', class_name_2: 'Other agents for local oral treatment',
    severity: 'critical', level: 'Major', mechanism: 'synergistic_effect',
  },
  {
    drug_1: 'Warfarin', drug_2: 'Simvastatin',
    class_atc_1: 'B01AA', class_name_1: 'Vitamin K antagonists',
    class_atc_2: 'C10AA', class_name_2: 'Statins',
    severity: 'caution', level: 'Minor',
  },
];

test('interactions/check returns the stored-severity rows', async () => {
  // Severity is derived once at import time and stored; the route/service just
  // returns it. Absence of a pair (not returned here) means compatible.
  const app = buildApp(
    interactionsMock(CHECK_ROWS, ['warfarin', 'acetylsalicylic acid', 'simvastatin'])
  );
  const res = await app.inject({
    method: 'POST',
    url: '/api/interactions/check',
    headers: AUTH,
    payload: { drugs: ['Warfarin', 'Acetylsalicylic acid', 'Simvastatin'] },
  });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.payload);
  assert.equal(body.count, 2);
  assert.equal(body.data[0].severity, 'critical');
  assert.equal(body.data[1].severity, 'caution');
  // The response schema drops an undeclared field, so this proves it is declared.
  assert.equal(body.data[0].mechanism, 'synergistic_effect');
  // Everything resolved, so an empty `unresolved` is what makes the absence of a
  // pair readable as "compatible".
  assert.deepEqual(body.unresolved, []);
});

test('interactions/check reports names it could not resolve', async () => {
  // The safety-critical case: a drug the dataset has never heard of must be named
  // back to the caller, never silently dropped so the result reads as an all-clear.
  const app = buildApp(interactionsMock(CHECK_ROWS, ['warfarin', 'acetylsalicylic acid']));
  const res = await app.inject({
    method: 'POST',
    url: '/api/interactions/check',
    headers: AUTH,
    payload: { drugs: ['Warfarin', 'Acetylsalicylic acid', 'Notadrug'] },
  });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.payload);
  // Reported in the spelling the caller supplied, not lower-cased.
  assert.deepEqual(body.unresolved, ['Notadrug']);
});

test('interactions/check caps the drug list', async () => {
  // Unbounded input would go straight into an = ANY($1) array.
  const app = buildApp(interactionsMock([], []));
  const res = await app.inject({
    method: 'POST',
    url: '/api/interactions/check',
    headers: AUTH,
    payload: { drugs: Array.from({ length: 26 }, (_, i) => `Drug${i}`) },
  });
  assert.equal(res.statusCode, 400);
});

test('interactions/check caps names and products together at 25 entries', async () => {
  const app = buildApp(interactionsMock([], []));
  const over = await app.inject({
    method: 'POST', url: '/api/interactions/check', headers: AUTH,
    payload: {
      drugs: Array.from({ length: 20 }, (_, i) => `Drug${i}`),
      products: Array.from({ length: 6 }, (_, i) => i + 1),
    },
  });
  assert.equal(over.statusCode, 400);
  // Products alone are a valid check: the website sends the products the user picked.
  const productsOnly = await app.inject({
    method: 'POST', url: '/api/interactions/check', headers: AUTH,
    payload: { drugs: [], products: [1, 2] },
  });
  assert.equal(productsOnly.statusCode, 200);
});

test('interactions/:drug answers 409 with the candidates for a brand meaning several products', async () => {
  // Not "not in the reference data": the brand is on file twice, with different ingredients.
  const app = buildApp(async (text) => {
    if (text.includes('JOIN medguard.drugs d ON') && text.includes('AS q(name)')) return { rows: [], rowCount: 0 };
    if (text.includes('JOIN medguard.products p')) {
      const rows = [
        { name: 'norgesic', product_id: 11, brand: 'Norgesic', country_code: 'US', ingredient_key: '1+2+3' },
        { name: 'norgesic', product_id: 12, brand: 'Norgesic', country_code: 'SG', ingredient_key: '3+4' },
      ];
      return { rows, rowCount: rows.length };
    }
    if (text.includes('FROM medguard.product_ingredients pi')) {
      const rows = [
        { product_id: 11, drug_id: 1, drug_name: 'Acetylsalicylic acid' },
        { product_id: 11, drug_id: 2, drug_name: 'Caffeine' },
        { product_id: 11, drug_id: 3, drug_name: 'Orphenadrine' },
        { product_id: 12, drug_id: 4, drug_name: 'Acetaminophen' },
        { product_id: 12, drug_id: 3, drug_name: 'Orphenadrine' },
      ];
      return { rows, rowCount: rows.length };
    }
    return { rows: [], rowCount: 0 };
  });
  const res = await app.inject({ method: 'GET', url: '/api/interactions/Norgesic', headers: AUTH });
  assert.equal(res.statusCode, 409);
  const body = JSON.parse(res.payload);
  assert.equal(body.error, 'ambiguous');
  assert.deepEqual(body.candidates.map((c) => c.productId), [11, 12]);
});

test('interactions/:drug 404s for a drug absent from the reference data', async () => {
  // An empty list must mean "nothing on record for a known drug" — an unknown drug
  // is a different answer and gets a different status.
  const app = buildApp(interactionsMock([], []));
  const res = await app.inject({ method: 'GET', url: '/api/interactions/Notadrug', headers: AUTH });
  assert.equal(res.statusCode, 404);
  assert.match(JSON.parse(res.payload).error, /not found in the reference data/i);
});

// The single-drug list can be enormous (Warfarin: 864). The envelope has to let a
// caller learn the size and severity split without pulling a single row, and has to
// make clear that `data` is one page — otherwise a consumer reads 20 as "all".
test('interactions/:drug returns a page plus totals for the whole set', async () => {
  const page = [
    { drug: 'Amiodarone', class_atc: 'C01BD', class_name: 'Antiarrhythmics', severity: 'critical', level: 'Major' },
  ];
  const app = buildApp(interactionsMock(page, ['warfarin'], {
    tally: [{ severity: 'critical', n: 133 }, { severity: 'caution', n: 731 }],
  }));
  const res = await app.inject({ method: 'GET', url: '/api/interactions/Warfarin?limit=1', headers: AUTH });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.payload);
  assert.equal(body.count, 1, 'count is this page');
  assert.equal(body.total, 864, 'total is everything matching');
  assert.deepEqual(body.counts, { critical: 133, caution: 731 });
  assert.equal(body.limit, 1);
  assert.equal(body.offset, 0);
  // The row names the OTHER drug only — the queried one is implicit, and repeating it
  // on every row was ~37% of the old payload.
  assert.equal(body.data[0].drug, 'Amiodarone');
  assert.equal('drug_1' in body.data[0], false);
  assert.equal('mechanism' in body.data[0], false);
});

test('interactions/:drug defaults to a bounded page and caps limit', async () => {
  const app = buildApp(interactionsMock([], ['warfarin']));
  const def = await app.inject({ method: 'GET', url: '/api/interactions/Warfarin', headers: AUTH });
  assert.equal(JSON.parse(def.payload).limit, 20, 'unbounded by default is what caused the problem');

  const over = await app.inject({ method: 'GET', url: '/api/interactions/Warfarin?limit=500', headers: AUTH });
  assert.equal(over.statusCode, 400, 'limit is capped at 200');
});

test('interactions/:drug rejects an invalid severity filter', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const res = await app.inject({ method: 'GET', url: '/api/interactions/Warfarin?severity=nope', headers: AUTH });
  assert.equal(res.statusCode, 400);
});

test('interactions/:drug rejects the removed "compatible" filter', async () => {
  // 'compatible' is the absence of a row, never a stored value — no longer a valid filter.
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const res = await app.inject({ method: 'GET', url: '/api/interactions/Warfarin?severity=compatible', headers: AUTH });
  assert.equal(res.statusCode, 400);
});

test('classes/:atc returns 404 when empty', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const res = await app.inject({ method: 'GET', url: '/api/classes/C10AA', headers: AUTH });
  assert.equal(res.statusCode, 404);
});

test('chat returns 501 when no agent is configured', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const res = await app.inject({ method: 'POST', url: '/api/chat', headers: AUTH, payload: { message: 'hi' } });
  assert.equal(res.statusCode, 501);
});

// The proxy is exercised with a stubbed fetch: the agent is a separate service, and
// what this route owns is the envelope, not the answer.
async function withAgent(url, fetchImpl, fn) {
  const realFetch = globalThis.fetch;
  config.agent.url = url;
  globalThis.fetch = fetchImpl;
  try {
    await fn();
  } finally {
    globalThis.fetch = realFetch;
    config.agent.url = null;
  }
}

// The chat route reserves a quota turn before calling the agent, so a stub that returns
// no rows reads as "quota spent". These stubs answer as the quota table would.
const quotaLeft = async () => ({ rows: [{ turns: 3 }], rowCount: 1 });
const quotaSpent = async () => ({ rows: [], rowCount: 0 });

test('chat proxies to the agent and returns the lookups behind the answer', async () => {
  const app = buildApp(quotaLeft);
  await withAgent('http://agent.test', async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      answer: 'Warfarin + Aspirin: CRITICAL.',
      tool_calls: [{ tool: 'checkInteraction', args: { drugA: 'Warfarin', drugB: 'Aspirin' } }],
      grounded: true,
    }),
  }), async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/chat', headers: AUTH, payload: { message: 'warfarin and aspirin?' },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.payload);
    assert.equal(body.success, true);
    assert.match(body.data.answer, /CRITICAL/);
    assert.equal(body.data.grounded, true);
    assert.equal(body.data.tool_calls[0].tool, 'checkInteraction');
    // What is left today travels with the answer, so a client can warn before the wall.
    assert.equal(body.data.remaining, config.chat.dailyMax - 3);
  });
});

test('the fixed refusal travels with its mark, since it has no lookup behind it', async () => {
  const app = buildApp(quotaLeft);
  await withAgent('http://agent.test', async () => ({
    ok: true,
    status: 200,
    json: async () => ({ answer: 'MedGuard does not record that.', tool_calls: [], grounded: false, refused: true }),
  }), async () => {
    const res = await app.inject({ method: 'POST', url: '/api/chat', headers: AUTH, payload: { message: 'good for fever?' } });
    const { data } = JSON.parse(res.payload);
    assert.equal(data.refused, true);
    assert.equal(data.grounded, false);
  });
});

test('chat forwards the earlier turns of a follow-up to the agent', async () => {
  const app = buildApp(quotaLeft);
  let sent;
  await withAgent('http://agent.test', async (_url, init) => {
    sent = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => ({ answer: 'Caution.', tool_calls: [], grounded: true }) };
  }, async () => {
    const history = [{ question: 'Warfarin and aspirin?', answer: 'Critical.' }, { question: 'Another?' }];
    const res = await app.inject({
      method: 'POST', url: '/api/chat', headers: AUTH, payload: { message: 'And metformin?', history },
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(sent, { message: 'And metformin?', history });
  });
});

test('a question with no earlier turns goes to the agent alone', async () => {
  const app = buildApp(quotaLeft);
  let sent;
  await withAgent('http://agent.test', async (_url, init) => {
    sent = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => ({ answer: 'Critical.', tool_calls: [], grounded: true }) };
  }, async () => {
    await app.inject({ method: 'POST', url: '/api/chat', headers: AUTH, payload: { message: 'Warfarin and aspirin?' } });
    assert.deepEqual(sent, { message: 'Warfarin and aspirin?' });
  });
});

// This route is the one that costs money, and a client decides what history it sends, so the
// limits are the server's: more would be paid for on every model call in the turn.
for (const [what, history] of [
  ['more than three earlier turns', Array.from({ length: 4 }, () => ({ question: 'q', answer: 'a' }))],
  ['an earlier question too long', [{ question: 'q'.repeat(2001), answer: 'a' }]],
  ['an earlier answer too long', [{ question: 'q', answer: 'a'.repeat(2001) }]],
  ['an earlier turn with no question', [{ answer: 'a' }]],
]) {
  test(`chat refuses ${what}, and spends no turn`, async () => {
    let queried = false;
    const app = buildApp(async () => { queried = true; return { rows: [{ turns: 3 }], rowCount: 1 }; });
    const res = await app.inject({ method: 'POST', url: '/api/chat', headers: AUTH, payload: { message: 'And metformin?', history } });
    assert.equal(res.statusCode, 400);
    assert.equal(queried, false);
  });
}

test('an unreachable agent is an error, never an answer', async () => {
  const app = buildApp(quotaLeft);
  await withAgent('http://agent.test', async () => { throw new Error('ECONNREFUSED'); }, async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/chat', headers: AUTH, payload: { message: 'warfarin and aspirin?' },
    });
    assert.equal(res.statusCode, 502);
    const body = JSON.parse(res.payload);
    assert.equal(body.success, false);
    assert.match(body.error, /No lookup was performed/);
  });
});

// A 200 with no answer in it would show an empty reply where an answer belongs.
for (const answer of [undefined, '', '   ', 42]) {
  test(`an agent reply with no answer is an error, never a blank answer (${JSON.stringify(answer)})`, async () => {
    const app = buildApp(quotaLeft);
    await withAgent('http://agent.test', async () => ({
      ok: true, status: 200, json: async () => ({ answer, tool_calls: [], grounded: false }),
    }), async () => {
      const res = await app.inject({ method: 'POST', url: '/api/chat', headers: AUTH, payload: { message: 'warfarin and aspirin?' } });
      assert.equal(res.statusCode, 502);
      assert.equal(JSON.parse(res.payload).success, false);
    });
  });
}

for (const billed of [false, true]) {
test(`a busy model is a failure, and only an unbilled turn is given back (billed: ${billed})`, async () => {
  const sql = [];
  const app = buildApp(async (text) => { sql.push(text); return { rows: [{ turns: 3, day: '2026-10-24' }], rowCount: 1 }; });
  await withAgent('http://agent.test', async () => ({
    ok: false, status: 503, json: async () => ({ error: 'model_busy', billed }),
  }), async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/chat', headers: AUTH, payload: { message: 'digoxin and amiodarone?' },
    });
    assert.equal(res.statusCode, 503);
    assert.deepStrictEqual(JSON.parse(res.payload), {
      success: false,
      error: "The model is busy (Google's usage limit). Try again in a minute. No answer was given.",
    });
    // Given back only when no model call answered: a turn Vertex billed stays counted, or
    // the daily cap that protects the bill could be walked past.
    const released = sql.some((t) => /UPDATE medguard\.chat_usage/.test(t) && /turns - 1/.test(t));
    assert.strictEqual(released, !billed, sql.join('\n'));
  });
});
}

// The quota is the limit that protects the bill, so a spent one must stop the request
// BEFORE the model is called. A 429 that still cost a Vertex turn would be decoration.
test('a spent daily quota refuses without reaching the agent', async () => {
  const app = buildApp(quotaSpent);
  let called = false;
  await withAgent('http://agent.test', async () => { called = true; return { ok: true, status: 200, json: async () => ({}) }; }, async () => {
    const res = await app.inject({
      method: 'POST', url: '/api/chat', headers: AUTH, payload: { message: 'warfarin and aspirin?' },
    });
    assert.equal(res.statusCode, 429);
    const body = JSON.parse(res.payload);
    assert.equal(body.success, false);
    assert.match(body.error, /Daily chat limit reached/);
    assert.equal(called, false, 'the agent must not be called once the quota is spent');
  });
});

// A deployment with no agent answers 501 first, so nobody's allowance is spent proving
// that the feature is not switched on.
test('an unconfigured agent does not spend a quota turn', async () => {
  let queried = false;
  const app = buildApp(async () => { queried = true; return { rows: [{ turns: 1 }], rowCount: 1 }; });
  const res = await app.inject({ method: 'POST', url: '/api/chat', headers: AUTH, payload: { message: 'hi' } });
  assert.equal(res.statusCode, 501);
  assert.equal(queried, false);
});

test('chat rejects an empty question before reaching the agent', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const res = await app.inject({ method: 'POST', url: '/api/chat', headers: AUTH, payload: { message: '' } });
  assert.equal(res.statusCode, 400);
});

test('the Philippine names are public, and are names only', async () => {
  const rows = [{ drug_name: 'Acetaminophen', ph_name: 'Paracetamol', severity: 'critical', drug_id: 1 }];
  const app = buildApp(async () => ({ rows, rowCount: rows.length }));
  const res = await app.inject({ method: 'GET', url: '/api/public/philippine-names' }); // no auth header
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.payload), { success: true, data: { Acetaminophen: 'Paracetamol' } });
});

test('public drugs search works WITHOUT a token', async () => {
  const rows = [{ drug_id: 1, drug_name: 'Paracetamol', generic_name: 'acetaminophen' }];
  const app = buildApp(async () => ({ rows, rowCount: rows.length }));
  const res = await app.inject({ method: 'GET', url: '/api/public/drugs?q=para' }); // no auth header
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.payload);
  assert.equal(body.data[0].drug_name, 'Paracetamol');
  assert.equal(body.data[0].drug_id, undefined); // minimal shape, no internal id leaked
});

// The public profile's queries, answered by shape: the resolver's drug-name pass
// (src/services/resolve.js), then the profile's own queries (src/services/drugs.js).
function profileMock(drugRow, { formularies = [] } = {}) {
  return async (text, params) => {
    if (text.includes('AS q(name)') && text.includes('JOIN medguard.drugs d')) {
      const rows = params[0].map((name) => ({ name, drug_id: drugRow.drug_id, drug_name: drugRow.drug_name }));
      return { rows, rowCount: rows.length };
    }
    if (text.includes('FROM medguard.drug_formulary')) {
      return { rows: formularies.map((source) => ({ source })), rowCount: formularies.length };
    }
    if (text.includes('WHERE d.drug_id = $1')) return { rows: [drugRow], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  };
}

test('public drug profile exposes identity only — no interaction/severity fields', async () => {
  const drugRow = {
    drug_id: 1, drug_name: 'Panadol', ddinter_id: 'DDInter1', generic_name: 'acetaminophen',
    brand_names: ['Tylenol', 'Biogesic'], class_atc: 'N02BE01', class_name: 'Analgesics',
  };
  const app = buildApp(profileMock(drugRow));
  const res = await app.inject({ method: 'GET', url: '/api/public/drugs/Panadol' });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.payload);
  assert.equal(body.data.genericName, 'acetaminophen');
  assert.deepEqual(body.data.brandNames, ['Tylenol', 'Biogesic']);
  // The public boundary: no interaction/severity data, no internal ids.
  for (const k of ['severity', 'level', 'mechanism', 'drug_id', 'ddinter_id']) {
    assert.equal(k in body.data, false, `public profile must not expose ${k}`);
  }
});

test('public drug profile names the formularies that list the drug', async () => {
  // The route's response schema is enforced, so a field it does not declare is dropped
  // on the way out. This is the request Compare makes.
  const drugRow = {
    drug_id: 14, drug_name: 'Acetaminophen', ddinter_id: 'DDInter20', generic_name: 'acetaminophen',
    brand_names: ['Biogesic'], class_atc: 'N02BE', class_name: 'Anilides',
  };
  const app = buildApp(profileMock(drugRow, { formularies: ['pndf'] }));
  const res = await app.inject({ method: 'GET', url: '/api/public/drugs/Biogesic' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.payload).data.formularies, ['pndf']);
});

test('public product profile exposes identity only — no interaction/severity fields', async () => {
  const app = buildApp(async (text) => {
    if (text.includes('WHERE product_id = ANY($1)')) {
      return { rows: [{ product_id: 7, brand: 'Augmentin', country_code: 'US', ingredient_key: '1+2' }], rowCount: 1 };
    }
    if (text.includes('FROM medguard.product_ingredients pi')) {
      return {
        rows: [
          { product_id: 7, drug_id: 1, drug_name: 'Amoxicillin' },
          { product_id: 7, drug_id: 2, drug_name: 'Clavulanic acid' },
        ],
        rowCount: 2,
      };
    }
    if (text.includes('COALESCE(generic_name')) {
      return {
        rows: [
          { generic_name: 'amoxicillin', class_name: 'Penicillins', class_atc: 'J01CR' },
          { generic_name: 'clavulanic acid', class_name: 'Beta-lactamase inhibitors', class_atc: 'J01CG' },
        ],
        rowCount: 2,
      };
    }
    if (text.includes('FROM medguard.formulary_combinations')) return { rows: [{ source: 'pndf' }], rowCount: 1 };
    if (text.includes('FROM medguard.products WHERE ingredient_key')) {
      return { rows: [{ country_code: 'US', brands: ['Augmentin'] }], rowCount: 1 };
    }
    if (text.trimEnd().endsWith('AS p')) {
      return { rows: [{ p: [{ label: '875 MG / 125 MG Oral Tablet', dosage_form: 'tablet', route: 'oral' }] }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  });
  const res = await app.inject({ method: 'GET', url: '/api/public/products/7' }); // no auth header
  assert.equal(res.statusCode, 200);
  const { data } = JSON.parse(res.payload);
  assert.equal(data.kind, 'product');
  assert.deepEqual(data.ingredients.map((i) => i.genericName), ['amoxicillin', 'clavulanic acid']);
  assert.deepEqual(data.formularies, ['pndf']);
  for (const k of ['severity', 'level', 'mechanism', 'drug_id', 'product_id', 'ddinter_id']) {
    assert.equal(k in data, false, `public product profile must not expose ${k}`);
  }
});

// The public routes carry their own limit on top of the global one (src/app.js registers 100 a
// minute). Built as app.js builds it, the limiter first, because a limiter registered after
// the routes never sees them.
test('public routes allow 120 requests a minute', async () => {
  const app = Fastify();
  await app.register(rateLimit, { max: 100, timeWindow: '1 minute' });
  app.decorate('pg', { query: async () => ({ rows: [], rowCount: 0 }) });
  app.register(errorHandler);
  app.register(publicRoutes);
  const codes = [];
  for (let i = 0; i < 121; i += 1) {
    codes.push((await app.inject({ url: '/api/public/drugs?q=para' })).statusCode);
  }
  assert.ok(codes.slice(0, 120).every((c) => c === 200), `first 120: ${[...new Set(codes.slice(0, 120))]}`);
  assert.equal(codes[120], 429);
  await app.close();
});

test('public product profile carries presentation countries and strengths', async () => {
  const app = buildApp(async (text) => {
    if (text.includes('AS q(name)') && text.includes('JOIN medguard.drugs d')) return { rows: [], rowCount: 0 };
    if (text.includes('WHERE product_id = ANY($1)')) {
      return { rows: [{ product_id: 2093, brand: 'Panadol', country_code: 'US', ingredient_key: '14' }], rowCount: 1 };
    }
    if (text.includes('FROM medguard.product_ingredients pi')) {
      return { rows: [{ product_id: 2093, drug_id: 14, drug_name: 'Acetaminophen' }], rowCount: 1 };
    }
    if (text.includes('WHERE d.drug_id = $1')) {
      return {
        rows: [{ drug_id: 14, drug_name: 'Acetaminophen', ddinter_id: 'DDInter20', generic_name: 'acetaminophen',
          brand_names: ['Panadol'], class_atc: 'N02BE', class_name: 'Anilides' }],
        rowCount: 1,
      };
    }
    if (text.trimEnd().endsWith('AS p')) {
      return {
        rows: [{
          codes: ['SG', 'US'],
          p: [
            { label: '500 mg tablet', dosage_form: 'tablet', route: 'oral', country: 'SG',
              strengths: [{ ingredient: 'acetaminophen', strength: '500 mg' }] },
            { label: 'acetaminophen 32 MG/ML Oral Solution', dosage_form: 'solution', route: 'oral', country: 'US',
              strengths: null },
          ],
        }],
        rowCount: 1,
      };
    }
    return { rows: [], rowCount: 0 };
  });
  const res = await app.inject({ method: 'GET', url: '/api/public/products/2093' });
  assert.equal(res.statusCode, 200);
  const { data } = JSON.parse(res.payload);
  assert.deepEqual(data.countryCodes, ['SG', 'US']);
  assert.deepEqual(data.presentations.map((p) => p.country), ['SG', 'US']);
  assert.deepEqual(data.presentations[0].strengths, [{ ingredient: 'acetaminophen', strength: '500 mg' }]);
  assert.equal(data.presentations[1].strengths, null);
});

test('public drug profile returns 404 when unresolved', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const res = await app.inject({ method: 'GET', url: '/api/public/drugs/Nonexistent' });
  assert.equal(res.statusCode, 404);
});

test('drugs/parse returns what it recognised, and rejects an empty body', async () => {
  // Only "warfarin" is a drug's name; every other word window resolves to nothing.
  const app = buildApp(async (text, params) => {
    if (text.includes('AS q(name)') && text.includes('JOIN medguard.drugs d')) {
      const rows = params[0].filter((g) => g === 'warfarin').map((name) => ({ name, drug_id: 1, drug_name: 'Warfarin' }));
      return { rows, rowCount: rows.length };
    }
    return { rows: [], rowCount: 0 };
  });
  const res = await app.inject({
    method: 'POST', url: '/api/drugs/parse', headers: AUTH, payload: { text: 'Warfarin 5mg OD' },
  });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.payload);
  assert.equal(body.data[0].drug_name, 'Warfarin');

  const bad = await app.inject({
    method: 'POST', url: '/api/drugs/parse', headers: AUTH, payload: { text: '' },
  });
  assert.equal(bad.statusCode, 400);
});

test('interactions/check carries duplications through the envelope', async () => {
  // Two queries run: the name resolve, then the duplication group-by, then the pairs.
  let call = 0;
  const app = buildApp(async () => {
    call += 1;
    if (call === 1) {
      return {
        rows: [
          { name: 'simvastatin', drug_id: 1, drug_name: 'Simvastatin' },
          { name: 'atorvastatin', drug_id: 2, drug_name: 'Atorvastatin' },
        ],
        rowCount: 2,
      };
    }
    if (call === 2) return { rows: [{ atc_code: 'C10AA', class_name: 'HMG CoA reductase inhibitors', drugs: ['Atorvastatin', 'Simvastatin'] }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });
  const res = await app.inject({
    method: 'POST', url: '/api/interactions/check', headers: AUTH,
    payload: { drugs: ['Simvastatin', 'Atorvastatin'] },
  });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.payload);
  assert.equal(body.duplications[0].atc_code, 'C10AA');
  // A shared class is not an interaction and must not be counted as one.
  assert.equal(body.count, 0);
});

// Cloud Run's front end APPENDS the address it saw to X-Forwarded-For, after whatever the
// client wrote there, so these requests arrive the way Cloud Run delivers them.
async function limitedApp() {
  const app = Fastify({ trustProxy: config.server.trustProxy });
  await app.register(rateLimit, { max: 2, timeWindow: '1 minute' });
  app.get('/', async () => ({ ok: true }));
  return app;
}

test('a client cannot pick its own rate-limit bucket by writing X-Forwarded-For', async () => {
  const app = await limitedApp();
  const codes = [];
  for (const spoofed of ['1.1.1.1', '2.2.2.2', '3.3.3.3']) {
    const res = await app.inject({ url: '/', headers: { 'x-forwarded-for': `${spoofed}, 203.0.113.9` } });
    codes.push(res.statusCode);
  }
  assert.deepEqual(codes, [200, 200, 429]);
});

test('two real clients behind the proxy still get a bucket each', async () => {
  const app = await limitedApp();
  const codes = [];
  for (const client of ['203.0.113.1', '203.0.113.2', '203.0.113.3']) {
    const res = await app.inject({ url: '/', headers: { 'x-forwarded-for': client } });
    codes.push(res.statusCode);
  }
  assert.deepEqual(codes, [200, 200, 200]);
});

// The Medicines endpoints (spec §7): public, identity only. The database is answered by shape,
// as profileMock does, for the one medicine Warfarin. `extra` rides on its class row, a field
// the response schema must strip.
function medicinesMock({ extra = {} } = {}) {
  return async (text) => {
    if (text.includes("COALESCE(d.alt_names")) {
      return { rows: [{ drug_id: 1, ddinter_id: 'DDInter1', drug_name: 'Warfarin', alt_names: ['Coumadin'], class_atc: 'B01AA', class_name: 'Vitamin K antagonists', formulary: true }] };
    }
    if (text.includes('FROM medguard.drug_classes')) {
      return { rows: [{ atc_code: 'B01AA', class_name: 'Vitamin K antagonists', ...extra }] };
    }
    return { rows: [], rowCount: 0 };
  };
}

async function medicinesApp(query, { global = 100 } = {}) {
  const app = Fastify();
  await app.register(rateLimit, { max: global, timeWindow: '1 minute' });
  app.decorate('pg', { query });
  app.register(errorHandler);
  app.register(medicinesRoutes);
  return app;
}

test('the medicines endpoints work WITHOUT a token', async () => {
  const app = await medicinesApp(medicinesMock());
  const list = await app.inject({ url: '/api/public/medicines' }); // no auth header
  assert.equal(list.statusCode, 200);
  const body = JSON.parse(list.payload);
  assert.equal(body.data[0].name, 'Warfarin');
  assert.equal(body.total, 1);
  assert.deepEqual(body.counts, { ALL: 1, PH: 0, SG: 0, US: 0 });
  const one = await app.inject({ url: '/api/public/medicines/warfarin' });
  assert.equal(one.statusCode, 200);
  const med = JSON.parse(one.payload).data;
  assert.equal(med.slug, 'warfarin');
  assert.deepEqual(med.sections[0].countries.map((c) => c.country), ['PH', 'SG', 'US']);
  await app.close();
});

test('the medicines response schema strips what a service change might leak', async () => {
  const app = await medicinesApp(medicinesMock({ extra: { severity: 'critical', level: 'Major', drug_id: 1 } }));
  const res = await app.inject({ url: '/api/public/medicines/warfarin' });
  const [cls] = JSON.parse(res.payload).data.classes;
  assert.deepEqual(cls, { atc_code: 'B01AA', class_name: 'Vitamin K antagonists' });
  assert.doesNotMatch(res.payload, /severity|"level"|drug_id|ddinter_id/);
  await app.close();
});

test('the medicines list checks its query', async () => {
  const app = await medicinesApp(medicinesMock());
  for (const bad of ['country=GB', 'letter=AB', 'letter=1', 'group=Q9', 'limit=201', 'limit=0', 'offset=-1']) {
    assert.equal((await app.inject({ url: `/api/public/medicines?${bad}` })).statusCode, 400, bad);
  }
  for (const good of ['country=PH', 'letter=w', 'group=B', 'group=none', 'limit=200&offset=5']) {
    assert.equal((await app.inject({ url: `/api/public/medicines?${good}` })).statusCode, 200, good);
  }
  await app.close();
});

test('an unknown medicine is a 404', async () => {
  const app = await medicinesApp(medicinesMock());
  const res = await app.inject({ url: '/api/public/medicines/no-such-medicine' });
  assert.equal(res.statusCode, 404);
  assert.deepEqual(JSON.parse(res.payload), { success: false, error: 'Medicine not found' });
  await app.close();
});

test('the medicines routes allow 120 requests a minute, each under its own limit', async () => {
  const app = await medicinesApp(medicinesMock());
  const codes = [];
  for (let i = 0; i < 121; i += 1) codes.push((await app.inject({ url: '/api/public/medicines' })).statusCode);
  assert.ok(codes.slice(0, 120).every((c) => c === 200), `first 120: ${[...new Set(codes.slice(0, 120))]}`);
  assert.equal(codes[120], 429);
  // The other route has its own bucket: the list's budget is spent, this one's is not.
  assert.equal((await app.inject({ url: '/api/public/medicines/warfarin' })).statusCode, 200);
  await app.close();
});

// The website learns whether to offer the admin page from /api/auth/me; the API still refuses
// every admin route to anyone else (authenticateAdmin).
test('auth/me says whether the caller is the admin', async () => {
  const query = async () => ({ rows: [], rowCount: 0 });
  const me = async (app) => JSON.parse((await app.inject({ url: '/api/auth/me', headers: AUTH })).payload).user;
  assert.equal((await me(buildApp(query, {}, 'patient', 'password', { admin: true }))).isAdmin, true);
  assert.equal((await me(buildApp(query, {}, 'pharmacist'))).isAdmin, false);
  assert.equal((await me(buildApp(query, {}, 'patient', 'google.com', { admin: true }))).isAdmin, false);
});

// The admin routes: only the administrator, and the response schema is the boundary of what leaves.
test('every admin route refuses anyone but the administrator', async () => {
  const query = async () => ({ rows: [], rowCount: 0 });
  for (const role of ['patient', 'pharmacist']) {
    const app = buildApp(query, {}, role);
    for (const [method, url] of [
      ['GET', '/api/admin/applications'], ['GET', '/api/admin/domains'],
      ['POST', '/api/admin/applications/5/approve'], ['POST', '/api/admin/applications/5/reject'],
      ['POST', '/api/admin/applications/5/revoke'],
      ['GET', '/api/admin/photos'], ['POST', '/api/admin/photos'], ['DELETE', '/api/admin/photos?ref=DR-XY1'],
      ['POST', '/api/admin/domains'], ['PUT', '/api/admin/domains/7'], ['POST', '/api/admin/domains/7/publish'],
      ['POST', '/api/admin/domains/7/unpublish'], ['DELETE', '/api/admin/domains/7'],
    ]) {
      assert.equal((await app.inject({ method, url, headers: AUTH, payload: {} })).statusCode, 403, `${role} ${method} ${url}`);
    }
  }
});

test('a decision answers with the row, strips what the page does not need, and checks its reason', async () => {
  const row = {
    user_id: 5, email: 'a@b.ph', full_name: 'Dr A', licence_no: '123', profession: 'doctor', institution: null,
    status: 'rejected', created_at: new Date().toISOString(), decided_by: 'uid', decided_at: new Date().toISOString(),
    decision_reason: 'No', firebase_uid: 'secret-uid',
  };
  const query = async (text) => (/UPDATE medguard\.pharmacists/.test(text) ? { rows: [row], rowCount: 1 } : { rows: [], rowCount: 0 });
  // A decision is a transaction: the fake pool hands out a client that answers like `query`.
  const pool = (q) => ({ connect: async () => ({ query: q, release() {} }) });
  const app = buildApp(query, pool(query), 'patient', 'password', { admin: true });
  const seen = { status: 'pending', licenceNo: '123', fullName: 'Dr A', profession: 'doctor' };
  const res = await app.inject({ method: 'POST', url: '/api/admin/applications/5/reject', headers: AUTH, payload: { reason: 'No', seen } });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.payload);
  assert.equal(body.data.status, 'rejected');
  assert.equal('firebase_uid' in body.data, false);
  const long = await app.inject({ method: 'POST', url: '/api/admin/applications/5/reject', headers: AUTH, payload: { reason: 'x'.repeat(201), seen } });
  assert.equal(long.statusCode, 400);
  const blind = await app.inject({ method: 'POST', url: '/api/admin/applications/5/approve', headers: AUTH, payload: {} });
  assert.equal(blind.statusCode, 400, 'a decision names the application it saw');
  const none = async () => ({ rows: [], rowCount: 0 });
  const missing = buildApp(none, pool(none), 'patient', 'password', { admin: true });
  const gone = await missing.inject({ method: 'POST', url: '/api/admin/applications/99/approve', headers: AUTH, payload: { seen } });
  assert.equal(gone.statusCode, 404);
  assert.deepEqual(JSON.parse(gone.payload), { success: false, error: 'Application not found' });
});

// Audit, 2026-11-24: an applicant who re-applied with another licence after the page was read was
// approved on a number nobody checked. The decision now lands only on the application the page showed.
test('a decision on an application that changed after the page was read is refused with 409', async () => {
  const sent = [];
  const query = async (text, params) => {
    if (/UPDATE medguard\.pharmacists/.test(text)) { sent.push(params); return { rows: [], rowCount: 0 }; }
    if (/SELECT 1 FROM medguard\.pharmacists/.test(text)) return { rows: [{ '?column?': 1 }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  };
  const app = buildApp(query, { connect: async () => ({ query, release() {} }) }, 'patient', 'password', { admin: true });
  const res = await app.inject({
    method: 'POST', url: '/api/admin/applications/5/approve', headers: AUTH,
    payload: { seen: { status: 'pending', licenceNo: '0123456', fullName: 'Ana Reyes', profession: 'nurse' } },
  });
  assert.equal(res.statusCode, 409);
  assert.match(JSON.parse(res.payload).error, /changed after the page was read/);
  assert.deepEqual(sent[0].slice(4), [true, 'pending', '0123456', 'Ana Reyes', 'nurse']);
});

// The success path of every admin write, through the route: status, and the write it made.
test('each domain write succeeds through its route, and makes its write', async () => {
  const seenSql = [];
  const query = async (text) => {
    seenSql.push(text.replace(/\s+/g, ' ').trim());
    if (/FOR UPDATE/.test(text)) return { rows: [{ domain: 'pgh.gov.ph', status: 'published' }], rowCount: 1 };
    if (/^\s*(UPDATE|INSERT INTO) medguard\.pharmacist_domains/.test(text)) return { rows: [domainRow({ status: 'published' })], rowCount: 1 };
    if (/^\s*DELETE FROM medguard\.pharmacist_domains/.test(text)) return { rows: [{ domain_id: 7 }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  };
  const app = buildApp(query, { connect: async () => ({ query, release() {} }) }, 'patient', 'password', { admin: true });
  for (const [method, url, payload, sql] of [
    ['PUT', '/api/admin/domains/7', { domain: 'pgh.gov.ph', institution: 'PGH' }, /^UPDATE medguard\.pharmacist_domains SET domain/],
    ['POST', '/api/admin/domains/7/publish', {}, /SET status = 'published'/],
    ['POST', '/api/admin/domains/7/unpublish', {}, /SET status = 'unpublished'/],
    ['DELETE', '/api/admin/domains/7', undefined, /^DELETE FROM medguard\.pharmacist_domains/],
  ]) {
    seenSql.length = 0;
    const res = await app.inject({ method, url, headers: AUTH, payload });
    assert.equal(res.statusCode, 200, `${method} ${url}: ${res.payload}`);
    assert.equal(JSON.parse(res.payload).success, true);
    assert.ok(seenSql.some((s) => sql.test(s)), `${method} ${url} made its write`);
  }
});

test('approve and revoke succeed through their routes', async () => {
  const query = async (text, params) => (/UPDATE medguard\.pharmacists/.test(text)
    ? { rows: [{ user_id: 5, email: 'a@b.ph', status: params[1] }], rowCount: 1 }
    : { rows: [], rowCount: 0 });
  const app = buildApp(query, { connect: async () => ({ query, release() {} }) }, 'patient', 'password', { admin: true });
  for (const decision of ['approve', 'revoke']) {
    const res = await app.inject({
      method: 'POST', url: `/api/admin/applications/5/${decision}`, headers: AUTH,
      payload: { seen: { status: decision === 'approve' ? 'pending' : 'approved', licenceNo: null, fullName: null, profession: null } },
    });
    assert.equal(res.statusCode, 200, `${decision}: ${res.payload}`);
    assert.equal(JSON.parse(res.payload).data.status, decision === 'approve' ? 'approved' : 'rejected');
  }
});

// Email domains from the website (docs/audit/2026-11-06-email-domains-spec.md). The database is the wall;
// these are the reasons in words, beneath the field the page shows them under.
const domainRow = (over = {}) => ({
  id: 7, domain: 'pgh.gov.ph', institution: 'PGH', note: null, status: 'draft',
  changed_by: null, changed_at: null, created_at: new Date().toISOString(), ...over,
});
const adminApp = (query) => buildApp(query, {}, 'patient', 'password', { admin: true });
const send = (app, method, url, payload) => app.inject({ method, url, headers: AUTH, payload });

test('adding a domain normalises it, and refuses its shape, public mail and a duplicate in words beneath the field', async () => {
  let inserted = null;
  const app = adminApp(async (text, params) => {
    if (/INSERT INTO medguard\.pharmacist_domains/.test(text)) {
      inserted = params;
      return { rows: [domainRow({ domain: params[0] })], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  });
  const ok = await send(app, 'POST', '/api/admin/domains', { domain: ' @PGH.gov.ph ', institution: 'PGH' });
  assert.equal(ok.statusCode, 200);
  assert.equal(inserted[0], 'pgh.gov.ph');
  assert.equal(JSON.parse(ok.payload).data.status, 'draft');

  for (const [domain, words] of [['gmail.com', DOMAIN_WORDS.public], ['x', DOMAIN_WORDS.shape]]) {
    const res = await send(app, 'POST', '/api/admin/domains', { domain });
    assert.equal(res.statusCode, 400, domain);
    assert.deepEqual(JSON.parse(res.payload).fields, { domain: words });
  }

  const taken = adminApp(async () => { throw Object.assign(new Error('duplicate key'), { code: '23505' }); });
  const dup = await send(taken, 'POST', '/api/admin/domains', { domain: 'PGH.GOV.PH' });
  assert.equal(dup.statusCode, 409);
  assert.deepEqual(JSON.parse(dup.payload).fields, { domain: DOMAIN_WORDS.duplicate });
});

test('an edit is refused for a published domain and for public mail', async () => {
  const app = adminApp(async (text) => {
    if (/^\s*UPDATE medguard\.pharmacist_domains/.test(text)) return { rows: [], rowCount: 0 };
    if (/SELECT status FROM medguard\.pharmacist_domains/.test(text)) return { rows: [{ status: 'published' }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });
  const live = await send(app, 'PUT', '/api/admin/domains/7', { domain: 'pgh.gov.ph', institution: 'PGH' });
  assert.equal(live.statusCode, 409);
  assert.equal(JSON.parse(live.payload).error, 'Unpublish it first.');
  const pub = await send(app, 'PUT', '/api/admin/domains/7', { domain: 'gmail.com' });
  assert.equal(pub.statusCode, 400);
  assert.deepEqual(JSON.parse(pub.payload).fields, { domain: DOMAIN_WORDS.public });
});

test('a state change the state does not allow answers 409, and a missing domain 404', async () => {
  const published = adminApp(async (text) => (/SELECT status FROM medguard\.pharmacist_domains/.test(text)
    ? { rows: [{ status: 'published' }], rowCount: 1 } : { rows: [], rowCount: 0 }));
  const again = await send(published, 'POST', '/api/admin/domains/7/publish', {});
  assert.equal(again.statusCode, 409);
  assert.equal(JSON.parse(again.payload).error, 'It is already published.');
  const gone = adminApp(async () => ({ rows: [], rowCount: 0 }));
  const missing = await gone.inject({ method: 'DELETE', url: '/api/admin/domains/99', headers: AUTH });
  assert.equal(missing.statusCode, 404);
  assert.equal(JSON.parse(missing.payload).error, 'Domain not found');
});

test('auth/me gives the administrator the count of waiting applications, and no one else', async () => {
  const query = async (text) => (/count\(\*\)/.test(text) && /pending/.test(text) ? { rows: [{ n: 3 }], rowCount: 1 } : { rows: [], rowCount: 0 });
  const me = async (app) => JSON.parse((await app.inject({ url: '/api/auth/me', headers: AUTH })).payload).user;
  assert.equal((await me(buildApp(query, {}, 'patient', 'password', { admin: true }))).pendingApplications, 3);
  assert.equal('pendingApplications' in (await me(buildApp(query, {}, 'pharmacist'))), false);
});

test('auth/me tells a rejected applicant the reason, and no one else gets one', async () => {
  const reply = (status, reason) => async (text) => (/FROM medguard\.pharmacists/.test(text)
    ? { rows: [{ status, decision_reason: reason }], rowCount: 1 } : { rows: [], rowCount: 0 });
  const me = async (app) => JSON.parse((await app.inject({ url: '/api/auth/me', headers: AUTH })).payload).user;
  const rejected = await me(buildApp(reply('rejected', 'Not on the PRC register'), {}, 'patient'));
  assert.deepEqual([rejected.pharmacistStatus, rejected.decisionReason], ['rejected', 'Not on the PRC register']);
  assert.equal((await me(buildApp(reply('pending', null), {}, 'patient'))).decisionReason, null);
});

test('auth/me names the profession once approved, and only then', async () => {
  const reply = (status) => async (text) => (/FROM medguard\.pharmacists/.test(text)
    ? { rows: [{ status, profession: 'nurse' }], rowCount: 1 } : { rows: [], rowCount: 0 });
  const none = async () => ({ rows: [], rowCount: 0 });
  const me = async (app) => JSON.parse((await app.inject({ url: '/api/auth/me', headers: AUTH })).payload).user;
  assert.equal((await me(buildApp(reply('approved'), {}, 'pharmacist'))).profession, 'nurse');
  assert.equal((await me(buildApp(reply('pending'), {}, 'patient'))).profession, null);
  // Access by work-email domain has no application, so no profession.
  assert.equal((await me(buildApp(none, {}, 'pharmacist'))).profession, null);
});

test('a malformed formulary edition is refused', async () => {
  const app = Fastify();
  app.decorate('pg', { query: async () => ({ rows: [] }) });
  app.register(errorHandler);
  app.register(formularyRoutes);
  for (const bad of ['DROP%20TABLE', 'PNDF', 'x'.repeat(41), '']) {
    assert.equal((await app.inject({ url: `/api/public/formulary?edition=${bad}` })).statusCode, 400, bad);
  }
  await app.close();
});

test('classes/:atc pages, says how many in all, and names each row\'s class', async () => {
  const seen = [];
  const row = (id, name) => ({
    atc_code: 'M01AE', class_name: 'Propionic acid derivatives', drug_id: id, drug_name: name, generic_name: name.toLowerCase(), on_file: true,
  });
  const app = buildApp(async (text, params) => {
    if (text.includes('medguard.drug_classes')) seen.push(params);
    return { rows: [row(1, 'Fenoprofen'), row(2, 'Ibuprofen'), row(3, 'Naproxen')] };
  });
  const res = await app.inject({ method: 'GET', url: '/api/classes/m01ae?limit=1&offset=1&country=PH', headers: AUTH });
  assert.equal(res.statusCode, 200);
  const { data } = JSON.parse(res.payload);
  assert.equal(data.total, 3);
  assert.deepEqual(data.drugs.map((d) => d.drug_name), ['Ibuprofen']);
  assert.equal(data.drugs[0].class_name, 'Propionic acid derivatives');
  assert.deepEqual(seen, [['M01AE', 'PH']], 'the code is read in capitals and the country reaches the query');
});

test('classes/:atc says a class has nothing in a country, rather than that it does not exist', async () => {
  const app = buildApp(async () => ({
    rows: [{ atc_code: 'M01AE', class_name: 'Propionic acid derivatives', drug_id: 1, drug_name: 'Fenoprofen', generic_name: null, on_file: false }],
  }));
  const res = await app.inject({ method: 'GET', url: '/api/classes/M01AE?country=SG', headers: AUTH });
  assert.equal(res.statusCode, 200);
  const { data } = JSON.parse(res.payload);
  assert.equal(data.total, 0);
  assert.deepEqual(data.drugs, []);
});

test('classes/:atc refuses a wildcard, so a prefix cannot ask for every class', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const res = await app.inject({ method: 'GET', url: '/api/classes/%25', headers: AUTH });
  assert.equal(res.statusCode, 400);
});

test('classes/:atc caps a page', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const res = await app.inject({ method: 'GET', url: '/api/classes/N?limit=500', headers: AUTH });
  assert.equal(res.statusCode, 400);
});
