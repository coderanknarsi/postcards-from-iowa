/*
 * Upgraded County Completion Celebration — Level-10 Finale (Gameplay Project 10).
 *
 * Rendered seamlessly inside VictoryReveal when a player finishes the final stop of a county
 * (never interrupted by a forced interstitial per Project 1's locked ad rules).
 *
 * Includes:
 * - Dressed-up Raccoon Companion celebrating the milestone
 * - Animated Bronze / Silver / Gold County Stamp rotating & landing into the Iowa Passport
 * - All discovered county postcards displayed together
 * - Total county stars, next mastery goal (if not Gold), and existing county reward pills
 * - Approved neighbor community photos from that county (or warm invite if none yet)
 * - Optional local Neighbor Perk hook strictly obeying ad-density rules (collapses cleanly when none exist)
 * - Next County preview
 * - Clean shareable county completion graphic with ZERO third-party sponsor branding
 */
import { useMemo, useState } from 'react';
import {
  Camera,
  ChevronRight,
  Compass,
  Gift,
  MapPin,
  Share2,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  trackCommunityCountyGalleryOpened,
  trackCommunityPhotoPromptTapped,
} from './analytics';
import { ENABLE_SPONSORS } from './brand';
import {
  formatCommunityPostcardCredit,
  sanitizePostcardCounty,
} from './postcardAttribution';
import {
  normalizeCommunityCountyKey,
  type CommunityPhoto,
} from './communityPhotos';
import { dismissCommunityPrompt } from './communityPrompts';
import { CountyStampArtwork } from './CountyStampArtwork';
import {
  computeMasteryTier,
  formatCountyCompletionDate,
  getCountyStamp,
  masteryTierLabel,
  silverStarThresholdForMaxStars,
} from './countyStamps';
import { DieselCan } from './diesel';
import { LEVELS, type Chapter } from './game';
import { photoUrl } from './Postcard';
import { PopCan } from './PopCan';
import {
  COUNTY_BONUS_COINS,
  COUNTY_BONUS_DIESEL,
  levelStars,
  type Progress,
} from './progress';
import { RaccoonCompanion } from './RaccoonCompanion';
import type { RaccoonWardrobeLoadout } from './raccoonWardrobe';
import { shareCountyCompletionGraphic } from './share';
import { isOfferActiveForDiscovery } from './hometownHubModel';
import {
  normalizeCountyName,
  type LiveSponsorBundle,
  type SponsorOffer,
} from './sponsors';

function resolveLocalCountyPerk(
  bundle: LiveSponsorBundle | null | undefined,
  countyName: string,
  hasPresentingSponsorOnScreen: boolean,
): SponsorOffer | null {
  if (!ENABLE_SPONSORS || !bundle || hasPresentingSponsorOnScreen) return null;
  const target = normalizeCountyName(countyName);
  if (!target) return null;
  const match = bundle.offers.find((offer) => {
    if (!isOfferActiveForDiscovery(offer)) return false;
    const primary = normalizeCountyName(offer.primaryCounty ?? offer.unlockCounty ?? '');
    if (primary && primary === target) return true;
    return (offer.serviceCounties ?? []).some((c) => normalizeCountyName(c) === target);
  });
  return match ?? null;
}

export interface CountyFinaleCelebrationProps {
  chapter: Chapter;
  nextChapter: Chapter | null;
  progress: Progress;
  completedAtIso?: string | null;
  countyNeighbors: CommunityPhoto[];
  sponsorBundle: LiveSponsorBundle;
  hasPresentingSponsorOnScreen: boolean;
  wardrobe?: RaccoonWardrobeLoadout | null;
  inviteCode?: string | null;
  onOpenCountyGallery: (county: string) => void;
  onOpenSubmitPhoto: (county: string | undefined, context: string) => void;
  onOpenLocalPerk?: (county: string) => void;
  onTap: () => void;
}

export function CountyFinaleCelebration({
  chapter,
  nextChapter,
  progress,
  completedAtIso,
  countyNeighbors,
  sponsorBundle,
  hasPresentingSponsorOnScreen,
  wardrobe,
  inviteCode,
  onOpenCountyGallery,
  onOpenSubmitPhoto,
  onOpenLocalPerk,
  onTap,
}: CountyFinaleCelebrationProps) {
  const [sharing, setSharing] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const safeCounty = sanitizePostcardCounty(chapter.county, 'Iowa');
  const shortCountyName = safeCounty.replace(/\s+County$/i, '').trim() || safeCounty;
  const stamp = useMemo(() => getCountyStamp(chapter.county), [chapter.county]);
  const nextStamp = useMemo(
    () => (nextChapter ? getCountyStamp(nextChapter.county) : null),
    [nextChapter],
  );

  const countyLevels = useMemo(
    () =>
      chapter.levelIds
        .map((id) => LEVELS.find((l) => l.id === id))
        .filter((l): l is (typeof LEVELS)[number] => Boolean(l)),
    [chapter.levelIds],
  );

  const countyPostcards = useMemo(
    () =>
      countyLevels
        .filter((l) => chapter.postcardIds.includes(l.id))
        .map((lvl) => ({
          level: lvl,
          src: photoUrl(lvl),
          stars: levelStars(progress, lvl),
        })),
    [countyLevels, chapter.postcardIds, progress],
  );

  const totalLevels = chapter.levelIds.length;
  const maxStars = totalLevels * 3;
  const starsEarned = countyLevels.reduce(
    (sum, lvl) => sum + Math.max(2, levelStars(progress, lvl)),
    0,
  );
  const masteryTier = computeMasteryTier(totalLevels, totalLevels, starsEarned);
  const silverThreshold = silverStarThresholdForMaxStars(maxStars);
  const completionDateLabel = formatCountyCompletionDate(true, completedAtIso) ?? 'Completed';

  const nextMasteryHint =
    masteryTier === 'gold'
      ? 'Perfect Gold County Mastery!'
      : masteryTier === 'silver'
        ? `${maxStars - starsEarned} more ★ to upgrade to Gold Stamp`
        : `${Math.max(1, silverThreshold - starsEarned)} more ★ for Silver Stamp`;

  // Strictly obeys ad-density rules: collapses cleanly to null if no local perk exists or screen already has a presenting sponsor.
  const localPerk = useMemo(
    () => resolveLocalCountyPerk(sponsorBundle, chapter.county, hasPresentingSponsorOnScreen),
    [sponsorBundle, chapter.county, hasPresentingSponsorOnScreen],
  );

  const handleShareCountyGraphic = async (event: React.MouseEvent) => {
    event.stopPropagation();
    if (sharing) return;
    onTap();
    setSharing(true);
    setShareNote(null);
    try {
      const res = await shareCountyCompletionGraphic({
        county: safeCounty,
        seat: chapter.seat,
        masteryTier,
        starsEarned,
        maxStars,
        completionDateLabel,
        postcardPhotoUrls: countyPostcards
          .map((p) => p.src)
          .filter((u): u is string => Boolean(u)),
        inviteCode,
      });
      if (res.outcome === 'shared' || res.outcome === 'copied') {
        setShareNote(res.mode === 'image' ? 'Saved Graphic!' : 'Copied!');
        window.setTimeout(() => setShareNote(null), 2400);
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="county-finale-showcase" aria-label={`${safeCounty} Complete Celebration`}>
      {/* Top Celebration Banner with Dressed-Up Raccoon & Animated Landing Stamp */}
      <div className="cf-hero-row">
        <div className="cf-raccoon-wrap" aria-hidden="true">
          <RaccoonCompanion
            variant="portrait"
            mood="celebrate"
            wardrobe={wardrobe}
            hasSupporterPass={progress.hasSupporterPass}
            size={84}
          />
        </div>
        <div className="cf-headline-col">
          <span className="cf-eyebrow">
            <Sparkles size={11} /> COUNTY FINALE STAMPED
          </span>
          <h4 className="cf-title">{safeCounty} Complete!</h4>
          <p className="cf-stars-summary">
            <Star size={13} fill="currentColor" />{' '}
            <b>
              {starsEarned}/{maxStars} ★
            </b>{' '}
            · {masteryTierLabel(masteryTier)}
          </p>
          <span className="cf-mastery-hint">{nextMasteryHint}</span>
        </div>
        {stamp && (
          <div className="cf-stamp-landing-slot" aria-label={`Earned ${masteryTierLabel(masteryTier)}`}>
            <CountyStampArtwork
              stamp={stamp}
              masteryTier={masteryTier}
              visited
              size={84}
              animateLand
            />
          </div>
        )}
      </div>

      {/* Discovered County Postcards Gallery */}
      {countyPostcards.length > 0 && (
        <div className="cf-postcards-strip" aria-label={`Discovered postcards in ${safeCounty}`}>
          <span className="cf-sub-label">County Postcards Collected</span>
          <div className="cf-postcards-row">
            {countyPostcards.map(({ level, src, stars }) => (
              <div key={level.id} className="cf-postcard-mini">
                {src ? (
                  <img src={src} alt={level.name} className="cf-postcard-img" />
                ) : (
                  <div className="cf-postcard-fallback">{level.name}</div>
                )}
                <b>{level.name}</b>
                <small>{'★'.repeat(stars)}</small>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Existing County Completion Bonus Pills */}
      <div className="county-bonus-card" aria-label="County completion bonus">
        <span className="county-bonus-label">County Complete Reward</span>
        <div className="county-bonus-items">
          <span className="county-bonus-pill">
            <span className="coin-dot" /> +{COUNTY_BONUS_COINS} Coins
          </span>
          <span className="county-bonus-pill county-bonus-diesel">
            <DieselCan count={`+${COUNTY_BONUS_DIESEL}`} size={16} /> +{COUNTY_BONUS_DIESEL} Sweet Corn
          </span>
          <span className="county-bonus-pill">
            <PopCan size={14} /> +300 Pop Cans
          </span>
        </div>
      </div>

      {/* Approved Neighbor Photos from This County */}
      <div className="county-complete-neighbors">
        {countyNeighbors.length > 0 ? (
          <>
            <p className="county-complete-neighbors-title">
              Real neighbor postcards from <b>{safeCounty}</b>
            </p>
            <div className="county-complete-thumbs">
              {countyNeighbors.slice(0, 3).map((item) => (
                <div key={item.id} className="county-complete-thumb-card">
                  <span
                    className="county-complete-thumb-img"
                    style={{ backgroundImage: `url(${item.photo})` }}
                  />
                  <b>{item.title}</b>
                  <small>{formatCommunityPostcardCredit(item.credit).label}</small>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="county-complete-explore-btn"
              onClick={(event) => {
                event.stopPropagation();
                onTap();
                trackCommunityCountyGalleryOpened({
                  county: chapter.county,
                  photo_count: countyNeighbors.length,
                  source: 'county_complete',
                });
                onOpenCountyGallery(chapter.county);
              }}
            >
              <MapPin size={14} /> Explore {shortCountyName} Postcards
            </button>
          </>
        ) : (
          <>
            <p className="county-complete-neighbors-empty">
              No neighbor postcards from <b>{safeCounty}</b> yet — be the first to put it on the map!
            </p>
            <button
              type="button"
              className="county-complete-add-btn"
              onClick={(event) => {
                event.stopPropagation();
                onTap();
                trackCommunityPhotoPromptTapped({
                  moment: 'county_complete',
                  county: chapter.county,
                });
                dismissCommunityPrompt('county_complete', normalizeCommunityCountyKey(chapter.county));
                onOpenSubmitPhoto(
                  chapter.county,
                  `You just finished ${safeCounty}! Be the first to put it on the Iowa map.`,
                );
              }}
            >
              <Camera size={14} /> + Add {shortCountyName} Photo
            </button>
          </>
        )}
      </div>

      {/* Optional Local Neighbor Perk Hook (collapses cleanly when none exist or presenting sponsor active) */}
      {localPerk && (
        <button
          type="button"
          className="cf-local-perk-hook"
          onClick={(event) => {
            event.stopPropagation();
            onTap();
            onOpenLocalPerk?.(chapter.county);
          }}
        >
          <span className="cf-perk-icon" aria-hidden="true">
            <Gift size={15} />
          </span>
          <span className="cf-perk-copy">
            <b>Local Neighbor Perk in {shortCountyName}</b>
            <small>
              {localPerk.sponsorName}: {localPerk.title}
            </small>
          </span>
          <ChevronRight size={15} />
        </button>
      )}

      {/* Next County Preview & Clean Sponsor-Free Share Graphic CTA */}
      <div className="cf-bottom-row">
        {nextChapter && (
          <div className="cf-next-county-preview">
            {nextStamp ? (
              <CountyStampArtwork stamp={nextStamp} masteryTier="none" visited={false} size={46} />
            ) : (
              <Compass size={18} />
            )}
            <div>
              <span>UP NEXT ON YOUR ROAD TRIP</span>
              <b>{nextChapter.county}</b>
              <small>County Seat: {nextChapter.seat}</small>
            </div>
          </div>
        )}

        <button
          type="button"
          className="cf-share-btn"
          disabled={sharing}
          onClick={(e) => void handleShareCountyGraphic(e)}
        >
          <Share2 size={14} />
          <span>{shareNote ?? (sharing ? 'Preparing…' : 'Share County Stamp')}</span>
        </button>
      </div>
    </div>
  );
}
