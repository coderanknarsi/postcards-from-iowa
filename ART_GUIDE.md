# Making a new level (art guide)

Each level uses **two images**:

| Image | Used for | Style |
|---|---|---|
| **Board image** | The `26×26`–`36×36` tile mosaic players clear | Simple, chunky pixel art with big flat color blocks locked to the approved photo's subject |
| **Postcard photo** | The Victory side-by-side reveal after the level is cleared | **Authentic, geographically verified, human-approved real photography ONLY** (never AI-generated photos or illustrated paintings) |

## Mandatory G1 → G2 → G3 County Generation Sequence

Never generate playable campaign mosaics before real photography is discovered, verified, and approved by the developer:

1. **Stage G1 — County Research & Photography Selection (Staging Only):**
   ```powershell
   npm run county:discover -- --state IA --county <CountyName>
   npm run county:review -- --state IA --county <CountyName>
   npm run county:verify -- --state IA --county <CountyName>
   ```
   - Researches 30–40 county subjects across all towns, verifies official US Census TIGERweb `EPSG:4326` county boundaries (`data/geo/ia-counties.geojson`), checks commercial + derivative rights, evaluates candidates with Gemini Vision (`<= 40` calls), and stages `reports/county-generation/ia/<county>/county-review.html` for human approval.
   - **STOP for developer approval** before promoting any photograph or starting G2. If fewer than 10 subjects have authentic `>= 80/100` photographs, leave honest `NEEDS_LOCAL_PHOTO` requests rather than lowering standards.
2. **Stage G2 — Photograph-Locked Playable Mosaic Generation:**
   - Consumes the human-approved G1 photograph and its Stage I `mosaicBrief` (`OBJECT` | `LANDMARK` | `SCENIC`).
   - The playable mosaic MUST preserve the approved photograph's actual primary subject, silhouette, and distinguishing features (e.g., an approved purple-and-orange Winter Games kite photo requires that kite mosaic—**never** substitute a generic snowman, carnival ticket, or unrelated barn).
   - Keep the progressive county board-size ladder (`26×26` Steps 1–2, `28×28` Steps 3–4, `30×30` Steps 5–6, `32×32` Step 7, `34×34` Step 8, `35×35` Step 9, `36×36` Step 10 Finale). **Never shrink mosaic resolution to manufacture easier gameplay.**
3. **Stage G3 — Strategic Queue Generation, Mechanics & Difficulty Tuning:**
   - Establishes the Three-Peak Rolling Wave gameplay difficulty (`Easy, Normal, Normal, Hard, Easy, Normal, Normal, Hard, Normal, Super Hard`) independently through reverse-peel basket queues, mechanics, and solver/bot verification—without degrading approved G1 photography or G2 mosaics.

### Distinct Maintenance Workflows
- **Photography-only replacement:** Updates an approved Victory reveal photograph (`public/postcards/<slug>.jpg` + `src/photo-credits.json`) without altering `src/art/campaign-art.json` or `src/campaign-tuning.json`.
- **Playable mosaic rebuild (G2):** Updates a level's pixel-art mosaic (`src/art/campaign-art.json`) to match its approved photograph, followed by G3 queue verification.
- **Strategic queue generation (G3):** Tunes basket queues, mechanics, and difficulty (`src/campaign-tuning.json` / `src/campaignLayout.ts`) while keeping `src/art/campaign-art.json` and `public/postcards/` bit-identical.

## 1. Authoring Board Mosaics (Stage G2 — After G1 Photo Approval)

Prompts that worked well (swap in the approved G1 photograph's exact subject):

**Board image (square, 1024×1024):**
> Simple chunky pixel art icon on a 26 by 26 (up to 36 by 36) pixel grid, scaled up, of **[exact subject from the approved G1 photograph, e.g. a red covered bridge over a blue creek with green trees]**. Very large flat blocks of solid color, about 6–7 colors total, crisp 1px dark outline, no gradients, no dithering, no anti-aliasing, no text. Square composition, subject centered and filling most of the frame. Retro mobile puzzle game pixel art.

> **Warning — No Illustrated or AI Postcard Reveals:** Never generate an AI "postcard painting" or travel-poster illustration for the Victory reveal (`public/postcards/`). Every Victory reveal must be a real photograph verified through Stage G1.

Tips:
- Pick subjects with **big, simple shapes** (a barn, a pig, a balloon). Thin details like spokes, wires, or crowds disappear at grid resolution.
- Avoid real logos and trademarks. Any real photos you didn't take yourself must pass Stage G1 commercial + derivative rights and geographic verification (see `public/postcards/README.md`).

## 2. Convert them (G2 Only)

```powershell
node scripts/image-to-level.mjs board.png my-landmark --postcard approved-real-photo.jpg --preview preview.png
```

This writes:
- `src/art/my-landmark.json`: the board's pixel art
- `public/postcards/my-landmark.jpg`: the reveal photo (resized, about 200 KB)
- `preview.png`: open it to check the board

Optional settings:
- `--colors 8`: how many tile colors (6–12)
- `--merge 14`: lower it to keep similar colors separate
- `--focus 0.5`: where to crop a wide image (0 = left, 1 = right)

If the preview looks muddy, simplify the board image, or hand-draw the art as rows of letters. `state-fair.json` and `high-trestle.json` were made that way.

## 3. Add it to the level list

In `src/levels.ts`:
1. Import the art: `import myLandmark from './art/my-landmark.json';`
2. Add an entry to `CATALOG`. Its position in the list is its level number.

```ts
{
  name: 'My Landmark',
  location: 'Town',
  county: 'Some County',
  history: 'Two sentences of local history or trivia.',
  ...board(myLandmark, true),        // true = add the frame (use for Normal/Hard)
  photo: 'postcards/my-landmark.jpg',
  difficulty: normal(123),            // easy(seed) | normal(seed, traps?) | hard(seed, traps?)
},
```

## 4. Check difficulty

```powershell
npm run levels:verify
```

Every level must say **win** in both the Solver and Real engine columns. Target loss rates for a careful player:

| Tier | Careful player loses |
|---|---|
| Easy | 0–8% |
| Normal | 25–55% |
| Hard | 60–90% |

If a level misses its band, change the seed (e.g. `normal(1123)`) or the trap count (`hard(seed, 24)`), then run the check again.

## Illustrated campaign boards (up to 36×36)

County campaign stops can use an illustrated board instead of the original scene art. The real postcard photo is only **inspiration**: the board is a bold, simplified "icon scene" of the place (one hero subject, a simple sky and ground, big flat color areas), not a copy of the photo.

1. **Check the photo** in `public/postcards/` actually shows the stop (credits live in `src/photo-credits.json`).
2. **Generate the illustration** using the photo as a reference (save it as `art-src/campaign/<scene-id>.png`):
   > Bold, simple pixel-art icon scene loosely inspired by the reference photo (inspiration only, not a copy): **[hero subject]**, front and center and large, **[one or two simple supporting elements]**, a plain blue sky. Cozy mobile puzzle game style like a cross-stitch picture. Strict grid of exactly **N by N** large square pixels filling the entire square image edge to edge, no empty margins; every pixel a crisp flat solid square, no anti-aliasing, no gradients, no dithering, no texture noise, no text, no border. Only **K** colors total. Very large clean solid color areas, simple readable shapes, 1-pixel dark outline around the subject.

   For a **silhouette** board (a tower, an apple, a quilt block), add *"isolated on a perfectly flat solid pure magenta (#FF00FF) background"*. Only cut the board to a shape when the shape *is* the subject. Transparent PNGs work too.
3. **Convert it:**
   ```powershell
   node scripts/illustration-to-board.mjs art-src/campaign/<scene-id>.png <scene-id> --width native --colors 10 --preview preview.png
   ```
   `--width native` finds the illustration's own pixel grid, so shapes aren't sliced. If the detected size looks wrong, force the pitch in source pixels (`--pitch 36.6` means 1024 / 36.6 = 28 cells). Add `--key #ff00ff` for silhouettes, or use `--width 24 --height 24` for a fixed size. This writes `src/art/campaign-art.json[<scene-id>]`.

   Which mode to use:
   - **Fixed** (`--width 24 --height 24`) works best for very chunky art.
   - **Fit** (`--width fit --size 26`) searches nearby grid offsets for the cleanest cells and then shrinks to the target size. Use `--range 24,28` to try several sizes. Fit is better for medium-detail art.
   - A transparent PNG becomes a silhouette automatically. Add `--no-key` to keep the full scene.
   - If a board comes out speckled or the subject disappears, redraw the illustration simpler instead of fighting the converter: *"exactly N by N large square pixels… every shape at least 2 pixels thick, no speckles, no scattered single pixels… Only K colors."*
4. **Wire it up** in the `ILLUSTRATED` table in `src/levels.ts` (level key → art id, tier, optional `contour` to seal a silhouette whose colors all touch its edge, and `frame: true` for open-sky scenes at Normal and above, which otherwise play too easy).
5. **Tune and verify:** `npm run levels:tune -- madison-9`, then `npm run levels:verify -- --key=madison-9`.

| Tier | Board | Colors |
|---|---|---|
| Easy | 20–24 | 6–8 |
| Normal | 24–28 | 8–10 |
| Hard | 28–32 | 10–12 |
| Super Hard | 32–36 (max) | 12–14 |
