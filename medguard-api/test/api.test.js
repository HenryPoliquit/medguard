const { test } = require('node:test');
const assert = require('node:assert');
const { buildApp, AUTH } = require('./helper');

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
  const app = buildApp(async () => ({ rows, rowCount: rows.length }));
  const res = await app.inject({ method: 'GET', url: '/api/drugs?q=warf', headers: AUTH });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.payload);
  assert.equal(body.count, 1);
  assert.equal(body.data[0].drug_name, 'Warfarin');
});

test('interactions/check returns the stored-severity rows', async () => {
  // Severity is derived once at import time and stored; the route/service just
  // returns it. Absence of a pair (not returned here) means compatible.
  const rows = [
    { drug_1: 'Warfarin', drug_2: 'Acetylsalicylic acid', severity: 'critical', level: 'Major', mechanism: null },
    { drug_1: 'Warfarin', drug_2: 'Simvastatin', severity: 'caution', level: 'Minor', mechanism: null },
  ];
  // checkInteractions runs two queries: first resolves names->drug_ids, then the
  // interactions query. Branch the mock on which one is being asked.
  const app = buildApp(async (text) => {
    if (text.includes('drug_id FROM medguard.drugs')) {
      return { rows: [{ drug_id: 1 }, { drug_id: 2 }, { drug_id: 3 }], rowCount: 3 };
    }
    return { rows, rowCount: rows.length };
  });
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
});

test('interactions/:drug rejects an invalid severity filter', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const res = await app.inject({ method: 'GET', url: '/api/interactions/Warfarin?severity=nope', headers: AUTH });
  assert.equal(res.statusCode, 400);
});

test('classes/:atc returns 404 when empty', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const res = await app.inject({ method: 'GET', url: '/api/classes/C10AA', headers: AUTH });
  assert.equal(res.statusCode, 404);
});

test('chat endpoint is scaffolded but returns 501', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const res = await app.inject({ method: 'POST', url: '/api/chat', headers: AUTH, payload: { message: 'hi' } });
  assert.equal(res.statusCode, 501);
});

test('patients/:code returns 404 when not found', async () => {
  const app = buildApp(async () => ({ rows: [], rowCount: 0 }));
  const res = await app.inject({ method: 'GET', url: '/api/patients/NOPE', headers: AUTH });
  assert.equal(res.statusCode, 404);
});

test('patients/:code returns patient with medications', async () => {
  const patientRow = { code: 'JDC2003', name: 'Juan Dela Cruz', age: 21, sex: 'Male', dateOfBirth: 'July 21, 2003', address: 'x', contactNumber: '09', nationalId: 'PHL' };
  const medRows = [{ name: 'Warfarin', dosage: '5mg', frequency: 'od', startDate: '11-02-2024', endDate: null, prescriber: 'Dr. Santos' }];
  const app = buildApp(async (text) => {
    if (text.includes('patient_medications')) return { rows: medRows, rowCount: 1 };
    return { rows: [patientRow], rowCount: 1 };
  });
  const res = await app.inject({ method: 'GET', url: '/api/patients/JDC2003', headers: AUTH });
  assert.equal(res.statusCode, 200);
  const body = JSON.parse(res.payload);
  assert.equal(body.data.name, 'Juan Dela Cruz');
  assert.equal(body.data.medications.length, 1);
});
