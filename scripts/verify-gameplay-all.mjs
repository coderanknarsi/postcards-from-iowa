// Permanent unified Gameplay Verification Suite (Projects 1–12).
// Runs gameplay:p1:verify through gameplay:p12:verify sequentially and stops on the first failure.
// Usage: npm run gameplay:verify
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const SUITES = [
  { id: 'P1', script: 'scripts/verify-gameplay-p1.mjs' },
  { id: 'P2', script: 'scripts/verify-gameplay-p2.mjs' },
  { id: 'P3', script: 'scripts/verify-gameplay-p3.mjs' },
  { id: 'P4', script: 'scripts/verify-gameplay-p4.mjs' },
  { id: 'P5', script: 'scripts/verify-gameplay-p5.mjs' },
  { id: 'P6', script: 'scripts/verify-gameplay-p6.mjs' },
  { id: 'P7', script: 'scripts/verify-gameplay-p7.mjs' },
  { id: 'P8', script: 'scripts/verify-gameplay-p8.mjs' },
  { id: 'P9', script: 'scripts/verify-gameplay-p9.mjs' },
  { id: 'P10', script: 'scripts/verify-gameplay-p10.mjs' },
  { id: 'P11', script: 'scripts/verify-gameplay-p11.mjs' },
  { id: 'P12', script: 'scripts/verify-gameplay-p12.mjs' },
];

console.log('===============================================================');
console.log('Postcards from the Midwest — Unified Gameplay Regression (P1–P12)');
console.log('===============================================================\n');

const startedAll = performance.now();

for (const suite of SUITES) {
  const started = performance.now();
  console.log(`--- [${suite.id}] Running ${suite.script} ---`);
  const res = spawnSync(process.execPath, [path.join(process.cwd(), suite.script)], {
    stdio: 'inherit',
  });
  const secs = ((performance.now() - started) / 1000).toFixed(1);
  if (res.status !== 0) {
    console.error(`\n[FAIL] ${suite.id} (${suite.script}) exited with code ${res.status ?? 1} after ${secs}s.`);
    process.exit(res.status ?? 1);
  }
  console.log(`--- [${suite.id}] PASS (${secs}s) ---\n`);
}

const totalSecs = ((performance.now() - startedAll) / 1000).toFixed(1);
console.log('===============================================================');
console.log(`ALL ${SUITES.length} GAMEPLAY PROJECT SUITES (P1–P12) PASSED in ${totalSecs}s!`);
console.log('===============================================================');
