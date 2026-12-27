import assert from 'node:assert/strict';
import {
  META_KEY,
  STORAGE_PREFIX,
  dismissHomeWelcomeIfPresent,
  launchBrowser,
  readStorageJson,
  saveScreenshot,
  startViteServer,
  tapElement,
} from './helpers.mjs';

const AUTH_STORAGE_KEY = `${STORAGE_PREFIX}:auth`;
const FEATURED_CACHE_KEY = `${STORAGE_PREFIX}:featured-cache:v1`;
const COMMUNITY_CACHE_KEY = `${STORAGE_PREFIX}:community-photos-cache:v1`;

function parseSupabaseUserId(authStorageValue) {
  if (!authStorageValue) return null;
  if (typeof authStorageValue === 'string') {
    try {
      const parsed = JSON.parse(authStorageValue);
      return parsed?.user?.id ?? parsed?.currentSession?.user?.id ?? null;
    } catch {
      return null;
    }
  }
  return authStorageValue?.user?.id ?? authStorageValue?.currentSession?.user?.id ?? null;
}

export async function runPhase2AuthAudit({ mode = 'dev', baselineReportOnly = false } = {}) {
  const server = await startViteServer({ mode });
  const browser = await launchBrowser();

  try {
    console.log(
      `\nPhase 2 Auth & Supabase Reconciliation E2E [${mode === 'dev' ? 'Dev StrictMode' : 'Production Preview'}]${baselineReportOnly ? ' (baseline observation)' : ''} @ ${server.url}`,
    );
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    const pageErrors = [];
    const signupRequests = [];
    const signupResponses = [];
    const supabaseRestCalls = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('/auth/v1/signup') && req.method() === 'POST') {
        signupRequests.push({
          ts: Date.now(),
          url,
          method: req.method(),
        });
      }
    });
    page.on('response', async (res) => {
      const url = res.url();
      if (url.includes('/auth/v1/signup') && res.request().method() === 'POST') {
        let userId = null;
        try {
          const body = await res.json();
          userId = body?.user?.id ?? null;
        } catch {
          // Ignore non-JSON bodies
        }
        signupResponses.push({ status: res.status(), userId });
      }
      if (
        url.includes('seasonal_collections') ||
        url.includes('player_notification_prefs') ||
        url.includes('list_my_meta_reward_claims') ||
        url.includes('claim_meta_reward') ||
        url.includes('featured_puzzles') ||
        url.includes('community_photos')
      ) {
        supabaseRestCalls.push({
          status: res.status(),
          url,
        });
      }
    });

    // 1. Fresh clean session in StrictMode
    await page.goto(server.url, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => window.localStorage.clear());
    await page.reload({ waitUntil: 'domcontentloaded' });

    await dismissHomeWelcomeIfPresent(page, 4000);
    // Allow mount effects (referrals, featured, community, seasonal, meta claims) to settle
    await page.waitForTimeout(3500);

    const authAfterMount = await readStorageJson(page, AUTH_STORAGE_KEY);
    const initialUserId = parseSupabaseUserId(authAfterMount);

    // 2. Switch across tabs (Shop, Ranks, Map, Home) & open Daily Mail to exercise remounts/fetches
    for (const navSelector of ['.nav-shop', '.nav-ranks', '.nav-postcards', '.nav-home']) {
      const btn = page.locator(`.bottom-nav .nav-item:has(${navSelector})`);
      if ((await btn.count()) > 0) {
        await tapElement(page, btn, 5000);
        await page.waitForTimeout(600);
      }
    }

    const mailBtn = page.locator('.daily-mail-pin');
    if ((await mailBtn.count()) > 0 && (await mailBtn.first().isVisible())) {
      await tapElement(page, mailBtn.first(), 5000);
      await page.waitForTimeout(600);
      const claimBtn = page.locator('.dm-claim-cta');
      if ((await claimBtn.count()) > 0 && (await claimBtn.first().isVisible()) && (await claimBtn.first().isEnabled())) {
        await tapElement(page, claimBtn.first(), 4000);
        await page.waitForTimeout(900);
      }
      const closeMail = page.locator('.dm-close-btn, .sheet-close').first();
      if ((await closeMail.count()) > 0 && (await closeMail.isVisible())) {
        await tapElement(page, closeMail, 4000);
      }
    }

    // 3. Reload page to verify existing session reuse & identical anonymous user.id
    await page.reload({ waitUntil: 'domcontentloaded' });
    await dismissHomeWelcomeIfPresent(page, 2000);
    await page.waitForTimeout(2500);

    const authAfterReload = await readStorageJson(page, AUTH_STORAGE_KEY);
    const reloadUserId = parseSupabaseUserId(authAfterReload);
    const metaState = await readStorageJson(page, META_KEY);
    const featuredCache = await readStorageJson(page, FEATURED_CACHE_KEY);
    const communityCache = await readStorageJson(page, COMMUNITY_CACHE_KEY);

    await saveScreenshot(page, baselineReportOnly ? 'phase2-before-auth.png' : 'phase2-after-auth.png');

    const summary = {
      signupRequestCount: signupRequests.length,
      signupUserIds: signupResponses.map((r) => r.userId).filter(Boolean),
      initialUserId,
      reloadUserId,
      pageErrors,
      restCalls: supabaseRestCalls.map((c) => `${c.status} ${c.url.split('?')[0].split('/rest/v1/')[1] ?? c.url}`),
      featuredSelectColumns:
        [...supabaseRestCalls].reverse().find((c) => c.url.includes('featured_puzzles') && c.status === 200)?.url ??
        supabaseRestCalls.find((c) => c.url.includes('featured_puzzles'))?.url ??
        null,
      communitySelectColumns:
        [...supabaseRestCalls].reverse().find((c) => c.url.includes('community_photos') && c.status === 200)?.url ??
        supabaseRestCalls.find((c) => c.url.includes('community_photos'))?.url ??
        null,
      featuredCacheCount: Array.isArray(featuredCache?.items) ? featuredCache.items.length : 0,
      communityCacheCount: Array.isArray(communityCache?.items) ? communityCache.items.length : 0,
      metaClaimedKeys: metaState?.claimedRewardKeys ?? [],
      metaServerConfirmedKeys: metaState?.serverConfirmedClaimKeys ?? undefined,
    };

    console.log('  [OBSERVE] Auth & REST summary:', JSON.stringify(summary, null, 2));

    if (!baselineReportOnly) {
      assert.equal(pageErrors.length, 0, `Unexpected uncaught page errors: ${pageErrors.join('; ')}`);
      assert.ok(
        signupRequests.length <= 1,
        `Expected at most 1 POST /auth/v1/signup on clean StrictMode session, saw ${signupRequests.length} (${JSON.stringify(signupResponses)})`,
      );
      if (initialUserId) {
        assert.equal(
          reloadUserId,
          initialUserId,
          `Anonymous user.id must persist identically across reloads (${initialUserId} vs ${reloadUserId})`,
        );
      }
      // Verify fallback queries for featured_puzzles / community_photos never drop thanks_count when unapplied migrations 400
      const featuredFallbackCalls = supabaseRestCalls.filter((c) => c.url.includes('featured_puzzles'));
      if (featuredFallbackCalls.length > 1) {
        const lastCall = featuredFallbackCalls[featuredFallbackCalls.length - 1];
        assert.ok(
          lastCall.url.includes('thanks_count'),
          `featured_puzzles fallback query stripped thanks_count: ${lastCall.url}`,
        );
      }
      const communityFallbackCalls = supabaseRestCalls.filter((c) => c.url.includes('community_photos'));
      if (communityFallbackCalls.length > 1) {
        const lastCall = communityFallbackCalls[communityFallbackCalls.length - 1];
        assert.ok(
          lastCall.url.includes('thanks_count'),
          `community_photos fallback query stripped thanks_count: ${lastCall.url}`,
        );
      }
      // Verify local vs server-confirmed meta claim separation exists
      assert.ok(
        Array.isArray(metaState?.serverConfirmedClaimKeys),
        'MetaProgressionState must distinguish serverConfirmedClaimKeys from local claimedRewardKeys',
      );
      assert.ok(
        Array.isArray(metaState?.claimedRewardKeys) && metaState.claimedRewardKeys.length >= 1,
        'Day 1 Daily Mail claim should be recorded locally in claimedRewardKeys',
      );
      const sawClaimRpcFailure = supabaseRestCalls.some(
        (c) => c.url.includes('claim_meta_reward') && c.status >= 400,
      );
      if (sawClaimRpcFailure) {
        assert.equal(
          metaState.serverConfirmedClaimKeys.length,
          0,
          'Unconfirmed claim_meta_reward 404 must NOT mark local claims as serverConfirmedClaimKeys',
        );
      }
      console.log('  [PASS] Phase 2 Auth & Supabase reconciliation checks passed');
    }

    await context.close();
    return summary;
  } finally {
    await browser.close();
    await server.close();
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('phase2-auth.mjs')) {
  const baseline = process.argv.includes('--baseline');
  const modeArg = process.argv.find((a) => a.startsWith('--mode='));
  const mode = modeArg ? modeArg.split('=')[1] : 'dev';
  runPhase2AuthAudit({ mode, baselineReportOnly: baseline }).catch((err) => {
    console.error('Phase 2 Auth E2E audit failed:', err);
    process.exitCode = 1;
  });
}
