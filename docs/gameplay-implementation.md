# Gameplay Implementation Master Spec — Postcards from the Midwest

This document is the persistent source of truth for the 12-project gameplay polish, retention, mechanic, and live-ops roadmap for **Postcards from the Midwest (Iowa Edition)**. Every subsequent gameplay project MUST read this spec first and honor every locked architectural rule below.

---

## Core Product & Aesthetic Guardrails

- **Visual Identity:** Preserve the warm cream, weathered wood, gingham picnic basket, classic red-and-blue airmail postcard frame, clay/illustrated raccoon mascot, and non-scrolling Home silhouette.
- **No Fabricated Content:** Never invent fake Iowa historical facts, fake player statistics, or fake community contributors. When a hand-verified clue or story is absent, use truthful county/stop metadata.
- **Backwards-Compatible Saves:** Never rename existing `localStorage` keys (`postcards-from-the-midwest:*`, legacy `postcards-from-iowa:*`) or invalidate existing level IDs and player progress. New persistence uses strictly additive keys or optional fields.
- **Scoring & Fair Play Separation:** Do not alter `src/xp.ts` competitive reward math, Pop Can formulas, or core puzzle solvability. Zero pay-to-win mechanics; Pop Cans can never be bought or granted by meta-progression loops.
- **Sponsorship Alignment:** Stay strictly aligned with `src/sponsorshipConfig.ts` (`AD_DENSITY_RULES`): maximum 1 presenting sponsor per screen, zero sponsor logos during active puzzle gameplay, zero sponsor overlays stamped over neighbor photographs, and zero sponsor logos on exported/shareable postcards.

---

## Locked Architectural Rules (Projects 1–12)

### 1. Victory & Reward Commit Rule (Project 1)
- Level completion, stars, Coins, Pop Cans, Sweet Corn, county milestones, and unlocks **MUST commit atomically and idempotently BEFORE the Victory animation starts**.
- Closing, backgrounding, or force-quitting the app mid-animation preserves 100% of earned rewards immediately in `localStorage`.
- Reopening the app, re-entering Victory, or opening/closing interactive postcard overlays (enlarge, flip, favorite, share) **MUST NEVER** double-award Coins, Pop Cans, Sweet Corn, stars, or replay counters.
- Implemented via `src/victoryCommit.ts` with a persistent additive idempotency ring buffer (`${STORAGE_PREFIX}:committed-victories:v1`).

### 2. Ad Sequencing & Frequency Caps Rule (Project 1)
- **Never Between Final Tile & Reveal:** Forced interstitials MUST NEVER play between the final tile collection and the postcard reveal. Eligibility is evaluated **strictly after** the player deliberately taps `Continue` on the Victory screen.
- **No Stacked Interruptions:** A forced interstitial and an automatic between-level community postcard (`roadsideSnapshot`) MUST NEVER stack between the same two levels.
- **Hardened Configurable Defaults (`src/ads.ts`, persisted in `${STORAGE_PREFIX}:ad-frequency:v1`):**
  - **Levels 1–5:** Zero forced interstitials (`minLevel = 6`).
  - **First-Session Grace:** Zero forced interstitials during the first **5 minutes** (`300,000 ms`) of a brand-new player's first session.
  - **Dual Cooldown:** Require **BOTH** at least **2 completed levels** (`minLevelsBetween = 2`) **AND** at least **5 minutes** (`300,000 ms`) of active foreground gameplay since the last forced interstitial.
  - **Rolling Hourly Cap:** Configurable maximum forced interstitials per rolling 60-minute window (default **`4`**).
  - **Protected Moments (Zero Forced Interstitials):**
    1. Immediately after failing a level.
    2. Within the grace window (`120,000 ms`) after a player-initiated rewarded ad.
    3. Within the grace window (`60,000 ms`) after returning from OS backgrounding (distinguished from ad-return backgrounding).
    4. Interrupting a County Finale (step 10 / final stop of a county) celebration.
- **Fail-Open & Zero Delayed Popups:** If an interstitial is not ready or fails to load within the crisp fail-open timeout (`1,200 ms`), advance to the next level immediately. Every transition carries a monotonic token (`transitionToken`) invalidated when the next level starts or the player navigates Home so a late-loading ad **NEVER** pops up over active gameplay.
- **Entitlement Preservation:** Existing Clean Water Pass / Supporter Pass (`shouldSuppressForcedAds`) suppresses all forced ads (interstitials + gameplay banner).

### 3. Effects Hierarchy Rule (Project 1 & Project 3)
Maintain clean visual clarity even at peak raccoon activity on lower-powered mobile devices:
1. **Individual tile pickup:** Very subtle (micro pop, tiny pooled puff, rate-limited audio).
2. **25% board clear:** Minimal (light sparkle).
3. **Holding-slot warnings & 50%/75% milestones:** Subtle (amber border/gentle pulse, lightweight cue; never aggressive flashing red while board is still recovering).
4. **Numbered-piece selection & full color clear:** Moderate (tactile compression/lift, satisfying color-clear accent).
5. **Final Harvest (Project 4):** Strong (deterministic accelerated sweep once zero decisions remain).
6. **Postcard Reveal (Project 1):** Maximum (centerpiece progressive postcard frame, county postmark stamp, sequential stars & reward tally).
- All animations must respect `prefers-reduced-motion` and independent Settings toggles (Sound, Particles & Visual Effects, Vibration / Haptics in Project 3).

### 4. Competitive Timing Rule (Project 4)
- **Preserve Real Player Decision Time:** Never replace competitive clear timing with pure move-count or simulation-tick timing that erases fast vs. slow human decision-making.
- **Normalize Playback Speed:** Competitive time = `real player decision time + normalized 1x simulation/animation time`. Switching `1x`/`2x` visual playback or triggering `Final Harvest` MUST NEVER confer a competitive timing advantage.
- **Exclusions:** Pause modals, OS backgrounding, ad display, and victory animations are strictly excluded from competitive time.
- **Server Parity & Versioning:** Client timer and server replay/score verification stay in strict parity; if comparability with historical leaderboard entries changes, add an additive `timing_version` field rather than silently mixing incompatible times.

### 5. Puzzle Resume Anti-Rollback Rule (Project 4)
- Persist a compact, validated mid-level resume checkpoint **immediately after every committed piece tap** (and booster/rescue commit).
- Force-quitting or killing the app after a mistake MUST NEVER roll back a committed move or reset competitive clock accounting.
- Corrupted or schema-mismatched checkpoints fail safe and clear cleanly without crashing.

### 6. New Mechanic Verification Rules (Projects 6, 7, 8)
- **Mystery Baskets (Project 6):** Must pass **human-information solvability verification** (distinct from an omniscient solver). Levels MUST NOT require an unavoidable blind guess between indistinguishable hidden pieces. Revealed states persist in Puzzle Resume checkpoints; Final Harvest never fires while unrevealed Mystery Baskets require player choices.
- **Key & Lock (Project 7):** Must pass **static + dynamic circular-dependency and orphan-lock checks** in `levels:verify` before any level ships (no direct `Lock A -> Key A` or transitive `Lock A -> Key B -> Lock B -> Key A` cycles). Unlocked states persist in Puzzle Resume checkpoints.
- **Frozen Tiles (Project 8 — LOCKED UNIT RULE):** Cracking frost consumes **1 raccoon unit** (`frostHealth: 2 -> 1`), and collecting the thawed tile consumes a **second raccoon unit** (`frostHealth: 1 -> 0`) — **2 raccoon units total per Frozen Tile**. Enforced identically across tray capacity (`units(C) >= normal(C) + 2 * frozen(C)`), HUD counters, holding slots, boosters, Puzzle Resume, Final Harvest, and `levels:verify`.
- **Single-Mechanic Onboarding:** Never stack two unfamiliar mechanics on the same introductory level.

### 7. Economy & Fair Play Rule (Projects 9–12)
- One centralized economy configuration caps meta-progression Coins, Boosters, and Sweet Corn awards.
- **Zero Direct Competitive Pop Cans** from missions, Daily Mail, weekly tracks, streaks, or seasonal archives — Prize Boards remain strictly puzzle-skill driven.
- A/B experiments (Project 12) MUST NEVER modify competitive scoring, prize rules, Pop Can formulas, or puzzle solvability.

---

## 12-Project Roadmap Tracker

| # | Project | Status | Summary |
| :-: | :--- | :---: | :--- |
| **1** | Master Spec Doc, Continuous Victory Reveal, Reward Safety & Ad Rules | `Complete` | Persistent spec, idempotent pre-animation victory commit, unified progressive Victory screen, attribution cleanup, geographically relevant Roadside Postcards, hardened post-Continue ad frequency caps, baseline analytics contract. |
| **2** | First-Time Player Experience (FTUE) & Helpful Failure Screen | `Complete` | Levels 1–5 contextual non-blocking onboarding (`FtueGuide.tsx`) with retroactive suppression, single-modal exclusivity & exact-level booster unlocks, and warm contextual deadlock diagnosis (`lossDiagnosis.ts`) with deferred Sweet Corn spend & zero forced interstitials on failure. |
| **3** | Core Gameplay Polish, Tactile Pieces & Restrained Effects Hierarchy | `Complete` | Raccoon motion/spacing/carrying polish, pooled restrained tile pickups (`particlePool.ts`), dynamic FX throttling (`perfMonitor.ts`), postage-stamp progress border, 3 independent Settings toggles, tactile numbered pieces & holding-slot tension states. |
| **4** | Competitive Timing Fairness, Safe Final Harvest & Anti-Rollback Puzzle Resume | `Complete` | Normalized `1x`/`2x` non-double-counting competitive clock (`competitiveTimeMs`), background `STEP` removal, strict overlay/ad/OS freeze & Showdown `1x` lock, persisted `settings.speed`, 4-condition deterministic Final Harvest (`isFinalHarvestEligible`), per-action anti-rollback Puzzle Resume (`src/runPersistence.ts`), and additive `timing_version`/`board_version` replay & backend schema. |
| **5** | Automated Level Intelligence, Early-Game Pacing & 10-Level County Rhythm | `Complete` | Upgraded `levels:verify` auditor (`reports/level-audit.json` with strict `unverified_timeout` honesty & Final Harvest `3.5x` visual tail tracking), `solveQueueDetailed` / `solveQueueHumanInfo` / `analyzeLevelIntelligence`, additive `difficultyTag` & repeating 10-level county rhythm (`src/levelDifficulty.ts`), and pre-level `<DifficultyStampBadge />` in Home & County Intro. |
| **6** | Mechanic 1 — Mystery Baskets & Human-Solvable Verification | `Complete` | 100-level Mystery Basket schedule (0 in Lv 1–20, pure single-mechanic intro Lv 21–30, ramped Lv 31–40, 0 on finales/recovery), uncover-to-row-0 reveal on modern campaign boards (preserving v1/Showdown replay parity), behind-blocker blind-dig detection in `solveQueueHumanInfo`, woven `?` basket visuals & restrained flip animation, Puzzle Resume/Final Harvest/booster/ReplayProof parity, and single non-blocking first-encounter tooltip. |
| **7** | Mechanic 2 — Key & Lock & Circular-Dependency Verification | `Complete` | 100-level Key & Lock schedule (0 in Lv 1–40, pure 1-key intro Lv 43, combined Lv 51–60+, 0 on Easy/Recovery/Finales, 21 stops scalable to 990 levels), static + dynamic `validateKeyLockGraph` rejecting direct/transitive cycles & orphan/duplicate locks (wired into `addColorKeyLocks` & `levels:verify`), `CLEAR_COLOR` zero-orphan/zero-dangling-key cleanup, locked-tap board key pulse + restrained unlock animation, and single non-blocking Key & Lock tooltip. |
| **8** | Mechanic 3 — Frozen Tiles (1 Raccoon Unit Per Hit) | `Complete` | Enforced LOCKED 2-unit Frozen Tile rule (`frostHealth: 2 -> 1 -> 0`, 1 unit to crack + 1 unit to collect) across `emitBlocks` supply conservation, `settle`, `advanceCollectors` (zero same-tick double-claim + `crackedFrost` return), `CLEAR_COLOR` (clears both frost layers alongside color supply), `computeBoardProgress`, HUD work units, `analyzeLossState`, `isFinalHarvestEligible`, `runPersistence` validation, `ReplayProof`, *Frozen Iowa* seasonal overlay, crisp frost visuals + `sfx.playFrostCrack`, single non-blocking tooltip, and 100-level schedule (0 in Lv 1–60, pure intro Lv 63–64, combined Lv 71–100; campaign distribution 45% traditional / 33% single / 12% combined / 10% finales). |
| **9** | Unified Economy Simulation, Daily Mail, Complementary Daily Missions & Weekly Road Trip | `Complete` | Centralized `economyConfig.ts`, 7/30/90-day economy simulator, non-punitive Rural Mailbox Daily Mail + Unified Inbox, 3 complementary non-coercive Daily Missions, Great Iowa Road Trip 5-stop weekly track with permanent stamps, max-2 Victory progress bars, and server-authoritative idempotent `player_meta_reward_claims` RPC/migration (zero Pop Cans). |
| **10** | Iowa Passport, County Stamp Mastery, Level-10 Finale & Raccoon Wardrobe | `Complete` | Dynamic `IowaPassport` scrapbook (never hardcoding 990), distinctive 99-county SVG stamp registry (`countyStamps.ts` + `CountyStampArtwork.tsx`) with Bronze/Silver/Gold mastery & honest completion dates, upgraded Level-10 County Finale celebration with clean sponsor-free share graphic, and 100%-cosmetic multi-slot Raccoon Companion & Wardrobe (`RaccoonCompanion.tsx` + `raccoonWardrobe.ts`). |
| **11** | Seasonal Collections & Live Events (*Frozen Iowa*, etc.) | `Complete` | Reusable yearly seasonal engine (`seasonalCollections.ts`), 12-month Iowa templates, 2 verified starter collections (`christmas-across-iowa-2026` live + `autumn-bridges-iowa-2026` archive), playable `SeasonalAlbumModal`, Passport Archive & Live-Event vs. Archive stamp distinction, zero duplicate first-clear Pop Cans, optional sponsor collapse, Operations Console `SeasonalCollectionsPanel` builder, and additive `20261226010000_seasonal_collections.sql` RLS migration. |
| **12** | PostHog Analytics Audit, Safe Feature Flags, Level-Audit View & Final Sync | `Complete` | Privacy-hardened PostHog audit & PII sanitizer (`analytics.ts`), dev/prod env isolation preserving Capacitor native builds, allowlisted safe PostHog feature flags (`experiments.ts`), static `reports/level-audit.json` output from `levels:verify`, Operations Console `LevelHealthPanel` with PostHog quick-links, `docs/posthog-dashboards.md`, full 14-step sequential regression verification, and `npx cap sync` (Android + iOS). |

> **Roadmap Status:** All **12 of 12** Gameplay Projects (Projects **1–12**) are now implemented and verified in the local working tree, backed by the permanent unified regression runner `npm run gameplay:verify` (`scripts/verify-gameplay-all.mjs`).

---

## PostHog vs. Supabase Architectural Split (Project 12)

- **PostHog (`src/analytics.ts`, `src/experiments.ts`, `docs/posthog-dashboards.md`)** is the single source of truth for behavioral analytics, retention cohorts (D1/D3/D7/D14/D30), first-session funnels, level drop-off, session abandonment (filtered by `during_ad_display = false`), ad impact, currency balance monitoring (`currency_earned` / `currency_spent`), and safe UX feature flags / A/B experiments.
- **Supabase (`supabase/schema.sql`, `supabase/migrations/`)** stores ONLY authoritative player/community/commercial state (leaderboards, community photos, seasonal collections, sponsors, offers, server-authoritative meta reward claims, and admin audit logs) — zero duplicate behavioral event tables or custom A/B hashing tables.
- **Safe Experiment Allowlist (`src/experiments.ts`):** ONLY 6 bounded UX/pacing keys may ever be overridden by PostHog flags: `interstitial_min_levels` (`2..5`, default `2`), `interstitial_cooldown_min` (`3..15`, default `5`), `victory_anim_ms` (`1600..3600`, default `2800`), `daily_mission_count` (`2..3`, default `3`), `mystery_clues_enabled` (`boolean`, default `true`), and `weekly_progress_surface` (`'both' | 'victory_only' | 'mailbox_only'`, default `'both'`). Scoring, Pop Cans, prize eligibility, and puzzle solvability are strictly unreachable by feature flags.

---

## Analytics Event Contract Log

All events fire non-blockingly via `src/analytics.ts` (silent no-op when `VITE_POSTHOG_KEY` is unset; zero PII, zero raw IPs).

| Project | Event Name | Key Properties | Purpose |
| :-: | :--- | :--- | :--- |
| P1 | `victory_reveal_viewed` | `level_key`, `mode`, `is_postcard`, `stars`, `county` | Track progressive reveal entry. |
| P1 | `postcard_enlarged` | `postcard_id`, `county`, `source` | Track fullscreen lightbox zoom engagement. |
| P1 | `postcard_flipped` | `postcard_id`, `county`, `side`, `source` | Track postcard front/back story reads. |
| P1 | `postcard_shared` | `postcard_id`, `county`, `mode`, `surface` | Track postcard export/share actions. |
| P1 | `victory_continued` | `level_key`, `mode`, `accelerated`, `reveal_duration_ms` | Measure reveal watch vs. tap-to-accelerate pacing. |
| P1 | `next_level_started` | `from_level_key`, `to_level_id`, `county`, `had_interstitial`, `had_roadside_postcard` | Track level-to-level continuation funnel and ad/roadside drop-off. |
| P1 | `ad_requested` | `ad_format`, `placement` | Track interstitial/rewarded fill requests. |
| P1 | `ad_displayed` | `ad_format`, `placement` | Track actual ad displays. |
| P1 | `ad_dismissed` | `ad_format`, `placement`, `rewarded` | Track ad completion/dismissal. |
| P1 | `ad_failed` | `ad_format`, `placement`, `reason` | Track fill failures / fail-open timeouts / stale cancellations. |
| P1 | `game_resumed` | `source` (`ad_return` \| `os_background`), `away_ms`, `screen` | Separate OS ad-backgrounding from real player exits in retention analytics. |
| P9 | `daily_mail_claimed` | `day`, `cycle`, `coins`, `boosters`, `sweet_corn`, `stamp_id` | Track Rural Mailbox 7-day non-punitive stamp claims. |
| P9 | `daily_mission_claimed` | `mission_id`, `kind`, `is_bonus`, `coins` | Track complementary Daily Road Trip Mission & all-3 bonus claims. |
| P9 | `weekly_roadtrip_claimed` | `stop_id`, `levels_required`, `coins`, `boosters`, `sweet_corn`, `stamp_id` | Track Great Iowa Road Trip 5-stop weekly progression claims. |
| P10 | `iowa_passport_opened` | `source` (`home` \| `map` \| `profile`), `tab`, `counties_completed` | Track Iowa Passport scrapbook engagement. |
| P10 | `raccoon_wardrobe_equipped` | `slot`, `item_id` | Track 100%-cosmetic wardrobe customization. |
| P10 | `county_finale_completed` | `county`, `mastery_tier`, `stars_earned`, `max_stars` | Track Level-10 County Finale stamp mastery completions. |
| P11 | `seasonal_collection_opened` | `collection_id`, `status`, `source` (`home` \| `daily_mail` \| `passport`) | Track seasonal scrapbook & archive entry sources. |
| P11 | `seasonal_postcard_cleared` | `collection_id`, `postcard_id`, `stars`, `first_clear`, `mode` (`live` \| `archive`) | Track seasonal postcard puzzle clears (0 Pop Cans). |
| P11 | `seasonal_collection_completed` | `collection_id`, `completion_mode` (`live` \| `archive`), `stamp_id`, `cosmetic_id` | Track live-event vs. archive seasonal stamp & cosmetic completions. |
| P12 | `app_backgrounded` | `during_ad_display`, `screen`, `level_id?` | Distinguish temporary OS ad-display switches from true session exits/abandonment. |
| P12 | `seasonal_collection_started` | `collection_id`, `mode` (`live` \| `archive`), `source` | Track first-time start of a seasonal collection album. |
| P12 | `currency_earned` | `currency` (`coins` \| `boosters` \| `sweet_corn`), `amount`, `source`, `balance_after?` | Monitor meta-progression & gameplay economy inflow sources in PostHog. |
| P12 | `currency_spent` | `currency` (`coins` \| `boosters` \| `sweet_corn`), `amount`, `source`, `balance_after?` | Monitor Coin/Booster/Sweet Corn sinks and economy balance in PostHog. |
| P12 | *(enriched)* `level_started` / `level_completed` / `level_failed` / `game_resumed` | Added `level_id`, `county_id`, `difficulty`, `attempt_number`, `normalized_active_time_ms`, `boosters_used`, `rescue_used`, `failure_reason`, `percent_cleared`, `during_ad_display`, plus `environment` & `exp_*` super-properties | Enable PostHog First-Session Funnel, per-level Drop-Off, and safe experiment segmentation without breaking existing event names. |

---

## Modified Files Log

*(Updated at the completion of each project.)*

- **Project 1 (2026-12-26):**
  - Created `docs/gameplay-implementation.md`
  - Created `src/postcardAttribution.ts`
  - Created `src/victoryCommit.ts`
  - Created `src/VictoryReveal.tsx`
  - Created `scripts/verify-gameplay-p1.mjs`
  - Modified `src/ads.ts`, `src/analytics.ts`, `src/appStyles.css`, `src/brand.ts`, `src/communityPhotos.ts`, `src/contributorBadges.ts`, `src/featured.ts`, `src/game.ts`, `src/GameApp.tsx`, `src/HomeView.tsx`, `src/photoToLevel.ts`, `src/Postcard.tsx`, `src/share.ts`, `src/admin/services/adminSubmissions.ts`, `scripts/verify-xp.mjs`, `package.json`

- **Project 2 (2026-12-26):**
  - Created `src/FtueGuide.tsx`
  - Created `src/lossDiagnosis.ts`
  - Created `scripts/verify-gameplay-p2.mjs`
  - Modified `src/GameApp.tsx`, `src/analytics.ts`, `src/appStyles.css`, `src/boost.css`, `package.json`, `docs/gameplay-implementation.md`

- **Project 3 (2026-12-26):**
  - Created `src/particlePool.ts`
  - Created `src/perfMonitor.ts`
  - Created `scripts/verify-gameplay-p3.mjs`
  - Modified `src/progress.ts`, `src/BoardRenderer.tsx`, `src/HomeView.tsx`, `src/GameApp.tsx`, `src/VictoryReveal.tsx`, `src/sfx.ts`, `src/appStyles.css`, `src/boost.css`, `package.json`, `docs/gameplay-implementation.md`

- **Project 9 (2026-12-26):**
  - Created `src/economyConfig.ts`
  - Created `src/metaProgression.ts`
  - Created `src/metaRewardSync.ts`
  - Created `src/DailyMailModal.tsx`
  - Created `supabase/migrations/20261226000000_meta_reward_claims.sql`
  - Created `scripts/simulate-economy.mjs`
  - Created `scripts/verify-gameplay-p9.mjs`
  - Modified `src/GameApp.tsx`, `src/HomeView.tsx`, `src/analytics.ts`, `src/appStyles.css`, `supabase/schema.sql`, `package.json`, `docs/gameplay-implementation.md`

- **Project 10 (2026-12-26):**
  - Created `src/countyStamps.ts`
  - Created `src/CountyStampArtwork.tsx`
  - Created `src/raccoonWardrobe.ts`
  - Created `src/RaccoonCompanion.tsx`
  - Created `src/IowaPassport.tsx`
  - Created `src/CountyFinaleCelebration.tsx`
  - Created `scripts/verify-gameplay-p10.mjs`
  - Modified `src/GameApp.tsx`, `src/HomeView.tsx`, `src/VictoryReveal.tsx`, `src/DailyMailModal.tsx`, `src/RanksTab.tsx`, `src/share.ts`, `src/analytics.ts`, `src/appStyles.css`, `package.json`, `docs/gameplay-implementation.md`

- **Project 11 (2026-12-26):**
  - Created `supabase/migrations/20261226010000_seasonal_collections.sql`
  - Created `src/seasonalCollections.ts`
  - Created `src/SeasonalAlbumModal.tsx`
  - Created `src/admin/services/adminSeasonalCollections.ts`
  - Created `src/admin/panels/SeasonalCollectionsPanel.tsx`
  - Created `scripts/verify-gameplay-p11.mjs`
  - Modified `supabase/schema.sql`, `src/sponsorshipConfig.ts`, `src/raccoonWardrobe.ts`, `src/analytics.ts`, `src/victoryCommit.ts`, `src/metaProgression.ts`, `src/DailyMailModal.tsx`, `src/IowaPassport.tsx`, `src/GameApp.tsx`, `src/HomeView.tsx`, `src/ranks.css`, `src/appStyles.css`, `src/admin/AdminApp.tsx`, `src/admin/admin.css`, `scripts/verify-admin.mjs`, `package.json`, `docs/gameplay-implementation.md`

- **Project 12 (2026-12-26):**
  - Created `src/experiments.ts`
  - Created `src/admin/panels/LevelHealthPanel.tsx`
  - Created `docs/posthog-dashboards.md`
  - Created `reports/level-audit.json` (generated by `npm run levels:verify` and copied into `dist-admin/reports/level-audit.json` by `vite.admin.config.ts`)
  - Created `scripts/verify-gameplay-p12.mjs`
  - Modified `src/analytics.ts`, `src/GameApp.tsx`, `src/VictoryReveal.tsx`, `src/metaProgression.ts`, `src/ranks.css`, `src/admin/AdminApp.tsx`, `src/admin/admin.css`, `scripts/verify-levels.mjs`, `vite.admin.config.ts`, `.env.example`, `package.json`, `docs/gameplay-implementation.md`

- **Project 4 (2026-12-26):**
  - Created `src/runPersistence.ts`
  - Created `scripts/verify-gameplay-p4.mjs`
  - Created `supabase/migrations/20261227000000_timing_and_board_versions.sql`
  - Modified `src/game.ts`, `src/BoardRenderer.tsx`, `src/GameApp.tsx`, `src/progress.ts`, `src/replayProof.ts`, `src/leaderboard.ts`, `src/analytics.ts`, `src/admin/services/adminPrizes.ts`, `supabase/functions/award-xp/index.ts`, `supabase/schema.sql`, `src/appStyles.css`, `package.json`, `docs/gameplay-implementation.md`

- **Project 5 (2026-12-26):**
  - Created `src/levelDifficulty.ts`
  - Created `src/DifficultyStamp.tsx`
  - Created `scripts/verify-gameplay-p5.mjs`
  - Modified `src/game.ts`, `src/levels.ts`, `src/campaignLayout.ts`, `src/HomeView.tsx`, `src/CountyIntro.tsx`, `src/GameApp.tsx`, `src/appStyles.css`, `src/admin/panels/LevelHealthPanel.tsx`, `scripts/verify-levels.mjs`, `package.json`, `docs/gameplay-implementation.md`

- **Project 6 (2026-12-26):**
  - Created `scripts/verify-gameplay-p6.mjs`
  - Modified `src/campaignLayout.ts`, `src/game.ts`, `src/BoardRenderer.tsx`, `src/GameApp.tsx`, `src/appStyles.css`, `package.json`, `docs/gameplay-implementation.md`

- **Project 7 (2026-12-26):**
  - Created `scripts/verify-gameplay-p7.mjs`
  - Modified `src/campaignLayout.ts`, `src/campaign-tuning.json`, `src/game.ts`, `src/BoardRenderer.tsx`, `src/GameApp.tsx`, `src/appStyles.css`, `scripts/verify-levels.mjs`, `scripts/verify-gameplay-p6.mjs`, `package.json`, `docs/gameplay-implementation.md`

- **Project 8 & Unified Regression Runner (2026-12-26):**
  - Created `scripts/verify-gameplay-p8.mjs`
  - Created `scripts/verify-gameplay-all.mjs` (`npm run gameplay:verify`)
  - Modified `src/campaignLayout.ts`, `src/campaign-tuning.json`, `src/game.ts`, `src/levelDifficulty.ts`, `src/lossDiagnosis.ts`, `src/runPersistence.ts`, `src/sfx.ts`, `src/BoardRenderer.tsx`, `src/GameApp.tsx`, `src/seasonalCollections.ts`, `scripts/verify-levels.mjs`, `package.json`, `docs/gameplay-implementation.md`

- **Phase 1 — Critical Victory Lifecycle Repair (R1 / C1, 2026-12-26):**
  - Modified `src/GameApp.tsx`, `src/victoryCommit.ts`, `src/progress.ts`, `docs/gameplay-implementation.md`
  - Removed all side effects (`commitLevelVictoryIdempotent`, `saveProgress`, `recordMetaGameplayEvent`, `saveMetaProgression`, `recordShowdownOutcome`, `savePassportState`) from React `setState` updater callbacks and eliminated synchronous reliance on closure variables mutated inside deferred functional updaters.
  - Synchronously computed and persisted `commitLevelVictoryIdempotent` and `recordMetaGameplayEvent` against `progressRef.current` and `metaRef.current` before calling pure state setters, guarded by `commitId` session caches (`committedSnapshotsRef`, `committedBarsRef`, `committedMetaIdsRef`, `committedPassportIdsRef`, `committedSeasonalIdsRef`, `committedVictoryEffectsRef`) so React 18 StrictMode double-invocations cannot duplicate rewards/missions or discard unlocked levels.
  - Separated Victory presentation from reward deduplication: if a reward claim was already processed (`res.duplicate` or StrictMode re-invocation), `victorySnapshot` is restored from `committedSnapshotsRef` or `createFallbackVictorySnapshot` (0 new rewards) so Victory presentation is never suppressed.
  - Fixed `cratesDispatchedCount` in `src/GameApp.tsx` to count `entry.t === 'S'` (`SELECT`) rather than `'P'` (`PICK_UP_SLOT`).
  - Added `reconcileProgress` in `src/progress.ts` (invoked during `loadProgress`) to safely reconcile `cleared`, `stars`, `neighborPostcards`, and `unlockedLevel` when `stars`, `bestTimes`, `bestScores`, or `claimedMilestones` (`first:<key>`, `star3:<key>`, `neighbor:<day>`) are ahead of `cleared` without double-awarding milestones or deleting player data.

- **Phase 2 — Authentication & Supabase Reconciliation (R2, 2026-12-26):**
  - Created `supabase/migrations/20261228000000_reconciliation_audit_and_schema_cache.sql`
  - Modified `src/supabase.ts`, `src/leaderboard.ts`, `src/referrals.ts`, `src/showdown.ts`, `src/sponsors.ts`, `src/featured.ts`, `src/communityPhotos.ts`, `src/metaProgression.ts`, `src/metaRewardSync.ts`, `src/DailyMailModal.tsx`, `src/notificationPrefs.ts`, `src/submissions.ts`, `supabase/schema.sql`, `docs/gameplay-implementation.md`
  - Added module-level singleton concurrency-safe `ensureAuthSession()` / `ensureAnonymousAuth()` and `getAuthenticatedUserId()` in `src/supabase.ts` so concurrent startup/StrictMode calls coalesce onto a single `signInAnonymously()` request and reuse existing persisted sessions.
  - Replaced destructive query fallbacks in `src/featured.ts` and `src/communityPhotos.ts` with column-scoped resilience so missing `captured_season` / `author_key` (`42703`) never strips `thanks_count` or `sponsor_*` metadata.
  - Added `serverConfirmedClaimKeys` tracking (`src/metaProgression.ts`, `src/metaRewardSync.ts`, `src/DailyMailModal.tsx`) to distinguish locally persisted device claims from Supabase-confirmed claims.

---

## Phase 2 — Authentication & Ordered Migration Reconciliation Report

1. **Duplicate Anonymous Signup Fix (`POST /auth/v1/signup`):**
   - **Root Cause:** `src/leaderboard.ts`, `src/referrals.ts`, `src/showdown.ts`, and `src/sponsors.ts` each called `supabase.auth.getSession()` followed by `supabase.auth.signInAnonymously()` without a shared lock. Under React 18 StrictMode double-mounts (`syncNeighborReferrals` on Home mount) or concurrent calls, multiple simultaneous `POST /auth/v1/signup` requests fired before the first session persisted to `${STORAGE_PREFIX}:auth`, creating distinct anonymous `auth.users` rows.
   - **Fix:** `ensureAuthSession()` (`ensureAnonymousAuth`) in `src/supabase.ts` holds a module-level `inFlightAuthPromise` lock and re-checks `getSession()` before/inside the lock; `getAuthenticatedUserId()` awaits any in-flight auth initialization without triggering a signup for guest-only reads.

2. **Read-Only Audit of R2 Database Artifacts Against Configured Remote Environment:**

| Artifact | Remote Probe Result | Classification | Remediation / Next Step |
| :--- | :--- | :--- | :--- |
| `public.seasonal_collections` | `404 PGRST205` (missing table) | Unapplied local migration (`20261226010000`) + audit trigger bug | Apply `20261226010000` then `20261228000000` (fixes `audit_seasonal_collection_change()` column names against `admin_audit_log` + adds explicit grants + schema reload). |
| `public.player_notification_prefs` | `404 PGRST205` (missing table) | Unapplied local migration (`20261222000000`) | Apply `20261222000000` + `20261228000000`. |
| `public.list_my_meta_reward_claims` | `404 PGRST202` (missing RPC) | Unapplied local migration (`20261226000000`) | Apply `20261226000000` + `20261228000000`. |
| `public.claim_meta_reward` | `404 PGRST202` (missing RPC) | Unapplied local migration (`20261226000000`) | Apply `20261226000000` + `20261228000000`. |
| `captured_season` (`featured_puzzles`, `community_photos`, `submissions`) | `400 42703` (missing column) | Unapplied local migration (`20261222000000`) + destructive client fallback | Client queries fixed in `src/featured.ts` & `src/communityPhotos.ts` to strip only missing optional columns; apply `20261222000000`. |
| `author_key` (`featured_puzzles`, `community_photos`, `submissions`) | `400 42703` (missing column) | Unapplied local migration (`20261222000000`) + destructive client fallback | Client queries fixed in `src/featured.ts` & `src/communityPhotos.ts`; apply `20261222000000`. |
| `thanks_count` (`featured_puzzles`, `community_photos`) | `200 OK` on remote | Applied (`20261208000000`), previously stripped by client fallback | Fixed client fallback in `src/featured.ts` & `src/communityPhotos.ts` so `thanks_count` is preserved even while `20261222000000` is unapplied. |
| `sponsorships` & `sponsor_offers` extensions + `get_live_sponsorships()` | Base tables & `get_live_sponsorships()` `200 OK`; `exclusivity_scope`, `sponsorship_contracts`, `sponsorship_inventory_settings`, `service_area_mode` `400`/`404` | Unapplied local migrations (`20261225000000`, `20261225010000`); `featured_puzzles.sponsor_*` `200 OK` | Fixed client fallback in `src/featured.ts` to retain `sponsor_*` columns; apply `20261225000000` and `20261225010000`. |
| `xp_events` & `daily_clean_times` `timing_version` / `board_version` | `400 42703` (missing column) | Unapplied local migration (`20261227000000`) | Apply `20261227000000`. |

3. **Ordered Migration Deployment Checklist (21 Local Migrations Total; Do Not Duplicate Existing Files):**
   - **Already Applied on Remote (13):** `20260101000000` through `20261211000000_winner_contact_and_publicity.sql` (`player_private_contact` and `prize_awards.payout_method` confirmed `200 OK`).
   - **Pending Remote Application in Strict Order (8):**
     1. `20261218000000_waitlist_signups.sql`
     2. `20261222000000_community_postcards_loop.sql`
     3. `20261225000000_sponsorship_inventory_and_conflicts.sql`
     4. `20261225010000_offer_service_areas_and_history.sql`
     5. `20261226000000_meta_reward_claims.sql`
     6. `20261226010000_seasonal_collections.sql`
     7. `20261227000000_timing_and_board_versions.sql`
     8. `20261228000000_reconciliation_audit_and_schema_cache.sql` (fixes `audit_seasonal_collection_change()`, adds explicit RLS table grants, runs `NOTIFY pgrst, 'reload schema'`).
   - **Post-Deploy / External Dependency Notes:** Deploying migrations to staging/production requires authenticated Supabase CLI/dashboard credentials outside the client workspace; remote schema cache updates automatically via `NOTIFY pgrst, 'reload schema'` in `20261228000000`. Claims performed offline or prior to deploying `20261226000000` remain tracked locally in `claimedRewardKeys` and excluded from `serverConfirmedClaimKeys` until confirmed by `claim_meta_reward` / `list_my_meta_reward_claims`.

- **Phase 3 — Billing Integrity & Competitive Timing Audit (R3, 2026-12-26):**
  - Modified `src/billing.ts`, `src/HomeView.tsx`, `src/GameApp.tsx`, `src/BoardRenderer.tsx`, `scripts/verify-gameplay-p4.mjs`, `docs/gameplay-implementation.md`
  - Restricted simulated Clean Water Pass purchases/restore/storage (`writeDevMockState`, `setDevMockSupporterPass` / `grantDevSupporterPass`) strictly to `import.meta.env.DEV` or explicit `VITE_ALLOW_BILLING_SIMULATION === 'true'`. Production web builds block simulated purchases/restore, ignore any stale local mock key, disable `CleanWaterPassCard` checkout buttons with a store-only message, and never call `leaderboardService().syncSupporterPass` for simulated entitlements.
  - Updated `BoardRenderer.tsx` idle wall-clock cap (`wallDeltaCapMs = hasActiveSimulationWork ? 100 : 250`) so idle thinking time is never clipped on low-FPS frames while simulation steps stay bounded (`maxStepsPerTick: 25`).

---

## Phase 3 — Billing Integrity & Competitive Timing Audit

1. **Clean Water Pass Billing Environment Audit:**
   - **Native Capacitor Integration:** `@revenuecat/purchases-capacitor` is linked in both Android (`android/app/src/main/AndroidManifest.xml` includes `com.android.vending.BILLING`, `android/app/capacitor.build.gradle`) and iOS (`ios/App/CapApp-SPM/Package.swift` includes `RevenuecatPurchasesCapacitor`). Public RevenueCat SDK keys (`VITE_REVENUECAT_ANDROID_KEY` / `VITE_REVENUECAT_IOS_KEY`) are present in `.env.local`; `src/billing.ts` matches `clean_water_pass` entitlement and `clean_water_pass_monthly` / `clean_water_pass_yearly` / `$rc_monthly` / `$rc_annual` packages.
   - **Web / Production Guard:** In production web builds (`!DEV && !isNativePlatform()` without `VITE_ALLOW_BILLING_SIMULATION=true`), `checkSupporterPass()` returns `false`, `purchasePass()` & `restorePurchases()` return `{ status: 'unavailable', active: false }`, and `CleanWaterPassCard` disables purchase/restore buttons cleanly. In dev simulation mode, UI clearly states `Dev Simulation (Local Only)` and `GameApp.tsx` blocks syncing simulated entitlements to Supabase.
   - **Unverified External Native Dependencies:** Live Google Play Console / App Store Connect product activation, RevenueCat webhook configuration, and sandbox receipt purchase/restore flows require physical Android/iOS store-signed builds.

2. **Independent Competitive Timing Evidence (`scripts/verify-gameplay-p4.mjs`):**
   - **Root Cause of `~100s` at `2x` Displaying Near `3:20`:** Level 1 (`madison-1`, `26x26`, 676 tiles, 36 blocks) contains ~9,815 steps (~196.3s = `3:16`) of `1x`-normalized simulation work under concurrent greedy play (or `37,868` steps / `~758s` under sequential settle-after-tap). Playing continuously at `2x` cuts real wall time in half (`~98s` ~ `100s`), while `advanceNormalizedClockAndSimulation` correctly normalizes animation time to `1x` (`~3:16–3:20`). Thinking time is **never** multiplied by `2x`.
   - **Measured Results (`madison-2`, identical `200ms` inter-pick human pauses across all modes):**
     - `1x` idle thinking (`250ms` frame) vs `2x` idle thinking (`250ms` frame): **`250ms` vs `250ms`** (`0x` speed multiplier on thinking time).
     - `1x` full run: **`358,160ms`** competitive (`344,720ms` wall).
     - `2x` full run: **`358,160ms`** competitive (`176,160ms` wall — ~2x real-time speedup, `0ms` competitive advantage).
     - Mixed-speed (`1x -> 2x -> 1x`) full run: **`358,160ms`** competitive (`0ms` variance).
     - `Final Harvest` (`3.5x` visual sweep) vs `1x` Showdown (no Final Harvest): **`358,160ms` vs `358,160ms`** (`0ms` variance).
     - Active simulation overlap & mid-frame completion (`50ms` frame at `2x` needing `1` step = `10ms` wall): **`20ms` sim + `40ms` idle = `60ms`**, `0ms` double-counting (`decisionMsAdded === 0` while active).
     - Server compatibility: `verifyReplayProof` passes (`timingVersion: 2`) and satisfies `award-xp/index.ts` floors (`clearSeconds >= floor(totalSteps * 20 / 1000) - 1`, `clearMs >= totalSteps * 19`).

---

## Project 4 — Baseline Timer Audit

*(Recorded before any Project 4 timing code edits.)*

1. **Client Wall-Clock Stopwatch (`src/GameApp.tsx`):**
   - `activeElapsedMsRef` (initialized to `0` on `restart()`) and `activeClockTickRef` (`number | null`) accumulate wall-clock milliseconds via a `100ms` `setInterval(flushDelta, 100)` + `visibilitychange` listener while `screen === 'game' && game.clockStarted && !frozen && !complete && !gameOver` and `!document.hidden` (clamping each delta with `Math.min(2000, Math.max(0, now - last))`).
   - `HudStopwatch` reads `activeElapsedMsRef.current + liveDelta` every `100ms` (Weekly/Showdown) or `250ms` (Campaign).
   - At win (`complete && !isShowdown`) and Showdown settlement (`settleActiveShowdown`), `activeWallMs = Math.max(100, Math.round(activeElapsedMsRef.current || game.elapsedSeconds * 1000))` feeds `recordActiveGameplayMs`, `scoreLevelClear`, `commitLevelVictoryIdempotent`, `trackLevelCompleted`, `trackDailyPuzzleCompleted`, `trackShowdownCompleted`, and `syncShowdownResultToCloud`.
   - **Baseline Gaps:**
     - **`2x` Speed Timing Distortion:** Switching `speed` to `2` cuts simulation wall time in half without normalizing `1x` simulation duration, letting `2x` players achieve lower `activeWallMs` on `xp_events.clear_seconds` and `daily_clean_times.clear_ms`.
     - **Background `STEP` Interval (`GameApp.tsx`):** A `setInterval(..., 140)` effect dispatches `{ type: 'STEP', steps: 7 }` whenever `document.hidden === true && !frozen && !gameOver && screen === 'game'`, advancing simulation while hidden without advancing `activeElapsedMsRef`.
     - **Incomplete Freeze Guard & Ephemeral Speed:** `frozen` omits `gameOver` (Rescue / Out-of-Slots modal), `complete` (Postcard Reveal), native `isAdCurrentlyDisplaying()`, and Capacitor `appStateChange` background state; `speed` (`1 | 2`) is not persisted in `Progress.settings`.
2. **BoardRenderer Simulation Stepping (`src/BoardRenderer.tsx`):**
   - `GameBoard` runs a `requestAnimationFrame` loop (`realDelta = Math.min(rawDeltaMs / 1000, 0.05)`). When `!activePaused`, it computes `accum += realDelta * activeSpeed` and dispatches `{ type: 'STEP', steps }` at `SIM_STEP_SECONDS = 0.02` (`50 Hz`).
   - **Baseline Gap:** `accum += realDelta * activeSpeed` runs even when `collectors.length === 0` and no slot is `SPAWNING` (idle thinking), inflating `simSteps` / `game.elapsedSeconds` at `2x` during human thinking time.
3. **Simulation Physics & `finishingFlight` (`src/game.ts`):**
   - `SIM_STEP_SECONDS = 0.02`, `collectorSpeedForSize` (`3.24`..`6.24` cells/s), `spawnStepsForSize` (`18`..`10` steps).
   - `finishingFlight(state)` currently triggers whenever `Boolean(activeLevel(state).campaignLayout) && state.columns.every((column) => column.length === 0)` — unsafe if uncollectible/jammed slots or locked/unrevealed states remain.
   - While `finishingFlight` is active, `collectorSpeedForState` multiplies speed by `3.5x` and `stepSimulation` drops `spawnSteps` to `4`, shrinking both `simSteps` (`elapsedSeconds`) and wall duration without normalizing `1x` simulation time.
4. **Replay Proof & Verification (`src/replayProof.ts`, `src/admin/services/adminPrizes.ts`, `scripts/verify-xp.mjs`):**
   - `ReplayProof` (`v: 1 | 2`, `levelKey`, `seed`, `totalSteps`, `actions: LoggedAction[]`). `v: 1` targets `LEGACY_CAMPAIGN_LEVELS` (or non-campaign boards); `v: 2` targets `LEVELS` with `campaignLayout`.
   - `advanceToStep` fast-forwards idle gaps (`collectors.length === 0 && !slots.some(s => s.status === 'SPAWNING')`) by adding `skip * SIM_STEP_SECONDS` to `elapsedSeconds` and `simSteps`, and runs `gameReducer(STEP)` during active work.
   - `verifyReplayProof` is consumed by `scripts/verify-xp.mjs` and `src/admin/services/adminPrizes.ts` (`auditAdminCandidateProofs`), with no `timingVersion` or `boardVersion` metadata yet.
5. **Backend Validation & Leaderboard SQL Tie-Breakers (`supabase/functions/award-xp/index.ts`, `src/leaderboard.ts`, `supabase/schema.sql`, `supabase/migrations/20260405000000_leaderboard_level_clear_time.sql`):**
   - `award-xp/index.ts` stays free of `src/levels.ts` and JSON art; it validates campaign `ev.clearSeconds >= meta.min_clear_seconds` (`public.level_meta`) and Daily `clearMs >= Math.max(minPhysicalDailyClearMs(tileCount), Math.floor(proofSteps * 9))`, storing `xp_events.clear_seconds` and `daily_clean_times.clear_ms`.
   - `leaderboard()` and `close_leaderboard_period()` rank players by: (1) `counted_xp DESC`, (2) `three_star_clears DESC`, (3) clean Daily average ms (`(clean_daily_count > 0) DESC`, `(clean_daily_total_ms / clean_daily_count) ASC`, `clean_daily_count DESC`), (4) average level clear seconds (`(levels_cleared > 0 and total_clear_seconds > 0) DESC`, `(total_clear_seconds / levels_cleared) ASC`, `levels_cleared DESC`), (5) `reached_at ASC`.

---

## Project 9 — 7 / 30 / 90-Day Economy Simulation Summary

Caps locked in `src/economyConfig.ts`: **≤ 2 free meta boosters/week** (average 1.5/wk via alternating Daily Mail Day 5 + Weekly Country Store), **≤ 2 free meta Sweet Corn/week** (tank capped at 5), **0 direct Pop Cans** across all meta loops, and previously promised community photo rewards preserved untouched (`+25` daily submit, `+100 + 1 Sweet Corn` approved, `+250` featured).

| Profile | Horizon | Coins (+Earned / -Spent / Bal) | Boosters (+Free / +Bought / -Used / Bal) | Sweet Corn (+Earned / -Used / Tank) | Free Booster Coverage / Max Cap | Reward Split (Normal / Optional) | Keepsake Stamps | Pop Cans |
| :--- | :-: | :--- | :--- | :--- | :---: | :---: | :-: | :-: |
| **Casual (2/day)** | 7d | +359 / -0 (bal 439) | +11 / +0 / -2 (bal 9) | +1 / -1 (5/5) | 110% / 100% | 100% / 0% | 0 | **0** |
| **Casual (2/day)** | 30d | +1,969 / -0 (bal 2,049) | +23 / +0 / -9 (bal 14) | +5 / -5 (5/5) | 55% / 100% | 100% / 0% | 3 | **0** |
| **Casual (2/day)** | 90d | +6,600 / -180 (bal 6,500) | +50 / +0 / -28 (bal 22) | +15 / -15 (5/5) | 39% / 100% | 98% / 2% | 9 | **0** |
| **Regular (5/day)** | 7d | +1,140 / -100 (bal 1,120) | +16 / +0 / -7 (bal 9) | +4 / -5 (4/5) | 53% / 100% | 100% / 0% | 0 | **0** |
| **Regular (5/day)** | 30d | +6,022 / -670 (bal 5,432) | +39 / +0 / -35 (bal 4) | +19 / -19 (5/5) | 29% / 100% | 98% / 2% | 4 | **0** |
| **Regular (5/day)** | 90d | +11,902 / -4,228 (bal 7,755) | +61 / +45 / -106 (bal 0) | +58 / -58 (5/5) | 15% / 76% | 96% / 4% | 16 | **0** |
| **Dedicated (15/day)** | 7d | +3,403 / -613 (bal 2,871) | +29 / +3 / -29 (bal 3) | +16 / -18 (3/5) | 28% / 96% | 100% / 0% | 2 | **0** |
| **Dedicated (15/day)** | 30d | +6,620 / -6,288 (bal 413) | +45 / +81 / -126 (bal 0) | +72 / -74 (3/5) | 10% / 41% | 96% / 4% | 8 | **0** |
| **Dedicated (15/day)** | 90d | +13,415 / -13,438 (bal 58) | +82 / +181 / -263 (bal 0) | +231 / -234 (2/5) | 6% / 27% | 93% / 7% | 25 | **0** |

---

## Verification Log

*(Updated after sequential verification commands pass for each project.)*

- **Project 1 (2026-12-26):**
  - `npm run build` (`tsc -b && vite build`) — PASS (exit 0)
  - `npm run levels:verify` — PASS (exit 0; all 100 campaign levels verified booster-free in real engine)
  - `npm run xp:verify` — PASS (exit 0; zero `src/xp.ts` modifications; all Pop Can & progress checks passed)
  - `npm run gameplay:p1:verify` — PASS (exit 0; 13/13 checks passed covering ad frequency caps, persistence across restart, fail-open/stale cancellation, idempotent pre-animation victory commit, zero `Unknown County` / `Sent by Studio` attribution, `Featured Neighbor` gating, geographic Roadside Postcard relevance, and baseline analytics hooks)

- **Project 2 (2026-12-26):**
  - `npm run build` (`tsc -b && vite build`) — PASS (exit 0)
  - `npm run levels:verify` — PASS (exit 0)
  - `npm run xp:verify` — PASS (exit 0; zero `src/xp.ts` modifications)
  - `npm run gameplay:p1:verify` — PASS (exit 0; 13/13 checks)
  - `npm run gameplay:p12:verify` — PASS (exit 0; 6/6 checks)
  - `npm run gameplay:p2:verify` — PASS (exit 0; 10/10 checks passed)

- **Project 3 (2026-12-26):**
  - `npm run build` (`tsc -b && vite build`) — PASS (exit 0)
  - `npm run levels:verify` — PASS (exit 0)
  - `npm run xp:verify` — PASS (exit 0; zero `src/xp.ts` modifications)
  - `npm run gameplay:p1:verify` — PASS (exit 0; 13/13 checks)
  - `npm run gameplay:p2:verify` — PASS (exit 0; 10/10 checks)
  - `npm run gameplay:p3:verify` — PASS (exit 0; 13/13 checks covering `Settings.particles` migration & 3-toggle persistence, `ParticlePool` 10k-burst cap & zero-NaN ring reuse, `PerfMonitor` dynamic throttling & hysteresis without altering simulation/scoring/timing, `computeBoardProgress` & 25/50/75 milestones, `backdropCacheCanvas` invalidation & `simSteps` restart/unmount cache reset, `prefers-reduced-motion` cleanup, and `sfx.playObstructedTap` / `sfx.playColorClearChime` audio-haptic independence)
  - `npm run gameplay:p12:verify` — PASS (exit 0; 6/6 checks)

- **Project 9 (2026-12-26):**
  - `npm run build` (`tsc -b && vite build`) — PASS (exit 0)
  - `npm run levels:verify` — PASS (exit 0)
  - `npm run xp:verify` — PASS (exit 0; zero `src/xp.ts` modifications; legacy `DAILY_REWARD_TIERS` compatibility intact)
  - `npm run economy:simulate` — PASS (exit 0; 7/30/90-day Casual/Regular/Dedicated simulation verified zero Pop Can leakage and zero runaway Sweet Corn/Booster inflation)
  - `npm run gameplay:p9:verify` — PASS (exit 0; 7/7 checks passed covering America/Chicago Spring-Forward & Fall-Back DST resets, non-punitive Daily Mail pause/resume & permanent Day 7 stamp, Great Iowa Road Trip 5-stop progression & post-100 replays, server claim hydration preventing reinstall double-claims, zero Pop Can leakage including SQL `check (pop_cans_awarded = 0)`, 365-day safe non-coercive Daily Missions, and max-2 Victory overlapping progress bar selector)

- **Project 10 (2026-12-26):**
  - `npm run build` (`tsc -b && vite build`) — PASS (exit 0)
  - `npm run levels:verify` — PASS (exit 0)
  - `npm run xp:verify` — PASS (exit 0; zero `src/xp.ts` modifications)
  - `npm run gameplay:p10:verify` — PASS (exit 0; 6/6 checks passed covering all 99 Iowa county stamps + signature motifs, dynamic Bronze/Silver/Gold mastery math across 5/6/10/12-level counties, honest legacy "Completed" vs. stored ISO timestamps, dynamic Passport overview & Grand Seals without hardcoded 990, 100% cosmetic 6-slot Raccoon Wardrobe & 99-county Champion Outfit with zero Pop Can/gameplay impact, and clean sponsor-free shareable county completion graphic)

- **Project 11 (2026-12-26):**
  - `npm run build` (`tsc -b && vite build`) — PASS (exit 0)
  - `npm run build:admin` (`tsc -b && vite build --config vite.admin.config.ts`) — PASS (exit 0)
  - `npm run levels:verify` — PASS (exit 0; all 100 campaign levels verified; zero changes to `src/levels.ts` or `src/game.ts`)
  - `npm run xp:verify` — PASS (exit 0; zero `src/xp.ts` modifications)
  - `npm run admin:verify` — PASS (exit 0; zero player/public bundle leakage, CSP/noindex headers, isolated `:admin-auth`, SQL `aal2`/REVOKE/audit contracts, zero-side-effect playtest, and Project 1 geographic roadside snapshot rule aligned)
  - `npm run sponsors:verify` — PASS (exit 0; inventory caps, half-open DST intervals, conflict protection, resolver, ad-density, impression integrity, clean sponsor-safe exports)
  - `npm run gameplay:p11:verify` — PASS (exit 0; 6/6 checks passed covering 12-month Iowa templates & verified real starter assets, `America/Chicago` `draft`/`scheduled`/`active`/`archived` window transitions & strict player hiding, zero duplicate first-clear Pop Cans on reused puzzles, Live-Event dated stamp vs. Archive stamp idempotency, optional seasonal sponsor collapse & active-gameplay/export blocking, and admin draft validation + Supabase RLS/audit migration mirror)

- **Project 12 Full Cross-System Regression & Final Sync (2026-12-26):**
  - `npm run levels:verify` — PASS (exit 0; 100/100 campaign levels `solved_booster_free`, 0 `unverified_timeout`, 0 `unsolvable`, 0 tiny crumb blocks; wrote `reports/level-audit.json` with 200 runs/level: 21 outside tier band, 53 high slot pressure, 6 long endgame tails, median tail 5.72s)
  - `npm run build` (`tsc -b && vite build`) — PASS (exit 0)
  - `npm run build:admin` (`tsc -b && vite build --config vite.admin.config.ts`) — PASS (exit 0; copied `reports/level-audit.json` to `dist-admin/reports/level-audit.json`)
  - `npm run xp:verify` — PASS (exit 0)
  - `npm run admin:verify` — PASS (exit 0; zero player/public bundle leakage)
  - `npm run sponsors:verify` — PASS (exit 0)
  - `npm run hometown:verify` — PASS (exit 0)
  - `npm run economy:simulate` — PASS (exit 0)
  - `npm run gameplay:p1:verify` — PASS (exit 0; 13/13 checks)
  - `npm run gameplay:p9:verify` — PASS (exit 0; 7/7 checks)
  - `npm run gameplay:p10:verify` — PASS (exit 0; 6/6 checks)
  - `npm run gameplay:p11:verify` — PASS (exit 0; 6/6 checks)
  - `npm run gameplay:p12:verify` — PASS (exit 0; 6/6 checks covering PostHog catalog/PII stripping/env isolation, `experiments.ts` strict allowlist & fail-open cache, `during_ad_display` backgrounding separation, `reports/level-audit.json` schema/honesty, `docs/posthog-dashboards.md` parity, and static viewport/Supabase split checks)
  - `npx cap sync` — PASS (exit 0; synced `dist` & all 6 Capacitor plugins to both `android/` and `ios/` in 0.961s)

- **Project 4 (2026-12-26):**
  - `npm run build` (`tsc -b && vite build`) — PASS (exit 0)
  - `npm run build:admin` (`tsc -b && vite build --config vite.admin.config.ts`) — PASS (exit 0)
  - `npm run xp:verify` — PASS (exit 0; zero `src/xp.ts` modifications)
  - `npm run admin:verify` — PASS (exit 0)
  - `npm run gameplay:p1:verify` — PASS (exit 0; 13/13 checks)
  - `npm run gameplay:p2:verify` — PASS (exit 0; 10/10 checks)
  - `npm run gameplay:p3:verify` — PASS (exit 0; 13/13 checks)
  - `npm run gameplay:p4:verify` — PASS (exit 0; 5/5 checks covering 1x/2x/mid-run toggle non-double-counting timing parity, pause freeze & Showdown 1x lock, 4-condition deterministic Final Harvest gate, anti-rollback Puzzle Resume validation & corruption fail-safe, and versioned replay proof + SQL migration parity)
  - `npm run gameplay:p12:verify` — PASS (exit 0; 6/6 checks)

- **Project 5 (2026-12-26):**
  - `node scripts/verify-levels.mjs --quick` — PASS (exit 0; 100/100 campaign levels `solved_booster_free`, 0 `unverified_timeout`, 0 `unsolvable`, 0 tiny crumb blocks; median Final Harvest visual tail 5.47s `<= 6s`)
  - `npm run xp:verify` — PASS (exit 0; zero `src/xp.ts` modifications)
  - `npm run gameplay:p4:verify` — PASS (exit 0; 5/5 checks)
  - `npm run gameplay:p5:verify` — PASS (exit 0; 6/6 checks covering 100 canonical level IDs & 990-level rhythm scaling, honest `solveQueueDetailed` timeout handling, `solveQueueHumanInfo` blind-guess rejection, `analyzeLevelIntelligence`, all 5 `<DifficultyStampBadge />` stamps in Home/CountyIntro, and backwards-compatible `reports/level-audit.json` schema)
  - `npm run build` (`tsc -b && vite build`) — PASS (exit 0)
  - `npm run build:admin` (`tsc -b && vite build --config vite.admin.config.ts`) — PASS (exit 0)

- **Project 6 (2026-12-26):**
  - `node scripts/verify-levels.mjs --quick` — PASS (exit 0; 100/100 campaign levels `solved_booster_free`, 0 `unverified_timeout`, 0 `unsolvable`, 0 tiny crumb blocks; median Final Harvest visual tail 5.47s `<= 6s`)
  - `npm run xp:verify` — PASS (exit 0; zero `src/xp.ts` modifications; legacy v1/Showdown parity intact)
  - `npm run gameplay:p6:verify` — PASS (exit 0; 6/6 checks covering 100-level Mystery Basket schedule, uncover-to-row-0 reveal trigger, 100% campaign human-information solvability + adversarial behind-blocker blind-dig rejection, Puzzle Resume persistence, Final Harvest/SHUFFLE/CLEAR_COLOR/ReplayProof parity, and woven `?` basket visuals + non-blocking tooltip)
  - `npm run gameplay:p5:verify` — PASS (exit 0; 6/6 checks)
  - `npm run build` (`tsc -b && vite build`) — PASS (exit 0)
  - `npm run build:admin` (`tsc -b && vite build --config vite.admin.config.ts`) — PASS (exit 0)

- **Project 7 (2026-12-26):**
  - `npm run gameplay:p7:verify` — PASS (exit 0; 6/6 checks covering 100-level Key & Lock schedule, 100% campaign `validateKeyLockGraph` + real-engine replay, adversarial direct & transitive cycle rejection + orphan lock rejection, `CLEAR_COLOR` booster zero-orphan/zero-dangling-key handling, Puzzle Resume unlocked persistence + Final Harvest gating + ReplayProof determinism, and key-pulse + unlock animation + single non-blocking tooltip)
  - `npm run gameplay:p6:verify` — PASS (exit 0; 6/6 checks)
  - `node scripts/verify-levels.mjs --quick` — PASS (exit 0; 100/100 campaign levels `solved_booster_free`, 100% `validateKeyLockGraph` valid, 21 Key & Lock, 22 Pollination, 10 Field Caches, 12 Triples, 0 crumbs, Daily Harvest hash exact, median Final Harvest tail `<= 6s`)
  - `npm run xp:verify` — PASS (exit 0; zero `src/xp.ts` modifications)
  - `npm run build` (`tsc -b && vite build`) — PASS (exit 0)
  - `npm run build:admin` (`tsc -b && vite build --config vite.admin.config.ts`) — PASS (exit 0)

- **Project 8 & Final Unified Cross-System Verification (All 12/12 Projects Complete — 2026-12-26):**
  - `npm run levels:verify` — PASS (exit 0; full 200-run Monte Carlo audit: 100/100 campaign levels `solved_booster_free`, 0 `unverified_timeout`, 0 `unsolvable`, 0 `blind_guess_risk`, 100% `validateKeyLockGraph` valid, 21 Key & Lock, 9 Frozen Tile, 22 Pollination, 10 Field Caches, 12 triple-bundles, 0 tiny crumb blocks, Daily Harvest SHA-256 exact, median Final Harvest visual tail 5.61s `<= 6s`, regenerated `reports/level-audit.json`)
  - `npm run build` (`tsc -b && vite build`) — PASS (exit 0)
  - `npm run build:admin` (`tsc -b && vite build --config vite.admin.config.ts`) — PASS (exit 0; copied fresh `reports/level-audit.json` to `dist-admin/reports/level-audit.json`)
  - `npm run xp:verify` — PASS (exit 0; zero `src/xp.ts` modifications; legacy v1/Showdown parity intact)
  - `npm run admin:verify` — PASS (exit 0)
  - `npm run sponsors:verify` — PASS (exit 0)
  - `npm run hometown:verify` — PASS (exit 0)
  - `npm run economy:simulate` — PASS (exit 0)
  - `npm run gameplay:verify` — PASS (exit 0; ALL 12 dedicated suites P1–P12 passed sequentially in 124.6s: P1 13/13, P2 10/10, P3 13/13, P4 5/5, P5 6/6, P6 6/6, P7 6/6, P8 6/6 [45% traditional / 33% single / 12% combined / 10% county finales], P9 7/7, P10 6/6, P11 6/6, P12 6/6)
  - `npx cap sync` — PASS (exit 0; synced `dist` & all 6 Capacitor plugins to `android/` and `ios/` in 0.86s)

---

## Remaining Manual Checks Before Release

1. **Live PostHog Ingestion Check:** Set production `VITE_POSTHOG_KEY`, `VITE_POSTHOG_HOST`, and `VITE_APP_ENV=production` in your release web/Capacitor build environment and verify `app_opened`, `level_started`, `level_completed`, and `exp_*` super-properties arrive in PostHog Live Events with zero PII and zero dev pollution.
2. **Create PostHog Dashboards & Flags:** Follow `docs/posthog-dashboards.md` to create the 5 dashboards (First-Session Funnel, Cohort Retention, Level Health & Drop-Off, Postcard/Community/Meta, Ad Impact & Economy) and configure any of the 6 allowlisted safe feature flags in PostHog.
3. **Interactive On-Device Viewport Visual Pass:** Automated browser inspection timed out waiting for Chrome remote-debugging approval; do a quick live visual spot-check on real iOS/Android devices (`375×667`, `390×844`, `430×932`) and tablet/desktop, especially verifying the Home rank chip + active seasonal pill clearance and the 4-tab Iowa Passport modal.
4. **Apply Additive Supabase Migrations (When Ready):** Push `supabase/migrations/20261226000000_meta_reward_claims.sql`, `supabase/migrations/20261226010000_seasonal_collections.sql`, and `supabase/migrations/20261227000000_timing_and_board_versions.sql` to staging first, then production.

---

## Phase 4 — Actual Early-Level Pacing (`madison-1`..`madison-10`)

- **Root Cause:** Opening Madison County boards (`madison-1`..`madison-10`) were authored at `20×20`–`36×36` (`220`–`1,224` solid tiles, `12`–`40` blocks), producing `85.7s`–`351.8s` actual `1x`-normalized clears under `collectorSpeedForSize` / `spawnStepsForSize`.
- **Implementation:** Re-authored `madison-1`..`madison-10` artwork in `src/art/campaign-art.json` (`12×12`–`14×14`, `96`–`143` solid tiles, preserving recognizable Madison County landmark silhouettes) and tuned `src/campaign-tuning.json` (`madison-1`..`madison-10`, `minBlock`/`maxBlock`/`scramble`/`traps`/`variant`) without modifying `src/game.ts`, `src/xp.ts`, `LEGACY_CAMPAIGN_LEVELS`, or canonical level IDs/keys/tiers.
- **Measured Before vs. After (`1x`-normalized competitive time via `advanceNormalizedClockAndSimulation` + real-browser organic `2x` check):**
  - `madison-1` (Cutler-Donahoe Bridge): `26×26`, 676 tiles, 36 blk, `193.7s / 196.0s` -> **`12×12`, 109 tiles, 8 blk, `33.1s` organic2x (`35.8s` overlap1x), careful `0%`, random `0%`**
  - `madison-2` (Red Delicious Apple): `20×20`, 220 tiles, 12 blk, `84.3s / 85.7s` -> **`12×12`, 101 tiles, 10 blk, `33.2s` organic2x (`30.0s` overlap1x), careful `0%`, random `0%`**
  - `madison-3` (Limestone Courthouse): `28×28`, 784 tiles, 31 blk, `335.5s / 331.1s` -> **`12×12`, 96 tiles, 11 blk, `33.0s` organic2x, careful `0%`, random `6%`** (retuned surgically from 114 tiles / 13 blk after browser `phase4-pacing.mjs` hit 64s)
  - `madison-4` (Hogback Covered Bridge): `28×28`, 728 tiles, 29 blk, `209.5s / 206.1s` -> **`13×13`, 143 tiles, 18 blk, `54.7s` / `55.1s`, careful `70%`, random `89%`**
  - `madison-5` (John Wayne Birthplace): `27×27`, 399 tiles, 16 blk, `108.4s / 112.4s` -> **`13×13`, 120 tiles, 15 blk, `54.8s` / `55.9s`, careful `16%`, random `65%`**
  - `madison-6` (Iowa Quilt Museum): `26×26`, 426 tiles, 30 blk, `159.9s / 163.9s` -> **`14×14`, 112 tiles, 14 blk, `47.7s` / `48.5s`, careful `20%`, random `72%`**
  - `madison-7` (Covered Bridge Festival): `24×24`, 345 tiles, 23 blk, `209.6s / 212.5s` -> **`13×13`, 141 tiles, 14 blk, `54.5s` / `55.6s`, careful `19%`, random `72%`**
  - `madison-8` (Pammel Limestone): `34×34`, 1,156 tiles, 39 blk, `294.8s / 293.7s` -> **`13×13`, 143 tiles, 17 blk, `52.3s` / `54.0s`, careful `68%`, random `85%`**
  - `madison-9` (Clark Tower): `35×35`, 933 tiles, 25 blk, `188.3s / 187.4s` -> **`13×13`, 101 tiles, 11 blk, `44.3s` organic2x, careful `0%`, random `21%`** (retuned surgically from 114 tiles / 15 blk after browser `phase4-pacing.mjs` hit 66s; `outsideTierBand` on pure spatial `Super Hard`, previously `outsideTierBand` at `933` tiles too)
  - `madison-10` (Roseman Covered Bridge): `36×36`, 1,224 tiles, 40 blk, `351.8s / 351.0s` -> **`13×13`, 125 tiles, 16 blk, `57.6s` / `56.2s`, careful `19%`, random `36%`** (`outsideTierBand` on pure spatial `Super Hard`, previously `outsideTierBand` at `1,224` tiles too)
- **Backend `level_meta` Reconciliation:** Regenerated `supabase/seed-level-meta.sql` via `node scripts/seed-leaderboard-meta.mjs` and added `supabase/migrations/20261228010000_early_level_meta_pacing.sql` (unapplied to production) lowering `madison-1`..`madison-10` `min_clear_seconds` from `19–29s` to `5–8s` so `award-xp` accepts faster legitimate early clears.
- **Verification (Phase 4):**
  - `npm run levels:verify` — PASS (exit 0; 100/100 `solved_booster_free`, 0 `unverified_timeout`, 0 `unsolvable`, 0 `blind_guess_risk`, 0 `tinyCrumbBlocks`, median Final Harvest tail `5.39s`; `reports/level-audit.json` regenerated; `outsideTierBand: 37`).
  - `npm run gameplay:p3:verify` — PASS (13/13)
  - `npm run gameplay:p4:verify` — PASS (7/7)
  - `npm run gameplay:p5:verify` — PASS (6/6)
  - `npm run gameplay:p8:verify` — PASS (6/6)
  - `npm run xp:verify` — PASS
  - `npm run build` — PASS

---

## Phase 5 — Navigation, Visual, Responsive & Accessibility Corrections (`C2`–`C5` & QA Audit)

- **C2 (Persistent Bottom Nav & Scroll Reset):** Unified `.phone-home` (`height: 100dvh; max-height: 100dvh; overflow: hidden;` and `calc(100dvh - 36px)` on desktop), `.home-screen` (`height: 100%; min-height: 0; overflow: hidden;`), and `.tab-body` (`flex: 1; min-height: 0; overflow-y: auto;`) across all tabs (`home`, `shop`, `ranks`, `showdown`, `postcards`), added `tabBodyRef` in `HomeScreen` resetting `scrollTop = 0` via `useLayoutEffect` on tab change, and adjusted `@media (max-height: 700px)` Home layout so `.bottom-nav` remains pinned without overflow.
- **C3 (Visible Postcard Filter Pills):** Updated inactive `.album-filter-pills button` from translucent white-on-cream to `#f3e4c3` background with `#5b3211` text and `#c9a165` border (`.on` active `#6b3914` / `#fffaf0`).
- **C4 (Visible Raccoon Speech Bubble):** Raised `.mascot-button.has-quip` to `z-index: 12` and anchored `.tilly-quip` at `bottom: calc(100% - 12px)` with `max-width: min(230px, 68vw)` and `white-space: normal` so tapped quips sit clearly above the raccoon head across viewports without clipping or pin occlusion.
- **C5 (Centralized Difficulty Resolution):** Exported `resolveDisplayDifficulty(level)` in `src/levelDifficulty.ts` and wired it across `GameApp.tsx` (HUD badge, `tier-intro`, and `CountyIntro` prop), `CountyIntro.tsx` (stamp and `aria-label`), and `HomeView.tsx` (stamp and Play button `aria-label`), with `.tier-county-finale` badge styling while leaving `level.difficulty.tier` intact for `src/xp.ts` / `level_meta`.
- **Layout, Copy, Board & AdMob Fixes:**
  - Set `ENABLE_GAMEPLAY_BANNER = false` in `src/brand.ts` to remove persistent AdMob banners from active puzzle play while preserving rewarded ads and post-Continue interstitials.
  - Added `flex-shrink: 0` on `.sa-header` and `.sa-switcher` (`appStyles.css`) to prevent Seasonal Collection (`Christmas Across Iowa`) tab strip collapse.
  - Converted `.chunky` from fixed `height: 52px` to `min-height: 52px; height: auto; padding: 10px 18px; line-height: 1.2;` to prevent multi-line clipping.
  - Moved `.daily-featured-badge` inside `.daily-stop-emblem` (`HomeView.tsx` / `submit.css`), refined `.home-rank-row-wrap` clearance (`ranks.css`), and shifted `FarmScene` horizon barn left to `translate(240 340) scale(0.54)` so it never collides with `.hometown-home-pin`.
  - Positioned `.phone-game > .toast` at `top: calc(68px + var(--safe-top)); bottom: auto;` and `.mechanic-tip-banner` at `bottom: 54px` to avoid collisions with `.tray-more` and `.pollination-goal`; added high-contrast outer cream rim + halo around 1×1 board keys in `BoardRenderer.tsx` for unpulsed visibility.
  - Wrapped `.showdown-fairplay-note` text in `<span>` with `flex-wrap: wrap` (`RanksTab.tsx`, `ranks.css`).
  - Aligned `+25 Coins today on submit · +100 Coins + 1 Sweet Corn when approved!` copy (`HomeView.tsx`, `SubmitPhotoModal.tsx`), fixed `"The Weekly Puzzle and Neighbors' Postcards are always free."` (`src/diesel.tsx`), wrapped Map header stars in `<span className="nowrap">` (`HomeView.tsx`), aligned Passport `.ip-tabs` / `.ip-tab` across narrow viewports (`appStyles.css`), wrapped Settings scrollable content in `.settings-body` inside `.settings-sheet` (`HomeView.tsx`, `appStyles.css`), increased Shop footer padding (`padding: 10px 16px 32px`), and unified `.postcard-trio-row` into a 3-column grid (`Send Thanks`, `Save`, `Share`) with uniform 44px button sizing (`appStyles.css`).
  - Constrained `introLabels()` in `src/countyIntroMap.ts` to safe zoomed viewport bounds with CSS-matched font widths while preserving every chapter's county name, seat, and landmark.
- **Accessibility:** Added `aria-label`s to `.nav-item` buttons (`HomeView.tsx`), replaced `role="img"` on `<svg className="iowa-map">` with `role="group"` plus `role="button"` / `tabIndex={0}` / keyboard handlers on counties & pins (`HomeView.tsx`), and added explicit `id` and `name` attributes to all `<input>`, `<select>`, and `<textarea>` elements across `CommunitySheets.tsx`, `GameApp.tsx`, `HometownHub.tsx`, `IowaPassport.tsx`, `NeighborInviteCard.tsx`, `OffersModal.tsx`, `RanksTab.tsx`, and `SubmitPhotoModal.tsx`.
- **Verification (Phase 5):**
  - `countyIntroMap.ts` 10-chapter label placement check — PASS (10/10 chapters retain county name, seat, and landmark within safe bounds)
  - `npm run build` — PASS
  - `npm run build:admin` — PASS
  - `npm run gameplay:p5:verify` — PASS (6/6)
  - `npm run gameplay:p7:verify` — PASS (6/6)
  - `npm run xp:verify` — PASS

---

## Phase 6 — Weekly Puzzle, Community Integrity & Showdown Eligibility (`C6` & R6)

- **C6 (Weekly Neighbor Puzzle Non-Blocking Single-Tip & Booster Unlock Enforcement):**
  - Updated `src/GameApp.tsx` so `candidateFeatureIntro` (`locked-crate`, `hitched-box`, `hidden-tile`) never opens blocking modal sheets during custom/Weekly puzzles (`isShowdown || isCustom ? null : ...`).
  - Extended `activeMechanicTip` to cover `'locked-crate'`, `'hitched-box'`, and `'hidden-tile'` on custom/Weekly puzzles alongside `'key-lock'`, `'hidden-box'`, and `'frozen-tile'`, and added per-attempt tracking (`weeklyTipIdInAttempt` / `weeklyTipFinishedInAttempt`, reset in `restart(...)`) so at most **one** non-blocking contextual mechanic tip renders per Weekly Puzzle attempt.
  - Enforced campaign booster unlock rules in `boosterUnlocked` (`!isShowdown && (isCustom ? currentLevelId(progress) >= booster.unlockLevel : level.id >= booster.unlockLevel)`), preventing Level 1 players from bypassing `Lv.3`/`Lv.4`/`Lv.6`/`Lv.9` unlock gates on Weekly puzzles while keeping competitive boards identical.
- **Mechanic Audit — Legacy `Padlocked Block` (`isLocked`) vs. `Key & Lock` (`lockKeyId`):**
  - **`Padlocked Block` (`isLocked`):** Tray-tempo lock on an otherwise reachable front-row supply block; pops automatically once any non-locked block from another column dispatches (or via Farm Windmill), rewarding column-sequencing tempo without adding board targets.
  - **`Key & Lock` (`lockKeyId`):** Board-to-tray spatial objective linking a tray block to one or more `keyId` tokens placed on solid board tiles; unlocks only after harvesting all matching keys on the board, creating spatial route planning. Both mechanics serve distinct puzzle roles and remain intact.
- **Past Weekly Spotlights Deduplication & Attribution Sanitization (`src/featured.ts`, `src/HomeView.tsx`, `src/GameApp.tsx`):**
  - Deduplicated `pastFeaturedNeighbors` in `src/featured.ts` across `submissionId`, `weekKeyForDate(day)`, and normalized `photo` (keeping newest).
  - Routed `Past Weekly Spotlights` cards, lightbox payloads, shares (`handleShareArchive`), `featured.ts` loaders (`loadFeatured`, `cachedFeatured`, `featuredLevel`, `sanitizeFeaturedPuzzle`), and Weekly gameplay headers (`weeklyNeighborAttribution`) through `sanitizePostcardCounty`, `sanitizePostcardText`, `sanitizePostcardTitle`, `isIncompletePlaceholderSpotlight`, and `formatCommunityPostcardCredit` so `"Unknown County"`, placeholder `"Iowa photo"` rows, and `"Studio"` never render publicly in titles, metadata, or stories while official photos label cleanly as `"Iowa Classics"`.
- **Hometown Hub Neighbor Perks Restoration (`src/sponsors.ts`, `src/SponsorLockup.tsx`, `src/HometownHub.tsx`, `src/OffersModal.tsx`, `src/HomeView.tsx`):**
  - Decoupled live offer fetching in `useLiveSponsors()` and Hometown Hub / `OffersModal` perk discovery from promotional `ENABLE_SPONSORS` banners, while keeping `<SponsorLockup>` banners and `sponsorTracker` impression telemetry strictly gated off when `ENABLE_SPONSORS === false`.
  - Restricted `LocalSponsorAdapter` fallback in `sponsorService()` strictly to explicit sandbox/sponsor mode (`ENABLE_SPONSORS`, `VITE_ADMIN_DEV_SANDBOX`, or `VITE_SPONSOR_SANDBOX`), ensuring production/unconfigured builds never surface fictional seed businesses as live Neighbor Perks and render honest empty states instead.
- **Seasonal Imagery (`src/seasonalCollections.ts`):**
  - Replaced non-winter cards in `christmas-across-iowa-2026` (`marion-10` tulips, `allamakee-10` summer bluff, `wapello-10` gothic lawn, `madison-10`, `polk-8`) with verified on-disk winter/snow/bare-tree/holiday-light/cozy Iowa official stops: `dickinson-7` (Okoboji Winter Games), `dickinson-4` (snow-covered Abbie Gardner Cabin), `boone-10` (snowy High Trestle Bridge), `madison-3` (Winterset Courthouse with bare trees & string lights), `dubuque-9` (St. Francis Xavier Basilica with bare winter trees), `boone-6` (Moingona station in bare winter woods), `allamakee-5` (Lansing Old Courthouse on bare winter hillside), and `madison-6` (Iowa Quilt Museum).
- **Showdown Sub-Tab & Eligibility Inside Ranks (`src/RanksTab.tsx`, `src/HomeView.tsx`, `src/ranks.css`):**
  - Added a `Prize Board | Showdown 1v1` segmented sub-tab (`RanksSubTab`) at the top of `RanksTab` visible both before and after Level 10, displaying clear eligibility copy (`"Prize Board unlocks at Level 10 — Iowa Showdown 1v1 is unlocked now!"`) and direct Showdown launch from Ranks.
- **Verification (Phase 6):**
  - `npm run build` — PASS
  - `npm run build:admin` — PASS
  - `npm run hometown:verify` — PASS
  - `npm run sponsors:verify` — PASS
  - `npm run gameplay:p11:verify` — PASS (6/6)
  - `npm run xp:verify` — PASS
  - `npm run gameplay:p2:verify` — PASS (10/10)

---

## Phase 7 & Phase 8 Verification Summary

### Permanent Real-Browser Playwright E2E Suite (`npm run test:browser`)
- **Runner & Helpers:** `tests/e2e/run.mjs`, `tests/e2e/helpers.mjs` (`package.json` script `"test:browser": "node tests/e2e/run.mjs"`).
- **Phase Scenarios Verified in Real Chromium:**
  - `tests/e2e/phase1-victory.mjs` — StrictMode Victory lifecycle, Coins / Pop Cans / Sweet Corn / Meta progression non-duplication, and Level 2 unlock.
  - `tests/e2e/phase2-auth.mjs` — Single deduplicated anonymous auth request, identical `user.id` across remounts, non-destructive `thanks_count` & `sponsor_*` metadata preservation, and local vs. server-confirmed meta claim separation.
  - `tests/e2e/phase3-billing-timing.mjs` — Production web Clean Water Pass non-simulation integrity, honest store-required UI, and `1x` vs. `2x` competitive timing parity on both `vite preview` and Dev StrictMode.
  - `tests/e2e/phase4-pacing.mjs` — Organic `1x` browser clears across all 10 Madison County levels (`Lv 1–3` in 33–34s normalized, `Lv 4–10` in 44–60s normalized, attempt 1 booster-free).
  - `tests/e2e/phase5-visual-a11y.mjs` — Multi-viewport layout, persistent bottom nav, centered modals, Tilly speech bubble visibility, removed gameplay AdMob banner, `resolveDisplayDifficulty` parity, and accessible labels/form IDs across mobile, tablet, and desktop.
  - `tests/e2e/phase6-weekly-community.mjs` — C6 single non-blocking Weekly Puzzle tip & campaign booster unlock gates, Ranks Showdown sub-tab before Level 10, Hometown Hub Neighbor Perks decoupling, *Christmas Across Iowa* verified winter imagery, and zero `Unknown County` / `Studio` leaks in `Past Weekly Spotlights`.
  - `tests/e2e/phase7-mechanics-resume.mjs` — Real Chromium gameplay verification of `Failure & Retry`, `Refresh Resume` mid-run checkpoint recovery, `Mystery Basket` reveal flow, `Key & Lock` board-key unlock flow, and `Frozen Tile` two-hit collection.

### Additive Supabase Migrations Prepared (Not Auto-Applied to Production)
- `supabase/migrations/20261228000000_reconciliation_audit_and_schema_cache.sql` — Idempotent reconciliation ensuring schema-cache reload (`NOTIFY pgrst, 'reload schema'`), grants, and audited metadata/notification/claim/seasonal schema consistency.
- *(Superseded & removed in Critical Correction below: `20261228010000_early_level_meta_pacing.sql` was removed after restoring Madison County 1–10 full-size artwork; `supabase/seed-level-meta.sql` was regenerated directly for the restored 100-level campaign.)*

### Modified & Added Files Across Phases 1–7
- **Phase 1 (Victory Lifecycle & Local Reconciliation):** `src/GameApp.tsx`, `src/victoryCommit.ts`, `src/progress.ts`, `docs/gameplay-implementation.md`.
- **Phase 2 (Auth Singleton, Fallback Queries, Claims & Schema Audit):** `src/supabase.ts`, `src/leaderboard.ts`, `src/referrals.ts`, `src/showdown.ts`, `src/sponsors.ts`, `src/featured.ts`, `src/communityPhotos.ts`, `src/metaProgression.ts`, `src/metaRewardSync.ts`, `src/DailyMailModal.tsx`, `src/notificationPrefs.ts`, `src/submissions.ts`, `supabase/schema.sql`, `supabase/migrations/20261228000000_reconciliation_audit_and_schema_cache.sql`, `docs/gameplay-implementation.md`.
- **Phase 3 (Billing Integrity & Competitive Timing):** `src/billing.ts`, `src/HomeView.tsx`, `src/GameApp.tsx`, `src/game.ts`, `src/BoardRenderer.tsx`, `scripts/verify-gameplay-p4.mjs`, `docs/gameplay-implementation.md`.
- **Phase 4 (Early-Level Pacing Lv 1–10):** `src/art/campaign-art.json`, `src/campaign-tuning.json`, `src/levels.ts`, `reports/level-audit.json`, `supabase/seed-level-meta.sql`, `supabase/migrations/20261228010000_early_level_meta_pacing.sql`, `docs/gameplay-implementation.md`.
- **Phase 5 (Navigation, Visuals, Copy, Board Key & Accessibility):** `src/brand.ts`, `src/levelDifficulty.ts`, `src/GameApp.tsx`, `src/CountyIntro.tsx`, `src/countyIntroMap.ts`, `src/BoardRenderer.tsx`, `src/HomeView.tsx`, `src/diesel.tsx`, `src/Postcard.tsx`, `src/SeasonalAlbumModal.tsx`, `src/IowaPassport.tsx`, `src/RanksTab.tsx`, `src/SubmitPhotoModal.tsx`, `src/OffersModal.tsx`, `src/HometownHub.tsx`, `src/CommunitySheets.tsx`, `src/NeighborInviteCard.tsx`, `src/appStyles.css`, `src/boost.css`, `src/ranks.css`, `src/submit.css`, `docs/gameplay-implementation.md`.
- **Phase 6 (Weekly Puzzle, Community, Seasonal, Perks & Ranks Showdown):** `src/GameApp.tsx`, `src/featured.ts`, `src/HomeView.tsx`, `src/postcardAttribution.ts`, `src/HometownHub.tsx`, `src/OffersModal.tsx`, `src/SponsorLockup.tsx`, `src/sponsors.ts`, `src/seasonalCollections.ts`, `src/RanksTab.tsx`, `src/ranks.css`, `docs/gameplay-implementation.md`.
- **Phase 7 & Suite Infrastructure:** `package.json`, `tests/e2e/run.mjs`, `tests/e2e/helpers.mjs`, `tests/e2e/phase1-victory.mjs`, `tests/e2e/phase2-auth.mjs`, `tests/e2e/phase3-billing-timing.mjs`, `tests/e2e/phase4-pacing.mjs`, `tests/e2e/phase5-visual-a11y.mjs`, `tests/e2e/phase6-weekly-community.mjs`, `tests/e2e/phase7-mechanics-resume.mjs`, `docs/gameplay-implementation.md`.

---

## Critical Correction — Original Mosaic Artwork & County-Based Rolling Difficulty Restoration (2026-12-27)

### Problem Addressed
Phase 4 shrunk all 10 Madison County mosaics (`madison-1`..`madison-10`) from `20×20`–`36×36` down to `12×12`–`14×14` (`96`–`143` tiles) to hit hard `20–40s` / `30–60s` clock caps, degrading recognizable landmark silhouettes into unrecognizable blobs. Additionally, Project 5's universal 10-step rhythm override (`Step 2 -> Normal`, `Step 4 -> Hard`, `Step 5 -> Easy`, `Step 7 -> Normal`, `Step 9 -> Normal`) and Project 8's mandatory mechanic percentage quotas conflicted with the original county-based rolling difficulty design.

### 1. Exactly What Was Recovered
- **Original Madison County Artwork (`src/art/campaign-art.json`):** Restored verbatim from `HEAD` (`0` diff lines vs. `HEAD`). All 90 Warren–Dubuque mosaics were already bit-for-bit identical to `HEAD` and untouched.
  - `madison-1` (Cutler-Donahoe Covered Bridge): `26×26`, 676 tiles, 8 colors
  - `madison-2` (Birthplace of the Red Delicious): `20×20`, 220 tiles, 5 colors
  - `madison-3` (Madison County Courthouse): `28×28`, 784 tiles, 8 colors
  - `madison-4` (Hogback Covered Bridge): `28×28`, 728 tiles, 7 colors
  - `madison-5` (John Wayne Birthplace): `27×27`, 399 tiles, 5 colors
  - `madison-6` (Iowa Quilt Museum): `26×26`, 426 tiles, 6 colors
  - `madison-7` (Covered Bridge Festival): `24×24`, 345 tiles, 7 colors
  - `madison-8` (Pammel Park Limestone): `34×34`, 1,156 tiles, 7 colors
  - `madison-9` (Clark Tower): `35×35`, 933 tiles, 7 colors
  - `madison-10` (Roseman Covered Bridge): `36×36`, 1,224 tiles, 9 colors
- **Original Madison County Tuning (`src/campaign-tuning.json`):** Restored `madison-1`..`madison-10` verbatim from `HEAD` (`seeds`, `tiers`, `layerSpan`, `scramble`, `scrambleRate`, `traps`, `minBlock`, `maxBlock`, `variant`), preserving 100% historical `v2` replay-proof compatibility.
  - *Queue Evaluation on `madison-1` (`26×26`, 676 tiles):* Evaluated gentler queues (`minBlock: 24..72`, 30 blocks -> ~11% faster; `32..96`, 28 blocks -> ~18% faster) before locking `HEAD` tuning (`36` blocks, `0%` careful/casual/random loss, `0` crumbs) so `v2` replay proofs and original board/queue balance stay 100% intact while `madison-2` (`20×20`, 220 tiles, 12 blocks) provides a naturally brisk early breather.
- **Original County-Based Rolling Difficulty Progression (`src/levelDifficulty.ts`, `src/levels.ts`):**
  - Replaced the artificial universal step override with `rollingCountyDifficultyTag(chapterStep, tier)` (`county_finale` on Step 10; exact `tierToDifficultyTag(tier)` on Steps 1–9).
  - Updated the default template `COUNTY_RHYTHM_10_STEP` for untuned/future counties to the genuine rolling curve: `['easy', 'easy', 'normal', 'normal', 'normal', 'normal', 'hard', 'hard', 'very_hard', 'county_finale']` (every county opens on Steps 1–2 Easy as a natural recovery reset, ramps through Normal and Hard toward Super Hard / County Finale, and resets to Easy in the next county).
- **Leaderboard `level_meta` Alignment (`supabase/seed-level-meta.sql`):** Regenerated from restored live `LEVELS` (`madison-1..10` tiles `220..1,224`, `min_clear_seconds: 10..55`) and removed obsolete unapplied `supabase/migrations/20261228010000_early_level_meta_pacing.sql`.

### 2. Constraints Removed
- Removed the artificial universal 10-step rhythm override (`Step 2 -> Normal`, `Step 4 -> Hard`, `Step 5 -> Easy`, `Step 7 -> Normal`, `Step 9 -> Normal`).
- Removed mandatory percentage-based mechanic distribution quotas as pass/fail gates in `scripts/verify-gameplay-p8.mjs` (retained descriptive reporting only).
- Removed hard early-level completion-time failure caps in `tests/e2e/phase4-pacing.mjs`, treating completion-time bands as flexible guidance while asserting authentic full mosaic resolution (`20×20`..`36×36`), booster-free solvability, human-information solvability, and real organic browser completion.

### 3. Improvements Intentionally Retained (Zero Unrelated Rollbacks)
- All 9 verified non-Madison `variant` tweaks in `src/campaign-tuning.json` (`allamakee-6/7/9`, `boone-4`, `dickinson-3/9`, `dubuque-6`, `wapello-7`, `warren-7`) keeping Projects 6–8 100% solvable in real-engine replay.
- All Gameplay Projects 1–12 features: continuous Victory Reveal & idempotent reward commit, FTUE & helpful deadlock diagnosis, restrained Effects Hierarchy, non-double-counting competitive timing & 4-condition Final Harvest & anti-rollback Puzzle Resume, honest solver & level intelligence audit, Mystery Baskets, Key & Lock, 2-hit Frozen Tiles, unified economy / Daily Mail / Daily Missions / Weekly Road Trip, Iowa Passport & Raccoon Wardrobe, Seasonal Postcard Collections, and PostHog telemetry + safe feature flags.
- All Teamwork QA Phases 1–7 fixes: C1 StrictMode Victory repair, C2 persistent bottom nav & scroll reset, C3 visible postcard tabs, C4 unobstructed raccoon speech bubble, C5 centralized `resolveDisplayDifficulty(level)` (now showing honest rolling tiers, e.g. `"Very Hard"` on `madison-9`), C6 Weekly Puzzle single non-blocking tip & campaign booster locks, Phase 2 auth deduplication & Supabase schema reconciliation, Phase 3 production billing lock & competitive timing verification, Phase 5 visual/a11y polish & gameplay AdMob banner removal, Phase 6 spotlight deduplication / Hometown Hub Perks / *Christmas Across Iowa* winter imagery / Ranks Showdown sub-tab, and Phase 7 permanent Playwright E2E suite.
- Canonical level IDs (`1..100`), `LEGACY_CAMPAIGN_LEVELS`, `src/xp.ts` reward math, Daily Harvest SHA-256 board hash, and original raccoon routing & collection mechanics remain 100% untouched.

### 4. Sequential Verification Results (Post-Restoration)
- `node scripts/verify-levels.mjs --quick` — PASS (exit 0; 100/100 `win | win`, 0 crumb blocks, median finale tail `5.61s`)
- `npm run levels:verify` (full 200-run audit) — PASS (exit 0; `100/100 solved_booster_free`, `0 unverified_timeout`, `0 unsolvable`, `100/100 humanSolvable`, `0 blindGuessRisk`, `0 tinyCrumbBlocks`, Daily Harvest SHA-256 exact, median finale tail `5.61s <= 6s`, p90 `8.02s`, fresh `reports/level-audit.json`)
- `npm run build` (`tsc -b && vite build`) — PASS (exit 0)
- `npm run build:admin` (`tsc -b && vite build --config vite.admin.config.ts`) — PASS (exit 0; bundled fresh `reports/level-audit.json`)
- `npm run xp:verify` — PASS (exit 0)
- `npm run admin:verify` — PASS (exit 0)
- `npm run sponsors:verify` — PASS (exit 0)
- `npm run hometown:verify` — PASS (exit 0)
- `npm run economy:simulate` — PASS (exit 0)
- `npm run gameplay:verify` (all P1–P12 suites) — PASS (exit 0; all 12/12 suites passed in 133.2s; P12 re-verified post-200-run audit)
- Live Browser E2E (Dev StrictMode):
  - `phase4` — PASS (all 10 Madison mosaics verified `20×20`..`36×36` & rolling tiers; organic `2x` clears: `madison-1` `26×26` 676 tiles `wall2x=87.0s / norm=180s`, `madison-2` `20×20` 220 tiles `wall2x=47.2s / norm=104s`, `madison-3` `28×28` 784 tiles `wall2x=104.8s / norm=218s`)
  - `phase5` — PASS (all 5 viewports, C2/C3/C4, C5 `"Very Hard"` on Level 9, AdMob absent, a11y)
  - `phase3` — PASS (`1x idle(4s)=4.0s`, `2x idle(4s)=4.0s`, `pauseDelta=0.0s`, `1xMove=22.3s (norm 22s)` vs `2xMove=11.3s (norm 22s)`)
  - `phase7` — PASS (Failure/Retry on restored `madison-4`, Refresh Resume on restored `madison-2`, Mystery Basket Lv 23, Key & Lock Lv 43, Frozen Tile Lv 63)
  - `phase1 --scenarios=1,5,11` — PASS (first-time Lv 1 `26×26` 3★ + Lv 2 unlock, Lv 2 `1x`/`2x` `94.1s`/`48.4s`, Lv 10 `36×36` Roseman Bridge County Finale + Lv 11 unlock)
- `npx cap sync` — PASS (exit 0; synced Android & iOS in 0.895s)

---

## Critical Gameplay Restoration — Original Raccoon Routing & Cube Collection Mechanics (2026-12-27)

### Protected Permanent Routing & Cube Collection Specification
The following invariants are **permanently locked** across all future gameplay, visual polish, mechanic, speed, and Final Harvest changes. Any pull request touching `src/game.ts`, `src/BoardRenderer.tsx`, or collector movement MUST pass `npm run routing:verify`.

1. **Authoritative Engine Ownership (`src/game.ts`):**
   - The simulation engine (`computeReach`, `bestApproach`, `pathTo`, `refreshAccessibility`, `spawnTick`, `advanceCollectors`) is the **sole authority** for cube accessibility, targeting priority, reservation, perimeter-road entry/exit, off-road collection segment, return route, and collection completion.
   - `BoardRenderer.tsx` MUST strictly follow `collector.path` and MUST NEVER re-route collectors, invent diagonal line-of-sight shortcuts, recompute routes on `'returning'`, compress/stretch path lengths, or group unrelated collectors with cross-route lag (`displayRoute()` and `streamGroups` are permanently banned).
2. **Perimeter-Road-First Navigation (`computeReach` / `pathTo`):**
   - **Phase A (Static Perimeter Road BFS):** Compute shortest distance strictly along the 4-sided perimeter gravel road (`x = -1`, `x = size`, `y = -1`, `y = size`) from the picnic basket (`{ x: floor(size / 2), y: size }`), preferring left-road ties (`viaLeft <= viaRight`, matching historical commit `8894a19`). Cached per `(size, dual)`.
   - **Phase B (Shortest-Off-Road Multi-Source BFS):** Seed all perimeter road cells ordered by `(roadDist asc, px asc, py desc)` and expand strictly through `EMPTY` interior cells. Every accessible `SOLID` tile selects its adjacent approach minimizing `(offRoadDist asc, roadDist asc, exitX asc, exitY desc)`.
   - **Guarantee:** Even when the center of a board is 90%+ empty (including the final cubes in Final Harvest), raccoons ALWAYS ride the perimeter road to the closest valid edge exit before turning inward—never cutting across empty board space as an unrestricted highway—while preserving concave-pocket accessibility via shortest valid `EMPTY`-cell detours (zero occupied-cube crossings).
   - **Exact Return Mirror:** Upon collecting a cube (`phase: 'outbound' -> 'returning'`), `collector.path` reverses point-for-point (`[...collector.path].reverse()`), returning directly to the exact same `roadExit` and following the perimeter road back to the picnic basket.
3. **Deterministic Targeting & Reservation Integrity (`spawnTick` / `settle`):**
   - Select accessible matching `SOLID` cubes (`tile.colorId === slot.colorId && tile.state === 'SOLID' && tile.isAccessible && !tile.isSealed`) prioritizing closest total distance (`reach.dist` asc), then bottom-up closer to the picnic basket (`r` desc), then left-to-right (`c` asc).
   - Reserve normal cubes immediately (`state = 'RESERVED'`); never allow duplicate normal-cube reservations across simultaneous same-color holding slots.
   - Preserve 2-unit Frozen Tile accounting (`frostHealth: 2 -> 1 -> 0` with zero same-tick double-claims).
4. **Renderer Waypoint Fidelity & Frame Sync (`src/BoardRenderer.tsx`):**
   - Synchronize `current.game` with `renderGame` inside `draw()` immediately after `advanceNormalizedClockAndSimulation()` steps `liveGame`, eliminating `1x`/`2x`/Final Harvest sawtooth jitter.
   - Sample positions directly along `collector.path` via `sampleAuthoritativeRoutePoint(path, progressAt, size)` with tight quadratic Bezier corner rounding (`ROUTE_CORNER_RADIUS = 0.36`, restored from commit `06ff335`) applied strictly within `±0.36` steps of genuine 90° turns.
   - Straight perimeter-road runs stay locked on exact road centerlines (`x = 17 | 403`, `y = 17 | 403`); displayed positions never cut diagonally across corners or penetrate occupied cubes.
5. **Speed & Final Harvest Parity:**
   - `1x`, `2x`, and `Final Harvest` (`playbackMultiplier = 6x` visual sweep around the full perimeter road, preserving `< 6s` median finale cadence) MUST execute identical `1x`-normalized simulation steps, targets, perimeter-road waypoints, basket returns, competitive timing (`competitiveTimeMs`), and `ReplayProof` hashes. Showdown remains strictly locked to `1x` with zero Final Harvest.
6. **Development-Only Diagnostic Overlay:**
   - `showRoutingDebug` / `drawDevRoutingOverlay` (reserved cubes, road segment, road entry/exit markers, off-road/return segments, target crosshair, individual raccoon click/dropdown inspector) MUST remain disabled by default and strictly gated behind `import.meta.env.DEV`.

### Permanent Regression Requirements
- `npm run routing:verify` (`scripts/verify-routing.mjs`) MUST remain passing on every change, covering all 24 required routing scenarios, historical commit `8894a19` straight-ray fixture parity, and production `sampleAuthoritativeRoutePoint` renderer waypoint/collision checks.
- Real browser recordings archived locally under `reports/routing-recordings/` (`manifest.json`, 7 full end-to-end WebM + milestone PNG runs: Level 75 `2x` + Dev Routing Overlay, Level 75 `1x`, Level 1 `1x`, Level 11 `2x`, Level 23 Mystery Basket `2x`, Level 43 Key & Lock `2x`, Level 63 Frozen Tiles `2x`).

### Sequential Verification Results (Post-Routing Restoration)
- `npm run build` (`tsc -b && vite build`) — PASS (exit 0)
- `npm run routing:verify` — PASS (exit 0; all 20 checks covering all 24 required routing scenarios + `8894a19` fixture parity + renderer waypoint fidelity)
- `npm run levels:verify` (full 200-run audit) — PASS (exit 0; `100/100 solved_booster_free`, `0 unverified_timeout`, `0 unsolvable`, `100/100 humanSolvable`, `0 blindGuessRisk`, `0 tinyCrumbBlocks`, Daily Harvest SHA-256 exact, median finale tail `5.72s <= 6s`, p90 `8.35s`)
- `npm run build:admin` — PASS (exit 0; bundled refreshed `reports/level-audit.json`)
- `npm run xp:verify` — PASS (exit 0)
- `npm run admin:verify` — PASS (exit 0)
- `npm run sponsors:verify` — PASS (exit 0)
- `npm run hometown:verify` — PASS (exit 0)
- `npm run economy:simulate` — PASS (exit 0)
- `npm run gameplay:verify` (all P1–P12 suites) — PASS (exit 0; all 12/12 suites passed in 207.2s)
- Browser E2E (`npm run test:browser` + production preview `phase3`):
  - Phase 1 Victory Suite (11/11 scenarios: Lv 1 first-time, Lv 1 replay, Lv 9 without Final Harvest `usedCombine=true, sawFinalHarvest=false`, Lv 2 Final Harvest, `1x`/`2x` clears `111.0s`/`60.3s`, Lv 3 Picnic Basket booster, immediate refresh, offline clear, failed photo fallback, Lv 1->2->3 chain, Lv 10 `36×36` Madison County Finale) — PASS
  - Phase 2 Auth & Supabase Reconciliation — PASS
  - Phase 3 Competitive Timing (`1x idle=4.0s`, `2x idle=4.0s`, `pauseDelta=0.0s`, `1xMove=22451ms (norm 22s)`, `2xMove=11320ms (norm 22s)`) & Production Billing Gate (`vite preview`) — PASS
  - Phase 4 Restored Mosaic & Rolling Pacing — PASS
  - Phase 5 Visual, Navigation & A11y (all 5 viewports) — PASS
  - Phase 6 Weekly Puzzle, Community & Hub — PASS
  - Phase 7 Mechanics & Resume (Failure/Retry, Refresh Resume, Lv 23 Mystery, Lv 43 Key & Lock, Lv 63 Frozen) — PASS
- `npx cap sync` — PASS (exit 0; synced Android, iOS & Web in 0.848s)
