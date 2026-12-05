# Adding counties and levels

The game is an **Iowa road trip**: one chapter per county. Each chapter is a run of everyday-picture levels
that ends with one or more **landmark** levels, which award a postcard with a real photo.

| Piece | Where | Tool |
|---|---|---|
| Chapters (counties, order, which pictures, difficulty) | `src/levels.ts` (`CHAPTER_DEFS`) | edit by hand |
| Everyday picture library (34 Iowa pictures + facts) | `scripts/build-pictures.mjs` → `src/art/pictures.json` | `npm run build:pictures` |
| Landmark boards (24×24) | `src/art/*.json` | `node scripts/image-to-level.mjs` (see `ART_GUIDE.md`) |
| Postcard photos + credits | `public/postcards/`, `src/photo-credits.json` | `node scripts/commons.mjs` |
| Campaign cutout art and regional objectives | `src/levels.ts`, `src/campaignLayout.ts` | edit by hand |
| Campaign queue tuning | `src/campaign-tuning.json` | `npm run levels:tune` |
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

## Campaign design and verification

- **Footprints:** Keep full scenes intact when the surroundings tell the story, such as a covered bridge over a river.
  Opt into a cutout in `campaignArtFor` only when the subject reads on its own. Use `.` for deliberate negative space
  around the actual art, not a geometric mask applied to a finished picture. The bees can fly through those empty cells,
  so replay-verify the supply queue after changing a silhouette. Update the verifier's cutout list for newly authored art.
- **Prairie Pollination:** Clearing the marked flower tiles opens the wax-covered region. Selected later levels also
  unlock a Field Cache in the supply queue. Cache contents are part of the original supply budget. Unlike ordinary
  padlocks, a Field Cache can't be opened with a neighboring dispatch or Shuffle.
- **Bundles and reveals:** Mystery crates reveal on dispatch; hidden board tiles reveal when exposed. Twine connects
  pairs and later Barn-Quilt Bundles of three. A bundle needs one holding slot per member before it can move.
- **Queue finale:** Once the remaining crates fit in two rows, the queue spreads them over the available columns,
  keeping the current front choices first. It then fits in one row. Holding capacity does not shrink. When no
  supplies remain, campaign bees speed up the last deliveries; the elapsed stopwatch still runs normally.
- **Pacing:** Start chapters with a breather and save stacked mechanics for later levels. Use combined mechanics to
  change decisions, not simply increase the tile count.

Run `npm run levels:verify -- --quick` for exact fixed-step playthroughs, including supply counts, blockers,
bundle capacity, the queue taper, and finale duration. Run `npm run levels:verify` for simulated difficulty bands too.
To check just a few edited levels, append `--key=madison-10,warren-10` after the npm `--` separator.
After a board edit, `npm run levels:verify -- --recipes` prints alternate queue variants found by fixed-step replay;
merge the `variant` values into the existing campaign tuning without replacing other knobs. Don't edit
`src/level-tuning.json` for the new campaign: it preserves old campaign proofs and the existing Showdown rotation.
Daily Harvest and Showdown do not opt into the new campaign rules.

## Saved progress

Saves store each cleared level's **key** (e.g. `jackson-3`), not its number. Adding or reordering chapters in an
update is safe: a player keeps every level they cleared, and new counties inserted before their position simply show
up as unplayed. **Never rename a chapter `slug`** after release, because that changes its levels' keys.
