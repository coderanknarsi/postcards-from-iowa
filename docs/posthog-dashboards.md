# PostHog Analytics & Safe Experimentation Blueprint — Postcards from the Midwest

PostHog is the **single source of truth** for behavioral analytics, retention cohorts, first-session funnels, level drop-off, ad impact, currency balance monitoring, and safe A/B feature flags. Supabase remains strictly for authoritative player state, leaderboards, community photos, sponsors, and server-verified reward claims.

---

## Privacy, Identity & Environment Guardrails

- **Anonymous Only (Zero PII):** No email, full name, phone, street address, raw IP (`ip: false`, `property_denylist: ['$ip']`), or GPS coordinates ever leave the device. `sanitizeAnalyticsProps()` in `src/analytics.ts` strips forbidden PII keys and email/coordinate patterns before `posthog.capture()`.
- **No Autocapture / No Session Replay:** `capture_pageview: false`, `autocapture: false`, `disable_session_recording: true`.
- **Clean Dev vs. Prod Isolation:**
  - Every event carries super-properties: `app_version`, `edition` (`IA`), `environment` (`production` | `staging` | `development`), `platform` (`ios` | `android` | `web`), `native` (`boolean`), plus active safe experiment variants (`exp_*`).
  - Local `npm run dev` web sessions and automated webdriver/Node runs are automatically blocked from polluting production PostHog unless `VITE_POSTHOG_ENABLE_DEV=true`.
  - Capacitor native Android/iOS builds always track normally when `VITE_POSTHOG_KEY` is present in the build environment.
- **Identity Reset:** `Settings -> Reset Progress` calls `resetAnalyticsIdentity()` (`posthog.reset(true)`) and `resetExperimentCache()`.
- **Ad-Switch Abandonment Protection:** `app_backgrounded` and `game_resumed` explicitly set `during_ad_display: true` (`source: 'ad_return'`) whenever a rewarded or interstitial ad is active. Always filter `during_ad_display = false` when analyzing genuine player exits or session abandonment.

---

## Dashboard 1: First-Session Funnel

**Goal:** Measure how smoothly brand-new players move from opening the app to completing their first 5 postcards, finishing Madison County (Level 10), and returning on Day 1.

- **Filter:** `environment = production`
- **Funnel Steps (Ordered, Conversion Window: 7 days for full journey / 24h for Day-0 onboarding):**
  1. `app_opened`
  2. `level_started` where `level_id = 1` (or `level_key = 'madison-1'`)
  3. `level_completed` where `level_id = 1`
  4. `level_started` where `level_id = 2`
  5. `level_completed` where `level_id = 3`
  6. `level_completed` where `level_id = 5`
  7. `county_finale_completed` (first county completed — Madison County)
  8. `app_opened` (at least 18 hours after Step 1 — D1 Return)
- **Recommended Breakdowns:** `platform`, `exp_victory_anim_ms`, `exp_mystery_clues_enabled`

---

## Dashboard 2: Cohort Retention & Engagement

**Goal:** Track sticky habit formation and session momentum across mobile and web cohorts.

| Metric | PostHog Configuration | Concerning | Healthy | Excellent |
| :--- | :--- | :---: | :---: | :---: |
| **D1 Retention** | Retention insight: `app_opened` -> `app_opened` (Day 1) | `< 28%` | `35% – 45%` | `> 48%` |
| **D3 Retention** | Retention insight: Day 3 | `< 16%` | `22% – 30%` | `> 33%` |
| **D7 Retention** | Retention insight: Day 7 | `< 10%` | `15% – 22%` | `> 25%` |
| **D14 Retention** | Retention insight: Day 14 | `< 6%` | `10% – 15%` | `> 18%` |
| **D30 Retention** | Retention insight: Day 30 | `< 4%` | `7% – 12%` | `> 14%` |
| **DAU / WAU / MAU & Stickiness** | Trends: Unique users of `app_opened` (`DAU / MAU`) | `< 12%` | `18% – 28%` | `> 32%` |
| **Levels / Session** | Formula: `count(level_completed) / count(app_opened)` | `< 2.0` | `3.0 – 5.0` | `> 5.5` |
| **Next-Level Start Rate** | Funnel: `victory_reveal_viewed` -> `next_level_started` (within 5 min) | `< 62%` | `72% – 82%` | `> 85%` |

- **Abandonment Filter Check:** Pair with `app_backgrounded` filtered to `during_ad_display = false` and `screen = 'game'` to isolate true mid-puzzle drop-offs from OS ad transitions.

---

## Dashboard 3: Level Health & Drop-Off

**Goal:** Pinpoint frustrating difficulty spikes, holding-slot traps, and excessive booster/rescue reliance per campaign level. Compare live PostHog telemetry side-by-side with the Operations Console's **Level Quality & Health** static audit (`reports/level-audit.json`).

- **Filter:** `mode = 'campaign'`, `environment = 'production'`
- **Insight 3A — First-Attempt Success Rate by Level:**
  - Breakdown by `level_id` (and `level_key` / `county_id` / `difficulty`)
  - Formula: `count(level_completed where attempt_number = 1) / count(level_started where attempt_number = 1)`
- **Insight 3B — Retry Rate & Failure Cause by Level:**
  - `level_failed` broken down by `level_id` and `failure_reason` (`slots_full_blocked` vs. `slots_full`)
  - Avg `percent_cleared` and avg `tiles_remaining` per `level_id` (high `percent_cleared > 85%` with high retries indicates late-board deadlock traps).
- **Insight 3C — Booster & Rescue Dependency:**
  - `level_completed` broken down by `level_id`: `% where used_booster = true`, `% where rescue_used = true`, avg `boosters_used`
  - `rescue_used` broken down by `method` (`ad` | `coins` | `extra_slot_booster` | `pickup_booster`)
- **Insight 3D — Median Clear Duration:**
  - `level_completed` median `normalized_active_time_ms` broken down by `level_id` and `difficulty`
- **Insight 3E — Level Abandonment:**
  - Funnel per `level_id`: `level_started` -> (`level_completed` OR `level_failed`), excluding sessions where `app_backgrounded` had `during_ad_display = true`.

---

## Dashboard 4: Postcard, Community & Meta-Progression

**Goal:** Measure emotional delight in the Iowa scrapbook loop, neighbor photo participation, and meta-progression pull.

- **Postcard Reveal Engagement:**
  - `victory_reveal_viewed` -> `postcard_enlarged`, `postcard_flipped` (`side = 'back'`), `postcard_shared` (`mode = 'image' | 'text'`)
  - `victory_continued`: `% where accelerated = true` and median `reveal_duration_ms`
- **Neighbor Photos & Scrapbook Loop:**
  - `photo_submitted` (by `county`), `community_photo_prompt_tapped` (by `moment`), `community_resubmit_started`
  - `community_postcard_viewed` (by `source`: `hometown_hub`, `county_gallery`, `roadside`, `weekly_spotlight`, `album`), `community_thanks_sent`, `community_postcard_favorited`, `community_postcard_shared`, `community_county_gallery_opened`, `community_home_county_set`, `community_past_weekly_replayed`
  - **Completed-County Revisits:** `community_county_gallery_opened` or `community_postcard_viewed` (`source = 'hometown_hub'`) among users who previously triggered `county_finale_completed`.
- **Daily Mail, Missions, Passport & Seasonal Events (Projects 9–11):**
  - `daily_mail_claimed` (by `day_number`, `cycle_number`)
  - `daily_mission_claimed` (split by `is_all_complete_bonus = true | false` and `mission_kind`)
  - `weekly_roadtrip_claimed` (by `stop_id`)
  - `iowa_passport_opened` (by `source` & `tab`: `overview`, `stamps`, `seasonal`, `wardrobe`)
  - `county_finale_completed` (by `county` & `mastery_tier`: `bronze` | `silver` | `gold`)
  - `raccoon_wardrobe_equipped` (by `slot` & `item_id`)
  - `seasonal_collection_opened` -> `seasonal_collection_started` -> `seasonal_postcard_cleared` -> `seasonal_collection_completed` (broken down by `collection_id` and `completion_mode = 'live' | 'archive'`)

---

## Dashboard 5: Ad Impact & Economy Health

**Goal:** Ensure ads never crush retention and free meta-progression Coins/Boosters/Sweet Corn never trigger runaway inflation.

- **Ad Fill & Funnel:**
  - `ad_requested` -> `ad_displayed` -> `ad_dismissed` / `ad_completed` (broken down by `ad_format = 'interstitial' | 'rewarded'` and `placement`)
  - `ad_failed` broken down by `reason` (`stale_transition`, `prepare_error`, `show_error`, `no_presenter`)
- **Post-Ad vs. Ad-Free Next-Level Start Rate (Critical Guardrail):**
  - Compare `victory_continued` -> `next_level_started` split by `had_interstitial = true` vs. `had_interstitial = false` (and `had_roadside_postcard = true`).
  - Monitor `app_backgrounded` (`during_ad_display = false`) within 30s after `ad_dismissed` (`ad_format = 'interstitial'`).
- **Rewarded-Ad Participation & Clean Water Pass:**
  - Unique users triggering `ad_completed` (`placement in ['rescue', 'booster', 'diesel', 'double_coins', 'speed']`) / DAU
  - `supporter_pass_viewed` (by `surface`) -> `supporter_pass_purchased` (by `plan`)
- **Economy Sources vs. Sinks (Coins, Boosters, Sweet Corn):**
  - `currency_earned` sum(`amount`) broken down by `currency` (`coins` | `boosters` | `sweet_corn`) and `source` (`level_campaign`, `daily_mail`, `daily_mission`, `daily_mission_bonus`, `weekly_roadtrip`, `county_complete`, `clean_clear_drop`, `photo_submission_daily`, `rewarded_ad_*`)
  - `currency_spent` sum(`amount`) broken down by `currency` and `source` (`buy_booster_*`, `puzzle_*`, `revive_slots`, `refill_sweet_corn`, `level_loss`)
  - Median `balance_after` on `currency_earned` (`currency = 'coins'`) across player tenure cohorts to detect Coin hoarding or starvation.

---

## Section 6: Starter Safe A/B Experiments (`src/experiments.ts`)

All experiments MUST use the **6 strictly allowlisted keys** enforced by `src/experiments.ts`. PostHog flags **cannot** touch scoring, Pop Can math, prize eligibility, or puzzle solvability.

| PostHog Feature Flag Key | Default | Allowed Values / Bounds | Primary Metric | Guardrail Metrics | Min Sample Size Caution |
| :--- | :---: | :--- | :--- | :--- | :--- |
| `interstitial_min_levels` | `2` | Integer `2..5` (never `< 2`) | Ad revenue / DAU & D7 Retention | Post-ad `next_level_started` rate | ≥ 1,000 eligible players/variant (Lv 6+) & ≥ 14 days |
| `interstitial_cooldown_min` | `5` | Integer `3..15` minutes | Sessions / user & D7 Retention | `ad_dismissed` exit rate | ≥ 1,000 eligible players/variant & ≥ 14 days |
| `victory_anim_ms` | `2800` | Integer `1600..3600` ms | `next_level_started` rate | `postcard_enlarged`, `postcard_flipped`, `victory_continued.accelerated` | ≥ 800 players/variant & ≥ 7 days |
| `daily_mission_count` | `3` | Integer `2..3` missions | `daily_mission_claimed` (`is_all_complete_bonus`) & D3/D7 Retention | Coins earned/day (`currency_earned`) | ≥ 1,000 players/variant & ≥ 14 days |
| `mystery_clues_enabled` | `true` | `true` \| `false` | `next_level_started` conversion | Levels / session | ≥ 800 players/variant & ≥ 7 days |
| `weekly_progress_surface` | `'both'` | `'both'` \| `'victory_only'` \| `'mailbox_only'` | `weekly_roadtrip_claimed` completion & D7 Retention | `next_level_started` pacing | ≥ 1,000 players/variant & ≥ 14 days |

**Experiment Hygiene Cautions:**
- Never read significance before reaching minimum sample size AND spanning at least one full Mon–Sun `America/Chicago` weekly cycle (to avoid weekend bias).
- Check Sample Ratio Mismatch (SRM) in PostHog before trusting variant lifts.
- Keep `VITE_POSTHOG_KEY` unset or `VITE_POSTHOG_ENABLE_DEV=false` during QA/dev sessions so test toggles never contaminate live experiment exposures.
