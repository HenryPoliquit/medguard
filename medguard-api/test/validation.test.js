// The server decides what it accepts (owner, 2026-11-03), whatever a client checked first, and a
// refusal says why in words a reader can act on: the validator's own ("body/licenceNo must NOT have
// more than 20 characters") reached the page until now.
import { test, describe } from 'node:test';
import assert from 'node:assert';
import { buildApp, AUTH } from './helper.js';

const APPLY = '/api/me/pharmacist-application';
const application = (over) => ({ fullName: 'Ana Dela Cruz', licenceNo: '0012345', profession: 'nurse', ...over });

// A query log, so a test can say nothing reached the database, and what did.
function logged(answer = { rows: [{ status: 'pending' }], rowCount: 1 }) {
  const calls = [];
  const query = async (text, params) => { calls.push({ text, params }); return answer; };
  return { calls, query };
}
const post = (app, url, payload) => app.inject({ method: 'POST', url, headers: AUTH, payload });

async function refuses(res, field) {
  const body = JSON.parse(res.payload);
  assert.strictEqual(res.statusCode, 400, res.payload);
  assert.deepStrictEqual(Object.keys(body.fields), [field], res.payload);
  assert.strictEqual(body.error, body.fields[field]);
  assert.doesNotMatch(body.error, /must NOT|must match|must be|body\//, 'the validator\'s own words');
}

describe('An application for professional access', () => {
  const bad = [
    ['a name of spaces', { fullName: '   ' }, 'fullName'],
    ['a name with no letter', { fullName: '12345' }, 'fullName'],
    ['a name of 121 characters', { fullName: 'a'.repeat(121) }, 'fullName'],
    ['a name on two lines', { fullName: 'Ana\nDela Cruz' }, 'fullName'],
    ['a licence of spaces', { licenceNo: '   ' }, 'licenceNo'],
    ['a licence with no digit', { licenceNo: 'none' }, 'licenceNo'],
    ['a licence of symbols', { licenceNo: '<b>12</b>' }, 'licenceNo'],
    ['a licence of 21 characters', { licenceNo: '1'.repeat(21) }, 'licenceNo'],
    ['a workplace of 161 characters', { institution: 'a'.repeat(161) }, 'institution'],
    ['no profession', { profession: undefined }, 'profession'],
    ['a profession of its own', { profession: 'dentist' }, 'profession'],
  ];
  for (const [name, over, field] of bad) {
    test(`refuses ${name}, saying which field, and stores nothing`, async () => {
      const { calls, query } = logged();
      const app = buildApp(query, {}, 'patient');
      await refuses(await post(app, APPLY, application(over)), field);
      assert.strictEqual(calls.length, 0);
      await app.close();
    });
  }

  for (const [name, over] of [
    ['an accented name', { fullName: 'José Ñ. Dela Cruz' }],
    ['a licence with a leading zero', { licenceNo: '0012345' }],
    ['a licence with a letter and a hyphen', { licenceNo: 'SP-12345' }],
    ['a licence with a space', { licenceNo: '001 2345' }],
    ['a name of exactly 120 characters', { fullName: 'a'.repeat(120) }],
    ['a licence of exactly 20 characters', { licenceNo: '1'.repeat(20) }],
    ['a workplace of exactly 160 characters', { institution: 'a'.repeat(160) }],
  ]) {
    test(`takes ${name}`, async () => {
      const app = buildApp(logged().query, {}, 'patient');
      assert.strictEqual((await post(app, APPLY, application(over))).statusCode, 200);
      await app.close();
    });
  }

  test('is stored without the spaces around it, and a blank workplace is no workplace', async () => {
    const { calls, query } = logged();
    const app = buildApp(query, {}, 'patient');
    const res = await post(app, APPLY, application({ fullName: '  Ana Dela Cruz ', licenceNo: ' 0012345  ', institution: '   ' }));
    assert.strictEqual(res.statusCode, 200, res.payload);
    assert.deepStrictEqual(calls[0].params, [1, 'Ana Dela Cruz', '0012345', null, 'nurse']);
    await app.close();
  });
});

describe('The other boxes a reader writes in', () => {
  const notAsked = async () => { throw new Error('reached the database'); };

  // Spaces used to pass minLength, reach the model and spend a billed turn.
  test('a question of spaces never reaches the agent or spends a turn', async () => {
    const { calls, query } = logged();
    const app = buildApp(query);
    await refuses(await post(app, '/api/chat', { message: '    ' }), 'message');
    assert.strictEqual(calls.length, 0);
    await app.close();
  });

  test('a question of 2,001 characters says so', async () => {
    const app = buildApp(notAsked);
    await refuses(await post(app, '/api/chat', { message: 'a'.repeat(2001) }), 'message');
    await app.close();
  });

  test('a paste of spaces, or of 4,001 characters, says so', async () => {
    const app = buildApp(notAsked);
    await refuses(await post(app, '/api/drugs/parse', { text: ' \n ' }), 'text');
    await refuses(await post(app, '/api/drugs/parse', { text: 'a'.repeat(4001) }), 'text');
    await app.close();
  });

  test('a reason of 201 characters says so', async () => {
    const app = buildApp(notAsked, {}, 'pharmacist', 'password', { admin: true });
    await refuses(await post(app, '/api/admin/applications/5/reject', { reason: 'a'.repeat(201), seen: { status: 'pending', licenceNo: null, fullName: null, profession: null } }), 'reason');
    await app.close();
  });

  test('a blank medicine name is refused, not reported as a medicine nobody knows', async () => {
    const app = buildApp(notAsked);
    assert.strictEqual((await post(app, '/api/interactions/check', { drugs: ['Warfarin', '   '] })).statusCode, 400);
    await app.close();
  });
});

describe('What no form sends', () => {
  // The MCP relays these to a model, for which the validator's words are the useful ones.
  test('keeps the validator\'s words and names no field', async () => {
    const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
    const res = await post(app, '/api/interactions/check', { drugs: Array(26).fill('Warfarin') });
    const body = JSON.parse(res.payload);
    assert.strictEqual(res.statusCode, 400);
    assert.match(body.error, /drugs/);
    assert.strictEqual(body.fields, undefined);
    await app.close();
  });

  // Text and numbers a schema lets through and the database cannot hold: the request was at fault.
  for (const [code, name] of [['22021', 'a NUL byte in text'], ['22003', 'a number too large for its column']]) {
    test(`${name} (Postgres ${code}) is a 400, not a 500`, async () => {
      const app = buildApp(async () => { throw Object.assign(new Error('from Postgres, value 99999'), { code }); });
      const res = await app.inject({ url: '/api/public/drugs?q=abc' });
      const body = JSON.parse(res.payload);
      assert.strictEqual(res.statusCode, 400, res.payload);
      assert.doesNotMatch(body.error, /Postgres|99999/, 'internals never reach a reader');
      await app.close();
    });
  }

  test('any other database failure stays a 500, with nothing in it', async () => {
    const app = buildApp(async () => { throw Object.assign(new Error('secret detail'), { code: '57P01' }); });
    const res = await app.inject({ url: '/api/public/drugs?q=abc' });
    assert.strictEqual(res.statusCode, 500);
    assert.strictEqual(JSON.parse(res.payload).error, 'Internal Server Error');
    await app.close();
  });
});

// A number past Postgres's integer reaches it as "1e+300", which it cannot read: a 500 until
// 2026-11-24. Every integer a request carries is bounded, so the schema refuses it first.
test('an integer too large for the database is refused, not a 500', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }), {}, 'pharmacist', 'password', { admin: true });
  const asks = [
    ['DELETE', '/api/me/medications/1e300'],
    ['DELETE', '/api/me/medications/products/1e300'],
    ['GET', '/api/interactions/Warfarin?offset=1e300'],
    ['GET', '/api/classes/C10AA?offset=1e300'],
    ['GET', '/api/public/products/1e300'],
    ['POST', '/api/admin/applications/1e300/approve'],
    ['POST', '/api/admin/domains/1e300/publish'],
    ['DELETE', '/api/me/photo-submissions/1e300'],
  ];
  for (const [method, url] of asks) {
    const res = await app.inject({ method, url, headers: AUTH, ...(method === 'POST' ? { payload: {} } : {}) });
    assert.equal(res.statusCode, 400, `${method} ${url}: ${res.statusCode}`);
  }
  for (const payload of [{ product_id: 1e300 }, { drugs: ['Warfarin'], products: [1e300] }]) {
    const url = payload.drugs ? '/api/interactions/check' : '/api/me/medications';
    const res = await app.inject({ method: 'POST', url, headers: AUTH, payload });
    assert.equal(res.statusCode, 400, `${url}: ${res.statusCode}`);
  }
});

// The router cut a name off at 100 characters with a bare 414, outside the envelope, so a client
// could not read it. A name the schema allows is looked up; a longer one is the schema's 400.
test('a long name is looked up, and one past the limit is refused in the envelope', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const ok = await app.inject({ method: 'GET', url: `/api/drugs/${'a'.repeat(150)}`, headers: AUTH });
  assert.equal(ok.statusCode, 404);
  const long = await app.inject({ method: 'GET', url: `/api/drugs/${'a'.repeat(250)}`, headers: AUTH });
  assert.equal(long.statusCode, 400);
  assert.equal(JSON.parse(long.payload).success, false);
});
