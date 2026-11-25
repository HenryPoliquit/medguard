// The REST client's reading of an answer. Only the API's own envelope counts as an answer:
// anything else (a proxy's HTML page, an empty body, a wrong base URL) is a failure, so it can
// never read as "not in the reference data" or as no interaction at all.
import { test } from 'node:test';
import assert from 'node:assert';
import { createClient, NotFoundError, AmbiguousError } from '../src/client.js';

const answering = (status, body) => createClient({
  baseUrl: 'http://api.test',
  fetchImpl: async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
});

test('a 200 whose body cannot be read is a failure, not an empty answer', async () => {
  await assert.rejects(answering(200, '<html>oops</html>').checkInteractions(['Warfarin', 'Aspirin']),
    (err) => !(err instanceof NotFoundError) && /could not be read/.test(err.message));
});

test('a 200 without the success envelope is a failure', async () => {
  await assert.rejects(answering(200, {}).checkInteractions(['Warfarin', 'Aspirin']), /could not be read/);
  await assert.rejects(answering(200, { success: false, data: [] }).searchDrugs('x'), /could not be read/);
});

test("a 404 that is not the API's own answer is a failure, not a drug missing from the data", async () => {
  await assert.rejects(answering(404, 'Not Found').getDrug('Warfarin'),
    (err) => !(err instanceof NotFoundError) && /404/.test(err.message));
  // Fastify's reply for a route that does not exist: a wrong base URL, not a finding.
  await assert.rejects(answering(404, { message: 'Route GET:/x not found', error: 'Not Found', statusCode: 404 }).getDrug('Warfarin'),
    (err) => !(err instanceof NotFoundError));
});

test("the API's own 404 and 409 are still answers", async () => {
  await assert.rejects(answering(404, { success: false, error: 'Drug not found', held_back: [] }).getDrug('Xyzzy'),
    (err) => err instanceof NotFoundError);
  await assert.rejects(answering(409, { success: false, error: 'ambiguous', candidates: [{ id: 1 }] }).getDrug('Panadol'),
    (err) => err instanceof AmbiguousError && err.candidates.length === 1);
});

test("a check's rows reach the model without DDInter's mechanism", async () => {
  const res = await answering(200, { success: true, data: [{ drug_1: 'Warfarin', drug_2: 'Aspirin', level: 'Major', mechanism: 'synergistic_effect' }] })
    .checkInteractions(['Warfarin', 'Aspirin']);
  assert.deepStrictEqual(res.data, [{ drug_1: 'Warfarin', drug_2: 'Aspirin', level: 'Major' }]);
});

test('a well-formed answer is returned whole', async () => {
  const res = await answering(200, { success: true, data: [], unresolved: ['Xyzzy'] }).checkInteractions(['Xyzzy']);
  assert.deepStrictEqual(res.unresolved, ['Xyzzy']);
});
