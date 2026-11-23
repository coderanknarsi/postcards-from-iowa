/** Single source of truth for the app's umbrella name, active state edition, and store identifiers. */
export const APP_NAME = 'Postcards from the Midwest';
/** Google Play listing title (max 30 characters; 26/30 used). */
export const STORE_TITLE = 'Postcards from the Midwest';
/** Android application ID. Permanent once published to Google Play. */
export const PACKAGE_ID = 'com.postcardsfromthemidwest.game';
export const APP_VERSION = '0.1';
/** Prefix for localStorage keys and the IndexedDB database. */
export const STORAGE_PREFIX = 'postcards-from-the-midwest';
/** Previous storage prefix migrated forward automatically so existing local/dev testers keep their progress. */
export const LEGACY_STORAGE_PREFIX = 'postcards-from-iowa';

/** Default active state edition for the 100-Iowan pilot (zero-screen entry, no geolocation prompt). */
export const DEFAULT_STATE_CODE = 'IA';
export const EDITION_NAME = 'Iowa Edition';

export interface MidwestStateEdition {
  code: string;
  name: string;
  nickname: string;
  status: 'live' | 'coming_soon';
  summary: string;
}

/**
 * Static registry of the 12 Midwest states for the lightweight "Midwest Postcard Rack" sheet.
 * Only Iowa ('IA') is playable during the 100-Iowan pilot; tapping any upcoming state records a
 * local smoke-test vote on device without requiring backend tables or location permissions.
 */
export const MIDWEST_STATES: readonly MidwestStateEdition[] = [
  { code: 'IA', name: 'Iowa', nickname: 'Hawkeye State', status: 'live', summary: 'Chapter 1: 10 Counties · 100 Levels' },
  { code: 'MN', name: 'Minnesota', nickname: 'Land of 10,000 Lakes', status: 'coming_soon', summary: 'North Shore & lake country' },
  { code: 'WI', name: 'Wisconsin', nickname: 'America’s Dairyland', status: 'coming_soon', summary: 'Supper clubs & Door County' },
  { code: 'IL', name: 'Illinois', nickname: 'Prairie State', status: 'coming_soon', summary: 'Route 66 & river bluffs' },
  { code: 'MO', name: 'Missouri', nickname: 'Show-Me State', status: 'coming_soon', summary: 'Ozark hills & river towns' },
  { code: 'NE', name: 'Nebraska', nickname: 'Cornhusker State', status: 'coming_soon', summary: 'Sandhills & Oregon Trail' },
  { code: 'KS', name: 'Kansas', nickname: 'Sunflower State', status: 'coming_soon', summary: 'Flint Hills & prairie skies' },
  { code: 'SD', name: 'South Dakota', nickname: 'Mount Rushmore State', status: 'coming_soon', summary: 'Badlands & Black Hills' },
  { code: 'ND', name: 'North Dakota', nickname: 'Peace Garden State', status: 'coming_soon', summary: 'Painted canyons & plains' },
  { code: 'IN', name: 'Indiana', nickname: 'Hoosier State', status: 'coming_soon', summary: 'Covered bridges & dunes' },
  { code: 'MI', name: 'Michigan', nickname: 'Great Lakes State', status: 'coming_soon', summary: 'Lighthouses & cherry orchards' },
  { code: 'OH', name: 'Ohio', nickname: 'Buckeye State', status: 'coming_soon', summary: 'Amish country & Lake Erie' },
];

/**
 * Global feature flag for third-party local Iowa sponsorships & Neighbor Perks.
 * Keep `false` at launch to hide all third-party sponsor placements and coupon offers
 * while keeping the underlying sponsor code, Admin Console, and quiet Settings contact link intact.
 * Flip to `true` later once local sponsors are onboarded.
 */
export const ENABLE_SPONSORS: boolean = false;

/**
 * Real-money store items (coin packs, Remove Ads, bundles). Keep `false` while prize leaderboards run:
 * Google Play's Real-Money Contests policy bars prizes won using items bought with real money, and coins buy
 * boosters that help earn Pop Cans. Before flipping this on, wire Google Play Billing / StoreKit and make
 * purchased items unable to affect Prize Board standings.
 */
export const ENABLE_REAL_MONEY_PURCHASES: boolean = false;

/**
 * Master switch for non-rewarded forced ads (automatic post-level interstitials + gameplay bottom banner).
 * Automatically bypassed for players with `progress.hasSupporterPass === true`.
 */
export const ENABLE_FORCED_ADS: boolean = true;

/**
 * Shows a dedicated anchored adaptive banner below the booster bar during active puzzle play.
 * Hidden on Home, modal sheets, Rescue, and Victory/Postcard celebration screens to prevent accidental taps.
 */
export const ENABLE_GAMEPLAY_BANNER: boolean = true;

/**
 * Feature flag reserved for the gameplay-neutral "Iowa Clean Water Pass" subscription (RevenueCat).
 * Keep `false` for Closed Test Build 1 until Google Play Console subscription base plans are active.
 */
export const ENABLE_SUPPORTER_PASS: boolean = false;

/** First campaign level eligible for an automatic post-level interstitial (Level 1 stays ad-free for onboarding). */
export const INTERSTITIAL_MIN_LEVEL: number = 2;

/**
 * Automatic post-level interstitial cadence:
 * - `2` = every other level passed (recommended balance for retention & AdMob traffic quality)
 * - `1` = every eligible level passed
 */
export const INTERSTITIAL_EVERY_N_LEVELS: number = 2;

/**
 * Brief pause (ms) between clearing the last tile and launching an automatic interstitial.
 * Follows Google AdMob's official gaming guidance (answer/6201350) so rapid end-of-level taps stop first.
 */
export const INTERSTITIAL_PREP_DELAY_MS = 950;

/**
 * Hosted base URL serving public legal documents (`/privacy.html`, `/terms.html`, `/delete-data.html`, `/app-ads.txt`).
 * Override via `VITE_LEGAL_BASE_URL` when moving to a custom domain.
 */
const rawLegalBase = (
  (import.meta.env?.VITE_LEGAL_BASE_URL as string | undefined)?.trim() ||
  'https://postcards-from-iowa-admin.vercel.app'
).replace(/\/+$/, '');

export const PRIVACY_POLICY_URL = `${rawLegalBase}/privacy.html`;
export const TERMS_URL = `${rawLegalBase}/terms.html`;
export const DELETE_DATA_URL = `${rawLegalBase}/delete-data.html`;

