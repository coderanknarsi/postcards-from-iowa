// Shared Stage B2 Staged Override Loader & Strict Fingerprint Verifier
// Used by scripts/verify-levels.mjs, scripts/strategic-audit.mjs, and scripts/generate-b2-pilot.mjs.
// NEVER mutates live campaign files; applies overrides strictly in-memory for explicit --staged=<path> runs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const VALID_TIERS = new Set(['Easy', 'Normal', 'Hard', 'Super Hard']);
export const VALID_DISPOSITIONS = new Set(['KEEP', 'KEEP_EXCEPTION', 'PROPOSED', 'UNRESOLVED']);

/**
 * Computes the canonical SHA-256 fingerprint for a resolved campaign level
 * (identical payload structure to Stage B1 `b1-baseline-fingerprints.json`).
 */
export function computeResolvedLevelFingerprint(engine, level, prebuiltColumns = null) {
  const columns = prebuiltColumns ?? engine.createGame(level).columns;
  const payload = JSON.stringify({
    id: level.id,
    key: level.key,
    board: level.board,
    palette: level.palette,
    difficulty: level.difficulty,
    campaignLayout: level.campaignLayout ?? null,
    columns,
  });
  return {
    fingerprint: createHash('sha256').update(payload).digest('hex'),
    columns,
  };
}

/**
 * Extracts the editable/inspectable tuning + connected-piece parameters from a resolved level.
 */
export function extractLevelTuningSnapshot(level) {
  const d = level.difficulty;
  return {
    seed: d.seed,
    tier: d.tier,
    layerSpan: d.layerSpan,
    scramble: d.scramble,
    scrambleRate: d.scrambleRate,
    traps: d.traps,
    minBlock: d.minBlock,
    maxBlock: d.maxBlock,
    variant: level.campaignLayout?.queueVariant ?? 0,
    hitchPairs: d.hitchPairs ?? 0,
    hitchTriples: d.hitchTriples ?? 0,
    columns: d.columns,
  };
}

/**
 * Applies a single staged override object onto a live base level in-memory, strictly preserving
 * artwork, palette, tray width, objective placements (pollination/keys/frozen), mysteryRate,
 * hiddenTileRate, and Projects 6-8 safety exclusions.
 */
export function applyLevelOverride(baseLevel, override, diffMod) {
  assert.ok(override && typeof override === 'object', `Invalid override object for ${baseLevel.key}`);
  const requiredNum = ['seed', 'layerSpan', 'scramble', 'scrambleRate', 'traps', 'minBlock', 'maxBlock', 'variant'];
  for (const field of requiredNum) {
    assert.equal(
      typeof override[field],
      'number',
      `Staged override for ${baseLevel.key} missing numeric field '${field}'`,
    );
    assert.ok(Number.isFinite(override[field]), `Staged override for ${baseLevel.key} has non-finite '${field}'`);
  }
  assert.ok(
    VALID_TIERS.has(override.tier),
    `Staged override for ${baseLevel.key} has invalid tier '${override.tier}'`,
  );
  assert.ok(
    Number.isInteger(override.variant) && override.variant >= 0 && override.variant < 12,
    `Staged override for ${baseLevel.key} has out-of-range variant ${override.variant}`,
  );
  assert.ok(
    Number.isInteger(override.layerSpan) && override.layerSpan >= 1 && override.layerSpan <= 8,
    `Staged override for ${baseLevel.key} has invalid layerSpan ${override.layerSpan}`,
  );
  assert.ok(
    override.minBlock >= 5 && override.maxBlock >= override.minBlock,
    `Staged override for ${baseLevel.key} has invalid block range ${override.minBlock}-${override.maxBlock}`,
  );

  // Reject any attempt to mutate protected fields inside override
  const forbiddenOverrideFields = ['board', 'palette', 'columns', 'pollination', 'keys', 'frozen', 'mysteryRate', 'hiddenTileRate', 'lockedCount'];
  for (const forbidden of forbiddenOverrideFields) {
    assert.equal(
      override[forbidden],
      undefined,
      `Staged override for ${baseLevel.key} must not modify protected field '${forbidden}'`,
    );
  }

  let hitchPairs = baseLevel.difficulty.hitchPairs ?? 0;
  if (override.hitchPairs !== undefined) {
    assert.ok(
      Number.isInteger(override.hitchPairs) && override.hitchPairs >= 0 && override.hitchPairs <= 4,
      `Staged override for ${baseLevel.key} has invalid hitchPairs ${override.hitchPairs}`,
    );
    hitchPairs = override.hitchPairs;
  }

  let hitchTriples = baseLevel.difficulty.hitchTriples;
  if (override.hitchTriples !== undefined) {
    assert.ok(
      Number.isInteger(override.hitchTriples) && override.hitchTriples >= 0 && override.hitchTriples <= 1,
      `Staged override for ${baseLevel.key} has invalid hitchTriples ${override.hitchTriples}`,
    );
    hitchTriples = override.hitchTriples > 0 ? override.hitchTriples : undefined;
  }

  const nextDifficulty = {
    ...baseLevel.difficulty,
    seed: override.seed,
    tier: override.tier,
    layerSpan: override.layerSpan,
    scramble: override.scramble,
    scrambleRate: override.scrambleRate,
    traps: override.traps,
    minBlock: override.minBlock,
    maxBlock: override.maxBlock,
    hitchPairs,
    hitchTriples,
  };

  const nextLevel = {
    ...baseLevel,
    difficultyTag: diffMod.rollingCountyDifficultyTag(baseLevel.chapterStep, override.tier),
    campaignLayout: {
      ...(baseLevel.campaignLayout ?? {}),
      queueVariant: override.variant,
    },
    difficulty: nextDifficulty,
  };

  // Enforce Projects 6-8 exclusions & invariants
  if (baseLevel.chapterStep === 10) {
    assert.equal(nextLevel.difficulty.mysteryRate ?? 0, 0, `Finale ${baseLevel.key} must have 0 mysteryRate`);
    assert.equal(nextLevel.campaignLayout?.keys?.length ?? 0, 0, `Finale ${baseLevel.key} must have 0 board keys`);
    assert.equal(nextLevel.campaignLayout?.frozen?.length ?? 0, 0, `Finale ${baseLevel.key} must have 0 frozen tiles`);
    assert.equal(
      nextLevel.difficultyTag,
      'county_finale',
      `Finale ${baseLevel.key} must keep county_finale display tag`,
    );
  }
  if (baseLevel.id === 63) {
    assert.ok(
      (nextLevel.campaignLayout?.frozen?.length ?? 0) === (baseLevel.campaignLayout?.frozen?.length ?? 0) &&
        (nextLevel.campaignLayout?.frozen?.length ?? 0) > 0,
      'Level 63 (boone-3) must preserve Frozen Tiles introduction',
    );
  }
  assert.equal(
    nextLevel.difficulty.columns,
    baseLevel.difficulty.columns,
    `Tray width must remain preserved on ${baseLevel.key}`,
  );

  return nextLevel;
}

/**
 * Loads, strictly validates, and applies a Stage B2 staged manifest in a fresh process.
 * Fails immediately on:
 * - missing/malformed JSON or schema mismatch
 * - missing or duplicate keys
 * - invalid override parameters or protected field edits
 * - drift between live repo levels and manifest `originalFingerprint`
 * - mismatch between freshly resolved level+queue fingerprint and manifest `stagedFingerprint`
 *   (catches unexpected variant fallback, stale cache, or tampered manifest)
 * - broken campaign-wide mechanic coverage (including triple-bundle minimum >= 10)
 */
export function loadAndVerifyStagedManifest(engine, diffMod, stagedPath) {
  assert.ok(stagedPath && typeof stagedPath === 'string', 'Missing --staged path');
  const absPath = path.resolve(stagedPath);
  assert.ok(fs.existsSync(absPath), `Staged config file not found: ${absPath}`);

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(absPath, 'utf8'));
  } catch (err) {
    throw new Error(`Failed to parse staged config JSON (${absPath}): ${err.message}`);
  }

  assert.equal(manifest.schemaVersion, 1, `Unsupported staged schemaVersion: ${manifest.schemaVersion}`);
  assert.ok(Array.isArray(manifest.pilotKeys) && manifest.pilotKeys.length > 0, 'Staged manifest missing pilotKeys[]');
  assert.ok(manifest.levels && typeof manifest.levels === 'object' && !Array.isArray(manifest.levels), 'Staged manifest missing levels map');

  // Check duplicate keys in pilotKeys
  const pilotKeySet = new Set();
  for (const key of manifest.pilotKeys) {
    assert.equal(typeof key, 'string', `Invalid key in pilotKeys: ${String(key)}`);
    assert.ok(!pilotKeySet.has(key), `Duplicate key in staged manifest pilotKeys: ${key}`);
    pilotKeySet.add(key);
  }

  // Ensure levels map matches pilotKeys 1-to-1 with zero missing/extra keys
  const mapKeys = Object.keys(manifest.levels);
  for (const k of pilotKeySet) {
    assert.ok(Object.prototype.hasOwnProperty.call(manifest.levels, k), `Missing level entry in staged manifest: ${k}`);
  }
  for (const k of mapKeys) {
    assert.ok(pilotKeySet.has(k), `Unexpected extra key in staged manifest levels map: ${k}`);
  }

  // Verify live artwork SHA-256 if baseline is recorded
  if (manifest.baseline?.artSha256) {
    const liveArtSha = createHash('sha256')
      .update(fs.readFileSync(path.resolve('src/art/campaign-art.json')))
      .digest('hex')
      .toUpperCase();
    assert.equal(
      liveArtSha,
      manifest.baseline.artSha256,
      `Staged manifest artwork SHA-256 mismatch (live=${liveArtSha}, manifest=${manifest.baseline.artSha256})`,
    );
  }

  const liveByKey = new Map(engine.LEVELS.map((l) => [l.key, l]));
  for (const k of pilotKeySet) {
    assert.ok(liveByKey.has(k), `Unknown campaign level key in staged manifest: ${k}`);
  }

  const overriddenKeys = [];
  const keepKeys = [];
  const keepExceptionKeys = [];
  const unresolvedKeys = [];
  const resolvedLevels = [];
  const resolvedByKey = new Map();
  const resolvedFingerprints = {};
  const resolvedColumnsByKey = new Map();

  for (const baseLevel of engine.LEVELS) {
    const entry = manifest.levels[baseLevel.key];
    if (!entry) {
      const { fingerprint, columns } = computeResolvedLevelFingerprint(engine, baseLevel);
      resolvedLevels.push(baseLevel);
      resolvedByKey.set(baseLevel.key, baseLevel);
      resolvedFingerprints[baseLevel.key] = fingerprint;
      resolvedColumnsByKey.set(baseLevel.key, columns);
      continue;
    }

    assert.equal(entry.key, baseLevel.key, `Entry key mismatch for ${baseLevel.key}`);
    assert.equal(entry.id, baseLevel.id, `Entry id mismatch for ${baseLevel.key}`);
    assert.ok(
      VALID_DISPOSITIONS.has(entry.disposition),
      `Invalid disposition '${entry.disposition}' for ${baseLevel.key}`,
    );
    assert.equal(typeof entry.originalFingerprint, 'string', `Missing originalFingerprint for ${baseLevel.key}`);
    assert.equal(typeof entry.stagedFingerprint, 'string', `Missing stagedFingerprint for ${baseLevel.key}`);

    // Verify original live level hasn't drifted underneath the manifest
    const liveCheck = computeResolvedLevelFingerprint(engine, baseLevel);
    assert.equal(
      liveCheck.fingerprint,
      entry.originalFingerprint,
      `Original live fingerprint mismatch for ${baseLevel.key}: live=${liveCheck.fingerprint}, manifest=${entry.originalFingerprint}`,
    );

    if (entry.disposition === 'KEEP' || entry.disposition === 'KEEP_EXCEPTION' || entry.disposition === 'UNRESOLVED') {
      assert.equal(
        entry.override ?? null,
        null,
        `Non-PROPOSED level ${baseLevel.key} (${entry.disposition}) must not carry an active override`,
      );
      assert.equal(
        entry.stagedFingerprint,
        entry.originalFingerprint,
        `Non-PROPOSED level ${baseLevel.key} (${entry.disposition}) stagedFingerprint must equal originalFingerprint`,
      );
      if (entry.disposition === 'KEEP') keepKeys.push(baseLevel.key);
      else if (entry.disposition === 'KEEP_EXCEPTION') keepExceptionKeys.push(baseLevel.key);
      else unresolvedKeys.push(baseLevel.key);

      resolvedLevels.push(baseLevel);
      resolvedByKey.set(baseLevel.key, baseLevel);
      resolvedFingerprints[baseLevel.key] = liveCheck.fingerprint;
      resolvedColumnsByKey.set(baseLevel.key, liveCheck.columns);
      continue;
    }

    // PROPOSED override: apply in-memory and strictly verify fresh queue + fingerprint
    const stagedLevel = applyLevelOverride(baseLevel, entry.override, diffMod);
    const stagedCheck = computeResolvedLevelFingerprint(engine, stagedLevel);

    assert.equal(
      stagedCheck.fingerprint,
      entry.stagedFingerprint,
      `Staged fingerprint mismatch for ${baseLevel.key}: resolved=${stagedCheck.fingerprint}, manifest=${entry.stagedFingerprint}`,
    );
    assert.notEqual(
      stagedCheck.fingerprint,
      entry.originalFingerprint,
      `PROPOSED override for ${baseLevel.key} resolved identically to live original (mark KEEP instead)`,
    );

    // Explicitly verify NO unexpected fallback dropped requested connected triples or color conservation
    // Also detect silent queueVariant fallback: if variant > 0 produces the exact same columns as variant 0
    // (the first fallback tried by buildReversePeelQueue), verify it wasn't a fallback failure.
    if (entry.override.variant > 0) {
      const probe0 = applyLevelOverride(baseLevel, { ...entry.override, variant: 0 }, diffMod);
      const probe0Cols = engine.buildReversePeelQueue(probe0);
      const sameAs0 = JSON.stringify(probe0Cols) === JSON.stringify(stagedCheck.columns);
      assert.ok(
        !sameAs0,
        `Unexpected queueVariant fallback detected on ${baseLevel.key}: variant ${entry.override.variant} resolved identically to variant 0`,
      );
    }

    const blocks = stagedCheck.columns.flat();
    const linkCounts = new Map();
    for (const b of blocks) {
      if (b.linkId) linkCounts.set(b.linkId, (linkCounts.get(b.linkId) ?? 0) + 1);
    }
    const actualTriples = Array.from(linkCounts.values()).filter((n) => n >= 3).length;
    if (stagedLevel.difficulty.hitchTriples) {
      assert.ok(actualTriples >= 1, `Requested hitchTriples on ${baseLevel.key} did not materialize in queue`);
    }

    // Verify per-color work-unit conservation (including 2-unit frozen tiles)
    const initBoard = engine.createGame(stagedLevel).board;
    const sumUnits = (items) => {
      const m = new Map();
      for (const { color, units } of items) m.set(color, (m.get(color) ?? 0) + units);
      return m;
    };
    assert.deepEqual(
      sumUnits(blocks.map((b) => ({ color: b.colorId, units: b.count }))),
      sumUnits(
        initBoard
          .flat()
          .filter((t) => t.state !== 'EMPTY')
          .map((t) => ({ color: t.colorId, units: engine.tileWorkUnits(t) })),
      ),
      `Per-color work-unit conservation violated on staged ${baseLevel.key}`,
    );

    overriddenKeys.push(baseLevel.key);
    resolvedLevels.push(stagedLevel);
    resolvedByKey.set(baseLevel.key, stagedLevel);
    resolvedFingerprints[baseLevel.key] = stagedCheck.fingerprint;
    resolvedColumnsByKey.set(baseLevel.key, stagedCheck.columns);
  }

  // Campaign-wide mechanic coverage check across all 100 levels (catches filtered-run blind spots!)
  let pollinationLevels = 0;
  let cacheLevels = 0;
  let keyLockLevels = 0;
  let frozenLevels = 0;
  let tripleBundleLevels = 0;
  for (const lvl of resolvedLevels) {
    const cl = lvl.campaignLayout ?? {};
    const cols = resolvedColumnsByKey.get(lvl.key);
    if (cl.pollination) {
      pollinationLevels += 1;
      if (cl.pollination.cache) cacheLevels += 1;
    }
    if (cl.keys?.length) keyLockLevels += 1;
    if (cl.frozen?.length) frozenLevels += 1;
    const lc = new Map();
    for (const b of cols.flat()) if (b.linkId) lc.set(b.linkId, (lc.get(b.linkId) ?? 0) + 1);
    if (lvl.difficulty.hitchTriples && Array.from(lc.values()).some((n) => n >= 3)) {
      tripleBundleLevels += 1;
    }
  }
  assert.ok(pollinationLevels >= 20, `Campaign-wide pollination minimum violated with staged overrides: ${pollinationLevels} < 20`);
  assert.ok(cacheLevels >= 8, `Campaign-wide Field Cache minimum violated with staged overrides: ${cacheLevels} < 8`);
  assert.ok(keyLockLevels >= 20, `Campaign-wide Key & Lock minimum violated with staged overrides: ${keyLockLevels} < 20`);
  assert.ok(tripleBundleLevels >= 10, `Campaign-wide triple-bundle minimum violated with staged overrides: ${tripleBundleLevels} < 10`);

  const relDisplay = path.relative(process.cwd(), absPath).replace(/\\/g, '/');
  console.log(`[STAGED CONFIG LOADED: ${overriddenKeys.length} overridden levels from ${relDisplay}]`);
  console.log(`  PROPOSED (${overriddenKeys.length}): ${overriddenKeys.length ? overriddenKeys.join(', ') : '(none)'}`);
  console.log(`  KEEP (${keepKeys.length}): ${keepKeys.length ? keepKeys.join(', ') : '(none)'}`);
  if (keepExceptionKeys.length > 0) {
    console.log(`  KEEP_EXCEPTION (${keepExceptionKeys.length}): ${keepExceptionKeys.join(', ')}`);
  }
  console.log(`  UNRESOLVED (${unresolvedKeys.length}): ${unresolvedKeys.length ? unresolvedKeys.join(', ') : '(none)'}`);
  console.log(
    `  Campaign-wide mechanic coverage (100 levels): pollination=${pollinationLevels}, caches=${cacheLevels}, keyLock=${keyLockLevels}, frozen=${frozenLevels}, tripleBundles=${tripleBundleLevels}`,
  );

  return {
    manifestPath: absPath,
    manifest,
    resolvedLevels,
    resolvedByKey,
    resolvedFingerprints,
    resolvedColumnsByKey,
    overriddenKeys,
    keepKeys,
    keepExceptionKeys,
    unresolvedKeys,
    campaignMechanicCounts: {
      pollinationLevels,
      cacheLevels,
      keyLockLevels,
      frozenLevels,
      tripleBundleLevels,
    },
  };
}

/**
 * Parses and strictly validates `--key=...` filters (detects empty, duplicate, or unknown keys).
 */
export function parseStrictKeyFilter(rawArg, validKeysSet) {
  if (!rawArg) return null;
  const parts = rawArg
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  assert.ok(parts.length > 0, '--key filter produced 0 keys');
  const seen = new Set();
  for (const k of parts) {
    assert.ok(!seen.has(k), `Duplicate key in --key filter: ${k}`);
    assert.ok(validKeysSet.has(k), `Unknown campaign level key in --key filter: ${k}`);
    seen.add(k);
  }
  return parts;
}
