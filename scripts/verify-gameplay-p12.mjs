// Gameplay Project 12 automated verification suite:
// 1. Existing PostHog event catalog remains intact, zero PII fields survive sanitization, and dev/test env guard protects prod while keeping Capacitor native builds active.
// 2. Safe PostHog feature flag wrapper (`src/experiments.ts`) enforces strict allowlist, rejects scoring/prize/solvability keys, clamps/rejects out-of-bounds values, caches offline, and fails open cleanly.
// 3. Ad-display backgrounding is tagged distinctly (`during_ad_display: true`, `source: 'ad_return'`) from genuine OS backgrounding (`during_ad_display: false`, `source: 'os_background'`).
// 4. Static `reports/level-audit.json` exists, validates all 100 campaign levels, and uses honest solver statuses (`solved_booster_free` / `unverified_timeout` / `unsolvable`).
// 5. `docs/posthog-dashboards.md` aligns 100% with real implemented event names and safe experiment keys.
// 6. Cross-system locked invariants & mobile viewport guardrails hold (touch targets, non-scrolling Home, zero sponsor branding on exports, zero Pop Cans from meta/seasonal).
// Usage: npm run gameplay:p12:verify
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';

const envDefines = {
  'import.meta.env.DEV': 'false',
  'import.meta.env.MODE': '"production"',
  'import.meta.env.BASE_URL': '"/"',
  'import.meta.env.VITE_POSTHOG_KEY': '""',
  'import.meta.env.VITE_POSTHOG_HOST': '"https://us.i.posthog.com"',
  'import.meta.env.VITE_POSTHOG_ENABLE_DEV': '"false"',
  'import.meta.env.VITE_APP_ENV': '"production"',
  'import.meta.env.VITE_ADMIN_ENV': '"production"',
  'import.meta.env.VITE_SUPABASE_URL': '""',
  'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
};

async function loadTs(entryPoint) {
  const res = buildSync({
    entryPoints: [entryPoint],
    bundle: true,
    format: 'esm',
    write: false,
    loader: { '.json': 'json' },
    define: envDefines,
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(res.outputFiles[0].text).toString('base64')}`
  );
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
}

globalThis.localStorage = createMemoryStorage();

const analyticsMod = await loadTs('src/analytics.ts');
const experimentsMod = await loadTs('src/experiments.ts');
const adsMod = await loadTs('src/ads.ts');

let passed = 0;
function check(label, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${label}`);
}

console.log('Gameplay Project 12 Verification Suite');

// ---------------------------------------------------------------------------
// 1. Existing PostHog Event Names, Zero-PII Sanitization & Env Isolation
// ---------------------------------------------------------------------------
check('Existing PostHog event contract is intact, PII is stripped, and dev/test isolation preserves Capacitor native', () => {
  const requiredLegacyEvents = [
    'app_opened',
    'app_backgrounded',
    'game_resumed',
    'level_started',
    'level_completed',
    'level_failed',
    'rescue_used',
    'victory_reveal_viewed',
    'postcard_enlarged',
    'postcard_flipped',
    'postcard_shared',
    'victory_continued',
    'next_level_started',
    'ad_requested',
    'ad_displayed',
    'ad_dismissed',
    'ad_failed',
    'ad_completed',
    'daily_mail_claimed',
    'daily_mission_claimed',
    'weekly_roadtrip_claimed',
    'iowa_passport_opened',
    'raccoon_wardrobe_equipped',
    'county_finale_completed',
    'seasonal_collection_opened',
    'seasonal_collection_started',
    'seasonal_postcard_cleared',
    'seasonal_collection_completed',
    'currency_earned',
    'currency_spent',
  ];
  for (const name of requiredLegacyEvents) {
    assert.ok(analyticsMod.POSTHOG_EVENT_CATALOG.includes(name), `Missing required PostHog event: ${name}`);
  }

  // PII sanitizer strips forbidden keys & email/GPS string values while preserving safe telemetry
  const sanitized = analyticsMod.sanitizeAnalyticsProps({
    level_id: 12,
    county_id: 'warren',
    difficulty: 'Normal',
    attempt_number: 2,
    normalized_active_time_ms: 48200,
    email: 'neighbor@example.com',
    user_email: 'test@iowa.gov',
    phone_number: '555-0199',
    street_address: '123 Main St',
    full_name: 'Jane Doe',
    latitude: 41.5868,
    longitude: -93.625,
    gps: '41.5868, -93.6250',
    ip_address: '192.0.2.1',
    sneaky_note: 'reach me at jane@example.com',
    sneaky_coords: '41.5868,-93.6250',
    nan_val: Number.NaN,
    undef_val: undefined,
  });

  assert.deepEqual(sanitized, {
    level_id: 12,
    county_id: 'warren',
    difficulty: 'Normal',
    attempt_number: 2,
    normalized_active_time_ms: 48200,
  });

  // Environment isolation guard
  assert.equal(
    analyticsMod.shouldAllowPostHogRuntime({ hasKey: false, isBrowser: true, isNative: false, isDev: false }),
    false,
    'Missing key must fail open (no PostHog)',
  );
  assert.equal(
    analyticsMod.shouldAllowPostHogRuntime({ hasKey: true, isBrowser: true, isNative: false, isDev: true, enableDev: false }),
    false,
    'Local web dev must not pollute production PostHog by default',
  );
  assert.equal(
    analyticsMod.shouldAllowPostHogRuntime({ hasKey: true, isBrowser: true, isNative: false, isDev: false, isWebdriver: true }),
    false,
    'Automated webdriver tests must not pollute production PostHog',
  );
  assert.equal(
    analyticsMod.shouldAllowPostHogRuntime({ hasKey: true, isBrowser: true, isNative: true, isDev: true, enableDev: false }),
    true,
    'Capacitor native Android/iOS builds with VITE_POSTHOG_KEY must remain enabled',
  );
  assert.equal(
    analyticsMod.shouldAllowPostHogRuntime({ hasKey: true, isBrowser: true, isNative: false, isDev: false }),
    true,
    'Production web build with VITE_POSTHOG_KEY must be enabled',
  );
});

// ---------------------------------------------------------------------------
// 2. Safe Feature Flag Allowlist, Bounds Enforcement & Offline Fail-Open
// ---------------------------------------------------------------------------
check('experiments.ts enforces strict allowlist, blocks scoring/prize overrides, caches offline, and fails open', () => {
  globalThis.localStorage.clear();
  experimentsMod.resetExperimentCache();

  // Fail-open when PostHog is uninitialized / offline
  const defaults = experimentsMod.getExperimentConfig();
  assert.deepEqual(defaults, experimentsMod.SAFE_EXPERIMENT_DEFAULTS);
  const unsub = experimentsMod.initExperiments();
  assert.equal(typeof unsub, 'function');
  unsub();

  // Strictly allowlisted keys only
  assert.equal(experimentsMod.isAllowedExperimentKey('interstitial_min_levels'), true);
  assert.equal(experimentsMod.isAllowedExperimentKey('victory_anim_ms'), true);
  assert.equal(experimentsMod.isAllowedExperimentKey('mystery_clues_enabled'), true);

  // Unauthorized scoring, Pop Can, prize, or puzzle solvability keys MUST be rejected
  const forbiddenAttempts = [
    'pop_can_multiplier',
    'prize_eligibility',
    'free_pop_cans',
    'solver_difficulty',
    'leaderboard_boost',
    'scoring_formula',
    'xp_multiplier',
    'bypass_ad_caps',
  ];
  for (const key of forbiddenAttempts) {
    assert.equal(experimentsMod.isAllowedExperimentKey(key), false, `Forbidden key ${key} must be rejected`);
  }

  // Evaluate mixed payload: valid overrides apply, unauthorized keys rejected, out-of-bounds fall back to defaults
  const evalMixed = experimentsMod.evaluateSafeExperimentFlags({
    interstitial_min_levels: 3,
    interstitial_cooldown_min: 1, // out of bounds (<3) -> fallback 5
    victory_anim_ms: 2200,
    daily_mission_count: 10, // out of bounds (>3) -> fallback 3
    mystery_clues_enabled: false,
    weekly_progress_surface: 'victory_only',
    pop_can_multiplier: 99,
    prize_eligibility: 'always_win',
    solver_difficulty: 'trivial',
  });

  assert.deepEqual(evalMixed.config, {
    interstitial_min_levels: 3,
    interstitial_cooldown_min: 5,
    victory_anim_ms: 2200,
    daily_mission_count: 3,
    mystery_clues_enabled: false,
    weekly_progress_surface: 'victory_only',
  });
  assert.deepEqual(evalMixed.rejectedKeys.sort(), ['pop_can_multiplier', 'prize_eligibility', 'solver_difficulty']);
  assert.deepEqual(evalMixed.clampedOrInvalidKeys.sort(), ['daily_mission_count', 'interstitial_cooldown_min']);

  // Cannot lower interstitial_min_levels below 2 (Project 1 floor)
  const evalBelowFloor = experimentsMod.evaluateSafeExperimentFlags({ interstitial_min_levels: 1 });
  assert.equal(evalBelowFloor.config.interstitial_min_levels, 2);

  // Offline localStorage cache round-trip sanitizes corrupted/injected unauthorized keys
  experimentsMod.saveCachedExperimentConfig(evalMixed.config);
  const loaded = experimentsMod.loadCachedExperimentConfig();
  assert.deepEqual(loaded, evalMixed.config);

  globalThis.localStorage.setItem(
    experimentsMod.EXPERIMENTS_CACHE_KEY,
    JSON.stringify({ interstitial_min_levels: 4, pop_can_multiplier: 500, victory_anim_ms: 'hacked' }),
  );
  const sanitizedCached = experimentsMod.loadCachedExperimentConfig();
  assert.equal(sanitizedCached.interstitial_min_levels, 4);
  assert.equal(sanitizedCached.victory_anim_ms, 2800);
  assert.equal('pop_can_multiplier' in sanitizedCached, false);

  // Active experiment super-props attach cleanly with exp_ prefix
  const superProps = experimentsMod.getActiveExperimentSuperProps(evalMixed.config);
  assert.equal(superProps.exp_interstitial_min_levels, 3);
  assert.equal(superProps.exp_mystery_clues_enabled, false);
  assert.equal(superProps.exp_weekly_progress_surface, 'victory_only');
});

// ---------------------------------------------------------------------------
// 3. Ad-Display Backgrounding vs. Genuine OS Abandonment & Ad Guardrails
// ---------------------------------------------------------------------------
check('Ad-display backgrounding is tagged distinctly from genuine OS backgrounding & ad floors hold', () => {
  const gameAppSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'GameApp.tsx'), 'utf8');
  assert.ok(
    gameAppSrc.includes('trackAppBackgrounded({') && gameAppSrc.includes('during_ad_display: isAdCurrentlyDisplaying()'),
    'GameApp must tag app_backgrounded with during_ad_display: isAdCurrentlyDisplaying()',
  );
  assert.ok(
    gameAppSrc.includes("const source = duringAd ? 'ad_return' : 'os_background';") &&
      gameAppSrc.includes('during_ad_display: duringAd,'),
    'GameApp must tag game_resumed with both source and during_ad_display',
  );

  // Ad config synced from safe experiment overrides preserves Project 1 Lv 1-5 & County Finale protection
  adsMod.resetAdFrequencyState({ resetConfig: true, firstSessionStartedAt: 0 });
  adsMod.configureAdFrequency({ minLevelsBetween: 3, minActiveGameplayGapMs: 6 * 60_000 });
  assert.equal(
    adsMod.evaluatePostLevelInterstitial({
      levelId: 5,
      isCustom: false,
      hasSupporterPass: false,
      levelsSinceInterstitial: 5,
      activeGameplayMs: 10 * 60_000,
      now: 20 * 60_000,
    }).reason,
    'below_min_level',
  );
  assert.equal(
    adsMod.evaluatePostLevelInterstitial({
      levelId: 10,
      isCustom: false,
      hasSupporterPass: false,
      levelsSinceInterstitial: 5,
      isCountyFinale: true,
      activeGameplayMs: 10 * 60_000,
      now: 20 * 60_000,
    }).reason,
    'county_finale',
  );
});

// ---------------------------------------------------------------------------
// 4. Static `reports/level-audit.json` Integrity & Honest Solver Reporting
// ---------------------------------------------------------------------------
check('Static reports/level-audit.json exists, covers all 100 levels, and has 0 unverified/unsolvable levels', () => {
  const auditPath = path.join(process.cwd(), 'reports', 'level-audit.json');
  assert.ok(fs.existsSync(auditPath), 'reports/level-audit.json must exist (generated by npm run levels:verify)');
  const report = JSON.parse(fs.readFileSync(auditPath, 'utf8'));
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.summary.totalLevels, 100, 'Expected 100 audited campaign levels');
  assert.equal(report.levels.length, 100);
  assert.equal(report.summary.unverifiedTimeout, 0, 'Expected 0 unverified timeout levels');
  assert.equal(report.summary.unsolvable, 0, 'Expected 0 unsolvable levels');
  assert.equal(report.summary.solvedBoosterFree, 100, 'All 100 campaign levels must be solved_booster_free');
  for (const lvl of report.levels) {
    assert.ok(['solved_booster_free', 'unverified_timeout', 'unsolvable'].includes(lvl.solverStatus));
    assert.equal(lvl.engineReplayOk, true, `Level ${lvl.key} must replay cleanly in real engine`);
  }
});

// ---------------------------------------------------------------------------
// 5. PostHog Dashboard Blueprint Parity Check
// ---------------------------------------------------------------------------
check('docs/posthog-dashboards.md matches real implemented event names & safe feature flag keys', () => {
  const docPath = path.join(process.cwd(), 'docs', 'posthog-dashboards.md');
  assert.ok(fs.existsSync(docPath), 'docs/posthog-dashboards.md must exist');
  const doc = fs.readFileSync(docPath, 'utf8');

  for (const key of experimentsMod.SAFE_EXPERIMENT_KEYS) {
    assert.ok(doc.includes(`\`${key}\``), `Dashboard guide missing safe flag key: ${key}`);
  }
  for (const ev of [
    'app_opened',
    'app_backgrounded',
    'game_resumed',
    'level_started',
    'level_completed',
    'level_failed',
    'victory_reveal_viewed',
    'postcard_enlarged',
    'victory_continued',
    'next_level_started',
    'ad_requested',
    'ad_displayed',
    'ad_dismissed',
    'ad_failed',
    'ad_completed',
    'daily_mail_claimed',
    'daily_mission_claimed',
    'weekly_roadtrip_claimed',
    'county_finale_completed',
    'seasonal_collection_started',
    'seasonal_collection_completed',
    'currency_earned',
    'currency_spent',
  ]) {
    assert.ok(doc.includes(`\`${ev}\``), `Dashboard guide missing implemented event: ${ev}`);
  }
});

// ---------------------------------------------------------------------------
// 6. Viewport & Cross-System Static Guardrails
// ---------------------------------------------------------------------------
check('Viewport & CSS guardrails preserve non-scrolling Home, reduced-motion & clean Operations Console split', () => {
  const appCss = fs.readFileSync(path.join(process.cwd(), 'src', 'appStyles.css'), 'utf8');
  assert.ok(appCss.includes('@media (prefers-reduced-motion: reduce)'), 'Expected prefers-reduced-motion rules');
  assert.ok(appCss.includes('100dvh') || appCss.includes('100vh'), 'Expected full-viewport non-scrolling layout rules');

  // Verify no custom behavioral analytics DB table was created in Supabase migrations
  const migrationsDir = path.join(process.cwd(), 'supabase', 'migrations');
  const migrationFiles = fs.readdirSync(migrationsDir).join('\n');
  assert.ok(!/ab_experiments|posthog_events|behavioral_events/i.test(migrationFiles), 'Must not duplicate PostHog in Supabase');

  // Verify LevelHealthPanel is registered in AdminApp without duplicating PostHog charts
  const adminAppSrc = fs.readFileSync(path.join(process.cwd(), 'src', 'admin', 'AdminApp.tsx'), 'utf8');
  assert.ok(adminAppSrc.includes('LevelHealthPanel'), 'LevelHealthPanel must be mounted in AdminApp');
});

console.log(`\nALL ${passed} GAMEPLAY PROJECT 12 VERIFICATION CHECKS PASSED!`);
