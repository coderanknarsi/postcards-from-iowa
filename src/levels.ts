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
import { rollingCountyDifficultyTag } from './levelDifficulty';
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
      'Founded by Dutch settlers in 1847, Pella celebrates Tulip Time every May with blooming tulip beds, parades, and street scrubbers in wooden shoes beneath the town’s windmill.',
    ...board(pellaTulips, true),
    photo: 'postcards/pella-tulip-time.jpg',
    difficulty: superHard(105, 26),
  },
  gothic: {
    name: 'American Gothic House',
    location: 'Eldon',
    county: 'Wapello County',
    history:
      "Built in 1881 with a Carpenter Gothic upper window, this little Eldon house caught Grant Wood's eye and became the backdrop of his 1930 painting American Gothic, one of the most famous paintings in American art.",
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
      'Story County’s Doolittle Prairie State Preserve protects a patch of original tallgrass prairie, home to the American goldfinch, which became Iowa’s state bird in 1933.',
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
      'Iowa State’s 110-foot Campanile was built in 1897 in memory of Margaret Stanton, the school’s first dean of women. Its carillon began with ten bells given in 1899.',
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
      'Opened in 2011, the High Trestle Trail Bridge carries bikers half a mile across the Des Moines River valley, 13 stories up. Its glowing steel frames honor the area’s coal-mining past.',
    ...board(highTrestle, true),
    photo: 'postcards/high-trestle.jpg',
    difficulty: superHard(110, 28),
  },
  okoboji: {
    name: 'Arnolds Park & West Okoboji',
    location: 'Arnolds Park',
    county: 'Dickinson County',
    history:
      'Since 1889, Arnolds Park Amusement Park has welcomed summer crowds to the shore of West Okoboji, the deep, spring-fed lake at the heart of the Iowa Great Lakes.',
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
      'Created in 1949, Effigy Mounds National Monument protects more than 200 ancient mounds on the bluffs above the Mississippi, including 31 shaped like bears and birds.',
    ...board(effigyMounds, true),
    photo: 'postcards/effigy-mounds.jpg',
    difficulty: superHard(111, 28),
  },
  fieldOfDreams: {
    name: 'Field of Dreams Diamond',
    location: 'Dyersville',
    county: 'Dubuque County',
    history:
      'Built in a Dyersville cornfield for the 1989 movie Field of Dreams, this ballfield still welcomes visitors to play catch. In 2021, Major League Baseball played a real game right next door.',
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
      // Scene ids stay in place so Showdown ghosts and v1 replays keep their original boards; live boards are illustrated.
      stop(
        'marion-molengracht',
        'Easy',
        'Pella Dutch Letters',
        'Pella',
        'Pella’s Dutch bakeries are famous for “Dutch letters”: flaky puff-pastry pastries rolled around sweet almond paste and baked into letter shapes, a treat from the town’s Netherlands roots.',
        'postcards/marion-dutch-letters.jpg',
      ),
      stop(
        'marion-dutch-bakery',
        'Easy',
        'White Pelicans at Lake Red Rock',
        'Red Rock Reservoir',
        'Big flocks of American white pelicans rest on Lake Red Rock during their spring and fall migrations, gliding over the water on wings nearly nine feet across.',
        'postcards/marion-pelicans.jpg',
      ),
      stop(
        'marion-vermeer-mill',
        'Normal',
        'Molengracht Canal',
        'Pella',
        'Pella’s Molengracht recreates a Dutch canal square right downtown, with brick-lined water, a drawbridge, and Dutch-style gabled storefronts.',
        'postcards/marion-molengracht.jpg',
      ),
      stop(
        'marion-red-rock-bridge',
        'Normal',
        'Wyatt Earp Boyhood Home',
        'Pella Historical Village',
        'Future frontier lawman Wyatt Earp spent 14 years of his boyhood in this brick row house in Pella. Today it’s part of the Pella Historical Village.',
        'postcards/marion-wyatt-earp.jpg',
      ),
      stop(
        'marion-cordova-tower',
        'Normal',
        'Lake Red Rock',
        'Between Knoxville & Pella',
        'Formed by Red Rock Dam on the Des Moines River, Lake Red Rock is Iowa’s largest lake, edged by sandstone bluffs and pine-topped shores.',
        'postcards/marion-lake-red-rock.jpg',
      ),
      stop(
        'marion-klokkenspel',
        'Normal',
        'Scholte House Museum',
        'Pella',
        'Dominie Henry Scholte led the Dutch settlers who founded Pella in 1847. His family home and gardens are now a museum on the town’s square.',
        'postcards/marion-scholte-house.jpg',
      ),
      stop(
        'marion-pelicans',
        'Hard',
        'Marion County Courthouse',
        'Knoxville Square',
        'The Marion County Courthouse rises over the Knoxville town square in warm tan stone, topped by a tall clock tower.',
        'postcards/marion-courthouse.jpg',
      ),
      stop(
        'marion-horns-ferry',
        'Hard',
        'Vermeer Windmill',
        'Pella',
        'Built in the Netherlands, shipped to Iowa, and reassembled in Pella in 2002, the 124-foot Vermeer Windmill is the tallest working windmill in North America and still grinds flour.',
        'postcards/marion-vermeer-mill.jpg',
      ),
      stop(
        'marion-knoxville-sprint',
        'Hard',
        'Knoxville Nationals',
        'Knoxville Raceway',
        'Since 1961, the Knoxville Nationals have brought the best sprint car drivers to the half-mile dirt oval known as the “Sprint Car Capital of the World.”',
        'postcards/marion-knoxville-raceway.jpg',
      ),
      finale('pella'),
    ],
  },
  {
    county: 'Wapello County',
    seat: 'Ottumwa',
    slug: 'wapello',
    steps: [
      // Scene ids stay in place so Showdown ghosts and v1 replays keep their original boards; live boards are illustrated.
      stop(
        'wapello-canteen-alley',
        'Easy',
        'Canteen Lunch in the Alley',
        'Downtown Ottumwa',
        'A hometown favorite since 1927, Canteen Lunch in the Alley serves its famous loose-meat sandwich, homemade pie, and hand-spun shakes from a tiny diner tucked under a downtown parking ramp.',
      ),
      stop(
        'wapello-chief-park',
        'Easy',
        'Antique Airfield Fly-In',
        'Blakesburg',
        'Every Labor Day weekend, the Antique Airplane Association’s fly-in fills the grass runways of Antique Airfield near Blakesburg with vintage biplanes from across the country.',
        'postcards/wapello-antique-biplane.jpg',
      ),
      stop(
        'wapello-jefferson-viaduct',
        'Normal',
        'Mars Hill Log Church',
        'Near Ottumwa',
        'Built of dovetail-notched hewn logs between 1850 and 1857, Mars Hill is one of the largest and oldest log churches still standing in Iowa.',
        'postcards/wapello-mars-hill.jpg',
      ),
      stop(
        'wapello-ottumwa-lagoon',
        'Normal',
        'Des Moines River',
        'Ottumwa',
        'The Des Moines River, the largest river flowing across Iowa, curves right through the middle of Ottumwa on its way to the Mississippi.',
        'postcards/wapello-des-moines-river.jpg',
      ),
      stop(
        'wapello-mars-hill',
        'Normal',
        'Wapello County Courthouse',
        'Ottumwa',
        'Built in 1894 from rough-cut sandstone, the Wapello County Courthouse shows off Romanesque turrets, tall arched windows, and a grand arched entrance.',
        'postcards/wapello-courthouse.jpg',
      ),
      stop(
        'wapello-antique-biplane',
        'Normal',
        'Ottumwa Burlington Depot',
        'Ottumwa Riverfront',
        'Built by the Chicago, Burlington & Quincy Railroad in 1951, Ottumwa’s depot still welcomes Amtrak’s California Zephyr on its way across the country.',
        'postcards/wapello-burlington-depot.jpg',
      ),
      stop(
        'wapello-burlington-depot',
        'Hard',
        'Jefferson Street Viaduct',
        'Ottumwa',
        'Completed in 1936, the Jefferson Street Viaduct’s riveted steel deck truss carries traffic high over the Des Moines River and the railroad tracks in Ottumwa.',
        'postcards/wapello-jefferson-viaduct.jpg',
      ),
      stop(
        'wapello-twin-galaxies',
        'Hard',
        'Eldon Carnegie Library',
        'Eldon',
        'Eldon’s little Classical Revival library opened on May 9, 1913, built with a gift from Andrew Carnegie, and it is still a working public library today.',
        'postcards/wapello-eldon-library.jpg',
      ),
      stop(
        'wapello-eldon-depot',
        'Hard',
        'Video Game Capital of the World',
        'Ottumwa',
        'In 1982 the mayor declared Ottumwa the “Video Game Capital of the World,” home of the Twin Galaxies arcade, which kept the official scoreboard of record-setting high scores.',
        'postcards/wapello-video-game-capital.jpg',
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
        'Opened in 2010, this curving pedestrian bridge arches over the Des Moines River with separate lanes for walkers and cyclists. Since 2013 it has honored notable Iowa women with plaques along its span.',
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
      // Scene ids stay in place so Showdown ghosts and v1 replays keep their original boards; live boards are illustrated.
      stop(
        'story-ada-hayden',
        'Easy',
        'Ada Hayden Heritage Park',
        'North Ames',
        'This quiet lake park honors Ada Hayden, the first woman to earn a Ph.D. from Iowa State. She spent her life studying Iowa’s prairie plants and fighting to save the last wild prairies.',
      ),
      stop(
        'story-carousel',
        'Easy',
        'Story City Antique Carousel',
        'Story City',
        'Built in 1913, Story City’s carousel once traveled to county fairs. Its hand-carved poplar horses, chickens, pigs, and dogs still spin to a working Wurlitzer band organ.',
        'postcards/story-carousel-art.jpg',
      ),
      stop(
        'story-reiman-gardens',
        'Normal',
        'Reiman Gardens Butterfly Wing',
        'Ames',
        'Inside Reiman Gardens’ butterfly-shaped conservatory, up to 800 live butterflies and moths flutter through a warm tropical garden kept at 80 degrees all year.',
      ),
      stop(
        'story-octagon-main',
        'Normal',
        'Ames Main Street',
        'Downtown Ames',
        'Ames grew up along the railroad in the 1860s. Its historic brick Main Street once had a little “Dinkey” train that carried students between downtown and Iowa State.',
      ),
      stop(
        'story-skunk-greenbelt',
        'Normal',
        'Atanasoff–Berry Computer',
        'Iowa State University, Ames',
        'Between 1939 and 1942, professor John Atanasoff and student Clifford Berry built one of the first electronic digital computers in the basement of Iowa State’s physics building.',
        'postcards/story-abc-computer.jpg',
      ),
      stop(
        'story-lincoln-highway',
        'Normal',
        'Lincoln Highway in Nevada',
        'Nevada',
        'Mapped in 1913 from New York to San Francisco, the Lincoln Highway was America’s first coast-to-coast highway, and it runs right down the main street of Nevada, Iowa.',
      ),
      stop(
        'story-jack-trice',
        'Hard',
        'Jack Trice Stadium',
        'Ames',
        'Iowa State’s stadium honors Jack Trice, the school’s first Black athlete, who died after a 1923 game. It’s the only major college football stadium named for a Black man.',
      ),
      stop(
        'story-wind-harvest',
        'Hard',
        'Iowa Wind Energy',
        'Northern Story County',
        'Rows of wind turbines turn above Story County’s farm fields. In 2024, wind made about 63% of Iowa’s electricity, a bigger share than in any other state.',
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
        'Ledges State Park',
        'South of Boone',
        'One of Iowa’s first state parks, dedicated in 1924, Ledges follows Pea’s Creek through a sandstone gorge up to 100 feet deep, left behind by an ancient sea.',
      ),
      stop(
        'boone-arboretum',
        'Easy',
        'Iowa Arboretum',
        'Madrid',
        'Started in 1968 by the Iowa State Horticultural Society, the Iowa Arboretum near Madrid grows hundreds of trees, shrubs, and flowers beside wooded ravines and prairie trails.',
        'postcards/boone-arboretum-art.jpg',
      ),
      stop(
        'boone-mamie-birthplace',
        'Normal',
        'Mamie Doud Eisenhower Birthplace',
        'Boone',
        'Future First Lady Mamie Doud Eisenhower was born in this little house on Carroll Street on November 14, 1896. It is now a museum about her life.',
      ),
      stop(
        'boone-seven-oaks',
        'Normal',
        'Boone County Courthouse',
        'Boone',
        'Completed in 1917 for $250,000, the stately Boone County Courthouse anchors downtown Boone with its tall stone columns and rows of arched windows.',
        'postcards/boone-courthouse.jpg',
      ),
      stop(
        'boone-madrid-coal',
        'Normal',
        'Madrid Coal Country',
        'Madrid',
        'Coal mines once tunneled beneath Madrid. The Scandia Coal Company, founded by Swedish settlers, ran the biggest mines in the area in the early 1900s.',
      ),
      stop(
        'boone-apple-bluffs',
        'Normal',
        'Kate Shelley’s Brave Night',
        'Moingona',
        'During a storm on July 6, 1881, teenager Kate Shelley crawled across a railroad bridge in the dark to warn the station that a trestle had washed out, saving a passenger train.',
        'postcards/boone-kate-shelley-rescue.jpg',
      ),
      stop(
        'boone-steam-train',
        'Hard',
        'Pufferbilly Days',
        'Boone',
        'Every September since 1976, Boone celebrates its railroad roots with Pufferbilly Days: train rides, a parade, live music, and a hometown carnival.',
        'postcards/boone-steam-engine.jpg',
      ),
      stop(
        'boone-wagon-wheel',
        'Hard',
        'Kate Shelley High Bridge',
        'Boone',
        'Completed in 1901, the Kate Shelley High Bridge was one of the highest and longest double-track railroad bridges in America, 185 feet above the Des Moines River.',
        'postcards/boone-kate-shelley.jpg',
      ),
      stop(
        'boone-kate-shelley',
        'Hard',
        'Boone & Scenic Valley Railroad',
        'Boone',
        'Boone’s heritage railroad, started in 1983, chugs through the Des Moines River valley and across the 156-foot-tall Bass Point Creek High Bridge, built in 1913.',
        'postcards/boone-bass-point-bridge.jpg',
      ),
      finale('highTrestle'),
    ],
  },
  {
    county: 'Dickinson County',
    seat: 'Spirit Lake',
    slug: 'dickinson',
    steps: [
      // Scene ids stay in place so Showdown ghosts and v1 replays keep their original boards; live boards are illustrated.
      stop(
        'dickinson-gull-point',
        'Easy',
        'Walleye of the Great Lakes',
        'Iowa Great Lakes',
        'Anglers come from all over to fish the Iowa Great Lakes for walleye, the region’s favorite catch, especially on big Spirit Lake.',
        'postcards/pic-walleye.jpg',
      ),
      stop(
        'dickinson-okoboji-sails',
        'Easy',
        'Sailing West Okoboji',
        'West Okoboji Lake',
        'Spring-fed West Okoboji is Iowa’s deepest lake, plunging 136 feet. On summer weekends its clear blue water fills with sailboats.',
        'postcards/dickinson-okoboji-sails.jpg',
      ),
      stop(
        'dickinson-fish-hatchery',
        'Normal',
        'Big Spirit Lake',
        'Spirit Lake',
        'At 5,684 acres, Big Spirit Lake is the largest natural lake in Iowa, a shallow glacial lake left behind when the last ice sheet melted.',
        'postcards/dickinson-spirit-lake.jpg',
      ),
      stop(
        'dickinson-silver-fen',
        'Normal',
        'Abbie Gardner Cabin',
        'Arnolds Park',
        'Built of hand-hewn oak logs in 1856, the Gardner Cabin is the oldest building in the Iowa Great Lakes and tells the story of the frontier conflict of March 1857.',
        'postcards/dickinson-gardner-cabin.jpg',
      ),
      stop(
        'dickinson-gardner-cabin',
        'Normal',
        'Queen II Excursion Boat',
        'Arnolds Park',
        'The original steamboat Queen carried lake visitors for 89 years. Her replica, the Queen II, launched in 1986 and is nicknamed the “Flagship of the Iowa Navy.”',
        'postcards/dickinson-queen-ii.jpg',
      ),
      stop(
        'dickinson-queen-ii',
        'Normal',
        'Dickinson County Courthouse',
        'Spirit Lake',
        'Spirit Lake is the Dickinson County seat, and its courthouse serves the busy Iowa Great Lakes region, which swells with visitors every summer.',
        'postcards/dickinson-courthouse.jpg',
      ),
      stop(
        'dickinson-spine-trail',
        'Hard',
        'University of Okoboji Winter Games',
        'Okoboji',
        'The University of Okoboji is a joke school with no classes, invented in the 1970s, but its Winter Games are real: every January, people play broomball and take polar plunges on the frozen lakes.',
        'postcards/dickinson-winter-games.jpg',
      ),
      stop(
        'dickinson-winter-games',
        'Hard',
        'The Legend Roller Coaster',
        'Arnolds Park',
        'Opened in 1930, The Legend is a wooden roller coaster designed by famous coaster builder John A. Miller. It still rattles along the West Okoboji shore at Arnolds Park.',
        'postcards/dickinson-legend-coaster.jpg',
      ),
      stop(
        'dickinson-legend-coaster',
        'Hard',
        'Gull Point State Park',
        'West Okoboji Lake',
        'Gull Point State Park sits on a point of land reaching into West Okoboji, with beaches, a stone lodge, and shady oak woods along the shore.',
        'postcards/dickinson-gull-point.jpg',
      ),
      finale('okoboji'),
    ],
  },
  {
    county: 'Allamakee County',
    seat: 'Waukon',
    slug: 'allamakee',
    steps: [
      // Scene ids stay in place so Showdown ghosts and v1 replays keep their original boards; live boards are illustrated.
      stop(
        'allamakee-painted-rock',
        'Easy',
        'Driftless Trout Streams',
        'Allamakee County',
        'Cold, clear springs bubble out of the limestone hills of the Driftless Area, keeping Allamakee County’s creeks cold enough for trout.',
        'postcards/allamakee-trout-creek.jpg',
      ),
      stop(
        'allamakee-trout-creek',
        'Easy',
        'Bald Eagles at Lock & Dam 9',
        'Harpers Ferry',
        'In winter, bald eagles gather below Lock and Dam No. 9 on the Mississippi, where the churning water stays open and full of fish.',
        'postcards/allamakee-lock-dam-9.jpg',
      ),
      stop(
        'allamakee-stone-church',
        'Normal',
        'Waukon Dairy Farms',
        'Waukon',
        'Rolling dairy farms surround Waukon. Local creameries turn the milk from these Driftless pastures into cheese curds, butter, and ice cream.',
        'postcards/allamakee-waukon-dairy.jpg',
      ),
      stop(
        'allamakee-waukon-dairy',
        'Normal',
        'Yellow River State Forest',
        'Harpers Ferry',
        'Covering about 8,500 acres of steep, wooded hills, Yellow River State Forest has cold trout streams, campgrounds, and miles of trails.',
        'postcards/allamakee-yellow-river.jpg',
      ),
      stop(
        'allamakee-lock-dam-9',
        'Normal',
        'Old Courthouse in Lansing',
        'Lansing',
        'When Lansing and Waukon fought over which town should be the county seat, Lansing built this Greek Revival courthouse in 1861. Waukon won the county seat anyway.',
        'postcards/allamakee-old-courthouse.jpg',
      ),
      stop(
        'allamakee-postville',
        'Normal',
        'Fish Farm Mounds',
        'Near New Albin',
        'About 30 rounded earthen mounds at Fish Farm Mounds were built by Woodland peoples between about 100 B.C. and A.D. 650.',
        'postcards/allamakee-fish-farm-mounds.jpg',
      ),
      stop(
        'allamakee-paddlewheeler',
        'Hard',
        'Lansing Fish Days',
        'Lansing',
        'Every second weekend of August since 1931, Lansing Fish Days has celebrated the river town with a parade, fishing contests, and fireworks over the Mississippi.',
        'postcards/allamakee-lansing-fish-days.jpg',
      ),
      stop(
        'allamakee-mount-hosmer',
        'Hard',
        'Mount Hosmer Overlook',
        'Lansing',
        'Mount Hosmer rises about 450 feet above Lansing. From the top you can look out over the Mississippi River valley toward Wisconsin and Minnesota.',
        'postcards/allamakee-mount-hosmer.jpg',
      ),
      stop(
        'allamakee-black-hawk',
        'Hard',
        'Black Hawk Bridge',
        'Lansing',
        'Opened in 1931, Lansing’s steel Black Hawk Bridge was the northernmost bridge across the Mississippi in Iowa, linking Lansing to Wisconsin.',
        'postcards/allamakee-lansing-bridge.jpg',
      ),
      finale('effigy'),
    ],
  },
  {
    county: 'Dubuque County',
    seat: 'Dubuque',
    slug: 'dubuque',
    steps: [
      // Scene ids stay in place so Showdown ghosts and v1 replays keep their original boards; live boards are illustrated.
      stop(
        'dubuque-mines-spain',
        'Easy',
        'River Otters at the River Museum',
        'Port of Dubuque',
        'Playful river otters greet visitors at the National Mississippi River Museum & Aquarium, a sign of how much cleaner Iowa’s rivers have become.',
        'postcards/dubuque-river-museum.jpg',
      ),
      stop(
        'dubuque-eagle-point',
        'Easy',
        'National Farm Toy Museum',
        'Dyersville',
        'Dyersville is the “Farm Toy Capital of the World.” Its National Farm Toy Museum, opened in 1986, holds thousands of tiny tractors and farm machines.',
        'postcards/dubuque-farm-toys.jpg',
      ),
      stop(
        'dubuque-shot-tower',
        'Normal',
        'Julien Dubuque Monument',
        'Mines of Spain',
        'In 1788 the Meskwaki gave fur trader Julien Dubuque the right to mine lead here, starting the first European settlement in what is now Iowa. This stone tower marks his grave.',
        'postcards/dubuque-mines-spain.jpg',
      ),
      stop(
        'dubuque-crystal-cave',
        'Normal',
        'Crystal Lake Cave',
        'South of Dubuque',
        'In 1868, a miner hunting for lead discovered this cave instead, full of sparkling crystal formations and a small underground lake.',
        'postcards/dubuque-crystal-cave-art.jpg',
      ),
      stop(
        'dubuque-balltown-ridge',
        'Normal',
        'Eagle Point Park',
        'Dubuque',
        'High above the Mississippi, Eagle Point Park looks out over three states. Its low limestone pavilions were designed in the 1930s by landscape architect Alfred Caldwell.',
        'postcards/dubuque-eagle-point.jpg',
      ),
      stop(
        'dubuque-farm-toys',
        'Normal',
        'Breitbach’s Country Dining',
        'Balltown',
        'Open since 1852, Breitbach’s in tiny Balltown is the oldest bar and restaurant in Iowa, run by the same family for six generations.',
        'postcards/dubuque-breitbachs.jpg',
      ),
      stop(
        'dubuque-courthouse-dome',
        'Hard',
        'Dubuque Shot Tower',
        'Port of Dubuque',
        'Built in 1856, this 120-foot tower made lead shot by dropping melted lead from the top into water below. It is the only shot tower left west of the Mississippi.',
        'postcards/dubuque-shot-tower.jpg',
      ),
      stop(
        'dubuque-basilica',
        'Hard',
        'Fenelon Place Elevator',
        'Dubuque',
        'Banker J.K. Graves built the first version of this hillside railway in 1882 so he could ride home for lunch. At 296 feet, it’s known as the shortest, steepest railway in the country.',
        'postcards/dubuque-fenelon-elevator.jpg',
      ),
      stop(
        'dubuque-fenelon-elevator',
        'Super Hard',
        'Basilica of St. Francis Xavier',
        'Dyersville',
        'Dedicated in 1889, this church’s twin 212-foot spires tower over the Dyersville farmland. In 1956 it became a minor basilica, one of the first in the country.',
        'postcards/dubuque-basilica.jpg',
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
  'madison-3': { art: 'madison-courthouse', tier: 'Normal', frame: true },
  'madison-4': { art: 'madison-hogback-bridge', tier: 'Normal', frame: true },
  'madison-5': { art: 'madison-john-wayne', tier: 'Normal' },
  // Every quilt patch touches the diamond's edge, so a dark stitched contour seals them in.
  'madison-6': { art: 'madison-quilt-museum', tier: 'Normal' },
  // Open-sky scenes and silhouettes are sealed like the original Hard boards: a postcard frame or a dark contour.
  'madison-7': { art: 'madison-covered-bridge-festival', tier: 'Hard', frame: true },
  'madison-8': { art: 'madison-limestone', tier: 'Hard', frame: true },
  'madison-9': { art: 'madison-clark-tower', tier: 'Super Hard' },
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
  'marion-1': { art: 'marion-dutch-letters', tier: 'Easy' },
  'marion-2': { art: 'marion-pelicans', tier: 'Easy' },
  'marion-3': { art: 'marion-molengracht', tier: 'Normal', frame: true },
  'marion-4': { art: 'marion-wyatt-earp', tier: 'Normal', frame: true },
  'marion-5': { art: 'marion-lake-red-rock', tier: 'Normal', frame: true },
  'marion-6': { art: 'marion-scholte-house', tier: 'Normal', frame: true },
  'marion-7': { art: 'marion-courthouse', tier: 'Hard', frame: true },
  'marion-8': { art: 'marion-vermeer-mill', tier: 'Hard' },
  'marion-9': { art: 'marion-knoxville-raceway', tier: 'Super Hard', frame: true },
  'marion-10': { art: 'marion-tulip-time', tier: 'Super Hard', frame: true },
  'wapello-1': { art: 'wapello-canteen', tier: 'Easy' },
  'wapello-2': { art: 'wapello-fly-in', tier: 'Easy' },
  'wapello-3': { art: 'wapello-mars-hill', tier: 'Normal' },
  'wapello-4': { art: 'wapello-des-moines-river', tier: 'Normal', frame: true },
  'wapello-5': { art: 'wapello-courthouse', tier: 'Normal' },
  'wapello-6': { art: 'wapello-depot', tier: 'Normal', frame: true },
  'wapello-7': { art: 'wapello-viaduct', tier: 'Hard', frame: true },
  'wapello-8': { art: 'wapello-eldon-library', tier: 'Hard', frame: true },
  'wapello-9': { art: 'wapello-video-games', tier: 'Super Hard', frame: true },
  'wapello-10': { art: 'wapello-american-gothic', tier: 'Super Hard', frame: true },
  'polk-1': { art: 'polk-sculpture-park', tier: 'Easy' },
  'polk-2': { art: 'polk-grays-lake', tier: 'Easy' },
  'polk-3': { art: 'polk-women-bridge', tier: 'Normal', frame: true },
  'polk-4': { art: 'polk-botanical-dome', tier: 'Normal', frame: true },
  'polk-5': { art: 'polk-farmers-market', tier: 'Normal', frame: true },
  'polk-6': { art: 'polk-salisbury-house', tier: 'Normal' },
  'polk-7': { art: 'polk-living-history', tier: 'Hard', frame: true },
  'polk-8': { art: 'polk-capitol', tier: 'Hard', frame: true },
  'polk-9': { art: 'polk-swine-barn', tier: 'Super Hard', frame: true },
  'polk-10': { art: 'polk-state-fair', tier: 'Super Hard', frame: true },
  'story-1': { art: 'story-ada-hayden', tier: 'Easy' },
  'story-2': { art: 'story-carousel', tier: 'Easy' },
  'story-3': { art: 'story-butterfly', tier: 'Normal', frame: true },
  'story-4': { art: 'story-main-street', tier: 'Normal', frame: true },
  'story-5': { art: 'story-abc-computer', tier: 'Normal', frame: true },
  'story-6': { art: 'story-lincoln-highway', tier: 'Normal', frame: true },
  'story-7': { art: 'story-jack-trice', tier: 'Hard', frame: true },
  'story-8': { art: 'story-wind', tier: 'Hard', frame: true },
  'story-9': { art: 'story-goldfinch', tier: 'Super Hard', frame: true },
  'story-10': { art: 'story-campanile', tier: 'Super Hard', frame: true },
  'boone-1': { art: 'boone-ledges', tier: 'Easy' },
  'boone-2': { art: 'boone-arboretum', tier: 'Easy' },
  'boone-3': { art: 'boone-mamie', tier: 'Normal', frame: true },
  'boone-4': { art: 'boone-courthouse', tier: 'Normal', frame: true },
  'boone-5': { art: 'boone-coal', tier: 'Normal', frame: true },
  'boone-6': { art: 'boone-kate-lantern', tier: 'Normal', frame: true },
  'boone-7': { art: 'boone-pufferbilly', tier: 'Hard', frame: true },
  'boone-8': { art: 'boone-kate-bridge', tier: 'Hard', frame: true },
  'boone-9': { art: 'boone-scenic-railroad', tier: 'Super Hard', frame: true },
  'boone-10': { art: 'boone-high-trestle', tier: 'Super Hard', frame: true },
  'dickinson-1': { art: 'dickinson-walleye', tier: 'Easy' },
  'dickinson-2': { art: 'dickinson-sailboat', tier: 'Easy' },
  'dickinson-3': { art: 'dickinson-spirit-lake', tier: 'Normal', frame: true },
  'dickinson-4': { art: 'dickinson-gardner-cabin', tier: 'Normal', frame: true },
  'dickinson-5': { art: 'dickinson-queen-ii', tier: 'Normal', frame: true },
  'dickinson-6': { art: 'dickinson-courthouse', tier: 'Normal', frame: true },
  'dickinson-7': { art: 'dickinson-winter-games', tier: 'Hard', frame: true },
  'dickinson-8': { art: 'dickinson-legend', tier: 'Hard', frame: true },
  'dickinson-9': { art: 'dickinson-gull-point', tier: 'Super Hard', frame: true },
  'dickinson-10': { art: 'dickinson-arnolds-park', tier: 'Super Hard', frame: true },
  'allamakee-1': { art: 'allamakee-trout', tier: 'Easy' },
  'allamakee-2': { art: 'allamakee-eagle', tier: 'Easy' },
  'allamakee-3': { art: 'allamakee-dairy', tier: 'Normal', frame: true },
  'allamakee-4': { art: 'allamakee-yellow-river', tier: 'Normal', frame: true },
  'allamakee-5': { art: 'allamakee-old-courthouse', tier: 'Normal', frame: true },
  'allamakee-6': { art: 'allamakee-fish-farm-mounds', tier: 'Normal', frame: true },
  'allamakee-7': { art: 'allamakee-fish-days', tier: 'Hard', frame: true },
  'allamakee-8': { art: 'allamakee-mount-hosmer', tier: 'Hard', frame: true },
  'allamakee-9': { art: 'allamakee-black-hawk', tier: 'Super Hard', frame: true },
  'allamakee-10': { art: 'allamakee-effigy', tier: 'Super Hard', frame: true },
  'dubuque-1': { art: 'dubuque-otter', tier: 'Easy' },
  'dubuque-2': { art: 'dubuque-farm-toy', tier: 'Easy' },
  'dubuque-3': { art: 'dubuque-julien-tower', tier: 'Normal', frame: true },
  'dubuque-4': { art: 'dubuque-crystal-cave', tier: 'Normal', frame: true },
  'dubuque-5': { art: 'dubuque-eagle-point', tier: 'Normal', frame: true },
  'dubuque-6': { art: 'dubuque-breitbachs', tier: 'Normal', frame: true },
  'dubuque-7': { art: 'dubuque-shot-tower', tier: 'Hard', frame: true },
  'dubuque-8': { art: 'dubuque-fenelon', tier: 'Hard', frame: true },
  'dubuque-9': { art: 'dubuque-basilica', tier: 'Super Hard', frame: true },
  'dubuque-10': { art: 'dubuque-field-of-dreams', tier: 'Super Hard', frame: true },
};
/** Campaign level keys whose live board comes from an illustration rather than the original scene art. */
export const ILLUSTRATED_LEVEL_KEYS = new Set(Object.keys(ILLUSTRATED).filter((key) => CAMPAIGN_ART[ILLUSTRATED[key].art]));

function illustratedLevel(legacy: Level, art: ArtFile, tier: Tier, stepNumber: number, contour = false, _frame = false): Level {
  const size = art.rows.length;
  const base = preset(tier, legacy.difficulty.seed, undefined, size);
  const { minBlock, maxBlock } = crateRangeForSize(size, tier, legacy.id <= TUTORIAL_LEVELS);
  const outline: OutlineSpec | undefined = contour
    ? { subject: Object.keys(art.legend).join(''), background: '.', char: 'O', color: CONTOUR_COLOR }
    : undefined;
  return {
    ...legacy,
    // Retire artificial uniform purple borders so each stop's unique artwork fills the board naturally.
    ...fromArt(art.rows, art.legend, outline),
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
    const { variant, tier, columns: _tunedColumns, ...queueKnobs } = CAMPAIGN_TUNING[key] ?? {};
    const resolvedTier = tier ?? next.difficulty.tier;
    LEVELS.push({
      ...next,
      difficultyTag: rollingCountyDifficultyTag(stepNumber, resolvedTier),
      campaignLayout: { ...next.campaignLayout, queueVariant: variant },
      difficulty: { ...next.difficulty, ...queueKnobs, tier: resolvedTier },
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
