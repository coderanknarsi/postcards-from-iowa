/*
 * Daily Mail (Rural Mailbox), Complementary Daily Missions, Great Iowa Road Trip (7-Day Weekly Track),
 * and Compact Victory Overlapping Progress Bars (Gameplay Project 9).
 */
import { useEffect, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Compass,
  Gift,
  Mail,
  MapPin,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { DieselCan } from './diesel';
import { useNow } from './diesel';
import {
  commemorativeStampForMailCycle,
  DAILY_MAIL_DAYS,
  DAILY_MISSION_ECONOMY,
  dailyMailPayoutFor,
  stampById,
  WEEKLY_ROADTRIP_STOPS,
  weeklyStampForWeekKey,
  type EconomyPayout,
  type WeeklyRoadTripStopSpec,
} from './economyConfig';
import {
  canClaimDailyMailToday,
  canClaimDailyMissionBonus,
  countUnconfirmedLocalMetaClaims,
  previewTodayDailyMail,
  settleMetaPeriods,
  type DailyMailInboxItem,
  type MetaProgressionState,
  type VictoryProgressBar,
} from './metaProgression';
import type { PhotoXpNotice } from './progress';
import { RaccoonCompanion } from './RaccoonCompanion';
import type { RaccoonWardrobeLoadout } from './raccoonWardrobe';
import { dailyResetRemainingMs, formatPeriodCountdown, periodResetInfo } from './xp';

export type DailyMailTab = 'mail' | 'missions' | 'roadtrip';

/* ---------- Themed Vintage Rural Mailbox Button on Home ---------- */

function RuralMailboxSvg({ flagUp }: { flagUp: boolean }) {
  return (
    <svg className="daily-mailbox-svg" viewBox="0 0 64 64" width="56" height="56" aria-hidden="true">
      <defs>
        <radialGradient id="mailboxMedallion" cx="50%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#fffdf6" />
          <stop offset="70%" stopColor="#f8e3b8" />
          <stop offset="100%" stopColor="#e5b970" />
        </radialGradient>
        <linearGradient id="mailboxBody" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff9ec" />
          <stop offset="55%" stopColor="#efe2c4" />
          <stop offset="100%" stopColor="#d3ba8f" />
        </linearGradient>
      </defs>
      {/* Cream & wood medallion */}
      <circle cx="32" cy="32" r="29" fill="#fff7e3" stroke="#8c4e1c" strokeWidth="2.4" />
      <circle cx="32" cy="32" r="24.5" fill="url(#mailboxMedallion)" stroke="#cf8d31" strokeWidth="1.5" />
      {/* Cedar post */}
      <rect x="29" y="42" width="6.5" height="14" rx="1.8" fill="#8b4d1e" stroke="#532a0c" strokeWidth="1.5" />
      <rect x="21" y="40.5" width="22" height="3.8" rx="1.5" fill="#a8642b" stroke="#532a0c" strokeWidth="1.4" />
      {/* Classic rounded rural mailbox */}
      <path
        d="M15 39 V26 C15 19.8 19.6 16.5 25.5 16.5 H41 C45.8 16.5 49 20.2 49 26 V39 Z"
        fill="url(#mailboxBody)"
        stroke="#5b3112"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Vintage front door arc */}
      <path
        d="M15 39 V26 C15 20.5 18.8 16.8 23.2 16.8 C27.6 16.8 31 20.5 31 26 V39 Z"
        fill="#d7c29b"
        stroke="#5b3112"
        strokeWidth="1.8"
      />
      {/* Tiny airmail stripe accent on mailbox side */}
      <path d="M33.5 29 H46" stroke="#c8432b" strokeWidth="2" strokeLinecap="round" />
      <path d="M33.5 33 H44" stroke="#2d6eb5" strokeWidth="1.8" strokeLinecap="round" />
      {/* Mail letter peeking out when waiting */}
      {flagUp && (
        <g transform="translate(10 23) rotate(-14)">
          <rect x="0" y="0" width="12" height="8.5" rx="1.5" fill="#fffdf8" stroke="#7c3d12" strokeWidth="1.2" />
          <path d="M0.8 1 L6 4.8 L11.2 1" fill="none" stroke="#c8432b" strokeWidth="1.2" />
        </g>
      )}
      {/* Articulated Red Flag (UP when mail is waiting, DOWN when caught up) */}
      <g
        className={`mailbox-flag ${flagUp ? 'is-up' : 'is-down'}`}
        transform={flagUp ? 'translate(41 28) rotate(0)' : 'translate(41 28) rotate(90)'}
      >
        <line x1="0" y1="0" x2="0" y2="-17" stroke="#b91c1c" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M0 -17 H9.5 V-10.5 H0 Z" fill="#dc2626" stroke="#7f1d1d" strokeWidth="1.2" strokeLinejoin="round" />
        <circle cx="0" cy="0" r="2.2" fill="#7f1d1d" />
      </g>
    </svg>
  );
}

export function DailyMailButton({
  waitingCount,
  dailyMailReady,
  hasSponsorAbove,
  onClick,
}: {
  waitingCount: number;
  dailyMailReady: boolean;
  hasSponsorAbove?: boolean;
  onClick: () => void;
}) {
  const flagUp = waitingCount > 0;
  return (
    <button
      type="button"
      className={`daily-gift-pin daily-mail-pin ${flagUp ? 'has-free' : ''} ${hasSponsorAbove ? 'has-sponsor-above' : ''}`}
      onClick={onClick}
      aria-label={
        dailyMailReady
          ? `Daily Mail: today's stamp is ready to collect (${waitingCount} waiting)`
          : flagUp
            ? `Daily Mail: ${waitingCount} reward or letter waiting`
            : 'Daily Mail: open Rural Mailbox, Daily Missions, and Weekly Road Trip'
      }
    >
      <span className="daily-gift-emblem">
        <RuralMailboxSvg flagUp={flagUp} />
        {flagUp && (
          <span className="daily-gift-alert" aria-hidden="true">
            {waitingCount > 9 ? '9+' : waitingCount}
          </span>
        )}
      </span>
      <span className="daily-gift-label">{dailyMailReady ? 'Mail Ready!' : 'Daily Mail'}</span>
    </button>
  );
}

/* ---------- Helper to format compact payout chips ---------- */

function formatPayoutSummary(payout: EconomyPayout): string {
  const parts: string[] = [];
  if (payout.coins > 0) parts.push(`+${payout.coins} Coins`);
  if (payout.boosters > 0) parts.push(`+${payout.boosters} Booster`);
  if (payout.sweetCorn > 0) parts.push(`+${payout.sweetCorn} Sweet Corn`);
  if (payout.stampId) parts.push('Keepsake Stamp');
  return parts.join(' + ') || 'Reward';
}

/* ---------- Illustrated Great Iowa Road Trip Winding Highway SVG ---------- */

function GreatIowaRoadTripMap({
  levelsCompleted,
  claimedStopIds,
}: {
  levelsCompleted: number;
  claimedStopIds: string[];
}) {
  const maxLevels = WEEKLY_ROADTRIP_STOPS[WEEKLY_ROADTRIP_STOPS.length - 1].levelsRequired;
  const fraction = Math.min(1, Math.max(0, levelsCompleted / Math.max(1, maxLevels)));
  // Smooth road coordinates matching the winding highway SVG path
  const stopsPos = [
    { x: 46, y: 86 },   // 3
    { x: 108, y: 58 },  // 7
    { x: 174, y: 82 },  // 12
    { x: 242, y: 46 },  // 20
    { x: 302, y: 66 },  // 30
  ];
  // Interpolate raccoon marker along the stops based on levelsCompleted
  const raccoonPos = (() => {
    if (levelsCompleted <= 0) return { x: 22, y: 94 };
    const thresholds = [0, ...WEEKLY_ROADTRIP_STOPS.map((s) => s.levelsRequired)];
    const pts = [{ x: 22, y: 94 }, ...stopsPos];
    for (let i = 1; i < thresholds.length; i += 1) {
      if (levelsCompleted <= thresholds[i]) {
        const span = Math.max(1, thresholds[i] - thresholds[i - 1]);
        const localT = (levelsCompleted - thresholds[i - 1]) / span;
        return {
          x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * localT,
          y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * localT,
        };
      }
    }
    return pts[pts.length - 1];
  })();

  return (
    <div className="roadtrip-scene-wrap" aria-label={`Great Iowa Road Trip: ${levelsCompleted} of ${maxLevels} levels this week`}>
      <svg className="roadtrip-scene-svg" viewBox="0 0 340 124" role="img" aria-hidden="true">
        <defs>
          <linearGradient id="rtSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#cde7fa" />
            <stop offset="100%" stopColor="#fef3d1" />
          </linearGradient>
          <linearGradient id="rtHills" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#85bf5a" />
            <stop offset="100%" stopColor="#4f8b37" />
          </linearGradient>
        </defs>
        <rect width="340" height="124" rx="14" fill="url(#rtSky)" />
        {/* Warm sun & rolling Iowa hills */}
        <circle cx="294" cy="24" r="14" fill="#fde047" opacity="0.9" />
        <path d="M0 72 Q85 44 175 64 T340 52 L340 124 L0 124 Z" fill="url(#rtHills)" />
        <path d="M0 90 Q110 70 215 88 T340 76 L340 124 L0 124 Z" fill="#5da03f" opacity="0.65" />
        {/* Little red barn & silo in distance */}
        <g transform="translate(126 30) scale(0.75)">
          <rect x="20" y="6" width="6" height="16" rx="2.5" fill="#f5ead4" stroke="#7c4a21" strokeWidth="1" />
          <path d="M2 14 L11 6 L20 14 V22 H2 Z" fill="#c83d2b" stroke="#6d1d13" strokeWidth="1.2" />
          <rect x="8.5" y="16" width="5" height="6" fill="#fff7e6" />
        </g>
        {/* Winding gravel Iowa road */}
        <path
          d="M 18 96 Q 68 84 108 58 T 174 82 T 242 46 T 308 66"
          fill="none"
          stroke="#6b431f"
          strokeWidth="15"
          strokeLinecap="round"
        />
        <path
          d="M 18 96 Q 68 84 108 58 T 174 82 T 242 46 T 308 66"
          fill="none"
          stroke="#f3dbb0"
          strokeWidth="10.5"
          strokeLinecap="round"
        />
        <path
          d="M 18 96 Q 68 84 108 58 T 174 82 T 242 46 T 308 66"
          fill="none"
          stroke="#c87d2e"
          strokeWidth="1.6"
          strokeDasharray="6 6"
          strokeLinecap="round"
        />

        {/* 5 Milepost stops */}
        {WEEKLY_ROADTRIP_STOPS.map((stop, idx) => {
          const pt = stopsPos[idx];
          const reached = levelsCompleted >= stop.levelsRequired;
          const claimed = claimedStopIds.includes(stop.id);
          return (
            <g key={stop.id} transform={`translate(${pt.x} ${pt.y})`}>
              <circle
                r="10"
                fill={claimed ? '#22a549' : reached ? '#f59e0b' : '#fff7e6'}
                stroke="#5b3112"
                strokeWidth="2"
              />
              <text
                y="3.5"
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="900"
                fill={claimed || reached ? '#fff' : '#6b431f'}
              >
                {claimed ? '✓' : stop.levelsRequired}
              </text>
            </g>
          );
        })}

        {/* Raccoon traveler marker along the highway */}
        <g transform={`translate(${raccoonPos.x} ${raccoonPos.y - 16})`}>
          <circle r="11" fill="#fffaf0" stroke="#c8432b" strokeWidth="2.2" />
          <path d="M-5 -4 L-6 -9 L-1 -6 Z" fill="#6f6a64" stroke="#2c221b" strokeWidth="0.9" />
          <path d="M5 -4 L6 -9 L1 -6 Z" fill="#6f6a64" stroke="#2c221b" strokeWidth="0.9" />
          <ellipse cx="0" cy="0.5" rx="6.5" ry="5.5" fill="#9c968e" stroke="#2c221b" strokeWidth="1" />
          <ellipse cx="-2.4" cy="-0.3" rx="2.3" ry="1.6" fill="#2d2520" />
          <ellipse cx="2.4" cy="-0.3" rx="2.3" ry="1.6" fill="#2d2520" />
          <circle cx="-2.2" cy="-0.3" r="0.8" fill="#fff" />
          <circle cx="2.2" cy="-0.3" r="0.8" fill="#fff" />
          <circle cx="0" cy="1.8" r="1" fill="#1d1510" />
        </g>
      </svg>

      <div className="roadtrip-progress-caption">
        <span>
          <b>{levelsCompleted}</b> / {maxLevels} puzzles this week
        </span>
        <span>{Math.round(fraction * 100)}% of weekly route</span>
      </div>
    </div>
  );
}

/* ---------- Unified 3-Tab Rural Mailbox Modal ---------- */

export function DailyMailModal({
  meta,
  inbox,
  initialTab = 'mail',
  claiming,
  wardrobe,
  hasSupporterPass = false,
  onClaimDailyMail,
  onClaimMission,
  onClaimMissionBonus,
  onClaimWeeklyStop,
  onMarkInboxRead,
  onOpenWeeklyPuzzle,
  onOpenHometownHub,
  onOpenSeasonal,
  onSharePhotoNotice,
  onClose,
}: {
  meta: MetaProgressionState;
  inbox: DailyMailInboxItem[];
  initialTab?: DailyMailTab;
  claiming: boolean;
  wardrobe?: RaccoonWardrobeLoadout | null;
  hasSupporterPass?: boolean;
  onClaimDailyMail: () => void;
  onClaimMission: (missionId: string) => void;
  onClaimMissionBonus: () => void;
  onClaimWeeklyStop: (stopId: WeeklyRoadTripStopSpec['id']) => void;
  onMarkInboxRead: (ids: string[]) => void;
  onOpenWeeklyPuzzle: () => void;
  onOpenHometownHub: () => void;
  onOpenSeasonal?: (collectionId: string) => void;
  onSharePhotoNotice: (notice: PhotoXpNotice) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<DailyMailTab>(initialTab);
  const now = useNow(15_000);
  const settled = settleMetaPeriods(meta, now);

  const mailReady = canClaimDailyMailToday(settled, now);
  const mailPreview = previewTodayDailyMail(settled);
  const dailyResetMs = dailyResetRemainingMs(now);
  const weekReset = periodResetInfo('week', now);
  const unreadInboxIds = inbox.filter((item) => item.unread).map((item) => item.id);

  // Mark inbox items read once the player views the Mail tab.
  useEffect(() => {
    if (tab === 'mail' && unreadInboxIds.length > 0) {
      onMarkInboxRead(unreadInboxIds);
    }
  }, [tab, unreadInboxIds.join(','), onMarkInboxRead]);

  const missionsClaimable =
    settled.dailyMissions.missions.filter((m) => !m.claimed && m.progress >= m.target).length +
    (canClaimDailyMissionBonus(settled, now) ? 1 : 0);
  const weeklyClaimable = WEEKLY_ROADTRIP_STOPS.filter(
    (s) =>
      settled.weeklyRoadTrip.levelsCompleted >= s.levelsRequired &&
      !settled.weeklyRoadTrip.claimedStopIds.includes(s.id),
  ).length;
  const mailBadgeCount = (mailReady ? 1 : 0) + unreadInboxIds.length;
  const completedMissionsCount = settled.dailyMissions.missions.filter((m) => m.progress >= m.target).length;
  const bonusReady = canClaimDailyMissionBonus(settled, now);
  const thisWeeksStamp = weeklyStampForWeekKey(settled.weeklyRoadTrip.weekKey);
  const unconfirmedLocalClaims = countUnconfirmedLocalMetaClaims(settled);
  const hasAnyClaims = settled.claimedRewardKeys.length > 0;

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="daily-mail-title" onClick={onClose}>
      <div className="daily-mail-modal" onClick={(e) => e.stopPropagation()}>
        <div className="postcard-airmail" aria-hidden="true" />
        <header className="dm-header">
          <div className="dm-title-group">
            <span className="dm-raccoon-carrier" aria-hidden="true">
              <RaccoonCompanion
                variant="portrait"
                mood="mail"
                wardrobe={wardrobe}
                hasSupporterPass={hasSupporterPass}
                size={46}
              />
            </span>
            <div>
              <h2 id="daily-mail-title" className="dm-title">
                Iowa Rural Mailbox
              </h2>
              <p className="dm-sub">
                {tab === 'roadtrip'
                  ? `Resets Mon 12am CT · ${formatPeriodCountdown(weekReset.remainingMs)}`
                  : `Resets midnight CT · ${formatPeriodCountdown(dailyResetMs)}`}
              </p>
            </div>
          </div>
          <button type="button" className="sheet-close dm-close" onClick={onClose} aria-label="Close Daily Mail">
            <X size={18} strokeWidth={2.8} />
          </button>
        </header>

        <nav className="dm-tabs" role="tablist" aria-label="Mailbox sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'mail'}
            className={`dm-tab ${tab === 'mail' ? 'is-active' : ''}`}
            onClick={() => setTab('mail')}
          >
            <Mail size={14} />
            <span>Daily Mail</span>
            {mailBadgeCount > 0 && <em className="dm-tab-pip">{mailBadgeCount}</em>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'missions'}
            className={`dm-tab ${tab === 'missions' ? 'is-active' : ''}`}
            onClick={() => setTab('missions')}
          >
            <CheckCircle2 size={14} />
            <span>Missions</span>
            {missionsClaimable > 0 && <em className="dm-tab-pip">{missionsClaimable}</em>}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'roadtrip'}
            className={`dm-tab ${tab === 'roadtrip' ? 'is-active' : ''}`}
            onClick={() => setTab('roadtrip')}
          >
            <Compass size={14} />
            <span>Road Trip</span>
            {weeklyClaimable > 0 && <em className="dm-tab-pip">{weeklyClaimable}</em>}
          </button>
        </nav>

        <div className="dm-body">
          {/* TAB 1: DAILY MAIL (Non-Punitive 7-Day Stamp Collection + Unified Inbox) */}
          {tab === 'mail' && (
            <div className="dm-panel">
              <div className="dm-stamp-card">
                <div className="dm-section-head">
                  <h3>7-Day Stamp Card · Cycle #{settled.dailyMail.cycleNumber}</h3>
                  <span className="dm-no-streak-pill">No streak loss</span>
                </div>
                <p className="dm-helper-line">
                  Miss a day? Your stamp card pauses right where you left off. Collect Day 7 for the permanent{' '}
                  <b>{commemorativeStampForMailCycle(settled.dailyMail.cycleNumber).title}</b> keepsake stamp!
                </p>

                <div className="dm-stamp-grid" role="list" aria-label="7-Day Daily Mail stamps">
                  {DAILY_MAIL_DAYS.map((spec, idx) => {
                    const payout = dailyMailPayoutFor(spec.day, settled.dailyMail.cycleNumber);
                    // Determine completed/current status relative to cycleDayIndex
                    const isTodayTarget = idx === settled.dailyMail.cycleDayIndex;
                    const isStamped = mailReady
                      ? idx < settled.dailyMail.cycleDayIndex
                      : settled.dailyMail.cycleDayIndex === 0
                        ? true
                        : idx < settled.dailyMail.cycleDayIndex;
                    const isDay7 = spec.day === 7;
                    return (
                      <div
                        key={spec.day}
                        role="listitem"
                        className={`dm-day-stamp ${isStamped ? 'is-stamped' : ''} ${isTodayTarget && mailReady ? 'is-ready' : ''} ${isDay7 ? 'is-day7' : ''}`}
                      >
                        <span className="dm-day-label">Day {spec.day}</span>
                        <span className="dm-day-reward">
                          {isStamped ? (
                            <Check size={16} strokeWidth={3} />
                          ) : payout.stampId ? (
                            <Award size={16} />
                          ) : payout.boosters > 0 ? (
                            <Gift size={15} />
                          ) : payout.sweetCorn > 0 ? (
                            <DieselCan count="+1" size={18} />
                          ) : (
                            <span className="coin-dot" />
                          )}
                          <b>
                            {payout.stampId
                              ? `+${payout.coins} & Stamp`
                              : payout.boosters > 0
                                ? '+1 Tool'
                                : payout.sweetCorn > 0
                                  ? `+${payout.coins} & Corn`
                                  : `+${payout.coins}`}
                          </b>
                        </span>
                      </div>
                    );
                  })}
                </div>

                {mailReady ? (
                  <button
                    type="button"
                    className="chunky chunky-green dm-claim-cta"
                    disabled={claiming}
                    onClick={onClaimDailyMail}
                  >
                    <Mail size={17} />
                    <span>
                      {claiming
                        ? 'Collecting…'
                        : `Collect Day ${mailPreview.dayNumber} · ${formatPayoutSummary(mailPreview.payout)}`}
                    </span>
                  </button>
                ) : (
                  <div className="dm-claimed-banner" role="status">
                    <Check size={16} strokeWidth={3} />
                    <span>
                      Today&apos;s mail collected! Next stamp arrives in <b>{formatPeriodCountdown(dailyResetMs)}</b>
                    </span>
                  </div>
                )}
              </div>

              {/* Unified Notification Inbox */}
              <div className="dm-inbox-section">
                <div className="dm-section-head">
                  <h3>Mailbox Letters &amp; Alerts</h3>
                  <span className="dm-inbox-count">{inbox.length} {inbox.length === 1 ? 'letter' : 'letters'}</span>
                </div>

                {inbox.length === 0 ? (
                  <p className="dm-inbox-empty">
                    All quiet on the gravel road! Approved neighbor photos, Featured Neighbor alerts, weekly spotlights,
                    and county milestones will arrive right here.
                  </p>
                ) : (
                  <ul className="dm-inbox-list">
                    {inbox.map((item) => (
                      <li key={item.id} className={`dm-inbox-item ${item.unread ? 'is-unread' : ''}`}>
                        {item.photoUrl && (
                          <img src={item.photoUrl} alt="" className="dm-inbox-thumb" />
                        )}
                        <div className="dm-inbox-copy">
                          <div className="dm-inbox-top">
                            <span className={`dm-inbox-badge kind-${item.kind}`}>{item.badge}</span>
                            {item.coins ? <span className="dm-inbox-reward">+{item.coins} Coins</span> : null}
                            {item.sweetCorn ? <span className="dm-inbox-reward">+{item.sweetCorn} Corn</span> : null}
                          </div>
                          <b>{item.title}</b>
                          <p>{item.body}</p>
                          {item.actionLabel && item.actionKind && (
                            <button
                              type="button"
                              className="dm-inbox-action"
                              onClick={() => {
                                if (item.actionKind === 'open_weekly') {
                                  onClose();
                                  onOpenWeeklyPuzzle();
                                } else if (item.actionKind === 'open_hometown') {
                                  onClose();
                                  onOpenHometownHub();
                                } else if (item.actionKind === 'open_seasonal' && item.seasonalCollectionId) {
                                  onClose();
                                  onOpenSeasonal?.(item.seasonalCollectionId);
                                } else if (item.actionKind === 'share_photo_notice' && item.photoNotice) {
                                  onSharePhotoNotice(item.photoNotice);
                                }
                              }}
                            >
                              {item.actionKind === 'share_photo_notice' ? <Share2 size={12} /> : <Sparkles size={12} />}
                              <span>{item.actionLabel}</span>
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: COMPLEMENTARY DAILY ROAD TRIP MISSIONS */}
          {tab === 'missions' && (
            <div className="dm-panel">
              <p className="dm-helper-line">
                3 complementary daily goals that progress together naturally in 2–3 puzzles — campaign levels, replays,
                and Weekly Puzzles all count.
              </p>

              <div className="dm-mission-list" role="list">
                {settled.dailyMissions.missions.map((m) => {
                  const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
                  const done = m.progress >= m.target;
                  return (
                    <div
                      key={m.id}
                      role="listitem"
                      className={`dm-mission-card ${done ? 'is-done' : ''} ${m.claimed ? 'is-claimed' : ''}`}
                    >
                      <div className="dm-mission-info">
                        <div className="dm-mission-row">
                          <b>{m.title}</b>
                          <span className="dm-mission-num">
                            {Math.min(m.progress, m.target).toLocaleString()} / {m.target.toLocaleString()}
                          </span>
                        </div>
                        <div className="dm-bar-track" aria-hidden="true">
                          <div className="dm-bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      {m.claimed ? (
                        <span className="dm-done-pill">
                          <Check size={14} strokeWidth={3} /> Done
                        </span>
                      ) : done ? (
                        <button
                          type="button"
                          className="dm-mini-claim-btn"
                          disabled={claiming}
                          onClick={() => onClaimMission(m.id)}
                        >
                          <span className="coin-dot" /> +{m.rewardCoins}
                        </button>
                      ) : (
                        <span className="dm-reward-tag">
                          <span className="coin-dot" /> +{m.rewardCoins}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className={`dm-bonus-box ${bonusReady ? 'is-ready' : ''} ${settled.dailyMissions.bonusClaimed ? 'is-claimed' : ''}`}>
                <div className="dm-bonus-copy">
                  <b>Daily Road Trip Bonus ({completedMissionsCount}/3)</b>
                  <span>Complete all 3 daily missions for +{DAILY_MISSION_ECONOMY.allCompleteBonusPayout.coins} bonus Coins!</span>
                </div>
                {settled.dailyMissions.bonusClaimed ? (
                  <span className="dm-done-pill">
                    <Check size={14} strokeWidth={3} /> Claimed
                  </span>
                ) : (
                  <button
                    type="button"
                    className={`dm-mini-claim-btn ${bonusReady ? '' : 'is-locked'}`}
                    disabled={!bonusReady || claiming}
                    onClick={onClaimMissionBonus}
                  >
                    <span className="coin-dot" /> +{DAILY_MISSION_ECONOMY.allCompleteBonusPayout.coins}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: THE GREAT IOWA ROAD TRIP (7-Day Weekly Track) */}
          {tab === 'roadtrip' && (
            <div className="dm-panel">
              <GreatIowaRoadTripMap
                levelsCompleted={settled.weeklyRoadTrip.levelsCompleted}
                claimedStopIds={settled.weeklyRoadTrip.claimedStopIds}
              />

              <p className="dm-helper-line">
                Every cleared puzzle — campaign, replays, or Weekly Neighbor Puzzles — moves your raccoon along this
                week&apos;s Iowa highway. Stop 5 earns the permanent <b>{thisWeeksStamp.title}</b> stamp!
              </p>

              <div className="dm-stops-list" role="list">
                {WEEKLY_ROADTRIP_STOPS.map((stop) => {
                  const reached = settled.weeklyRoadTrip.levelsCompleted >= stop.levelsRequired;
                  const claimed = settled.weeklyRoadTrip.claimedStopIds.includes(stop.id);
                  const payoutText = stop.id === 'destination_reached'
                    ? `+${stop.payout.coins} Coins & ${thisWeeksStamp.title} Stamp`
                    : formatPayoutSummary(stop.payout);
                  return (
                    <div
                      key={stop.id}
                      role="listitem"
                      className={`dm-stop-row ${reached ? 'is-reached' : ''} ${claimed ? 'is-claimed' : ''}`}
                    >
                      <span className="dm-stop-mile">{stop.levelsRequired}</span>
                      <div className="dm-stop-copy">
                        <b>{stop.title}</b>
                        <span>{payoutText}</span>
                      </div>
                      {claimed ? (
                        <span className="dm-done-pill">
                          <Check size={14} strokeWidth={3} /> Stamped
                        </span>
                      ) : reached ? (
                        <button
                          type="button"
                          className="dm-mini-claim-btn"
                          disabled={claiming}
                          onClick={() => onClaimWeeklyStop(stop.id)}
                        >
                          Claim
                        </button>
                      ) : (
                        <span className="dm-stop-left">
                          {stop.levelsRequired - settled.weeklyRoadTrip.levelsCompleted} left
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Permanent Keepsake Stamp Shelf */}
              <div className="dm-stamps-shelf">
                <div className="dm-section-head">
                  <h3>Permanent Collectible Stamps</h3>
                  <span className="dm-inbox-count">{settled.collectedStamps.length} collected</span>
                </div>
                {settled.collectedStamps.length === 0 ? (
                  <p className="dm-inbox-empty">
                    Finish Day 7 of Daily Mail or Stop 5 (30 levels) of the Great Iowa Road Trip to earn permanent
                    keepsake stamps that stay forever!
                  </p>
                ) : (
                  <div className="dm-shelf-grid">
                    {settled.collectedStamps.slice(-12).reverse().map((record) => {
                      const def = stampById(record.id);
                      return (
                        <div
                          key={record.id}
                          className="dm-keepsake-stamp"
                          style={{ borderColor: def?.accentColor ?? '#b45309' }}
                        >
                          <Award size={15} style={{ color: def?.accentColor ?? '#b45309' }} />
                          <b>{def?.title ?? 'Iowa Keepsake'}</b>
                          <small>{record.periodKey}</small>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <p className="dm-fairplay-foot">
          Fair Play: Daily Mail, Missions &amp; Road Trip award Coins, Boosters, Sweet Corn &amp; Stamps (0 Pop Cans).
          {hasAnyClaims && (
            <>
              {' · '}
              {unconfirmedLocalClaims > 0
                ? `${unconfirmedLocalClaims} recent ${unconfirmedLocalClaims === 1 ? 'claim' : 'claims'} saved on this device only`
                : 'Account claims synced'}
            </>
          )}
        </p>
      </div>
    </div>
  );
}

/* ---------- Compact Overlapping Victory Progress Bars (Max 2) ---------- */

export function VictoryMetaProgressBars({ bars }: { bars: VictoryProgressBar[] }) {
  if (bars.length === 0) return null;
  return (
    <div className="vr-overlap-bars" aria-label="Road trip milestone progress">
      {bars.slice(0, 2).map((bar) => (
        <div
          key={bar.id}
          className={`vr-overlap-bar ${bar.justCompleted ? 'is-complete' : ''} track-${bar.track}`}
        >
          <div className="vr-overlap-top">
            <span className="vr-overlap-label">
              {bar.track === 'weekly_roadtrip' ? (
                <Compass size={12} />
              ) : bar.track === 'county_collection' ? (
                <MapPin size={12} />
              ) : bar.track === 'seasonal_collection' ? (
                <Sparkles size={12} />
              ) : (
                <CheckCircle2 size={12} />
              )}
              <b>{bar.label}</b>
            </span>
            <span className="vr-overlap-detail">
              {bar.justCompleted ? (
                <em className="vr-overlap-ready">Ready · {bar.rewardHint}</em>
              ) : (
                bar.detail
              )}
            </span>
          </div>
          <div className="vr-overlap-track" aria-hidden="true">
            <div className="vr-overlap-fill" style={{ width: `${Math.round(bar.fraction * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
