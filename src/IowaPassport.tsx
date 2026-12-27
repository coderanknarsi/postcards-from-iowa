/*
 * My Iowa Passport & Raccoon Cosmetic Wardrobe (Gameplay Project 10).
 *
 * Warm scrapbook-style modal showing:
 * 1. Dynamic Overview Stats (never hardcoding 990; derived from published CHAPTERS & LEVELS) + Grand Seals.
 * 2. All 99 Distinctive Iowa County Stamps with Bronze / Silver / Gold mastery tiers & honest dates.
 * 3. Multi-Category Raccoon Wardrobe (100% cosmetic — zero Pop Cans, speed, or leaderboard advantages).
 */
import { useMemo, useState } from 'react';
import {
  Archive,
  Award,
  BookOpen,
  Calendar,
  Check,
  Compass,
  Lock,
  MapPin,
  Search,
  Share2,
  Shirt,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { CountyStampArtwork } from './CountyStampArtwork';
import {
  computePassportOverview,
  masteryTierLabel,
  type CountyPassportEntry,
} from './countyStamps';
import { CHAPTERS, LEVELS, type Chapter, type Level } from './game';
import { photoUrl } from './Postcard';
import { favoritePostcardIds } from './postcardFavorites';
import { levelStars, type Progress } from './progress';
import { RaccoonCompanion, type RaccoonMood } from './RaccoonCompanion';
import {
  evaluateWardrobeItem,
  IOWA_CHAMPION_OUTFIT,
  RACCOON_WARDROBE_CATALOG,
  resolveEffectiveWardrobe,
  WARDROBE_SLOT_LABELS,
  type PassportPersistenceState,
  type WardrobeSlot,
} from './raccoonWardrobe';
import {
  formatSeasonalStampBadge,
  getSeasonalCollectionRecord,
  listActiveSeasonalCollections,
  listArchivedSeasonalCollections,
  SEASONAL_THEMES,
  type SeasonalCollection,
  type SeasonalProgressState,
} from './seasonalCollections';
import { shareCountyCompletionGraphic } from './share';
import type { PhotoSubmission } from './submissions';

export type PassportTab = 'overview' | 'stamps' | 'seasonal' | 'wardrobe';
type StampFilter = 'all' | 'playable' | 'earned' | 'gold' | 'in_progress';

const WARDROBE_SLOTS: readonly WardrobeSlot[] = [
  'headwear',
  'neckwear',
  'backpack',
  'basket',
  'seasonal',
  'postcard_frame',
];

export interface IowaPassportProps {
  progress: Progress;
  passportState: PassportPersistenceState;
  seasonalStampIds: readonly string[];
  seasonalCollections?: readonly SeasonalCollection[];
  seasonalProgress?: SeasonalProgressState;
  mySubmissions: readonly PhotoSubmission[];
  initialTab?: PassportTab;
  inviteCode?: string | null;
  onEquipItem: (itemId: string) => void;
  onEquipChampionOutfit: () => void;
  onOpenCountyAlbum: (countyName: string, chapter?: Chapter) => void;
  onOpenSeasonalCollection?: (collectionId: string) => void;
  onPlayLevel: (levelId: number) => void;
  onSharePhotoForCounty: (countyName: string, context: string) => void;
  onTap: () => void;
  onClose: () => void;
}

export function IowaPassport({
  progress,
  passportState,
  seasonalStampIds,
  seasonalCollections = [],
  seasonalProgress,
  mySubmissions,
  initialTab = 'overview',
  inviteCode,
  onEquipItem,
  onEquipChampionOutfit,
  onOpenCountyAlbum,
  onOpenSeasonalCollection,
  onPlayLevel,
  onSharePhotoForCounty,
  onTap,
  onClose,
}: IowaPassportProps) {
  const [tab, setTab] = useState<PassportTab>(initialTab);
  const [stampFilter, setStampFilter] = useState<StampFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCounty, setSelectedCounty] = useState<CountyPassportEntry | null>(null);
  const [wardrobeSlot, setWardrobeSlot] = useState<WardrobeSlot>('headwear');
  const [previewMood, setPreviewMood] = useState<RaccoonMood>('happy');
  const [sharingStamp, setSharingStamp] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const savedCount = useMemo(() => favoritePostcardIds().length, []);
  const approvedContributions = useMemo(
    () => mySubmissions.filter((s) => s.status === 'approved' || Boolean(s.featuredOn)).length,
    [mySubmissions],
  );

  const overview = useMemo(
    () =>
      computePassportOverview({
        progress,
        chapters: CHAPTERS,
        levels: LEVELS,
        countyCompletedAt: passportState.countyCompletedAt,
        seasonalStampIds,
        hometownContributions: Math.max(approvedContributions, mySubmissions.length),
        savedNeighborPostcards: savedCount,
        permanentSeals: passportState.permanentSeals,
      }),
    [progress, passportState, seasonalStampIds, approvedContributions, mySubmissions.length, savedCount],
  );

  const unlockCtx = useMemo(
    () => ({
      countiesCompleted: overview.countiesCompleted,
      goldCounties: overview.goldCounties,
      unlockedSeasonalIds: passportState.unlockedSeasonalIds,
    }),
    [overview.countiesCompleted, overview.goldCounties, passportState.unlockedSeasonalIds],
  );

  const effectiveWardrobe = useMemo(
    () => resolveEffectiveWardrobe(passportState, unlockCtx),
    [passportState, unlockCtx],
  );

  const levelsById = useMemo(() => new Map<number, Level>(LEVELS.map((l) => [l.id, l])), []);

  const filteredStamps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return overview.counties.filter((entry) => {
      if (stampFilter === 'playable' && !entry.published) return false;
      if (stampFilter === 'earned' && entry.masteryTier === 'none') return false;
      if (stampFilter === 'gold' && entry.masteryTier !== 'gold') return false;
      if (stampFilter === 'in_progress' && (!entry.visited || entry.completed)) return false;
      if (q) {
        const hay = `${entry.stamp.name} ${entry.stamp.seat} ${entry.stamp.motifTitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [overview.counties, stampFilter, searchQuery]);

  const activeSeasonalList = useMemo(
    () => listActiveSeasonalCollections(seasonalCollections),
    [seasonalCollections],
  );
  const archivedSeasonalList = useMemo(
    () => listArchivedSeasonalCollections(seasonalCollections),
    [seasonalCollections],
  );

  const slotItems = useMemo(
    () =>
      RACCOON_WARDROBE_CATALOG.filter((item) => item.slot === wardrobeSlot).map((item) =>
        evaluateWardrobeItem(item, unlockCtx),
      ),
    [wardrobeSlot, unlockCtx],
  );

  const championUnlocked = overview.countiesCompleted >= 99;
  const championAlreadyEquipped =
    effectiveWardrobe.headwear === IOWA_CHAMPION_OUTFIT.headwear &&
    effectiveWardrobe.neckwear === IOWA_CHAMPION_OUTFIT.neckwear &&
    effectiveWardrobe.backpack === IOWA_CHAMPION_OUTFIT.backpack;

  const handleShareCountyStamp = async (entry: CountyPassportEntry) => {
    if (sharingStamp || !entry.completed) return;
    onTap();
    setSharingStamp(true);
    setShareFeedback(null);
    try {
      const postcardPhotoUrls = (entry.chapter?.postcardIds ?? [])
        .map((id) => {
          const lvl = levelsById.get(id);
          return lvl ? photoUrl(lvl) : null;
        })
        .filter((u): u is string => Boolean(u));
      const res = await shareCountyCompletionGraphic({
        county: entry.stamp.label,
        seat: entry.stamp.seat,
        masteryTier: entry.masteryTier,
        starsEarned: entry.starsEarned,
        maxStars: entry.maxStars,
        completionDateLabel: entry.completionDateLabel ?? 'Completed',
        postcardPhotoUrls,
        inviteCode,
      });
      if (res.outcome === 'shared' || res.outcome === 'copied') {
        setShareFeedback(res.mode === 'image' ? 'Saved county stamp!' : 'Copied!');
        window.setTimeout(() => setShareFeedback(null), 2400);
      }
    } finally {
      setSharingStamp(false);
    }
  };

  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="iowa-passport-title"
      onClick={onClose}
    >
      <div className="iowa-passport-modal" onClick={(e) => e.stopPropagation()}>
        <div className="postcard-airmail" aria-hidden="true" />

        <header className="ip-header">
          <div className="ip-title-group">
            <span className="ip-crest-icon" aria-hidden="true">
              <BookOpen size={18} />
            </span>
            <div>
              <span className="ip-eyebrow">OFFICIAL TRAVEL SCRAPBOOK · IOWA</span>
              <h2 id="iowa-passport-title" className="ip-title">
                My Iowa Passport
              </h2>
            </div>
          </div>
          <button type="button" className="sheet-close dm-close" onClick={onClose} aria-label="Close Iowa Passport">
            <X size={18} strokeWidth={2.8} />
          </button>
        </header>

        <nav className="ip-tabs" role="tablist" aria-label="Iowa Passport sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'overview'}
            className={`ip-tab ${tab === 'overview' ? 'is-active' : ''}`}
            onClick={() => {
              onTap();
              setTab('overview');
            }}
          >
            <Compass size={14} />
            <span>Overview</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'stamps'}
            className={`ip-tab ${tab === 'stamps' ? 'is-active' : ''}`}
            onClick={() => {
              onTap();
              setTab('stamps');
            }}
          >
            <Award size={14} />
            <span>Stamps</span>
            <em className="ip-tab-count">{overview.countiesCompleted}</em>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'seasonal'}
            className={`ip-tab ${tab === 'seasonal' ? 'is-active' : ''}`}
            onClick={() => {
              onTap();
              setTab('seasonal');
            }}
          >
            <Calendar size={14} />
            <span>Seasonal</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'wardrobe'}
            className={`ip-tab ${tab === 'wardrobe' ? 'is-active' : ''}`}
            onClick={() => {
              onTap();
              setTab('wardrobe');
            }}
          >
            <Shirt size={14} />
            <span>Wardrobe</span>
          </button>
        </nav>

        <div className="ip-body">
          {/* ---------- TAB 1: OVERVIEW ---------- */}
          {tab === 'overview' && (
            <div className="ip-panel" role="tabpanel">
              <div className="ip-companion-banner">
                <div className="ip-companion-avatar">
                  <RaccoonCompanion
                    variant="portrait"
                    mood="happy"
                    wardrobe={effectiveWardrobe}
                    hasSupporterPass={progress.hasSupporterPass}
                    size={96}
                  />
                </div>
                <div className="ip-companion-copy">
                  <span className="ip-companion-kicker">TRAVELING COMPANION</span>
                  <h3>
                    {overview.countiesCompleted} of {overview.totalPublishedCounties} Published Counties Complete
                  </h3>
                  <p>
                    {overview.totalStarsEarned} / {overview.totalPossibleStars} ★ earned ({overview.starMasteryPct}%) ·{' '}
                    {overview.goldCounties} Gold, {overview.silverCounties} Silver, {overview.bronzeCounties} Bronze
                  </p>
                  <button
                    type="button"
                    className="ip-wardrobe-cta"
                    onClick={() => {
                      onTap();
                      setTab('wardrobe');
                    }}
                  >
                    <Shirt size={13} /> Customize Raccoon Wardrobe
                  </button>
                </div>
              </div>

              <div className="ip-stats-grid" aria-label="Iowa Passport statistics">
                <div className="ip-stat-card">
                  <span>Counties Visited</span>
                  <b>
                    {overview.countiesVisited} <small>/ {overview.totalPublishedCounties}</small>
                  </b>
                </div>
                <div className="ip-stat-card">
                  <span>Counties Completed</span>
                  <b>
                    {overview.countiesCompleted} <small>/ {overview.totalPublishedCounties}</small>
                  </b>
                </div>
                <div className="ip-stat-card">
                  <span>Official Postcards</span>
                  <b>
                    {overview.officialPostcardsCollected} <small>/ {overview.totalOfficialPostcards}</small>
                  </b>
                </div>
                <div className="ip-stat-card">
                  <span>3-Star Postcards</span>
                  <b>
                    {overview.threeStarPostcards} <small>/ {overview.totalPublishedLevels}</small>
                  </b>
                </div>
                <div className="ip-stat-card">
                  <span>Weekly Puzzles</span>
                  <b>{overview.weeklyPuzzlesCompleted}</b>
                </div>
                <div className="ip-stat-card">
                  <span>Seasonal &amp; Trip Stamps</span>
                  <b>{overview.seasonalStampsCount}</b>
                </div>
                <div className="ip-stat-card">
                  <span>Hometown Photos</span>
                  <b>{overview.hometownContributions}</b>
                </div>
                <div className="ip-stat-card">
                  <span>Saved Neighbor Cards</span>
                  <b>{overview.savedNeighborPostcards}</b>
                </div>
              </div>

              <section className="ip-grand-seals" aria-label="Grand Passport Milestones">
                <h3 className="ip-section-heading">Grand Passport Seals</h3>
                <div className="ip-seal-row">
                  <div className={`ip-seal-card ${overview.iowaRoadTripChampion ? 'is-earned' : ''}`}>
                    <span className="ip-seal-emblem" aria-hidden="true">
                      <Award size={22} />
                    </span>
                    <div>
                      <b>Iowa Road Trip Champion</b>
                      <small>
                        {overview.iowaRoadTripChampion
                          ? 'Permanent Seal Earned!'
                          : `Complete all ${overview.totalPublishedCounties} counties (${overview.countiesCompleted}/${overview.totalPublishedCounties})`}
                      </small>
                    </div>
                  </div>
                  <div className={`ip-seal-card is-gold-seal ${overview.goldenIowaPassport ? 'is-earned' : ''}`}>
                    <span className="ip-seal-emblem" aria-hidden="true">
                      <Sparkles size={22} />
                    </span>
                    <div>
                      <b>The Golden Iowa Passport</b>
                      <small>
                        {overview.goldenIowaPassport
                          ? 'Golden Passport Unlocked!'
                          : `Earn Gold (100% ★) in every county (${overview.goldCounties}/${overview.totalPublishedCounties})`}
                      </small>
                    </div>
                  </div>
                </div>
              </section>

              <p className="ip-cosmetic-note">
                Passport stamps &amp; raccoon accessories are 100% cosmetic keepsakes — zero extra Pop Cans or leaderboard advantages.
              </p>
            </div>
          )}

          {/* ---------- TAB 2: 99 COUNTY STAMPS ---------- */}
          {tab === 'stamps' && (
            <div className="ip-panel" role="tabpanel">
              <div className="ip-stamp-controls">
                <div className="ip-search-wrap">
                  <Search size={14} aria-hidden="true" />
                  <input
                    id="passport-stamp-search"
                    name="passportStampSearch"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search 99 counties or town seats…"
                    aria-label="Search Iowa counties"
                  />
                </div>
                <div className="ip-filter-pills" role="group" aria-label="Filter stamps">
                  {(
                    [
                      ['all', `All (${overview.totalIowaCounties})`],
                      ['playable', `Playable (${overview.totalPublishedCounties})`],
                      ['earned', `Earned (${overview.countiesCompleted})`],
                      ['gold', `Gold (${overview.goldCounties})`],
                      ['in_progress', 'In Progress'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`ip-filter-pill ${stampFilter === key ? 'is-on' : ''}`}
                      onClick={() => {
                        onTap();
                        setStampFilter(key);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ip-mastery-legend">
                <span><i className="ip-dot-bronze" /> Bronze: All levels</span>
                <span><i className="ip-dot-silver" /> Silver: 83%+ ★</span>
                <span><i className="ip-dot-gold" /> Gold: 100% ★</span>
              </div>

              <div className="ip-stamp-grid">
                {filteredStamps.map((entry) => (
                  <button
                    key={entry.stamp.id}
                    type="button"
                    className={`ip-stamp-cell tier-${entry.masteryTier} ${entry.visited ? 'is-visited' : ''} ${entry.published ? 'is-published' : 'is-upcoming'}`}
                    onClick={() => {
                      onTap();
                      setSelectedCounty(entry);
                    }}
                    aria-label={`${entry.stamp.label}: ${entry.completed ? `${masteryTierLabel(entry.masteryTier)}, ${entry.starsEarned} of ${entry.maxStars} stars` : entry.visited ? `${entry.levelsCleared} of ${entry.totalLevels} levels` : entry.published ? 'Not yet visited' : 'Coming soon'}`}
                  >
                    <CountyStampArtwork
                      stamp={entry.stamp}
                      masteryTier={entry.masteryTier}
                      visited={entry.visited}
                      size={74}
                    />
                    <span className="ip-stamp-meta">
                      {entry.completed ? (
                        <>
                          <b>{entry.starsEarned}/{entry.maxStars} ★</b>
                          <small>{entry.completionDateLabel}</small>
                        </>
                      ) : entry.visited ? (
                        <>
                          <b>{entry.levelsCleared}/{entry.totalLevels}</b>
                          <small>{entry.starsEarned} ★</small>
                        </>
                      ) : entry.published ? (
                        <small>Playable</small>
                      ) : (
                        <small>All-99 Map</small>
                      )}
                    </span>
                  </button>
                ))}
              </div>

              {filteredStamps.length === 0 && (
                <p className="ip-empty-msg">No Iowa counties match that filter yet.</p>
              )}
            </div>
          )}

          {/* ---------- TAB 3: SEASONAL COLLECTIONS & ARCHIVE ---------- */}
          {tab === 'seasonal' && (
            <div className="ip-panel" role="tabpanel">
              {activeSeasonalList.length > 0 && (
                <section className="ip-seasonal-group">
                  <h3 className="ip-section-heading">
                    <Sparkles size={13} /> Live Seasonal Collections
                  </h3>
                  <div className="ip-seasonal-list">
                    {activeSeasonalList.map((col) => {
                      const theme = SEASONAL_THEMES[col.themeId] ?? SEASONAL_THEMES.winter_frost;
                      const rec = seasonalProgress
                        ? getSeasonalCollectionRecord(seasonalProgress, col.id)
                        : null;
                      const done = rec
                        ? col.postcards.filter((p) => rec.clearedPostcardIds.includes(p.id)).length
                        : 0;
                      const stampLabel = rec ? formatSeasonalStampBadge(rec) : null;
                      return (
                        <button
                          key={col.id}
                          type="button"
                          className="ip-seasonal-card is-live"
                          onClick={() => {
                            onTap();
                            onClose();
                            onOpenSeasonalCollection?.(col.id);
                          }}
                        >
                          <span className="ip-seasonal-emoji" style={{ background: theme.headerBg }}>
                            {theme.badgeEmoji}
                          </span>
                          <div className="ip-seasonal-copy">
                            <span className="ip-seasonal-kicker">LIVE · ENDS {col.endsOn}</span>
                            <b>{col.title}</b>
                            <small>
                              {done}/{col.postcards.length} postcards
                              {stampLabel ? ` · ${stampLabel}` : ''}
                            </small>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="ip-seasonal-group">
                <h3 className="ip-section-heading">
                  <Archive size={13} /> Seasonal Postcard Archive
                </h3>
                {archivedSeasonalList.length === 0 ? (
                  <p className="ip-empty-msg">
                    Past seasonal collections will live here so you can replay them anytime for their Archive Stamp.
                  </p>
                ) : (
                  <div className="ip-seasonal-list">
                    {archivedSeasonalList.map((col) => {
                      const theme = SEASONAL_THEMES[col.themeId] ?? SEASONAL_THEMES.winter_frost;
                      const rec = seasonalProgress
                        ? getSeasonalCollectionRecord(seasonalProgress, col.id)
                        : null;
                      const done = rec
                        ? col.postcards.filter((p) => rec.clearedPostcardIds.includes(p.id)).length
                        : 0;
                      const stampLabel = rec ? formatSeasonalStampBadge(rec) : null;
                      return (
                        <button
                          key={col.id}
                          type="button"
                          className={`ip-seasonal-card is-archive ${rec?.completionMode ? `is-${rec.completionMode}` : ''}`}
                          onClick={() => {
                            onTap();
                            onClose();
                            onOpenSeasonalCollection?.(col.id);
                          }}
                        >
                          <span className="ip-seasonal-emoji" style={{ background: theme.headerBg }}>
                            {theme.badgeEmoji}
                          </span>
                          <div className="ip-seasonal-copy">
                            <span className="ip-seasonal-kicker">
                              {rec?.completionMode === 'live'
                                ? 'LIVE EVENT STAMP EARNED'
                                : rec?.completionMode === 'archive'
                                  ? 'ARCHIVE STAMP EARNED'
                                  : `ARCHIVE · ${col.year}`}
                            </span>
                            <b>{col.title}</b>
                            <small>
                              {done}/{col.postcards.length} postcards
                              {stampLabel ? ` · ${stampLabel}` : ' · Playable for Archive Stamp'}
                            </small>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              <p className="ip-cosmetic-note">
                Live Event completions earn a dated commemorative stamp; Archive completions earn a permanent Archive Stamp without affecting past competitions.
              </p>
            </div>
          )}

          {/* ---------- TAB 4: RACCOON WARDROBE ---------- */}
          {tab === 'wardrobe' && (
            <div className="ip-panel" role="tabpanel">
              <div className="ip-wardrobe-stage">
                <RaccoonCompanion
                  variant="portrait"
                  mood={previewMood}
                  wardrobe={effectiveWardrobe}
                  hasSupporterPass={progress.hasSupporterPass}
                  size={124}
                />
                <div className="ip-mood-pills" role="group" aria-label="Preview raccoon expression">
                  {(
                    [
                      ['happy', 'Wave'],
                      ['celebrate', '3★ Cheer'],
                      ['sleepy', 'Nap'],
                      ['mail', 'Mail'],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      className={`ip-mood-pill ${previewMood === m ? 'is-on' : ''}`}
                      onClick={() => {
                        onTap();
                        setPreviewMood(m);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 99-County Grand Champion Outfit Spotlight */}
              <div className={`ip-champion-card ${championUnlocked ? 'is-unlocked' : 'is-locked'}`}>
                <div className="ip-champion-info">
                  <span className="ip-champion-kicker">
                    {championUnlocked ? '★ UNLOCKED' : '🔒 GRAND MILESTONE'}
                  </span>
                  <b>Iowa Champion Outfit</b>
                  <small>
                    {championUnlocked
                      ? 'Full 99-county gold hat, bandana, pack, basket & frame.'
                      : `Complete 99 Counties (${overview.countiesCompleted} / 99)`}
                  </small>
                </div>
                {championUnlocked ? (
                  <button
                    type="button"
                    className="ip-equip-btn"
                    disabled={championAlreadyEquipped}
                    onClick={() => {
                      onTap();
                      onEquipChampionOutfit();
                    }}
                  >
                    {championAlreadyEquipped ? 'Equipped' : 'Equip Full Set'}
                  </button>
                ) : (
                  <span className="ip-lock-pill">
                    <Lock size={12} /> 99 Counties
                  </span>
                )}
              </div>

              <div className="ip-slot-tabs" role="tablist" aria-label="Wardrobe categories">
                {WARDROBE_SLOTS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    role="tab"
                    aria-selected={wardrobeSlot === slot}
                    className={`ip-slot-pill ${wardrobeSlot === slot ? 'is-on' : ''}`}
                    onClick={() => {
                      onTap();
                      setWardrobeSlot(slot);
                    }}
                  >
                    {WARDROBE_SLOT_LABELS[slot]}
                  </button>
                ))}
              </div>

              <div className="ip-wardrobe-grid">
                {slotItems.map(({ item, unlocked, progressText }) => {
                  const isEquipped = effectiveWardrobe[item.slot] === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`ip-wardrobe-card ${unlocked ? 'is-unlocked' : 'is-locked'} ${isEquipped ? 'is-equipped' : ''}`}
                    >
                      <span
                        className="ip-wardrobe-swatch"
                        style={{ backgroundColor: item.swatch }}
                        aria-hidden="true"
                      >
                        {unlocked ? isEquipped ? <Check size={14} /> : null : <Lock size={13} />}
                      </span>
                      <div className="ip-wardrobe-copy">
                        <b>{item.name}</b>
                        <p>{item.description}</p>
                        {!unlocked && (
                          <span className="ip-wardrobe-req">
                            <Lock size={10} /> {item.unlockLabel}
                            {progressText ? ` · ${progressText}` : ''}
                          </span>
                        )}
                      </div>
                      {unlocked && (
                        <button
                          type="button"
                          className={`ip-equip-btn ${isEquipped ? 'is-equipped' : ''}`}
                          onClick={() => {
                            onTap();
                            onEquipItem(item.id);
                          }}
                        >
                          {isEquipped ? 'Equipped' : 'Equip'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <p className="ip-cosmetic-note">
                100% cosmetic keepsakes — zero extra Pop Cans, speed boosts, or leaderboard advantages.
              </p>
            </div>
          )}
        </div>

        {/* ---------- COUNTY STAMP DETAIL SUB-MODAL ---------- */}
        {selectedCounty && (
          <div
            className="ip-detail-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ip-detail-title"
            onClick={() => setSelectedCounty(null)}
          >
            <div className="ip-detail-card" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="sheet-close dm-close"
                onClick={() => setSelectedCounty(null)}
                aria-label="Close county stamp details"
              >
                <X size={16} />
              </button>
              <div className="ip-detail-head">
                <CountyStampArtwork
                  stamp={selectedCounty.stamp}
                  masteryTier={selectedCounty.masteryTier}
                  visited={selectedCounty.visited}
                  size={104}
                />
                <div>
                  <span className="ip-detail-eyebrow">
                    {selectedCounty.stamp.seat}, IA · {selectedCounty.stamp.postmarkCode}
                  </span>
                  <h3 id="ip-detail-title">{selectedCounty.stamp.label}</h3>
                  <p className="ip-detail-motif">{selectedCounty.stamp.motifTitle}</p>
                  {selectedCounty.published ? (
                    <div className="ip-detail-badges">
                      <span className={`ip-tier-pill tier-${selectedCounty.masteryTier}`}>
                        <Star size={11} fill="currentColor" />{' '}
                        {selectedCounty.completed
                          ? `${masteryTierLabel(selectedCounty.masteryTier)} · ${selectedCounty.starsEarned}/${selectedCounty.maxStars} ★`
                          : `${selectedCounty.levelsCleared}/${selectedCounty.totalLevels} Levels`}
                      </span>
                      {selectedCounty.completionDateLabel && (
                        <span className="ip-date-pill">{selectedCounty.completionDateLabel}</span>
                      )}
                    </div>
                  ) : (
                    <span className="ip-tier-pill tier-none">
                      All-99 Scrapbook · Campaign Coming Soon
                    </span>
                  )}
                </div>
              </div>

              {/* Official discovered postcards preview for published counties */}
              {selectedCounty.chapter && (
                <div className="ip-detail-postcards">
                  <h4>County Postcards ({selectedCounty.officialPostcardsCollected}/{selectedCounty.officialPostcardsTotal})</h4>
                  <div className="ip-detail-thumbs">
                    {selectedCounty.chapter.postcardIds.map((lvlId) => {
                      const lvl = levelsById.get(lvlId);
                      if (!lvl) return null;
                      const cleared = progress.cleared.includes(lvlId);
                      const src = photoUrl(lvl);
                      const stars = cleared ? levelStars(progress, lvl) : 0;
                      return (
                        <button
                          key={lvlId}
                          type="button"
                          className={`ip-detail-thumb ${cleared ? 'is-cleared' : 'is-locked'}`}
                          disabled={!cleared && lvlId > progress.unlockedLevel}
                          onClick={() => {
                            onTap();
                            setSelectedCounty(null);
                            onClose();
                            onPlayLevel(lvlId);
                          }}
                        >
                          {cleared && src ? (
                            <img src={src} alt={lvl.name} />
                          ) : (
                            <span className="ip-detail-thumb-lock">
                              <Lock size={14} />
                            </span>
                          )}
                          <span>{cleared ? lvl.name : `Stop ${lvl.chapterStep}`}</span>
                          {cleared && <small>{'★'.repeat(stars)}</small>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="ip-detail-actions">
                {(selectedCounty.visited || selectedCounty.completed || !selectedCounty.published) && (
                  <button
                    type="button"
                    className="chunky chunky-green"
                    onClick={() => {
                      onTap();
                      const countyName = selectedCounty.stamp.name;
                      const ch = selectedCounty.chapter ?? undefined;
                      setSelectedCounty(null);
                      onClose();
                      onOpenCountyAlbum(countyName, ch);
                    }}
                  >
                    <MapPin size={15} /> Open County Album
                  </button>
                )}
                {selectedCounty.completed && (
                  <button
                    type="button"
                    className="chunky chunky-blue"
                    disabled={sharingStamp}
                    onClick={() => void handleShareCountyStamp(selectedCounty)}
                  >
                    <Share2 size={15} /> {shareFeedback ?? (sharingStamp ? 'Creating…' : 'Share Stamp')}
                  </button>
                )}
                {!selectedCounty.published && (
                  <button
                    type="button"
                    className="chunky chunky-orange"
                    onClick={() => {
                      onTap();
                      const label = selectedCounty.stamp.label;
                      setSelectedCounty(null);
                      onClose();
                      onSharePhotoForCounty(
                        label,
                        `Help put ${label} on the 99-county Iowa scrapbook!`,
                      );
                    }}
                  >
                    + Share {selectedCounty.stamp.name} Photo
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
