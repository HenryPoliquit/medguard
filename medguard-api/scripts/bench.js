// Load benchmark for the report's evaluation chapter.
//
// Measures the four lookups a pharmacist actually waits on, at rising concurrency,
// against a running API and a populated database. It measures the API and Postgres,
// not the network: everything is local, so the numbers are a floor for a deployed
// instance rather than a prediction of one.
//
//   node scripts/bench.js > ../docs/report/evidence/benchmark.json
//
// Start the API with RATE_LIMIT_MAX high enough that the limiter is not what is being
// measured, and MEDGUARD_SERVICE_KEY set to whatever BENCH_KEY is below.
import autocannon from 'autocannon';

const URL = process.env.BENCH_URL || 'http://localhost:3100';
const KEY = process.env.BENCH_KEY || 'bench-service-key';
const DURATION = Number(process.env.BENCH_DURATION || 10);
const LEVELS = (process.env.BENCH_LEVELS || '1,10,50,100').split(',').map(Number);

const auth = { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' };

const SCENARIOS = [
  {
    name: 'GET /api/drugs?q=war (search)',
    requests: [{ method: 'GET', path: '/api/drugs?q=war' }],
    headers: auth,
  },
  {
    name: 'POST /api/interactions/check (2 drugs)',
    requests: [{
      method: 'POST',
      path: '/api/interactions/check',
      body: JSON.stringify({ drugs: ['Warfarin', 'Aspirin'] }),
    }],
    headers: auth,
  },
  {
    name: 'POST /api/interactions/check (10 drugs, 45 pairs)',
    requests: [{
      method: 'POST',
      path: '/api/interactions/check',
      body: JSON.stringify({
        drugs: ['Warfarin', 'Aspirin', 'Ibuprofen', 'Metformin', 'Simvastatin',
          'Amoxicillin', 'Omeprazole', 'Digoxin', 'Furosemide', 'Amiodarone'],
      }),
    }],
    headers: auth,
  },
  {
    name: 'GET /api/interactions/Warfarin (paged list)',
    requests: [{ method: 'GET', path: '/api/interactions/Warfarin?limit=20' }],
    headers: auth,
  },
  {
    name: 'GET /api/public/drugs?q=para (unauthenticated)',
    requests: [{ method: 'GET', path: '/api/public/drugs?q=para' }],
    headers: { 'content-type': 'application/json' },
  },
];

async function run(scenario, connections) {
  const result = await autocannon({
    url: URL,
    connections,
    duration: DURATION,
    ...scenario,
  });
  return {
    scenario: scenario.name,
    connections,
    requests_per_sec: result.requests.average,
    latency_p50_ms: result.latency.p50,
    latency_p95_ms: result.latency.p97_5, // autocannon reports 97.5, not 95
    latency_p99_ms: result.latency.p99,
    latency_max_ms: result.latency.max,
    non2xx: result.non2xx,
    errors: result.errors,
  };
}

const rows = [];
for (const scenario of SCENARIOS) {
  for (const connections of LEVELS) {
    process.stderr.write(`${scenario.name} @ ${connections}\n`);
    rows.push(await run(scenario, connections));
  }
}

process.stdout.write(JSON.stringify({
  url: URL,
  duration_s: DURATION,
  measured_at: new Date().toISOString(),
  rows,
}, null, 2));
