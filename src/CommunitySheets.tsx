/*
 * Community Postcards & Neighbor Loop modals and profile panels:
 * - MyPostcardsModal ("My Postcards" status hub with In Review / Live / Featured / Needs a Tweak + Fix & Resubmit)
 * - CountyGalleryModal (99-County Community Gallery sheet with flip-able postcards & empty-state CTA)
 * - AuthorPostcardsModal ("More postcards by [Name]" drawer keyed by opaque public authorKey)
 * - ContributorBadgesSection (5 noncompetitive community badges, 0 Pop Cans)
 * - HomeCountyPickerCard (voluntary 99-county Home County picker, zero GPS + low-coverage hometown nudge)
 * - NotificationPrefsPanel (Push notification opt-in preferences backed by localStorage + Supabase)
 */
import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Bell,
  Camera,
  Check,
  Clock,
  Heart,
  Mail,
  MapPin,
  Play,
  RefreshCw,
  RotateCw,
  Share2,
  Sparkles,
  Star,
  User,
  X,
  XCircle,
} from 'lucide-react';
import {
  trackCommunityCountyGalleryOpened,
  trackCommunityHomeCountySet,
  trackCommunityPhotoPromptTapped,
  trackCommunityPostcardViewed,
  trackCommunityResubmitStarted,
} from './analytics';
import {
  countyCoverageTier,
  formatCommunityCountyLabel,
  normalizeCommunityCountyKey,
  photosByAuthor,
  photosForCounty,
  type CommunityPhoto,
} from './communityPhotos';
import {
  canShowCommunityPrompt,
  dismissCommunityPrompt,
} from './communityPrompts';
import {
  computeContributorStatsFromSubmissions,
  evaluateContributorBadges,
  highestBadgeForPublicAuthor,
  type ContributorBadgeDef,
} from './contributorBadges';
import { formatWeekRange, type FeaturedPuzzle } from './featured';
import { neighborDisplayName, resolvedThanksCount } from './neighborThanks';
import {
  fetchNotificationPrefsFromCloud,
  isPushTransportConfigured,
  loadNotificationPrefs,
  registerPushNotificationsIfConfigured,
  syncNotificationPrefsToCloud,
  type NotificationPrefs,
} from './notificationPrefs';
import { NeighborPostcardCard } from './Postcard';
import { ENABLE_SPONSORS } from './brand';
import { todayDateKey } from './progress';
import { SponsorLockup, useLiveSponsors } from './SponsorLockup';
import { resolveScreenPresentingSponsor } from './sponsors';
import { sharePostcardImageOrText } from './share';
import { IOWA_COUNTIES } from './SubmitPhotoModal';
import {
  isSubmissionUploading,
  submissionService,
  subscribeSubmissionUploads,
  type PhotoSubmission,
} from './submissions';
import { supabaseConfigured } from './supabase';

const COVERAGE_META: Record<
  ReturnType<typeof countyCoverageTier>,
  { label: string; tone: string }
> = {
  none: { label: 'Needs first postcard', tone: 'tier-none' },
  growing: { label: 'Growing collection', tone: 'tier-growing' },
  featured: { label: 'Featured neighbor county', tone: 'tier-featured' },
  thriving: { label: 'Thriving scrapbook', tone: 'tier-thriving' },
};

/* ---------- Contributor Badges Panel (0 Pop Cans / Noncompetitive) ---------- */

export function ContributorBadgesSection({
  submissions,
  compact = false,
}: {
  submissions: PhotoSubmission[];
  compact?: boolean;
}) {
  const stats = useMemo(() => computeContributorStatsFromSubmissions(submissions), [submissions]);
  const badges = useMemo(() => evaluateContributorBadges(stats), [stats]);
  const earnedCount = badges.filter((b) => b.earned).length;

  return (
    <section className={`contributor-badges-card ${compact ? 'is-compact' : ''}`} aria-label="Community Contributor Badges">
      <header className="contributor-badges-head">
        <div>
          <h3>
            <Award size={15} /> Community Badges
          </h3>
          <small>
            {earnedCount}/{badges.length} earned · pure recognition (0 Pop Cans)
          </small>
        </div>
      </header>
      <div className="contributor-badges-grid">
        {badges.map((badge) => (
          <div
            key={badge.id}
            className={`contributor-badge-tile ${badge.earned ? 'is-earned' : ''}`}
            title={badge.description}
          >
            <span className="contributor-badge-emoji" aria-hidden="true">
              {badge.icon}
            </span>
            <div className="contributor-badge-info">
              <b>{badge.title}</b>
              <span>{badge.description}</span>
              <div className="contributor-badge-meter">
                <div className="contributor-badge-track">
                  <div
                    className="contributor-badge-fill"
                    style={{ width: `${Math.round(badge.progressFraction * 100)}%` }}
                  />
                </div>
                <small>
                  {badge.earned ? 'Earned!' : `${Math.min(badge.current, badge.target)}/${badge.target}`}
                </small>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------- Voluntary Home County Selector (Zero GPS) ---------- */

export function HomeCountyPickerCard({
  homeCounty,
  communityPhotos,
  onSelectHomeCounty,
  onShareForCounty,
  onTap,
}: {
  homeCounty: string | null;
  communityPhotos: CommunityPhoto[];
  onSelectHomeCounty: (county: string | null) => void;
  onShareForCounty?: (county: string, context: string) => void;
  onTap?: () => void;
}) {
  const [nudgeDismissed, setNudgeDismissed] = useState(false);
  const cleanSelected = homeCounty ? homeCounty.replace(/ County$/i, '').trim() : '';
  const homePhotos = useMemo(
    () => (cleanSelected ? photosForCounty(communityPhotos, cleanSelected) : []),
    [communityPhotos, cleanSelected],
  );
  const fullCountyLabel = cleanSelected ? formatCommunityCountyLabel(cleanSelected) : '';
  const showLowCoverageNudge = Boolean(
    cleanSelected &&
      homePhotos.length < 3 &&
      !nudgeDismissed &&
      onShareForCounty &&
      canShowCommunityPrompt('home_county_nudge', cleanSelected),
  );

  return (
    <div className="home-county-card">
      <div className="home-county-head">
        <span className="home-county-title">
          <MapPin size={15} /> Home County <small>(Optional · No GPS)</small>
        </span>
      </div>
      <select
        id="community-home-county"
        name="homeCounty"
        className="home-county-select"
        aria-label="Choose your voluntary Iowa Home County"
        value={cleanSelected}
        onChange={(e) => {
          onTap?.();
          const val = e.target.value;
          const formatted = val ? `${val} County` : null;
          onSelectHomeCounty(formatted);
          setNudgeDismissed(false);
          if (formatted) {
            trackCommunityHomeCountySet({ county: formatted });
          }
        }}
      >
        <option value="">Choose your Iowa county…</option>
        {IOWA_COUNTIES.map((name) => (
          <option key={name} value={name}>
            {name} County
          </option>
        ))}
      </select>

      {showLowCoverageNudge && (
        <div className="home-county-nudge" role="status">
          <p>
            <b>{fullCountyLabel}</b>{' '}
            {homePhotos.length === 0
              ? 'has no neighbor postcards yet — help put your hometown on the map!'
              : `only has ${homePhotos.length} postcard${homePhotos.length === 1 ? '' : 's'} — help represent your hometown!`}
          </p>
          <div className="home-county-nudge-actions">
            <button
              type="button"
              className="community-nudge-cta"
              onClick={() => {
                onTap?.();
                trackCommunityPhotoPromptTapped({ moment: 'home_county_nudge', county: fullCountyLabel });
                dismissCommunityPrompt('home_county_nudge', cleanSelected);
                setNudgeDismissed(true);
                onShareForCounty?.(
                  fullCountyLabel,
                  `Represent ${fullCountyLabel}! Share a hometown favorite for Iowa's 99-county scrapbook.`,
                );
              }}
            >
              <Camera size={14} /> + Add {cleanSelected} Photo
            </button>
            <button
              type="button"
              className="community-nudge-dismiss"
              onClick={() => {
                dismissCommunityPrompt('home_county_nudge', cleanSelected);
                setNudgeDismissed(true);
              }}
              aria-label="Dismiss hometown nudge"
            >
              Not now
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Notification Preferences Opt-In Panel ---------- */

export function NotificationPrefsPanel({ onTap }: { onTap?: () => void }) {
  const [prefs, setPrefs] = useState<NotificationPrefs>(() => loadNotificationPrefs());
  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchNotificationPrefsFromCloud().then((loaded) => {
      if (!cancelled) setPrefs(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggle = async (key: 'postcardStatusAlerts' | 'thanksMilestoneDigests' | 'weeklyNeighborDrop') => {
    onTap?.();
    const next: NotificationPrefs = {
      ...prefs,
      [key]: !prefs[key],
      optInPrompted: true,
    };
    setPrefs(next);
    await syncNotificationPrefsToCloud(next);
    const reg = await registerPushNotificationsIfConfigured(next);
    if (reg.status === 'registered') {
      setStatusNote('Notification preferences saved.');
    } else if (next.postcardStatusAlerts || next.thanksMilestoneDigests || next.weeklyNeighborDrop) {
      setStatusNote(
        isPushTransportConfigured()
          ? 'Preferences saved.'
          : 'Saved! Push delivery activates automatically once mobile alerts go live.',
      );
    } else {
      setStatusNote('All community alerts paused.');
    }
  };

  return (
    <div className="notif-prefs-card" aria-label="Community Notification Preferences">
      <div className="notif-prefs-head">
        <Bell size={15} />
        <div>
          <b>Community Alerts</b>
          <small>Calm, milestone-only updates — never spammy</small>
        </div>
      </div>

      <label className="notif-pref-row">
        <span>
          <b>Postcard Approved &amp; Featured</b>
          <small>Know when your photo joins the album or Weekly Puzzle</small>
        </span>
        <input
          id="notif-postcard-status"
          name="postcardStatusAlerts"
          type="checkbox"
          checked={prefs.postcardStatusAlerts}
          onChange={() => void toggle('postcardStatusAlerts')}
        />
      </label>

      <label className="notif-pref-row">
        <span>
          <b>Thanks Milestone Digests</b>
          <small>Celebrate at 5, 10, 25 &amp; 50 neighbor hearts (not every tap)</small>
        </span>
        <input
          id="notif-thanks-milestone"
          name="thanksMilestoneDigests"
          type="checkbox"
          checked={prefs.thanksMilestoneDigests}
          onChange={() => void toggle('thanksMilestoneDigests')}
        />
      </label>

      <label className="notif-pref-row">
        <span>
          <b>Monday Weekly Neighbor Drop</b>
          <small>Optional Monday morning note for the new Weekly Puzzle</small>
        </span>
        <input
          id="notif-weekly-drop"
          name="weeklyNeighborDrop"
          type="checkbox"
          checked={prefs.weeklyNeighborDrop}
          onChange={() => void toggle('weeklyNeighborDrop')}
        />
      </label>

      {statusNote && <p className="notif-prefs-note">{statusNote}</p>}
    </div>
  );
}

/* ---------- "My Postcards" Status Hub Modal ---------- */

export function MyPostcardsModal({
  featured,
  communityPhotos,
  inviteCode,
  onSendNew,
  onFixResubmit,
  onReplayFeatured,
  onViewAuthor,
  onClose,
  onTap,
}: {
  featured: FeaturedPuzzle[];
  communityPhotos: CommunityPhoto[];
  inviteCode?: string | null;
  onSendNew: () => void;
  onFixResubmit: (submission: PhotoSubmission) => void;
  onReplayFeatured: (puzzle: FeaturedPuzzle) => void;
  onViewAuthor?: (authorKey: string | undefined, credit: string) => void;
  onClose: () => void;
  onTap: () => void;
}) {
  const [items, setItems] = useState<PhotoSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [, setUploadTick] = useState(0);
  const [inspecting, setInspecting] = useState<CommunityPhoto | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [sharedId, setSharedId] = useState<string | null>(null);

  const loadList = async () => {
    setLoading(true);
    try {
      const list = await submissionService().list();
      setItems(list);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadList();
    const unsubUploads = subscribeSubmissionUploads(() => setUploadTick((t) => t + 1));
    const onOnline = () => void loadList();
    window.addEventListener('online', onOnline);
    return () => {
      unsubUploads();
      window.removeEventListener('online', onOnline);
    };
  }, []);

  const toInspectablePhoto = (sub: PhotoSubmission): CommunityPhoto => {
    const liveMatch = communityPhotos.find((p) => p.submissionId === sub.id);
    if (liveMatch) return liveMatch;
    return {
      id: sub.id,
      submissionId: sub.id,
      title: sub.title,
      town: sub.town,
      county: formatCommunityCountyLabel(sub.county),
      story: sub.story,
      credit: sub.credit,
      photo: sub.photo,
      width: sub.width || 1080,
      height: sub.height || 810,
      showOnHome: true,
      showBetweenLevels: true,
      publishedAt: sub.createdAt,
      thanksCount: sub.thanksCount ?? 0,
      capturedSeason: sub.capturedSeason,
      authorKey: sub.authorKey,
      featuredDay: sub.featuredOn,
    };
  };

  const handleDirectShare = async (sub: PhotoSubmission) => {
    if (sharingId) return;
    onTap();
    setSharingId(sub.id);
    try {
      const photo = toInspectablePhoto(sub);
      const res = await sharePostcardImageOrText({
        photoUrl: photo.photo,
        title: photo.title,
        town: photo.town,
        county: photo.county,
        story: photo.story,
        credit: photo.credit,
        capturedSeason: photo.capturedSeason,
        inviteCode,
        surface: sub.featuredOn ? 'photo_featured' : 'photo_approved',
      });
      if (res.outcome === 'shared' || res.outcome === 'copied') {
        setSharedId(sub.id);
        window.setTimeout(() => setSharedId((cur) => (cur === sub.id ? null : cur)), 2200);
      }
    } finally {
      setSharingId(null);
    }
  };

  const inspectingBadge = inspecting
    ? highestBadgeForPublicAuthor(inspecting.authorKey, inspecting.credit, communityPhotos, featured)
    : null;

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="my-postcards-title" onClick={onClose}>
      <div className="settings-sheet my-postcards-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2 id="my-postcards-title">My Postcards</h2>
          <button className="sheet-close" onClick={onClose} aria-label="Close My Postcards">
            <X size={18} />
          </button>
        </div>

        <ContributorBadgesSection submissions={items} compact />

        {loading ? (
          <p className="my-postcards-empty">Checking your sent postcards…</p>
        ) : items.length === 0 ? (
          <div className="my-postcards-empty-card">
            <Camera size={32} />
            <h3>No postcards sent yet!</h3>
            <p>
              Share a photo from your Iowa town to earn <b>+100 Coins + 1 Sweet Corn</b> when approved — and a chance
              to be the <b>Weekly Neighbor Puzzle</b> (+250 Coins).
            </p>
            <button
              type="button"
              className="chunky chunky-green"
              onClick={() => {
                onTap();
                onClose();
                onSendNew();
              }}
            >
              <Mail size={17} /> + Share a Postcard
            </button>
          </div>
        ) : (
          <div className="my-postcards-list">
            {items.map((sub) => {
              const matchedFeatured = sub.featuredOn
                ? featured.find((f) => f.day === sub.featuredOn || f.submissionId === sub.id)
                : featured.find((f) => f.submissionId === sub.id);
              const liveMatch = communityPhotos.find((p) => p.submissionId === sub.id);
              const liveThanks = Math.max(
                sub.thanksCount ?? 0,
                liveMatch?.thanksCount ?? 0,
                matchedFeatured?.thanksCount ?? 0,
                resolvedThanksCount(`sub:${sub.id}`, 0),
              );
              const isFeatured = Boolean(sub.featuredOn || matchedFeatured);
              const isLive = Boolean(sub.galleryPublished || liveMatch || sub.status === 'approved');
              const isRejected = sub.status === 'rejected' && !isFeatured && !isLive;
              const isUploadingNow = !isFeatured && !isLive && !isRejected && isSubmissionUploading(sub.id);
              const isWaitingConnection =
                !isFeatured && !isLive && !isRejected && !isUploadingNow && supabaseConfigured && !sub.synced;
              const countyShort = sub.county.replace(/ County$/i, '').trim() || 'Iowa';

              return (
                <article
                  key={sub.id}
                  className={`my-postcard-row ${
                    isFeatured
                      ? 'is-featured'
                      : isLive
                        ? 'is-live'
                        : isRejected
                          ? 'is-rejected'
                          : 'is-pending'
                  }`}
                >
                  <div className="my-postcard-top">
                    <button
                      type="button"
                      className="my-postcard-thumb"
                      style={{ backgroundImage: `url(${liveMatch?.photo || sub.photo})` }}
                      onClick={() => {
                        onTap();
                        const p = toInspectablePhoto(sub);
                        trackCommunityPostcardViewed({
                          source: 'my_postcards',
                          county: p.county,
                          postcard_id: p.id,
                        });
                        setInspecting(p);
                      }}
                      aria-label={`Inspect ${sub.title}`}
                    />
                    <div className="my-postcard-meta">
                      <b>{sub.title}</b>
                      <small>
                        {sub.town ? `${sub.town} · ` : ''}
                        {formatCommunityCountyLabel(sub.county)}
                      </small>

                      {isFeatured ? (
                        <span className="my-postcard-badge is-featured">
                          <Star size={11} fill="currentColor" /> Featured —{' '}
                          {formatWeekRange(sub.featuredOn || matchedFeatured!.day)}
                        </span>
                      ) : isLive ? (
                        <span className="my-postcard-badge is-live">
                          <Check size={11} strokeWidth={3} /> Live in {countyShort} County
                        </span>
                      ) : isRejected ? (
                        <span className="my-postcard-badge is-rejected">
                          <XCircle size={11} /> Needs a Tweak
                        </span>
                      ) : isUploadingNow ? (
                        <span className="my-postcard-badge is-pending">
                          <RefreshCw size={11} /> Uploading…
                        </span>
                      ) : isWaitingConnection ? (
                        <span className="my-postcard-badge is-pending">
                          <Clock size={11} /> Saved on device (waiting for connection)
                        </span>
                      ) : (
                        <span className="my-postcard-badge is-pending">
                          <Clock size={11} /> In Review
                        </span>
                      )}
                    </div>
                  </div>

                  {!isFeatured && !isLive && !isRejected && (
                    <p className="my-postcard-note">
                      {isUploadingNow
                        ? 'Sending your postcard now…'
                        : isWaitingConnection
                          ? 'Safely saved on your device — we will upload it automatically once you are back online.'
                          : 'Usually reviewed within 24–48 hours. Hang tight, neighbor!'}
                    </p>
                  )}

                  {isRejected && (
                    <div className="my-postcard-tweak-box">
                      <p>
                        {sub.rejectionReason ||
                          sub.reviewNote ||
                          'Try a brighter, wider Iowa photo without faces or license plates.'}
                      </p>
                      <button
                        type="button"
                        className="my-postcard-btn is-resubmit"
                        onClick={() => {
                          onTap();
                          trackCommunityResubmitStarted({
                            county: sub.county,
                            had_reason: Boolean(sub.rejectionReason || sub.reviewNote),
                          });
                          onClose();
                          onFixResubmit(sub);
                        }}
                      >
                        <RefreshCw size={13} /> Fix &amp; Resubmit
                      </button>
                    </div>
                  )}

                  {(isLive || isFeatured) && (
                    <div className="my-postcard-actions">
                      <span className="my-postcard-thanks-pill" aria-label={`${liveThanks} neighbor thanks`}>
                        <Heart size={13} fill={liveThanks > 0 ? 'currentColor' : 'none'} />{' '}
                        {liveThanks.toLocaleString()} {liveThanks === 1 ? 'Thank' : 'Thanks'}
                      </span>
                      <button
                        type="button"
                        className="my-postcard-btn"
                        onClick={() => {
                          onTap();
                          const p = toInspectablePhoto(sub);
                          trackCommunityPostcardViewed({
                            source: 'my_postcards',
                            county: p.county,
                            postcard_id: p.id,
                          });
                          setInspecting(p);
                        }}
                      >
                        <RotateCw size={13} /> Flip
                      </button>
                      <button
                        type="button"
                        className="my-postcard-btn is-share"
                        disabled={sharingId === sub.id}
                        onClick={() => void handleDirectShare(sub)}
                      >
                        <Share2 size={13} /> {sharedId === sub.id ? 'Shared!' : 'Share'}
                      </button>
                      {matchedFeatured && matchedFeatured.day <= todayDateKey() && (
                        <button
                          type="button"
                          className="my-postcard-btn is-play"
                          onClick={() => {
                            onTap();
                            onClose();
                            onReplayFeatured(matchedFeatured);
                          }}
                        >
                          <Play size={12} fill="currentColor" /> Replay
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        <div className="sheet-actions my-postcards-footer">
          <button
            type="button"
            className="chunky chunky-green"
            onClick={() => {
              onTap();
              onClose();
              onSendNew();
            }}
          >
            <Camera size={17} /> + Share a Postcard
          </button>
        </div>
      </div>

      {inspecting && (
        <div
          className="overlay neighbor-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setInspecting(null)}
        >
          <NeighborPostcardCard
            photo={inspecting}
            titleId="my-postcard-inspect-title"
            eyebrow={inspecting.featuredDay ? 'Featured Neighbor Keepsake' : 'My Live Postcard'}
            stampSublabel="KEEPSAKE"
            badge={inspectingBadge}
            inviteCode={inviteCode}
            onViewAuthor={onViewAuthor}
            onTap={onTap}
            onClose={() => setInspecting(null)}
          />
        </div>
      )}
    </div>
  );
}

/* ---------- County Community Gallery Modal ---------- */

export function CountyGalleryModal({
  county,
  communityPhotos,
  featured,
  inviteCode,
  isPlayableChapter,
  onJumpToChapter,
  onAddPhoto,
  onViewAuthor,
  onClose,
  onTap,
}: {
  county: string;
  communityPhotos: CommunityPhoto[];
  featured: FeaturedPuzzle[];
  inviteCode?: string | null;
  isPlayableChapter?: boolean;
  onJumpToChapter?: () => void;
  onAddPhoto: (county: string, promptContext?: string) => void;
  onViewAuthor?: (authorKey: string | undefined, credit: string) => void;
  onClose: () => void;
  onTap: () => void;
}) {
  const fullCounty = formatCommunityCountyLabel(county);
  const shortCounty = fullCounty.replace(/ County$/i, '');
  const countyKey = normalizeCommunityCountyKey(county);
  const photos = useMemo(() => photosForCounty(communityPhotos, county), [communityPhotos, county]);
  const hasFeatured = useMemo(
    () =>
      featured.some(
        (f) => !f.sponsorId && !f.sponsorName && normalizeCommunityCountyKey(f.county) === countyKey,
      ),
    [featured, countyKey],
  );
  const tier = countyCoverageTier(photos.length, hasFeatured);
  const tierMeta = COVERAGE_META[tier];

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [lowPromptDismissed, setLowPromptDismissed] = useState(false);
  const sponsorBundle = useLiveSponsors();
  const countyPresentingFlight = useMemo(
    () =>
      ENABLE_SPONSORS
        ? resolveScreenPresentingSponsor(sponsorBundle, {
            screen: 'county_gallery',
            county: fullCounty,
          }).flight
        : null,
    [sponsorBundle, fullCounty],
  );

  useEffect(() => {
    trackCommunityCountyGalleryOpened({
      county: fullCounty,
      photo_count: photos.length,
      source: 'map',
    });
  }, [fullCounty, photos.length]);

  const showLowCoveragePrompt =
    photos.length > 0 &&
    photos.length < 3 &&
    !lowPromptDismissed &&
    canShowCommunityPrompt('low_coverage_county', countyKey);

  const activePhoto = selectedIndex !== null ? photos[selectedIndex] ?? null : null;
  const activeBadge: ContributorBadgeDef | null = activePhoto
    ? highestBadgeForPublicAuthor(activePhoto.authorKey, activePhoto.credit, communityPhotos, featured)
    : null;

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="county-gallery-title" onClick={onClose}>
      <div className="settings-sheet county-gallery-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2 id="county-gallery-title">{fullCounty}</h2>
          <button className="sheet-close" onClick={onClose} aria-label={`Close ${fullCounty} gallery`}>
            <X size={18} />
          </button>
        </div>

        <div className="county-gallery-subhead">
          <span className={`county-tier-pill ${tierMeta.tone}`}>
            <Sparkles size={12} /> {tierMeta.label}
          </span>
          <span className="county-gallery-count">
            {photos.length} {photos.length === 1 ? 'neighbor postcard' : 'neighbor postcards'}
          </span>
        </div>

        {ENABLE_SPONSORS && countyPresentingFlight && (
          <div className="hometown-sponsor-wrap" style={{ marginBottom: 10 }}>
            <SponsorLockup
              flight={countyPresentingFlight}
              surface="county_gallery"
              variant="postage"
              occluded={selectedIndex !== null}
              prefixLabel={`${shortCounty} County presented by`}
            />
          </div>
        )}

        {isPlayableChapter && onJumpToChapter && (
          <button
            type="button"
            className="county-jump-btn"
            onClick={() => {
              onTap();
              onClose();
              onJumpToChapter();
            }}
          >
            <MapPin size={14} /> Jump to {shortCounty} County Road-Trip Levels
          </button>
        )}

        {photos.length === 0 ? (
          <div className="county-gallery-empty">
            <span className="county-gallery-empty-icon" aria-hidden="true">
              <Camera size={32} />
            </span>
            <h3>Put {shortCounty} County on the map!</h3>
            <p>
              No neighbor postcards from <b>{fullCounty}</b> yet — be the first to share a local park, main street,
              barn, or favorite Iowa view!
            </p>
            <button
              type="button"
              className="chunky chunky-green"
              onClick={() => {
                onTap();
                trackCommunityPhotoPromptTapped({ moment: 'low_coverage_county', county: fullCounty });
                onClose();
                onAddPhoto(fullCounty, `Be the first neighbor to put ${fullCounty} on the Iowa map!`);
              }}
            >
              <Camera size={17} /> + Add {shortCounty} Photo
            </button>
          </div>
        ) : (
          <>
            <div className="county-gallery-grid">
              {photos.map((photo, idx) => {
                const thanks = resolvedThanksCount(
                  photo.submissionId ? `sub:${photo.submissionId}` : `photo:${photo.id}`,
                  photo.thanksCount ?? 0,
                );
                return (
                  <button
                    key={photo.id}
                    type="button"
                    className="county-gallery-tile"
                    onClick={() => {
                      onTap();
                      trackCommunityPostcardViewed({
                        source: 'county_gallery',
                        county: photo.county,
                        postcard_id: photo.id,
                      });
                      setSelectedIndex(idx);
                    }}
                  >
                    <span className="county-gallery-photo" style={{ backgroundImage: `url(${photo.photo})` }}>
                      {thanks > 0 && (
                        <span className="county-gallery-hearts">♥ {thanks.toLocaleString()}</span>
                      )}
                      {photo.featuredDay && (
                        <span className="county-gallery-ribbon" title="Weekly Neighbor Spotlight">
                          <Star size={11} fill="currentColor" />
                        </span>
                      )}
                    </span>
                    <span className="county-gallery-caption">
                      <b>{photo.title}</b>
                      <small>{photo.credit}</small>
                    </span>
                  </button>
                );
              })}
            </div>

            {showLowCoveragePrompt && (
              <div className="community-context-nudge" role="status">
                <p>
                  {fullCounty} has {photos.length} postcard{photos.length === 1 ? '' : 's'} — know another great local
                  spot?
                </p>
                <div className="home-county-nudge-actions">
                  <button
                    type="button"
                    className="community-nudge-cta"
                    onClick={() => {
                      onTap();
                      trackCommunityPhotoPromptTapped({ moment: 'low_coverage_county', county: fullCounty });
                      dismissCommunityPrompt('low_coverage_county', countyKey);
                      onClose();
                      onAddPhoto(fullCounty, `Help grow ${fullCounty}'s postcard collection!`);
                    }}
                  >
                    <Camera size={13} /> + Add {shortCounty} Photo
                  </button>
                  <button
                    type="button"
                    className="community-nudge-dismiss"
                    onClick={() => {
                      dismissCommunityPrompt('low_coverage_county', countyKey);
                      setLowPromptDismissed(true);
                    }}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            <div className="sheet-actions">
              <button
                type="button"
                className="chunky chunky-green"
                onClick={() => {
                  onTap();
                  onClose();
                  onAddPhoto(fullCounty, `Share another favorite view from ${fullCounty}!`);
                }}
              >
                <Camera size={17} /> + Add {shortCounty} Photo
              </button>
            </div>
          </>
        )}
      </div>

      {activePhoto && (
        <div
          className="overlay neighbor-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedIndex(null)}
        >
          <NeighborPostcardCard
            photo={activePhoto}
            titleId="county-gallery-inspect-title"
            eyebrow={`${shortCounty} County Postcard`}
            stampSublabel={shortCounty.toUpperCase().slice(0, 12)}
            badge={activeBadge}
            inviteCode={inviteCode}
            onViewAuthor={(aKey, aCredit) => {
              setSelectedIndex(null);
              onViewAuthor?.(aKey, aCredit);
            }}
            onTap={onTap}
            onClose={() => setSelectedIndex(null)}
          />
        </div>
      )}
    </div>
  );
}

/* ---------- "More postcards by [Name]" Author Drawer Modal ---------- */

export function AuthorPostcardsModal({
  authorKey,
  credit,
  communityPhotos,
  featured,
  inviteCode,
  onClose,
  onTap,
}: {
  authorKey?: string;
  credit: string;
  communityPhotos: CommunityPhoto[];
  featured: FeaturedPuzzle[];
  inviteCode?: string | null;
  onClose: () => void;
  onTap: () => void;
}) {
  const shortName = neighborDisplayName(credit);
  const authorPhotos = useMemo(
    () => photosByAuthor(communityPhotos, { authorKey, credit }),
    [communityPhotos, authorKey, credit],
  );
  const badge = useMemo(
    () => highestBadgeForPublicAuthor(authorKey, credit, communityPhotos, featured),
    [authorKey, credit, communityPhotos, featured],
  );
  const [inspecting, setInspecting] = useState<CommunityPhoto | null>(null);

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="author-drawer-title" onClick={onClose}>
      <div className="settings-sheet county-gallery-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2 id="author-drawer-title">
            <User size={18} /> Postcards by {shortName}
          </h2>
          <button className="sheet-close" onClick={onClose} aria-label="Close neighbor postcards">
            <X size={18} />
          </button>
        </div>

        <div className="author-drawer-sub">
          <span>
            {authorPhotos.length} {authorPhotos.length === 1 ? 'approved postcard' : 'approved postcards'}
          </span>
          {badge && (
            <span className="contributor-badge-pill" title={badge.description}>
              <span aria-hidden="true">{badge.icon}</span> {badge.title}
            </span>
          )}
        </div>

        {authorPhotos.length === 0 ? (
          <p className="my-postcards-empty">More postcards from {shortName} will appear here as they go live!</p>
        ) : (
          <div className="county-gallery-grid">
            {authorPhotos.map((photo) => (
              <button
                key={photo.id}
                type="button"
                className="county-gallery-tile"
                onClick={() => {
                  onTap();
                  trackCommunityPostcardViewed({
                    source: 'author_drawer',
                    county: photo.county,
                    postcard_id: photo.id,
                  });
                  setInspecting(photo);
                }}
              >
                <span className="county-gallery-photo" style={{ backgroundImage: `url(${photo.photo})` }} />
                <span className="county-gallery-caption">
                  <b>{photo.title}</b>
                  <small>{photo.county}</small>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {inspecting && (
        <div
          className="overlay neighbor-modal-overlay"
          role="dialog"
          aria-modal="true"
          onClick={() => setInspecting(null)}
        >
          <NeighborPostcardCard
            photo={inspecting}
            titleId="author-inspect-title"
            eyebrow={`Shared by ${shortName}`}
            stampSublabel="NEIGHBOR"
            badge={badge}
            inviteCode={inviteCode}
            onTap={onTap}
            onClose={() => setInspecting(null)}
          />
        </div>
      )}
    </div>
  );
}
