# Adding counties and levels

The game is an **Iowa road trip**: one chapter per county. Each chapter is a run of everyday-picture levels
that ends with one or more **landmark** levels, which award a postcard with a real photo.

| Piece | Where | Tool |
|---|---|---|
| Chapters (counties, order, which pictures, difficulty) | `src/levels.ts` (`CHAPTER_DEFS`) | edit by hand |
| Everyday picture library (34 Iowa pictures + facts) | `scripts/build-pictures.mjs` → `src/art/pictures.json` | `npm run build:pictures` |
| Landmark boards (24×24) | `src/art/*.json` | `node scripts/image-to-level.mjs` (see `ART_GUIDE.md`) |
| Postcard photos + credits | `public/postcards/`, `src/photo-credits.json` | `node scripts/commons.mjs` |
| Difficulty tuning (seeds, traps, honest tier labels) | `src/level-tuning.json` | `npm run levels:tune` |
| Win check | — | `npm run levels:verify` |
| Iowa county map | `src/iowa-map.json` | `npm run build:map` (US Census data, already built) |

## Add a new county

1. **Pick the landmark** and get its postcard photo:
   ```powershell
   node scripts/commons.mjs search "Category:Maquoketa Caves State Park" --sheet picks.png
   node scripts/commons.mjs fetch maquoketa-caves "File:<chosen photo>.jpg"
   ```
2. **Make the landmark board.** Either convert a simple pixel-art image with `scripts/image-to-level.mjs`, or reuse a library picture at size 20.
3. **Add the landmark** to `LANDMARKS` in `src/levels.ts` (name, location, county, two-sentence history, board, photo, difficulty).
4. **Add the chapter** to `CHAPTER_DEFS`, in road-trip order:
   ```ts
   {
     county: 'Jackson County', seat: 'Maquoketa', slug: 'jackson',
     steps: [p('eagle', 16, 'Normal'), p('riverboat', 20, 'Normal'), p('pumpkin', 20, 'Hard', true), finale('maquoketa')],
   },
   ```
   `p(picture, size, tier, mirror?)` uses a library picture. Size is 12, 14, 16 or 20; bigger boards can be made harder. `mirror` flips it for variety.
   **Pacing ("rising sawtooth"):** Only Counties 1–2 use `Easy`. From County 3 onward, open each county on a brisk `Normal` breather (usually size 16), alternate `Normal` and `Hard` mid-county rather than stacking 3 `Hard` boards in a row, and set the landmark finale to `Hard` so earning the county postcard feels like a milestone clear.
   The map lights up the county automatically when the chapter name matches the county name.
5. **Tune and verify:**
   ```powershell
   npm run levels:tune -- jackson   # only the new chapter's levels
   npm run levels:verify            # every level must say "win"
   ```
   If verify flags a few levels as outside their band, repair just those with a wider search; the tuner keeps the
   old settings for any level where the new try isn't better:
   ```powershell
   npm run levels:tune -- polk-3,story-1 --deep
   ```
   The tuner simulates two players on every level: a **careful player** (taps a collectible color 90% of the time)
   and a **random tapper** (taps any box without thinking). It searches scramble, traps, layer span, box sizes and
   tray width until the level fits its tier, proves it winnable (solver + real-engine replay), and labels it by how
   often the careful player actually loses:

   | Tier | Careful player loses | Random tapper loses |
   |---|---|---|
   | Tutorial (levels 1–3) | 0–5% | 0–35% (may be won freely) |
   | Easy | 0–15% | at least 35% |
   | Normal | 16–55% | at least 70% |
   | Hard | 56–90% | at least 90% |

   `levels:verify` reports all three players and flags any level outside its band. A full re-tune of every level
   takes about 7 minutes.

## Add a picture to the library

Add an entry to `PICTURES` in `scripts/build-pictures.mjs`: an id, a name, **one true Iowa fact** (shown on the Victory
screen; double-check it), a color legend, and shapes drawn in a 16×16 design space. Then:
```powershell
npm run build:pictures -- --preview preview.png --size 16
```
Open `preview.png` and check it at size 12 too. Thin details (wires, spokes) only work at 16–20.

## Publish a player-submitted photo

Players send photos from the Iowa Map tab. Review them in the **Level Studio** (Settings → Level Studio in
`npm run dev`, or `/?studio=1`), tune and playtest, then **Approve** → **Export bundle** and run:
```powershell
node scripts/import-submission.mjs path\to\<slug>.submission.json
```
It writes the photo, the board art and the photo credit, and prints the `levels.ts` snippet to paste. Run
`npm run levels:verify` afterwards. Full details: GAME_PLAN.md, section 7.

## Difficulty notes

- **Cut-out silhouettes:** Everyday pictures render on open barnwood ground (`.` → `colorId = 0`). After the 3 tutorial
  levels, every silhouette is wrapped in a 1-tile dark contour (`#3b243e`) that seals the inner colors until harvested.
- **Background fill (last resort):** thin pictures (bicycle, wind turbine…) expose almost every tile at once. When the
  tuner can't reach the band otherwise, it sets `fill: true` and the open ground becomes a soft background color layer
  (`withBackground()` in `levels.ts`), so the picture stays sealed until its surroundings are cleared.
- **Bottom-up reachability & Twin Barns:** Tractors enter strictly along the bottom edge (`y === size`) and carve upward
  through cleared cells. From Level 18 onward, 16×16+ boards open two barn entrances (`25%` and `75%` along the bottom)
  so tractors dispatch from whichever barn door is nearest their target tile.
- **Padlocked Crates (Level 12+):** Normal/Hard levels place 1–2 locked crates in rows 1–3 (`lockedCount`). Once a
  padlocked crate reaches `row 0`, playing any other column (or using Weather Vane / Shuffle) pops the padlock open.
- **Hitched Box Pairs (Level 14+):** Normal and Hard levels tie 1–2 pairs of tray boxes together with baling twine
  (`linkId`) — either horizontally across neighbor columns or vertically down the same column. Tapping stages both
  boxes into 2 holding slots (keeping their twine connector bar visible while they count down on delivery).
- **Tray columns** default to the board size (3 for 12–14, 4 for 16, 5 for 20+) and compact left-and-up as columns
  empty near the end of a level.
- **Mystery Boxes (`?`, Level 8+):** keep their color and count completely hidden **until tapped into a holding slot**.
  Rates: Easy 0%, Normal 12%, Hard 22% of non-top non-hitched/non-locked blocks.
- **Foggy `?` Board Pixels (Level 29+):** small interior clusters of pixels start hidden under `?` (`hiddenTileRate`:
  Normal 12%, Hard 18% of buried interior pixels) and reveal their true color as soon as an adjacent tile clears.
- Difficulty comes from the **board layout and tray order**, never timers: outlines and frames seal colors, scramble
  deals some boxes ahead of their turn, and "trap" boxes from deep layers are dealt early (traps work on trays of any
  size). A box sent before its color is reachable parks in a slot; five parked boxes is a loss.
- 12×12 and 14×14 boards suit Easy. Use 16+ for Normal and 20 for Hard; very thin pictures may end up Easy.
- Keep a **sawtooth**: a few easy wins, a spike, then a landmark finale.

## Saved progress

Saves store each cleared level's **key** (e.g. `jackson-3`), not its number. Adding or reordering chapters in an
update is safe: a player keeps every level they cleared, and new counties inserted before their position simply show
up as unplayed. **Never rename a chapter `slug`** after release, because that changes its levels' keys.
