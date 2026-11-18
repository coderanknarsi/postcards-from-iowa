# Making a new level (art guide)

Each level uses **two images**:

| Image | Used for | Style |
|---|---|---|
| **Board image** | The 24×24 tile picture players clear | Simple, chunky pixel art with big flat color blocks |
| **Postcard photo** | The big reveal after the level is cleared | A **real photo** of the place. See `public/postcards/README.md` (`scripts/commons.mjs`) |

## 1. Generate the images

Prompts that worked well (swap in your landmark):

**Board image (square, 1024×1024):**
> Simple chunky pixel art icon on a 24 by 24 pixel grid, scaled up, of **[subject, e.g. a red covered bridge over a blue creek with green trees]**. Very large flat blocks of solid color, about 8 colors total, no gradients, no dithering, no anti-aliasing, no text. Square composition, subject centered and filling most of the frame. Retro mobile puzzle game pixel art.

**Postcard painting (landscape, 1536×1024):**
> Vibrant illustrated vintage travel postcard artwork (no text, no lettering, no words, no border) of **[landmark and setting]**. Bold, clean flat color shapes with soft shading, cheerful warm palette, cozy hand-painted mobile-game illustration style. Landscape composition, subject centered.

Tips:
- Pick subjects with **big, simple shapes** (a barn, a pig, a balloon). Thin details like spokes, wires, or crowds disappear at 24×24.
- Avoid real logos and trademarks. Any images or real photos you didn't make need a license that allows commercial use (see `public/postcards/README.md`).

## 2. Convert them

```powershell
node scripts/image-to-level.mjs board.png my-landmark --postcard painting.png --preview preview.png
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
