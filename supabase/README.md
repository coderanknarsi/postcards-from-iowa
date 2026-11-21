# Supabase setup: Player App + Private Vercel Operations Console

Supabase backs both the mobile player app (`npm run build` → `dist`) and the separate private desktop Operations Console (`npm run build:admin` → `dist-admin`, deployed on Vercel). All admin tools have been removed from the mobile player bundle (`dist`) and now enforce **owner allowlist (`public.admins`) + verified TOTP MFA (`aal2`)** inside PostgreSQL Row-Level Security (`public.is_admin()`).

Until Supabase is connected:
- Release builds run cleanly offline and never fall back to fictional prizes, neighbor standings, or sponsors.
- Local development (`npm run dev:admin`) offers an explicit **Local Dev Sandbox** mode to test photo quantization, isolated puzzle playtesting, sponsor scheduling, coupon validation, and proof-of-performance reports before connecting Supabase.

## Recommended two-project layout (Staging + Production)

Create **two** free/pro Supabase projects in a US region near Iowa (e.g. `us-east-2`) so Vercel Preview deployments never touch live player standings or coupon pools:
1. `postcards-from-iowa-staging` → wired to **Vercel Preview** (`VITE_ADMIN_ENV=staging`)
2. `postcards-from-iowa-prod` → wired to **Vercel Production** (`VITE_ADMIN_ENV=production`) and your mobile Play Store release build

Run steps 2–8 below on Staging first, verify end-to-end, then repeat on Production.

## One-time setup per Supabase project (~15 minutes)

1. **Create the project** at <https://supabase.com> → New project (`us-east-2`). Save the database password securely.
2. **Apply schema, MFA policies, atomic RPCs, and storage buckets:** Dashboard → **SQL Editor** → New query → paste all of [`schema.sql`](./schema.sql) → **Run**.
   - `schema.sql` is idempotent and safe to re-run.
   - If upgrading an older project, [`migrations/20260401000000_admin_console_and_contracts.sql`](./migrations/20260401000000_admin_console_and_contracts.sql) applies the incremental MFA (`aal2`), append-only non-PII `admin_audit_log`, and atomic admin RPC updates.
3. **Configure Authentication & TOTP MFA:**
   - Authentication → **Sign In / Providers** → **Email** → **disable** *Allow new users to sign up* (only owner accounts added manually can sign in with email + password).
   - Authentication → **Providers** → **Anonymous Sign-Ins** → **enable** *Allow anonymous sign-ins* (used by players joining the Level 10+ Pop Cans Leaderboard).
   - Authentication → **Multi-Factor Authentication (MFA)** → **enable** *TOTP (App Authenticator)*. Every `public.is_admin()` check in PostgreSQL requires JWT `aal = 'aal2'`.
   - Authentication → **URL Configuration** → set **Site URL** to your private Vercel Admin Console domain (e.g. `https://ops.yourdomain.com`) and add `http://localhost:5174/**` + `https://*.vercel.app/**` (for Preview builds) to **Redirect URLs**.
4. **Create your owner account & allowlist it:**
   - Authentication → **Users → Add user** → enter your email + strong password and tick *Auto Confirm User*.
   - In the **SQL Editor**, add your user UUID to `public.admins`:
   ```sql
   insert into public.admins (user_id, label)
   select id, 'Owner' from auth.users where email = 'you@example.com'
   on conflict (user_id) do nothing;
   ```
5. **Seed level plausibility floors:** run [`seed-level-meta.sql`](./seed-level-meta.sql) in the SQL Editor (regenerate anytime after tuning levels via `node scripts/seed-leaderboard-meta.mjs`).
6. **Deploy Pop Cans & anti-cheat Edge Functions:**
   ```bash
   supabase functions deploy award-xp
   supabase functions deploy admob-ssv --no-verify-jwt
   supabase functions deploy verify-integrity
   ```
7. **Schedule automated period closes & claim sweeps (`pg_cron`):** enable `pg_cron` under Database → Extensions, then schedule Central Time (`America/Chicago`) period snapshots and daily 14-day claim forfeit sweeps:
   ```sql
   -- Sweep expired 14-day prize claims daily at 08:00 UTC
   select cron.schedule('sweep-expired-prize-claims', '0 8 * * *', $$select public.sweep_expired_claims();$$);

   -- Close previous Central Time weekly board every Monday at 06:05 UTC
   select cron.schedule(
     'close-weekly-prize-board',
     '5 6 * * 1',
     $$select public.close_leaderboard_period('week', public.chicago_week_start(public.chicago_today() - 7)::text);$$
   );
   ```
8. **Connect local dev & Vercel:** Dashboard → **Project Settings → API**. Copy `.env.example` to `.env.local`:
   ```ini
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon public key>
   VITE_ADMIN_ENV=development
   ```
   The anon key is safe for browser bundles because Row-Level Security + `aal2` MFA in `schema.sql` enforce every read and write. **Never** place `service_role` in `.env.local`, Vercel `VITE_*` variables, or client code.
9. **First Admin Console sign-in + TOTP enrollment:**
   - Run `npm run dev:admin` (opens `http://localhost:5174/`) or open your deployed Vercel Admin Console URL (see [`../docs/ADMIN_VERCEL_DEPLOY.md`](../docs/ADMIN_VERCEL_DEPLOY.md)).
   - Sign in with your owner email + password.
   - Scan the TOTP QR code with 1Password / Google Authenticator / Authy and enter the 6-digit code to elevate your session to `aal2` and unlock all 6 operations panels.

## What players can and can't do

| Data | Players (anon key) | Reviewers (allowlisted `public.admins` + `aal2` TOTP MFA) |
|---|---|---|
| `submissions` table | Insert a new *pending* row for a photo they uploaded. Can't read, change or delete anything. | Read, update, delete |
| `submissions` bucket (private) | Upload to `pending/<id>.jpg` | Read (short-lived signed URLs), delete |
| Submission status | Look up the status of their own submissions by id (`submission_statuses`, including Neighbor Gallery publish flag) | — |
| `community_photos` table | Read active Neighbor Gallery snapshots (`active = true`) | Atomic publish/unpublish via `admin_publish_community_photo` / `admin_unpublish_community_photo` (`aal2` MFA) |
| `featured_puzzles` table | Read puzzles dated up to tomorrow (future days stay hidden) | Atomic schedule/unschedule via `admin_schedule_featured_puzzle` / `admin_unschedule_featured_puzzle` |
| `featured` bucket (public) | Read photos (random file names, so future photos can't be guessed) | Write & replace |
| `sponsors` table & `sponsors` bucket | Read cleared public sponsor metadata; PNG/WebP logos `<= 128 KB` (no SVG) | Full access |
| `sponsor_private` table | **No access** (contacts, signed agreement dates & brand permissions stay private) | Full access (`aal2` required) |
| `sponsorships` & `sponsor_offers` | Read live, cleared, in-window placements via `get_live_sponsorships()` RPC | Full access + atomic `admin_save_prize` sync |
| `sponsor_daily_stats` & `sponsor_daily_reach` | Batch anonymous views/taps via rate-limited `record_sponsor_events` RPC | Read + `sponsor_report` RPC (`Summed Daily Reach`) |
| `offer_codes` & `offer_claims` | Claim 1 single-use code per offer via server-verified `claim_sponsor_offer` RPC (checked against `xp_events`); read own claims | Upload validated batches (`admin_import_offer_codes`) & reconcile POS redemptions (`mark_offer_codes_redeemed`) |
| `admin_audit_log` | **No access** | Append-only read access (`aal2` required); zero player PII stored |

## Daily workflow

1. Players send photos from the Iowa Map tab ("Send an Iowa Photo", or tap a gray county). They land in the
   **pending** queue in the Studio.
2. Pick one, tune the board, check it says **Winnable ✓ solver + engine**, and playtest.
3. In **Feature as Daily Puzzle**, choose a day (it defaults to the next open Sunday) and check the public credit
   (first name + town, e.g. "Jane from Winterset"). Click **Feature**. This uploads the photo to the public bucket,
   saves the puzzle, marks the submission approved and shows the sender "Featured Sun, Nov 23!".
4. On that day every player gets it as their Daily Puzzle (+35 coins and the day streak as usual). Afterwards it
   lives in **Neighbors' Postcards** on the Iowa Map tab, free to replay. Days with nothing scheduled fall back
   to the picture puzzles.
5. The Studio's **Upcoming Daily Puzzles** list shows what's scheduled; ✕ removes a day.

Aim to keep 3–4 weeks of Sundays scheduled ahead. A photo can still become a permanent county level later
(Export bundle → `scripts/import-submission.mjs`).

## Before the Play Store launch

- **Privacy policy & Data Safety:** photos, the text players type and their credit name are collected (optional,
  user-initiated), stored in the US by Supabase, used only to review and publish puzzles, not shared or sold.
  Publicly we show only first name + town. Provide a removal contact (email) and honor requests by deleting the
  submission (Studio → Delete) and any featured day (✕ in the schedule).
- **Google Play Data Safety — Sponsors, Winners & Neighbor Perks:**
  - Direct-sold Iowa sponsor placements (`SponsorLockup`) collect **zero personal identifiers** — only daily aggregate impression/tap totals and a daily salted anonymous hash (`sponsor_daily_reach`) that rotates daily and cannot track users across apps.
  - Optional Leaderboard handles + county (`Level 10+`) use Supabase Anonymous Auth.
  - Prize Claim shipping details (name, email, Iowa mailing address) are collected **only** from verified `18+` Iowa Prize Board winners who choose to claim a prize, solely for fulfillment and required tax reporting (`W-9` / `1099`), and are never shared publicly. Appearing on the Winners Wall (handle + county only) requires explicit opt-in (`showcase_ok`).
  - Claiming a free in-store Neighbor Perk stores the player's anonymous user ID alongside the single-use coupon code (`offer_claims`) strictly to prevent duplicate claims.
  - Re-verify all answers in Play Console → **App content → Data safety** and **Ads declaration** ("Yes, my app contains ads") before each release.
- **Abuse:** anyone holding the anon key can upload to the pending queue. Storage limits (3 MB JPEGs) and
  text-length checks are enforced by the schema. If spam shows up, add a Supabase Edge Function with rate limiting
  or turn on Cloudflare Turnstile, and/or purge old rejected photos regularly.
- **Backups:** the free tier has no point-in-time recovery; export the `featured_puzzles` table occasionally
  (Table editor → Export to CSV).
