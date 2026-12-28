// Project G1 — County Research & Photography Selection Configuration
// State-configurable, county-agnostic settings for G1 discovery, verification, scoring, and staging.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..', '..');

export const G1_PIPELINE_VERSION = '1.5.0';
export const VISION_RUBRIC_VERSION = 'g1.5-rubric-v1.1';

// Supported Midwest states (IA active with cached TIGERweb geometry; extensible to neighboring states).
export const STATE_CONFIGS = {
  IA: {
    code: 'IA',
    name: 'Iowa',
    fips: '19',
    tigerwebEndpoint: 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/1',
    countiesGeoJsonPath: path.join(REPO_ROOT, 'data', 'geo', 'ia-counties.geojson'),
    placesJsonPath: path.join(REPO_ROOT, 'scripts', 'iowa-places.json'),
    researchDir: path.join(REPO_ROOT, 'data', 'county-research', 'ia'),
    lonBounds: [-96.7, -90.0],
    latBounds: [40.35, 43.55],
  },
  MN: { code: 'MN', name: 'Minnesota', fips: '27' },
  WI: { code: 'WI', name: 'Wisconsin', fips: '55' },
  IL: { code: 'IL', name: 'Illinois', fips: '17' },
  MO: { code: 'MO', name: 'Missouri', fips: '29' },
  NE: { code: 'NE', name: 'Nebraska', fips: '31' },
  SD: { code: 'SD', name: 'South Dakota', fips: '46' },
  KS: { code: 'KS', name: 'Kansas', fips: '20' },
};

// Actual Postcard / Victory Reveal dimensions from src/commons.mjs, src/share.ts, and src/VictoryReveal.tsx:
// - Stored postcard reveal image: 1280x780 (ratio 1.6410)
// - Exported shareable digital postcard photo box: 1008x576 inside 1080x810 card (ratio 1.7500)
// - Victory side-by-side comparison pane: 1:1 square thumbnail alongside 1:1 pixel-art mosaic
export const POSTCARD_CROP_CONFIG = {
  targetWidth: 1280,
  targetHeight: 780,
  targetAspect: 1280 / 780,
  shareFrameWidth: 1008,
  shareFrameHeight: 576,
  shareFrameAspect: 1008 / 576,
  victoryThumbAspect: 1.0,
  previewOrigMaxDim: 960,
  previewCropWidth: 640,
  previewCropHeight: 390,
};

// Technical quality thresholds (Stage F)
export const TECHNICAL_THRESHOLDS = {
  preferredMinWidth: 1600,
  idealMinWidth: 2400,
  acceptableMinWidth: 1024,
  hardMinCropWidth: 800,
  hardMinCropHeight: 488,
  maxAspectRatio: 3.8,
  minAspectRatio: 0.48,
  minLaplacianSharpness: 3.2,
  strongLaplacianSharpness: 9.5,
  maxOverexposedShare: 0.34,
  maxUnderexposedShare: 0.48,
  nearDuplicateHammingMax: 10,
};

// Vision evaluation scoring thresholds & hard budget limits (Stages G & 12)
export const VISION_CONFIG = {
  primaryModel: 'gemini-2.5-flash',
  fallbackModels: ['gemini-3.8-flash', 'gemini-2.5-pro'],
  apiBase: 'https://generativelanguage.googleapis.com/v1beta/models',
  maxShortlistedEvaluations: 40,
  maxLiveRequestsIncludingRetries: 40,
  roundBudgets: {
    round1DistinctSubjects: 25,
    round2Alternatives: 10,
    round3VarietyAndFinale: 5,
  },
  thresholds: {
    exceptionalFinale: 90,
    strongCampaign: 85,
    acceptableCampaign: 80,
    continueSearching: 70,
  },
  evalOrigMaxDim: 1024,
  evalCropMaxDim: 800,
  requestTimeoutMs: 35_000,
  maxRetriesPerImage: 1,
};

// County-wide collection optimization defaults (Stages H & J)
export const COLLECTION_CONFIG = {
  targetCount: 10,
  minDistinctCategories: 6,
  maxPerCategory: 3,
  maxCountySeatShare: 0.7, // Encourage outer-county representation whenever eligible photos exist
  beamWidth: 24,
};

// Three-Peak Rolling Wave (Stage J) & approved local progressive board-size ladder (generate-level-art.mjs)
export const THREE_PEAK_WAVE = [
  { position: 1, difficulty: 'Easy', role: 'Welcoming, immediately recognizable colorful opener', boardSize: 26 },
  { position: 2, difficulty: 'Normal', role: 'Early curiosity & visual variety', boardSize: 26 },
  { position: 3, difficulty: 'Normal', role: 'Local character & distinct silhouette', boardSize: 28 },
  { position: 4, difficulty: 'Hard', role: 'Visually memorable first difficulty peak', boardSize: 28 },
  { position: 5, difficulty: 'Easy', role: 'Cheerful recovery stop', boardSize: 30 },
  { position: 6, difficulty: 'Normal', role: 'Deeper scenic & cultural variety', boardSize: 30 },
  { position: 7, difficulty: 'Normal', role: 'Distinctive county heritage or nature ramp', boardSize: 32 },
  { position: 8, difficulty: 'Hard', role: 'Strong, distinctive second showcase peak', boardSize: 34 },
  { position: 9, difficulty: 'Normal', role: 'Engaging visual runway into the finale', boardSize: 35 },
  { position: 10, difficulty: 'Super Hard', role: 'County Finale — signature experience, landmark, or event', boardSize: 36 },
];

export const HTTP_USER_AGENT =
  'PostcardsFromTheMidwest-CountyEngine/1.0 (https://postcardsfromthemidwest.com; midwestpostcards@gmail.com)';

export function normalizeCountySlug(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/^[A-Za-z]{2}:/, '')
    .toLowerCase()
    .replace(/\s+county$/i, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getCountyWorkingDir(stateCode, countySlug, customRoot = null) {
  const st = String(stateCode || 'IA').toLowerCase();
  const slug = normalizeCountySlug(countySlug);
  const base = customRoot
    ? path.resolve(customRoot)
    : path.join(REPO_ROOT, 'reports', 'county-generation', st, slug);
  return {
    root: base,
    previewsDir: path.join(base, 'previews'),
    cacheDir: path.join(base, 'cache'),
    providerCacheDir: path.join(base, 'cache', 'providers'),
    imageCacheDir: path.join(base, 'cache', 'images'),
    visionCacheDir: path.join(base, 'cache', 'vision'),
    files: {
      research: path.join(base, 'county-research.json'),
      subjects: path.join(base, 'subjects.json'),
      candidates: path.join(base, 'photo-candidates.json'),
      verified: path.join(base, 'verified-candidates.json'),
      rejected: path.join(base, 'rejected-candidates.json'),
      scores: path.join(base, 'photography-scores.json'),
      selected: path.join(base, 'selected-photographs.json'),
      decisions: path.join(base, 'review-decisions.json'),
      requestsMd: path.join(base, 'photography-requests.md'),
      reviewHtml: path.join(base, 'county-review.html'),
      portableHtml: path.join(base, 'county-review-portable.html'),
      g15ContactSheet: path.join(base, 'g15-contact-sheet.jpg'),
      g1BaselineSnapshot: path.join(base, 'g1-baseline-snapshot.json'),
      summaryMd: path.join(base, 'generation-summary.md'),
      checkpoint: path.join(base, 'cache', 'checkpoint.json'),
      visionLedger: path.join(base, 'cache', 'vision-ledger.json'),
    },
  };
}

/**
 * Safely reads an environment variable from process.env, .env.local, or .env.
 * NEVER logs or prints secret values.
 */
export function readEnvSecret(varName, searchDir = REPO_ROOT) {
  const direct = process.env[varName];
  if (direct && String(direct).trim()) {
    return { present: true, source: 'process.env', value: String(direct).trim() };
  }
  for (const fileName of ['.env.local', '.env']) {
    const filePath = path.join(searchDir, fileName);
    if (!fs.existsSync(filePath)) continue;
    const content = fs.readFileSync(filePath, 'utf8');
    const regex = new RegExp(`^${varName}=(.*)$`, 'm');
    const match = content.match(regex);
    if (match?.[1]) {
      const cleaned = match[1].trim().replace(/^['"]|['"]$/g, '');
      if (cleaned) {
        return { present: true, source: fileName, value: cleaned };
      }
    }
  }
  return { present: false, source: null, value: '' };
}

export function parseCliArgs(argv = process.argv.slice(2)) {
  const opts = {
    state: 'IA',
    county: '',
    resume: false,
    noVision: false,
    offline: false,
    maxVision: VISION_CONFIG.maxShortlistedEvaluations,
    outDir: null,
    importDecisions: null,
    importScores: null,
    refreshProviders: [],
    setDecisions: [],
    reconsider: [],
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--state' && argv[i + 1]) {
      opts.state = argv[++i].trim().toUpperCase();
    } else if (arg.startsWith('--state=')) {
      opts.state = arg.slice('--state='.length).trim().toUpperCase();
    } else if (arg === '--county' && argv[i + 1]) {
      opts.county = argv[++i].trim();
    } else if (arg.startsWith('--county=')) {
      opts.county = arg.slice('--county='.length).trim();
    } else if (arg === '--resume') {
      opts.resume = true;
    } else if (arg === '--no-vision') {
      opts.noVision = true;
    } else if (arg === '--offline') {
      opts.offline = true;
    } else if (arg === '--max-vision' && argv[i + 1]) {
      opts.maxVision = Math.max(0, Math.min(40, Number(argv[++i]) || 0));
    } else if (arg.startsWith('--max-vision=')) {
      opts.maxVision = Math.max(0, Math.min(40, Number(arg.slice('--max-vision='.length)) || 0));
    } else if (arg === '--out-dir' && argv[i + 1]) {
      opts.outDir = argv[++i];
    } else if (arg === '--import' && argv[i + 1]) {
      opts.importDecisions = argv[++i];
    } else if (arg === '--import-scores' && argv[i + 1]) {
      opts.importScores = argv[++i];
    } else if (arg.startsWith('--import-scores=')) {
      opts.importScores = arg.slice('--import-scores='.length);
    } else if (arg === '--refresh-providers' && argv[i + 1]) {
      opts.refreshProviders.push(...argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg.startsWith('--refresh-providers=')) {
      opts.refreshProviders.push(...arg.slice('--refresh-providers='.length).split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg === '--set' && argv[i + 1]) {
      opts.setDecisions.push(argv[++i]);
    } else if (arg === '--reconsider' && argv[i + 1]) {
      opts.reconsider.push(argv[++i]);
    }
  }
  return opts;
}
