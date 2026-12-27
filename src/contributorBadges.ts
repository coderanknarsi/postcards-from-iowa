/*
 * Noncompetitive Community Contributor Badges.
 *
 * Pure community recognition — grants ZERO Pop Cans, ZERO Prize Board advantages, and ZERO
 * competitive leaderboard bonuses. Computed from a neighbor's approved & featured postcards.
 */
import { STORAGE_PREFIX } from './brand';
import type { CommunityPhoto } from './communityPhotos';
import { normalizeCommunityCountyKey } from './communityPhotos';
import type { FeaturedPuzzle } from './featured';
import { isOfficialCredit } from './postcardAttribution';
import type { PhotoSubmission } from './submissions';

export const CONTRIBUTOR_BADGES_STORAGE_KEY = `${STORAGE_PREFIX}:contributor-badges:v1`;

export type ContributorBadgeId =
  | 'first_postcard'
  | 'local_storyteller'
  | 'iowa_explorer'
  | 'featured_neighbor'
  | 'iowa_ambassador';

export interface ContributorBadgeDef {
  id: ContributorBadgeId;
  title: string;
  shortLabel: string;
  icon: string;
  description: string;
  target: number;
  tier: number;
}

export interface ContributorBadgeProgress extends ContributorBadgeDef {
  current: number;
  earned: boolean;
  progressFraction: number;
}

export interface ContributorStats {
  approvedCount: number;
  uniqueCounties: number;
  featuredCount: number;
}

export const CONTRIBUTOR_BADGES: readonly ContributorBadgeDef[] = [
  {
    id: 'first_postcard',
    title: 'First Postcard',
    shortLabel: 'First Postcard',
    icon: '📮',
    description: '1 approved Iowa postcard shared with neighbors',
    target: 1,
    tier: 1,
  },
  {
    id: 'local_storyteller',
    title: 'Local Storyteller',
    shortLabel: 'Storyteller',
    icon: '📖',
    description: '5 approved postcards in the scrapbook',
    target: 5,
    tier: 2,
  },
  {
    id: 'iowa_explorer',
    title: 'Iowa Explorer',
    shortLabel: 'Iowa Explorer',
    icon: '🗺️',
    description: 'Approved postcards from 10 different Iowa counties',
    target: 10,
    tier: 3,
  },
  {
    id: 'featured_neighbor',
    title: 'Featured Neighbor',
    shortLabel: 'Featured Neighbor',
    icon: '🏅',
    description: '1+ photo spotlighted as the Weekly Neighbor Puzzle',
    target: 1,
    tier: 4,
  },
  {
    id: 'iowa_ambassador',
    title: 'Iowa Ambassador',
    shortLabel: 'Iowa Ambassador',
    icon: '🌻',
    description: '25 approved postcards celebrating Iowa',
    target: 25,
    tier: 5,
  },
];

export function computeContributorStatsFromSubmissions(submissions: PhotoSubmission[]): ContributorStats {
  const approved = submissions.filter(
    (s) => s.status === 'approved' || Boolean(s.galleryPublished) || Boolean(s.featuredOn),
  );
  const counties = new Set<string>();
  let featuredCount = 0;
  for (const item of approved) {
    const key = normalizeCommunityCountyKey(item.county);
    if (key) counties.add(key);
    if (item.featuredOn) featuredCount += 1;
  }
  return {
    approvedCount: approved.length,
    uniqueCounties: counties.size,
    featuredCount,
  };
}

export function evaluateContributorBadges(stats: ContributorStats): ContributorBadgeProgress[] {
  return CONTRIBUTOR_BADGES.map((def) => {
    let current = 0;
    if (def.id === 'first_postcard' || def.id === 'local_storyteller' || def.id === 'iowa_ambassador') {
      current = stats.approvedCount;
    } else if (def.id === 'iowa_explorer') {
      current = stats.uniqueCounties;
    } else if (def.id === 'featured_neighbor') {
      current = stats.featuredCount;
    }
    const earned = current >= def.target;
    return {
      ...def,
      current,
      earned,
      progressFraction: Math.min(1, Math.max(0, current / Math.max(1, def.target))),
    };
  });
}

/**
 * Returns true if a badge should be displayed on in-game postcard fronts/backs.
 * `First Postcard` is kept in Profile only; higher-tier badges appear on postcards.
 */
export function isPostcardDisplayBadge(badge: ContributorBadgeDef | null | undefined): badge is ContributorBadgeDef {
  return Boolean(badge && badge.id !== 'first_postcard');
}

/** Returns the highest earned badge (ordered by tier: Ambassador > Featured > Explorer > Storyteller > First Postcard). */
export function highestEarnedBadge(stats: ContributorStats): ContributorBadgeDef | null {
  const evaluated = evaluateContributorBadges(stats).filter((b) => b.earned);
  if (evaluated.length === 0) return null;
  evaluated.sort((a, b) => b.tier - a.tier);
  return evaluated[0];
}

/**
 * Computes the highest earned contributor badge eligible for display on in-game postcards
 * using opaque `authorKey` (or sanitized public `credit` fallback on legacy rows).
 * Hides `First Postcard` (Profile-only) and returns `null` for seeded/official credits.
 */
export function highestBadgeForPublicAuthor(
  authorKey: string | undefined,
  credit: string | undefined,
  communityPhotos: CommunityPhoto[],
  featuredPuzzles: FeaturedPuzzle[],
): ContributorBadgeDef | null {
  const cleanKey = (authorKey ?? '').trim();
  const cleanCredit = (credit ?? '').trim().toLowerCase();
  if (!cleanKey && !cleanCredit) return null;
  // Strictly reserve Featured Neighbor & community contributor badges for real community contributors.
  if (isOfficialCredit(credit)) {
    return null;
  }

  const matches = (itemKey?: string, itemCredit?: string): boolean => {
    if (cleanKey && itemKey) return itemKey === cleanKey;
    return Boolean(cleanCredit && (itemCredit ?? '').trim().toLowerCase() === cleanCredit);
  };

  const seenSubmissions = new Set<string>();
  const counties = new Set<string>();
  let approvedCount = 0;
  let featuredCount = 0;

  for (const photo of communityPhotos) {
    if (!matches(photo.authorKey, photo.credit)) continue;
    const dedupeKey = photo.submissionId || photo.id;
    if (seenSubmissions.has(dedupeKey)) continue;
    seenSubmissions.add(dedupeKey);
    approvedCount += 1;
    const c = normalizeCommunityCountyKey(photo.county);
    if (c) counties.add(c);
  }

  for (const puzzle of featuredPuzzles) {
    if (puzzle.sponsorId || puzzle.sponsorName) continue;
    if (!matches(puzzle.authorKey, puzzle.credit)) continue;
    featuredCount += 1;
    const dedupeKey = puzzle.submissionId || `featured-${puzzle.day}`;
    if (!seenSubmissions.has(dedupeKey)) {
      seenSubmissions.add(dedupeKey);
      approvedCount += 1;
      const c = normalizeCommunityCountyKey(puzzle.county);
      if (c) counties.add(c);
    }
  }

  const top = highestEarnedBadge({
    approvedCount,
    uniqueCounties: counties.size,
    featuredCount,
  });
  return isPostcardDisplayBadge(top) ? top : null;
}

function readSeenBadgeIds(): ContributorBadgeId[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CONTRIBUTOR_BADGES_STORAGE_KEY) ?? '[]');
    return Array.isArray(raw) ? (raw as ContributorBadgeId[]) : [];
  } catch {
    return [];
  }
}

function writeSeenBadgeIds(ids: ContributorBadgeId[]): void {
  try {
    localStorage.setItem(CONTRIBUTOR_BADGES_STORAGE_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // Ignore storage errors.
  }
}

/**
 * Checks whether any contributor badges were newly earned since last check,
 * marks them seen, and returns the newly earned badge definitions for a celebration toast.
 */
export function consumeNewlyEarnedBadges(stats: ContributorStats): ContributorBadgeDef[] {
  const earned = evaluateContributorBadges(stats).filter((b) => b.earned);
  if (earned.length === 0) return [];
  const seen = new Set(readSeenBadgeIds());
  const newlyEarned = earned.filter((b) => !seen.has(b.id));
  if (newlyEarned.length > 0) {
    writeSeenBadgeIds([...seen, ...newlyEarned.map((b) => b.id)]);
  }
  return newlyEarned;
}
