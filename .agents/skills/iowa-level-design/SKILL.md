---
name: iowa-level-design
description: >-
  Level design, puzzle-generation, art quantization, mechanic cadence, and
  difficulty tuning rubric for Postcards from the Midwest (Iowa Colony Flow).
  Use when designing new campaign/weekly levels, tuning difficulty or crate
  generation in src/game.ts or src/levels.ts, converting artwork with
  scripts/illustration-to-board.mjs, or adding/balancing in-game puzzle
  mechanics (locks/keys, mystery crates, linked bundles, cutouts, hidden tiles).
---

# Iowa Colony Flow — Level Design & Algorithm Rubric

Use this rubric whenever authoring artwork, tuning generator knobs, adding board/tray mechanics, or auditing level fun.

## 0. Mandatory G1 → G2 → G3 County Generation Sequence & Photo-Locked Rule
- **Stage G1 (County Research & Approved Real Photography — MUST run and be approved first):**
  - Run `npm run county:discover -- --state IA --county <County>`, `npm run county:review -- --state IA --county <County>`, and `npm run county:verify -- --state IA --county <County>` (regression suite: `npm run county:test`).
  - Victory reveals MUST be **100% genuine, geographically verified (`data/geo/ia-counties.geojson` EPSG:4326), commercial + derivative eligible real photographs** approved by the developer in `reports/county-generation/ia/<county>/review-decisions.json`.
  - **Strictly forbidden:** AI-generated Victory photographs, illustrated postcard substitutes, unverified first-result Wikimedia (`commons.mjs auto`) picks, out-of-county/out-of-state homonym photos, or lowering quality below `80/100` just to fill 10 slots (emit `NEEDS_LOCAL_PHOTO` requests instead).
- **Stage G2 (Photograph-Locked Playable Mosaic — only after G1 photo approval):**
  - Consume the G1 Stage I `mosaicBrief` (`OBJECT` | `LANDMARK` | `SCENIC`). Because the Victory screen displays the completed mosaic **side-by-side** with the real photograph, the playable mosaic MUST depict the approved photograph's actual primary subject, silhouette, and distinguishing features (**never** substitute a generic snowman, carnival ticket, or unrelated barn).
  - **Never shrink mosaic grid dimensions** (`26×26` → `36×36`) to manufacture easier gameplay.
- **Stage G3 (Strategic Queue Generation & Difficulty Tuning):**
  - Establish the Three-Peak Rolling Wave (`Easy, Normal, Normal, Hard, Easy, Normal, Normal, Hard, Normal, Super Hard`) independently via basket queues, mechanics, and solver/bot tuning.
  - Keep maintenance workflows strictly separated: **photography-only replacements** (`public/postcards/` + `src/photo-credits.json`), **playable mosaic rebuilds (G2)** (`src/art/campaign-art.json`), and **strategic queue generation (G3)** (`src/campaign-tuning.json` / `src/campaignLayout.ts`).

## 1. Artwork, Silhouettes & Color Palettes (Colony-Flow Style Standard)
> **Canonical Visual Reference Library:** [`docs/colony-flow-references/README.md`](../../../docs/colony-flow-references/README.md) (**56 archived real Colony Flow screenshots** in `docs/colony-flow-references/examples/` + live **3×3 9-panel style sheet** at [`docs/colony-flow-references/style-board.jpg`](../../../docs/colony-flow-references/style-board.jpg)). Always consult and pass `style-board.jpg` into built-in Nano Banana 3 (`image-generator`) or the art pipeline when authoring or regenerating levels.

- **Progressive 10-step county canvas ladder (`26×26` → `34×34`/`35×35`/`36×36` showcases) — NEVER literal photo demakes:** Scale board size smoothly as each 10-level county gets harder:
  - **Steps 1–2 (Easy openers):** `26×26` (snappy warmups)
  - **Steps 3–4 (Early Normal):** `28×28`
  - **Steps 5–6 (Mid Normal):** `30×30`
  - **Step 7 (Ramp):** `32×32`
  - **Steps 8, 9, 10 (Late-county showstoppers):** **`34×34` (Step 8) → `35×35` (Step 9) → `36×36` (Step 10 Finale, up to `38×38` optional; hard engine cap `40×40`)** — matching Colony Flow's 35×35 showcase portraits (`examples/18-santa-closeup-35x35.jpg`) so the hardest stops and county finales reward players with richer, cooler artwork.
  - The real Wikimedia photo is the Postcard reward revealed on victory and serves as **thematic inspiration only**. Every board must spotlight a **single bold, centered hero subject** built from chunky 1–3 tile pixel strokes that read in **0.1 seconds** on mobile.
- **Strictly BANNED anti-patterns (the Level 79 Gull Point failure mode):**
  - **NO literal overcast photo copying** (`usePhotoReference: false` by default unless the reference photo has a crystal-clear, unobstructed centered silhouette).
  - **NO foreground occlusions:** Never draw foreground tree trunks, branches, telephone poles, fences, power lines, or parking lots blocking the focal landmark.
  - **NO muddy brown-on-brown, olive-on-brown, or overcast gray-on-brown palettes:** When depicting stone, timber, or brick Iowa landmarks, render masonry in bright sunlit cream/sandstone, roofs/accents in vivid barn-red, teal, or crisp dark-timber contrast, and set them against sparkling turquoise water, crisp sky blue, or pure white — never low-contrast earth-tone mush.
  - **NO tiny 80×80+ detailed mini-paintings shrunk down** into blurry mush, and **NO accidental tiny AI micro-text** (watermarks, unreadable street signs). *Deliberate, bold 3–5 letter chunky pixel word-art* (`5–8px` tall letters with `2px+` strokes and `#2a2233` outlines paired with a mascot/emblem — like `examples/16-love-winged-heart-lv261.jpg` and `examples/17-error-glitch-cat-lv227.jpg`) IS encouraged sparingly (~1 in 10–15 levels or special event/marquee boards like `IOWA`, `US 30`, `1UP`, `SURF`, `BOJI`).
- **Rich, varied clean backgrounds (go beyond repeating blue sky!):** Rotate across unobstructed, high-contrast grounds directly from our 56-screenshot library — **pure crisp white** (`#ffffff`), **bright sky blue + simple white pixel clouds**, **dramatic starry dark-plum night + giant white full moon** (`Lv 340`), **vivid magenta/orange/gold sunset** (`Lv 330`), **bold solid candy grounds** (canary yellow, lime/emerald green, coral-red, pastel pink, royal cobalt), or **exterior `.` cutouts**. Avoid slapping artificial cream borders onto regular levels when mechanics (keys, linked tubes, `?` crates) can drive difficulty; reserve scalloped postage stamps (`Lv 273`) for signature postcard/finale showcases.
- **Crisp 1px dark plum/charcoal outlines (`~75–80%` of boards):** Default to bold 1px dark plum/charcoal outlines (`#2a2233` / `#46334a`) around outer silhouettes AND internal color boundaries so adjacent zones never fuse into blobs during quantization. Only use colored outlines (e.g., warm orange/violet rim on cool sky blue) when figure-ground hue contrast is already extreme. Always preserve dark outlines (`--preserve-outline`) without letting them merge into medium browns.
- **5–7 vivid, high-contrast candy/toy-box colors (allowed band 4–8):** Keep palettes punchy, bright, and unmistakably distinct in CIELAB (`--merge 16..20`). Never inflate Hard/Super Hard levels to 11–15 near-identical muddy browns or greens.
- **Rotating board silhouettes across every 10-level county:**
  - **Shaped Organic / Circular Cutouts (`--key auto` / `--shape circle`, ~30%):** Exterior-flooded `.` empty cells hugging the subject's crisp outline or circular medallion (e.g., wildlife wreaths, watermelon popsicle `Lv 210`, rainbow heart `Lv 248`, candy cluster `Lv 205`, cosmic circle `Lv 260`).
  - **Full Edge-to-Edge Bold Icons & Scenes (`--shape square`, ~35%):** Centered playful mascots, close-up portraits (`Lv 202` Santa), dramatic starry nights (`Lv 340`), vivid sunsets (`Lv 330`), radiant flowers (`Lv 234`), or intentional word-art (`Lv 227`/`Lv 261`).
  - **Scalloped Postage Stamps (`--shape stamp`, ~15%):** Golden/cream perforated postcard stamp frame (`Lv 273` frog stamp) ideal for signature Iowa landmarks and County Finales.
  - **Tall Portraits (`~18×32`–`24×32`) & Wide Landscapes (`~32×22`) (~20%):** Tall portrait rectangles for standing people, crests, and towers (`Lv 332`, `Lv 333`, `Lv 334`, `Lv 269`) and wide landscape rectangles (`Lv 250`) for horizontal bridges, trains, or tractors.
- **Mandatory Quality Gate (Blind Recognition + Muddy-Blob Audit):**
  - Every generated board MUST pass both deterministic muddy-blob / hue-diversity checks (`npm run levels:audit` / generator board-health gate: rejecting excessive muddy brown+gray share, giant featureless blobs, or lost outlines) AND a **blind visual recognition check** on the actual rendered snapped `*-board.png` (confirming an unbiased viewer names the concrete subject in <0.5s with high Colony-Flow clarity) **before** committing to `src/art/campaign-art.json`.
- **Quantization command:**
  ```powershell
  node scripts/illustration-to-board.mjs <image> <scene-id> --width 26 --height 26 --colors 7 --merge 18 --preserve-outline --vivid --key auto --preview tmp/preview.png
  ```

## 2. Crate Sizing & Queue Feel (Zero "Crumbs")
- **Minimum crate size (`>= 6`–`10` tiles):** Never emit `1–4` tile crumb blocks. Merge small color remainders back into an adjacent/earlier block of the same color during reverse-peel emission so every tap produces a juicy stream.
- **Target crate sizes by tier:**
  - Easy / Normal: `10–24` tiles per box (clean, readable numbers).
  - Hard / Super Hard: `15–45` tiles per box (up to `50–70` for big background sweeps on 30×30+ boards).
- **Column ergonomics & natural narrowing:** Default to **4 columns** (~75% of levels) so crates stay large and readable on mobile, using **5 columns** selectively (~25%) as wide-tray variation on Hard/Super Hard showcase levels. Deal **varied column depths** at the start (each column holds a different number of crates) and let empty columns drop away so the tray naturally narrows and re-centers from **4 → 3 → 2 → 1** column as the player finishes the board.
- **Holding slots & boosters:** Keep **5 base holding slots** (expandable to 7 via Picnic Basket) and preserve parity across the 4 boosters (`extraSlot`, `shuffle`, `pickUp`, `combine`).

## 3. Focused Mechanic Identity (No "Mechanic Soup")
Give every level **0, 1, or at most 2 spotlight mechanics** so each board has a memorable rhythm instead of stacking every gimmick at once:

| Mechanic | Design Intent | Rules & Visual Clarity |
| :--- | :--- | :--- |
| **Pure Spatial Flow** | Palette cleanser & chapter opener (steps 1–2, plus periodic Normal/Hard breathers). | No locks, no links, no mystery. Difficulty comes from peel order, traps, and board shape. |
| **Color-Matched Keys & Padlocks** *(preferred lock mechanic)* | Spatial board-to-tray objective (1–3 color pairs). | Embed colored Key tokens in small dark sockets inside the artwork; matching colored Padlock crates wait in the tray and unlock as soon as their board key is reached and collected. Avoid passive "unlocks on any tap" locks. |
| **Linked / Hitched Bundles** | Slot-economy tension (pairs & occasional triples). | Support vertical, horizontal, and diagonal links (including row 1 → row 2 opening-move tension). Render a **two-tone rigid tube** matching Box A and Box B colors for instant readability. |
| **Mystery `?` Crates** | Controlled uncertainty in the tray. | Use sparingly (10–20% of non-top boxes on Mystery-themed levels). Keep visually distinct from padlocks and linked boxes. |
| **Hidden `?` Board Tiles** | Reveal-as-you-peel discovery. | Stamp cohesive 2×2 interior patches that reveal when adjacent tiles clear; avoid stacking with Keys + Mystery on the same board. |
| **Tier Visual Framing** | Immediate emotional cue before Tap 1. | Reflect difficulty tier in HUD/dock styling (e.g., Blue = Normal, Purple = Hard, Red = Super Hard). |

## 4. Difficulty Curve & Honest Tuning
- **Chapter rhythm (10 levels per county):** Alternate tension and release (e.g., `Easy → Easy → Normal → Normal (mechanic A) → Normal (breather) → Hard (mechanic B) → Normal → Hard → Super Hard → Postcard Finale`) instead of a flat uphill slog.
- **Solvability & fairness invariants:**
  - Every level MUST pass deterministic DFS solvability (`solveQueue`) AND real-engine replay (`replaySettledPicks`) with exact tile-to-crate color conservation.
  - Careful players (90% heuristic) should feel challenged on Hard/Super Hard without hitting unfair walls; random tapping must reliably lose on Easy+ levels.
  - Never alter `LEGACY_CAMPAIGN_LEVELS` when updating live campaign boards (preserves Showdown ghosts and v1 replay proofs).

## 5. Mandatory Verification Workflow
After any level, art, mechanic, or tuning change, run sequentially:
1. `npm run levels:tune -- <level-or-county-prefix>` *(when tuning knobs changed)*
2. `npm run levels:verify` *(must pass solver + real engine + zero off-band surprises)*
3. `npm run build` *(confirm zero TypeScript/Vite errors)*
