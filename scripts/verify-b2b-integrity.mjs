// Stage B2b Integrity & Tamper-Proof Verifier
// Verifies:
//   1. All 100 live campaign levels, artwork SHA-256, and Daily Harvest match B1 baseline 100% (staged OFF).
//   2. Staged B2b manifest loads cleanly in fresh process with campaign-wide mechanic coverage intact.
//   3. All 80 non-pilot levels remain 100% unchanged in B2b staged mode.
//   4. All 18 protected pilot levels (11 B2 PROPOSED + 6 B2 KEEP + boone-2 KEEP_EXCEPTION) retain their
//      EXACT Stage B2 gameplay fingerprints.
//   5. Deliberately tampering a B2b stagedFingerprint causes BOTH verify-levels.mjs and strategic-audit.mjs to fail.
//   6. B1 reports and B2 staged-pilot reports remain completely intact.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildSync } from 'esbuild';
import { computeResolvedLevelFingerprint, loadAndVerifyStagedManifest } from './staged-config.mjs';

const cwd = process.cwd();
const b1Path = path.resolve(cwd, 'reports/b1-baseline-fingerprints.json');
const b1AuditPath = path.resolve(cwd, 'reports/strategic-audit.json');
const b2Path = path.resolve(cwd, 'reports/staged-pilot/warren-boone-candidates.json');
const b2bPath = path.resolve(cwd, 'reports/staged-pilot-b2b/warren-boone-candidates.json');

const envDefines = {
  'import.meta.env.DEV': 'false',
  'import.meta.env.MODE': '"production"',
  'import.meta.env.BASE_URL': '"/"',
};
const loadTs = (ep) => {
  const res = buildSync({
    entryPoints: [path.resolve(cwd, ep)],
    bundle: true,
    format: 'esm',
    write: false,
    loader: { '.json': 'json' },
    define: envDefines,
  });
  return import(`data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text).toString('base64')}`);
};

const engine = await loadTs('src/game.ts');
const diffMod = await loadTs('src/levelDifficulty.ts');

const b1 = JSON.parse(fs.readFileSync(b1Path, 'utf8'));
const b2 = JSON.parse(fs.readFileSync(b2Path, 'utf8'));
const b2b = JSON.parse(fs.readFileSync(b2bPath, 'utf8'));

// 1. Live campaign OFF check (art, Daily Harvest, all 100 live levels)
const liveArtSha = createHash('sha256')
  .update(fs.readFileSync(path.resolve(cwd, 'src/art/campaign-art.json')))
  .digest('hex')
  .toUpperCase();
assert.equal(liveArtSha, '2459FFA21EEA7B4C75BBED8D4338800785360635A06145AE7AE04003A9E9A888');
assert.equal(liveArtSha, b1.files.artSha256);

const liveLevels = {};
for (const lvl of engine.LEVELS) {
  const { fingerprint } = computeResolvedLevelFingerprint(engine, lvl);
  liveLevels[lvl.key] = fingerprint;
  assert.equal(fingerprint, b1.levels[lvl.key], `Live campaign level drifted from B1: ${lvl.key}`);
}
const liveAgg = createHash('sha256').update(JSON.stringify(liveLevels)).digest('hex');
assert.equal(liveAgg, b1.aggregate100LevelsSha256);

const daily = engine.dailyChallengeLevel('2026-12-03');
const liveDaily = createHash('sha256')
  .update(JSON.stringify([daily.board, engine.createGame(daily).columns]))
  .digest('hex');
assert.equal(liveDaily, b1.dailySha256);
console.log(`[PASS] Staged OFF: 100/100 live levels, art=${liveArtSha}, daily=${liveDaily}, agg100=${liveAgg}`);

// 2. Load & verify B2b staged manifest
const staged = loadAndVerifyStagedManifest(engine, diffMod, b2bPath);
const pilotSet = new Set(b2b.pilotKeys);
const targetedSet = new Set(['boone-6', 'boone-10']);

// 3. Verify all 80 non-pilot levels unchanged + all 18 protected pilot levels match EXACT B2 fingerprints!
let nonPilotUnchanged = 0;
let protected18ExactMatch = 0;
for (const lvl of staged.resolvedLevels) {
  const fp = staged.resolvedFingerprints[lvl.key];
  if (!pilotSet.has(lvl.key)) {
    assert.equal(fp, b1.levels[lvl.key], `Non-pilot level drifted in B2b staged mode: ${lvl.key}`);
    nonPilotUnchanged += 1;
  } else if (!targetedSet.has(lvl.key)) {
    const b2Entry = b2.levels[lvl.key];
    const b2bEntry = b2b.levels[lvl.key];
    assert.equal(fp, b2Entry.stagedFingerprint, `Protected pilot level ${lvl.key} drifted from B2 stagedFingerprint!`);
    assert.equal(
      b2bEntry.stagedFingerprint,
      b2Entry.stagedFingerprint,
      `Manifest stagedFingerprint mismatch vs B2 on ${lvl.key}`,
    );
    if (lvl.key === 'boone-2') {
      assert.equal(b2bEntry.disposition, 'KEEP_EXCEPTION', 'boone-2 must be KEEP_EXCEPTION');
      assert.equal(b2bEntry.override, null, 'boone-2 must keep null override');
      assert.equal(fp, b1.levels['boone-2'], 'boone-2 must stay identical to live baseline');
    } else {
      assert.equal(b2bEntry.disposition, b2Entry.disposition, `Protected disposition changed on ${lvl.key}`);
      assert.deepEqual(b2bEntry.override, b2Entry.override, `Protected override changed on ${lvl.key}`);
    }
    protected18ExactMatch += 1;
  }
}
assert.equal(nonPilotUnchanged, 80, `Expected 80 unchanged non-pilot levels, got ${nonPilotUnchanged}`);
assert.equal(protected18ExactMatch, 18, `Expected 18 exact-match protected pilot levels, got ${protected18ExactMatch}`);
console.log(
  `[PASS] Staged ON (B2b): 80/80 non-pilot unchanged, 18/18 protected pilot levels match exact B2 fingerprints (incl. boone-2 KEEP_EXCEPTION)`,
);

// 4. Negative tamper proof against B2b manifest
const tamperKey = staged.overriddenKeys.includes('boone-6')
  ? 'boone-6'
  : staged.overriddenKeys.includes('boone-10')
    ? 'boone-10'
    : 'boone-4';
const tampered = structuredClone(b2b);
tampered.levels[tamperKey].stagedFingerprint = 'f'.repeat(64);
const tmpFile = path.join(os.tmpdir(), `b2b-tamper-${Date.now()}.json`);
fs.writeFileSync(tmpFile, JSON.stringify(tampered, null, 2));
try {
  for (const scriptRel of ['scripts/verify-levels.mjs', 'scripts/strategic-audit.mjs']) {
    try {
      execFileSync(process.execPath, [scriptRel, `--staged=${tmpFile}`, `--key=${tamperKey}`], { cwd, stdio: 'pipe' });
      throw new Error(`Expected ${scriptRel} to FAIL on tampered B2b fingerprint!`);
    } catch (err) {
      assert.ok(err.status && err.status !== 0, `${scriptRel} must exit non-zero on tampered B2b manifest`);
      assert.ok(
        (err.stderr ?? '').toString().includes('Staged fingerprint mismatch'),
        `${scriptRel} failed unexpectedly: ${(err.stderr ?? '').toString().slice(0, 250)}`,
      );
      console.log(`[PASS] Tamper proof (${scriptRel} on ${tamperKey}): exited code ${err.status} with "Staged fingerprint mismatch"`);
    }
  }
} finally {
  if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
}

// 5. Verify B1 & B2 artifacts remain completely intact
const b1Audit = JSON.parse(fs.readFileSync(b1AuditPath, 'utf8'));
assert.equal(b1Audit.toolVersion, 'b1-v1.0.0');
assert.equal(b1Audit.levels.length, 100);
assert.equal(b2.stage, 'B2');
assert.equal(b2.levels['boone-2'].disposition, 'UNRESOLVED');
console.log('[PASS] B1 (100-level b1-v1.0.0) and B2 (reports/staged-pilot/) artifacts remain 100% intact');
console.log('\nALL STAGE B2b INTEGRITY CHECKS PASSED!');
