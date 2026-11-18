> **INTERNAL ONLY. Do not ship, publish, or include in the app, store listing, or a public repository.**
> Competitor research and the development history of Postcards from Iowa (working title during prototyping).
> The current product plan is in `GAME_PLAN.md`.

# Iowa Colony Flow — Difficulty & Monetization Game Plan

_Research date: Nov 2026. Sources are listed at the bottom. Colony Flow has no official wiki, so the specifics of its level mechanics come from fan walkthrough sites. Those sites agree with each other, but none of it is confirmed by the developer (ABI Games). Treat it as a strong signal, not gospel._

---

## 1. What we learned about Colony Flow

### Core rules (confirmed by the store listing)
- 5-column supply tray. Tapping a block sends it to one of **5 holding slots** and releases collectors of that color.
- A slot frees up when its count reaches 0.
- **You lose when all 5 slots are full, none of their colors has a reachable tile, and no ants are moving.** No timers, no lives.

### How difficulty ramps (fan sites, unverified)
| Mechanic | Introduced | What it does |
|---|---|---|
| Mystery `?` blocks | ~Level 8 | The color stays hidden until the block lands in a slot, so you can clog a slot by accident. |
| Locked blocks | ~Level 12 | Can't be picked until the block above it is cleared. |
| Second nest hole | ~Level 18 | Bigger boards. Ants go to the nearest hole. |
| More colors | ~Level 31 | 8–10 colors, so more ways to clog slots. |
| Bigger boards | ~Level 40 | More tiles and deeper layers. |
| Keys / locked board regions | ~Level 70+ | Collect key tiles to open a sealed area of the board. |
| "Hungry Door" | ~Level 70+ | Must be fed a set number of one color before the path behind it opens. |
| Difficulty labels | Throughout | Levels marked "Hard" / "Super Hard". These are the spikes where players fail and see offers. |

**Boosters** (4, unlocked early, cost coins):

| Booster | Unlocks | Cost | Effect |
|---|---|---|---|
| Extra Slot | L3 | 40 coins | +1 slot for this level (max 7) |
| Shuffle | L4 | 40 coins | Rearranges the tray |
| Pick Up | L6 | 50 coins | Sends one block from a slot back to the tray |
| Vacuum | L9 | 60 coins | Clears every tile of one color |

Using any booster caps the level at 2 stars. A clean clear earns 3 stars and a bonus.

### How they make money
- Confirmed via Sensor Tower: contains ads plus in-app purchases ranging from **$1.99 to $39.99**:
  - Coins: $1.99 / $7.99
  - No Ads: **$7.99**
  - No Ads Bundle: $11.99
  - "**FAIL OFFER**": **$5.99** (a pay-to-continue offer on the loss screen)
  - Bundles: $4.99 to $39.99
  - Colony Pass: $9.99
- Reviews say ads start around **level 15–20**, with a **banner plus an interstitial after every level**. The 2x speed button is reportedly behind ads, and players say "power-ups locked behind ad walls."
- **Top review complaints:** too many ads, malicious ads that redirect to the browser, and "No Ads" not removing reward prompts. Aggregate review sentiment is about 70% negative. → **This is our chance to be the friendlier version.**

---

## 2. Why our game felt like it can't be lost (diagnosis)

1. **The tray was dealt in solve order.** The level builder hands blocks out in exactly the order the board peels away, so the top row is almost always a reachable color. This is the main problem.
2. **A jam could be dismissed** with an X button, and **undo was unlimited**.
3. 5 slots, with no obstacles or other pressure.

### Fixed today ✅
- **Jam = real Game Over.** The "Out of Moves!" screen can't be dismissed and the game stops. The only options are **Retry Level** or **Continue — Undo Last Pick**.
- **Undo is limited to 1 per attempt.** The header undo button and the Continue button share it. This is the slot the rewarded-ad continue will plug into later.
- Verified with a careless-player simulation: levels 1 and 3 now end in **Game Over**. Level 2 is still too forgiving, which is why Phase 1 below is needed.

### Progressive difficulty ? done ? (Phase 1)
Each level now has a **difficulty tier** and its own settings in `src/game.ts` (`difficulty: { tier, scramble, scrambleRate, traps, layerSpan, minBlock, maxBlock, mysteryRate, seed }`). The tier shows as a colored badge under the level title, and Normal and Hard levels open with a sweeping banner.

What actually creates the difficulty (measured, and matches the hands-on report):
- **Enclosures in the art.** Normal and Hard pictures have a **postcard frame** (a 1-tile border in its own color) and an **outline** around the subject. Everything inside stays sealed until the frame is eaten, so loading inner colors too early jams the slots.
- **Trap blocks.** A few deep-layer blocks are dealt into the reachable top rows.
- **Wider blocks** (`layerSpan`): a block can include tiles from 2 board layers, so it sits in a slot longer.
- **Mystery blocks:** 0% on Easy, 8% on Normal, 20% on Hard.

`npm run levels:verify` proves every level is winnable (search solver, then replayed in the real game engine). It also measures how often simulated players lose:

| Level | Tier | Blocks | Proven winnable | Careful player loses | Casual player loses |
|---|---|---|---|---|---|
| 1 Roseman Bridge | Easy | 49 | ? | 0% | 1% |
| 2 Lake Okoboji | Normal | 37 | ? | 40% | 49% |
| 3 Goldfinch & Corn | Hard | 30 | ? | 79% | 83% |

**White-ring cue** (from the report): tray blocks get a glowing white ring while their color has reachable tiles. This is how Colony Flow keeps hard levels fair: players can see which colors can be collected now.

---

## 3. Difficulty plan

### Phase 1 — Make the tray an actual puzzle (highest impact)
1. **Scrambled tray order.** Keep reverse-peel as the guarantee that a solution exists, then move some "inner layer" blocks forward into the reachable top rows, controlled by a seed. Players then have to *read the board* instead of tapping whatever is on top.
2. **Solver check at build time.** A script (`npm run levels:verify`) plays every level twice:
   - with a **smart solver** (search with backtracking), which **must clear** the level;
   - with a **careless player**, which **should fail** on levels that aren't marked Easy.

   The results get saved into level JSON so phones never run the solver.
3. **Difficulty knobs per level:**

   | Knob | Range | Effect |
   |---|---|---|
   | `scrambleDepth` | 0–8 | How far blocks are pulled out of solve order |
   | `slotCount` | 5 (Extra Slot can push to 7) | Holding capacity |
   | `colorCount` | 5 → 10 | Number of colors in play |
   | `minBlock` / `maxBlock` | e.g. 8 → 60 | Block sizes |
   | `mysteryRate` | 0–25% | Share of mystery blocks |
   | `lockedRate` | 0–20% | Share of locked blocks |
   | `nests` | 1 or 2 | Nest holes on the board |
   | `tier` | Easy / Normal / Hard / Super Hard | Shows a red/purple banner before the level starts |

4. **Difficulty curve (sawtooth):** each 10-level band runs 3 easy, 4 normal, 2 hard, then 1 "Super Hard" boss level. The boss is usually a famous Iowa landmark.

### Phase 2 — New obstacles (Iowa-flavored versions of Colony Flow's)
| Colony Flow | Iowa Colony Flow | Unlock |
|---|---|---|
| Mystery `?` blocks | Mystery Seed Packet (`?`) — already built | L8 |
| Locked blocks | **Hay-baled** blocks (pick the block above to cut the twine) | L12 |
| 2nd nest | **2nd Barn** home base | L18 |
| Keys | **Gate keys**: collect the gold key tiles to open a fenced pasture area | L25 |
| Hungry Door | **Hungry Hog**: feed it N tiles of one color to open its pen | L35 |
| — | **Grain Silo** tiles: need 2 visits (2 collectors) to clear | L45 |

### Phase 3 — Boosters & economy (earned through play, with ads as a shortcut)
| Booster | Iowa name | Effect | Unlock |
|---|---|---|---|
| Extra Slot | **Extra Wagon** | +1 slot this level (max 7) | L3 |
| Shuffle | **Shake the Tray** | Rearranges the tray | L4 |
| Pick Up | **Hitch Back** | Returns one slot block to the tray | L6 |
| Vacuum | **Combine Harvester** | Clears one color from the board | L9 |

- **Coins:** about 12 per win (+8 for a clean clear), and boosters cost 40–60 coins. Start with 80 coins and 2 of each booster as a tutorial gift.
- **Stars:** 3 for a clean clear, 2 if a booster was used.
- **No lives system** (same as Colony Flow, and players like that).

---

## 4. AdMob monetization plan

### Guiding principle
Earn steadily without making ad frequency the #1 complaint. **Rewarded ads are the main earner**, interstitials are capped, and banners are optional.

### Ad placements
| Placement | Format | Rule |
|---|---|---|
| **Out of Moves → Continue** | **Rewarded** | Watch an ad to get an Extra Wagon slot *or* a Hitch Back undo. Max 1 per attempt. A second Continue costs 100 coins or the $2.99 "Rescue Pack". (Our version of the FAIL OFFER, priced below Colony Flow's $5.99.) |
| Free booster | Rewarded | "Watch an ad for a free booster" in the pre-level screen. Max 3 per day. |
| Double coins on win | Rewarded | Offered on the postcard screen. |
| Between levels | **Interstitial** | Only **after the postcard reveal**, when the player taps "Next" (a natural break, as AdMob recommends). **Never before level 10**, at most **1 every 2 levels**, at least **90 seconds** apart, and **never right after a rewarded ad**. |
| In-game banner | Adaptive banner | **Off by default.** If we turn it on, it goes *below* the gingham strip and never covers the tray. Off for "No Ads" buyers. |
| App launch / exit | — | **No ads** (AdMob policy forbids interstitials here). Consider App Open ads later, but only if retention allows. |

### In-app purchases (undercut Colony Flow)
| SKU | Price | Contents |
|---|---|---|
| Remove Ads | **$4.99** | Removes interstitials and banners. **Rewarded ads stay optional and still give rewards.** Say so clearly, since that's a top Colony Flow complaint. |
| Rescue Pack | $2.99 | Continue + 2 Extra Wagons |
| Coin packs | $1.99 / $4.99 / $9.99 | |
| Farmer's Bundle | $9.99 | Remove Ads + 1,000 coins + 3 of each booster |
| (Later) County Fair Pass | $4.99/season | Exclusive postcards, sprites, and coins |

2x speed stays **free**. Colony Flow gating it behind ads is a common complaint.

### Technical integration (Capacitor + AdMob)
1. **Wrap the React app with Capacitor 8** (`@capacitor/core`, `@capacitor/android`) to make a native Android build.
2. Install **`@capacitor-community/admob` v8.x** (it already bundles the Google Mobile Ads SDK; don't add the SDK separately). Put the **AdMob App ID** in `AndroidManifest.xml`.
3. **Consent first (GDPR/UMP):** `requestConsentInfo()` → `showConsentForm()` if required → only call `initialize()` when `canRequestAds` is true. Add a "Privacy options" entry in Settings so users can revoke consent.
4. Build an `ads/` service layer behind an interface (`AdService`) with a **web no-op/mock version**, so the browser dev build keeps working and the game logic never calls AdMob directly.
   - `showRewarded(placement) → Promise<'rewarded' | 'skipped' | 'unavailable'>`
   - `maybeShowInterstitial(context)` applies the frequency caps above.
   - Preload the next rewarded and interstitial ad as soon as one closes.
5. **Use Google's test ad IDs during development** (publisher `ca-app-pub-3940256099942544`, e.g. rewarded `/1712485313`). Switch to real IDs only in release builds.
6. **Audience:** target **13+ (Teen)**, not the Families program. That avoids the extra COPPA/Families ad restrictions while staying all-ages friendly. If we ever target kids, set `tagForChildDirectedTreatment` and non-personalized ads.
7. Track the analytics needed to tune difficulty and ads: `level_start`, `level_fail` (tiles left, slots), `continue_offer_shown/accepted`, `rewarded_complete`, `interstitial_shown`.
8. **Ad quality:** turn on AdMob ad review and block "redirect"/malicious categories. Colony Flow's #1 complaint is ads that open the browser.

---

## 5. Roadmap

| Milestone | Scope | Est. |
|---|---|---|
| **M1 Difficulty core** | Scrambled tray, offline solver + `levels:verify`, per-level knobs, Hard/Super Hard banners | 1 week |
| **M2 Content** | 30 levels (Iowa landmarks), sawtooth curve, hay-bale locks, 2nd barn | 2 weeks |
| **M3 Boosters & economy** | 4 boosters, coins, stars, pre-level booster picker, saved progress | 1 week |
| **M4 Android + AdMob** | Capacitor wrap, consent, AdService, rewarded continue, capped interstitials, test IDs | 1 week |
| **M5 IAP & launch** | Google Play Billing (Remove Ads, packs), analytics, store listing, closed testing | 1–2 weeks |

**Recommended next step:** M1, since without it the ads have nothing to monetize (players never fail, so they never need a continue).

---

## Sources
- Google Play listing: https://play.google.com/store/apps/details?id=com.abi.colony.flow
- App Store listing: https://apps.apple.com/app/colony-flow/id6779167923
- Sensor Tower (IAP prices, publisher): https://app.sensortower.com/overview/6779167923
- Fan wiki (boosters/features, unverified): https://colonyflow.games/wiki/boosters/ , https://colonyflow.games/wiki/features/
- Level guides (unverified): https://colonyflow.app/level/136/ , https://levelsolve.com/colony-flow/level/650/
- Review summaries: https://gamingroute.com/colony-flow-levels-guide/ , https://gametrending.com/games/colony-flow/ , https://gamecompass.co/games/colony-flow
- Genre analysis: https://www.deconstructoroffun.com/blog/2026/2/13/pixel-flow-the-publishers-dream , https://mobidictum.com/pixel-flow-deconstructing-creatives-sort-puzzles
- AdMob interstitial policy: https://support.google.com/admob/answer/6201362
- AdMob rewarded guidance: https://support.google.com/admob/answer/9905527
- AdMob GDPR / UMP: https://developers.google.com/admob/android/next-gen/privacy/gdpr
- Capacitor AdMob plugin: https://github.com/capacitor-community/admob

---

## 6. Update from the hands-on report (Colony Flow levels 1?11 played, Nov 10)

The report played Colony Flow's web build. It **confirms** these numbers, which we should copy into our economy as-is:
- Start with **80 coins** and **2 of each booster**.
- Win payout: `coins = 12 + floor(level / 5) + (8 if no booster used)`.
- **3 stars** = no booster used, **2 stars** = any booster used. There is no 1-star result.
- Boosters: Extra Slot 40 coins (unlocks L3), Shuffle 40 (L4), Pick Up 50 (L6), Vacuum 60 (L9). Each unlock shows a "Claim" pop-up.
- Speed resets to 1x each level. No saving mid-level. No settings screen (we should add one).
- **No XP system** in either reference game. Progress is just the level map plus coins and stars.

### Where our game differs from Colony Flow ? decisions needed
| # | Topic | Colony Flow (observed) | Ours today | Recommendation |
|---|---|---|---|---|
| 1 | Which blocks can be tapped | **Any** cube in a 3-column grid | Only the **top block** of each of 5 columns (from the original spec) | **Keep top-only.** It's an extra layer of difficulty that suits an Iowa "supply wagon" theme. Revisit if playtesters find it frustrating. |
| 2 | When a slot frees up | When the last tile is **delivered** to the hole | When the last collector **leaves** (original spec's "immediate slot pop") | **Switch to "on delivery" for Hard tiers.** Slots stay full longer, which makes jams more likely. Make it a per-tier setting. |
| 3 | Level size | 72?250 tiles, 7?18 cubes, 3?7 colors (levels 1?11). 1?3 minute sessions. | 576 tiles, 30?49 blocks, 10?14 colors on every level | **Add smaller boards** (12?12 and 16?16) for early levels and ramp up to 24?24. Our current levels are boss-sized. |
| 4 | Mystery cubes | Color **and count** hidden until tapped | Color hidden, count shown | Hide both on Hard / Super Hard. |
| 5 | Fail screen | Never triggered in the report | "Out of Moves!" with Retry / Continue | Matches Pixel Flow's "Out of Space!": Retry free, Continue = rewarded ad *or* coins, then a Fail Offer. |
| 6 | Ads | Web build: banners only. Mobile: interstitials between levels (per reviews). | None yet | Keep the plan in ?4: no interstitials before L10, rewarded continue, Remove Ads. |

### Updated build order (matches the report's ?8.6)
1. ? Board, tap-to-stage, delivery loop, win detection
2. ? Jam detection, fail panel, retry
3. ? Difficulty tiers, solvability verifier, white-ring cue
4. **Next:** level map with sequential unlock, saved progress (localStorage), smaller early boards, 10?15 levels
5. Coins, stars, payout formula, shop, and the 4 boosters (numbers above)
6. Settings (sound, music, vibration, reset progress, privacy)
7. Capacitor + AdMob: consent, rewarded continue, capped interstitials, Remove Ads
8. Events and season pass (after launch)

---

## 7. Level content & "backend"

**Today there is no backend.** The game runs entirely on the phone:
- Levels live in **`src/levels.ts`**: pixel art, name, county, history, difficulty, and photo.
- Postcard photos go in **`public/postcards/`** (see the README there; missing photos fall back to the drawn illustration).
- Player progress (highest unlocked level) is saved on the device in `localStorage`. Levels unlock strictly in order; the level picker only exists in Dev Tools during `npm run dev`.
- Adding a level = add an entry to `src/levels.ts`, add its photo, run `npm run levels:verify`, then ship an app update.

**Options if you want to add levels without shipping an app update** (decide before launch):
| Option | How it works | Cost | Good for |
|---|---|---|---|
| A. Hosted JSON + images | Put `levels.json` and photos on a static host (Firebase Hosting / Cloudflare R2). The app downloads new levels on launch and caches them for offline play. | ~free | Weekly level drops |
| B. Firebase (Remote Config + Storage + Firestore) | Same as A, plus cloud save, A/B testing of difficulty, and turning features on/off remotely. | Free tier is usually enough | Live tuning once you have players |
| C. Simple admin "level builder" page | A private web page where you upload a photo and pick a pixel-art color palette. It generates the 24?24 art and verifies the level, then publishes to A or B. | Dev time (~1 week) | You building levels without touching code |

Recommendation: ship v1 with levels bundled in the app (current setup), then add **A + C** once there are about 30 levels and the format is stable.

---

## 8. Speed Boost (timed 2x), added Nov 11

Colony Flow's 2x button has a countdown (e.g. "18m:35s"); once it runs out, players top it up. We now do the same:

- New players get **30 free minutes** of 2x. The timer **only drains while 2x is on** and a level is running (never while paused, during menus, or after the level ends).
- Every level starts at 1x; the player opts in.
- When the time runs out, 2x switches off and a **Speed Boost** sheet offers:
  - **Watch a rewarded ad**: +30 minutes (AdMob `speed-boost` placement)
  - **Pay 60 coins**: +30 minutes
  - Keep playing at 1x (always free; never blocks progress)
- Ads go through `src/ads.ts` (`showRewarded`). In web/dev builds it shows a 5-second **test ad**; in the Android app it will call the AdMob rewarded-video API after consent.
- This replaces the earlier "2x stays free" idea in section 4. It's fair because 1x is fully playable, and it creates a steady, opt-in rewarded-ad placement.

---

## 9. Boosters (built Nov 11)

The booster bar sits at the bottom of every level, matching Colony Flow's layout and unlock levels:

| Booster | Unlocks | Coins | What it does |
|---|---|---|---|
| Extra Slot | Level 3 | 40 | Adds a 6th holding slot for this level (max 6) |
| Shuffle | Level 6 | 40 | Deals every queue box into new spots |
| Pick Up | Level 9 | 50 | Arms the claw: tap **any** box in the queue (deeper rows are shown) |
| Combine | Level 16 | 60 | Arms the harvester: tap a box and every tile of that color is collected |

- Locked boosters show a padlock and "Lv.N". At the unlock level a **Booster Unlock** pop-up explains it and gives **1 free**.
- Owned count shows in a green badge; at 0 a green **+** opens a sheet: **Watch ad (+1)** or **coins (+1)**.
- Using any booster pays the win without the 8-coin clean-clear bonus (Colony Flow's rule).
- **Out of Moves rescue:** if Extra Slot is unlocked, the fail screen offers *Use Extra Slot* or *Watch ad, +1 slot*,
  which unjams the board. This is the rewarded "continue" placement from section 4.
- The Shop sells boosters for coins; real-money packs still wait for Google Play Billing.

---

## 10. Cozy Par-Time & Gold Ribbon Bonus (built Nov 12)

Main levels stay **100% no-fail on time** (preserving the relaxing puzzle pitch), while rewarding brisk parallel-slot play:

- **Fair simulation clock:** `elapsedSeconds` starts on the player's **first move** (never while admiring the board), pauses in overlays, and advances in **simulation time** (`realDelta * speed`). That way `1x` and `2x` Speed Boost record the exact same puzzle time, keeping scores fair rather than pay-to-win. `UNDO` never rewinds the clock.
- **Par Time (`parSeconds`):** computed per level from tile count, block count, and tier allowance (`rounded to 5s`), calibrated so active multi-slot play beats par comfortably while cautious one-at-a-time play finishes over par without penalty.
- **Gold Ribbon & Points (`scoreLevelClear`):**
  - Base points (`tiles × 10`) + clean-clear bonus (`+300` if no booster used) + speed points (`500 + (par - clear) × 25` under par, or tapering `(2×par - clear) × 8` above par so faster clears always earn more points).
  - Beating Par awards a **Gold Ribbon** and **`+5` Speed Bonus coins**.
- **Saved records:** `bestTimes` and `bestScores` are stored per level key in `localStorage`; total points and Gold Ribbon counts appear on the Victory/Postcard modals, County chapter cards, and the Leaderboard tab.

---

## 11. Hyper-Local Iowa & Colony Flow Mobile Polish (built Nov 12)

- **Cut-out silhouette boards + 6 new Iowa icons (`scripts/build-pictures.mjs`):** Everyday icons sit directly on open barnwood ground (`colorId = 0`) with dark contour outlines on Normal/Hard levels, plus 6 new Iowa icons with licensed Wikimedia Commons photos (**Morel Mushroom**, **Breakfast Pizza**, **Barn Quilt**, **State Fair Corn Dog**, **Loose-Meat Sandwich**, **Butter Cow** — 40 pictures total).
- **Hitched Box Pairs (`linkId` in `src/game.ts`):** Introduced from Level 14 with a split-color baling-twine bridge, 2-open-slot rule, Feature Unlock modal, and full `solveQueue` verification across 36 campaign levels.
- **Two-step Fail Rescue (`Out of Slots` → `Level Failed`):** Jamming opens an **Out of Slots** card that clears 2 parked boxes back to the bottom of the queue (via rewarded ad or `120` coins), includes a press-and-hold **"Hold to view board"** peek button, and leads to a **Level Failed** screen with stalled Tilly the Tractor art if declined.
- **Daily Iowa Harvest & Heartland Flavor (`src/Home.tsx`, `src/progress.ts`):** Deterministic daily puzzle (`dailyChallengeLevel`) with `+35` coin bonus and day-streak counter, interactive Tilly Iowa one-liners on the Home screen, chugging mini-tractors perched on active holding slots, Iowa rank titles (`Township Sprout` → `99-County Legend`), and a two-column **No Ads vs. Heartland Bundle** shop card with explicit reward-ad disclosure.

## 12. Player photo submissions → curated levels (built Nov 13)

Players send real photos of their hometown; we review them and publish the best as official county postcards.
Nothing a player uploads appears in the game without our approval.

**Player side ("Send an Iowa Postcard", `src/SubmitPhotoModal.tsx`):**
- Entry points on the **Iowa Map** tab: tap any gray "coming soon" county (pre-selects it), the **Send an Iowa Photo** card, or the "89 more counties" link.
- Flow: choose/take photo → frame the square crop (with a live 20×20 puzzle preview) → title, county (all 99), town, story, credit name, and a required "I took this photo and grant permission" checkbox → **+25 coins**, paid at most once per day (`SUBMISSION_BONUS_COINS`, `lastPhotoSubmitDate` in `src/progress.ts`).
- Privacy: photos are re-encoded on-device through a canvas (≤1280px JPEG), which strips EXIF/GPS. Photos under 320px are rejected. The player sees their sent postcards with status (In review / Approved! / Not selected).

**Storage (`src/submissions.ts`):** everything goes through the `SubmissionService` interface.
- Today: `IndexedDbSubmissionAdapter` (`iowa-colony-flow:submissions:v1`), so ~200 KB photos never bloat the localStorage save.
- Launch: set `VITE_SUBMISSIONS_URL` and `RemoteSubmissionAdapter` keeps the player's copy locally **and** POSTs each submission (JSON, photo as a JPEG data URL) to that endpoint (e.g. a Supabase Edge Function writing to a private bucket + table, or a Firebase HTTPS function writing to Storage + Firestore). Offline sends retry with `syncPending()`. Or call `setSubmissionService()` with a custom adapter. Before launch: add a "Request removal" contact to the privacy policy and the Play Data Safety form ("Photos: collected, optional, not shared").

**Review side (Level Studio, `src/AdminStudio.tsx`, dev builds only):** Settings → **Level Studio** in `npm run dev`, or open `/?studio=1`. Also available in an internal build with `VITE_ENABLE_STUDIO=true`; never ship that to the store.
1. Pick a pending submission (or **Add photo** to drop one in directly).
2. Tune grid (16/20/24), tier, colors, merge distance, saturation, zoom/pan and the postcard frame. The quantizer (`src/photoToLevel.ts`) is the browser port of `scripts/image-to-level.mjs`.
3. The Studio auto-tunes the tray seed until **both** the solver and a real-engine replay win (`src/levelCheck.ts`, same check as `npm run levels:verify`), and shows the simulated casual win rate and par time. Approve/Export stay disabled until it's verified.
4. **Playtest** runs it in the real game, including the HD photo postcard with the player's credit. Playtests never pay coins or change campaign progress.
5. **Approve**, then **Export bundle** and publish it:
   ```powershell
   node scripts/import-submission.mjs path\to\<slug>.submission.json
   ```
   This writes `public/postcards/<slug>.jpg`, `src/art/<slug>.json` and a `src/photo-credits.json` entry, and prints the `src/levels.ts` snippet (import + `LANDMARKS` entry + `finale(...)`). Paste it, then run `npm run levels:verify`.


