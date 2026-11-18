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
import americanGothic from './art/american-gothic.json';
import balloonClassic from './art/balloon-classic.json';
import blueRibbonPig from './art/blue-ribbon-pig.json';
import effigyMounds from './art/effigy-mounds.json';
import fieldOfDreams from './art/field-of-dreams.json';
import highTrestle from './art/high-trestle.json';
import pellaTulips from './art/pella-tulips.json';
import stateCapitol from './art/state-capitol.json';
import stateFair from './art/state-fair.json';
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
  if (size < 8 || size > 32) throw new Error(`Pixel art must be 8-32 rows, got ${size}.`);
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
  [
    'ssssssssssssssssssssssss',
    'ssscccssssssssssssyyyyss',
    'sscccccssssssssssyyyyyys',
    'ssscccssssssssssssyyyyss',
    'ssssssssssssssccccssssss',
    'sssssssssssscccccccsssss',
    'ssssssssKKKKKKKKssssssss',
    'sgssssKKKKKKKKKKKKssssgs',
    'gggsKKKKKKKKKKKKKKKKsggg',
    'gggKKKKKKKKKKKKKKKKKKggg',
    'gggscrrrrrrrrrrrrrrcsggg',
    'GggscrrddrrddrrddrrcsggG',
    'GggscrrddrrddrrddrrcsggG',
    'GGgscrrrrrrrrrrrrrrcsgGG',
    'GGGgccccccccccccccccgGGG',
    'GGGGdbbbbbbbbbbbbbbdGGGG',
    'GGGddbbbbBBbbbbBBbbddGGG',
    'GGbbbbbbbbbbbbbbbbbbbbGG',
    'GbbBBbbbbbbbbBBbbbbbbbbG',
    'bbbbbbbbbbbbbbbbbbbbbbbb',
    'bbbbbbBBbbbbbbbbbbBBbbbb',
    'bbbbbbbbbbbbbbbbbbbbbbbb',
    'gggbbbbbbbbbbbbbbbbbbggg',
    'gggggggggggggggggggggggg',
  ],
  {
    s: '#8ad6f7',
    c: '#ffffff',
    y: '#ffd23f',
    K: '#6f7f96',
    r: '#e5483d',
    d: '#2e2433',
    g: '#74c947',
    G: '#2e8b4a',
    b: '#3a7fdc',
    B: '#1f4c9e',
  },
);

const OKOBOJI = fromArt(
  [
    'ssssssssssssssssssssssss',
    'sssssssssssssssssyyyysss',
    'sssscccccsssssssyyyyyyss',
    'sscccccccsssssssyyyyyyss',
    'sssssssssssssssssyyyysss',
    'ssspppksssssssssssssssss',
    'sskkkkkksssssssmssssssss',
    'sksksksk' + 'ssssss' + 'c' + 'm' + 'ssssssss',
    'ksksksksk' + 'ssss' + 'cc' + 'm' + 'ssssssss',
    'ksksksksk' + 'sss' + 'ccc' + 'm' + 'cc' + 'ssssss',
    'kkkkkkkkk' + 'ss' + 'cccc' + 'm' + 'ccc' + 'sssss',
    'ksksksksk' + 's' + 'ccccc' + 'm' + 'cccc' + 'ssss',
    'ksksksksk' + 's' + 'ccccc' + 'm' + 'ccccc' + 'sss',
    'ksksksksk' + 'b' + 'ccccc' + 'm' + 'ccccc' + 'bbb',
    'tttttttttbhhhhhhhhhhhbbb',
    'ttttttttbbbhhhhhhhhhbbbb',
    'tttttttbbbBBBBbbbbBBBbbb',
    'ttttttbbbbbbBBBbbbbbBBBb',
    'tttttbbbbnnnnbbbbbbnnnbb',
    'ttttbbBBBbbbbbBBBbbbbbbb',
    'tttbbbbbnnnnnnbbbbnnnnnn',
    'ttBBBbbbbbbbbBBBbbbbbbbb',
    'gttttttttttttttttttttttg',
    'gggggggggggggggggggggggg',
  ],
  {
    s: '#8fd9fb',
    y: '#ffcd3c',
    c: '#ffffff',
    p: '#ff5d8f',
    k: '#c47a3d',
    m: '#3b2f2f',
    h: '#e8473b',
    t: '#f5d79a',
    b: '#2f86de',
    B: '#1fb5c9',
    n: '#1b4f9c',
    g: '#6cc24a',
  },
  { subject: 'chmkp', background: 'sbBnty', char: 'O', color: '#3a2340' },
  { char: 'F', color: '#b388ff' },
);

const GOLDFINCH = fromArt(
  [
    'ssssssssssssssssssssssss',
    'sssCCCCsssssssssssssssss',
    'ssCCCCCCssssssssssssssss',
    'ssssssssssskkkksssssssss',
    'sssssssssskkkkkyysssssss',
    'ssssssssskkkkyykyyssssss',
    'sssssssssyyyyyyyoossssss',
    'ssssssssyyyyyyyyosssssss',
    'ssssssyyyyyyyyyyssssssss',
    'sssskkkyyyyyyyyyssssssss',
    'ssskkCkkkyyyyyyyysssssss',
    'sskkkCkkkyyyyyyyysssssss',
    'skkkCCkkkyyyyyyyysssssss',
    'kkkkCkkkyyyyyyyyysssssss',
    'kkksskkkkyyyyyyyysssssss',
    'sssssskkkyyyyyysssssssss',
    'sssssssssossossssggsssss',
    'ssssbbbbbbbbbbbbbbgggsss',
    'sgccgssgccgssgccgssgccgs',
    'gGccGggGccGggGccGggGccGg',
    'GgccgGGgccgGGgccgGGgccgG',
    'gGccGggGccGggGccGggGccGg',
    'GGggGGGGggGGGGggGGGGggGG',
    'bbbbbbbbbbbbbbbbbbbbbbbb',
  ],
  {
    s: '#9fe3ff',
    C: '#ffffff',
    k: '#23262f',
    y: '#ffe11f',
    o: '#ff6a1f',
    b: '#a8693a',
    g: '#6fcf4a',
    G: '#2f9a4a',
    c: '#f5a623',
  },
  { subject: 'kyoC', background: 's', char: 'O', color: '#5b3a8c' },
  { char: 'F', color: '#ff7eb6' },
);


/* ---------- difficulty presets (tune per level with the seed / trap count) ---------- */

// Easy still deals a few boxes out of order, so every tap is a (gentle) decision. Untuned defaults; the
// tuner picks the real values per level (see TUNING below).
const easy = (seed: number): Difficulty => ({
  tier: 'Easy', scramble: 2, scrambleRate: 0.25, traps: 1, layerSpan: 1, minBlock: 6, maxBlock: 30, mysteryRate: 0, columns: 5, seed,
});
const normal = (seed: number, traps = 10): Difficulty => ({
  tier: 'Normal', scramble: 4, scrambleRate: 0.4, traps, layerSpan: 2, minBlock: 12, maxBlock: 70, mysteryRate: 0.12, columns: 5, seed,
});
const hard = (seed: number, traps = 18): Difficulty => ({
  tier: 'Hard', scramble: 4, scrambleRate: 0.4, traps, layerSpan: 2, minBlock: 12, maxBlock: 70, mysteryRate: 0.22, columns: 5, seed,
});

export interface ArtFile {
  rows: string[];
  legend: Record<string, string>;
}

// Normal and Hard boards seal inner colors: cut-out silhouettes get a 1-tile dark contour,
// while full-bleed 24x24 landmark paintings get a postcard border frame.
const FRAME_COLOR = '#8e5bd6';
const CONTOUR_COLOR = '#3b243e';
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

const LANDMARKS = {
  roseman: {
    name: 'Roseman Covered Bridge',
    location: 'Winterset',
    county: 'Madison County',
    history:
      'Built in 1883, Roseman is one of Madison County’s six surviving covered bridges. Its red siding and timber roof became a favorite stop for generations of travelers.',
    palette: ROSEMAN.palette,
    board: ROSEMAN.board,
    landmark: 'bridge',
    photo: 'postcards/roseman-bridge.jpg',
    difficulty: normal(101),
  },
  gothic: {
    name: 'American Gothic House',
    location: 'Eldon',
    county: 'Wapello County',
    history:
      "This little farmhouse with its pointed Gothic window inspired Grant Wood's famous 1930 painting American Gothic. Visitors still pose in front of it with a pitchfork.",
    ...board(americanGothic, true),
    photo: 'postcards/american-gothic.jpg',
    difficulty: hard(102),
  },
  pig: {
    name: 'Blue Ribbon Pig',
    location: 'Iowa State Fair',
    county: 'Polk County',
    history:
      'Iowa raises more hogs than any other state. Each summer farm families and young exhibitors show their animals at county fairs, hoping for a blue ribbon.',
    ...board(blueRibbonPig, true),
    photo: 'postcards/blue-ribbon-pig.jpg',
    difficulty: hard(103),
  },
  okoboji: {
    name: 'Arnolds Park & Lake Okoboji',
    location: 'Arnolds Park',
    county: 'Dickinson County',
    history:
      'The Iowa Great Lakes have drawn summer visitors for more than a century. Arnolds Park Amusement Park opened in 1889 on the shore of West Lake Okoboji.',
    palette: OKOBOJI.palette,
    board: OKOBOJI.board,
    landmark: 'lake',
    photo: 'postcards/lake-okoboji.jpg',
    difficulty: hard(22),
  },
  pella: {
    name: 'Tulip Time in Pella',
    location: 'Pella',
    county: 'Marion County',
    history:
      'Pella was founded by Dutch settlers in 1847. Every May, Tulip Time fills the town with hundreds of thousands of tulips, parades and wooden shoes.',
    ...board(pellaTulips, true),
    photo: 'postcards/pella-tulips.jpg',
    difficulty: hard(105),
  },
  capitol: {
    name: 'Iowa State Capitol',
    location: 'Des Moines',
    county: 'Polk County',
    history:
      'Completed in 1886, the Iowa State Capitol is crowned by a dome covered in 23-karat gold leaf. It is the only five-domed capitol in the United States.',
    ...board(stateCapitol, true),
    photo: 'postcards/state-capitol.jpg',
    difficulty: normal(106, 14),
  },
  goldfinch: {
    name: 'Prairie Goldfinch & Tall Corn',
    location: 'Central Iowa',
    county: 'Story County',
    history:
      'The American goldfinch became Iowa’s state bird in 1933. Look for its bright yellow summer plumage above the tall corn that shaped Iowa’s landscape and traditions.',
    palette: GOLDFINCH.palette,
    board: GOLDFINCH.board,
    landmark: 'goldfinch',
    photo: 'postcards/goldfinch-corn.jpg',
    difficulty: hard(22),
  },
  balloon: {
    name: 'National Balloon Classic',
    location: 'Indianola',
    county: 'Warren County',
    history:
      'Since 1970, hot air balloon pilots have gathered in Indianola each summer. At sunset the field glows as dozens of balloons light up together.',
    ...board(balloonClassic, true),
    photo: 'postcards/balloon-classic.jpg',
    difficulty: normal(2108, 6),
  },
  fieldOfDreams: {
    name: 'Field of Dreams',
    location: 'Dyersville',
    county: 'Dubuque County',
    history:
      'The baseball diamond carved from a cornfield for the 1989 movie Field of Dreams still welcomes visitors. Major League Baseball played a game here in 2021.',
    ...board(fieldOfDreams, true),
    photo: 'postcards/field-of-dreams.jpg',
    difficulty: hard(5109),
  },
  highTrestle: {
    name: 'High Trestle Trail Bridge',
    location: 'Madrid',
    county: 'Boone County',
    history:
      'This half-mile bridge stands 13 stories above the Des Moines River. At night, 41 steel frames glow blue, recalling the coal mines that once dotted the valley.',
    ...board(highTrestle, true),
    photo: 'postcards/high-trestle.jpg',
    difficulty: hard(110),
  },
  effigy: {
    name: 'Effigy Mounds',
    location: 'Harpers Ferry',
    county: 'Allamakee County',
    history:
      'Native peoples built more than 200 earthen mounds here, some shaped like bears and birds, above the Mississippi River. Bald eagles soar over the bluffs.',
    ...board(effigyMounds, true),
    photo: 'postcards/effigy-mounds.jpg',
    difficulty: hard(111, 24),
  },
  stateFair: {
    name: 'Iowa State Fair',
    location: 'Des Moines',
    county: 'Polk County',
    history:
      'Over a million people visit the Iowa State Fair each August for rides, food on a stick and the famous Butter Cow, sculpted from 600 pounds of butter.',
    ...board(stateFair, true),
    photo: 'postcards/state-fair.jpg',
    difficulty: hard(8112),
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
type BoardSize = 12 | 14 | 16 | 20;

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

/** The first levels teach the controls: no outline, and they may be won by tapping freely. */
export const TUTORIAL_LEVELS = 3;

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

function preset(tier: Tier, seed: number, traps?: number): Difficulty {
  if (tier === 'Easy') return easy(seed);
  if (tier === 'Normal') return normal(seed, traps ?? 6);
  return hard(seed, traps ?? 12);
}

function hashKey(key: string): number {
  let hash = 2166136261;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0) % 100000;
}

type Step =
  | { picture: PictureId; size: BoardSize; tier: Tier; mirror?: boolean }
  | { landmark: keyof typeof LANDMARKS };

const p = (picture: PictureId, size: BoardSize, tier: Tier, mirror = false): Step => ({ picture, size, tier, mirror });
const finale = (landmark: keyof typeof LANDMARKS): Step => ({ landmark });

/* ---------- the road trip: one chapter per county ---------- */

interface ChapterDef {
  county: string;
  seat: string;
  slug: string;
  steps: Step[];
}

const CHAPTER_DEFS: ChapterDef[] = [
  {
    county: 'Madison County', seat: 'Winterset', slug: 'madison',
    steps: [p('corn', 12, 'Easy'), p('barn', 12, 'Easy'), p('tractor', 14, 'Easy'), p('covered-bridge', 14, 'Easy'), p('rose', 16, 'Easy'), finale('roseman')],
  },
  {
    county: 'Warren County', seat: 'Indianola', slug: 'warren',
    steps: [p('hen', 14, 'Easy'), p('pie', 14, 'Normal'), p('water-tower', 16, 'Normal'), p('cow', 16, 'Normal'), p('pickup', 16, 'Normal'), finale('balloon')],
  },
  {
    county: 'Marion County', seat: 'Knoxville', slug: 'marion',
    steps: [p('tulip', 20, 'Normal'), p('morel', 16, 'Normal'), p('windmill', 16, 'Normal'), p('sheep', 16, 'Normal'), p('bicycle', 20, 'Normal', true), p('strawberry', 16, 'Normal'), finale('pella')],
  },
  {
    county: 'Wapello County', seat: 'Ottumwa', slug: 'wapello',
    steps: [p('pumpkin', 20, 'Normal'), p('pig', 16, 'Normal'), p('maid-rite', 16, 'Normal'), p('wagon', 16, 'Hard'), p('breakfast-pizza', 16, 'Normal'), p('hay-bales', 16, 'Normal'), finale('gothic')],
  },
  {
    county: 'Polk County', seat: 'Des Moines', slug: 'polk',
    steps: [
      p('tenderloin', 16, 'Normal'), p('ribbon', 16, 'Normal'), p('popcorn', 16, 'Normal'), finale('capitol'),
      p('ice-cream', 16, 'Normal'), p('cow', 20, 'Normal', true), finale('pig'),
      p('corn-dog', 20, 'Normal'), p('butter-cow', 20, 'Hard'), finale('stateFair'),
    ],
  },
  {
    county: 'Story County', seat: 'Nevada', slug: 'story',
    steps: [p('wind-turbine', 20, 'Normal'), p('monarch', 16, 'Normal'), p('barn-quilt', 20, 'Normal'), p('tractor', 20, 'Hard', true), p('bicycle', 20, 'Normal'), p('rose', 20, 'Hard'), finale('goldfinch')],
  },
  {
    county: 'Boone County', seat: 'Boone', slug: 'boone',
    steps: [p('train', 16, 'Normal'), p('snowman', 16, 'Normal'), p('eagle', 20, 'Normal'), p('pickup', 20, 'Hard', true), p('water-tower', 20, 'Normal'), p('apple', 20, 'Hard'), finale('highTrestle')],
  },
  {
    county: 'Dickinson County', seat: 'Spirit Lake', slug: 'dickinson',
    steps: [p('walleye', 16, 'Normal'), p('ice-cream', 20, 'Normal'), p('breakfast-pizza', 20, 'Normal', true), p('strawberry', 20, 'Hard'), p('balloon', 20, 'Normal'), p('monarch', 20, 'Hard'), finale('okoboji')],
  },
  {
    county: 'Allamakee County', seat: 'Waukon', slug: 'allamakee',
    steps: [p('eagle', 16, 'Normal', true), p('riverboat', 20, 'Normal'), p('morel', 20, 'Normal', true), p('walleye', 20, 'Hard', true), p('snowman', 20, 'Normal'), p('hay-bales', 20, 'Hard'), finale('effigy')],
  },
  {
    county: 'Dubuque County', seat: 'Dubuque', slug: 'dubuque',
    steps: [p('baseball', 16, 'Normal'), p('riverboat', 20, 'Hard', true), p('barn-quilt', 20, 'Normal', true), p('maid-rite', 20, 'Hard', true), p('wagon', 20, 'Normal', true), p('goldfinch', 20, 'Hard'), finale('fieldOfDreams')],
  },
];

function pictureLevel(def: ChapterDef, step: Extract<Step, { picture: PictureId }>, key: string, levelNumber: number) {
  const picture = PICTURES[step.picture];
  const art = picture.sizes[String(step.size)];
  if (!art) throw new Error(`Picture ${step.picture} has no ${step.size}x${step.size} version.`);
  const rows = step.mirror ? art.rows.map((row) => [...row].reverse().join('')) : art.rows;
  const tuned = TUNING[key];
  const difficulty = preset(step.tier, tuned?.seed ?? hashKey(key), tuned?.traps);
  // Tray width grows with the board: 3 columns on small boards (12-14), 4 on 16, 5 on 20+.
  const columns = step.size <= 14 ? 3 : step.size <= 16 ? 4 : 5;
  // Cut-out silhouettes have fewer total tiles than full squares, so medium blocks (5-20) keep 12-24 boxes in play.
  const minBlock = step.tier === 'Easy' ? 4 : 5;
  const maxBlock = step.size <= 14 ? 14 : step.size <= 16 ? 16 : 20;
  const effectiveTier = tuned?.tier ?? step.tier;
  // Hitched box pairs unlock from Level 14 (Marion County), once players know the basics. Based on the design
  // Campaign mechanic schedule (matches Muse's verified progression):
  //   Lv.8+: Mystery "?" boxes (hidden until tapped)
  //   Lv.12+: Padlocked crates (untappable until another column is played at top row or shuffled)
  //   Lv.14+: Twine-hitched pairs (horizontal & vertical, occupy 2 holding slots together)
  //   Lv.29+: Hidden "?" board pixels (reveal their color when an adjacent pixel clears)
  const mysteryRate = levelNumber < 8 || step.tier === 'Easy' ? 0 : difficulty.mysteryRate;
  const lockedCount = levelNumber < 12 || step.tier === 'Easy' ? 0 : step.tier === 'Normal' ? 1 : 2;
  const hitchPairs = levelNumber < 14 || step.tier === 'Easy' ? 0 : step.tier === 'Normal' ? 1 : 2;
  const hiddenTileRate = levelNumber < 29 || step.tier === 'Easy' ? 0 : step.tier === 'Normal' ? 0.12 : 0.18;
  const built = {
    name: picture.name,
    location: def.seat,
    county: def.county,
    history: picture.fact,
    // HD photo of the subject for the Victory screen (fetched by scripts/picture-photos.txt).
    photo: `postcards/pic-${step.picture}.jpg`,
    // Every silhouette after the tutorial gets its dark outline, which seals the inner colors.
    ...board({ rows, legend: art.legend }, levelNumber > TUTORIAL_LEVELS),
    difficulty: {
      ...difficulty,
      minBlock,
      maxBlock,
      columns,
      mysteryRate,
      lockedCount,
      hitchPairs,
      hiddenTileRate,
      ...tunedKnobs(tuned),
      tier: effectiveTier,
    },
  };
  return tuned?.fill ? withBackground(built) : built;
}

const levels: Level[] = [];
export const CHAPTERS: Chapter[] = CHAPTER_DEFS.map((def, chapterIndex) => {
  const levelIds: number[] = [];
  const postcardIds: number[] = [];
  def.steps.forEach((step, stepIndex) => {
    const id = levels.length + 1;
    const key = `${def.slug}-${stepIndex + 1}`;
    const landmarkTuning = TUNING[key];
    const base =
      'landmark' in step
        ? (() => {
            const lmTier = LANDMARKS[step.landmark].difficulty.tier;
            return {
              ...LANDMARKS[step.landmark],
              county: def.county,
              difficulty: {
                ...LANDMARKS[step.landmark].difficulty,
                mysteryRate: id < 8 || lmTier === 'Easy' ? 0 : LANDMARKS[step.landmark].difficulty.mysteryRate,
                lockedCount: id < 12 || lmTier === 'Easy' ? 0 : lmTier === 'Normal' ? 1 : 2,
                hitchPairs: id >= 14 && lmTier !== 'Easy' ? 2 : 0,
                hiddenTileRate: id < 29 || lmTier === 'Easy' ? 0 : lmTier === 'Normal' ? 0.12 : 0.18,
                ...tunedKnobs(landmarkTuning),
                tier: landmarkTuning?.tier ?? lmTier,
              },
            };
          })()
        : pictureLevel(def, step, key, id);
    const postcard = 'landmark' in step;
    levels.push({ ...base, id, key, chapter: chapterIndex, chapterStep: stepIndex + 1, postcard });
    levelIds.push(id);
    if (postcard) postcardIds.push(id);
  });
  return { index: chapterIndex, county: def.county, seat: def.seat, levelIds, postcardIds };
});

export const LEVELS: Level[] = levels;

/** Turns square pixel art into a board/palette using the same frame and contour rules as campaign levels. */
export function boardFromArt(art: ArtFile, sealed: boolean) {
  return board(art, sealed);
}

/** Campaign difficulty preset for a tier, sized for the board like the Daily Harvest. */
export function presetForBoard(tier: Tier, seed: number, size: number): Difficulty {
  const base = preset(tier, seed, tier === 'Hard' ? 10 : tier === 'Normal' ? 6 : undefined);
  return {
    ...base,
    minBlock: tier === 'Easy' ? 6 : 5,
    maxBlock: size <= 16 ? 16 : size <= 20 ? 20 : 30,
    columns: size <= 16 ? 4 : 5,
    hitchPairs: tier === 'Hard' ? 1 : 0,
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
