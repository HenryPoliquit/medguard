#!/usr/bin/env node
// Demo day for the deployed MedGuard (docs/audit/demo-runbook.md).
//
//   node scripts/demo.mjs warmup            wake the three services and prove each answers
//   node scripts/demo.mjs warm [--dry-run]  keep one instance of each running (demo morning)
//   node scripts/demo.mjs cold [--dry-run]  back to scale-to-zero (straight after the demo)
//
// warmup is free: health checks and one public search, no model call. warm costs money for
// as long as it is left on, which is why cold exists and the runbook says when to run it.
import { execSync } from 'node:child_process';

const PROJECT = 'medguard-501507';
const REGION = 'asia-southeast1';
const SERVICES = ['medguard-api', 'medguard-mcp', 'medguard-agent'];
const url = (service) => `https://${service}-807470056955.${REGION}.run.app`;

// gcloud is a .cmd on Windows, so it runs through a shell. Every argument is a constant above.
const gcloud = (args) => execSync(['gcloud', ...args].join(' '), { encoding: 'utf8' }).trim();

async function check(name, target, headers = {}) {
  const started = Date.now();
  try {
    const res = await fetch(target, { headers, signal: AbortSignal.timeout(90000) });
    await res.arrayBuffer();
    console.log(`${res.ok ? 'OK  ' : 'FAIL'} ${name}: HTTP ${res.status} in ${Date.now() - started} ms`);
    return res.ok;
  } catch (err) {
    console.log(`FAIL ${name}: ${err.message} after ${Date.now() - started} ms`);
    return false;
  }
}

async function warmup() {
  // The agent is private (it holds the service key), so its check carries the operator's
  // identity token; an unauthenticated call would get 403, which is the point.
  let token = null;
  try {
    token = gcloud(['auth', 'print-identity-token']);
  } catch {
    console.log('FAIL could not get an identity token: run gcloud auth login');
  }
  const results = await Promise.all([
    check('API health', `${url('medguard-api')}/health`),
    check('MCP health', `${url('medguard-mcp')}/health`),
    check('public search (Biogesic)', `${url('medguard-api')}/api/public/drugs?q=biogesic`),
    token ? check('agent health', `${url('medguard-agent')}/health`, { authorization: `Bearer ${token}` }) : false,
  ]);
  if (results.some((ok) => !ok)) process.exit(1);
  console.log('All four answered.');
}

function scale(min, dryRun) {
  for (const service of SERVICES) {
    const args = ['run', 'services', 'update', service, `--min-instances=${min}`, '--region', REGION, '--project', PROJECT];
    console.log(`gcloud ${args.join(' ')}`);
    if (!dryRun) gcloud(args);
  }
  if (dryRun) console.log('--dry-run: nothing changed.');
}

const [command, flag] = process.argv.slice(2);
const dryRun = flag === '--dry-run';
if (command === 'warmup') await warmup();
else if (command === 'warm') scale(1, dryRun);
else if (command === 'cold') scale(0, dryRun);
else {
  console.error('usage: node scripts/demo.mjs warmup | warm [--dry-run] | cold [--dry-run]');
  process.exit(2);
}
