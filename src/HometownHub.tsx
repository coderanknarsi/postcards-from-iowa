/*
 * Permanent Hometown Hub ("Greetings from [County]"):
 * A lasting local destination players can return to before, during, or long after completing
 * their county or all 99 Iowa counties — with zero GPS permissions and zero Pop Can perks.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bookmark,
  Camera,
  Check,
  ChevronRight,
  Compass,
  Home as HomeIcon,
  MapPin,
  Play,
  Sparkles,
  Star,
  Ticket,
  WifiOff,
  X,
} from 'lucide-react';
import {
  trackCommunityHomeCountySet,
  trackCommunityPhotoPromptTapped,
  trackCommunityPostcardViewed,
} from './analytics';
import { ENABLE_SPONSORS } from './brand';
import type { CommunityPhoto } from './communityPhotos';
import { highestBadgeForPublicAuthor } from './contributorBadges';
import {
  findIowaCounty,
  IOWA_COUNTY_REGIONS,
  type CountyRegionRecord,
} from './countyRegions';
import type { FeaturedPuzzle } from './featured';
import type { Chapter } from './game';
import {
  buildWhatsNewNearHome,
  computeHometownProgress,
  formatBorderingCountiesSummary,
  getHometownLastSeen,
  markHometownHubSeen,
  MIN_LOCAL_PERKS,
  MIN_LOCAL_POSTCARDS,
  RECENT_POSTCARD_WINDOW_DAYS,
  resolveHometownPerks,
  resolveHometownPostcards,
  resolveHometownPresentingSponsor,
  type DiscoveredPerkItem,
  type WhatsNewItem,
} from './hometownHubModel';
import { resolvedThanksCount } from './neighborThanks';
import { NeighborPostcardCard } from './Postcard';
import { favoritePostcardIds } from './postcardFavorites';
import type { Progress } from './progress';
import { SponsorLockup } from './SponsorLockup';
import type { LiveSponsorBundle } from './sponsors';

function formatRelativeDay(iso: string, nowMs: number): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffDays = Math.max(0, Math.floor((nowMs - ts) / 86_400_000));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  const weeks = Math.floor(diffDays / 7);
  return weeks === 1 ? '1 wk ago' : `${weeks} wks ago`;
}

export function HometownHub({
  homeCounty,
  progress,
  communityPhotos,
  featured,
  sponsorBundle,
  inviteCode,
  onSetHomeCounty,
  onShareForCounty,
  onOpenCountyGallery,
  onOpenNearbyPerks,
  onExploreIowaMap,
  onPlayChapter,
  onReplayFeatured,
  onViewAuthor,
  onTap,
  onClose,
}: {
  homeCounty: string | null;
  progress: Progress;
  communityPhotos: CommunityPhoto[];
  featured: FeaturedPuzzle[];
  sponsorBundle: LiveSponsorBundle;
  inviteCode?: string | null;
  onSetHomeCounty: (county: string | null) => void;
  onShareForCounty: (county: string, context?: string) => void;
  onOpenCountyGallery: (county: string, chapter?: Chapter) => void;
  onOpenNearbyPerks: (county: string) => void;
  onExploreIowaMap: () => void;
  onPlayChapter?: (chapter: Chapter) => void;
  onReplayFeatured?: (puzzle: FeaturedPuzzle) => void;
  onViewAuthor?: (authorKey: string | undefined, credit: string) => void;
  onTap: () => void;
  onClose: () => void;
}) {
  const homeRec: CountyRegionRecord | null = useMemo(() => findIowaCounty(homeCounty), [homeCounty]);
  const [editingCounty, setEditingCounty] = useState(false);
  const [pickerValue, setPickerValue] = useState(() => homeRec?.label ?? '');
  const [countySearch, setCountySearch] = useState('');
  const [inspectingPhoto, setInspectingPhoto] = useState<CommunityPhoto | null>(null);
  const [isOffline, setIsOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false,
  );
  const nowMs = useMemo(() => Date.now(), [homeRec?.id, communityPhotos.length, sponsorBundle.offers.length]);

  // Capture per-county lastSeen BEFORE marking seen on hub open so "New" badges stay accurate during this visit.
  const previousLastSeenRef = useRef<{ countyId: string; stamp: string | null }>({
    countyId: '',
    stamp: null,
  });
  if (homeRec && previousLastSeenRef.current.countyId !== homeRec.id) {
    previousLastSeenRef.current = {
      countyId: homeRec.id,
      stamp: getHometownLastSeen(homeRec),
    };
  }

  useEffect(() => {
    if (!homeRec) return;
    markHometownHubSeen(homeRec, Date.now());
  }, [homeRec?.id]);

  useEffect(() => {
    setPickerValue(homeRec?.label ?? '');
  }, [homeRec?.label]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const filteredCounties = useMemo(() => {
    const q = countySearch.trim().toLowerCase();
    if (!q) return IOWA_COUNTY_REGIONS;
    return IOWA_COUNTY_REGIONS.filter(
      (c) => c.name.toLowerCase().includes(q) || c.seat.toLowerCase().includes(q),
    );
  }, [countySearch]);

  const postcardsRes = useMemo(
    () => (homeRec ? resolveHometownPostcards(communityPhotos, homeRec, MIN_LOCAL_POSTCARDS) : null),
    [communityPhotos, homeRec],
  );

  const perksRes = useMemo(
    () =>
      homeRec
        ? resolveHometownPerks(sponsorBundle, homeRec, { nowMs, minLocalPerks: MIN_LOCAL_PERKS })
        : null,
    [sponsorBundle, homeRec, nowMs],
  );

  const presentingSponsor = useMemo(
    () => (homeRec && ENABLE_SPONSORS ? resolveHometownPresentingSponsor(sponsorBundle, homeRec, nowMs) : null),
    [sponsorBundle, homeRec, nowMs],
  );

  const progressSummary = useMemo(
    () => (homeRec ? computeHometownProgress(progress, communityPhotos, featured, homeRec) : null),
    [progress, communityPhotos, featured, homeRec],
  );

  const whatsNew = useMemo(
    () =>
      homeRec
        ? buildWhatsNewNearHome({
            homeCounty: homeRec,
            communityPhotos,
            featured,
            bundle: {
              offers: sponsorBundle.offers,
              sponsorships: ENABLE_SPONSORS ? sponsorBundle.sponsorships : [],
              roster: ENABLE_SPONSORS ? sponsorBundle.roster : [],
            },
            lastSeenIso: previousLastSeenRef.current.stamp,
            nowMs,
            windowDays: RECENT_POSTCARD_WINDOW_DAYS,
          })
        : [],
    [homeRec, communityPhotos, featured, sponsorBundle, nowMs],
  );

  const favIds = useMemo(() => new Set(favoritePostcardIds()), [inspectingPhoto]);
  const borderingSummary = useMemo(
    () => (homeRec ? formatBorderingCountiesSummary(homeRec) : ''),
    [homeRec],
  );

  const commitCountySelection = (countyLabel: string | null) => {
    onTap();
    onSetHomeCounty(countyLabel);
    if (countyLabel) {
      trackCommunityHomeCountySet({ county: countyLabel });
    }
    setEditingCounty(false);
    setCountySearch('');
  };

  const handleWhatsNewTap = (item: WhatsNewItem) => {
    onTap();
    if (item.kind === 'postcard' && item.photo) {
      trackCommunityPostcardViewed({
        source: 'hometown_hub',
        county: item.photo.county,
        postcard_id: item.photo.id,
      });
      setInspectingPhoto(item.photo);
    } else if (item.kind === 'weekly_puzzle' && item.puzzle) {
      if (onReplayFeatured) {
        onClose();
        onReplayFeatured(item.puzzle);
      }
    } else if (item.kind === 'offer' && homeRec) {
      onClose();
      onOpenNearbyPerks(homeRec.label);
    }
  };

  const renderPerkMiniCard = (perk: DiscoveredPerkItem) => (
    <button
      key={perk.offer.id}
      type="button"
      className={`hometown-perk-card ${perk.isFeaturedForView ? 'is-featured' : ''}`}
      onClick={() => {
        onTap();
        if (homeRec) {
          onClose();
          onOpenNearbyPerks(homeRec.label);
        }
      }}
    >
      <div className="hometown-perk-top">
        <span className="hometown-perk-sponsor">{perk.offer.sponsorName}</span>
        {perk.isFeaturedForView ? (
          <span className="hometown-perk-pill is-featured">Featured</span>
        ) : perk.isFromNeighboringCounty ? (
          <span className="hometown-perk-pill is-neighbor">{perk.originCountyLabel}</span>
        ) : perk.matchOrigin === 'statewide' ? (
          <span className="hometown-perk-pill">Statewide Iowa</span>
        ) : (
          <span className="hometown-perk-pill is-local">Local</span>
        )}
      </div>
      <strong className="hometown-perk-title">{perk.offer.title}</strong>
      <small className="hometown-perk-where">
        <MapPin size={11} /> {perk.geo.redemptionLocations}
      </small>
    </button>
  );

  const inspectingBadge = inspectingPhoto
    ? highestBadgeForPublicAuthor(inspectingPhoto.authorKey, inspectingPhoto.credit, communityPhotos, featured)
    : null;

  return (
    <div
      className="overlay hometown-hub-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hometown-hub-title"
      onClick={onClose}
    >
      <div className="hometown-hub-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="hometown-airmail-bar" aria-hidden="true" />
        {/* Voluntary Unselected State */}
        {!homeRec ? (
          <>
            <header className="hometown-header hometown-header-welcome">
              <div className="hometown-header-top">
                <div className="hometown-header-copy">
                  <span className="hometown-eyebrow">
                    <HomeIcon size={12} /> Iowa Road Trip
                  </span>
                  <h2 id="hometown-hub-title">My Hometown</h2>
                </div>
                <button
                  type="button"
                  className="hometown-close-btn"
                  onClick={onClose}
                  aria-label="Close My Hometown"
                >
                  <X size={18} strokeWidth={2.6} />
                </button>
              </div>
            </header>

            <div className="hometown-hub-body">
              <div className="hometown-welcome">
                <div className="hometown-welcome-hero">
                  <span className="hometown-welcome-stamp" aria-hidden="true">
                    <HomeIcon size={26} />
                  </span>
                  <h3>Where do you call home?</h3>
                  <p>
                    Pick your Iowa county to unlock your hometown postcard board, regional neighbor updates, and nearby
                    local perks — even after you finish the road trip.
                  </p>
                  <small className="hometown-privacy-note">
                    Zero GPS or location tracking. Change or remove your county anytime.
                  </small>
                </div>

                <div className="hometown-picker-box">
                  <input
                    id="hometown-county-search"
                    name="countySearch"
                    type="search"
                    className="hometown-search-input"
                    placeholder="Search by county or town (e.g. Clay, Spencer)…"
                    value={countySearch}
                    onChange={(e) => setCountySearch(e.target.value)}
                    aria-label="Filter Iowa counties"
                  />
                  <select
                    id="hometown-county-select"
                    name="homeCounty"
                    className="home-county-select"
                    aria-label="Select your Iowa Home County"
                    value={pickerValue}
                    onChange={(e) => setPickerValue(e.target.value)}
                  >
                    <option value="">Select an Iowa county…</option>
                    {filteredCounties.map((c) => (
                      <option key={c.id} value={c.label}>
                        {c.label} {c.seat ? `(${c.seat})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="hometown-welcome-actions">
                  <button
                    type="button"
                    className="chunky chunky-green"
                    disabled={!pickerValue}
                    onClick={() => commitCountySelection(pickerValue)}
                  >
                    <MapPin size={17} /> Choose My County
                  </button>
                  <button
                    type="button"
                    className="chunky chunky-blue"
                    onClick={() => {
                      onTap();
                      onClose();
                      onExploreIowaMap();
                    }}
                  >
                    <Compass size={17} /> Explore Iowa Instead
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : (
          /* Permanent Selected Hometown Hub */
          <>
            {/* 1. Sticky Vintage Postcard Header */}
            <header className="hometown-header">
              <div className="hometown-header-top">
                <div className="hometown-header-copy">
                  <span className="hometown-eyebrow">
                    <HomeIcon size={12} /> My Hometown
                  </span>
                  <h2 id="hometown-hub-title">Greetings from {homeRec.label}</h2>
                  <p className="hometown-subline">
                    {homeRec.seat ? `${homeRec.seat}, IA · ` : 'Iowa · '}
                    Borders {borderingSummary}
                  </p>
                </div>
                <button
                  type="button"
                  className="hometown-close-btn"
                  onClick={onClose}
                  aria-label={`Close ${homeRec.label} Hometown Hub`}
                >
                  <X size={18} strokeWidth={2.6} />
                </button>
              </div>

              <div className="hometown-header-actions">
                <button
                  type="button"
                  className="hometown-change-btn"
                  onClick={() => {
                    onTap();
                    setEditingCounty((open) => !open);
                  }}
                >
                  <MapPin size={13} /> {editingCounty ? 'Cancel' : 'Change County'}
                </button>
                {!postcardsRes?.homeCountyIsEmpty && (
                  <button
                    type="button"
                    className="hometown-share-pill"
                    onClick={() => {
                      onTap();
                      trackCommunityPhotoPromptTapped({ moment: 'hometown_hub', county: homeRec.label });
                      onClose();
                      onShareForCounty(
                        homeRec.label,
                        `Represent ${homeRec.label}! Share a hometown landmark, park, or everyday view.`,
                      );
                    }}
                  >
                    <Camera size={13} /> + Share a Postcard
                  </button>
                )}
              </div>

              {editingCounty && (
                <div className="hometown-inline-picker">
                  <select
                    id="hometown-county-change"
                    name="changeHomeCounty"
                    className="home-county-select"
                    aria-label="Change your Iowa Home County"
                    value={pickerValue}
                    onChange={(e) => setPickerValue(e.target.value)}
                  >
                    {IOWA_COUNTY_REGIONS.map((c) => (
                      <option key={c.id} value={c.label}>
                        {c.label} {c.seat ? `(${c.seat})` : ''}
                      </option>
                    ))}
                  </select>
                  <div className="hometown-inline-picker-btns">
                    <button
                      type="button"
                      className="hometown-mini-save"
                      disabled={!pickerValue || pickerValue === homeRec.label}
                      onClick={() => commitCountySelection(pickerValue)}
                    >
                      <Check size={13} /> Save County
                    </button>
                    <button
                      type="button"
                      className="hometown-mini-clear"
                      onClick={() => commitCountySelection(null)}
                    >
                      Remove Home County
                    </button>
                  </div>
                </div>
              )}

              {/* County Presenting Sponsor via centralized resolver (collapses cleanly if unsponsored; never bordering bleed) */}
              {ENABLE_SPONSORS && presentingSponsor && (
                <div className="hometown-sponsor-wrap">
                  <SponsorLockup
                    flight={presentingSponsor}
                    surface="hometown_hub"
                    variant="postage"
                    occluded={Boolean(inspectingPhoto)}
                    prefixLabel={`${homeRec.name} County presented by`}
                  />
                </div>
              )}

              {isOffline && (
                <p className="hometown-offline-note" role="status">
                  <WifiOff size={13} /> Showing cached hometown postcards while offline.
                </p>
              )}
            </header>

            <div className="hometown-hub-body">
              <div className="hometown-hub-content">

            {/* 2. What's New Near Home */}
            <section className="hometown-section" aria-labelledby="hometown-whats-new-heading">
              <div className="hometown-section-head">
                <h3 id="hometown-whats-new-heading">
                  <Sparkles size={15} /> What&apos;s New Near Home
                </h3>
                <small>Last {RECENT_POSTCARD_WINDOW_DAYS} days</small>
              </div>
              {whatsNew.length === 0 ? (
                <p className="hometown-quiet-note">
                  Quiet past {RECENT_POSTCARD_WINDOW_DAYS} days around {homeRec.label} and neighboring counties — share
                  a fresh postcard to kick things off!
                </p>
              ) : (
                <div className="hometown-news-list">
                  {whatsNew.slice(0, 5).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`hometown-news-row ${item.isNewSinceLastSeen ? 'is-new' : ''}`}
                      onClick={() => handleWhatsNewTap(item)}
                    >
                      <span className={`hometown-news-icon kind-${item.kind}`} aria-hidden="true">
                        {item.kind === 'postcard' ? (
                          <Camera size={14} />
                        ) : item.kind === 'weekly_puzzle' ? (
                          <Star size={14} />
                        ) : (
                          <Ticket size={14} />
                        )}
                      </span>
                      <span className="hometown-news-copy">
                        <span className="hometown-news-title-row">
                          <b>{item.title}</b>
                          {item.isNewSinceLastSeen && <span className="hometown-new-tag">New</span>}
                        </span>
                        <small>
                          {item.subtitle} · {formatRelativeDay(item.publishedAt, nowMs)}
                        </small>
                      </span>
                      <ChevronRight size={15} className="hometown-news-arrow" />
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* 3. Hometown Postcards (with Anti-Empty-State Regional Fallback) */}
            {postcardsRes && (
              <section className="hometown-section" aria-labelledby="hometown-postcards-heading">
                <div className="hometown-section-head">
                  <h3 id="hometown-postcards-heading">
                    <Camera size={15} /> {homeRec.name} County Postcards
                  </h3>
                  <button
                    type="button"
                    className="hometown-link-btn"
                    onClick={() => {
                      onTap();
                      onClose();
                      onOpenCountyGallery(homeRec.label, progressSummary?.chapter ?? undefined);
                    }}
                  >
                    Full Gallery ({postcardsRes.authenticHomePhotoCount}) <ChevronRight size={13} />
                  </button>
                </div>

                {postcardsRes.homeCountyIsEmpty ? (
                  <div className="hometown-empty-box">
                    <p>
                      <b>Be the first neighbor to put {homeRec.label} on the map!</b>
                    </p>
                    <small>
                      Approved photos earn +100 Coins + 1 Sweet Corn and live permanently in {homeRec.label}&apos;s
                      scrapbook.
                    </small>
                    <button
                      type="button"
                      className="chunky chunky-green hometown-empty-cta"
                      onClick={() => {
                        onTap();
                        trackCommunityPhotoPromptTapped({ moment: 'hometown_hub_empty', county: homeRec.label });
                        onClose();
                        onShareForCounty(
                          homeRec.label,
                          `Be the first neighbor to put ${homeRec.label} on Iowa's 99-county map!`,
                        );
                      }}
                    >
                      <Camera size={15} /> + Share a Hometown Postcard
                    </button>
                  </div>
                ) : (
                  <div className="hometown-postcard-strip">
                    {postcardsRes.homePhotos.slice(0, 6).map((photo) => {
                      const thanks = resolvedThanksCount(
                        photo.submissionId ? `sub:${photo.submissionId}` : `photo:${photo.id}`,
                        photo.thanksCount ?? 0,
                      );
                      const isSaved = favIds.has(photo.submissionId || photo.id);
                      return (
                        <button
                          key={photo.id}
                          type="button"
                          className="hometown-postcard-tile"
                          onClick={() => {
                            onTap();
                            trackCommunityPostcardViewed({
                              source: 'hometown_hub',
                              county: photo.county,
                              postcard_id: photo.id,
                            });
                            setInspectingPhoto(photo);
                          }}
                        >
                          <span className="hometown-postcard-img" style={{ backgroundImage: `url(${photo.photo})` }}>
                            {thanks > 0 && <span className="neighbor-card-hearts">♥ {thanks}</span>}
                            {isSaved && (
                              <span className="neighbor-card-saved" aria-hidden="true">
                                <Bookmark size={10} fill="currentColor" />
                              </span>
                            )}
                          </span>
                          <span className="hometown-postcard-title">{photo.title}</span>
                          <span className="hometown-postcard-meta">{photo.credit}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Clearly labeled Regional Fallback when Home County has < 3 local postcards */}
                {postcardsRes.usedRegionalFallback && (
                  <div className="hometown-neighbor-fallback" aria-label="Postcards from neighboring counties">
                    <div className="hometown-fallback-head">
                      <span>From Neighboring Counties</span>
                      <small>Shared by neighbors right next door</small>
                    </div>
                    <div className="hometown-postcard-strip">
                      {postcardsRes.neighboringPhotos.slice(0, 6).map((photo) => {
                        const thanks = resolvedThanksCount(
                          photo.submissionId ? `sub:${photo.submissionId}` : `photo:${photo.id}`,
                          photo.thanksCount ?? 0,
                        );
                        return (
                          <button
                            key={photo.id}
                            type="button"
                            className="hometown-postcard-tile is-neighbor"
                            onClick={() => {
                              onTap();
                              trackCommunityPostcardViewed({
                                source: 'hometown_hub_neighboring',
                                county: photo.county,
                                postcard_id: photo.id,
                              });
                              setInspectingPhoto(photo);
                            }}
                          >
                            <span className="hometown-postcard-img" style={{ backgroundImage: `url(${photo.photo})` }}>
                              <span className="hometown-origin-pill">{photo.county.replace(/ County$/i, '')}</span>
                              {thanks > 0 && <span className="neighbor-card-hearts">♥ {thanks}</span>}
                            </span>
                            <span className="hometown-postcard-title">{photo.title}</span>
                            <span className="hometown-postcard-meta">
                              {photo.credit} · {photo.county}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* 4. Nearby Neighbor Perks (Independent Regional Fallback) */}
            {perksRes && (
              <section className="hometown-section" aria-labelledby="hometown-perks-heading">
                <div className="hometown-section-head">
                  <h3 id="hometown-perks-heading">
                    <Ticket size={15} /> Nearby Neighbor Perks
                  </h3>
                  <button
                    type="button"
                    className="hometown-link-btn"
                    onClick={() => {
                      onTap();
                      onClose();
                      onOpenNearbyPerks(homeRec.label);
                    }}
                  >
                    See All Nearby Perks ({perksRes.totalNearbyCount}) <ChevronRight size={13} />
                  </button>
                </div>

                {perksRes.localPerks.length === 0 &&
                perksRes.neighboringPerks.length === 0 &&
                perksRes.statewidePerks.length === 0 ? (
                  <p className="hometown-quiet-note">
                    No active local perks around {homeRec.label} right now — check back soon or browse all Iowa stops!
                  </p>
                ) : (
                  <div className="hometown-perks-stack">
                    {perksRes.localPerks.slice(0, 3).map(renderPerkMiniCard)}
                    {perksRes.neighboringPerks.length > 0 && (
                      <div className="hometown-fallback-perks">
                        <span className="hometown-fallback-subhead">From Neighboring Counties</span>
                        {perksRes.neighboringPerks.slice(0, 3).map(renderPerkMiniCard)}
                      </div>
                    )}
                    {perksRes.statewidePerks.length > 0 && (
                      <div className="hometown-fallback-perks">
                        <span className="hometown-fallback-subhead">Available Statewide in Iowa</span>
                        {perksRes.statewidePerks.slice(0, 2).map(renderPerkMiniCard)}
                      </div>
                    )}
                  </div>
                )}
                <p className="hometown-fairplay-note">
                  Unlocked purely by playing puzzles — 0 Pop Cans or leaderboard advantages.
                </p>
              </section>
            )}

            {/* 5. Hometown Progress (Strictly Authentic Home County Stats) */}
            {progressSummary && (
              <section className="hometown-section" aria-labelledby="hometown-progress-heading">
                <div className="hometown-section-head">
                  <h3 id="hometown-progress-heading">
                    <Award size={15} /> {homeRec.name} County Progress
                  </h3>
                </div>

                <div className="hometown-stats-grid">
                  <div className="hometown-stat-card">
                    <b>
                      {progressSummary.chapter
                        ? `${progressSummary.levelsCleared}/${progressSummary.levelsTotal}`
                        : 'Soon'}
                    </b>
                    <span>
                      {progressSummary.chapter ? 'County Puzzles' : 'Road-Trip Chapter'}
                    </span>
                  </div>
                  <div className="hometown-stat-card">
                    <b>
                      {progressSummary.chapter
                        ? `${progressSummary.chapterPostcardsCollected}/${progressSummary.chapterPostcardsTotal}`
                        : `${progressSummary.featuredWeeksCount}`}
                    </b>
                    <span>
                      {progressSummary.chapter ? 'Landmarks Found' : 'Weekly Spotlights'}
                    </span>
                  </div>
                  <div className="hometown-stat-card">
                    <b>{progressSummary.approvedNeighborCount}</b>
                    <span>{homeRec.name} Neighbor Photos</span>
                  </div>
                </div>

                {progressSummary.chapter ? (
                  <div className="hometown-progress-footer">
                    <small>
                      {progressSummary.chapterCompleted
                        ? `You explored all of ${homeRec.label} (${progressSummary.starsEarned}/${progressSummary.starsTotal} ★)!`
                        : `${progressSummary.starsEarned}/${progressSummary.starsTotal} ★ earned · ${progressSummary.uniqueContributorsCount} local ${progressSummary.uniqueContributorsCount === 1 ? 'contributor' : 'contributors'}`}
                    </small>
                    {onPlayChapter && (
                      <button
                        type="button"
                        className="hometown-chapter-btn"
                        onClick={() => {
                          onTap();
                          onClose();
                          onPlayChapter(progressSummary.chapter!);
                        }}
                      >
                        <Play size={12} fill="currentColor" /> Visit Chapter
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="hometown-quiet-note" style={{ marginTop: 8 }}>
                    {homeRec.label} is open for neighbor postcards today — its playable road-trip chapter joins in a
                    future Iowa update!
                  </p>
                )}
              </section>
            )}
              </div>
            </div>
          </>
        )}
      </div>

      {inspectingPhoto && (
        <div
          className="overlay neighbor-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setInspectingPhoto(null)}
        >
          <NeighborPostcardCard
            photo={inspectingPhoto}
            titleId="hometown-inspect-title"
            eyebrow={
              homeRec && findIowaCounty(inspectingPhoto.county)?.id === homeRec.id
                ? `${homeRec.label} Postcard`
                : `Neighboring County · ${inspectingPhoto.county}`
            }
            stampSublabel={homeRec && findIowaCounty(inspectingPhoto.county)?.id === homeRec.id ? 'HOMETOWN' : 'NEARBY'}
            badge={inspectingBadge}
            thanksTargetKind={
              inspectingPhoto.id.startsWith('featured-') && !inspectingPhoto.submissionId
                ? 'featured_puzzle'
                : 'community_photo'
            }
            thanksTargetKey={
              inspectingPhoto.submissionId
                ? inspectingPhoto.submissionId
                : inspectingPhoto.id.startsWith('featured-')
                  ? inspectingPhoto.id.replace(/^featured-/, '')
                  : inspectingPhoto.id
            }
            thanksLocalKey={
              inspectingPhoto.submissionId ? `sub:${inspectingPhoto.submissionId}` : `photo:${inspectingPhoto.id}`
            }
            inviteCode={inviteCode}
            onViewAuthor={onViewAuthor}
            onTap={onTap}
            onClose={() => setInspectingPhoto(null)}
          />
        </div>
      )}
    </div>
  );
}
