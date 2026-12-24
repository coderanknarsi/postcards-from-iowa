# Colony Flow Visual Reference Library

Permanent reference archive of **56 real Colony Flow puzzle boards** curated to ground our level-art generation pipeline (built-in Nano Banana 3 `image-generator`, `scripts/generate-level-art.mjs`, `supabase/functions/generate-level-art/index.ts`), art quantization (`scripts/illustration-to-board.mjs`), art auditing (`scripts/audit-level-art.mjs`), and level design rubric (`.agents/skills/iowa-level-design/SKILL.md`).

> **Why this archive exists:** Our earlier Level 79 (*Gull Point State Park*) board collapsed into an unreadable brown blob because the generator copied a dark overcast photograph — giant foreground oak tree trunk, brown roof, and brown walls — into a dense mini-painting without dark outlines, which then fused into one muddy mass at 32×32. Studying real Colony Flow boards side-by-side makes the difference unmistakable: Colony Flow **never** demakes busy overcast photos; it designs chunky, playful, iconic candy-colored pixel illustrations (`26×26`–`36×36`, plus tall portraits, landscape cards, stamps, and organic cutouts) that read in **0.1 seconds** on a phone screen.

---

## Live 3×3 Visual Style Sheet (`style-board.jpg`)

![Colony Flow 3x3 Style Board](./style-board.jpg)

`docs/colony-flow-references/style-board.jpg` (`1220×1220`, 3×3 composite on a clean `#706b8b` slate mat) crops strictly to the puzzle tile grids of **9 diverse, highest-clarity examples** — with **zero mobile ad banners and zero UI chrome** — so our art pipeline passes all 9 visual archetypes in one reference image:

| Position | Source Example | Archetype & What It Teaches |
| :--- | :--- | :--- |
| **Top-Left** | [`01-frog-hoodie-puppy.jpg`](./examples/01-frog-hoodie-puppy.jpg) | **Bright Outdoor Mascot:** Icy sky blue + cyan water + lily pad with a charming centered critter — zero murky skies or muddy browns. |
| **Top-Center** | [`04-popcorn-3d-glasses-lv308.jpg`](./examples/04-popcorn-3d-glasses-lv308.jpg) | **Crisp White Bold Icon:** Pure white ground + bold 1px dark plum outlines + 6 high-contrast candy colors for instant 0.1s object readability. |
| **Top-Right** | [`7cc0aea5-94b7-46dd-9cce-4f98e34f2975.JPEG`](./examples/7cc0aea5-94b7-46dd-9cce-4f98e34f2975.JPEG) | **Starry Night Silhouette (Lv 340):** Glowing purple cat & huge pure-white full moon on a dark-plum starry night sky — rich nighttime contrast without mud. |
| **Mid-Left** | [`d0ee14f7-0b9c-42c7-a301-a179bdf357e8.JPEG`](./examples/d0ee14f7-0b9c-42c7-a301-a179bdf357e8.JPEG) | **Golden Scalloped Postage Stamp (Lv 273):** Joyful frog framed in a scalloped gold-and-cream stamp border — ideal inspiration for Iowa county postcard finales. |
| **Mid-Center** | [`15-tiger-wreath-medallion-lv307.jpg`](./examples/15-tiger-wreath-medallion-lv307.jpg) | **Circular Cutout Medallion (Lv 307):** Exterior `.` cutout framing a bold wildlife portrait with crisp dark stripes, white muzzle breaks, and vivid wreath. |
| **Mid-Right** | [`80126c60-bf2f-43f1-8697-d694ab5706d2.JPEG`](./examples/80126c60-bf2f-43f1-8697-d694ab5706d2.JPEG) | **Radiant Nature Hero (Lv 234):** Oversized golden sunflower on crisp bright sky blue with simple white pixel clouds — pure Midwest botanical clarity. |
| **Bot-Left** | [`18-santa-closeup-35x35.jpg`](./examples/18-santa-closeup-35x35.jpg) | **35×35 Showcase Close-Up (Lv 202):** Expressive large-canvas close-up portrait (1,225 tiles) with cool cyan shading and crisp 1px dark plum linework. |
| **Bot-Center** | [`17-error-glitch-cat-lv227.jpg`](./examples/17-error-glitch-cat-lv227.jpg) | **Chunky Pixel Word-Art (Lv 227):** Bold 5-letter pixel typography (`ERROR`) paired with a charming mascot — great for `IOWA`, `1UP`, `US 30`, or `SURF` boards. |
| **Bot-Right** | [`ad49fb3f-3a65-459a-843d-f5e199025c59.JPEG`](./examples/ad49fb3f-3a65-459a-843d-f5e199025c59.JPEG) | **Tall Portrait Crest (Lv 334):** Narrow portrait rectangle (~22×32) with gleaming gold, white, and royal blue on dark plum — great for towers, athletes, and emblems. |

---

## Core Colony Flow Style Rules (Distilled From All 56 Boards)

1. **Progressive 10-Step County Canvas Ladder (`26×26` → `34×34`/`35×35`/`36×36` Showcases) — Never Shrunk High-Res Paintings**
   - Scale board size smoothly as each 10-level county gets harder: **Steps 1–2 (`26×26`) → Steps 3–4 (`28×28`) → Steps 5–6 (`30×30`) → Step 7 (`32×32`) → Step 8 (`34×34`) → Step 9 (`35×35`) → Step 10 County Finale (`36×36`, up to `38×38` optional)**.
   - Compose features with deliberate 1–3 tile strokes — never blurry 80×80+ mini-landscapes or stiff architectural blueprints.
   - **Intentional Chunky Word-Art (Sparingly, ~1 in 10–15 levels):** Ban accidental tiny AI text/watermarks, while welcoming deliberate **bold 3–5 letter pixel word-art** (`5–8px` tall, `2px+` strokes, crisp `#2a2233` outlines) paired with a character or emblem (like `LOVE` Lv 261 and `ERROR` Lv 227).
2. **Playful, High-Charm Silhouettes & Varied Aspect Ratios (Not Just Squares!)**
   - Across all 56 screenshots, Colony Flow keeps boards fresh by rotating **6 distinct silhouettes**:
     1. **Full Edge-to-Edge Squares** (characters, food, flowers, skies, dramatic close-ups)
     2. **Organic & Circular Cutouts** (rainbow heart Lv 248, watermelon popsicle Lv 210, candy cluster Lv 205, tiger medallion Lv 307, cosmic alien Lv 260)
     3. **Golden Scalloped Postage Stamps** (frog stamp Lv 273)
     4. **Tall Portrait Rectangles (~18×32 to 24×32)** (standing athletes Lv 332/333, royal crest Lv 334, goldfish bag Lv 269, plumber Lv 309)
     5. **Wide Landscape Rectangles (~32×22)** (sleeping puppy Lv 250 — ideal for bridges, trains, tractors)
     6. **Circular Heraldic Badges / Crests on White** (Lv 318, Lv 328)
   - Real landmark photos are **thematic inspiration only**, NEVER literal compositions to copy. Ban foreground tree trunks, power lines, parking lots, and overcast gray mush.
3. **Rich, Varied Backdrop Palettes (Beyond Just Blue Sky)**
   - Rotate across **pure crisp white** (`Lv 254, 256, 261, 269, 308, 328`), **bright sky blue + clouds** (`Lv 234, 246, 268, 274, 278, 301`), **dramatic starry dark-plum night** (`Lv 340, 334`), **vivid sunset gradients** (magenta/orange/gold `Lv 330`), **solid candy grounds** (canary yellow `Lv 244, 280, 332, 337`, emerald/lime green `Lv 242, 265, 333, 335`, coral-red `Lv 251, 258, 309`, pastel pink `Lv 320`, cobalt blue `Lv 227`), and **exterior `.` cutouts**.
4. **Crisp 1px Dark Plum/Charcoal Outlines + 5–7 High-Contrast Candy Colors**
   - Default to crisp 1px dark plum/charcoal ink (`#2a2233` / `#46334a`) separating color zones so tiles never bleed into muddy blobs.
   - Keep palettes punchy (median 6–7 colors, well-separated in CIELAB). Never generate muddy brown-on-brown or overcast gray-on-brown scenes.
5. **Edge-to-Edge Art + Mechanics-Driven Difficulty**
   - Colony Flow rarely needs artificial cream outer borders on standard levels — its hardest boards stay edge-to-edge and drive tension through **focused mechanics** (colored keys & padlocks, linked/hitched crate tubes, mystery `?` crates, and tight 3–5 column queues). Reserve scalloped postage-stamp frames selectively for signature postcard/finale showcases.

---

## Complete Catalog of All 56 Archived Examples (`examples/`)

### Core Curated Set (`01`–`18`)

| # | File | Level & Subject | Grid Shape | Backdrop | Outline / Palette Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 01 | [`01-frog-hoodie-puppy.jpg`](./examples/01-frog-hoodie-puppy.jpg) | Frog-Hoodie Puppy on Lily Pad | Full square (~30×28) | Icy sky + cyan water | Dark green rim + plum face; 8 bright colors |
| 02 | [`02-cosmic-medallion-lv300.jpg`](./examples/02-cosmic-medallion-lv300.jpg) | Lv 300 — Cosmic Fawn Medallion | Circular cutout (~26×26) | Exterior `.` cutout | Dark plum outer ring + neon cyan/amber contrast |
| 03 | [`03-holiday-knit-crest-lv314.jpg`](./examples/03-holiday-knit-crest-lv314.jpg) | Lv 314 — Holiday Knit Crest | Tall portrait (~23×31) | Pure crisp white | 4 stark primary colors, zero dark ink |
| 04 | [`04-popcorn-3d-glasses-lv308.jpg`](./examples/04-popcorn-3d-glasses-lv308.jpg) | Lv 308 — 3D-Glasses Popcorn Bucket | Full square (~28×28) | Pure crisp white | Bold 1px dark plum everywhere; 6 candy colors |
| 05 | [`05-pink-puffball-lv303.jpg`](./examples/05-pink-puffball-lv303.jpg) | Lv 303 — Cute Pink Puffball | Full square (~27×26) | Pure crisp white | Ultra-clean 4 colors w/ dark plum outline |
| 06 | [`06-blue-circle-badge-lv318.jpg`](./examples/06-blue-circle-badge-lv318.jpg) | Lv 318 — Blue Circular Emblem | Full square (~23×23) | Pure crisp white | Thick 2px dark ring; 3 chunky colors |
| 07 | [`07-super-star-lv301.jpg`](./examples/07-super-star-lv301.jpg) | Lv 301 — Smiling Super Star | Full square (~29×28) | Turquoise sky + white clouds | Warm tangerine/gold star vs cool sky |
| 08 | [`08-piggy-king-lv289.jpg`](./examples/08-piggy-king-lv289.jpg) | Lv 289 — Royal Piggy King | Full square (~29×28) | Solid pastel icy blue | Crisp dark plum around crown, snout & cape |
| 09 | [`09-green-cap-plumber-lv309.jpg`](./examples/09-green-cap-plumber-lv309.jpg) | Lv 309 — Green-Cap Plumber | Tall portrait (~19×29) | Solid vibrant coral-red | Classic 8-bit sprite popping off coral ground |
| 10 | [`10-mom-gold-medal-lv320.jpg`](./examples/10-mom-gold-medal-lv320.jpg) | Lv 320 — "Mom" #1 Gold Medal | Full square (~27×27) | Pastel pink w/ hearts | Crimson ribbon + gold medal w/ dark plum ink |
| 11 | [`11-berry-blossom-chick-lv290.jpg`](./examples/11-berry-blossom-chick-lv290.jpg) | Lv 290 — Berry-Blossom Chick | Full square (~28×28) | Solid bright sky cyan | Sunny yellow + crimson berry contrast |
| 12 | [`12-blue-red-ornament-emblem-lv296.jpg`](./examples/12-blue-red-ornament-emblem-lv296.jpg) | Lv 296 — Festive Emblem | Full square (~28×28) | Solid emerald green | Cobalt/ruby/gold toy-box hues w/ dark ink |
| 13 | [`13-smirking-fox-portrait-lv297.jpg`](./examples/13-smirking-fox-portrait-lv297.jpg) | Lv 297 — Framed Smirking Fox | Full square w/ corner frame | Pure crisp white | Expressive close-up face inside dark corner frame |
| 14 | [`14-pastel-crystals-lv294.jpg`](./examples/14-pastel-crystals-lv294.jpg) | Lv 294 — Pastel Crystal Spires | Full square (~32×32) | Pure crisp white + sparkles | Vertical faceted spires kept crisp by 1px plum ink |
| 15 | [`15-tiger-wreath-medallion-lv307.jpg`](./examples/15-tiger-wreath-medallion-lv307.jpg) | Lv 307 — Bengal Tiger Medallion | Circular cutout (~28×28) | Exterior `.` cutout | Vibrant orange tiger + green/violet leaf ring |
| 16 | [`16-love-winged-heart-lv261.jpg`](./examples/16-love-winged-heart-lv261.jpg) | Lv 261 — "LOVE" Winged Heart | Full square (~28×27) | Pure crisp white | Bold chunky pixel word-art + winged red heart |
| 17 | [`17-error-glitch-cat-lv227.jpg`](./examples/17-error-glitch-cat-lv227.jpg) | Lv 227 — "ERROR" Glitch Cat | Full square (~30×30) | Solid royal cobalt blue | Red/cyan glitch word-art + white pixel cat |
| 18 | [`18-santa-closeup-35x35.jpg`](./examples/18-santa-closeup-35x35.jpg) | Lv 202 — Santa Close-Up Showcase | Showcase square (35×35) | Deep holly green + red hood | 1,225-tile close-up portrait w/ icy beard shading |

### Expanded Reference Drops (`19`–`56`, `.JPEG` Screenshots)

| # | File | Level & Subject | Grid Shape | Backdrop & Key Takeaway |
| :--- | :--- | :--- | :--- | :--- |
| 19 | [`03a97f34-0dc9-49d2-a112-3b5aef3721b8.JPEG`](./examples/03a97f34-0dc9-49d2-a112-3b5aef3721b8.JPEG) | Lv 242 — Grumpy Cute Bull w/ Flower | Full square | Solid vivid emerald green; huge expressive face, 5 colors |
| 20 | [`05d1d682-726f-407c-aa49-ad52ee4e9913.JPEG`](./examples/05d1d682-726f-407c-aa49-ad52ee4e9913.JPEG) | Lv 278 — Cheeky Calico Cat & Heart | Full square | Bright cyan sky + emerald grass + linked tubes |
| 21 | [`0843d43f-4027-4f6e-927c-51d5e5e7aa94.JPEG`](./examples/0843d43f-4027-4f6e-927c-51d5e5e7aa94.JPEG) | Lv 251 — Grumpy Lop-Eared Bunny | Full square | Solid crimson-red ground + 2 colored keys |
| 22 | [`0e4d211a-5c0e-416b-aea5-67753356bb6c.JPEG`](./examples/0e4d211a-5c0e-416b-aea5-67753356bb6c.JPEG) | Lv 256 — Juicy Watermelon Slices | Full square | Pure crisp white + vivid red/lime fruit + keys |
| 23 | [`17183c9a-4b89-44cd-bf6d-075cd3967573.JPEG`](./examples/17183c9a-4b89-44cd-bf6d-075cd3967573.JPEG) | Lv 236 — Smiling Coral Octopus | Full square | Sparkling turquoise water w/ white bubbles; 4 colors |
| 24 | [`24790515-de9a-4b8f-87c9-d8070458f88e.JPEG`](./examples/24790515-de9a-4b8f-87c9-d8070458f88e.JPEG) | Lv 274 — Tropical Bird in Wildflowers | Full square | Bright sky + corner sun + dotted flower meadow |
| 25 | [`39e57633-8ef7-4930-b7db-e936fe72f318.JPEG`](./examples/39e57633-8ef7-4930-b7db-e936fe72f318.JPEG) | Lv 202 — Santa Close-Up *(full UI of #18)* | Showcase square (35×35) | Shows 4-column tray sizing (15–20 tile crates) on 35×35 |
| 26 | [`3c91ca50-f017-4634-8149-b76da9a4e99e.JPEG`](./examples/3c91ca50-f017-4634-8149-b76da9a4e99e.JPEG) | Lv 227 — "ERROR" Glitch Cat *(full UI of #17)* | Full square | Shows 5-column tray & linked vertical tubes |
| 27 | [`4018d311-1059-49d1-9d2b-1e4d153d0bff.JPEG`](./examples/4018d311-1059-49d1-9d2b-1e4d153d0bff.JPEG) | Lv 250 — Sleeping Corgi Puppy | **Wide landscape** (~32×22) | Warm peach/cream ground; shows horizontal framing |
| 28 | [`4e81e2dd-d186-4ef5-bd88-fce6dcf045f7.JPEG`](./examples/4e81e2dd-d186-4ef5-bd88-fce6dcf045f7.JPEG) | Lv 258 — Reindeer-Hat Mascot | Full square | Solid vivid coral-red ground + cute character pose |
| 29 | [`57d9a5af-c555-45d6-8b19-c391e02e6f66.JPEG`](./examples/57d9a5af-c555-45d6-8b19-c391e02e6f66.JPEG) | Lv 279 — Surprised Red Bull in Water | Full square | Sunny yellow upper half + cyan water lower half |
| 30 | [`5eee8465-1529-49bf-9ea8-02c5f30d90bb.JPEG`](./examples/5eee8465-1529-49bf-9ea8-02c5f30d90bb.JPEG) | Lv 335 — Chill Dog Character Portrait | Full square | Solid bright emerald green + 3 colored keys |
| 31 | [`64d81f4d-d6b4-43e2-889e-040d01a920b7.JPEG`](./examples/64d81f4d-d6b4-43e2-889e-040d01a920b7.JPEG) | Lv 267 — Rainbow Celtic Knot | Full square | Pure crisp white + symmetric woven rainbow bands |
| 32 | [`66486afa-cc9a-430c-968e-6ad4333d4aff.JPEG`](./examples/66486afa-cc9a-430c-968e-6ad4333d4aff.JPEG) | Lv 268 — Classic Red Biplane | Full square | Clean bright sky blue w/ horizon stripe; bold red focal |
| 33 | [`690a4b81-9e9a-4c77-b931-14e040450fc7.JPEG`](./examples/690a4b81-9e9a-4c77-b931-14e040450fc7.JPEG) | Lv 280 — Pastel Rainbow Snail | Full square | Solid soft cream-yellow ground + cyan/magenta spiral shell |
| 34 | [`78cecaf3-76a5-45d7-a854-2f28a25e63ae.JPEG`](./examples/78cecaf3-76a5-45d7-a854-2f28a25e63ae.JPEG) | Lv 244 — Cartoon Yellow Sponge Face | Full square | Edge-to-edge yellow face filling 100% of canvas |
| 35 | [`795f2a04-4d68-46a7-bb24-0afad0f807c5.JPEG`](./examples/795f2a04-4d68-46a7-bb24-0afad0f807c5.JPEG) | Lv 333 — Standing Soccer Star | **Tall portrait** (~18×32) | Solid bright lime green + 3-column tray |
| 36 | [`79c382d8-dd93-4ab5-84fd-e845ff03b824.JPEG`](./examples/79c382d8-dd93-4ab5-84fd-e845ff03b824.JPEG) | Lv 210 — Watermelon Popsicle Badge | **Circular cutout** | Exterior `.` cutout w/ icy blue circle backdrop |
| 37 | [`7cc0aea5-94b7-46dd-9cce-4f98e34f2975.JPEG`](./examples/7cc0aea5-94b7-46dd-9cce-4f98e34f2975.JPEG) | Lv 340 — Starry Night Cat & Full Moon | Full square | Dark plum night sky + giant white moon + glowing purple cat |
| 38 | [`80126c60-bf2f-43f1-8697-d694ab5706d2.JPEG`](./examples/80126c60-bf2f-43f1-8697-d694ab5706d2.JPEG) | Lv 234 — Radiant Golden Sunflower | Full square | Clean sky blue + puffy white clouds + 3 keys |
| 39 | [`87f42550-88b1-4779-8887-e2650d1dae5a.JPEG`](./examples/87f42550-88b1-4779-8887-e2650d1dae5a.JPEG) | Lv 240 — Glowing Blue Ghost | Full square | Hot-pink patterned ground + icy cyan glow |
| 40 | [`8b7bd9a5-4723-4cc4-88a4-a06979234c59.JPEG`](./examples/8b7bd9a5-4723-4cc4-88a4-a06979234c59.JPEG) | Lv 211 — Golden Anime Close-Up | Full square | Warm amber/gold portrait filling 100% of frame |
| 41 | [`8c165be3-1929-42d5-89cd-3c8f108b6b93.JPEG`](./examples/8c165be3-1929-42d5-89cd-3c8f108b6b93.JPEG) | Lv 248 — Concentric Rainbow Heart | **Heart cutout** | Pure shaped heart floating over slate tray |
| 42 | [`8f7593ea-7c9b-42ed-8320-5d31c4fbfb3c.JPEG`](./examples/8f7593ea-7c9b-42ed-8320-5d31c4fbfb3c.JPEG) | Lv 246 — Golden Crescent Moon & Clouds | Full square | Bright cyan sky + purple clouds + golden stars |
| 43 | [`95195543-2908-41da-9827-2dc8f653118f.JPEG`](./examples/95195543-2908-41da-9827-2dc8f653118f.JPEG) | Lv 205 — Lollipop & Candy Cluster | **Organic cutout** | Floating candy silhouettes w/ purple outlines |
| 44 | [`97707b60-6727-4cfe-a802-27f30d1851d9.JPEG`](./examples/97707b60-6727-4cfe-a802-27f30d1851d9.JPEG) | Lv 330 — Vivid Sunset Heroes | Full square | Hot magenta → orange → golden sunset sky over emerald grass |
| 45 | [`a4203c1d-6c33-4792-8d0a-db73d018d986.JPEG`](./examples/a4203c1d-6c33-4792-8d0a-db73d018d986.JPEG) | Lv 332 — Standing Striped Athlete | **Tall portrait** (~18×32) | Solid bright canary yellow + 3-column tray |
| 46 | [`ad49fb3f-3a65-459a-843d-f5e199025c59.JPEG`](./examples/ad49fb3f-3a65-459a-843d-f5e199025c59.JPEG) | Lv 334 — Royal Gold & Blue Crest | **Tall portrait** (~22×32) | Solid dark plum ground + gold crown & white crest |
| 47 | [`b76d0806-1f26-429e-9a7b-356a91b32317.JPEG`](./examples/b76d0806-1f26-429e-9a7b-356a91b32317.JPEG) | Lv 337 — Flaming Crimson Hero | Full square | Pure canary yellow ground + crimson/orange flames |
| 48 | [`be311022-343a-4060-b307-c99f26e86812.JPEG`](./examples/be311022-343a-4060-b307-c99f26e86812.JPEG) | Lv 328 — Royal Blue Circular Crest | Full square | Pure crisp white + blue/gold ring emblem + center key |
| 49 | [`c06bb94e-2eb9-4e2f-958f-c8ce1ce50475.JPEG`](./examples/c06bb94e-2eb9-4e2f-958f-c8ce1ce50475.JPEG) | Lv 260 — Green Alien Cosmic Circle | **Circular cutout** | Exterior `.` cutout w/ starry pink/purple ring |
| 50 | [`cf8f18de-5e70-4021-b4cc-f090240319de.JPEG`](./examples/cf8f18de-5e70-4021-b4cc-f090240319de.JPEG) | Lv 269 — Goldfish in Clear Bag | **Tall portrait** (~22×32) | Pure crisp white + bold brown outline + icy cyan water |
| 51 | [`d0ee14f7-0b9c-42c7-a301-a179bdf357e8.JPEG`](./examples/d0ee14f7-0b9c-42c7-a301-a179bdf357e8.JPEG) | Lv 273 — Frog in Golden Stamp | **Scalloped stamp** | Golden-orange scalloped postage frame around bright pond frog |
| 52 | [`d2e06ca4-55d3-4baf-a9f6-376372747477.JPEG`](./examples/d2e06ca4-55d3-4baf-a9f6-376372747477.JPEG) | Lv 254 — Trio of Bold Flowers | Full square | Pure crisp white + pink/red/cyan blossoms w/ dark plum ink |
| 53 | [`e248c99d-8dbf-4494-a03c-39ff2b7c1a7c.JPEG`](./examples/e248c99d-8dbf-4494-a03c-39ff2b7c1a7c.JPEG) | Lv 265 — Singing Cat w/ Music Note | Full square | Solid vivid emerald green + joyful red/white cat + music note |
| 54 | [`ee90eb28-ee77-4024-91b6-d93f6281b7bd.JPEG`](./examples/ee90eb28-ee77-4024-91b6-d93f6281b7bd.JPEG) | Winter Beanie Gator & Rainbow | Full square | Starry cobalt night + bright rainbow + cozy beanie/scarf |
| 55 | [`f367e406-d2b8-4bad-8bdd-3f126e9a08e1.JPEG`](./examples/f367e406-d2b8-4bad-8bdd-3f126e9a08e1.JPEG) | Lv 275 — Capybara Profile | Full square | Crisp sky blue + white clouds; warm caramel silhouette |
| 56 | [`f9a4dd57-3507-4f55-99ae-11a596161652.JPEG`](./examples/f9a4dd57-3507-4f55-99ae-11a596161652.JPEG) | Lv 261 — "LOVE" Heart *(full UI of #16)* | Full square | Shows 4-column tray + `?` mystery crates + center hidden patch |
