# Postcards from the Midwest — Game Plan

**Store title:** Postcards from the Midwest · **Android package:** `com.postcardsfromthemidwest.game` · **Launch Edition:** Iowa Edition (Chapter 1) · **Audience:** 13+ (not the Families program)

A cozy tile-collecting puzzle road trip across the Midwest — launching with **Iowa Edition (Chapter 1: 10 Iowa Counties)** before expanding state-by-state. Color-matched tractors drive out of the barn to collect pixel-art tiles, and clearing a county's landmark reveals a real photo postcard.

Brand constants live in `src/brand.ts`; brand art is built by `npm run build:brand` (see `branding/README.md`).
Competitor research and development history are kept in `docs/internal/` (internal only; never publish).

---

## 1. Core loop

- **Board:** a 12×12 to 32×32 pixel picture (up to 1,024 3D cubes on county finales). Tractors enter strictly from the **bottom edge** (carving upward into the
  picture as tiles clear); tray boxes whose color has reachable tiles right now get a glowing white ring.
- **Tray:** 3–5 vertical columns of numbered boxes; only the top unlocked box of each column can be tapped, and empty
  columns compact left-and-up near the end of a level. Sending a box fills one of **5 holding slots** (expandable up to
  **7** with Hay Wagons).
- **Delivery:** tractors drive out of the nearest open barn door, lift one matching tile onto their front loader, and
  haul it back into the barn. A holding slot's counter **ticks down on each delivery** and frees the slot once its final
  tile arrives home.
- **Losing:** if all slots fill with colors that have no reachable tiles (and no tractors are in flight), the level jams
  (see the rescue in section 4).
- **Winning:** everyday levels end on a Victory card with a 3★ / 2★ rating and a true Iowa fact; each county's landmark
  awards a **postcard** with a real, credited photo and town postmark.
- **Guaranteed fair:** every level is built by reverse-peeling the board from the bottom up, then proven winnable by a
  search solver *and* a replay in the real engine (`npm run levels:verify`). Difficulty labels come from simulated
  players (`npm run levels:tune`).

## 2. Content

- **100 levels in 10 county chapters** (Madison → Dubuque), scaling progressively from 20×20 (400 pieces) up to 28×28 (784 pieces) and 32×32 (1,024 pieces), shown on a 99-county map built from US Census outlines.
- **Everyday pictures:** 40 cut-out silhouettes of Iowa life (`scripts/build-pictures.mjs`), each with a licensed real photo.
- **Landmarks:** native 28×28 and 32×32 paintings (`scripts/build-landmarks.mjs`) with a postcard frame; photos from Wikimedia Commons, commercial-use licenses only
  (`scripts/commons.mjs`, credits in `src/photo-credits.json` and Settings → Photo Credits).
- **Daily Puzzle:** one puzzle per day, the same for everyone, +35 coins and a day streak. On scheduled days
  (Sundays to start) it's a **featured player photo**; other days use the built-in picture puzzles. Past featured
  photos collect in **Neighbors' Postcards** on the Iowa Map tab, free to replay (section 7).
- **Player photo submissions** (section 7) feed the featured Daily Puzzles and future county levels.

How to add counties and levels: `LEVELS.md`. Making new art: `ART_GUIDE.md`.

## 3. Mechanics and obstacles

| Feature | Unlock | Notes |
|---|---|---|
| Difficulty tiers | Level 1 | Easy / Normal / Hard badge; Normal and Hard open with a banner. Bottom-up reachability plus outlines/frames seal upper colors. |
| Mystery Box (`?`) | Level 8 | Grey `?` box hides both color and count **until tapped into a holding slot** (keep 2+ slots open before probing). |
| Padlocked Crate | Level 12 | Forged-iron locked crate with hidden count; once at the top row, playing another column (or spinning Weather Vane) pops the padlock. |
| Hitched Pair | Level 14 | Two boxes (side-by-side or stacked vertically) tied with baling twine stage together across 2 holding slots and keep their twine bar while counting down. |
| Twin Barn Doors | Level 18 | 16×16+ boards open two red barns along the bottom lane; tractors dispatch from whichever barn door is closer to their target tile. |
| Foggy `?` Pixels | Level 29 | Clustered grey `?` tiles on the pixel board itself that reveal their true color as soon as an adjacent tile clears. |

## 4. Boosters, rescue and economy

| Booster | Unlocks | Coins | Effect |
|---|---|---|---|
| Hay Wagon (Extra Slot) | Level 3 | 40 | Adds +1 holding slot for this level (usable twice, up to 7 slots) |
| Weather Vane (Shuffle) | Level 4 | 40 | Re-deals remaining queue boxes and uncovers any top-row padlocks |
| Pitchfork (Pick Up) | Level 6 | 50 | Jam-breaker: recalls a box from a holding slot back onto the queue |
| Combine | Level 9 | 60 | Harvests every tile and box of one revealed color at once |

- Each booster unlocks with a "Booster Unlock" card and **2 free uses** (`BOOSTER_UNLOCK_GRANT = 2`). More via coins or a rewarded ad.
- **Coins & Stars:** start with 80 coins. A win pays `12 + floor(level / 5)` plus `+8` for a booster-free clear. Clearing without boosters awards **3★** (with a tunable `CLEAN_BOOSTER_DROP_CHANCE` chance of finding +1 free unlocked booster on first clear); using any booster/rescue awards **2★**. Replaying a 2★ level cleanly upgrades it to 3★ and pays the +8 clean bonus.
- **Out of Slots rescue:** clear 2 jammed slots back into the queue (rewarded ad or 120 coins), pitch 1 box with a Pitchfork, or hitch a Hay Wagon.
  Hold-to-peek at the board, then a **Level Failed** screen.
- **Diesel (lives, `src/diesel.tsx` + `progress.ts`):** Tilly's tractors run on diesel. The tank holds **5 cans**.
  - A road-trip level costs nothing to start or win. **Losing** one (declining the rescue) burns 1 can, and so does
    quitting or restarting after the first move (the game asks first). Try Again after a loss doesn't charge again.
  - **1 can refills every 30 minutes** until full, including while the app is closed. The top bar shows "5 FULL" or the
    countdown to the next can.
  - With an empty tank, Level/Next/Try Again open the **Fuel Stop**: watch an ad for +1 can, fill the tank for 100
    coins, or play the Daily Puzzle while you wait.
  - The **Daily Puzzle, Neighbors' Postcards and Studio playtests never use diesel**, so there's always something free.
  - `grantUnlimitedDiesel()` supports timed unlimited diesel (∞ in the top bar) for future Daily Rewards or bundles.
- **Free 1x / 2x Speed Toggle:** unlimited quality-of-life toggle in the top-right HUD; resets to 1x at the start of each level.
- **Stars & Ranks:** calm, timer-free puzzle play; level points and 3★ totals feed the Ranks tab, county replay grids,
  and Iowa rank titles (Township Sprout → 99-County Legend).
- **County Complete Milestone:** finishing all levels in a county triggers a full airmail Postcard Stamp celebration
  (with a circular town postmark and brass fanfare) and pays a one-time **+50 coin** and **+1 Diesel** top-up bonus.

## 5. Monetization (AdMob + Future Supporter Pass)

**Principles:**
- Ads and real-money purchases **never** award Pop Cans (XP) or competitive leaderboard items while real-world Monthly/Yearly prizes run.
- Automatic post-level interstitials are pre-loaded during gameplay and preceded by a ~0.95 s `"Level Passed!"` buffer. After dismissal, return Home automatically for the coin / Pop Can tally and harvest summary; postcards and detailed results remain available from that summary. Clear rewards are saved once at completion, independently of ad availability.

| Placement | Format | Rule |
|---|---|---|
| Out of Slots rescue | Rewarded | Clears 2 slots. Once per attempt. Optional opt-in; 0 Pop Cans. |
| Booster top-up | Rewarded | +1 booster. Optional opt-in; 0 Pop Cans. |
| Fuel Stop | Rewarded | +1 diesel can (when tank isn't full). Optional opt-in; 0 Pop Cans. |
| 2x Speed top-up | Rewarded | +8 minutes of 2x tractor speed. Optional opt-in; 0 Pop Cans. |
| Post-level break | Interstitial | Every passed level is eligible (`INTERSTITIAL_EVERY_N_LEVELS = 1`, starting at Level 1), followed automatically by Home and the harvest tally. Ad-free passes bypass the ad; unavailable ads still return Home with rewards saved. 45 s cooldown between interstitials; 40 s grace after any rewarded ad. |
| Gameplay footer | Adaptive Banner | Dedicated reserved slot below `.booster-bar` during active puzzle play only (hidden on Home, overlays, Rescue, and Victory). |
| App open / exit | — | Never. |

- **Real-Money Store Gating:** Coin packs and booster bundles remain disabled (`ENABLE_REAL_MONEY_PURCHASES = false` in `src/brand.ts`) to protect Google Play Contest *"No Purchase Necessary"* rules.
- **Supporter Pass Hook:** `progress.hasSupporterPass` (`shouldSuppressForcedAds()` in `src/ads.ts`) suppresses both the gameplay adaptive banner and post-level interstitials with zero competitive perks, ready for RevenueCat in Phase 2.

**Integration:** Capacitor + `@capacitor-community/admob`, with Google UMP consent before `initialize()`. All ad calls go through `src/ads.ts`, using official Google Android test ad unit IDs during closed testing and interactive stand-in ads in the browser.

## 6. Saved data

- Progress lives in `localStorage` under `postcards-from-iowa:progress:v1`, keyed by stable level keys (e.g. `polk-3`),
  so adding or reordering counties never scrambles a save.
- Photo submissions (and, in dev builds, locally scheduled featured puzzles) live in IndexedDB
  (`postcards-from-iowa:submissions:v1`). Featured puzzles from Supabase are cached in localStorage for offline play.
- Cleared featured days are tracked in `neighborPostcards`; best times/scores use the key `featured-<YYYY-MM-DD>`.
- Before launch, consider `@capacitor/preferences` and/or Play Games cloud save, since Android can clear web storage.

## 7. Player photo submissions → featured Daily Puzzles and curated levels

Players send real photos of their hometown; we review them and publish the best as official county postcards.
Nothing a player uploads appears in the game without our approval.

**Player side ("Send an Iowa Postcard", `src/SubmitPhotoModal.tsx`):**
- Entry points on the **Iowa Map** tab: tap any gray "coming soon" county (pre-selects it), the **Send an Iowa Photo** card, or the "89 more counties" link.
- Flow: choose/take photo → frame the square crop (with a live 20×20 puzzle preview) → title, county (all 99), town, story, credit name, and a required "I took this photo and grant permission" checkbox → **+25 coins**, paid at most once per day (`SUBMISSION_BONUS_COINS`, `lastPhotoSubmitDate` in `src/progress.ts`).
- Privacy: photos are re-encoded on-device through a canvas (≤1280px JPEG), which strips EXIF/GPS. Photos under 320px are rejected. The player sees their sent postcards with status (In review / Approved! / Not selected).

**Backend: Supabase** (setup and policies in [`supabase/README.md`](supabase/README.md), schema in `supabase/schema.sql`).
- Configure with `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` (see `.env.example`). `supabase-js` is lazy-loaded, so
  offline builds never download it.
- `src/submissions.ts`: `SupabaseSubmissionAdapter` keeps the player's copy on-device **and** uploads the photo to a
  private bucket plus a `submissions` row; offline sends retry automatically, and the player's list pulls review status
  (including "Featured Sun, Nov 23!"). Without Supabase, `IndexedDbSubmissionAdapter` keeps everything on the device.
- Row-level security: players can only add pending submissions and read published puzzles; reviewers sign in.

**Featured Daily Puzzles (`src/featured.ts`):** the Studio schedules a verified photo level for a date (default: the
next open Sunday) with a public credit of first name + town. The `featured_puzzles` row stores the pixel art, Studio
settings and the verified tray seed, so every player gets the identical, proven-winnable board; the photo lives in a
public bucket under a random file name. The app loads published puzzles when the Home screen opens, caches them for
offline play, and falls back to the picture puzzles on days with nothing scheduled. In `npm run dev` without Supabase,
scheduling writes to IndexedDB instead, so the full loop can be tested offline.

**Review side (Level Studio, `src/AdminStudio.tsx`, dev builds only):** Settings → **Level Studio** in `npm run dev`, or open `/?studio=1`. Also available in an internal build with `VITE_ENABLE_STUDIO=true`; never ship that to the store. With Supabase configured, sign in with a reviewer account to work on the shared queue; signed out, it works on this device's photos. **Feature as Daily Puzzle** and the **Upcoming Daily Puzzles** list handle scheduling.
1. Pick a pending submission (or **Add photo** to drop one in directly).
2. Tune grid (16/20/24), tier, colors, merge distance, saturation, zoom/pan and the postcard frame. The quantizer (`src/photoToLevel.ts`) is the browser port of `scripts/image-to-level.mjs`.
3. The Studio auto-tunes the tray seed until **both** the solver and a real-engine replay win (`src/levelCheck.ts`, same check as `npm run levels:verify`), and shows the simulated casual win rate and par time. Approve/Export stay disabled until it's verified.
4. **Playtest** runs it in the real game, including the HD photo postcard with the player's credit. Playtests never pay coins or change campaign progress.
5. **Approve**, then **Export bundle** and publish it:
   ```powershell
   node scripts/import-submission.mjs path\to\<slug>.submission.json
   ```
   This writes `public/postcards/<slug>.jpg`, `src/art/<slug>.json` and a `src/photo-credits.json` entry, and prints the `src/levels.ts` snippet (import + `LANDMARKS` entry + `finale(...)`). Paste it, then run `npm run levels:verify`.

## 8. Road to Google Play

1. ✅ Original name and branding (Postcards from Iowa). Before submitting, search Play, the App Store and USPTO for an exact match.
2. Capacitor Android project with package `com.postcardsfromiowa.game`; target the API level Play currently requires; signed `.aab` with Play App Signing.
3. AdMob rewarded ads + UMP consent + `app-ads.txt`; Google Play Billing + Restore Purchases.
4. Public privacy policy (ads, purchases, photo submissions, removal requests); Data Safety, ads and content-rating forms.
5. Create the Supabase project (`supabase/README.md`), add the env vars to the release build, and keep 3–4 weeks of featured Sundays scheduled before launch.
6. Android polish: back button, pause on background, portrait lock, safe areas, haptics plugin, durable saves.
7. Fact-check every Iowa fact; re-check photo licenses; crash reporting.
8. Closed test (new personal accounts: 12+ testers for 14 days), then production.
