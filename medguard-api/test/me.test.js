import { test, describe } from 'node:test';
import assert from 'node:assert';
import { buildApp, AUTH } from './helper.js';

// Dispatch on the SQL text, not call order, so a new query does not shift every expectation.
function mockQuery(handlers) {
  return async (text, params) => {
    for (const [needle, fn] of handlers) {
      if (text.includes(needle)) return fn(params);
    }
    return { rows: [], rowCount: 0 };
  };
}

const PATIENT_ROW = [['FROM medguard.patients', () => ({ rows: [{ patient_id: 7 }], rowCount: 1 })]];
// Listed first so it matches before the broader patient_medications handlers.
const shelfCount = (n) => ['count(*)', () => ({ rows: [{ n }], rowCount: 1 })];

describe('tier separation', () => {
  test('a patient token is refused from the pharmacist interaction check', async () => {
    const app = buildApp(mockQuery([]), {}, 'patient');
    const res = await app.inject({
      method: 'POST', url: '/api/interactions/check',
      headers: AUTH, payload: { drugs: ['Warfarin', 'Aspirin'] },
    });
    assert.strictEqual(res.statusCode, 403);
    assert.strictEqual(JSON.parse(res.payload).success, false);
    await app.close();
  });

  test('a patient token is refused from the enquiry agent', async () => {
    const app = buildApp(mockQuery([]), {}, 'patient');
    const res = await app.inject({
      method: 'POST', url: '/api/chat', headers: AUTH, payload: { message: 'hello' },
    });
    assert.strictEqual(res.statusCode, 403);
    await app.close();
  });

  test('403 is used, not 401 — the credential is valid, the tier is not', async () => {
    const app = buildApp(mockQuery([]), {}, 'patient');
    const withToken = await app.inject({ method: 'GET', url: '/api/drugs?q=war', headers: AUTH });
    const without = await app.inject({ method: 'GET', url: '/api/drugs?q=war' });
    assert.strictEqual(withToken.statusCode, 403);
    assert.strictEqual(without.statusCode, 401);
    await app.close();
  });

  test('a pharmacist token still reaches the reference data', async () => {
    const app = buildApp(mockQuery([['FROM medguard.drugs', () => ({ rows: [], rowCount: 0 })]]));
    const res = await app.inject({ method: 'GET', url: '/api/drugs?q=war', headers: AUTH });
    assert.strictEqual(res.statusCode, 200);
    await app.close();
  });

  test('auth/me reports the tier the API enforces with', async () => {
    const app = buildApp(mockQuery([]), {}, 'patient');
    const res = await app.inject({ method: 'GET', url: '/api/auth/me', headers: AUTH });
    assert.strictEqual(JSON.parse(res.payload).user.role, 'patient');
    await app.close();
  });
});

describe('the medicine shelf', () => {
  test('an account with no patient profile is told so, not given an empty list', async () => {
    const app = buildApp(mockQuery([]));
    const res = await app.inject({ method: 'GET', url: '/api/me/medications', headers: AUTH });
    assert.strictEqual(res.statusCode, 403);
    await app.close();
  });

  test('lists the medicines on the shelf', async () => {
    const app = buildApp(mockQuery([
      ...PATIENT_ROW,
      ['FROM medguard.patient_medications', () => ({
        rows: [{ drug_id: 1, drug_name: 'Warfarin', label: 'Coumadin', generic_name: 'warfarin', class_atc: 'B01AA', class_name: 'Vitamin K antagonists', note: null, added_at: '2026-08-30T00:00:00Z' }],
        rowCount: 1,
      })],
    ]), {}, 'patient');
    const res = await app.inject({ method: 'GET', url: '/api/me/medications', headers: AUTH });
    const body = JSON.parse(res.payload);
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(body.count, 1);
    assert.strictEqual(body.data[0].drug_name, 'Warfarin');
    assert.strictEqual(body.data[0].label, 'Coumadin');
    await app.close();
  });

  test('a label that is not one of the medicine\'s own names is refused, and nothing is stored', async () => {
    let inserted = false;
    const app = buildApp(mockQuery([
      shelfCount(0),
      ...PATIENT_ROW,
      ['AS q(name)', () => ({ rows: [{ name: 'warfarin', drug_id: 42, drug_name: 'Warfarin' }], rowCount: 1 })],
      ['WHERE d.drug_id = $1', () => ({ rows: [{ ok: false }], rowCount: 1 })],
      ['INSERT INTO medguard.patient_medications', () => { inserted = true; return { rows: [], rowCount: 1 }; }],
    ]), {}, 'patient');
    const res = await app.inject({
      method: 'POST', url: '/api/me/medications', headers: AUTH,
      payload: { drug: 'Warfarin', label: 'my blood thinner' },
    });
    assert.strictEqual(res.statusCode, 400);
    assert.match(JSON.parse(res.payload).error, /not a name of Warfarin/);
    assert.strictEqual(inserted, false);
    await app.close();
  });

  test('an unresolved name is refused, never stored as free text', async () => {
    const app = buildApp(mockQuery([
      shelfCount(0),
      ...PATIENT_ROW,
      ['FROM medguard.drugs', () => ({ rows: [], rowCount: 0 })],
    ]), {}, 'patient');
    const res = await app.inject({
      method: 'POST', url: '/api/me/medications', headers: AUTH, payload: { drug: 'Notadrug' },
    });
    assert.strictEqual(res.statusCode, 404);
    const body = JSON.parse(res.payload);
    assert.match(body.error, /not in the reference data/i);
    assert.doesNotMatch(body.error, /compatible|safe/i);
    await app.close();
  });

  test('adding a resolved medicine returns the canonical drug', async () => {
    const app = buildApp(mockQuery([
      shelfCount(0),
      ...PATIENT_ROW,
      ['AS q(name)', () => ({ rows: [{ name: 'warfarin', drug_id: 42, drug_name: 'Warfarin' }], rowCount: 1 })],
      ['INSERT INTO medguard.patient_medications', () => ({ rows: [], rowCount: 1 })],
    ]), {}, 'patient');
    const res = await app.inject({
      method: 'POST', url: '/api/me/medications', headers: AUTH, payload: { drug: 'warfarin' },
    });
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(JSON.parse(res.payload).data.drug_name, 'Warfarin');
    await app.close();
  });

  test('adding a brand saves its product, with the ingredients it holds', async () => {
    const app = buildApp(mockQuery([
      shelfCount(0),
      ...PATIENT_ROW,
      // Most specific first: the ingredients query also joins medguard.drugs.
      ['FROM medguard.product_ingredients pi', () => ({
        rows: [{ product_id: 9, drug_id: 42, drug_name: 'Warfarin' }], rowCount: 1,
      })],
      ['JOIN medguard.products p', () => ({
        rows: [{ name: 'coumadin', product_id: 9, brand: 'Coumadin', country_code: 'US', ingredient_key: '42' }], rowCount: 1,
      })],
      ['JOIN medguard.drugs d ON', () => ({ rows: [], rowCount: 0 })],
      ['INSERT INTO medguard.patient_medications', () => ({ rows: [], rowCount: 1 })],
    ]), {}, 'patient');
    const res = await app.inject({
      method: 'POST', url: '/api/me/medications', headers: AUTH, payload: { drug: 'coumadin' },
    });
    assert.strictEqual(res.statusCode, 200);
    const { data } = JSON.parse(res.payload);
    assert.deepStrictEqual([data.kind, data.brand, data.ingredients], ['product', 'Coumadin', ['Warfarin']]);
    await app.close();
  });

  test('a full shelf refuses the next medicine with 409, not a silent drop', async () => {
    const app = buildApp(mockQuery([shelfCount(25), ...PATIENT_ROW]), {}, 'patient');
    const res = await app.inject({
      method: 'POST', url: '/api/me/medications', headers: AUTH, payload: { drug: 'Warfarin' },
    });
    assert.strictEqual(res.statusCode, 409);
    assert.match(JSON.parse(res.payload).error, /full at 25/);
    await app.close();
  });

  test('removing a medicine that is not on the shelf is a 404', async () => {
    const app = buildApp(mockQuery([
      ...PATIENT_ROW,
      ['DELETE FROM medguard.patient_medications', () => ({ rows: [], rowCount: 0 })],
    ]), {}, 'patient');
    const res = await app.inject({ method: 'DELETE', url: '/api/me/medications/99', headers: AUTH });
    assert.strictEqual(res.statusCode, 404);
    await app.close();
  });

  test('a shelf of one needs no interaction lookup', async () => {
    const app = buildApp(mockQuery([
      ...PATIENT_ROW,
      ['FROM medguard.patient_medications', () => ({ rows: [{ drug_id: 1, drug_name: 'Warfarin' }], rowCount: 1 })],
    ]), {}, 'patient');
    const res = await app.inject({ method: 'GET', url: '/api/me/medications/check', headers: AUTH });
    const body = JSON.parse(res.payload);
    assert.strictEqual(res.statusCode, 200);
    assert.deepStrictEqual(body.data, []);
    assert.deepStrictEqual(body.unresolved, []);
    await app.close();
  });

  test('a shelf of one combination is checked, never answered empty', async () => {
    const app = buildApp(mockQuery([
      ...PATIENT_ROW,
      ['FROM medguard.patient_medications', () => ({
        rows: [{ product_id: 4, brand: 'Alaxan', ingredients: ['Acetaminophen', 'Ibuprofen'] }], rowCount: 1,
      })],
      ['FROM medguard.products WHERE product_id = ANY', () => ({
        rows: [{ product_id: 4, brand: 'Alaxan', country_code: 'PH', ingredient_key: '1+2' }], rowCount: 1,
      })],
      ['FROM medguard.product_ingredients pi', () => ({
        rows: [{ product_id: 4, drug_id: 1, drug_name: 'Acetaminophen' }, { product_id: 4, drug_id: 2, drug_name: 'Ibuprofen' }],
        rowCount: 2,
      })],
    ]), {}, 'patient');
    const res = await app.inject({ method: 'GET', url: '/api/me/medications/check', headers: AUTH });
    const body = JSON.parse(res.payload);
    assert.strictEqual(res.statusCode, 200);
    assert.deepStrictEqual(body.entries.map((e) => [e.name, e.ingredients]), [['Alaxan', ['Acetaminophen', 'Ibuprofen']]]);
    await app.close();
  });

  test('a shelf of one combination name is checked by its name', async () => {
    const asked = [];
    const app = buildApp(mockQuery([
      ...PATIENT_ROW,
      ['FROM medguard.patient_medications', () => ({
        rows: [{ name: 'Co-amoxiclav', label: 'Co-amoxiclav', ingredients: ['Amoxicillin', 'Clavulanic acid'] }],
        rowCount: 1,
      })],
      ['medguard.combination_names', (params) => {
        asked.push(...params[0]);
        return { rows: [{ asked: 'co-amoxiclav', name: 'Co-amoxiclav', ingredient_key: '1+2' }], rowCount: 1 };
      }],
      ['FROM medguard.drugs WHERE drug_id = ANY', () => ({
        rows: [{ drug_id: 1, drug_name: 'Amoxicillin' }, { drug_id: 2, drug_name: 'Clavulanic acid' }], rowCount: 2,
      })],
    ]), {}, 'patient');
    const res = await app.inject({ method: 'GET', url: '/api/me/medications/check', headers: AUTH });
    const body = JSON.parse(res.payload);
    assert.strictEqual(res.statusCode, 200);
    assert.deepStrictEqual(asked, ['co-amoxiclav']);
    assert.deepStrictEqual(body.entries.map((e) => [e.kind, e.name]), [['combination', 'Co-amoxiclav']]);
    await app.close();
  });

  test('removing a combination name that is not on the shelf is a 404', async () => {
    const app = buildApp(mockQuery([
      ...PATIENT_ROW,
      ['DELETE FROM medguard.patient_medications', () => ({ rows: [], rowCount: 0 })],
    ]), {}, 'patient');
    const res = await app.inject({ method: 'DELETE', url: '/api/me/medications/combinations/Co-amoxiclav', headers: AUTH });
    assert.strictEqual(res.statusCode, 404);
    assert.strictEqual(JSON.parse(res.payload).error, 'That medicine is not on your list.');
    await app.close();
  });

  test('an application must name its profession, one of the three', async () => {
    const app = buildApp(mockQuery([]), {}, 'patient');
    const post = (payload) => app.inject({ method: 'POST', url: '/api/me/pharmacist-application', headers: AUTH, payload });
    assert.strictEqual((await post({ fullName: 'A B', licenceNo: '123' })).statusCode, 400);
    assert.strictEqual((await post({ fullName: 'A B', licenceNo: '123', profession: 'dentist' })).statusCode, 400);
    await app.close();
  });

  test('deleting the account reports success', async () => {
    const app = buildApp(mockQuery([
      ['DELETE FROM medguard.app_users', () => ({ rows: [{ user_id: 1 }], rowCount: 1 })],
    ]), {}, 'patient');
    const res = await app.inject({ method: 'DELETE', url: '/api/me', headers: AUTH });
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(JSON.parse(res.payload).success, true);
    await app.close();
  });

  test('applying from a Google account is refused, not queued', async () => {
    const app = buildApp(mockQuery([]), {}, 'patient', 'google.com');
    const res = await app.inject({
      method: 'POST', url: '/api/me/pharmacist-application', headers: AUTH,
      payload: { fullName: 'A B', licenceNo: '123', profession: 'pharmacist' },
    });
    assert.strictEqual(res.statusCode, 403);
    assert.match(JSON.parse(res.payload).error, /email address and password/i);
    assert.match(JSON.parse(res.payload).error, /^Professional access/);
    await app.close();
  });

  test('applying from a password account is accepted as pending', async () => {
    const app = buildApp(mockQuery([
      ['INSERT INTO medguard.pharmacists', () => ({ rows: [{ status: 'pending' }], rowCount: 1 })],
    ]), {}, 'patient', 'password');
    const res = await app.inject({
      method: 'POST', url: '/api/me/pharmacist-application', headers: AUTH,
      payload: { fullName: 'A B', licenceNo: '123', profession: 'pharmacist' },
    });
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(JSON.parse(res.payload).status, 'pending');
    await app.close();
  });

  test('every shelf route requires a token', async () => {
    const app = buildApp(mockQuery([]), {}, 'patient');
    for (const [method, url] of [
      ['GET', '/api/me/medications'],
      ['POST', '/api/me/medications'],
      ['DELETE', '/api/me/medications/1'],
      ['GET', '/api/me/medications/check'],
      ['DELETE', '/api/me'],
    ]) {
      const res = await app.inject({ method, url, payload: method === 'POST' ? { drug: 'x' } : undefined });
      assert.strictEqual(res.statusCode, 401, `${method} ${url}`);
    }
    await app.close();
  });
});
