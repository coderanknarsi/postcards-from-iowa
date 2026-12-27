/*
 * Playable Seasonal Postcard Scrapbook & Archive Modal (Gameplay Project 11).
 *
 * Used in both:
 * - Player App (from subtle Home live badge, Daily Mail, or My Iowa Passport Archive)
 * - Operations Console ("Player Album Preview" with `previewMode={true}`)
 *
 * Ad-density & fair-play compliance:
 * - Optional seasonal sponsor lockup renders ONLY on the album header/completion via the centralized
 *   resolver and collapses cleanly to nothing when unsponsored.
 * - Seasonal plays award 0 competitive Pop Cans (keeps Prize Boards 100% fair).
 */
import { useMemo, useState } from 'react';
import {
  Archive,
  Award,
  Calendar,
  Check,
  MapPin,
  Play,
  Shirt,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { ENABLE_SPONSORS } from './brand';
import { RACCOON_WARDROBE_CATALOG } from './raccoonWardrobe';
import {
  formatSeasonalStampBadge,
  getSeasonalCollectionRecord,
  resolveEffectiveSeasonalStatus,
  resolveSeasonalCollectionSponsor,
  SEASONAL_POSTCARD_COINS,
  SEASONAL_THEMES,
  type SeasonalCollection,
  type SeasonalPostcardItem,
  type SeasonalProgressState,
} from './seasonalCollections';
import { SponsorLockup } from './SponsorLockup';
import type { LiveSponsorBundle } from './sponsors';

function resolveSeasonalPhotoSrc(photo: string): string | null {
  const clean = (photo ?? '').trim();
  if (!clean) return null;
  if (/^(https?:|data:|blob:|\/)/i.test(clean)) return clean;
  return `${import.meta.env.BASE_URL}${clean}`;
}

function formatShortWindow(startsOn: string, endsOn: string): string {
  const fmt = (isoDate: string) => {
    const parsed = Date.parse(`${isoDate}T12:00:00Z`);
    if (!Number.isFinite(parsed)) return isoDate;
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(parsed));
  };
  return `${fmt(startsOn)} – ${fmt(endsOn)}`;
}

export interface SeasonalAlbumModalProps {
  collection: SeasonalCollection;
  allCollections?: readonly SeasonalCollection[];
  seasonalProgress: SeasonalProgressState;
  sponsorBundle?: LiveSponsorBundle | null;
  previewMode?: boolean;
  onSelectCollection?: (collectionId: string) => void;
  onPlayPostcard?: (collection: SeasonalCollection, postcard: SeasonalPostcardItem) => void;
  onOpenWardrobe?: () => void;
  onTap?: () => void;
  onClose: () => void;
}

export function SeasonalAlbumModal({
  collection,
  allCollections = [],
  seasonalProgress,
  sponsorBundle,
  previewMode = false,
  onSelectCollection,
  onPlayPostcard,
  onOpenWardrobe,
  onTap,
  onClose,
}: SeasonalAlbumModalProps) {
  const [inspecting, setInspecting] = useState<SeasonalPostcardItem | null>(null);
  const theme = SEASONAL_THEMES[collection.themeId] ?? SEASONAL_THEMES.winter_frost;
  const effectiveStatus = resolveEffectiveSeasonalStatus(collection);
  const isLive = effectiveStatus === 'active';
  const record = getSeasonalCollectionRecord(seasonalProgress, collection.id);
  const totalCount = collection.postcards.length;
  const clearedCount = collection.postcards.filter((p) =>
    record.clearedPostcardIds.includes(p.id),
  ).length;
  const pct = totalCount > 0 ? Math.round((clearedCount / totalCount) * 100) : 0;
  const isComplete = Boolean(record.completionMode);
  const stampBadgeLabel = formatSeasonalStampBadge(record);

  const cosmeticReward = useMemo(
    () =>
      collection.rewardCosmeticId
        ? RACCOON_WARDROBE_CATALOG.find((i) => i.id === collection.rewardCosmeticId) ?? null
        : null,
    [collection.rewardCosmeticId],
  );

  // Strictly uses the centralized resolver — collapses to null when unsponsored.
  // Live players respect the global ENABLE_SPONSORS flag; Admin previewMode can inspect sponsor lockups before launch.
  const sponsorFlight = useMemo(
    () =>
      ENABLE_SPONSORS || previewMode
        ? resolveSeasonalCollectionSponsor(
            collection,
            sponsorBundle,
            isComplete ? 'seasonal_album_complete' : 'seasonal_album_header',
          )
        : null,
    [collection, sponsorBundle, isComplete, previewMode],
  );

  const orderedPostcards = useMemo(
    () => [...collection.postcards].sort((a, b) => a.order - b.order),
    [collection.postcards],
  );

  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="seasonal-album-title"
      onClick={onClose}
    >
      <div
        className="seasonal-album-modal"
        style={{ '--sa-accent': theme.accent, '--sa-bg': theme.surfaceBg } as React.CSSProperties}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="postcard-airmail" aria-hidden="true" />

        <header className="sa-header" style={{ background: theme.headerBg }}>
          <div className="sa-header-top">
            <span className={`sa-mode-pill ${isLive ? 'is-live' : 'is-archive'}`}>
              {isLive ? (
                <>
                  <Sparkles size={11} /> LIVE SEASONAL EVENT · {formatShortWindow(collection.startsOn, collection.endsOn)}
                </>
              ) : (
                <>
                  <Archive size={11} /> PASSPORT ARCHIVE · {collection.year}
                </>
              )}
            </span>
            <button
              type="button"
              className="sheet-close dm-close"
              onClick={onClose}
              aria-label="Close Seasonal Collection"
            >
              <X size={18} strokeWidth={2.8} />
            </button>
          </div>
          <div className="sa-title-row">
            <span className="sa-emoji" aria-hidden="true">
              {theme.badgeEmoji}
            </span>
            <div>
              <h2 id="seasonal-album-title" className="sa-title">
                {collection.title}
              </h2>
              {collection.subtitle && <p className="sa-sub">{collection.subtitle}</p>}
            </div>
          </div>
          {previewMode && (
            <span className="sa-preview-banner">Admin Player-Facing Album Preview</span>
          )}
        </header>

        {/* Optional Collection Switcher when multiple active/archived collections exist */}
        {allCollections.length > 1 && onSelectCollection && (
          <div className="sa-switcher" role="tablist" aria-label="Seasonal collections">
            {allCollections.map((item) => {
              const eff = resolveEffectiveSeasonalStatus(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={item.id === collection.id}
                  className={`sa-switch-pill ${item.id === collection.id ? 'is-on' : ''}`}
                  onClick={() => {
                    onTap?.();
                    setInspecting(null);
                    onSelectCollection(item.id);
                  }}
                >
                  <span>{SEASONAL_THEMES[item.themeId]?.badgeEmoji ?? '📮'}</span>
                  <span>{item.title}</span>
                  <em>{eff === 'active' ? 'Live' : item.year}</em>
                </button>
              );
            })}
          </div>
        )}

        <div className="sa-body">
          {/* Optional Seasonal Sponsor Lockup — collapses completely to nothing when unsponsored */}
          {sponsorFlight && (
            <div className="sa-sponsor-wrap">
              <SponsorLockup
                flight={sponsorFlight}
                surface="county_gallery"
                variant="quiet-line"
                occluded={Boolean(inspecting)}
              />
            </div>
          )}

          {collection.description && <p className="sa-description">{collection.description}</p>}

          {/* Scrapbook Progress & Commemorative Stamp Card */}
          <section className={`sa-stamp-banner ${record.completionMode ? `is-${record.completionMode}` : ''}`}>
            <div className="sa-stamp-emblem" aria-hidden="true">
              <Award size={26} />
            </div>
            <div className="sa-stamp-copy">
              <div className="sa-stamp-head">
                <b>{collection.stampTitle}</b>
                {stampBadgeLabel ? (
                  <span className={`sa-stamp-tag is-${record.completionMode}`}>
                    {stampBadgeLabel}
                  </span>
                ) : (
                  <span className="sa-stamp-tag is-pending">
                    {clearedCount}/{totalCount} Collected
                  </span>
                )}
              </div>
              <div className="sa-progress-track" aria-hidden="true">
                <span className="sa-progress-fill" style={{ width: `${pct}%` }} />
              </div>
              <small className="sa-stamp-hint">
                {record.completionMode === 'live'
                  ? 'Completed during the original live event! Permanent dated stamp saved to your Iowa Passport.'
                  : record.completionMode === 'archive'
                    ? 'Completed in the Passport Archive! Permanent Archive Stamp saved to your Iowa Passport.'
                    : isLive
                      ? `Complete all ${totalCount} postcards before ${collection.endsOn} for the dated Live Event Stamp.`
                      : `Complete all ${totalCount} archived postcards to earn the Passport Archive Stamp.`}
              </small>
              {cosmeticReward && (
                <div className="sa-cosmetic-reward-row">
                  <span className="sa-cosmetic-pill">
                    <Shirt size={12} />{' '}
                    {record.unlockedCosmeticId === cosmeticReward.id
                      ? `Unlocked: ${cosmeticReward.name}`
                      : `Completion Keepsake: ${cosmeticReward.name}`}
                  </span>
                  {record.unlockedCosmeticId === cosmeticReward.id && onOpenWardrobe && !previewMode && (
                    <button
                      type="button"
                      className="sa-wardrobe-link"
                      onClick={() => {
                        onTap?.();
                        onClose();
                        onOpenWardrobe();
                      }}
                    >
                      Equip
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Playable Seasonal Postcard Grid */}
          <div className="sa-grid">
            {orderedPostcards.map((card, idx) => {
              const cleared = record.clearedPostcardIds.includes(card.id);
              const stars = record.starsByPostcardId[card.id] ?? 0;
              const src = resolveSeasonalPhotoSrc(card.photo);
              return (
                <article
                  key={card.id}
                  className={`sa-card ${cleared ? 'is-cleared' : 'is-uncollected'}`}
                >
                  <div
                    className="sa-card-photo"
                    onClick={() => {
                      if (cleared) {
                        onTap?.();
                        setInspecting(card);
                      } else if (!previewMode && onPlayPostcard) {
                        onTap?.();
                        onPlayPostcard(collection, card);
                      }
                    }}
                  >
                    {src ? (
                      <img src={src} alt={card.title} className={cleared ? '' : 'is-veiled'} />
                    ) : (
                      <div className="sa-card-fallback">{card.title}</div>
                    )}
                    <span className="sa-card-num">#{idx + 1}</span>
                    {cleared && (
                      <span className="sa-card-check" aria-label="Collected">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                    {!cleared && (
                      <span className="sa-card-lock-chip">
                        <Calendar size={11} /> +{SEASONAL_POSTCARD_COINS} Coins
                      </span>
                    )}
                  </div>
                  <div className="sa-card-body">
                    <span className="sa-card-county">
                      <MapPin size={10} /> {card.county}
                    </span>
                    <b className="sa-card-title">{card.title}</b>
                    {cleared && stars > 0 && (
                      <span className="sa-card-stars" aria-label={`${stars} stars`}>
                        {Array.from({ length: stars }, (_, sIdx) => (
                          <Star key={sIdx} size={10} fill="currentColor" />
                        ))}
                      </span>
                    )}
                    <div className="sa-card-actions">
                      {!previewMode && onPlayPostcard ? (
                        <button
                          type="button"
                          className={`sa-play-btn ${cleared ? 'is-replay' : ''}`}
                          onClick={() => {
                            onTap?.();
                            onPlayPostcard(collection, card);
                          }}
                        >
                          <Play size={11} fill="currentColor" />
                          <span>{cleared ? 'Replay' : 'Play'}</span>
                        </button>
                      ) : (
                        <span className="sa-preview-pill">Playable Stop</span>
                      )}
                      {cleared && (
                        <button
                          type="button"
                          className="sa-story-btn"
                          onClick={() => {
                            onTap?.();
                            setInspecting(card);
                          }}
                        >
                          Story
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <p className="ip-cosmetic-note">
            Seasonal postcards award Passport stamps, cosmetics &amp; +{SEASONAL_POSTCARD_COINS} Coins on first clear — zero competitive Pop Cans.
          </p>
        </div>

        {/* Collected Seasonal Postcard Story Drawer */}
        {inspecting && (
          <div className="ip-detail-overlay" onClick={() => setInspecting(null)}>
            <div className="ip-detail-card" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="sheet-close dm-close"
                onClick={() => setInspecting(null)}
                aria-label="Close postcard story"
              >
                <X size={16} />
              </button>
              {resolveSeasonalPhotoSrc(inspecting.photo) && (
                <img
                  src={resolveSeasonalPhotoSrc(inspecting.photo)!}
                  alt={inspecting.title}
                  className="sa-inspect-img"
                />
              )}
              <span className="ip-detail-eyebrow">
                {inspecting.town ? `${inspecting.town} · ` : ''}
                {inspecting.county}
              </span>
              <h3 style={{ margin: '2px 0' }}>{inspecting.title}</h3>
              <p className="sa-inspect-caption">{inspecting.caption}</p>
              <small className="sa-inspect-credit">{inspecting.credit}</small>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
