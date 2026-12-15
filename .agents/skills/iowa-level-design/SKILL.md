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

## 1. Artwork, Silhouettes & Color Palettes
- **Preserve rich, distinct artwork color variation:** Let each level's pixel art keep the colors that make its Iowa landmark unique (Easy 6–8, Normal 8–10, Hard 10–12, Super Hard 12–14) — never crush boards down to a rigid 4-color cap. Only merge genuinely indistinguishable near-duplicate shades so every color stays readable on mobile.
- **Dithering & clean pixel shapes:** Prefer crisp graphic pixel art (18×18 to 32×32) with purposeful clusters and light checkerboard dithering rather than noisy photorealistic speckling.
- **Natural silhouettes over artificial frames:**
  - Mix full-canvas square scenes (~60%) with **shaped silhouette cutouts** (~40%, using `.` empty cells around subjects like pies, bridges, tractors, state fair icons, animals).
  - **Avoid artificial uniform borders** (e.g., slapping `#8e5bd6` purple frames around finished artwork). Let the art's natural sky, outline, or silhouette create peel layers.
- **Quantization command:**
  ```powershell
  node scripts/illustration-to-board.mjs <image> <scene-id> --width fit --colors 7 --merge 14 --preview tmp/preview.png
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
