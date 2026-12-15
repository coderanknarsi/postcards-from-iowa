import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Copy,
  Gift,
  Mail,
  Play,
  RefreshCw,
  ShieldAlert,
  Truck,
  XCircle,
} from 'lucide-react';
import type { AnomalyFlag, CandidateProofAudit, LeaderboardSnapshot, SponsorPrize } from '../../leaderboard';
import { PopCan } from '../../PopCan';
import { isSponsorClearedToPublish, type SponsorAdminRecord, type SponsorshipFlight } from '../../sponsors';
import { chicagoPeriodKey, type LeaderboardPeriod } from '../../xp';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  adminApproveAward,
  adminAuditCandidateProofs,
  adminClosePeriod,
  adminDisqualifyOrForfeit,
  adminFetchStandings,
  adminListAwards,
  adminListFlags,
  adminListPrizes,
  adminMarkAwardShipped,
  adminResolveFlag,
  adminSavePrize,
  type AdminPrizeAward,
} from '../services/adminPrizes';
import { adminListFlights, adminListSponsors } from '../services/adminSponsors';

type PendingAction =
  | { kind: 'close_period'; period: LeaderboardPeriod; periodKey: string }
  | { kind: 'dq'; award: AdminPrizeAward; status: 'disqualified' | 'forfeited' }
  | { kind: 'ship'; award: AdminPrizeAward };

function formatPayoutLabel(method?: string | null, handle?: string | null): string {
  switch (method) {
    case 'venmo':
      return `Venmo${handle ? `: ${handle}` : ''}`;
    case 'paypal':
      return `PayPal${handle ? `: ${handle}` : ''}`;
    case 'zelle':
      return `Zelle${handle ? `: ${handle}` : ''}`;
    case 'shipped':
      return 'Physical Shipment';
    case 'check':
    default:
      return 'Mailed Check (Iowa Address)';
  }
}

function buildWinnerMailto(award: AdminPrizeAward, email: string): string {
  const periodLabel =
    award.periodKind === 'week' ? 'Weekly' : award.periodKind === 'month' ? 'Monthly' : 'Yearly Grand';
  const subject = `You Won the ${periodLabel} Prize in Postcards from Iowa!`;
  const greeting = award.recipientName || award.playerHandle || 'Iowa Neighbor';
  const body =
    award.status === 'claimed' || award.status === 'shipped'
      ? `Hi ${greeting},\n\n` +
        `Thanks for claiming your ${periodLabel} Prize (${award.prizeTitle}) in Postcards from Iowa!\n\n` +
        `We're getting your prize sent out now. We'll also be celebrating your win on Postcards from Iowa's social media pages — feel free to reply with a quick winner photo if you'd like us to include it, and we'd love for you to share & tag us when your prize arrives!\n\n` +
        `Congrats again,\nPostcards from Iowa`
      : `Hi ${greeting},\n\n` +
        `Congratulations! You finished #${award.rankFinished} on the Iowa 18+ Prize Board (${award.periodKey}) and won the ${award.prizeTitle}!\n\n` +
        `Please open the Postcards from Iowa app within 14 days to submit your winner claim (your Iowa residency check, preferred payout method, and publicity release).\n\n` +
        `Once confirmed, we'll get your prize right out and celebrate your win on our social media pages!\n\n` +
        `Congrats again,\nPostcards from Iowa`;
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function PrizesPanel({ onToast }: { onToast: (msg: string) => void }) {
  const [period, setPeriod] = useState<LeaderboardPeriod>('week');
  const [board, setBoard] = useState<LeaderboardSnapshot | null>(null);
  const [prizes, setPrizes] = useState<SponsorPrize[]>([]);
  const [awards, setAwards] = useState<AdminPrizeAward[]>([]);
  const [flags, setFlags] = useState<AnomalyFlag[]>([]);
  const [sponsors, setSponsors] = useState<SponsorAdminRecord[]>([]);
  const [flights, setFlights] = useState<SponsorshipFlight[]>([]);
  const [audit, setAudit] = useState<CandidateProofAudit | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);

  // Prize editor form
  const [formPeriod, setFormPeriod] = useState<LeaderboardPeriod>('week');
  const [formKey, setFormKey] = useState(() => chicagoPeriodKey('week'));
  const [linkedSponsorId, setLinkedSponsorId] = useState('');
  const [linkedFlightId, setLinkedFlightId] = useState('');
  const [sponsorName, setSponsorName] = useState('');
  const [sponsorTagline, setSponsorTagline] = useState('');
  const [sponsorUrl, setSponsorUrl] = useState('');
  const [prizeTitle, setPrizeTitle] = useState('');
  const [prizeDesc, setPrizeDesc] = useState('');
  const [arvUsd, setArvUsd] = useState('50');

  const refreshAll = async () => {
    setBusy(true);
    try {
      const [snap, prizeList, awardList, flagList, spList, flList] = await Promise.all([
        adminFetchStandings(period, 'prize'),
        adminListPrizes(),
        adminListAwards(),
        adminListFlags(),
        adminListSponsors().catch(() => [] as SponsorAdminRecord[]),
        adminListFlights().catch(() => [] as SponsorshipFlight[]),
      ]);
      setBoard(snap);
      setPrizes(prizeList);
      setAwards(awardList);
      setFlags(flagList);
      setSponsors(spList);
      setFlights(flList);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load Prize Board data.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void refreshAll();
  }, [period]);

  const handleSponsorPick = (spId: string) => {
    setLinkedSponsorId(spId);
    setLinkedFlightId('');
    const sp = sponsors.find((s) => s.id === spId);
    if (sp) {
      setSponsorName(sp.name);
      setSponsorTagline(sp.tagline);
      setSponsorUrl(sp.websiteUrl ?? '');
      const matchingFlight = flights.find(
        (f) => f.sponsorId === spId && f.placement === 'prize_presenter' && f.periodKind === formPeriod,
      );
      if (matchingFlight) setLinkedFlightId(matchingFlight.id);
    }
  };

  const handleSavePrize = async () => {
    if (!sponsorName.trim() || !prizeTitle.trim()) {
      onToast('Sponsor advertiser name and prize title are required.');
      return;
    }
    setBusy(true);
    try {
      await adminSavePrize({
        periodKind: formPeriod,
        periodKey: formKey.trim() || chicagoPeriodKey(formPeriod),
        sponsorId: linkedSponsorId || null,
        sponsorshipId: linkedFlightId || null,
        sponsorName: sponsorName.trim(),
        sponsorTagline: sponsorTagline.trim(),
        sponsorUrl: sponsorUrl.trim() || undefined,
        title: prizeTitle.trim(),
        description: prizeDesc.trim(),
        arvUsd: Math.max(0, Number(arvUsd) || 0),
      });
      onToast(`Saved ${formPeriod} prize (${formKey}).`);
      await refreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save prize.');
    } finally {
      setBusy(false);
    }
  };

  const runProofAudit = async (playerId: string) => {
    setBusy(true);
    try {
      const res = await adminAuditCandidateProofs(playerId);
      setAudit(res);
      onToast(
        res.failedReasons.length === 0
          ? `Replay check clean for ${res.handle} (${res.verifiedCount}/${res.totalChecked} deterministic proofs verified).`
          : `Replay check flagged ${res.failedReasons.length} issue(s) for ${res.handle}!`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not audit candidate proofs.');
    } finally {
      setBusy(false);
    }
  };

  const clearedSponsors = sponsors.filter((s) => isSponsorClearedToPublish(s, s.privateInfo));
  const presenterFlights = flights.filter(
    (f) => (!linkedSponsorId || f.sponsorId === linkedSponsorId) && f.placement === 'prize_presenter',
  );

  return (
    <div className="adm-two-col">
      <div className="adm-col-stack">
        {/* Standings & Replay Verification */}
        <section className="adm-card">
          <div className="adm-card-head">
            <h3>
              <Award size={17} /> Live Prize Standings (Iowa 18+)
            </h3>
            <div className="adm-row-gap">
              <div className="adm-seg">
                {(['week', 'month', 'year'] as LeaderboardPeriod[]).map((p) => (
                  <button key={p} type="button" className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>
                    {p}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="adm-btn adm-btn-ghost adm-btn-sm"
                disabled={busy}
                onClick={() => void refreshAll()}
              >
                <RefreshCw size={14} /> Refresh
              </button>
            </div>
          </div>

          <p className="adm-muted">
            Active CT Window: <b>{board?.periodKey ?? chicagoPeriodKey(period)}</b>. Audit top candidates&apos;
            deterministic puzzle proofs before approving an award.
          </p>

          <div className="adm-table-list">
            {(board?.rows ?? []).length === 0 && (
              <p className="adm-empty">No eligible standings recorded for this window yet.</p>
            )}
            {(board?.rows ?? []).slice(0, 15).map((row) => (
              <div key={row.playerId} className="adm-standing-row">
                <span className="adm-rank-pill">#{row.rank}</span>
                <div className="adm-standing-who">
                  <b>{row.handle}</b>
                  <small>
                    {row.homeCounty} · {row.threeStarClears}× 3★
                    {row.totalClearSeconds > 0
                      ? ` · ${Math.floor(row.totalClearSeconds / 60)}m ${String(row.totalClearSeconds % 60).padStart(2, '0')}s (${row.levelsCleared} lvls)`
                      : ''}{' '}
                    · {row.playDays}d played
                  </small>
                </div>
                <span className="adm-standing-xp">
                  <PopCan size={14} /> <b>{row.countedXp.toLocaleString()}</b>
                </span>
                <button
                  type="button"
                  className="adm-btn adm-btn-blue adm-btn-sm"
                  disabled={busy}
                  onClick={() => void runProofAudit(row.playerId)}
                >
                  <Play size={12} /> Verify Replays
                </button>
              </div>
            ))}
          </div>

          {audit && (
            <div className={`adm-callout ${audit.failedReasons.length > 0 ? 'kind-error' : 'kind-ok'}`}>
              <b>
                Deterministic Replay Audit — {audit.handle}: {audit.verifiedCount}/{audit.totalChecked} logs verified
              </b>
              <p>
                {audit.failedReasons.length === 0
                  ? 'Every recorded fixed-step action log cleared deterministically in gameReducer.'
                  : `Failures: ${audit.failedReasons.join('; ')}`}
              </p>
            </div>
          )}

          <div className="adm-action-bar">
            <button
              type="button"
              className="adm-btn adm-btn-amber"
              disabled={busy}
              onClick={() =>
                setPendingAction({
                  kind: 'close_period',
                  period,
                  periodKey: board?.periodKey ?? chicagoPeriodKey(period),
                })
              }
            >
              <Award size={15} /> Snapshot &amp; Queue Winner ({board?.periodKey ?? period})
            </button>
          </div>
        </section>

        {/* Anti-Cheat Anomaly Flags */}
        <section className="adm-card">
          <div className="adm-card-head">
            <h3>
              <ShieldAlert size={17} /> Open Anti-Cheat Anomaly Flags ({flags.length})
            </h3>
          </div>
          {flags.length === 0 ? (
            <p className="adm-empty">No open velocity, fast-clear, integrity, or device-cluster flags.</p>
          ) : (
            <div className="adm-table-list">
              {flags.map((flag) => (
                <div key={flag.id} className={`adm-flag-row sev-${flag.severity}`}>
                  <AlertTriangle size={16} />
                  <div style={{ flex: 1 }}>
                    <b>
                      {flag.handle} · {flag.kind}
                    </b>
                    <small style={{ display: 'block' }}>{flag.detail}</small>
                  </div>
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost adm-btn-sm"
                    disabled={busy}
                    onClick={() =>
                      void adminResolveFlag(flag.id).then(() => {
                        onToast('Anomaly flag marked resolved.');
                        return refreshAll();
                      })
                    }
                  >
                    Resolve
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="adm-col-stack">
        {/* Winner Claims & Shipping Fulfillment */}
        <section className="adm-card">
          <div className="adm-card-head">
            <h3>
              <Truck size={17} /> Winner Verification &amp; Fulfillment ({awards.length})
            </h3>
          </div>
          <p className="adm-muted">
            Winner mailing addresses are loaded in memory only for fulfillment and are never cached in browser storage.
          </p>
          {awards.length === 0 && <p className="adm-empty">No closed period awards queued yet.</p>}
          <div className="adm-table-list">
            {awards.map((award) => {
              const bestEmail = award.recipientEmail || award.contactEmail || '';
              const bestSocial = award.socialHandle || award.contactSocialHandle || '';
              const hasPublicityConsent = Boolean(award.showcaseOk || award.contactPublicityConsent);
              return (
              <div key={award.id} className="adm-award-card">
                <div className="adm-award-top">
                  <div>
                    <b>
                      [{award.periodKind.toUpperCase()} {award.periodKey}] #{award.rankFinished}{' '}
                      {award.playerHandle ?? award.playerId}
                    </b>
                    <span className="adm-muted" style={{ display: 'block', fontSize: 12.5 }}>
                      {award.countedXp.toLocaleString()} Pop Cans · {award.prizeTitle} ({award.sponsorName} · $
                      {award.arvUsd})
                    </span>
                  </div>
                  <span className={`adm-status-badge st-${award.status}`}>{award.status}</span>
                </div>

                {(bestEmail || bestSocial || hasPublicityConsent) && (
                  <div className="adm-shipping-box" style={{ marginTop: 8 }}>
                    <b>Winner Contact &amp; Socials:</b>
                    {bestEmail ? (
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4 }}>
                        <span>{bestEmail}</span>
                        <a
                          href={buildWinnerMailto(award, bestEmail)}
                          className="adm-btn adm-btn-blue adm-btn-sm"
                          style={{ textDecoration: 'none' }}
                        >
                          <Mail size={12} /> Email Winner
                        </a>
                        <button
                          type="button"
                          className="adm-btn adm-btn-ghost adm-btn-sm"
                          onClick={() => {
                            void navigator.clipboard?.writeText(bestEmail);
                            onToast(`Copied ${bestEmail}`);
                          }}
                        >
                          <Copy size={12} /> Copy
                        </button>
                      </div>
                    ) : (
                      <small style={{ display: 'block', color: '#b45309' }}>
                        No private email on file yet (enrolled before contact email update — they will see the Home
                        Screen claim popup in-app).
                      </small>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 4, fontSize: 12 }}>
                      {bestSocial && <span>Social tag: <b>{bestSocial}</b></span>}
                      <span>
                        Publicity Release: <b>{hasPublicityConsent ? 'Agreed ✓' : 'Pending Claim'}</b>
                      </span>
                      {award.sharePledge && <span>Winner Share Pledge: <b>Yes ✓</b></span>}
                    </div>
                  </div>
                )}

                {award.recipientName && (
                  <div className="adm-shipping-box">
                    <b>Payout &amp; Verified Iowa Address:</b>
                    <div>
                      Payout: <b>{formatPayoutLabel(award.payoutMethod, award.payoutHandle)}</b>
                    </div>
                    <div>{award.recipientName}</div>
                    {award.shippingLine1 && <div>{award.shippingLine1}</div>}
                    {award.shippingLine2 && <div>{award.shippingLine2}</div>}
                    <div>
                      {[award.shippingCity, award.shippingState, award.shippingZip].filter(Boolean).join(', ')}
                    </div>
                    {award.trackingNote && <small style={{ display: 'block' }}>Fulfillment Note: {award.trackingNote}</small>}
                  </div>
                )}

                <div className="adm-row-gap" style={{ marginTop: 8 }}>
                  {award.status === 'pending_review' && (
                    <>
                      <button
                        type="button"
                        className="adm-btn adm-btn-primary adm-btn-sm"
                        disabled={busy}
                        onClick={() =>
                          void adminApproveAward(award.id).then(() => {
                            onToast('Winner approved & notified in-app (14-day claim window opened). Use Email Winner to notify by email too!');
                            return refreshAll();
                          })
                        }
                      >
                        <CheckCircle2 size={13} /> Approve &amp; Notify (14d)
                      </button>
                      <button
                        type="button"
                        className="adm-btn adm-btn-danger adm-btn-sm"
                        disabled={busy}
                        onClick={() => setPendingAction({ kind: 'dq', award, status: 'disqualified' })}
                      >
                        <XCircle size={13} /> Disqualify &amp; Promote Runner-Up
                      </button>
                    </>
                  )}
                  {award.status === 'notified' && (
                    <button
                      type="button"
                      className="adm-btn adm-btn-amber adm-btn-sm"
                      disabled={busy}
                      onClick={() => setPendingAction({ kind: 'dq', award, status: 'forfeited' })}
                    >
                      Mark Forfeited &amp; Promote Runner-Up
                    </button>
                  )}
                  {award.status === 'claimed' && (
                    <button
                      type="button"
                      className="adm-btn adm-btn-primary adm-btn-sm"
                      disabled={busy}
                      onClick={() => setPendingAction({ kind: 'ship', award })}
                    >
                      <Truck size={13} /> Mark Paid / Fulfilled
                    </button>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        </section>

        {/* Period Prize Configuration */}
        <section className="adm-card">
          <div className="adm-card-head">
            <h3>
              <Gift size={17} /> Configure Period Prize
            </h3>
          </div>
          <div className="adm-form-grid">
            <label className="adm-field">
              <span>Board Period</span>
              <select
                value={formPeriod}
                onChange={(e) => {
                  const next = e.target.value as LeaderboardPeriod;
                  setFormPeriod(next);
                  setFormKey(chicagoPeriodKey(next));
                }}
              >
                <option value="week">Weekly</option>
                <option value="month">Monthly Grand Prize</option>
                <option value="year">Year-End Grand Prize</option>
              </select>
            </label>
            <label className="adm-field">
              <span>Period Key (America/Chicago)</span>
              <input value={formKey} onChange={(e) => setFormKey(e.target.value)} placeholder="2026-11-09" />
            </label>
            <label className="adm-field">
              <span>Link Cleared Sponsor (Recommended)</span>
              <select value={linkedSponsorId} onChange={(e) => handleSponsorPick(e.target.value)}>
                <option value="">Manual / Custom Entry</option>
                {clearedSponsors.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="adm-field">
              <span>Link Prize Presenter Flight</span>
              <select value={linkedFlightId} onChange={(e) => setLinkedFlightId(e.target.value)}>
                <option value="">Auto / None</option>
                {presenterFlights.map((fl) => (
                  <option key={fl.id} value={fl.id}>
                    {fl.sponsorName} ({fl.startsOn} → {fl.endsOn})
                  </option>
                ))}
              </select>
            </label>
            <label className="adm-field">
              <span>Sponsor Display Name</span>
              <input value={sponsorName} onChange={(e) => setSponsorName(e.target.value)} />
            </label>
            <label className="adm-field">
              <span>ARV ($ USD — Flag ≥$600 1099-MISC)</span>
              <input type="number" min="0" value={arvUsd} onChange={(e) => setArvUsd(e.target.value)} />
            </label>
            <label className="adm-field adm-col-span-2">
              <span>Prize Title</span>
              <input
                value={prizeTitle}
                onChange={(e) => setPrizeTitle(e.target.value)}
                placeholder="Iowa Sweet Corn & Cheese Curd Box"
              />
            </label>
            <label className="adm-field adm-col-span-2">
              <span>Sponsor Tagline</span>
              <input value={sponsorTagline} onChange={(e) => setSponsorTagline(e.target.value)} />
            </label>
            <label className="adm-field adm-col-span-2">
              <span>Prize Details</span>
              <input value={prizeDesc} onChange={(e) => setPrizeDesc(e.target.value)} />
            </label>
          </div>
          <div className="adm-action-bar">
            <button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={() => void handleSavePrize()}>
              <Gift size={15} /> Save Period Prize
            </button>
          </div>

          <div className="adm-table-list" style={{ marginTop: 12 }}>
            {prizes.map((pr) => (
              <button
                key={pr.id}
                type="button"
                className="adm-list-row-btn"
                onClick={() => {
                  setFormPeriod(pr.periodKind);
                  setFormKey(pr.periodKey);
                  setLinkedSponsorId(pr.sponsorId ?? '');
                  setLinkedFlightId(pr.sponsorshipId ?? '');
                  setSponsorName(pr.sponsorName);
                  setSponsorTagline(pr.sponsorTagline);
                  setSponsorUrl(pr.sponsorUrl ?? '');
                  setPrizeTitle(pr.title);
                  setPrizeDesc(pr.description);
                  setArvUsd(String(pr.arvUsd));
                }}
              >
                <span>
                  <b>
                    [{pr.periodKind}] {pr.title}
                  </b>
                  <small>
                    Presented by {pr.sponsorName} (${pr.arvUsd}) · Key {pr.periodKey}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>

      {pendingAction?.kind === 'close_period' && (
        <ConfirmDialog
          title={`Close ${pendingAction.period.toUpperCase()} (${pendingAction.periodKey})?`}
          description="This snapshots the #1 eligible Iowa 18+ finisher into pending_review so you can audit deterministic puzzle proofs before notifying them."
          confirmLabel="Close Period & Queue #1"
          tone="warn"
          busy={busy}
          onCancel={() => setPendingAction(null)}
          onConfirm={async () => {
            setBusy(true);
            try {
              const count = await adminClosePeriod(pendingAction.period, pendingAction.periodKey);
              setPendingAction(null);
              onToast(
                count > 0
                  ? `Closed ${pendingAction.periodKey} — top candidate queued for review.`
                  : `Period ${pendingAction.periodKey} already closed or had no eligible entries.`,
              );
              await refreshAll();
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Could not close period.');
            } finally {
              setBusy(false);
            }
          }}
        />
      )}

      {pendingAction?.kind === 'dq' && (
        <ConfirmDialog
          title={
            pendingAction.status === 'disqualified'
              ? `Disqualify ${pendingAction.award.playerHandle ?? 'Candidate'}?`
              : `Forfeit Unclaimed Award for ${pendingAction.award.playerHandle ?? 'Candidate'}?`
          }
          description="This updates the award status, records a non-PII admin audit log entry, and automatically queues the next-highest eligible Iowa 18+ finisher for review."
          confirmLabel={pendingAction.status === 'disqualified' ? 'Disqualify & Promote Next' : 'Forfeit & Promote Next'}
          tone="danger"
          inputLabel="Audit Reason (Required — Non-PII)"
          inputDefaultValue={pendingAction.status === 'disqualified' ? 'Failed deterministic replay audit' : '14-day claim window expired'}
          inputRequired
          busy={busy}
          onCancel={() => setPendingAction(null)}
          onConfirm={async (reason) => {
            setBusy(true);
            try {
              await adminDisqualifyOrForfeit(pendingAction.award.id, pendingAction.status, reason);
              setPendingAction(null);
              onToast(`Marked ${pendingAction.status} and promoted next eligible runner-up.`);
              await refreshAll();
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Could not update award.');
            } finally {
              setBusy(false);
            }
          }}
        />
      )}

      {pendingAction?.kind === 'ship' && (
        <ConfirmDialog
          title={`Mark Prize Fulfilled for ${pendingAction.award.playerHandle ?? 'Winner'}?`}
          description={`Confirm payout or shipment of "${pendingAction.award.prizeTitle}" (${formatPayoutLabel(pendingAction.award.payoutMethod, pendingAction.award.payoutHandle)}) to ${pendingAction.award.shippingCity ?? 'Iowa'}.`}
          confirmLabel="Mark Paid / Fulfilled"
          tone="primary"
          inputLabel="Payout Reference or Carrier Tracking Note"
          inputDefaultValue={
            pendingAction.award.payoutMethod === 'venmo'
              ? `Paid via Venmo (${pendingAction.award.payoutHandle ?? ''})`
              : pendingAction.award.payoutMethod === 'paypal'
                ? `Paid via PayPal (${pendingAction.award.payoutHandle ?? ''})`
                : pendingAction.award.payoutMethod === 'zelle'
                  ? `Paid via Zelle (${pendingAction.award.payoutHandle ?? ''})`
                  : 'Check / prize mailed via USPS from Iowa'
          }
          inputRequired
          busy={busy}
          onCancel={() => setPendingAction(null)}
          onConfirm={async (trackingNote) => {
            setBusy(true);
            try {
              await adminMarkAwardShipped(pendingAction.award.id, trackingNote);
              setPendingAction(null);
              onToast('Award marked paid / fulfilled!');
              await refreshAll();
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Could not mark award fulfilled.');
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}
