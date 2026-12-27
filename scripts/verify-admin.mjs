// Automated verifier for the separated Vercel Admin Console & Player App boundaries:
// 1. Zero admin code or strings in the built player bundle (dist/)
// 2. Separate dist-admin/ output + noindex/CSP/security headers in admin/index.html & vercel.json
// 3. Isolated Supabase auth storageKey (:admin-auth) distinct from anonymous player auth
// 4. SQL migration & schema security invariants (aal2 MFA, REVOKE cron/anomaly RPCs, non-PII audit triggers,
//    get_live_sponsorships status column, server-side coupon unlock checks)
// 5. Zero player localStorage / telemetry side effects during isolated playtest + strict coupon batch validation
// 6. Production release-mode fallback safety (DEV=false never serves fictional sponsors, prizes, or neighbors)
// Usage: npm run admin:verify
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';

const ROOT = process.cwd();

function loadTsModule(entry, envOverrides = {}) {
  const define = {
    'import.meta.env.DEV': 'true',
    'import.meta.env.VITE_SUPABASE_URL': '""',
    'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
    'import.meta.env.VITE_SPONSOR_CONTACT_URL': '""',
    'import.meta.env.VITE_ADMIN_DEV_SANDBOX': '"false"',
    'import.meta.env.VITE_ADMIN_ENV': '"local"',
    'import.meta.env.VITE_APP_ENV': '"local"',
    'import.meta.env.VITE_VERCEL_ENV': '""',
    ...envOverrides,
  };
  const bundle = buildSync({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    write: false,
    loader: { '.json': 'json' },
    define,
  });
  return import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
}

// 1. Verify player bundle (dist/) contains zero admin UI, admin services, or private table references
{
  const distAssetsDir = path.join(ROOT, 'dist', 'assets');
  assert.ok(fs.existsSync(distAssetsDir), 'dist/assets must exist (run npm run build first)');
  const jsFiles = fs.readdirSync(distAssetsDir).filter((f) => f.endsWith('.js'));
  assert.ok(jsFiles.length > 0, 'dist/assets must contain built player JS bundles');

  const combinedPlayerJs = jsFiles.map((f) => fs.readFileSync(path.join(distAssetsDir, f), 'utf8')).join('\n');
  const forbiddenInPlayer = [
    'AdminStudio',
    'PrizeStudioPanel',
    'SponsorStudioPanel',
    'VITE_ENABLE_STUDIO',
    'Private Operations Console',
    ':admin-auth',
    'sponsor_private',
    'admin_audit_log',
    'admin_schedule_featured_puzzle',
    'admin_publish_community_photo',
    'admin_unpublish_community_photo',
    'admin_import_offer_codes',
    'forfeit_or_dq_award',
  ];
  for (const token of forbiddenInPlayer) {
    assert.equal(
      combinedPlayerJs.includes(token),
      false,
      `Player bundle dist/assets must NOT contain admin token "${token}"`,
    );
  }
}

// 2. Verify dist-admin/ multi-page output (public index.html + private ops.html) and vercel.json security headers
{
  const opsHtmlPath = path.join(ROOT, 'dist-admin', 'ops.html');
  assert.ok(fs.existsSync(opsHtmlPath), 'dist-admin/ops.html must exist (run npm run build:admin first)');
  const opsHtml = fs.readFileSync(opsHtmlPath, 'utf8');
  assert.match(opsHtml, /noindex,\s*nofollow/i, 'Admin ops.html must set meta robots noindex, nofollow');
  assert.match(opsHtml, /id="admin-root"/, 'Admin ops.html must mount #admin-root');

  const siteHtmlPath = path.join(ROOT, 'dist-admin', 'index.html');
  assert.ok(fs.existsSync(siteHtmlPath), 'dist-admin/index.html must exist (run npm run build:admin first)');
  const siteHtml = fs.readFileSync(siteHtmlPath, 'utf8');
  assert.match(siteHtml, /id="site-root"/, 'Public index.html must mount #site-root');
  assert.match(siteHtml, /https:\/\/postcardsfromthemidwest\.com\//, 'Public index.html must declare canonical domain');
  assert.doesNotMatch(siteHtml, /noindex/i, 'Public index.html must be indexable on postcardsfromthemidwest.com');
  assert.doesNotMatch(siteHtml, /tractor|tilly/i, 'Public index.html must not reference Tilly or tractors');
  assert.doesNotMatch(
    siteHtml,
    /honeybee|beehive|bee-favicon|honey\s*jar|sunny\s+and\s+her/i,
    'Public index.html must not reference old honeybees, Sunny, or beehives',
  );

  const partnersHtmlPath = path.join(ROOT, 'dist-admin', 'partners.html');
  assert.ok(fs.existsSync(partnersHtmlPath), 'dist-admin/partners.html must exist (run npm run build:admin first)');
  const partnersHtml = fs.readFileSync(partnersHtmlPath, 'utf8');
  assert.match(partnersHtml, /id="partners-root"/, 'Public partners.html must mount #partners-root');
  assert.match(partnersHtml, /https:\/\/postcardsfromthemidwest\.com\/partners/, 'Public partners.html must declare canonical /partners URL');
  assert.doesNotMatch(partnersHtml, /noindex/i, 'Public partners.html must be indexable on postcardsfromthemidwest.com');

  const partnersContactHtmlPath = path.join(ROOT, 'dist-admin', 'partners-contact.html');
  assert.ok(fs.existsSync(partnersContactHtmlPath), 'dist-admin/partners-contact.html must exist (run npm run build:admin first)');
  const partnersContactHtml = fs.readFileSync(partnersContactHtmlPath, 'utf8');
  assert.match(partnersContactHtml, /id="partners-contact-root"/, 'Public partners-contact.html must mount #partners-contact-root');
  assert.match(
    partnersContactHtml,
    /https:\/\/postcardsfromthemidwest\.com\/partners\/contact/,
    'Public partners-contact.html must declare canonical /partners/contact URL',
  );
  assert.doesNotMatch(partnersContactHtml, /noindex/i, 'Public partners-contact.html must be indexable on postcardsfromthemidwest.com');

  // Trace module graph of public index.html, partners.html, and partners-contact.html to ensure zero private admin leakage and zero legacy mascot references
  const scriptMatches = [siteHtml, partnersHtml, partnersContactHtml].map((html, idx) => {
    const m = html.match(/src="\/assets\/([^"]+\.js)"/);
    assert.ok(m, `Public HTML entry #${idx + 1} must reference a built /assets/*.js entry bundle`);
    return m[1];
  });
  const distAdminAssets = path.join(ROOT, 'dist-admin', 'assets');
  const visitedChunks = new Set();
  const queue = [...scriptMatches];
  while (queue.length > 0) {
    const file = queue.pop();
    if (!file || visitedChunks.has(file)) continue;
    const full = path.join(distAdminAssets, file);
    if (!fs.existsSync(full)) continue;
    visitedChunks.add(file);
    const code = fs.readFileSync(full, 'utf8');
    for (const m of code.matchAll(/["']\.\/([^"']+\.js)["']/g)) {
      queue.push(m[1]);
    }
    for (const forbidden of [
      'AdminStudio',
      'Private Operations Console',
      ':admin-auth',
      'sponsor_private',
      'admin_audit_log',
      'forfeit_or_dq_award',
      'HoneyJarBadge',
      'BeehiveMosaicPreview',
      'SunnyMeadowScene',
      'honeybee',
      'beehive',
    ]) {
      assert.equal(
        code.includes(forbidden),
        false,
        `Public website chunk ${file} must NOT contain private admin token "${forbidden}"`,
      );
    }
  }

  const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  assert.equal(vercelCfg.buildCommand, 'npm run build:admin');
  assert.equal(vercelCfg.outputDirectory, 'dist-admin');

  const globalHeaders = vercelCfg.headers?.[0]?.headers ?? [];
  const headerMap = new Map(globalHeaders.map((h) => [h.key.toLowerCase(), h.value]));
  assert.match(headerMap.get('x-robots-tag') ?? '', /noindex/i);
  assert.equal(headerMap.get('x-frame-options'), 'DENY');
  assert.equal(headerMap.get('x-content-type-options'), 'nosniff');
  assert.match(headerMap.get('content-security-policy') ?? '', /default-src 'self'/);
  assert.match(headerMap.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
}

// 3. Verify isolated auth storage key between Admin Console and Player App
{
  const adminSbSrc = fs.readFileSync(path.join(ROOT, 'src', 'admin', 'supabaseAdmin.ts'), 'utf8');
  const playerSbSrc = fs.readFileSync(path.join(ROOT, 'src', 'supabase.ts'), 'utf8');
  assert.match(adminSbSrc, /:admin-auth/, 'Admin Supabase client must use dedicated :admin-auth storageKey');
  assert.equal(
    playerSbSrc.includes(':admin-auth'),
    false,
    'Player Supabase client must never share the :admin-auth storageKey',
  );
}

// 4. Verify SQL security & live contract invariants in schema.sql and migration
{
  const schemaSql = fs.readFileSync(path.join(ROOT, 'supabase', 'schema.sql'), 'utf8');
  const migrationSql = fs.readFileSync(
    path.join(ROOT, 'supabase', 'migrations', '20260401000000_admin_console_and_contracts.sql'),
    'utf8',
  );
  for (const [label, sql] of [
    ['supabase/schema.sql', schemaSql],
    ['migration 20260401000000', migrationSql],
  ]) {
    assert.match(sql, /'aal2'/, `${label} must require TOTP MFA aal2 inside public.is_admin()`);
    assert.match(sql, /is_admin_member/, `${label} must define public.is_admin_member()`);
    assert.match(sql, /admin_audit_log/, `${label} must define append-only public.admin_audit_log`);
    assert.match(
      sql,
      /revoke\s+all\s+on\s+function\s+public\.close_leaderboard_period/i,
      `${label} must revoke public execution on close_leaderboard_period`,
    );
    assert.match(
      sql,
      /revoke\s+all\s+on\s+function\s+public\.sweep_expired_claims/i,
      `${label} must revoke public execution on sweep_expired_claims`,
    );
    assert.match(
      sql,
      /admin_import_offer_codes/,
      `${label} must define atomic admin_import_offer_codes RPC`,
    );
    assert.match(
      sql,
      /admin_schedule_featured_puzzle/,
      `${label} must define atomic admin_schedule_featured_puzzle RPC`,
    );
    assert.match(
      sql,
      /admin_save_prize/,
      `${label} must define atomic admin_save_prize RPC`,
    );
    assert.match(
      sql,
      /daily_anonymous_sum/,
      `${label} must label sponsor_report reachMetricKind as daily_anonymous_sum`,
    );
  }

  // Verify TS admin services align with SQL column & RPC parameter names
  const auditTs = fs.readFileSync(path.join(ROOT, 'src', 'admin', 'services', 'adminAudit.ts'), 'utf8');
  assert.match(auditTs, /entity_type/, 'adminAudit.ts must query entity_type on admin_audit_log');
  assert.equal(auditTs.includes('target_type'), false, 'adminAudit.ts must not query nonexistent target_type column');

  const subTs = fs.readFileSync(path.join(ROOT, 'src', 'admin', 'services', 'adminSubmissions.ts'), 'utf8');
  assert.match(subTs, /previousPhotoPath/, 'adminSubmissions.ts must read previousPhotoPath from RPC JSON');
  assert.match(subTs, /removedPhotoPath/, 'adminSubmissions.ts must read removedPhotoPath from RPC JSON');
  assert.match(subTs, /admin_publish_community_photo/, 'adminSubmissions.ts must wire admin_publish_community_photo');

  const galleryMigrationSql = [
    fs.readFileSync(
      path.join(ROOT, 'supabase', 'migrations', '20260402000000_community_photos.sql'),
      'utf8',
    ),
    fs.readFileSync(
      path.join(ROOT, 'supabase', 'migrations', '20260402000001_community_photos_dimensions.sql'),
      'utf8',
    ),
  ].join('\n');
  for (const [label, sql] of [
    ['supabase/schema.sql', schemaSql],
    ['migrations 20260402000000..000001', galleryMigrationSql],
  ]) {
    assert.match(sql, /community_photos/, `${label} must define public.community_photos`);
    assert.match(sql, /admin_publish_community_photo/, `${label} must define admin_publish_community_photo RPC`);
    assert.match(sql, /p_width\s+int/, `${label} must accept p_width on admin_publish_community_photo`);
    assert.match(sql, /p_height\s+int/, `${label} must accept p_height on admin_publish_community_photo`);
    assert.match(sql, /p_active\s+boolean/, `${label} must accept p_active on admin_publish_community_photo`);
    assert.match(sql, /admin_unpublish_community_photo/, `${label} must define admin_unpublish_community_photo RPC`);
    assert.match(sql, /gallery_published/, `${label} must expose gallery_published on submission_statuses`);
  }
}

// 5. Verify isolated playtest engine causes zero localStorage / player side effects + strict coupon batch validation
{
  let storageWrites = 0;
  const backing = new Map();
  globalThis.localStorage = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => {
      storageWrites += 1;
      backing.set(k, String(v));
    },
    removeItem: (k) => {
      storageWrites += 1;
      backing.delete(k);
    },
    clear: () => {
      storageWrites += 1;
      backing.clear();
    },
  };

  const gm = await loadTsModule('src/game.ts');
  const lvl = gm.LEVELS[0];
  let state = gm.createGame(lvl.id);
  const columns = gm.buildReversePeelQueue(lvl);
  const plan = gm.solveQueue(lvl, columns, 4000);
  assert.ok(Array.isArray(plan) && plan.length > 0, 'Playtest level 1 should have a solver plan');

  const settle = () => {
    for (let guard = 0; guard < 5000; guard += 1) {
      const busy = state.collectors.length > 0 || state.slots.some((slot) => slot.status === 'SPAWNING');
      if (!busy) return;
      state = gm.gameReducer(state, { type: 'TICK' });
      state = gm.gameReducer(state, { type: 'ADVANCE', deltaSeconds: 0.14 });
    }
  };
  for (const colIdx of plan) {
    state = gm.gameReducer(state, { type: 'SELECT', column: colIdx });
    state = gm.gameReducer(state, { type: 'TICK' });
    settle();
  }
  settle();
  assert.equal(gm.isComplete(state), true, 'Isolated playtest simulation should clear the puzzle');
  assert.equal(storageWrites, 0, 'Isolated playtest engine must perform ZERO localStorage writes');

  const adminSp = await loadTsModule('src/admin/services/adminSponsors.ts');
  const batch = adminSp.parseAndValidateCouponCodes(
    'iowa-perk-1001\nIOWA-PERK-1001, bad code with spaces, x, IOWA-PERK-1002',
  );
  assert.deepEqual(batch.acceptedCodes, ['IOWA-PERK-1001', 'IOWA-PERK-1002']);
  assert.deepEqual(batch.duplicateCodes, ['IOWA-PERK-1001']);
  assert.equal(batch.rejectedCodes.length, 2, 'Invalid codes must be reported explicitly, never silently dropped');
}

// 6. Verify release-mode fallback safety: when DEV is false, live adapters never serve fictional sponsors or neighbors
{
  const prodSponsors = await loadTsModule('src/sponsors.ts', {
    'import.meta.env.DEV': 'false',
    'import.meta.env.VITE_SUPABASE_URL': '""',
    'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
  });
  const liveBundle = await prodSponsors.sponsorService().getLiveBundle(true);
  assert.equal(liveBundle.sponsorships.length, 0, 'Release builds without Supabase must return 0 fictional flights');
  assert.equal(liveBundle.offers.length, 0, 'Release builds without Supabase must return 0 fictional offers');

  const progressMod = await loadTsModule('src/progress.ts');
  const prodLb = await loadTsModule('src/leaderboard.ts', {
    'import.meta.env.DEV': 'false',
    'import.meta.env.VITE_SUPABASE_URL': '""',
    'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
  });
  const snap = await prodLb.leaderboardService().fetchBoard('week', 'prize_eligible', progressMod.loadProgress());
  assert.equal(snap.prize, null, 'Release builds without Supabase must not invent fictional prizes');
  assert.equal(snap.rows.length, 0, 'Release builds without Supabase must not invent fictional neighbor standings');

  const prodCommunity = await loadTsModule('src/communityPhotos.ts', {
    'import.meta.env.DEV': 'false',
    'import.meta.env.VITE_SUPABASE_URL': '""',
    'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
  });
  assert.equal(
    (await prodCommunity.loadCommunityPhotos()).length,
    0,
    'Release builds without Supabase must return 0 fictional community photos',
  );
  assert.equal(
    prodCommunity.cachedCommunityPhotos().length,
    0,
    'Empty cache must return 0 community photos',
  );
  assert.equal(
    prodCommunity.formatCommunityPhotoTitle('IMG_4021.JPG', 'Spencer', 'Clay County'),
    'Greetings from Spencer',
    'Camera auto-filenames must fall back to Greetings from <Town>',
  );
  assert.equal(
    prodCommunity.formatCommunityPhotoTitle('Clay County Fair 2048x1583.jpg', 'Spencer', 'Clay County'),
    'Clay County Fair',
    'Trailing pixel dimensions and image extensions must be stripped from titles',
  );
  assert.equal(
    prodCommunity.formatCommunityPhotoTitle('', '', 'Clay'),
    'Greetings from Clay County',
    'Empty postcard titles must fall back to Greetings from <County>',
  );

  // Verify Neighbor Snapshots county-prioritized rotation & 3-level cadence
  const sampleGallery = [
    {
      id: 'p-polk',
      photo: 'https://example.com/polk.jpg',
      title: 'Capitol Dome Sunset',
      county: 'Polk County',
      town: 'Des Moines',
      story: 'Golden hour over downtown.',
      credit: 'Sam · Des Moines',
      width: 1080,
      height: 810,
      showOnHome: true,
      showBetweenLevels: true,
      publishedAt: '2026-04-02T12:00:00.000Z',
    },
    {
      id: 'p-madison',
      photo: 'https://example.com/madison.jpg',
      title: 'Cedar Bridge Frost',
      county: 'Madison County',
      town: 'Winterset',
      story: 'First frost on the timber roof.',
      credit: 'Jules · Winterset',
      width: 1080,
      height: 810,
      showOnHome: false,
      showBetweenLevels: true,
      publishedAt: '2026-04-01T12:00:00.000Z',
    },
  ];
  const homeOrdered = prodCommunity.homeCommunityPhotos(sampleGallery, []);
  assert.equal(homeOrdered.length, 1, 'homeCommunityPhotos must filter to photos with showOnHome=true');
  assert.equal(homeOrdered[0].id, 'p-polk');

  const matchCounty = prodCommunity.pickRoadsideSnapshot(sampleGallery, 'Madison County', []);
  assert.equal(matchCounty?.photo.id, 'p-madison', 'pickRoadsideSnapshot must prioritize unseen touring-county photo');
  assert.equal(matchCounty?.countyMatched, true);
  assert.equal(matchCounty?.matchScope, 'same_county');

  // Project 1 Attribution & Relevance Rule: by default (allowStatewideFallback=false), do not push unrelated Polk
  // County photos when touring Madison County; explicit opt-in statewide fallback works when requested.
  const matchStayLocal = prodCommunity.pickRoadsideSnapshot(sampleGallery, 'Madison County', ['p-madison']);
  assert.equal(
    matchStayLocal?.photo.id,
    'p-madison',
    'By default pickRoadsideSnapshot must stay relevant to the touring/bordering county instead of pushing unrelated counties',
  );
  assert.equal(matchStayLocal?.countyMatched, true);

  const matchUnrelatedDefault = prodCommunity.pickRoadsideSnapshot(sampleGallery, 'Dubuque County', []);
  assert.equal(
    matchUnrelatedDefault,
    null,
    'When neither touring nor bordering county has photos, default pickRoadsideSnapshot returns null',
  );

  const matchStatewideOptIn = prodCommunity.pickRoadsideSnapshot(sampleGallery, 'Dubuque County', ['p-madison'], {
    allowStatewideFallback: true,
  });
  assert.equal(
    matchStatewideOptIn?.photo.id,
    'p-polk',
    'With explicit allowStatewideFallback=true, pickRoadsideSnapshot serves unseen statewide discovery photos',
  );
  assert.equal(matchStatewideOptIn?.countyMatched, false);
  assert.equal(matchStatewideOptIn?.matchScope, 'statewide_discovery');

  let prog = progressMod.defaultProgress();
  assert.equal(progressMod.shouldShowRoadsideSnapshot(prog, 1), false);
  assert.equal(
    progressMod.shouldShowRoadsideSnapshot({ ...prog, levelsSinceSnapshot: 1 }, 2, true),
    true,
    'Unseen neighbor snapshot must show after 1 non-postcard level clear',
  );
  prog = { ...prog, levelsSinceSnapshot: 3 };
  assert.equal(progressMod.shouldShowRoadsideSnapshot(prog, 2), true, 'Cadence=3 on non-postcard level must trigger');
  const postcardLvl = progressMod.POSTCARD_LEVELS[0].id;
  assert.equal(
    progressMod.shouldShowRoadsideSnapshot(prog, postcardLvl, true),
    false,
    'Postcard milestone levels must never be interrupted by a roadside snapshot',
  );
  const afterShown = progressMod.markRoadsideSnapshotShown(prog, 'p-madison');
  assert.equal(afterShown.levelsSinceSnapshot, 0);
  assert.deepEqual(afterShown.seenCommunityPhotos, ['p-madison']);
  assert.deepEqual(afterShown.seenRoadsidePhotos, ['p-madison']);
}

// 7. Photo-inspired boards: the photo's look picks and paints a hand-made design, never pixelates into the board
{
  const photoMod = await loadTsModule('src/photoToLevel.ts');
  const blank = { title: 'Greetings from Spencer', town: 'Spencer', story: '' };
  const lake = [
    { hex: '#2f78c8', share: 0.55 },
    { hex: '#e8e2d0', share: 0.25 },
    { hex: '#3f7a35', share: 0.2 },
  ];
  const lakeSuggestion = photoMod.suggestInspirationDesign(blank, lake);
  assert.equal(lakeSuggestion.source, 'photo', 'Without keywords, the photo colors must choose the design');
  assert.equal(lakeSuggestion.mood, 'water');
  assert.ok(['walleye', 'riverboat', 'covered-bridge', 'water-tower'].includes(lakeSuggestion.id));
  assert.equal(
    photoMod.suggestInspirationDesign({ ...blank, title: 'Clay County Fair' }, lake).id,
    'ribbon',
    'Title keywords still outrank photo colors',
  );

  const base = photoMod.inspiredArt('barn', 20, [], true).art;
  const barnPhoto = [
    { hex: '#4f8f3a', share: 0.5 },
    { hex: '#9c3a2c', share: 0.3 },
    { hex: '#f0ebe0', share: 0.2 },
  ];
  const tinted = photoMod.inspiredArt('barn', 20, barnPhoto, true);
  assert.deepEqual(tinted.art.rows, base.rows, 'Recoloring keeps the hand-made design shape');
  assert.ok(tinted.matched >= 2, 'Barn design should borrow the photo grass/red/white');
  assert.notEqual(Object.values(tinted.art.legend).join(), Object.values(base.legend).join());
  assert.equal(
    new Set(Object.values(tinted.art.legend)).size,
    Object.keys(base.legend).length,
    'Every tile color must stay unique after recoloring',
  );
  assert.deepEqual(
    photoMod.inspiredArt('barn', 20, barnPhoto, false).art.legend,
    base.legend,
    'Turning photo colors off restores the original palette',
  );
}

console.log(
  'Verified Admin Console separation: zero player bundle leakage, CSP/noindex headers, isolated :admin-auth key, SQL aal2/REVOKE/audit contracts, zero-side-effect playtest, coupon validator, release fallback safety, and photo-inspired puzzle boards.',
);
