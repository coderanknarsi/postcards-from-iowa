/*
 * Sponsored Prize Leaderboards, Join-the-Leaderboard enrollment, Official Prize Rules, and Winner Claim sheets.
 *
 * Strictly purchase-neutral: ranks on counted Pop Cans (up to 1,000/day from gameplay; county & approved/featured
 * photo milestones exempt). Coins, rewarded ads, and real-money items never grant Pop Cans or raise daily caps.
 */
import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  Clock,
  Edit3,
  Gift,
  HelpCircle,
  Lock,
  MapPin,
  RefreshCw,
  ScrollText,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  UserPlus,
  X,
} from 'lucide-react';
import { APP_NAME, ENABLE_SPONSORS } from './brand';
import { DieselCan, useNow } from './diesel';
import { LEVELS } from './game';
import {
  leaderboardService,
  SELF_FUNDED_PRIZES,
  type LeaderboardSnapshot,
  type PrizeAward,
  type PrizePayoutMethod,
  type SponsorPrize,
  type WinnersWallEntry,
} from './leaderboard';
import { buildPrizeWinShareText, shareContent, shareLinkWithInvite } from './share';
import { OffersModal } from './OffersModal';
import { NeighborInviteCard } from './NeighborInviteCard';
import { ContributorBadgesSection } from './CommunitySheets';
import type { PhotoSubmission } from './submissions';
import { PopCan } from './PopCan';
import { SponsorLockup, useLiveSponsors } from './SponsorLockup';
import { resolveScreenPresentingSponsor, type SponsorshipFlight } from './sponsors';
import {
  currentLevelId,
  formatCountdown,
  iowaRankTitle,
  lifetimeClearStats,
  MAX_SHOWDOWN_TICKETS,
  periodTally,
  settleShowdown,
  settleXpPeriods,
  SHOWDOWN_TICKET_COIN_COST,
  totalStars,
  type LeaderboardProfile,
  type Progress,
} from './progress';
import { SHOWDOWN_LEAGUES, SHOWDOWN_STREAK_LADDER } from './showdown';
import { IOWA_COUNTIES } from './SubmitPhotoModal';
import {
  DAILY_COUNTED_CAP,
  formatClearDuration,
  formatPeriodCountdown,
  MONTHLY_WINNER_COOLDOWN_DAYS,
  periodResetInfo,
  RANK_TIERS,
  rankForPopCans,
  suggestIowaHandle,
  validateHandle,
  WEEKLY_WINNER_COOLDOWN_DAYS,
  type LeaderboardPeriod,
  type LeaderboardScope,
} from './xp';

export type RanksSubTab = 'showdown' | 'leaderboard';

export function SupporterWaterDropBadge({ size = 13 }: { size?: number }) {
  return (
    <span
      className="supporter-drop-badge"
      title="Iowa Clean Water Pass Supporter"
      aria-label="Iowa Clean Water Pass Supporter"
    >
      <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
        <defs>
          <linearGradient id="cleanWaterDrop" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#5cc8ff" />
            <stop offset="100%" stopColor="#1b77d0" />
          </linearGradient>
        </defs>
        <path
          d="M8 1.2C8 1.2 3 6.7 3 10.2C3 13 5.24 15 8 15C10.76 15 13 13 13 10.2C13 6.7 8 1.2 8 1.2Z"
          fill="url(#cleanWaterDrop)"
          stroke="#0f4e8c"
          strokeWidth="1.1"
        />
        <path
          d="M6.1 8.4C5.4 9.5 5.4 11 6.3 12"
          fill="none"
          stroke="rgba(255,255,255,0.75)"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export const LEADERBOARD_UNLOCK = 10;

function MiniTractorAvatar() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {/* Pointed raccoon ears */}
      <path d="M9.5 16.5 L8.2 6.8 L17 11.2 Z" fill="#6f6a64" stroke="#2c221b" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M10.8 14.5 L10.2 9.4 L15 11.8 Z" fill="#f2d5c4" />
      <path d="M30.5 16.5 L31.8 6.8 L23 11.2 Z" fill="#6f6a64" stroke="#2c221b" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M29.2 14.5 L29.8 9.4 L25 11.8 Z" fill="#f2d5c4" />
      {/* Plump warm-grey raccoon face */}
      <ellipse cx="20" cy="22" rx="13.5" ry="11.6" fill="#9c968e" stroke="#2c221b" strokeWidth="1.8" />
      <ellipse cx="16.5" cy="15.8" rx="6.5" ry="3.2" fill="rgba(255,255,255,0.28)" />
      {/* Soft cream cheeks & forehead highlight */}
      <path d="M9 24.5 Q20 33.8 31 24.5 Q26 21 20 21.8 Q14 21 9 24.5 Z" fill="#f7f2ea" />
      {/* Classic dark bandit mask */}
      <ellipse cx="14.2" cy="20.4" rx="5.3" ry="3.8" transform="rotate(-14 14.2 20.4)" fill="#2d2520" />
      <ellipse cx="25.8" cy="20.4" rx="5.3" ry="3.8" transform="rotate(14 25.8 20.4)" fill="#2d2520" />
      {/* Bright friendly eyes with catchlights */}
      <circle cx="14.8" cy="20.2" r="2.2" fill="#ffffff" />
      <circle cx="25.2" cy="20.2" r="2.2" fill="#ffffff" />
      <circle cx="15.1" cy="20.4" r="1.25" fill="#17110d" />
      <circle cx="24.9" cy="20.4" r="1.25" fill="#17110d" />
      <circle cx="15.5" cy="19.8" r="0.5" fill="#ffffff" />
      <circle cx="25.3" cy="19.8" r="0.5" fill="#ffffff" />
      {/* Cream snout, glossy button nose & friendly smile */}
      <ellipse cx="20" cy="25.6" rx="5.2" ry="3.7" fill="#fffaf3" />
      <ellipse cx="20" cy="24.4" rx="2.3" ry="1.6" fill="#1d1510" />
      <circle cx="19.2" cy="23.9" r="0.55" fill="rgba(255,255,255,0.8)" />
      <path d="M17.4 27.6 Q20 29.8 22.6 27.6" fill="none" stroke="#2c221b" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function shortCounty(county: string): string {
  if (!county || county === 'Outside Iowa') return 'Outside IA';
  return county.replace(/ County$/i, '');
}

/* ---------- Pop Cans Visual Guide + Official Prize Rules Sheet ---------- */

const EARNING_GUIDE: ReadonlyArray<{ source: string; detail: string; amount: string; exempt?: boolean }> = [
  { source: 'First-time level clear', detail: 'Every new road-trip puzzle', amount: '+100' },
  { source: '3★ Clean Harvest bonus', detail: 'No boosters used (or upgrading 2★ → 3★)', amount: '+50' },
  { source: 'Iowa Showdown (1v1)', detail: 'Win 3 (+75) & Win 5 Blue Ribbon (+150)', amount: '+75–150' },
  { source: 'Weekly Puzzle', detail: '+10 per streak week (up to +70)', amount: '+150–220' },
  { source: "Neighbor's Postcard", detail: 'Featured community photo puzzle', amount: '+100' },
  { source: 'County Complete', detail: 'Finishing every stop in a county', amount: '+300', exempt: true },
  { source: 'Replaying cleared levels', detail: 'By difficulty · halves with boosters or repeats', amount: '+10–40' },
];

export function OfficialRulesModal({
  prize,
  currentPopCans = 0,
  initialTab = 'guide',
  onClose,
}: {
  prize?: SponsorPrize | null;
  currentPopCans?: number;
  initialTab?: 'guide' | 'rules';
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'guide' | 'rules'>(initialTab);
  const currentRank = rankForPopCans(currentPopCans);

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="rules-modal-title" onClick={onClose}>
      <div className="settings-sheet rules-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2 id="rules-modal-title">{tab === 'guide' ? 'Pop Cans & Prizes' : 'Official Prize Rules'}</h2>
          <button className="sheet-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="seg-row seg-small guide-tabs">
          <button type="button" className={tab === 'guide' ? 'on' : ''} onClick={() => setTab('guide')}>
            How It Works
          </button>
          <button type="button" className={tab === 'rules' ? 'on' : ''} onClick={() => setTab('rules')}>
            Official Rules
          </button>
        </div>

        {tab === 'guide' ? (
          <div className="guide-scroll">
            <div className="guide-hero">
              <PopCan size={34} />
              <div>
                <b>Save up Pop Cans as you play!</b>
                <span>
                  Inspired by Iowa&apos;s 5¢ can deposit tradition — Pop Cans are your free puzzle XP. You never spend
                  them, and nobody can buy them.
                </span>
              </div>
            </div>

            <h3 className="guide-heading">How You Earn Pop Cans</h3>
            <div className="guide-earn-list">
              {EARNING_GUIDE.map((row) => (
                <div key={row.source} className="guide-earn-row">
                  <div>
                    <b>{row.source}</b>
                    <small>
                      {row.detail}
                      {row.exempt ? ' · Bonus above daily cap!' : ''}
                    </small>
                  </div>
                  <span className="guide-earn-amt">
                    <PopCan size={13} /> {row.amount}
                  </span>
                </div>
              ))}
            </div>

            <div className="guide-callout">
              <b>Why is there a {DAILY_COUNTED_CAP.toLocaleString()}/day Prize Board cap?</b>
              <p>
                Up to <b>{DAILY_COUNTED_CAP.toLocaleString()} gameplay Pop Cans a day</b> count toward Weekly, Monthly,
                and Yearly Prize Boards (one-time county milestones always count on top). Daily Rewards, Sharing,
                Neighbor Invites, and approved Neighbor Postcard photos reward bonus <b>Coins, Boosters, or Sweet Corn</b>
                —never Pop Cans—so steady daily puzzle skill wins every board!
              </p>
            </div>

            <div className="guide-callout guide-callout-gold">
              <b>Weekly, Monthly &amp; Yearly Prizes (Level {LEADERBOARD_UNLOCK}+)</b>
              <p>
                {ENABLE_SPONSORS
                  ? 'Local sponsors present Weekly, Monthly, and End-of-Year prizes on the '
                  : `Compete for cash prizes—${SELF_FUNDED_PRIZES.week.amountLabel} Weekly, ${SELF_FUNDED_PRIZES.month.amountLabel} Monthly, and a ${SELF_FUNDED_PRIZES.year.amountLabel} Yearly Grand Prize—on the `}
                <b>Prize Board (Iowa 18+)</b>. Weekly winners have a 4-week prize cooldown and Monthly winners have a
                60-day prize cooldown so more neighbors win (they keep their leaderboard rank and Yearly standing while
                the prize rolls down). Players anywhere (13+) can climb <b>Everyone</b>!
              </p>
            </div>

            <h3 className="guide-heading">Iowa Rank Titles (Lifetime Pop Cans)</h3>
            <div className="guide-ranks-grid">
              {RANK_TIERS.map((tier, idx) => {
                const reached = currentPopCans >= tier.minPopCans;
                const isCurrent = idx === currentRank.index;
                return (
                  <div
                    key={tier.title}
                    className={`guide-rank-chip ${reached ? 'is-reached' : ''} ${isCurrent ? 'is-current' : ''}`}
                  >
                    <span>
                      {reached ? '✓ ' : ''}
                      <b>{tier.title}</b>
                    </span>
                    <small>{tier.minPopCans.toLocaleString()}</small>
                  </div>
                );
              })}
            </div>

            <button type="button" className="link-button guide-rules-jump" onClick={() => setTab('rules')}>
              <ScrollText size={14} /> Read Full Official Contest Rules
            </button>
          </div>
        ) : (
          <div className="settings-text rules-scroll">
            <p className="rules-highlight">
              <b>No Purchase Necessary.</b> No purchase or payment of any kind is necessary to enter or win, and making
              a purchase will not increase your chances of winning. {APP_NAME} is free to play. Coins, boosters,
              Sweet Corn, and speed boosts are earned through play and cannot be bought with real money. The optional Iowa
              Clean Water Pass removes forced banner/interstitial ads and adds a cosmetic supporter badge &amp; Clean Water flair
              only—it grants zero Pop Cans, coins, boosters, Sweet Corn, or speed advantages. Watching ads is always optional and never
              awards Pop Cans.{' '}
              <i>
                (Placeholder Official Rules for launch — update final prize ARVs, contest dates, and organizer mailing
                address prior to public prize periods.)
              </i>
            </p>
            {ENABLE_SPONSORS && prize ? (
              <p className="rules-highlight">
                <b>Current Featured Prize:</b> {prize.title} · Presented by <b>{prize.sponsorName}</b> (Approximate
                Retail Value: ${prize.arvUsd.toFixed(0)} USD).
              </p>
            ) : (
              <p>
                <b>Active Cash Prizes:</b>
                <br />• <b>Weekly Prize:</b> {SELF_FUNDED_PRIZES.week.title} (ARV: ${SELF_FUNDED_PRIZES.week.arvUsd} USD
                · {SELF_FUNDED_PRIZES.week.resetDate}).
                <br />• <b>Monthly Prize:</b> {SELF_FUNDED_PRIZES.month.title} (ARV: ${SELF_FUNDED_PRIZES.month.arvUsd}{' '}
                USD · {SELF_FUNDED_PRIZES.month.resetDate}).
                <br />• <b>End-of-Year Grand Prize:</b> {SELF_FUNDED_PRIZES.year.title} (ARV: $
                {SELF_FUNDED_PRIZES.year.arvUsd.toLocaleString()} USD · {SELF_FUNDED_PRIZES.year.resetDate}).
              </p>
            )}
            <p>
              <b>Eligibility &amp; Winner Cooldowns:</b> Anyone age 13 or older may create a handle and appear on the
              Everyone board. Physical &amp; giveaway prizes on the <b>Prize Board (Iowa 18+)</b> are open exclusively
              to legal residents of the State of Iowa who are 18 years of age or older at the close of the applicable
              period. To keep prizes circulating fairly across Iowa, <b>Weekly prize winners have a 4-week ({WEEKLY_WINNER_COOLDOWN_DAYS}-day) Weekly prize cooldown</b>{' '}
              and <b>Monthly prize winners have a {MONTHLY_WINNER_COOLDOWN_DAYS}-day Monthly prize cooldown</b>: during a
              cooldown, the player remains ranked on the leaderboard for bragging rights and remains fully eligible for
              the End-of-Year Grand Prize, while the Weekly or Monthly prize rolls down to the next highest-ranked
              eligible Iowa 18+ player. Officers, employees, and immediate household members of the {APP_NAME} team
              {ENABLE_SPONSORS ? " or of any participating sponsor funding that period's prize" : ''} are not eligible
              to win. Void where prohibited.
            </p>
            <p>
              <b>Leaderboard Periods (Central Time — America/Chicago):</b>
              <br />• <b>Weekly:</b> Monday 12:00 AM CT through Sunday 11:59:59 PM CT.
              <br />• <b>Monthly:</b> 1st day of the month 12:00 AM CT through last day 11:59:59 PM CT.
              <br />• <b>Yearly (End-of-Year Grand Prize):</b> January 1 12:00 AM CT through December 31 11:59:59 PM CT.
            </p>
            <p>
              <b>How Pop Cans Count:</b> First-time level clears (100), 3★ Clean Harvest bonus (+50), replays (10–40 by
              difficulty, halved if a booster is used and halved on same-day repeats), Weekly Puzzle first clear each
              Central Time week (150 + streak bonus; same-week Weekly Puzzle replays award 0 Pop Cans), and Neighbors&apos;
              Postcards (100) count up to <b>{DAILY_COUNTED_CAP.toLocaleString()} Pop Cans per day</b> toward Prize
              Boards. One-time County Complete (+300) milestones count in full above the daily cap. Daily Rewards,
              Sharing, Neighbor Invites (+75 Coins after Level 3), and approved Neighbor Postcards (+50–150 Coins) award
              in-game Coins, Boosters, or Sweet Corn only and never grant Pop Cans. Pop Cans have no cash or redemption
              value and cannot be transferred.
            </p>
            <p>
              <b>Tie-Breakers &amp; Clear Time:</b> Every leaderboard row displays each player&apos;s counted Pop Cans
              alongside their <b>total active time used to pass levels</b> during that period. Ties break strictly in
              order by (1) most counted Pop Cans in the period (capped at {DAILY_COUNTED_CAP.toLocaleString()}/day CT),
              (2) most clean 3★ clears in the period, (3) fastest cumulative clean 3★ Weekly Puzzle active clear time for
              that period (0 boosters, 0 rescues; exact cumulative time when Daily clear counts match, or lowest average
              clean Daily clear time otherwise), (4) fastest level clear time across passed levels in that period (exact
              total clear time when passed level counts match, or lowest average clear time per level otherwise), and
              (5) earliest server timestamp reaching the tied score.
            </p>
            <p>
              <b>Verification, Winner Contact &amp; 14-Day Claim Window:</b> Prize Board (Iowa 18+) entrants provide a
              private contact email used exclusively to notify winners and coordinate prize delivery—it is never shown
              publicly or sold. Within 48–72 hours after each period closes, top finishers&apos; puzzle logs undergo
              automated replay verification. Automated scripts, tampered clients, or unverifiable clears are
              disqualified. Verified winners are notified both in-app and via their private contact email and have{' '}
              <b>14 days</b> to submit their claim, verify an Iowa mailing address &amp; 18+ residency, and select
              payout (Venmo, PayPal, Zelle, mailed check, or physical prize shipment), after which unclaimed prizes pass
              to the next eligible runner-up. Cumulative annual prizes of $600+ require standard IRS Form W-9 / 1099
              reporting.
            </p>
            <p>
              <b>Mandatory Publicity Release &amp; Social Celebration:</b> Except where prohibited by law, claiming and
              accepting a Weekly, Monthly, or Yearly prize constitutes permission for {APP_NAME} to announce and
              celebrate the winner on its social media channels (Facebook, Instagram, TikTok), website, and the in-app
              Winners Wall using the winner&apos;s neighbor handle (or first name &amp; last initial), Iowa town or
              county, prize won, and any optional social tag handle or winner photo provided. Street addresses, emails,
              and payout details are strictly private and never published. Winners who use social media are also
              encouraged to share their win and tag {APP_NAME} when their prize arrives.
            </p>
            <p className="rules-disclaimer">
              <b>Organizer &amp; Platform Disclaimer:</b> Monthly and End-of-Year giveaways are administered and
              fulfilled by the {APP_NAME} team after verification.{' '}
              <b>
                Google LLC is not a sponsor of, affiliated with, or responsible for conducting this giveaway or any{' '}
                {APP_NAME} promotions.
              </b>{' '}
              Apple Inc. is also not a sponsor of or involved in this giveaway in any manner.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Join / Edit Leaderboard Profile Sheet ---------- */

function JoinLeaderboardModal({
  progress,
  onSaved,
  onOpenRules,
  onClose,
}: {
  progress: Progress;
  onSaved: (profile: LeaderboardProfile) => void;
  onOpenRules: () => void;
  onClose: () => void;
}) {
  const existing = progress.leaderboardProfile;
  const [handle, setHandle] = useState(() => existing?.handle ?? suggestIowaHandle());
  const [county, setCounty] = useState(() => existing?.homeCounty ?? 'Polk County');
  const [age13, setAge13] = useState<boolean>(() => existing?.age13Confirmed ?? true);
  const [iowa18, setIowa18] = useState<boolean>(() => existing?.prizeEligibleIowa18 ?? false);
  const [contactEmail, setContactEmail] = useState('');
  const [socialHandle, setSocialHandle] = useState('');
  const [publicityConsent, setPublicityConsent] = useState<boolean>(() => Boolean(existing?.prizeEligibleIowa18));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!existing) return;
    let cancelled = false;
    void leaderboardService()
      .getMyPrivateContact?.(progress)
      .then((saved) => {
        if (cancelled || !saved) return;
        if (saved.contactEmail) setContactEmail(saved.contactEmail);
        if (saved.socialHandle) setSocialHandle(saved.socialHandle);
        if (saved.publicityConsent) setPublicityConsent(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [existing, progress]);

  const inIowa = county !== 'Outside Iowa';
  const wantsPrizeBoard = inIowa && iowa18;
  const validation = validateHandle(handle);

  const submit = async () => {
    setError(null);
    if (!age13) {
      setError('Under 13? Close this card — your Pop Cans and rank titles stay safely on your device.');
      return;
    }
    if (!validation.ok) {
      setError(validation.reason);
      return;
    }
    if (wantsPrizeBoard) {
      const cleanEmail = contactEmail.trim();
      if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
        setError('Please enter a valid private email so we can contact you if you win a prize.');
        return;
      }
      if (!publicityConsent) {
        setError('Please agree to the winner social announcement & Official Prize Rules to enter the Prize Board.');
        return;
      }
    }
    setBusy(true);
    try {
      const saved = await leaderboardService().joinOrUpdateProfile(
        {
          handle: validation.handle,
          homeCounty: county,
          age13Confirmed: age13,
          prizeEligibleIowa18: wantsPrizeBoard,
          contactEmail: wantsPrizeBoard ? contactEmail.trim() : undefined,
          publicityConsent: wantsPrizeBoard ? publicityConsent : false,
          socialHandle: wantsPrizeBoard ? socialHandle.trim() : undefined,
        },
        progress,
      );
      onSaved(saved);
      onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not save your profile right now.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="join-board-title">
      <div className="settings-sheet join-board-sheet">
        <div className="settings-head">
          <h2 id="join-board-title">{existing ? 'Leaderboard Profile' : 'Join the Leaderboard'}</h2>
          <button className="sheet-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <p className="join-intro">
          Collect <b>Pop Cans</b> as you clear puzzles and climb your county&apos;s standings. No account password or
          purchase needed!
        </p>

        <label className="join-field">
          <span>Neighbor Handle</span>
          <div className="join-handle-row">
            <input
              id="join-neighbor-handle"
              name="neighborHandle"
              type="text"
              maxLength={20}
              value={handle}
              onChange={(e) => {
                setHandle(e.target.value);
                setError(null);
              }}
              placeholder="CornFedFox42"
            />
            <button
              type="button"
              className="join-reroll"
              onClick={() => {
                setHandle(suggestIowaHandle());
                setError(null);
              }}
              aria-label="Suggest another Iowa handle"
              title="Roll another name"
            >
              <RefreshCw size={16} />
            </button>
          </div>
          {!validation.ok && handle.trim().length > 0 && <small className="join-warn">{validation.reason}</small>}
        </label>

        <label className="join-field">
          <span>Home County</span>
          <select
            id="join-home-county"
            name="homeCounty"
            value={county}
            onChange={(e) => {
              const next = e.target.value;
              setCounty(next);
              if (next === 'Outside Iowa') setIowa18(false);
            }}
          >
            {IOWA_COUNTIES.map((name) => {
              const full = name.endsWith('County') ? name : `${name} County`;
              return (
                <option key={full} value={full}>
                  {full}
                </option>
              );
            })}
            <option value="Outside Iowa">Outside Iowa (Everyone board)</option>
          </select>
        </label>

        <label className="join-check">
          <input id="join-age-13" name="age13" type="checkbox" checked={age13} onChange={(e) => setAge13(e.target.checked)} />
          <span>I am 13 years of age or older. (Under 13 plays offline with local rank titles only.)</span>
        </label>

        <label className={`join-check ${!inIowa ? 'is-disabled' : ''}`}>
          <input
            id="join-iowa-18"
            name="wantsPrizeBoard"
            type="checkbox"
            disabled={!inIowa}
            checked={wantsPrizeBoard}
            onChange={(e) => {
              setIowa18(e.target.checked);
              setError(null);
            }}
          />
          <span>
            I am <b>18+ and live in Iowa</b> — include me on the {ENABLE_SPONSORS ? 'Sponsored ' : ''}Prize Board.
          </span>
        </label>

        {wantsPrizeBoard && (
          <div className="join-prize-contact-box">
            <label className="join-field">
              <span>Winner Contact Email (Private — Required for Prizes)</span>
              <input
                id="join-contact-email"
                name="contactEmail"
                type="email"
                maxLength={160}
                value={contactEmail}
                onChange={(e) => {
                  setContactEmail(e.target.value);
                  setError(null);
                }}
                placeholder="you@example.com"
              />
              <small className="join-hint">
                Used only to contact you if you win a Weekly, Monthly, or Yearly prize. Never shown publicly.
              </small>
            </label>

            <label className="join-field">
              <span>Social Handle to Tag if You Win (Optional)</span>
              <input
                id="join-social-handle"
                name="socialHandle"
                type="text"
                maxLength={80}
                value={socialHandle}
                onChange={(e) => setSocialHandle(e.target.value)}
                placeholder="@yourhandle (Facebook / Instagram / TikTok)"
              />
            </label>

            <label className="join-check">
              <input
                id="join-publicity-consent"
                name="publicityConsent"
                type="checkbox"
                checked={publicityConsent}
                onChange={(e) => {
                  setPublicityConsent(e.target.checked);
                  setError(null);
                }}
              />
              <span>
                <b>Required for Prizes:</b> If I win, I agree {APP_NAME} may announce &amp; celebrate my win on social
                media and the Winners Wall (handle/first name, Iowa county, &amp; prize — email/address stay private),
                and I agree to the Official Prize Rules.
              </span>
            </label>
          </div>
        )}

        {error && <p className="join-error">{error}</p>}

        <div className="sheet-actions">
          <button className="chunky chunky-green" disabled={busy} onClick={() => void submit()}>
            <Check size={18} /> {busy ? 'Saving…' : existing ? 'Save Profile' : 'Join Leaderboard'}
          </button>
          <button type="button" className="link-button" onClick={onOpenRules}>
            <ScrollText size={14} /> View Official Prize Rules
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Winner Prize Claim Modal ---------- */

const CASH_PAYOUT_OPTIONS: ReadonlyArray<{ id: PrizePayoutMethod; label: string; placeholder: string }> = [
  { id: 'venmo', label: 'Venmo', placeholder: '@your-venmo-handle' },
  { id: 'paypal', label: 'PayPal', placeholder: 'your-paypal@example.com' },
  { id: 'zelle', label: 'Zelle', placeholder: 'Zelle email or phone' },
  { id: 'check', label: 'Mailed Check', placeholder: '' },
];

export function PrizeClaimModal({
  award,
  progress,
  onClaimed,
  onOpenRules,
  onClose,
}: {
  award: PrizeAward;
  progress?: Progress;
  onClaimed: (updated: PrizeAward) => void;
  onOpenRules?: () => void;
  onClose: () => void;
}) {
  const isCashPrize = !ENABLE_SPONSORS || /cash|\$/i.test(award.prizeTitle);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(() => award.recipientEmail ?? '');
  const [payoutMethod, setPayoutMethod] = useState<PrizePayoutMethod>(() => (isCashPrize ? 'venmo' : 'shipped'));
  const [payoutHandle, setPayoutHandle] = useState('');
  const [socialHandle, setSocialHandle] = useState(() => award.socialHandle ?? '');
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [city, setCity] = useState('');
  const [zip, setZip] = useState('');
  const [attested, setAttested] = useState(false);
  const [publicityAgreed, setPublicityAgreed] = useState(false);
  const [sharePledge, setSharePledge] = useState(true);
  const [claimedResult, setClaimedResult] = useState<PrizeAward | null>(null);
  const [sharedFeedback, setSharedFeedback] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!progress) return;
    let cancelled = false;
    void leaderboardService()
      .getMyPrivateContact?.(progress)
      .then((saved) => {
        if (cancelled || !saved) return;
        if (saved.contactEmail) setEmail((prev) => prev || saved.contactEmail);
        if (saved.socialHandle) setSocialHandle((prev) => prev || saved.socialHandle);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [progress]);

  const selectedPayout = CASH_PAYOUT_OPTIONS.find((opt) => opt.id === payoutMethod);
  const needsPayoutHandle = payoutMethod === 'venmo' || payoutMethod === 'paypal' || payoutMethod === 'zelle';

  const submit = async () => {
    setError(null);
    if (!email.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setError('Please enter a valid email address for winner confirmation.');
      return;
    }
    if (needsPayoutHandle && payoutHandle.trim().length < 2) {
      setError(`Please enter your ${selectedPayout?.label ?? 'payout'} handle or email.`);
      return;
    }
    if (!attested) {
      setError('Please confirm the 18+ Iowa residency & Official Rules box below.');
      return;
    }
    if (!publicityAgreed) {
      setError('Publicity release permission is required to claim a prize.');
      return;
    }
    setBusy(true);
    try {
      const updated = await leaderboardService().submitPrizeClaim({
        awardId: award.id,
        recipientName: name,
        recipientEmail: email.trim(),
        line1,
        line2,
        city,
        state: 'IA',
        zip,
        attestedIowa18: true,
        showcaseOk: true,
        payoutMethod,
        payoutHandle: needsPayoutHandle ? payoutHandle.trim() : '',
        socialHandle: socialHandle.trim(),
        sharePledge,
      });
      const merged: PrizeAward = {
        ...award,
        ...updated,
        prizeTitle: award.prizeTitle || updated.prizeTitle,
        sponsorName: award.sponsorName || updated.sponsorName,
        status: 'claimed',
        shippingCity: city.trim(),
        showcaseOk: true,
        payoutMethod,
        payoutHandle: needsPayoutHandle ? payoutHandle.trim() : null,
        socialHandle: socialHandle.trim() || null,
        sharePledge,
      };
      onClaimed(merged);
      setClaimedResult(merged);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not submit prize claim.');
    } finally {
      setBusy(false);
    }
  };

  const handleShareWin = async () => {
    const inviteCode = progress?.leaderboardProfile?.handle || progress?.inviteCode;
    const text = buildPrizeWinShareText({
      periodKind: award.periodKind,
      prizeTitle: award.prizeTitle,
      homeCounty: progress?.leaderboardProfile?.homeCounty ?? award.homeCounty,
      inviteCode,
    });
    const outcome = await shareContent({
      title: `I won ${award.prizeTitle} in ${APP_NAME}!`,
      text,
      url: shareLinkWithInvite(inviteCode),
      dialogTitle: 'Share Your Prize Win!',
      surface: 'prize_win',
    });
    if (outcome === 'shared' || outcome === 'copied') {
      setSharedFeedback(true);
      window.setTimeout(() => setSharedFeedback(false), 2600);
    }
  };

  if (claimedResult) {
    return (
      <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="claim-done-title" onClick={onClose}>
        <div className="photo-reward-card is-prize-winner" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
          <div className="photo-reward-ribbon" aria-hidden="true">
            <Award size={28} />
          </div>
          <span className="photo-reward-eyebrow">Claim Confirmed!</span>
          <h2 id="claim-done-title" className="photo-reward-title">
            Your Prize Is On the Way!
          </h2>
          <p className="photo-reward-desc">
            We&apos;ve received your claim for <b>{claimedResult.prizeTitle}</b> and will email confirmation updates to{' '}
            <b>{email.trim()}</b>. Celebrate with your friends &amp; neighbors right now!
          </p>
          <div className="photo-reward-actions">
            <button type="button" className="chunky chunky-blue" onClick={() => void handleShareWin()}>
              <Share2 size={17} /> {sharedFeedback ? 'Shared!' : 'Share My Win'}
            </button>
            <button type="button" className="chunky chunky-green" onClick={onClose}>
              <Check size={17} /> Done
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="claim-prize-title">
      <div className="settings-sheet join-board-sheet claim-modal-scroll">
        <div className="settings-head">
          <h2 id="claim-prize-title">Claim Your Prize!</h2>
          <button className="sheet-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <p className="join-intro">
          <b>{award.prizeTitle}</b>
          {ENABLE_SPONSORS && award.sponsorName ? ` · Presented by ${award.sponsorName}` : ''}. Complete your claim
          within 14 days so we can verify your Iowa residency and send your prize!
        </p>

        {isCashPrize && (
          <div className="claim-payout-section">
            <span className="claim-section-label">Preferred Cash Payout</span>
            <div className="claim-payout-pills" role="radiogroup" aria-label="Preferred Cash Payout">
              {CASH_PAYOUT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={payoutMethod === opt.id}
                  className={`claim-payout-pill ${payoutMethod === opt.id ? 'on' : ''}`}
                  onClick={() => {
                    setPayoutMethod(opt.id);
                    setError(null);
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {needsPayoutHandle && (
              <label className="join-field">
                <span>{selectedPayout?.label} Handle / Email</span>
                <input
                  id="claim-payout-handle"
                  name="payoutHandle"
                  value={payoutHandle}
                  maxLength={120}
                  onChange={(e) => {
                    setPayoutHandle(e.target.value);
                    setError(null);
                  }}
                  placeholder={selectedPayout?.placeholder}
                />
              </label>
            )}
          </div>
        )}

        <div className="claim-grid">
          <label className="join-field">
            <span>Full Legal Name</span>
            <input id="claim-full-name" name="fullName" value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Miller" />
          </label>
          <label className="join-field">
            <span>Contact Email (for confirmation &amp; payout updates)</span>
            <input id="claim-contact-email" name="claimEmail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="jane@example.com" />
          </label>
          <label className="join-field">
            <span>Iowa Street Address (residency check &amp; mail)</span>
            <input id="claim-street-line1" name="streetLine1" value={line1} onChange={(e) => setLine1(e.target.value)} placeholder="123 Court Ave" />
          </label>
          <label className="join-field">
            <span>Apt / Route (optional)</span>
            <input id="claim-street-line2" name="streetLine2" value={line2} onChange={(e) => setLine2(e.target.value)} placeholder="Apt 2B" />
          </label>
          <div className="claim-city-row">
            <label className="join-field">
              <span>Iowa City</span>
              <input id="claim-city" name="city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Winterset" />
            </label>
            <label className="join-field claim-state">
              <span>State</span>
              <input id="claim-state" name="state" value="IA" readOnly />
            </label>
            <label className="join-field claim-zip">
              <span>ZIP</span>
              <input id="claim-zip" name="zip" value={zip} maxLength={10} onChange={(e) => setZip(e.target.value)} placeholder="50273" />
            </label>
          </div>
          <label className="join-field">
            <span>Your Social Handle So We Can Tag You (optional)</span>
            <input
              id="claim-social-handle"
              name="claimSocialHandle"
              value={socialHandle}
              maxLength={80}
              onChange={(e) => setSocialHandle(e.target.value)}
              placeholder="@janemiller (Facebook / Instagram / TikTok)"
            />
          </label>
        </div>

        <label className="join-check">
          <input id="claim-attested" name="attested" type="checkbox" checked={attested} onChange={(e) => setAttested(e.target.checked)} />
          <span>
            <b>Required:</b> I certify that I am 18 or older, currently reside in Iowa, and agree to the Official Prize
            Rules.
          </span>
        </label>

        <label className="join-check">
          <input id="claim-publicity-agreed" name="publicityAgreed" type="checkbox" checked={publicityAgreed} onChange={(e) => setPublicityAgreed(e.target.checked)} />
          <span>
            <b>Required — Publicity Release:</b> I grant {APP_NAME} permission to announce &amp; celebrate my win on
            social media (Facebook, Instagram, TikTok), the website, and the <b>Winners Wall</b> using my neighbor
            handle or first name, Iowa county/town, and prize won (my address, email, and payout handle stay private).
          </span>
        </label>

        <label className="join-check">
          <input id="claim-share-pledge" name="sharePledge" type="checkbox" checked={sharePledge} onChange={(e) => setSharePledge(e.target.checked)} />
          <span>
            I&apos;ll also share my win on my own social media &amp; tag {APP_NAME} when my prize arrives! (Uncheck if
            you don&apos;t use social media.)
          </span>
        </label>

        {error && <p className="join-error">{error}</p>}

        <div className="sheet-actions">
          <button className="chunky chunky-green" disabled={busy} onClick={() => void submit()}>
            <Gift size={18} /> {busy ? 'Submitting…' : 'Submit Prize Claim'}
          </button>
          {onOpenRules && (
            <button type="button" className="link-button" onClick={onOpenRules}>
              <ScrollText size={14} /> Official Prize Rules
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- Winners Wall ---------- */

function WinnersWallSection({ winners }: { winners: WinnersWallEntry[] }) {
  if (winners.length === 0) return null;
  return (
    <section className="winners-wall-card" aria-labelledby="winners-wall-heading">
      <div className="winners-wall-head">
        <h3 id="winners-wall-heading">
          <Award size={15} /> Iowa Winners Wall
        </h3>
        <small>Verified Iowa winners</small>
      </div>
      <div className="winners-wall-list">
        {winners.slice(0, 6).map((w) => (
          <div key={w.id} className="winner-wall-row">
            <div className="winner-wall-who">
              <b>
                {w.handle} · {shortCounty(w.homeCounty)} County
              </b>
              <small>
                Won <b>{w.prizeTitle}</b> · Funded by {w.sponsorName}
              </small>
            </div>
            <span className="winner-wall-period">
              {w.periodKind === 'week' ? 'Weekly' : w.periodKind === 'month' ? 'Monthly' : 'Year-End'}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Coin({ size = 26 }: { size?: number }) {
  return (
    <svg className="coin" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="17" r="14" fill="#c98a12" />
      <circle cx="16" cy="15" r="14" fill="#ffc83a" />
      <circle cx="16" cy="15" r="10.5" fill="#ffdb6e" stroke="#e7a51b" strokeWidth="1.5" />
      <path d="M16 8.5l2 4.3 4.6.5-3.4 3.1 1 4.6L16 18.6l-4.2 2.4 1-4.6-3.4-3.1 4.6-.5z" fill="#f2a516" />
    </svg>
  );
}

/* ---------- Iowa Showdown (1v1) Arena Panel ---------- */

function ShowdownArenaPanel({
  progress,
  now,
  matching,
  onBack,
  onStartShowdown,
  onWatchAdTicket,
  onBuyCoinTicket,
  onOpenGuide,
}: {
  progress: Progress;
  now: number;
  matching: boolean;
  onBack?: () => void;
  onStartShowdown: () => void;
  onWatchAdTicket: () => void;
  onBuyCoinTicket: () => void;
  onOpenGuide: () => void;
}) {
  const settled = settleShowdown(progress, now);
  const sd = settled.showdown;
  const leagueIndex = Math.max(
    0,
    SHOWDOWN_LEAGUES.findIndex((item) => item.id === sd.league),
  );
  const currentLeague = SHOWDOWN_LEAGUES[leagueIndex] ?? SHOWDOWN_LEAGUES[0];
  const nextLeague = SHOWDOWN_LEAGUES[leagueIndex + 1] ?? null;
  const leagueSpan = nextLeague ? Math.max(1, nextLeague.minTrophies - currentLeague.minTrophies) : 1;
  const leaguePct = nextLeague
    ? Math.min(100, Math.max(0, Math.round(((sd.weeklyTrophies - currentLeague.minTrophies) / leagueSpan) * 100)))
    : 100;
  const nextTicketMs =
    sd.tickets < MAX_SHOWDOWN_TICKETS && sd.ticketRefillAt ? Math.max(0, sd.ticketRefillAt - now) : 0;
  const weekReset = periodResetInfo('week', now);
  const weeklyResetMs = Math.max(0, weekReset.resetsAtMs - now);
  const canAffordCoinTicket = settled.coins >= SHOWDOWN_TICKET_COIN_COST;
  const nextWinStep = Math.min(5, sd.currentStreak + 1);

  return (
    <div className="showdown-panel">
      <div className="showdown-top-bar">
        {onBack ? (
          <button
            type="button"
            className="ranks-rules-icon-btn"
            onClick={onBack}
            aria-label="Back to Home"
          >
            <ArrowLeft size={14} /> Home
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          className="ranks-rules-icon-btn"
          onClick={onOpenGuide}
          aria-label="How Showdown and Pop Cans work"
        >
          <HelpCircle size={14} /> Rules &amp; Cans
        </button>
      </div>
      <h2 className="tab-title">Iowa Showdown</h2>

      {/* League Badge + Weekly Trophies Hero */}
      <div className={`showdown-hero league-${currentLeague.id}`}>
        <div className="showdown-hero-top">
          <div className={`showdown-league-pill league-${currentLeague.id}`}>
            <span className="showdown-league-icon" aria-hidden="true">
              {currentLeague.badge}
            </span>
            <span>{currentLeague.label}</span>
          </div>
          <span className="showdown-reset-chip" title="Weekly Arena Trophies reset Mondays 12:00 AM CT">
            <Clock size={12} /> {formatPeriodCountdown(weeklyResetMs)}
          </span>
        </div>

        <div className="showdown-trophies-row">
          <div className="showdown-trophies-main">
            <span className="showdown-trophy-glyph" aria-hidden="true">
              🏆
            </span>
            <div>
              <div className="showdown-trophies-val">
                <b>{sd.weeklyTrophies.toLocaleString()}</b> <span>Weekly Trophies</span>
              </div>
              <div className="showdown-record-sub">
                {sd.wins}W – {sd.losses}L · Best Streak {sd.bestStreak}/5
              </div>
            </div>
          </div>
          <div className="showdown-coins-chip" aria-label={`${settled.coins} Coins available`}>
            <Coin size={16} /> <b>{settled.coins.toLocaleString()}</b>
          </div>
        </div>

        <div className="showdown-league-meter">
          <div className="showdown-league-meter-track">
            <div className="showdown-league-meter-fill" style={{ width: `${leaguePct}%` }} />
          </div>
          <div className="showdown-league-meter-caption">
            {nextLeague ? (
              <span>
                <b>{Math.max(0, nextLeague.minTrophies - sd.weeklyTrophies)}</b> more trophies to reach{' '}
                <b>
                  {nextLeague.badge} {nextLeague.label}
                </b>
              </span>
            ) : (
              <span>Top tier reached · Defending Blue Ribbon League!</span>
            )}
          </div>
        </div>
      </div>

      {/* Ticket Counter + 3h Regen Timer + Refill Options */}
      <div className={`showdown-ticket-card ${sd.tickets === 0 ? 'is-empty' : ''}`}>
        <div className="showdown-ticket-row">
          <div className="showdown-ticket-pips" aria-label={`${sd.tickets} of ${MAX_SHOWDOWN_TICKETS} Showdown tickets`}>
            {Array.from({ length: MAX_SHOWDOWN_TICKETS }, (_, idx) => (
              <span
                key={idx}
                className={`showdown-ticket-pip ${idx < sd.tickets ? 'is-filled' : 'is-spent'}`}
                aria-hidden="true"
              >
                🎟️
              </span>
            ))}
          </div>
          <div className="showdown-ticket-copy">
            <b>
              {sd.tickets} / {MAX_SHOWDOWN_TICKETS} Showdown Tickets
            </b>
            <span>
              {sd.tickets >= MAX_SHOWDOWN_TICKETS
                ? 'Full · Refills to 3 at 12:00 AM CT'
                : `Next free ticket in ${formatCountdown(nextTicketMs)}`}
            </span>
          </div>
        </div>

        {sd.tickets < MAX_SHOWDOWN_TICKETS && (
          <div className="showdown-ticket-actions">
            <button
              type="button"
              className="showdown-refill-btn is-ad"
              onClick={onWatchAdTicket}
              disabled={matching}
            >
              <span>Watch Ad</span>
              <b>+1 Ticket</b>
            </button>
            <button
              type="button"
              className="showdown-refill-btn is-coins"
              onClick={onBuyCoinTicket}
              disabled={matching || !canAffordCoinTicket}
              title={canAffordCoinTicket ? 'Spend 40 Coins for +1 Ticket' : `Need ${SHOWDOWN_TICKET_COIN_COST} Coins`}
            >
              <span>
                <Coin size={14} /> {SHOWDOWN_TICKET_COIN_COST} Coins
              </span>
              <b>+1 Ticket</b>
            </button>
          </div>
        )}
      </div>

      {/* 5-Step Win Streak Ladder */}
      <div className="showdown-ladder-card">
        <div className="showdown-ladder-head">
          <div>
            <h3>5-Win Streak Ladder</h3>
            <p>Beat your neighbor’s time · Loss resets streak to 0</p>
          </div>
          <span className="showdown-streak-pill">🔥 {sd.currentStreak}/5</span>
        </div>

        <ol className="showdown-ladder-steps">
          {SHOWDOWN_STREAK_LADDER.map((tier) => {
            const claimed = tier.step <= sd.currentStreak;
            const isCurrentTarget = tier.step === nextWinStep;
            return (
              <li
                key={tier.step}
                className={[
                  'showdown-step',
                  claimed ? 'is-claimed' : '',
                  isCurrentTarget ? 'is-next' : '',
                  tier.isBlueRibbon ? 'is-blue-ribbon' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <div className="showdown-step-badge">
                  {claimed ? <Check size={15} strokeWidth={3} /> : tier.isBlueRibbon ? '🏵️' : tier.step}
                </div>
                <div className="showdown-step-body">
                  <div className="showdown-step-title">
                    <b>{tier.title}</b>
                    {isCurrentTarget && <span className="showdown-next-chip">Next Win</span>}
                    <span className="showdown-step-trophy">+{tier.trophies} 🏆</span>
                  </div>
                  <div className="showdown-step-rewards">
                    {tier.coins > 0 && (
                      <span className="sd-reward-chip is-coins">
                        <Coin size={13} /> +{tier.coins} Coins
                      </span>
                    )}
                    {tier.boosters > 0 && <span className="sd-reward-chip is-booster">🧰 +{tier.boosters} Booster</span>}
                    {tier.popCans > 0 && (
                      <span className="sd-reward-chip is-cans">
                        <PopCan size={13} /> +{tier.popCans} Pop Cans
                      </span>
                    )}
                    {tier.honeyJars > 0 && (
                      <span className="sd-reward-chip is-honey">
                        <DieselCan size={13} /> +{tier.honeyJars} Sweet Corn
                      </span>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Find Opponent CTA */}
      <div className="showdown-cta-wrap">
        <button
          type="button"
          className="chunky chunky-green showdown-find-btn"
          disabled={matching || sd.tickets <= 0}
          onClick={onStartShowdown}
        >
          {matching
            ? 'Matching Iowa Neighbor…'
            : sd.tickets > 0
              ? '⚔️ Find Opponent (1 Ticket)'
              : 'Out of Tickets — Refill Above'}
        </button>
        <p className="showdown-fairplay-note">
          <ShieldCheck size={13} />
          <span>
            Pure-skill 1v1 · <b>0 Boosters</b> &amp; <b>0 Rescues</b> · Clear the board faster than your neighbor to win
          </span>
        </p>
      </div>
    </div>
  );
}

/* ---------- Standalone Showdown Page ---------- */

export function ShowdownTab({
  progress,
  onTap,
  onBack,
  onStartShowdown,
  showdownMatching = false,
  onWatchAdShowdownTicket,
  onBuyCoinShowdownTicket,
}: {
  progress: Progress;
  onTap: () => void;
  onBack: () => void;
  onStartShowdown: () => void;
  showdownMatching?: boolean;
  onWatchAdShowdownTicket: () => void;
  onBuyCoinShowdownTicket: () => void;
}) {
  const now = useNow(1000);
  const settled = settleXpPeriods(progress, now);
  const [guideTab, setGuideTab] = useState<'guide' | 'rules' | null>(null);

  return (
    <div className="ranks-tab showdown-tab">
      <ShowdownArenaPanel
        progress={settled}
        now={now}
        matching={showdownMatching}
        onBack={onBack}
        onStartShowdown={() => {
          onTap();
          onStartShowdown();
        }}
        onWatchAdTicket={() => {
          onTap();
          onWatchAdShowdownTicket();
        }}
        onBuyCoinTicket={() => {
          onTap();
          onBuyCoinShowdownTicket();
        }}
        onOpenGuide={() => {
          onTap();
          setGuideTab('guide');
        }}
      />
      {guideTab && (
        <OfficialRulesModal
          currentPopCans={settled.popCans}
          initialTab={guideTab}
          onClose={() => setGuideTab(null)}
        />
      )}
    </div>
  );
}

/* ---------- Main Ranks Tab (Leaderboard & Prize Board) ---------- */

export function RanksTab({
  progress,
  mySubmissions = [],
  onOpenMyPostcards,
  onOpenPassport,
  onProfileSaved,
  onRedeemInviteCode,
  onStartShowdown,
  showdownMatching = false,
  onWatchAdShowdownTicket,
  onBuyCoinShowdownTicket,
  onTap,
}: {
  progress: Progress;
  mySubmissions?: PhotoSubmission[];
  onOpenMyPostcards?: () => void;
  onOpenPassport?: (tab?: 'overview' | 'stamps' | 'wardrobe') => void;
  onProfileSaved: (profile: LeaderboardProfile) => void;
  onRedeemInviteCode?: (rawCode: string) => { ok: boolean; error?: string; unlockedCoins: number };
  onStartShowdown?: () => void;
  showdownMatching?: boolean;
  onWatchAdShowdownTicket?: () => void;
  onBuyCoinShowdownTicket?: () => void;
  onTap: () => void;
}) {
  const now = useNow(1000);
  const settled = settleXpPeriods(progress, now);
  const unlocked = settled.unlockedLevel >= LEADERBOARD_UNLOCK;
  const sponsorBundle = useLiveSponsors();
  const [subTab, setSubTab] = useState<RanksSubTab>('leaderboard');
  const [period, setPeriod] = useState<LeaderboardPeriod>('week');
  const [scope, setScope] = useState<LeaderboardScope>('prize');
  const [snapshot, setSnapshot] = useState<LeaderboardSnapshot | null>(null);
  const [awards, setAwards] = useState<PrizeAward[]>([]);
  const [winnersWall, setWinnersWall] = useState<WinnersWallEntry[]>([]);
  const [joinOpen, setJoinOpen] = useState(false);
  const [offersOpen, setOffersOpen] = useState(false);
  const [guideTab, setGuideTab] = useState<'guide' | 'rules' | null>(null);
  const [claiming, setClaiming] = useState<PrizeAward | null>(null);
  const autoPrompted = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void leaderboardService()
      .fetchWinnersWall()
      .then((items) => {
        if (!cancelled) setWinnersWall(items);
      });
    return () => {
      cancelled = true;
    };
  }, [awards.length]);

  useEffect(() => {
    if (unlocked && !settled.leaderboardProfile && !autoPrompted.current) {
      autoPrompted.current = true;
      setJoinOpen(true);
    }
  }, [unlocked, settled.leaderboardProfile]);

  useEffect(() => {
    if (!unlocked) return undefined;
    let cancelled = false;
    void leaderboardService()
      .fetchBoard(period, scope, settled)
      .then((board) => {
        if (cancelled) return;
        setSnapshot(board);
      });
    return () => {
      cancelled = true;
    };
  }, [
    unlocked,
    period,
    scope,
    settled.popCans,
    settled.hasSupporterPass,
    settled.xpWeek.cleanDailyTotalMs,
    settled.xpWeek.totalClearSeconds,
    settled.leaderboardProfile,
  ]);

  useEffect(() => {
    if (!unlocked || !settled.leaderboardProfile) return undefined;
    let cancelled = false;
    void leaderboardService()
      .listMyAwards(settled)
      .then((list) => {
        if (!cancelled) setAwards(list);
      });
    return () => {
      cancelled = true;
    };
  }, [unlocked, settled.leaderboardProfile]);

  const standing = rankForPopCans(settled.popCans);
  const stars = totalStars(settled);
  const myTally = periodTally(settled, period, now);
  const lifeClears = lifetimeClearStats(settled);
  const todayCounted = snapshot?.todayCountedXp ?? settled.xpCountedToday;
  const activeAward = awards.find((a) =>
    ['pending_review', 'notified', 'claimed', 'shipped'].includes(a.status),
  );
  const visibleWinners = ENABLE_SPONSORS
    ? winnersWall
    : winnersWall.filter((w) => !w.id.startsWith('wall-demo-'));

  const openGuide = (tab: 'guide' | 'rules' = 'guide') => {
    onTap();
    if (tab === 'rules' && snapshot?.prize?.sponsorshipId) {
      void leaderboardService().recordBannerMetric(snapshot.prize.sponsorshipId, 'tap');
    }
    setGuideTab(tab);
  };

  const modeToggle = (
    <div className="seg-row seg-two ranks-mode-seg" role="tablist" aria-label="Competitive modes">
      <button
        type="button"
        role="tab"
        aria-selected={subTab === 'leaderboard'}
        className={subTab === 'leaderboard' ? 'on' : ''}
        onClick={() => {
          onTap();
          setSubTab('leaderboard');
        }}
      >
        🏆 Prize Board {!unlocked ? `(Lv.${LEADERBOARD_UNLOCK})` : ''}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={subTab === 'showdown'}
        className={subTab === 'showdown' ? 'on' : ''}
        onClick={() => {
          onTap();
          setSubTab('showdown');
        }}
      >
        ⚔️ Showdown 1v1
      </button>
    </div>
  );

  if (subTab === 'showdown') {
    const levelsToPrize = Math.max(1, LEADERBOARD_UNLOCK - settled.unlockedLevel);
    return (
      <div className="ranks-tab showdown-tab">
        {modeToggle}
        {!unlocked && (
          <div className="ranks-eligibility-note" role="status">
            <b>Iowa Showdown 1v1 is unlocked now!</b>{' '}
            <span>
              Prize Board unlocks at Level {LEADERBOARD_UNLOCK} ({levelsToPrize} more{' '}
              {levelsToPrize === 1 ? 'level' : 'levels'} to go).
            </span>
          </div>
        )}
        <ShowdownArenaPanel
          progress={settled}
          now={now}
          matching={showdownMatching}
          onStartShowdown={() => {
            onTap();
            onStartShowdown?.();
          }}
          onWatchAdTicket={() => {
            onTap();
            onWatchAdShowdownTicket?.();
          }}
          onBuyCoinTicket={() => {
            onTap();
            onBuyCoinShowdownTicket?.();
          }}
          onOpenGuide={() => openGuide('guide')}
        />
        {guideTab && (
          <OfficialRulesModal
            currentPopCans={settled.popCans}
            initialTab={guideTab}
            onClose={() => setGuideTab(null)}
          />
        )}
      </div>
    );
  }

  if (!unlocked) {
    const levelsToPrize = Math.max(1, LEADERBOARD_UNLOCK - settled.unlockedLevel);
    return (
      <div className="ranks-tab">
        {modeToggle}
        <div className="ranks-header-row">
          <h2 className="tab-title">Prize Board</h2>
          <button
            type="button"
            className="ranks-rules-icon-btn"
            onClick={() => openGuide('guide')}
            aria-label="How Pop Cans and Prizes work"
          >
            <HelpCircle size={15} /> How It Works
          </button>
        </div>
        <div className="ranks-stats">
          <div className="ranks-stat-card">
            <PopCan size={20} />
            <div>
              <b>{settled.popCans.toLocaleString()}</b>
              <span>Lifetime Pop Cans</span>
            </div>
          </div>
          <div className="ranks-stat-card">
            <Star size={18} fill="currentColor" />
            <div>
              <b>
                {stars} / {LEVELS.length * 3}
              </b>
              <span>Stars Earned</span>
            </div>
          </div>
          <div className="ranks-stat-card ranks-stat-card-wide">
            <Clock size={18} />
            <div>
              <b>{formatClearDuration(lifeClears.totalClearSeconds)}</b>
              <span>
                Total Level Time ({lifeClears.levelsCleared} {lifeClears.levelsCleared === 1 ? 'level' : 'levels'} passed ·{' '}
                {Math.max(1, LEADERBOARD_UNLOCK - settled.unlockedLevel)} more to unlock Prize Board)
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          className="rank-progress-card rank-progress-btn"
          onClick={() => openGuide('guide')}
          aria-label={`${standing.title}. Tap to view all Iowa Rank titles and how Pop Cans work.`}
        >
          <div className="rank-progress-top">
            <b>{standing.title}</b>
            <span>
              {standing.nextTitle
                ? `${settled.popCans.toLocaleString()} / ${standing.nextMinPopCans!.toLocaleString()} to ${standing.nextTitle}`
                : 'Top Iowa Rank!'}
            </span>
          </div>
          <div className="rank-progress-track">
            <div className="rank-progress-fill" style={{ width: `${Math.round(standing.progressFraction * 100)}%` }} />
          </div>
        </button>

        <div className="ranks-body">
          <span className="big-lock">
            <Lock size={52} strokeWidth={2.4} />
          </span>
          <p>
            Prize Board unlocks at Level {LEADERBOARD_UNLOCK} ({levelsToPrize} more{' '}
            {levelsToPrize === 1 ? 'level' : 'levels'}) — Iowa Showdown 1v1 is unlocked now!
          </p>
          {!ENABLE_SPONSORS && (
            <div className="ranks-prize-strip" aria-label="Cash prizes">
              <div className="ranks-prize-pill">
                <b>{SELF_FUNDED_PRIZES.week.amountLabel}</b>
                <span>Weekly</span>
              </div>
              <div className="ranks-prize-pill">
                <b>{SELF_FUNDED_PRIZES.month.amountLabel}</b>
                <span>Monthly</span>
              </div>
              <div className="ranks-prize-pill is-grand">
                <b>{SELF_FUNDED_PRIZES.year.amountLabel}</b>
                <span>Yearly Grand</span>
              </div>
            </div>
          )}
          <span className="ranks-locked-sub">
            {ENABLE_SPONSORS
              ? 'Collect Pop Cans from puzzles to climb the Weekly, Monthly & End-of-Year Grand Prize boards — no purchase necessary!'
              : 'Collect Pop Cans from puzzles to climb the Iowa 18+ Prize Board and compete for Weekly, Monthly, and Yearly cash prizes — no purchase necessary.'}
          </span>
          <div className="ranks-locked-actions">
            <button
              type="button"
              className="ranks-rules-pill ranks-showdown-cta"
              onClick={() => {
                onTap();
                setSubTab('showdown');
              }}
            >
              ⚔️ Open Showdown 1v1
            </button>
            <button type="button" className="ranks-rules-pill" onClick={() => openGuide('guide')}>
              <HelpCircle size={14} /> How Pop Cans Work
            </button>
            <button type="button" className="ranks-rules-pill ranks-rules-pill-subtle" onClick={() => openGuide('rules')}>
              <ScrollText size={14} /> Official Rules
            </button>
          </div>
        </div>

        <WinnersWallSection winners={visibleWinners} />

        {onRedeemInviteCode && (
          <NeighborInviteCard progress={settled} onRedeemCode={onRedeemInviteCode} onTap={onTap} />
        )}

        <ContributorBadgesSection submissions={mySubmissions} compact />
        {onOpenMyPostcards && (
          <button
            type="button"
            className="link-button ranks-my-postcards-link"
            onClick={onOpenMyPostcards}
          >
            Open My Postcards ({mySubmissions.length})
          </button>
        )}

        <div className="me-row">
          <span className="me-rank">–</span>
          <span className="me-avatar">
            <MiniTractorAvatar />
          </span>
          <span className="me-name">
            You
            <small className="me-points">
              {iowaRankTitle(settled)} · {settled.popCans.toLocaleString()} Pop Cans · ⏱{' '}
              {formatClearDuration(lifeClears.totalClearSeconds, true)}
            </small>
          </span>
          <span className="me-level">
            LEVEL <b>{currentLevelId(settled)}</b>
          </span>
        </div>
        {guideTab && (
          <OfficialRulesModal
            currentPopCans={settled.popCans}
            initialTab={guideTab}
            onClose={() => setGuideTab(null)}
          />
        )}
      </div>
    );
  }

  const remainingMs = snapshot ? Math.max(0, snapshot.resetsAtMs - now) : 0;
  const selfPrize = SELF_FUNDED_PRIZES[period];
  const periodLabel =
    period === 'week' ? 'Weekly Prize' : period === 'year' ? 'End-of-Year Grand Prize' : 'Monthly Prize';
  const liveFlight = ENABLE_SPONSORS
    ? resolveScreenPresentingSponsor(sponsorBundle, {
        screen: 'ranks_prize_board',
        periodKind: period,
        nowMs: now,
      }).flight
    : null;
  const bannerFlight: SponsorshipFlight | null = ENABLE_SPONSORS
    ? (liveFlight ??
      (snapshot?.prize
        ? {
            id: snapshot.prize.sponsorshipId ?? snapshot.prize.id,
            sponsorId: snapshot.prize.sponsorId ?? snapshot.prize.id,
            sponsorName: snapshot.prize.sponsorName,
            sponsorTagline: snapshot.prize.sponsorTagline,
            sponsorUrl: snapshot.prize.sponsorUrl,
            category: 'other_local',
            brandColor: '#b85a1a',
            homeTown: '',
            homeCounty: 'Iowa',
            placement: 'prize_presenter',
            periodKind: period,
            periodKey: snapshot.periodKey,
            county: null,
            startsOn: snapshot.periodKey,
            endsOn: snapshot.periodKey,
            status: 'live',
            creative: {
              prizeTitle: snapshot.prize.title,
              prizeDescription: snapshot.prize.description,
              arvUsd: snapshot.prize.arvUsd,
            },
          }
        : null))
    : null;
  const bannerHasRealFlight = Boolean(ENABLE_SPONSORS && (liveFlight || snapshot?.prize?.sponsorshipId));
  const boardRows = snapshot?.rows ?? [];
  const meEntry = snapshot?.me ?? null;
  const myCountedXp = meEntry?.countedXp ?? myTally.countedXp;
  const myThreeStarClears = meEntry?.threeStarClears ?? myTally.threeStarClears;
  const fallbackClearStats =
    myTally.totalClearSeconds === 0 && (myCountedXp > 0 || lifeClears.totalClearSeconds > 0) ? lifeClears : null;
  const myLevelsCleared =
    meEntry && meEntry.totalClearSeconds > 0
      ? meEntry.levelsCleared
      : fallbackClearStats
        ? fallbackClearStats.levelsCleared
        : myTally.levelsCleared;
  const myTotalClearSeconds =
    meEntry && meEntry.totalClearSeconds > 0
      ? meEntry.totalClearSeconds
      : fallbackClearStats
        ? fallbackClearStats.totalClearSeconds
        : myTally.totalClearSeconds;
  const todayRoom = Math.max(0, DAILY_COUNTED_CAP - todayCounted);
  const prizeSpotLeader =
    scope === 'prize'
      ? (boardRows.find((r) => r.prizeEligible && !r.prizeCooldownUntil) ?? boardRows[0] ?? null)
      : (boardRows[0] ?? null);
  const isHoldingTopSpot = Boolean(meEntry && prizeSpotLeader && meEntry.playerId === prizeSpotLeader.playerId);
  const runnerUp = isHoldingTopSpot
    ? (boardRows.find(
        (r) => r.playerId !== meEntry!.playerId && (scope !== 'prize' || (r.prizeEligible && !r.prizeCooldownUntil)),
      ) ?? null)
    : null;
  const cansBehindLeader = prizeSpotLeader ? Math.max(0, prizeSpotLeader.countedXp - myCountedXp) : 0;

  let whatToDoHeadline = '';
  let whatToDoDetail = '';
  if (!settled.leaderboardProfile) {
    whatToDoHeadline = 'Join the Leaderboard to post your standing';
    whatToDoDetail =
      myCountedXp > 0
        ? `You already have ${myCountedXp.toLocaleString()} Pop Cans (${formatClearDuration(myTotalClearSeconds)} total level time) ready for this ${period}!`
        : 'Pick your Iowa handle & county, then clear puzzles cleanly (3★, no boosters) to climb toward #1.';
  } else if (scope === 'prize' && !settled.leaderboardProfile.prizeEligibleIowa18) {
    whatToDoHeadline = 'Switch to Everyone or confirm Iowa 18+ eligibility';
    whatToDoDetail = `Your ${myCountedXp.toLocaleString()} Pop Cans & ${formatClearDuration(myTotalClearSeconds)} clear time rank on the Everyone tab.`;
  } else if (!prizeSpotLeader) {
    whatToDoHeadline = 'Clear 1 puzzle to claim the #1 spot!';
    whatToDoDetail = `No scores posted yet for this ${period} — up to ${DAILY_COUNTED_CAP.toLocaleString()} Pop Cans/day count toward the prize.`;
  } else if (isHoldingTopSpot) {
    const lead = runnerUp ? Math.max(0, myCountedXp - runnerUp.countedXp) : myCountedXp;
    whatToDoHeadline = runnerUp
      ? `You hold #1 by +${lead.toLocaleString()} Pop Cans over ${runnerUp.handle}!`
      : 'You hold the #1 prize spot!';
    whatToDoDetail =
      todayRoom > 0
        ? `Earn ${todayRoom.toLocaleString()} more Pop Cans today to max your ${DAILY_COUNTED_CAP.toLocaleString()}/day cap & keep fast clean 3★ times (${formatClearDuration(myTotalClearSeconds)} across ${myLevelsCleared} lvls).`
        : `Today's ${DAILY_COUNTED_CAP.toLocaleString()} cap is maxed! Finish a County (+300 above cap) or return at 12:00 AM CT to defend #1.`;
  } else if (cansBehindLeader === 0) {
    const starGap = Math.max(0, prizeSpotLeader.threeStarClears - myThreeStarClears);
    whatToDoHeadline = `Tied on Pop Cans with #${prizeSpotLeader.rank} ${prizeSpotLeader.handle}!`;
    whatToDoDetail =
      starGap > 0
        ? `Earn ${starGap + 1} more clean 3★ clear${starGap + 1 === 1 ? '' : 's'} (no boosters) to win the tie-breaker.`
        : prizeSpotLeader.totalClearSeconds > 0
          ? `Improve this week's clean 3★ Weekly Puzzle speed or beat ${prizeSpotLeader.handle}'s level clear pace (${formatClearDuration(prizeSpotLeader.totalClearSeconds)} across ${prizeSpotLeader.levelsCleared} lvls).`
          : `Improve this week's clean 3★ Weekly Puzzle speed or keep faster clean level clear times to win the tie-breaker.`;
  } else {
    const needed = cansBehindLeader + 1;
    const estCleanLevels = Math.max(1, Math.ceil(Math.min(needed, Math.max(150, todayRoom)) / 150));
    const leaderPaceSuffix =
      prizeSpotLeader.totalClearSeconds > 0
        ? ` (#1 time: ${formatClearDuration(prizeSpotLeader.totalClearSeconds, true)} / ${prizeSpotLeader.levelsCleared} lvls)`
        : '';
    whatToDoHeadline = `Need +${needed.toLocaleString()} Pop Cans to pass #${prizeSpotLeader.rank} ${prizeSpotLeader.handle}`;
    whatToDoDetail =
      todayRoom >= needed
        ? `Clear ~${estCleanLevels} clean 3★ level${estCleanLevels === 1 ? '' : 's'} (150 each) or this week's Weekly Puzzle — ${todayRoom.toLocaleString()} Pop Cans still available today.${leaderPaceSuffix}`
        : todayRoom > 0
          ? `Earn ${todayRoom.toLocaleString()} more Pop Cans today to fill your 1,000/day cap, then keep climbing after 12:00 AM CT (County Complete +300 counts above cap).`
          : `Today's 1,000/day cap is full! Complete a County (+300 bonus above cap) or return at 12:00 AM CT when your daily cap resets.`;
  }

  return (
    <div className="ranks-tab">
      {modeToggle}
      <div className="ranks-header-row">
        <h2 className="tab-title">Leaderboard</h2>
        <div className="ranks-header-actions">
          <button
            type="button"
            className="ranks-rules-icon-btn"
            onClick={() => openGuide('rules')}
            aria-label="Official Prize Rules"
          >
            <ScrollText size={14} /> Official Rules
          </button>
          <button
            type="button"
            className="ranks-rules-icon-btn ranks-help-only-btn"
            onClick={() => openGuide('guide')}
            aria-label="How Pop Cans and Prizes work"
            title="How It Works"
          >
            <HelpCircle size={15} />
          </button>
        </div>
      </div>

      <div className="seg-row seg-three">
        {(['week', 'month', 'year'] as const).map((item) => {
          const label = item === 'week' ? 'Weekly' : item === 'month' ? 'Monthly' : 'Yearly';
          return (
            <button
              key={item}
              className={period === item ? 'on' : ''}
              onClick={() => {
                onTap();
                setPeriod(item);
              }}
            >
              {ENABLE_SPONSORS ? label : `${label} · ${SELF_FUNDED_PRIZES[item].amountLabel}`}
            </button>
          );
        })}
      </div>

      <div className="seg-row seg-small">
        <button
          className={scope === 'prize' ? 'on' : ''}
          onClick={() => {
            onTap();
            setScope('prize');
          }}
        >
          Prize Board (Iowa 18+)
        </button>
        <button
          className={scope === 'everyone' ? 'on' : ''}
          onClick={() => {
            onTap();
            setScope('everyone');
          }}
        >
          Everyone
        </button>
      </div>

      {activeAward && (
        <div className={`winner-card status-${activeAward.status}`} role="status">
          <div className="winner-card-main">
            <Award size={20} />
            <div>
              {activeAward.status === 'pending_review' && (
                <>
                  <b>#{activeAward.rankFinished} Finish Under Review!</b>
                  <span>Verifying puzzle replays (48–72h) for {activeAward.prizeTitle}.</span>
                </>
              )}
              {activeAward.status === 'notified' && (
                <>
                  <b>You topped the Prize Board!</b>
                  <span>
                    {activeAward.prizeTitle} · Presented by {activeAward.sponsorName}
                  </span>
                </>
              )}
              {activeAward.status === 'claimed' && (
                <>
                  <b>Prize Claim Received!</b>
                  <span>
                    We&apos;ve got your claim for {activeAward.prizeTitle} — watch your email for payout &amp;
                    celebration updates!
                  </span>
                </>
              )}
              {activeAward.status === 'shipped' && (
                <>
                  <b>Prize Sent!</b>
                  <span>{activeAward.trackingNote || `${activeAward.prizeTitle} has been fulfilled!`}</span>
                </>
              )}
            </div>
          </div>
          {activeAward.status === 'notified' && (
            <button
              type="button"
              className="chunky chunky-green winner-claim-btn"
              onClick={() => {
                onTap();
                setClaiming(activeAward);
              }}
            >
              <Gift size={15} /> Claim
            </button>
          )}
        </div>
      )}

      {ENABLE_SPONSORS && bannerFlight ? (
        <SponsorLockup
          flight={bannerFlight}
          surface="ranks_banner"
          variant="banner"
          previewMode={!bannerHasRealFlight}
          occluded={joinOpen || Boolean(guideTab) || Boolean(claiming) || offersOpen}
          prefixLabel={periodLabel}
          prizeTitle={snapshot?.prize?.title ?? bannerFlight.creative.prizeTitle}
          prizeDescription={snapshot?.prize?.description ?? bannerFlight.creative.prizeDescription}
          countdownLabel={`Closes in ${formatPeriodCountdown(remainingMs)} (CT)`}
          offerCount={sponsorBundle.offers.length}
          onOpenOffers={() => {
            onTap();
            setOffersOpen(true);
          }}
          onOpenRules={() => openGuide('rules')}
        />
      ) : (
        <div className="sponsor-banner self-prize-banner" data-period={period}>
          <div className="sponsor-banner-top">
            <span className="sponsor-eyebrow">
              <Gift size={13} /> <b>{periodLabel}</b> · No purchase necessary
            </span>
            <span className="sponsor-tag self-prize-tag">Giveaway</span>
          </div>
          <h3 className="sponsor-prize-title">{selfPrize.title}</h3>
          <p className="sponsor-prize-desc">{selfPrize.prizeDescription}</p>
          <div className="sponsor-banner-foot">
            <span className="sponsor-countdown">
              <Clock size={13} /> {selfPrize.resetDate}
              {remainingMs > 0 ? ` (${formatPeriodCountdown(remainingMs)} left)` : ''}
            </span>
            <button type="button" className="sponsor-rules-link" onClick={() => openGuide('rules')}>
              <ShieldCheck size={13} /> Official Rules
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        className="cap-meter-card cap-meter-btn"
        onClick={() => openGuide('guide')}
        aria-label="Tap to see how Pop Cans and the 1,000 daily Prize Board cap work"
      >
        <div className="cap-meter-top">
          <span>
            <PopCan size={15} /> Today: <b>{todayCounted.toLocaleString()}</b> / {DAILY_COUNTED_CAP.toLocaleString()} count toward Prize Board <HelpCircle size={12} />
          </span>
          <small>{standing.title} · {settled.popCans.toLocaleString()} lifetime</small>
        </div>
        <div className="cap-meter-track">
          <div
            className={`cap-meter-fill ${todayCounted >= DAILY_COUNTED_CAP ? 'is-full' : ''}`}
            style={{ width: `${Math.min(100, Math.round((todayCounted / DAILY_COUNTED_CAP) * 100))}%` }}
          />
        </div>
      </button>

      {!settled.leaderboardProfile && (
        <button
          type="button"
          className="join-cta-banner"
          onClick={() => {
            onTap();
            setJoinOpen(true);
          }}
        >
          <UserPlus size={18} />
          <span>
            <b>Join the Leaderboard</b> — pick your Iowa handle &amp; county
          </span>
        </button>
      )}

      {settled.leaderboardProfile && scope === 'prize' && !settled.leaderboardProfile.prizeEligibleIowa18 && (
        <div className="ineligible-note">
          <span>
            Showing Iowa 18+ Prize Board. Your handle ranks on <b>Everyone</b>.
          </span>
          <button
            type="button"
            onClick={() => {
              onTap();
              setJoinOpen(true);
            }}
          >
            Update
          </button>
        </div>
      )}

      <div className="standing-goal-card" role="region" aria-label="Your standing and next goal">
        <div className="standing-goal-top">
          <span className="standing-rank-badge">
            {meEntry ? `Your Rank: #${meEntry.rank}` : settled.leaderboardProfile ? 'Not Ranked Yet' : 'Your Progress'}
          </span>
          <span className="standing-stats-pills">
            <span>
              <PopCan size={12} /> <b>{myCountedXp.toLocaleString()}</b>
            </span>
            <span>· {myThreeStarClears}× 3★</span>
            <span>
              · <Clock size={11} /> <b>{formatClearDuration(myTotalClearSeconds)}</b> ({myLevelsCleared}{' '}
              {myLevelsCleared === 1 ? 'lvl' : 'lvls'})
            </span>
          </span>
        </div>
        <div className="standing-goal-next">
          <b>{whatToDoHeadline}</b>
          <span>{whatToDoDetail}</span>
        </div>
      </div>

      <div className="board-list" role="list" aria-label="Leaderboard standings">
        {boardRows.length === 0 && (
          <p className="board-empty">
            <Sparkles size={18} /> First Pop Cans of the {period} take the #1 spot!
          </p>
        )}
        {boardRows.map((entry) => (
          <div
            key={entry.playerId}
            role="listitem"
            className={`board-row ${entry.rank <= 3 ? `rank-top-${entry.rank}` : ''} ${entry.isMe ? 'is-me' : ''}`}
          >
            <span className="board-rank">{entry.rank}</span>
            <span className="board-avatar">
              <MiniTractorAvatar />
            </span>
            <div className="board-who">
              <b>
                {entry.handle}
                {(entry.hasSupporterPass || (entry.isMe && settled.hasSupporterPass)) && <SupporterWaterDropBadge />}
                {entry.isMe && <em className="you-pill">You</em>}
                {scope === 'prize' && entry.prizeCooldownUntil && (
                  <em className="cooldown-pill" title={`Prize cooldown active until ${entry.prizeCooldownUntil}`}>
                    Cooldown
                  </em>
                )}
              </b>
              <span>
                <MapPin size={11} /> {shortCounty(entry.homeCounty)}
                {entry.threeStarClears > 0 ? ` · ${entry.threeStarClears}× 3★` : ''}
                {entry.levelsCleared > 0 ? ` · ${entry.levelsCleared} lvls` : ''}
                {entry.cleanDailyCount > 0 && entry.cleanDailyTotalMs > 0
                  ? ` · ${(entry.cleanDailyTotalMs / entry.cleanDailyCount / 1000).toFixed(1)}s daily`
                  : ''}
              </span>
            </div>
            <div
              className="board-score-col"
              title={
                entry.totalClearSeconds > 0
                  ? `Total time used to pass ${entry.levelsCleared} levels: ${formatClearDuration(entry.totalClearSeconds)}`
                  : undefined
              }
            >
              <span className="board-xp">
                <PopCan size={16} />
                <b>{entry.countedXp.toLocaleString()}</b>
              </span>
              <span className="board-clear-time">
                <Clock size={10} />
                <span>
                  {entry.totalClearSeconds > 0 ? formatClearDuration(entry.totalClearSeconds, true) : '—'}
                </span>
              </span>
            </div>
          </div>
        ))}
      </div>

      <WinnersWallSection winners={visibleWinners} />

      {onRedeemInviteCode && (
        <NeighborInviteCard progress={settled} onRedeemCode={onRedeemInviteCode} onTap={onTap} />
      )}

      <ContributorBadgesSection submissions={mySubmissions} compact />
      <div className="ranks-profile-links">
        {onOpenPassport && (
          <button
            type="button"
            className="ranks-passport-btn"
            onClick={() => {
              onTap();
              onOpenPassport('overview');
            }}
          >
            <Award size={14} /> My Iowa Passport &amp; Wardrobe
          </button>
        )}
        {onOpenMyPostcards && (
          <button
            type="button"
            className="link-button ranks-my-postcards-link"
            onClick={onOpenMyPostcards}
          >
            Open My Postcards ({mySubmissions.length})
          </button>
        )}
      </div>

      <div className="me-row me-row-live">
        <span className="me-rank">{snapshot?.me ? `#${snapshot.me.rank}` : '–'}</span>
        <span className="me-avatar">
          <MiniTractorAvatar />
        </span>
        <span className="me-name">
          <span className="me-handle-line">
            {settled.leaderboardProfile ? settled.leaderboardProfile.handle : 'You'}
            {settled.hasSupporterPass && <SupporterWaterDropBadge />}
          </span>
          <small className="me-points">
            ⏱ {formatClearDuration(myTotalClearSeconds, true)} ·{' '}
            {settled.leaderboardProfile ? shortCounty(settled.leaderboardProfile.homeCounty) : `Lv.${currentLevelId(settled)}`}{' '}
            · {standing.title}
          </small>
        </span>
        <div className="me-right">
          <span className="me-popcans">
            <PopCan size={16} />
            <b>{myCountedXp.toLocaleString()}</b>
          </span>
          <button
            type="button"
            className="me-edit-btn"
            onClick={() => {
              onTap();
              setJoinOpen(true);
            }}
            aria-label={settled.leaderboardProfile ? 'Edit leaderboard profile' : 'Join leaderboard'}
          >
            {settled.leaderboardProfile ? <Edit3 size={14} /> : 'Join'}
          </button>
        </div>
      </div>

      {joinOpen && (
        <JoinLeaderboardModal
          progress={settled}
          onSaved={onProfileSaved}
          onOpenRules={() => setGuideTab('rules')}
          onClose={() => setJoinOpen(false)}
        />
      )}
      {guideTab && (
        <OfficialRulesModal
          prize={snapshot?.prize}
          currentPopCans={settled.popCans}
          initialTab={guideTab}
          onClose={() => setGuideTab(null)}
        />
      )}
      {claiming && (
        <PrizeClaimModal
          award={claiming}
          progress={settled}
          onClaimed={(updated) => setAwards((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))}
          onOpenRules={() => setGuideTab('rules')}
          onClose={() => setClaiming(null)}
        />
      )}
      {offersOpen && (
        <OffersModal bundle={sponsorBundle} progress={settled} onClose={() => setOffersOpen(false)} />
      )}
    </div>
  );
}
