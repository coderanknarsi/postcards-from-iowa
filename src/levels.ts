/*
 * LEVEL CATALOG: edit this file to add or change levels.
 *
 * Levels unlock in the order they appear in LEVELS (ids must be 1, 2, 3, ...).
 *
 * Each level needs:
 *  - name / location / county / history: shown on the postcard after the level is cleared.
 *  - Pixel art: 24 rows x 24 characters passed to fromArt(). Each character is a color from the legend.
 *    Easiest way to make one: `node scripts/image-to-level.mjs <pixel-art.png> <name> --postcard <painting.png>`
 *    writes src/art/<name>.json (board) and public/postcards/<name>.jpg (reveal). See ART_GUIDE.md.
 *  - difficulty: tier label plus generator settings. Run `npm run levels:verify` after any change; it
 *    proves the level can be won and prints how often simulated players lose.
 *  - photo (optional): put the image in public/postcards/ and reference it as 'postcards/<file>'.
 *    If the file is missing, the postcard falls back to the drawn illustration in PostcardArt.tsx.
 *    Only use photos you own or that are licensed for commercial use, and fill in photoCredit
 *    when the license requires attribution.
 */
import type { Chapter, Difficulty, Level, Tier } from './game';
import { generateCampaignLayout } from './campaignLayout';
import campaignTuning from './campaign-tuning.json';
import americanGothic from './art/american-gothic.json';
import balloonClassic from './art/balloon-classic.json';
import blueRibbonPig from './art/blue-ribbon-pig.json';
import effigyMounds from './art/effigy-mounds.json';
import fieldOfDreams from './art/field-of-dreams.json';
import goldfinchPrairie from './art/goldfinch-prairie.json';
import highTrestle from './art/high-trestle.json';
import lakeOkoboji from './art/lake-okoboji.json';
import pellaTulips from './art/pella-tulips.json';
import rosemanBridge from './art/roseman-bridge.json';
import stateCapitol from './art/state-capitol.json';
import stateFair from './art/state-fair.json';
import countySceneLibrary from './art/county-scenes.json';
import campaignArtLibrary from './art/campaign-art.json';
import pictureLibrary from './art/pictures.json';
import levelTuning from './level-tuning.json';

interface OutlineSpec {
  /** Pixel characters that make up the subject being outlined. */
  subject: string;
  /** Background characters that may be replaced by the outline. */
  background: string;
  char: string;
  color: string;
}

// Wraps the subject in a 1-pixel outline (like hand-drawn pixel art). The outline seals the
// subject's inner colors until the crews eat through it, which is what creates real difficulty.
function addOutline(rows: string[], spec: OutlineSpec): string[] {
  const grid = rows.map((row) => [...row]);
  return grid.map((row, r) =>
    row
      .map((char, c) => {
        if (!spec.background.includes(char)) return char;
        const touchesSubject = [
          [r - 1, c],
          [r + 1, c],
          [r, c - 1],
          [r, c + 1],
        ].some(([y, x]) => {
          const neighbor = grid[y]?.[x];
          return neighbor !== undefined && spec.subject.includes(neighbor);
        });
        return touchesSubject ? spec.char : char;
      })
      .join(''),
  );
}

interface FrameSpec {
  char: string;
  color: string;
}

// A postcard-style border around the whole picture. Every color inside is sealed until the
// crews eat through it, so loading inner colors too early fills the slots and jams.
function addFrame(rows: string[], frame: FrameSpec): string[] {
  const last = rows.length - 1;
  return rows.map((row, r) =>
    [...row].map((char, c) => (r === 0 || c === 0 || r === last || c === row.length - 1 ? frame.char : char)).join(''),
  );
}

function fromArt(rows: string[], legend: Record<string, string>, outline?: OutlineSpec, frame?: FrameSpec) {
  if (outline) {
    rows = addOutline(rows, outline);
    legend = { ...legend, [outline.char]: outline.color };
  }
  if (frame) {
    rows = addFrame(rows, frame);
    legend = { ...legend, [frame.char]: frame.color };
  }
  const keys = Object.keys(legend);
  const palette: Record<number, string> = {};
  keys.forEach((key, index) => {
    palette[index + 1] = legend[key];
  });
  const size = rows.length;
  if (size < 8 || size > 40) throw new Error(`Pixel art must be 8-40 rows, got ${size}.`);
  const board = rows.map((row, r) => {
    if (row.length !== size) throw new Error(`Pixel art row ${r} has ${row.length} cells; the board must be square.`);
    return [...row].map((char) => {
      if (char === '.') return 0;
      const index = keys.indexOf(char);
      if (index < 0) throw new Error(`Pixel art row ${r} uses unknown color "${char}".`);
      return index + 1;
    });
  });
  return { palette, board };
}

const ROSEMAN = fromArt(
  rosemanBridge.rows,
  rosemanBridge.legend,
  { subject: rosemanBridge.subject, background: rosemanBridge.background, char: 'O', color: '#3a2340' },
  { char: 'F', color: '#8e5bd6' },
);

const OKOBOJI = fromArt(
  lakeOkoboji.rows,
  lakeOkoboji.legend,
  { subject: lakeOkoboji.subject, background: lakeOkoboji.background, char: 'O', color: '#3a2340' },
  { char: 'F', color: '#b388ff' },
);

const GOLDFINCH = fromArt(
  goldfinchPrairie.rows,
  goldfinchPrairie.legend,
  { subject: goldfinchPrairie.subject, background: goldfinchPrairie.background, char: 'O', color: '#5b3a8c' },
  { char: 'F', color: '#ff7eb6' },
);

/* ---------- difficulty presets (tune per level with the seed / trap count) ---------- */

function crateRangeForSize(size: number, tier: Tier, tutorial = false): { minBlock: number; maxBlock: number } {
  if (tutorial) return { minBlock: 14, maxBlock: 44 };
  if (size >= 36) {
    // 33x33-36x36 Super Hard illustrated boards (~1,000-1,300 pieces): big crates keep it to ~30-45 taps.
    return tier === 'Easy'
      ? { minBlock: 22, maxBlock: 84 }
      : tier === 'Normal'
        ? { minBlock: 18, maxBlock: 76 }
        : { minBlock: 15, maxBlock: 68 };
  }
  if (size >= 30) {
    // 32x32 (1,024 pieces): generous crate sizes keep total taps brisk (~28-40 crates) instead of tedious.
    return tier === 'Easy'
      ? { minBlock: 18, maxBlock: 68 }
      : tier === 'Normal'
        ? { minBlock: 14, maxBlock: 62 }
        : { minBlock: 12, maxBlock: 56 };
  }
  if (size >= 26) {
    // 28x28 (784 pieces): ~26-38 crates per board.
    return tier === 'Easy'
      ? { minBlock: 15, maxBlock: 56 }
      : tier === 'Normal'
        ? { minBlock: 12, maxBlock: 50 }
        : { minBlock: 10, maxBlock: 46 };
  }
  if (size >= 23) {
    // 24x24 (576 pieces)
    return tier === 'Easy'
      ? { minBlock: 12, maxBlock: 42 }
      : tier === 'Normal'
        ? { minBlock: 9, maxBlock: 36 }
        : { minBlock: 8, maxBlock: 34 };
  }
  return tier === 'Easy'
    ? { minBlock: 11, maxBlock: 38 }
    : tier === 'Normal'
      ? { minBlock: 8, maxBlock: 32 }
      : { minBlock: 7, maxBlock: 30 };
}

// Easy still deals a few boxes out of order, so every tap is a (gentle) decision. Untuned defaults; the
// tuner picks the real values per level (see TUNING below).
const easy = (seed: number, size = 20): Difficulty => ({
  tier: 'Easy', scramble: 2, scrambleRate: 0.3, traps: 2, layerSpan: 1, ...crateRangeForSize(size, 'Easy'), mysteryRate: 0, columns: 4, seed,
});
const normal = (seed: number, traps = 10, size = 20): Difficulty => ({
  tier: 'Normal', scramble: 5, scrambleRate: 0.55, traps, layerSpan: 2, ...crateRangeForSize(size, 'Normal'), mysteryRate: 0.12, columns: 5, seed,
});
const hard = (seed: number, traps = 18, size = 28): Difficulty => ({
  tier: 'Hard', scramble: 7, scrambleRate: 0.72, traps, layerSpan: 3, ...crateRangeForSize(size, 'Hard'), mysteryRate: 0.22, columns: 5, seed,
});
const superHard = (seed: number, traps = 24, size = 32): Difficulty => ({
  tier: 'Super Hard', scramble: 9, scrambleRate: 0.85, traps, layerSpan: 3, ...crateRangeForSize(size, 'Super Hard'), mysteryRate: 0.28, columns: 5, seed,
});

export interface ArtFile {
  rows: string[];
  legend: Record<string, string>;
}

interface CountySceneFile extends ArtFile {
  subject: string;
  background: string;
}

const COUNTY_SCENES = countySceneLibrary as Record<string, CountySceneFile>;
type SceneId = keyof typeof countySceneLibrary;

// Normal and Hard boards seal inner colors: cut-out silhouettes get a 1-tile dark contour,
// while full-bleed 24x24 landmark paintings get a postcard border frame.
export const FRAME_COLOR = '#8e5bd6';
export const CONTOUR_COLOR = '#3b243e';
function board(art: ArtFile, sealed: boolean) {
  const isCutout = art.rows.some((row) => row.includes('.'));
  if (isCutout) {
    const outline = sealed
      ? { subject: Object.keys(art.legend).join(''), background: '.', char: 'O', color: CONTOUR_COLOR }
      : undefined;
    return fromArt(art.rows, art.legend, outline);
  }
  return fromArt(art.rows, art.legend, undefined, sealed ? { char: 'Z', color: FRAME_COLOR } : undefined);
}

/* ---------- landmark levels (each awards a postcard with a real photo) ---------- */

type LandmarkEntry = Omit<Level, 'id' | 'key' | 'chapter' | 'chapterStep' | 'postcard'>;

const CAMPANILE_SCENE = COUNTY_SCENES['story-campanile'];
const CAMPANILE = fromArt(
  CAMPANILE_SCENE.rows,
  CAMPANILE_SCENE.legend,
  { subject: CAMPANILE_SCENE.subject, background: CAMPANILE_SCENE.background, char: 'O', color: CONTOUR_COLOR },
  { char: 'F', color: FRAME_COLOR },
);

const LANDMARKS = {
  roseman: {
    name: 'Roseman Covered Bridge',
    location: 'Winterset',
    county: 'Madison County',
    history:
      'Built in 1883 over the Middle River, Roseman is the most famous of Madison County’s six surviving covered bridges and the centerpiece of The Bridges of Madison County.',
    palette: ROSEMAN.palette,
    board: ROSEMAN.board,
    landmark: 'bridge',
    photo: 'postcards/roseman-bridge.jpg',
    difficulty: superHard(101, 24),
  },
  balloon: {
    name: 'National Balloon Classic',
    location: 'Indianola',
    county: 'Warren County',
    history:
      'Indianola hosted the U.S. National Hot Air Balloon Championships from 1970, and the National Balloon Classic has carried on since 1989. At dusk, the Nite Glow lights the Warren County sky like lanterns.',
    ...board(balloonClassic, true),
    photo: 'postcards/balloon-classic.jpg',
    difficulty: superHard(2108, 24),
  },
  pella: {
    name: 'Tulip Time in Pella',
    location: 'Pella',
    county: 'Marion County',
    history:
      'Founded by Dutch immigrants in 1847, Pella celebrates Tulip Time every May with 300,000 blooming tulips, street scrubbers in klompen, and towering Dutch windmills.',
    ...board(pellaTulips, true),
    photo: 'postcards/pella-tulips.jpg',
    difficulty: superHard(105, 26),
  },
  gothic: {
    name: 'American Gothic House',
    location: 'Eldon',
    county: 'Wapello County',
    history:
      "Built in 1881 with a carpenter-Gothic upper window, this Eldon cottage caught Grant Wood's eye in 1930 and inspired American Gothic—one of the world's most recognizable paintings.",
    ...board(americanGothic, true),
    photo: 'postcards/american-gothic.jpg',
    difficulty: superHard(102, 26),
  },
  capitol: {
    name: 'Iowa State Capitol',
    location: 'Des Moines',
    county: 'Polk County',
    history:
      'Completed in 1886 atop a bluff overlooking downtown Des Moines, the Iowa State Capitol is crowned in 23-karat gold leaf and is the only five-domed capitol in America.',
    ...board(stateCapitol, true),
    photo: 'postcards/state-capitol.jpg',
    difficulty: hard(106, 18),
  },
  pig: {
    name: 'Blue Ribbon Swine Barn',
    location: 'Iowa State Fairgrounds',
    county: 'Polk County',
    history:
      'Each August at the historic Swine Barn in Des Moines, 4-H and FFA families from every corner of Iowa brush and show prized hogs for the coveted State Fair blue ribbon.',
    ...board(blueRibbonPig, true),
    photo: 'postcards/blue-ribbon-pig.jpg',
    difficulty: hard(103, 20),
  },
  stateFair: {
    name: 'Iowa State Fair Grandstand',
    location: 'Des Moines',
    county: 'Polk County',
    history:
      'Over a million visitors pack the Des Moines fairgrounds every August for the 600-pound Butter Cow, SkyGlider rides, Midway lights, and fireworks over the Grandstand.',
    ...board(stateFair, true),
    photo: 'postcards/state-fair.jpg',
    difficulty: superHard(8112, 28),
  },
  goldfinch: {
    name: 'Doolittle Prairie & Goldfinch',
    location: 'Story City',
    county: 'Story County',
    history:
      'Story County’s Doolittle Prairie State Preserve protects original pothole tallgrass prairie where Iowa’s state bird—the bright yellow American goldfinch—darts above summer coneflowers.',
    palette: GOLDFINCH.palette,
    board: GOLDFINCH.board,
    landmark: 'goldfinch',
    photo: 'postcards/goldfinch-corn.jpg',
    difficulty: hard(22, 20),
  },
  campanile: {
    name: 'ISU Campanile & Central Lawn',
    location: 'Ames',
    county: 'Story County',
    history:
      'Built in 1899 on Iowa State University’s central lawn in Ames, the 110-foot Campanile houses a 50-bell carillon whose chimes ring out across campus every quarter hour.',
    palette: CAMPANILE.palette,
    board: CAMPANILE.board,
    photo: 'postcards/story-campanile.jpg',
    difficulty: superHard(6110, 28),
  },
  highTrestle: {
    name: 'High Trestle Trail Bridge',
    location: 'Madrid',
    county: 'Boone County',
    history:
      'Soaring 13 stories above the Des Moines River valley near Madrid, 41 twisting steel cribs glow blue after sunset in tribute to Boone County’s coal-mining heritage.',
    ...board(highTrestle, true),
    photo: 'postcards/high-trestle.jpg',
    difficulty: superHard(110, 28),
  },
  okoboji: {
    name: 'Arnolds Park & West Okoboji',
    location: 'Arnolds Park',
    county: 'Dickinson County',
    history:
      'Carved by glaciers 14,000 years ago, spring-fed West Lake Okoboji sparkles beside historic Arnolds Park Amusement Park, welcoming summer lakegoers since 1889.',
    palette: OKOBOJI.palette,
    board: OKOBOJI.board,
    landmark: 'lake',
    photo: 'postcards/lake-okoboji.jpg',
    difficulty: superHard(22, 28),
  },
  effigy: {
    name: 'Effigy Mounds National Monument',
    location: 'Harpers Ferry',
    county: 'Allamakee County',
    history:
      'High atop Allamakee County’s Driftless limestone bluffs above the Mississippi River, Woodland peoples shaped more than 200 sacred earthen mounds—including Marching Bears and Great Birds.',
    ...board(effigyMounds, true),
    photo: 'postcards/effigy-mounds.jpg',
    difficulty: superHard(111, 28),
  },
  fieldOfDreams: {
    name: 'Field of Dreams Diamond',
    location: 'Dyersville',
    county: 'Dubuque County',
    history:
      'Carved out of the Lansing family cornfield outside Dyersville for the 1989 film Field of Dreams, this beloved ballfield still invites visitors to step out of the tall corn and play catch.',
    ...board(fieldOfDreams, true),
    photo: 'postcards/field-of-dreams.jpg',
    difficulty: superHard(5109, 30),
  },
} satisfies Record<string, LandmarkEntry>;

/* ---------- everyday picture levels (from src/art/pictures.json, built by scripts/build-pictures.mjs) ---------- */

interface PictureFile {
  name: string;
  fact: string;
  sizes: Record<string, ArtFile>;
}
const PICTURES = pictureLibrary as Record<string, PictureFile>;
type PictureId = keyof typeof pictureLibrary;
type BoardSize = 12 | 14 | 16 | 20 | 24 | 28 | 32;

/** Hand-made Iowa designs a neighbor photo can inspire; the photo itself stays the postcard reveal. */
export const INSPIRATION_DESIGNS: { id: string; name: string }[] = Object.entries(PICTURES).map(([id, picture]) => ({
  id,
  name: picture.name,
}));

export function inspirationArt(designId: string, size: number): ArtFile {
  const picture = PICTURES[designId] ?? PICTURES.barn;
  return picture.sizes[String(size)] ?? picture.sizes['20'];
}

// Difficulty knobs chosen by `npm run levels:tune`, keyed by level key. The tuner measures a careful player
// and a random tapper, so a level can't be won by tapping without thinking (except the tutorial).
interface Tuning {
  seed: number;
  traps: number;
  tier: Tier;
  scramble?: number;
  scrambleRate?: number;
  layerSpan?: number;
  minBlock?: number;
  maxBlock?: number;
  columns?: number;
  /** Fill a silhouette's open ground with a background color (for thin pictures that are otherwise too exposed). */
  fill?: boolean;
}
const TUNING = levelTuning as Record<string, Tuning>;

// Soft background colors for filled silhouettes; the one farthest from the picture's own colors is used.
const BACKGROUNDS = ['#bfe6ff', '#f6e7b4', '#cfeec0', '#f7d6e0'];

const hexRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/**
 * Turns a cut-out silhouette into a full board: open ground (colorId 0) becomes a background color layer, so the
 * picture's colors stay sealed until the tractors clear the background around them.
 */
export function withBackground<T extends { board: number[][]; palette: Record<number, string> }>(level: T): T {
  if (!level.board.some((row) => row.includes(0))) return level;
  const used = Object.values(level.palette).map(hexRgb);
  const distance = (hex: string) => Math.min(...used.map((rgb) => Math.hypot(...hexRgb(hex).map((v, i) => v - rgb[i]))));
  const color = [...BACKGROUNDS].sort((a, b) => distance(b) - distance(a))[0];
  const id = Math.max(...Object.keys(level.palette).map(Number)) + 1;
  return {
    ...level,
    palette: { ...level.palette, [id]: color },
    board: level.board.map((row) => row.map((value) => (value === 0 ? id : value))),
  };
}

/** The first 2 levels teach the controls: open perimeter, no outline, and gentle block ordering. */
export const TUTORIAL_LEVELS = 2;

function tunedKnobs(tuned: Tuning | undefined): Partial<Difficulty> {
  if (!tuned) return {};
  const knobs: Partial<Difficulty> = { seed: tuned.seed, traps: tuned.traps };
  if (tuned.scramble !== undefined) knobs.scramble = tuned.scramble;
  if (tuned.scrambleRate !== undefined) knobs.scrambleRate = tuned.scrambleRate;
  if (tuned.layerSpan !== undefined) knobs.layerSpan = tuned.layerSpan;
  if (tuned.minBlock !== undefined) knobs.minBlock = tuned.minBlock;
  if (tuned.maxBlock !== undefined) knobs.maxBlock = tuned.maxBlock;
  if (tuned.columns !== undefined) knobs.columns = tuned.columns;
  return knobs;
}

function preset(tier: Tier, seed: number, traps?: number, size = 20): Difficulty {
  if (tier === 'Easy') return easy(seed, size);
  if (tier === 'Normal') return normal(seed, traps ?? 8, size);
  if (tier === 'Super Hard') return superHard(seed, traps ?? 24, size);
  return hard(seed, traps ?? 16, size);
}

function hashKey(key: string): number {
  let hash = 2166136261;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0) % 100000;
}

interface CountyStopStep {
  scene: SceneId;
  tier: Tier;
  name: string;
  location: string;
  history: string;
  photo: string;
}

type Step = CountyStopStep | { landmark: keyof typeof LANDMARKS };

const CAMPAIGN_CUTOUT_SCENES = new Set<SceneId>([
  'madison-quilt-museum',
  'marion-knoxville-sprint',
  'polk-botanical-dome',
]);

function campaignArtFor(step: Step): ArtFile | undefined {
  if ('landmark' in step) {
    if (step.landmark !== 'balloon') return undefined;
    const balloon = pictureLibrary.balloon.sizes[32];
    // The white pixels belong to detached clouds, not the balloon.
    return { ...balloon, rows: balloon.rows.map((row) => row.replace(/w/g, '.')) };
  }
  if (!CAMPAIGN_CUTOUT_SCENES.has(step.scene)) return undefined;
  const scene = COUNTY_SCENES[step.scene];
  return {
    ...scene,
    rows: scene.rows.map((row) => [...row].map((cell) => scene.background.includes(cell) ? '.' : cell).join('')),
  };
}

const stop = (
  scene: SceneId,
  tier: Tier,
  name: string,
  location: string,
  history: string,
  photo = `postcards/${scene}.jpg`,
): CountyStopStep => ({ scene, tier, name, location, history, photo });
const finale = (landmark: keyof typeof LANDMARKS): Step => ({ landmark });

/* ---------- the road trip: 10 counties × 10 authentic local stops (Easy -> Normal -> Hard -> Super Hard) ---------- */

interface ChapterDef {
  county: string;
  seat: string;
  slug: string;
  steps: Step[];
}

const CHAPTER_DEFS: ChapterDef[] = [
  {
    county: 'Madison County',
    seat: 'Winterset',
    slug: 'madison',
    steps: [
      stop(
        'madison-cutler-bridge',
        'Easy',
        'Cutler-Donahoe Covered Bridge',
        'Winterset City Park',
        'Built in 1870 over the North River and moved to Winterset City Park in 1979, Cutler-Donahoe greets visitors beneath towering park oaks.',
      ),
      stop(
        'madison-delicious-apple',
        'Easy',
        'Birthplace of the Red Delicious',
        'Peru',
        'In 1872, Quaker orchardist Jesse Hiatt discovered a sweet, striped volunteer seedling in his Madison County orchard near Peru—the original Red Delicious apple.',
      ),
      stop(
        'madison-courthouse',
        'Normal',
        'Madison County Limestone Courthouse',
        'Winterset Square',
        'Quarried from local Winterset limestone in 1876, this stately domed courthouse anchors the historic town square and lively autumn Covered Bridge Festival.',
      ),
      stop(
        'madison-hogback-bridge',
        'Normal',
        'Hogback Covered Bridge',
        'North River Valley',
        'Built in 1884 by Benton Jones, Hogback Covered Bridge still stands on its original valley site, named for the steep limestone ridge rising beside it.',
        'postcards/pic-covered-bridge.jpg',
      ),
      stop(
        'madison-john-wayne',
        'Normal',
        'John Wayne Birthplace Cottage',
        'Winterset',
        'Screen legend Marion Robert Morrison—known to the world as John Wayne—was born in this modest four-room Winterset clapboard house in May 1907.',
      ),
      stop(
        'madison-quilt-museum',
        'Normal',
        'Iowa Quilt Museum',
        'Winterset Square',
        'Housed in an 1890s department store on the courthouse square, the Iowa Quilt Museum celebrates American patchwork artistry and heartland quilting traditions.',
      ),
      // Scene ids stay the same so Showdown ghosts and v1 replays keep their original boards.
      stop(
        'madison-holliwell-bridge',
        'Hard',
        'Covered Bridge Festival',
        'Winterset Square',
        'Every October since 1970, the Madison County Covered Bridge Festival fills the Winterset square with crafts, music, and pie, while bus tours roll out to the county’s historic covered bridges.',
        'postcards/madison-covered-bridge-festival.jpg',
      ),
      stop(
        'madison-pammel-park',
        'Hard',
        'Winterset Limestone Builders',
        'Winterset',
        'Tan limestone quarried around Winterset built the county courthouse, Clark Tower, and pioneer landmarks like the North River Stone Schoolhouse, a one-room school that taught local children from 1874 to 1945.',
        'postcards/madison-limestone.jpg',
      ),
      stop(
        'madison-clark-tower',
        'Hard',
        'Clark Tower Castle Overlook',
        'Winterset City Park',
        'Erected in 1926 from native limestone blocks to honor Madison County’s pioneer settlers, this crenellated castle tower looks out across the wooded Middle River valley.',
      ),
      finale('roseman'),
    ],
  },
  {
    county: 'Warren County',
    seat: 'Indianola',
    slug: 'warren',
    steps: [
      // Scene ids stay in place so Showdown ghosts and v1 replays keep their original boards; live boards are illustrated.
      stop(
        'warren-ahquabi-lodge',
        'Easy',
        'Buxton Park Gazebo',
        'Indianola',
        'William Buxton Sr. gave Indianola its first park as a “Christmas gift to the public” in 1905. Its flower beds and gazebo shade what is believed to be Iowa’s largest magnolia tree.',
        'postcards/warren-buxton-park.jpg',
      ),
      stop(
        'warren-simpson-maples',
        'Easy',
        'National Balloon Museum',
        'Indianola',
        'Opened in 1988, Indianola’s National Balloon Museum is shaped like two upside-down hot air balloons and holds a century of ballooning history.',
        'postcards/warren-balloon-museum.jpg',
      ),
      stop(
        'warren-buxton-park',
        'Normal',
        'Summerset Winery',
        'Indianola',
        'Grapes first went into the ground on the Summerset ridge above the Middle River in 1989. When it opened in 1997, Summerset became one of Iowa’s first estate wineries.',
        'postcards/warren-summerset-winery.jpg',
      ),
      stop(
        'warren-summerset-trail',
        'Normal',
        'Summerset Trail',
        'Carlisle to Indianola',
        'The 12-mile Summerset Trail follows a Rock Island railroad spur laid in 1871 between Carlisle and Indianola, past marshes and quiet lakes.',
      ),
      stop(
        'warren-annett-prairie',
        'Normal',
        'George Washington Carver at Simpson',
        'Simpson College, Indianola',
        'In 1890–91, George Washington Carver studied art and piano at Simpson College. His art teacher, Etta Budd, saw his gift for painting plants and urged him to study botany.',
        'postcards/warren-carver-simpson.jpg',
      ),
      stop(
        'warren-summerset-winery',
        'Normal',
        'Lake Ahquabi CCC Lodge',
        'Lake Ahquabi State Park',
        'Dedicated in 1936, Lake Ahquabi State Park’s stone lodge and shelters were built by the Civilian Conservation Corps. “Ahquabi” means “resting place.”',
        'postcards/warren-ahquabi-lodge.jpg',
      ),
      stop(
        'warren-coal-creek',
        'Hard',
        'Warren County Courthouse',
        'Indianola Square',
        'Built in 1939 in the sleek Depression-era “PWA Moderne” style, the Warren County Courthouse drew more than 12,000 people to its dedication parade and street dance.',
        'postcards/warren-courthouse.jpg',
      ),
      stop(
        'warren-cumming-trail',
        'Hard',
        'Indianola Carnegie Library',
        'Indianola',
        'A $10,000 grant from Andrew Carnegie built this brick library, which opened on May 31, 1904 and served Indianola readers for 80 years.',
        'postcards/warren-carnegie-library.jpg',
      ),
      stop(
        'warren-metro-opera',
        'Hard',
        'Des Moines Metro Opera',
        'Indianola',
        'Founded in 1973 by two Simpson College music professors, Des Moines Metro Opera fills the Blank Performing Arts Center each summer with one of America’s leading opera festivals.',
      ),
      finale('balloon'),
    ],
  },
  {
    county: 'Marion County',
    seat: 'Knoxville',
    slug: 'marion',
    steps: [
      stop(
        'marion-molengracht',
        'Easy',
        'Molengracht Dutch Canal',
        'Pella',
        'Modeled after a 19th-century canal square in the Netherlands, Pella’s brick-lined Molengracht features a working drawbridge and Dutch gable storefronts.',
      ),
      stop(
        'marion-dutch-bakery',
        'Easy',
        'Franklin Street Dutch Bakery',
        'Pella',
        'Warm almond-filled S-shaped Dutch letters have been baked along Pella’s Franklin Street for generations, flaky with puff pastry and dusted in sugar.',
      ),
      stop(
        'marion-vermeer-mill',
        'Normal',
        'Vermeer Windmill',
        'Pella Historical Village',
        'Crafted in the Netherlands and reassembled in Pella in 2002, the 124-foot Vermeer Mill is the tallest working Dutch grain windmill in North America.',
        'postcards/pic-windmill.jpg',
      ),
      stop(
        'marion-red-rock-bridge',
        'Normal',
        'Mile-Long Bridge on Lake Red Rock',
        'Knoxville & Pella',
        'Spanning Iowa’s largest lake, the Mile-Long Highway 14 bridge carries travelers high above white-capped water and red sandstone bluffs along the Des Moines River.',
      ),
      stop(
        'marion-cordova-tower',
        'Normal',
        'Cordova Park Observation Tower',
        'Otley',
        'Converted from a standpipe water tank into a 106-foot viewing tower, Cordova Park climbs 170 steps to sweeping 360-degree views of Lake Red Rock.',
      ),
      stop(
        'marion-klokkenspel',
        'Normal',
        'Pella Klokkenspel Courtyard',
        'Pella',
        'Four times a day in downtown Pella, 147 carillon bells chime as eight four-foot mechanical figures parade beneath brick Dutch arches to tell the town’s founding story.',
      ),
      stop(
        'marion-pelicans',
        'Hard',
        'White Pelicans Below Red Rock Dam',
        'Howell Station',
        'Each spring and autumn, thousands of dazzling American white pelicans pause below Marion County’s Red Rock Dam spillways along the Mississippi flyway.',
      ),
      stop(
        'marion-horns-ferry',
        'Hard',
        'Horn’s Ferry Historic Truss Bridge',
        'Howell Station',
        'Saved and preserved below Lake Red Rock’s dam, this century-old steel Parker truss bridge marks a historic Des Moines River ferry crossing.',
      ),
      stop(
        'marion-knoxville-sprint',
        'Hard',
        'Knoxville Raceway Sprint Cars',
        'Knoxville',
        'Known worldwide as the Sprint Car Capital of the World, Knoxville’s legendary half-mile black-dirt oval roars every August during the Knoxville Nationals.',
      ),
      finale('pella'),
    ],
  },
  {
    county: 'Wapello County',
    seat: 'Ottumwa',
    slug: 'wapello',
    steps: [
      stop(
        'wapello-canteen-alley',
        'Easy',
        'Canteen Lunch in the Alley',
        'Downtown Ottumwa',
        'Tucked into an Ottumwa parking-garage alley since 1927, this tiny 16-stool horseshoe counter serves steamed loose-meat sandwiches and homemade pie.',
      ),
      stop(
        'wapello-chief-park',
        'Easy',
        'Wapello County Courthouse & Oaks',
        'Ottumwa',
        'Named in honor of Meskwaki leader Chief Wapello, the county seat rises in sandstone grandeur along the wooded bluffs of the Des Moines River.',
      ),
      stop(
        'wapello-jefferson-viaduct',
        'Normal',
        'Jefferson Street River Viaduct',
        'Ottumwa',
        'Ottumwa sits astride the broad Des Moines River, where arched riverfront bridges link the north and south halves of the Bridge View city.',
      ),
      stop(
        'wapello-ottumwa-lagoon',
        'Normal',
        'Greater Ottumwa Park Lagoons',
        'Ottumwa',
        'Spread across 340 riverbend acres in the heart of Ottumwa, shaded park lagoons welcome paddlers, anglers, and migrating trumpeter swans.',
      ),
      stop(
        'wapello-mars-hill',
        'Normal',
        'Mars Hill Log Church',
        'Floris',
        'Built from hand-hewn white oak logs with dovetail corners in 1856, Mars Hill in rural Wapello County is one of the oldest surviving log churches in the United States.',
      ),
      stop(
        'wapello-antique-biplane',
        'Normal',
        'Antique Airfield Fly-In',
        'Blakesburg',
        'On grass runways outside Blakesburg in western Wapello County, the Antique Airplane Association gathers vintage fabric-wing biplanes from across America.',
      ),
      stop(
        'wapello-burlington-depot',
        'Hard',
        'Ottumwa Burlington Union Depot',
        'Ottumwa Riverfront',
        'Amtrak’s California Zephyr still pauses at Ottumwa’s historic brick railroad station, home to the Wapello County Historical Museum along the river tracks.',
      ),
      stop(
        'wapello-twin-galaxies',
        'Hard',
        'Video Game Capital of the World',
        'Downtown Ottumwa',
        'In 1982, Ottumwa’s Twin Galaxies arcade put Wapello County on the pop-culture map as the official scoreboard and capital of classic arcade gaming.',
      ),
      stop(
        'wapello-eldon-depot',
        'Hard',
        'Eldon Rock Island Rail Depot',
        'Eldon',
        'Long before Grant Wood painted a nearby cottage, Eldon bustled as a major Rock Island Line division point with roundhouses and brick storefronts.',
      ),
      finale('gothic'),
    ],
  },
  {
    county: 'Polk County',
    seat: 'Des Moines',
    slug: 'polk',
    steps: [
      stop(
        'polk-sculpture-park',
        'Easy',
        'Pappajohn Sculpture Park',
        'Western Gateway, Des Moines',
        'More than two dozen monumental sculptures—led by Jaume Plensa’s airy white Nomade—anchor a 4.4-acre green commons on the edge of downtown Des Moines.',
      ),
      stop(
        'polk-grays-lake',
        'Easy',
        'Gray’s Lake Sunset Bridge',
        'Des Moines',
        'Runners, cyclists, and paddleboarders circle Gray’s Lake along a two-mile shoreline path whose curving pedestrian bridge glows softly at twilight.',
      ),
      stop(
        'polk-women-bridge',
        'Normal',
        'Iowa Women of Achievement Bridge',
        'Principal Riverwalk',
        'Twin white steel arches sweep over the Des Moines River downtown, uniting the East Village and Civic Center along the Principal Riverwalk.',
      ),
      stop(
        'polk-botanical-dome',
        'Normal',
        'Greater Des Moines Botanical Dome',
        'Des Moines Riverbank',
        'Opened in 1979 beside the Des Moines River, this gleaming geodesic conservatory shelters palms, orchids, and desert cacti through frosty Iowa winters.',
      ),
      stop(
        'polk-farmers-market',
        'Normal',
        'Downtown Des Moines Farmers’ Market',
        'Historic Court District',
        'Saturday mornings from May through October transform Court Avenue into a nine-block harvest festival of sweet corn, flowers, honey, and fresh pastries.',
      ),
      stop(
        'polk-salisbury-house',
        'Normal',
        'Salisbury House & Woodland Gardens',
        'South of Grand, Des Moines',
        'Built in the 1920s with centuries-old English oak beams and flint, Salisbury House nestles into ten wooded acres in historic Des Moines.',
      ),
      stop(
        'polk-living-history',
        'Hard',
        'Living History Farms Walnut Hill',
        'Urbandale',
        'Spanning 500 acres on Polk County’s western edge, Living History Farms traces 300 years of Iowa farm life—from Ioway earth lodges to an 1876 frontier town.',
      ),
      finale('capitol'),
      finale('pig'),
      finale('stateFair'),
    ],
  },
  {
    county: 'Story County',
    seat: 'Nevada',
    slug: 'story',
    steps: [
      stop(
        'story-ada-hayden',
        'Easy',
        'Ada Hayden Heritage Park',
        'North Ames',
        'Named for pioneering Iowa State botanist Dr. Ada Hayden, this spring-clear former limestone quarry lake mirrors prairie restorations on the north edge of Ames.',
      ),
      stop(
        'story-carousel',
        'Easy',
        'Story City Antique Carousel',
        'Story City',
        'Hand-carved in 1913 with 26 wooden horses, chickens, pigs, and dogs, Story City’s lovingly restored carousel still spins to a Wurlitzer band organ.',
      ),
      stop(
        'story-reiman-gardens',
        'Normal',
        'Reiman Gardens Butterfly Wing',
        'Ames',
        'Seventeen acres of botanical gardens at the south gateway to Ames surround a glass conservatory shaped like a giant butterfly in flight.',
      ),
      stop(
        'story-octagon-main',
        'Normal',
        'Octagon Center & Ames Main Street',
        'Downtown Ames',
        'Vibrant public murals, independent bookshops, and community art galleries line downtown Ames’ historic brick Main Street Cultural District.',
      ),
      stop(
        'story-skunk-greenbelt',
        'Normal',
        'South Skunk River Greenbelt',
        'Story City to Ames',
        'Wooded oxbows, sandbars, and limestone riffles wind southward through Story County along the scenic South Skunk River water and bike trail.',
      ),
      stop(
        'story-lincoln-highway',
        'Normal',
        'Historic Lincoln Highway Pillars',
        'Nevada & Colo',
        'America’s first coast-to-coast paved highway—the 1913 Lincoln Highway—cuts straight across Story County past vintage motor courts and brick markers in Nevada and Colo.',
      ),
      stop(
        'story-jack-trice',
        'Hard',
        'Jack Trice Stadium Autumn Kickoff',
        'Ames',
        'Cardinal and gold pack Ames on crisp fall Saturdays at Jack Trice Stadium—the only FBS stadium in the nation named in honor of a Black collegiate athlete.',
      ),
      stop(
        'story-wind-harvest',
        'Hard',
        'Story County Wind Harvest',
        'Zearing & McCallsburg',
        'Across northern Story County’s open glacial plains, rows of towering wind turbines turn prairie breezes into clean electricity above corn and soybean fields.',
        'postcards/pic-wind-turbine.jpg',
      ),
      finale('goldfinch'),
      finale('campanile'),
    ],
  },
  {
    county: 'Boone County',
    seat: 'Boone',
    slug: 'boone',
    steps: [
      stop(
        'boone-ledges-bridge',
        'Easy',
        'Ledges State Park Canyon Road',
        'South of Boone',
        'Dedicated in 1924 as one of Iowa’s earliest state parks, Ledges winds through 100-foot Pennsylvanian sandstone cliffs and splash-through Pea’s Creek stone bridges.',
      ),
      stop(
        'boone-arboretum',
        'Easy',
        'Iowa Arboretum & Gardens',
        'Madrid',
        'Overlooking wooded ravines near Madrid, the Iowa Arboretum showcases hundreds of native oak, hickory, and flowering crabapple varieties.',
      ),
      stop(
        'boone-mamie-birthplace',
        'Normal',
        'Mamie Doud Eisenhower Birthplace',
        'Boone',
        'Future First Lady Mamie Geneva Doud was born in this cheerful Victorian frame home on Carroll Street in Boone in November 1896.',
      ),
      stop(
        'boone-seven-oaks',
        'Normal',
        'Seven Oaks River Bluff Slopes',
        'Des Moines River Valley',
        'Steep wooded river bluffs west of Boone transform into powdery ski and snow-tubing runs in winter and mountain-bike singletrack in summer.',
      ),
      stop(
        'boone-madrid-coal',
        'Normal',
        'Madrid Coal Mining Heritage',
        'Madrid',
        'From the 1870s through the 1940s, Swedish and Italian immigrant miners worked deep coal seams beneath Madrid, Slater, and Fraser along the river valley.',
      ),
      stop(
        'boone-apple-bluffs',
        'Normal',
        'Cider & Apple Bluffs Overlook',
        'Ogden & Boone',
        'Each October along the Des Moines River ridges, Boone County orchards press sweet apple cider beside rows of pumpkins and golden hickories.',
      ),
      stop(
        'boone-steam-train',
        'Hard',
        'Boone & Scenic Valley Steam Train',
        'Fraser Valley',
        'Billowing white steam, Excursion Locomotive JS 8419 rumbles out of Boone across the 156-foot-tall Bass Point Creek High Bridge.',
        'postcards/pic-train.jpg',
      ),
      stop(
        'boone-wagon-wheel',
        'Hard',
        ' Historic Wagon Wheel Bridge',
        'Ogden River Bottoms',
        'Spanning the Des Moines River southwest of Boone, this rare pinned-steel truss bridge carried farm wagons between valley homesteads for decades.',
      ),
      stop(
        'boone-kate-shelley',
        'Hard',
        'Kate Shelley High Bridge',
        'Moingona & Boone',
        'Named for 15-year-old Kate Shelley—who crawled across a storm-lashed trestle in 1881 to save a midnight passenger train—this double-track viaduct towers 190 feet high.',
      ),
      finale('highTrestle'),
    ],
  },
  {
    county: 'Dickinson County',
    seat: 'Spirit Lake',
    slug: 'dickinson',
    steps: [
      stop(
        'dickinson-gull-point',
        'Easy',
        'Gull Point Lighthouse & Shore',
        'Wahpeton',
        'Jutting into the deep sapphire water of West Okoboji on a boulder-strewn peninsula, Gull Point State Park anchors a beloved CCC stone lodge and harbor light.',
      ),
      stop(
        'dickinson-okoboji-sails',
        'Easy',
        'West Okoboji Saturday Regatta',
        'Okoboji',
        'Every summer weekend since the 1890s, white scows and sailboats catch steady prairie winds across spring-fed West Lake Okoboji.',
      ),
      stop(
        'dickinson-fish-hatchery',
        'Normal',
        'Spirit Lake Fish Hatchery',
        'Orleans',
        'Positioned on the narrow isthmus between Big Spirit Lake and East Okoboji, the state hatchery raises millions of prized Iowa walleye and muskie each spring.',
        'postcards/pic-walleye.jpg',
      ),
      stop(
        'dickinson-silver-fen',
        'Normal',
        'Silver Lake Fen Preserve',
        'Lake Park',
        'Fed by mineral-rich cold groundwater on Dickinson County’s western edge, Silver Lake Fen shelters rare orchids and wetland butterflies found almost nowhere else in Iowa.',
      ),
      stop(
        'dickinson-gardner-cabin',
        'Normal',
        'Historic Pioneer Log Cabin',
        'Arnolds Park',
        'Built from lakeside oak logs in 1856 near Pillsbury Point, one of Iowa’s earliest preserved frontier cabins stands beneath centuries-old burr oaks.',
      ),
      stop(
        'dickinson-queen-ii',
        'Normal',
        'Excursion Steamer on the Bay',
        'Arnolds Park Pier',
        'Open-air excursion boats have cruised from the Arnolds Park pier past lakeside cottages and wooded points since the original steamboat Queen launched in 1884.',
      ),
      stop(
        'dickinson-spine-trail',
        'Hard',
        'Dickinson County Spine Trail',
        'Milford to Spirit Lake',
        'Running 16 miles right up the heart of the Iowa Great Lakes, the paved Spine Trail threads across causeways, prairies, and sparkling bays.',
      ),
      stop(
        'dickinson-winter-games',
        'Hard',
        'University of Okoboji Winter Games',
        'Smith’s Bay',
        'Every January for nearly half a century, Dickinson County celebrates winter right out on the thick lake ice with broomball, polar plunges, and fireworks.',
      ),
      stop(
        'dickinson-legend-coaster',
        'Hard',
        'The Legend Wooden Roller Coaster',
        'Arnolds Park',
        'Built in 1927 right along the West Okoboji shoreline, The Legend is one of the 15 oldest operating wooden roller coasters in the United States.',
      ),
      finale('okoboji'),
    ],
  },
  {
    county: 'Allamakee County',
    seat: 'Waukon',
    slug: 'allamakee',
    steps: [
      stop(
        'allamakee-painted-rock',
        'Easy',
        'Yellow River State Forest Bluffs',
        'Harpers Ferry',
        'Untouched by the last Ice Age glaciers, Allamakee County’s Driftless Area rises in 400-foot sheer limestone palisades and autumn hardwood ridges.',
      ),
      stop(
        'allamakee-trout-creek',
        'Easy',
        'French Creek Coldwater Trout',
        'Lansing',
        'Icy spring water bubbling directly from fractured limestone cliffs keeps Allamakee County’s clear Driftless creeks cold enough for wild brook and brown trout.',
      ),
      stop(
        'allamakee-stone-church',
        'Normal',
        'Driftless Limestone Country Church',
        'Waterville',
        'Norwegian and Irish pioneers quarried golden dolomite right from Allamakee ridges in the 1860s to build white-spired country churches across Paint Creek valley.',
      ),
      stop(
        'allamakee-waukon-dairy',
        'Normal',
        'Waukon Barn Quilt & Dairy Ridges',
        'Waukon',
        'Winding ridge-top roads around the county seat of Waukon reveal painted geometric barn quilts overlooking contoured Driftless dairy pastures.',
      ),
      stop(
        'allamakee-lock-dam-9',
        'Normal',
        'Bald Eagles at Lock & Dam No. 9',
        'Harpers Ferry',
        'Open churning water below Lock & Dam No. 9 draws dozens of wintering bald eagles to perch in cottonwoods along the Upper Mississippi River refuge.',
      ),
      stop(
        'allamakee-postville',
        'Normal',
        'Lansing Riverfront Main Street',
        'Lansing',
        'Pressed snugly between towering limestone bluffs and the Mississippi River channel, Lansing’s 19th-century brick Main Street feels like an alpine river village.',
      ),
      stop(
        'allamakee-paddlewheeler',
        'Hard',
        'Upper Mississippi Sternwheeler',
        'New Albin & Lansing',
        'At Iowa’s northeasternmost corner, red-wheeled riverboats thread past forested backwater sloughs where Iowa, Wisconsin, and Minnesota meet.',
        'postcards/pic-riverboat.jpg',
      ),
      stop(
        'allamakee-mount-hosmer',
        'Hard',
        'Mount Hosmer Three-State Overlook',
        'Lansing',
        'Named after Harriet Hosmer—who won a footrace to the summit during an 1851 steamboat stopover—Mount Hosmer rises 450 feet straight above Lansing and the Mississippi.',
      ),
      stop(
        'allamakee-black-hawk',
        'Hard',
        'Black Hawk Cantilever Bridge',
        'Lansing',
        'Opened in 1931 between sheer river bluffs and island sloughs, Lansing’s dramatic steel cantilever truss has long been one of the Upper Mississippi’s most memorable crossings.',
      ),
      finale('effigy'),
    ],
  },
  {
    county: 'Dubuque County',
    seat: 'Dubuque',
    slug: 'dubuque',
    steps: [
      stop(
        'dubuque-mines-spain',
        'Easy',
        'Julien Dubuque Monument',
        'Mines of Spain',
        'Built like a medieval limestone watchtower in 1897, this circular monument crowns a sheer bluff where Catfish Creek meets the Mississippi River.',
      ),
      stop(
        'dubuque-eagle-point',
        'Easy',
        'Eagle Point Park Pavilions',
        'Dubuque',
        'Designed in Prairie School stonework during the 1930s by Alfred Caldwell, Eagle Point Park’s ledges gaze across Lock & Dam No. 11 into three states.',
      ),
      stop(
        'dubuque-shot-tower',
        'Normal',
        'Dubuque Riverfront Shot Tower',
        'Port of Dubuque',
        'Erected in 1856 when Dubuque led the world in lead mining, this nine-story brick tower formed lead shot by dropping molten droplets into a water well below.',
      ),
      stop(
        'dubuque-crystal-cave',
        'Normal',
        'Crystal Lake Cave Stalactites',
        'South of Dubuque',
        'Discovered by lead miners in 1868 beneath Dubuque County’s hills, winding underground passages glisten with delicate stalactites and travertine formations.',
      ),
      stop(
        'dubuque-balltown-ridge',
        'Normal',
        'Balltown Heritage Ridge Overlook',
        'Balltown',
        'Perched atop one of Iowa’s highest Mississippi River ridges northwest of Dubuque, tiny Balltown is famous for panoramic valley vistas and country supper-club hospitality.',
      ),
      stop(
        'dubuque-farm-toys',
        'Normal',
        'National Farm Toy Capital',
        'Dyersville',
        'Since Fred Ertl began casting miniature metal tractors in Dyersville in 1945, western Dubuque County has been celebrated worldwide as the Farm Toy Capital of the World.',
      ),
      stop(
        'dubuque-courthouse-dome',
        'Hard',
        'Gold-Domed Dubuque Courthouse',
        'Downtown Dubuque',
        'Completed in 1893 in Beaux-Arts splendor, the Dubuque County Courthouse lifts a 190-foot gilded bronze dome and Lady Justice statue over Iowa’s oldest city.',
      ),
      stop(
        'dubuque-basilica',
        'Hard',
        'Basilica of St. Francis Xavier',
        'Dyersville',
        'Twin 212-foot Gothic Revival spires rise unexpectedly above the Dyersville countryside at one of the few rural minor basilicas in the United States.',
      ),
      stop(
        'dubuque-fenelon-elevator',
        'Hard',
        'Fenelon Place Fourth Street Elevator',
        'Dubuque Bluff',
        'Described as the world’s shortest, steepest scenic railway, this 1882 funicular cable car climbs 296 feet up the Dubuque bluff from Fourth Street.',
      ),
      finale('fieldOfDreams'),
    ],
  },
];

function mechanicSchedule(levelNumber: number, stepNumber: number, tier: Tier, baseMystery: number) {
  if (levelNumber <= TUTORIAL_LEVELS || tier === 'Easy') {
    return { mysteryRate: 0, lockedCount: 0, hitchPairs: 0, hiddenTileRate: 0 };
  }
  // Smooth introduction in Madison County (Lv.4-10) so players learn each mechanic one step at a time
  // before facing the Chapter 1 Super Hard finale at Level 10:
  //   Lv.5+: Mystery "?" crates
  //   Lv.6+: Padlocked crates
  //   Lv.7+: Twine-hitched connector pairs
  //   Lv.23+ (Marion County): Hidden "?" board tiles
  const mysteryRate = levelNumber < 5 ? 0 : baseMystery;
  const lockedCount =
    levelNumber < 6 ? 0 : tier === 'Normal' ? (stepNumber >= 5 || levelNumber >= 13 ? 1 : 0) : tier === 'Hard' ? 2 : levelNumber <= 10 ? 2 : 3;
  const hitchPairs =
    levelNumber < 7 ? 0 : tier === 'Normal' ? (levelNumber >= 14 && stepNumber >= 4 ? 1 : 0) : tier === 'Hard' ? (levelNumber < 8 ? 1 : 2) : 3;
  const hiddenTileRate =
    levelNumber < 23 ? 0 : tier === 'Normal' ? (stepNumber >= 5 ? 0.1 : 0) : tier === 'Hard' ? 0.14 : 0.2;
  return { mysteryRate, lockedCount, hitchPairs, hiddenTileRate };
}

function countySceneLevel(def: ChapterDef, step: CountyStopStep, key: string, levelNumber: number, stepNumber: number) {
  const scene = COUNTY_SCENES[step.scene];
  if (!scene) throw new Error(`Missing county scene "${step.scene}".`);
  const sceneSize = scene.rows.length;
  const tuned = TUNING[key];
  const difficulty = preset(step.tier, tuned?.seed ?? hashKey(key), tuned?.traps, sceneSize);
  const effectiveTier = tuned?.tier ?? step.tier;

  // Full-canvas progressive difficulty & detail design (no empty ground cells):
  //  - Easy (20x20 = 400 tiles): open multi-color perimeter (no frame, no contour), generous crate sizes, zero gimmicks.
  //  - Normal (20x20-24x24 = 400-576 tiles): dark contour wraps the landmark subject so sky/hills peel first.
  //  - Hard (22x22-28x28 = 484-784 tiles): outer postcard frame + inner landmark contour create a two-stage color seal.
  const outline: OutlineSpec | undefined =
    step.tier === 'Easy' || levelNumber <= TUTORIAL_LEVELS
      ? undefined
      : { subject: scene.subject, background: scene.background, char: 'O', color: CONTOUR_COLOR };
  const frame: FrameSpec | undefined =
    step.tier === 'Hard' || step.tier === 'Super Hard' ? { char: 'Z', color: FRAME_COLOR } : undefined;

  const columns = step.tier === 'Easy' ? 4 : 5;
  const { minBlock, maxBlock } = crateRangeForSize(sceneSize, step.tier, levelNumber <= TUTORIAL_LEVELS);
  const mechanics = mechanicSchedule(levelNumber, stepNumber, step.tier, difficulty.mysteryRate);

  return {
    name: step.name.trim(),
    location: step.location,
    county: def.county,
    history: step.history,
    photo: step.photo,
    ...fromArt(scene.rows, scene.legend, outline, frame),
    difficulty: {
      ...difficulty,
      minBlock,
      maxBlock,
      columns,
      ...mechanics,
      ...tunedKnobs(tuned),
      tier: effectiveTier,
    },
  };
}

export const LEGACY_CAMPAIGN_LEVELS: Level[] = [];
export const LEVELS: Level[] = [];
const CAMPAIGN_TUNING = campaignTuning as Record<string, Partial<Omit<Tuning, 'fill'>> & { variant?: number }>;

/*
 * Illustrated boards: bold pixel-art "icon scenes" inspired by (not copied from) each stop's real postcard photo
 * (art-src/campaign/*.png, converted by scripts/illustration-to-board.mjs into src/art/campaign-art.json).
 * Size and colors grow with tier: Easy 20-24 (6-8 colors), Normal 24-28 (8-10), Hard 28-32 (10-12),
 * Super Hard 32-36 (12-14). '.' cells give a board its subject's silhouette only where the picture calls for it.
 * Only live LEVELS use them: LEGACY_CAMPAIGN_LEVELS keep the original boards for Showdown ghosts and v1 replay proofs.
 */
const CAMPAIGN_ART = campaignArtLibrary as Record<string, ArtFile>;
const ILLUSTRATED: Record<string, { art: string; tier: Tier; contour?: boolean; frame?: boolean }> = {
  'madison-1': { art: 'madison-cutler-bridge', tier: 'Easy' },
  'madison-2': { art: 'madison-delicious-apple', tier: 'Easy' },
  'madison-3': { art: 'madison-courthouse', tier: 'Normal' },
  'madison-4': { art: 'madison-hogback-bridge', tier: 'Normal', frame: true },
  'madison-5': { art: 'madison-john-wayne', tier: 'Normal' },
  // Every quilt patch touches the diamond's edge, so a dark stitched contour seals them in.
  'madison-6': { art: 'madison-quilt-museum', tier: 'Normal', contour: true },
  // Open-sky scenes and silhouettes are sealed like the original Hard boards: a postcard frame or a dark contour.
  'madison-7': { art: 'madison-covered-bridge-festival', tier: 'Hard', frame: true },
  'madison-8': { art: 'madison-limestone', tier: 'Hard', frame: true },
  'madison-9': { art: 'madison-clark-tower', tier: 'Super Hard', contour: true },
  'madison-10': { art: 'roseman-bridge', tier: 'Super Hard' },
  'warren-1': { art: 'warren-buxton-park', tier: 'Easy' },
  'warren-2': { art: 'warren-balloon-museum', tier: 'Easy' },
  'warren-3': { art: 'warren-summerset-winery', tier: 'Normal', frame: true },
  'warren-4': { art: 'warren-summerset-trail', tier: 'Normal', frame: true },
  'warren-5': { art: 'warren-carver-simpson', tier: 'Normal' },
  'warren-6': { art: 'warren-ahquabi-lodge', tier: 'Normal' },
  'warren-7': { art: 'warren-courthouse', tier: 'Hard', frame: true },
  'warren-8': { art: 'warren-carnegie-library', tier: 'Hard', frame: true },
  'warren-9': { art: 'warren-metro-opera', tier: 'Super Hard', frame: true },
  'warren-10': { art: 'warren-balloon-classic', tier: 'Super Hard', frame: true },
};
/** Campaign level keys whose live board comes from an illustration rather than the original scene art. */
export const ILLUSTRATED_LEVEL_KEYS = new Set(Object.keys(ILLUSTRATED).filter((key) => CAMPAIGN_ART[ILLUSTRATED[key].art]));

function illustratedLevel(legacy: Level, art: ArtFile, tier: Tier, stepNumber: number, contour = false, frame = false): Level {
  const size = art.rows.length;
  const base = preset(tier, legacy.difficulty.seed, undefined, size);
  const { minBlock, maxBlock } = crateRangeForSize(size, tier, legacy.id <= TUTORIAL_LEVELS);
  const outline: OutlineSpec | undefined = contour
    ? { subject: Object.keys(art.legend).join(''), background: '.', char: 'O', color: CONTOUR_COLOR }
    : undefined;
  return {
    ...legacy,
    ...fromArt(art.rows, art.legend, outline, frame ? { char: 'Z', color: FRAME_COLOR } : undefined),
    difficulty: {
      ...base,
      minBlock,
      maxBlock,
      columns: tier === 'Easy' ? 4 : 5,
      ...mechanicSchedule(legacy.id, stepNumber, tier, base.mysteryRate),
      tier,
    },
  };
}

export const CHAPTERS: Chapter[] = CHAPTER_DEFS.map((def, chapterIndex) => {
  const levelIds: number[] = [];
  const postcardIds: number[] = [];
  def.steps.forEach((step, stepIndex) => {
    const id = LEGACY_CAMPAIGN_LEVELS.length + 1;
    const stepNumber = stepIndex + 1;
    const key = `${def.slug}-${stepNumber}`;
    const landmarkTuning = TUNING[key];
    const base =
      'landmark' in step
        ? (() => {
            const lm = LANDMARKS[step.landmark];
            const lmTier = lm.difficulty.tier;
            const mechanics = mechanicSchedule(id, stepNumber, lmTier, lm.difficulty.mysteryRate);
            return {
              ...lm,
              county: def.county,
              difficulty: {
                ...lm.difficulty,
                ...mechanics,
                ...tunedKnobs(landmarkTuning),
                tier: landmarkTuning?.tier ?? lmTier,
              },
            };
          })()
        : countySceneLevel(def, step, key, id, stepNumber);
    const postcard = 'landmark' in step;
    const legacy = { ...base, id, key, chapter: chapterIndex, chapterStep: stepNumber, postcard };
    LEGACY_CAMPAIGN_LEVELS.push(legacy);
    const illustration = ILLUSTRATED_LEVEL_KEYS.has(key) ? ILLUSTRATED[key] : undefined;
    const art = illustration ? undefined : campaignArtFor(step);
    const live = illustration
      ? illustratedLevel(legacy, CAMPAIGN_ART[illustration.art], illustration.tier, stepNumber, illustration.contour, illustration.frame)
      : art
        ? { ...legacy, ...board(art, true) }
        : legacy;
    const next = generateCampaignLayout(live);
    const { variant, tier, ...queueKnobs } = CAMPAIGN_TUNING[key] ?? {};
    LEVELS.push({
      ...next,
      campaignLayout: { ...next.campaignLayout, queueVariant: variant },
      difficulty: { ...next.difficulty, ...queueKnobs, tier: tier ?? next.difficulty.tier },
    });
    levelIds.push(id);
    if (postcard) postcardIds.push(id);
  });
  return { index: chapterIndex, county: def.county, seat: def.seat, levelIds, postcardIds };
});

/** Turns square pixel art into a board/palette using the same frame and contour rules as campaign levels. */
export function boardFromArt(art: ArtFile, sealed: boolean) {
  return board(art, sealed);
}

/** Campaign difficulty preset for a tier, sized for the board like the Daily Harvest. */
export function presetForBoard(tier: Tier, seed: number, size: number): Difficulty {
  const base = preset(
    tier,
    seed,
    tier === 'Super Hard' ? 18 : tier === 'Hard' ? 10 : tier === 'Normal' ? 6 : undefined,
    size,
  );
  return {
    ...base,
    minBlock: size >= 36 ? 15 : size >= 30 ? 12 : size >= 26 ? 9 : tier === 'Easy' ? 6 : 5,
    maxBlock: size <= 16 ? 16 : size <= 20 ? 20 : size <= 24 ? 30 : size <= 28 ? 44 : size <= 32 ? 56 : 68,
    columns: size <= 16 ? 4 : 5,
    lockedCount: tier === 'Super Hard' ? 2 : tier === 'Hard' ? 1 : 0,
    hitchPairs: tier === 'Super Hard' ? 2 : tier === 'Hard' ? 1 : 0,
  };
}

export { hashKey as hashLevelKey };

const DAILY_POOL: PictureId[] = [
  'breakfast-pizza', 'morel', 'maid-rite', 'corn-dog', 'butter-cow', 'barn-quilt',
  'tenderloin', 'corn', 'bicycle', 'pie', 'ice-cream', 'covered-bridge', 'balloon', 'goldfinch',
];

/** Builds today's deterministic Daily Iowa Harvest puzzle (same board for every Iowan on a given date). */
export function dailyChallengeLevel(dateKey: string): Level {
  const seed = hashKey(`iowa-daily-${dateKey}`);
  const picId = DAILY_POOL[seed % DAILY_POOL.length];
  const picture = PICTURES[picId];
  const isWeekendSpike = seed % 4 === 0;
  const size: BoardSize = isWeekendSpike ? 20 : 16;
  const tier: Tier = isWeekendSpike ? 'Hard' : 'Normal';
  const art = picture.sizes[String(size)];
  const rows = (seed >>> 3) % 2 === 1 ? art.rows.map((row) => [...row].reverse().join('')) : art.rows;
  const baseDiff = preset(tier, seed, isWeekendSpike ? 10 : 6);
  return {
    id: 9000 + (seed % 999),
    key: `daily-${dateKey}`,
    name: `Daily Harvest: ${picture.name}`,
    location: 'Statewide',
    county: 'Iowa Daily',
    history: picture.fact,
    ...board({ rows, legend: art.legend }, true),
    chapter: 0,
    chapterStep: 1,
    postcard: false,
    photo: `postcards/pic-${picId}.jpg`,
    difficulty: {
      ...baseDiff,
      tier,
      minBlock: 5,
      maxBlock: size <= 16 ? 16 : 20,
      columns: size <= 16 ? 4 : 5,
      lockedCount: isWeekendSpike ? 2 : 1,
      hitchPairs: isWeekendSpike ? 2 : 1,
      hiddenTileRate: isWeekendSpike ? 0.14 : 0.08,
    },
  };
}
