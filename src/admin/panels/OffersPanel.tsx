import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Ticket, Upload } from 'lucide-react';
import { IOWA_COUNTY_REGIONS } from '../../countyRegions';
import type {
  OfferLifecycleStatus,
  OfferServiceAreaMode,
  OfferUnlockRule,
  SponsorAdminRecord,
  SponsorOffer,
} from '../../sponsors';
import { chicagoDateKey } from '../../xp';
import {
  adminImportRedeemedCodes,
  adminListOffers,
  adminListSponsors,
  adminSaveOfferWithCodes,
  parseAndValidateCouponCodes,
} from '../services/adminSponsors';

function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta, 12)).toISOString().slice(0, 10);
}

function addUniqueCounty(list: string[], value: string): string[] {
  const clean = value.trim();
  if (!clean || list.includes(clean)) return list;
  return [...list, clean];
}

export function OffersPanel({ onToast }: { onToast: (msg: string) => void }) {
  const today = chicagoDateKey();
  const [sponsors, setSponsors] = useState<SponsorAdminRecord[]>([]);
  const [offers, setOffers] = useState<
    Array<SponsorOffer & { totalCodes: number; claimedCount: number; redeemedCount: number; active: boolean }>
  >([]);
  const [busy, setBusy] = useState(false);

  const [ofId, setOfId] = useState<string | undefined>(undefined);
  const [ofSponsorId, setOfSponsorId] = useState('');
  const [ofStatus, setOfStatus] = useState<OfferLifecycleStatus>('active');
  const [ofPrimaryCounty, setOfPrimaryCounty] = useState('');
  const [ofPrimaryTown, setOfPrimaryTown] = useState('');
  const [ofServiceMode, setOfServiceMode] = useState<OfferServiceAreaMode>('single_county');
  const [ofServiceCounties, setOfServiceCounties] = useState<string[]>([]);
  const [ofServicePicker, setOfServicePicker] = useState('');
  const [ofRedemptionLocations, setOfRedemptionLocations] = useState('');
  const [ofFeaturedCounties, setOfFeaturedCounties] = useState<string[]>([]);
  const [ofFeaturedPicker, setOfFeaturedPicker] = useState('');
  const [ofTitle, setOfTitle] = useState('');
  const [ofSummary, setOfSummary] = useState('');
  const [ofTerms, setOfTerms] = useState(
    'Valid at participating Iowa locations only. No purchase necessary. Limit 1 per player.',
  );
  const [ofRule, setOfRule] = useState<OfferUnlockRule>('any_play');
  const [ofCounty, setOfCounty] = useState('');
  const [ofStart, setOfStart] = useState(today);
  const [ofEnd, setOfEnd] = useState(() => shiftDay(today, 30));
  const [ofCodesCsv, setOfCodesCsv] = useState('');

  const [redeemOfferId, setRedeemOfferId] = useState('');
  const [redeemCsv, setRedeemCsv] = useState('');

  const refreshAll = async () => {
    setBusy(true);
    try {
      const [spList, ofList] = await Promise.all([adminListSponsors(), adminListOffers()]);
      setSponsors(spList);
      setOffers(ofList);
      if (!ofSponsorId && spList[0]) {
        setOfSponsorId(spList[0].id);
        if (!ofPrimaryCounty && spList[0].homeCounty) setOfPrimaryCounty(spList[0].homeCounty);
        if (!ofPrimaryTown && spList[0].homeTown) setOfPrimaryTown(spList[0].homeTown);
      }
      if (!redeemOfferId && ofList[0]) setRedeemOfferId(ofList[0].id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load Neighbor Perks.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void refreshAll();
  }, []);

  const codeValidation = useMemo(() => parseAndValidateCouponCodes(ofCodesCsv), [ofCodesCsv]);

  const resetForm = (sponsor?: SponsorAdminRecord) => {
    setOfId(undefined);
    setOfStatus('active');
    setOfPrimaryCounty(sponsor?.homeCounty ?? '');
    setOfPrimaryTown(sponsor?.homeTown ?? '');
    setOfServiceMode('single_county');
    setOfServiceCounties([]);
    setOfServicePicker('');
    setOfRedemptionLocations('');
    setOfFeaturedCounties([]);
    setOfFeaturedPicker('');
    setOfTitle('');
    setOfSummary('');
    setOfCodesCsv('');
  };

  const handleSaveOffer = async () => {
    if (!ofSponsorId || !ofTitle.trim()) {
      onToast('Select a sponsor and enter a perk title.');
      return;
    }
    setBusy(true);
    try {
      const res = await adminSaveOfferWithCodes({
        id: ofId,
        sponsorId: ofSponsorId,
        primaryCounty: ofPrimaryCounty || null,
        primaryTown: ofPrimaryTown || null,
        state: 'IA',
        serviceAreaMode: ofServiceMode,
        serviceCounties: ofServiceMode === 'multi_county' ? ofServiceCounties : [],
        redemptionLocations: ofRedemptionLocations,
        featuredCounties: ofFeaturedCounties,
        title: ofTitle,
        summary: ofSummary,
        terms: ofTerms,
        unlockRule: ofRule,
        unlockCounty: ofRule === 'county_complete' ? ofCounty || null : null,
        startsOn: ofStart,
        endsOn: ofEnd,
        status: ofStatus,
        active: ofStatus === 'active',
        codesCsv: ofCodesCsv,
      });
      resetForm(sponsors.find((s) => s.id === ofSponsorId));
      onToast(
        `Saved Neighbor Perk (${res.insertedCodes} new single-use codes imported, ${res.skippedDuplicates} duplicates skipped).`,
      );
      await refreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not publish Neighbor Perk.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportRedeemed = async () => {
    if (!redeemOfferId) return;
    setBusy(true);
    try {
      const updated = await adminImportRedeemedCodes(redeemOfferId, redeemCsv);
      setRedeemCsv('');
      onToast(`Marked ${updated} code(s) confirmed redeemed via store POS.`);
      await refreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not import redeemed codes.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="adm-two-col">
      <section className="adm-card">
        <div className="adm-card-head">
          <h3>
            <Ticket size={17} /> {ofId ? 'Edit Neighbor Perk & Service Area' : 'Create In-Store Neighbor Perk'}
          </h3>
          <div className="adm-row-gap">
            {ofId && (
              <button
                type="button"
                className="adm-btn adm-btn-ghost adm-btn-sm"
                onClick={() => resetForm(sponsors.find((s) => s.id === ofSponsorId))}
              >
                + New Perk
              </button>
            )}
            <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" disabled={busy} onClick={() => void refreshAll()}>
              <RefreshCw size={14} />
            </button>
          </div>
        </div>

        <p className="adm-muted">
          Policy &amp; Geographic Integrity: Neighbor Perks award 0 Pop Cans and are unlocked strictly by puzzle play.
          Physical location, discovery service counties, redemption locations, and paid featured counties are kept
          strictly separate so a multi-county service area never auto-grants featured placement.
        </p>

        <div className="adm-form-grid">
          <label className="adm-field">
            <span>Sponsor</span>
            <select
              value={ofSponsorId}
              onChange={(e) => {
                const nextId = e.target.value;
                setOfSponsorId(nextId);
                const sp = sponsors.find((s) => s.id === nextId);
                if (!ofId && sp) {
                  setOfPrimaryCounty(sp.homeCounty ?? '');
                  setOfPrimaryTown(sp.homeTown ?? '');
                }
              }}
            >
              {sponsors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="adm-field">
            <span>Lifecycle Status</span>
            <select value={ofStatus} onChange={(e) => setOfStatus(e.target.value as OfferLifecycleStatus)}>
              <option value="active">Active (Discoverable)</option>
              <option value="draft">Draft (Unpublished)</option>
              <option value="paused">Paused (Hidden from discovery)</option>
              <option value="archived">Archived (Historical claims preserved)</option>
            </select>
          </label>

          <label className="adm-field">
            <span>Physical Primary County</span>
            <select value={ofPrimaryCounty} onChange={(e) => setOfPrimaryCounty(e.target.value)}>
              <option value="">Select primary Iowa county…</option>
              {IOWA_COUNTY_REGIONS.map((c) => (
                <option key={c.id} value={c.label}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="adm-field">
            <span>Physical Primary Town</span>
            <input
              value={ofPrimaryTown}
              onChange={(e) => setOfPrimaryTown(e.target.value)}
              placeholder="e.g. Spencer, Decorah, Winterset"
            />
          </label>

          <label className="adm-field">
            <span>Discovery Service Area Mode</span>
            <select
              value={ofServiceMode}
              onChange={(e) => setOfServiceMode(e.target.value as OfferServiceAreaMode)}
            >
              <option value="single_county">Single County (Primary county only)</option>
              <option value="multi_county">Multi-County Service Area</option>
              <option value="statewide">Statewide Iowa</option>
            </select>
          </label>
          <label className="adm-field">
            <span>Server-Enforced Gameplay Unlock Rule</span>
            <select value={ofRule} onChange={(e) => setOfRule(e.target.value as OfferUnlockRule)}>
              <option value="any_play">Clear any puzzle</option>
              <option value="daily_complete">Complete any Weekly Puzzle</option>
              <option value="county_complete">Complete an Iowa County</option>
              <option value="sponsored_puzzle">Play Featured / Sponsored Puzzle</option>
            </select>
          </label>

          {ofServiceMode === 'multi_county' && (
            <div className="adm-field adm-col-span-2">
              <span>Discovery Service Counties (Non-featured reach only)</span>
              <div className="adm-row-gap">
                <select value={ofServicePicker} onChange={(e) => setOfServicePicker(e.target.value)}>
                  <option value="">Add a service county…</option>
                  {IOWA_COUNTY_REGIONS.map((c) => (
                    <option key={c.id} value={c.label}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="adm-btn adm-btn-ghost adm-btn-sm"
                  disabled={!ofServicePicker}
                  onClick={() => {
                    setOfServiceCounties((prev) => addUniqueCounty(prev, ofServicePicker));
                    setOfServicePicker('');
                  }}
                >
                  + Add County
                </button>
              </div>
              {ofServiceCounties.length > 0 && (
                <div className="adm-row-gap" style={{ flexWrap: 'wrap', marginTop: 6 }}>
                  {ofServiceCounties.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="adm-tag-pill"
                      onClick={() => setOfServiceCounties((prev) => prev.filter((item) => item !== c))}
                      title="Remove service county"
                    >
                      {c} ×
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <label className="adm-field adm-col-span-2">
            <span>Physical In-Store Redemption Locations</span>
            <input
              value={ofRedemptionLocations}
              onChange={(e) => setOfRedemptionLocations(e.target.value)}
              placeholder="e.g. Grand Ave Spencer counter & Okoboji Lakeside shop"
            />
          </label>

          <div className="adm-field adm-col-span-2">
            <span>Paid Featured Counties (Explicit paid placement ONLY — separate from service area)</span>
            <div className="adm-row-gap">
              <select value={ofFeaturedPicker} onChange={(e) => setOfFeaturedPicker(e.target.value)}>
                <option value="">Add a paid featured county…</option>
                {IOWA_COUNTY_REGIONS.map((c) => (
                  <option key={c.id} value={c.label}>
                    {c.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="adm-btn adm-btn-ghost adm-btn-sm"
                disabled={!ofFeaturedPicker}
                onClick={() => {
                  setOfFeaturedCounties((prev) => addUniqueCounty(prev, ofFeaturedPicker));
                  setOfFeaturedPicker('');
                }}
              >
                + Add Featured County
              </button>
            </div>
            {ofFeaturedCounties.length > 0 && (
              <div className="adm-row-gap" style={{ flexWrap: 'wrap', marginTop: 6 }}>
                {ofFeaturedCounties.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="adm-tag-pill"
                    onClick={() => setOfFeaturedCounties((prev) => prev.filter((item) => item !== c))}
                    title="Remove paid featured county"
                  >
                    ★ {c} ×
                  </button>
                ))}
              </div>
            )}
          </div>

          {ofRule === 'county_complete' && (
            <label className="adm-field adm-col-span-2">
              <span>Specific County Required for Unlock</span>
              <select value={ofCounty} onChange={(e) => setOfCounty(e.target.value)}>
                <option value="">Select Iowa county…</option>
                {IOWA_COUNTY_REGIONS.map((c) => (
                  <option key={c.id} value={c.label}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="adm-field adm-col-span-2">
            <span>Perk Title</span>
            <input
              value={ofTitle}
              onChange={(e) => setOfTitle(e.target.value)}
              placeholder="Free Warm Cinnamon Roll or Large Fountain Pop"
            />
          </label>
          <label className="adm-field adm-col-span-2">
            <span>Short Summary</span>
            <input
              value={ofSummary}
              onChange={(e) => setOfSummary(e.target.value)}
              placeholder="Show your single-use code at participating Iowa counters."
            />
          </label>
          <label className="adm-field">
            <span>Starts On (CT)</span>
            <input type="date" value={ofStart} onChange={(e) => setOfStart(e.target.value)} />
          </label>
          <label className="adm-field">
            <span>Ends On (CT)</span>
            <input type="date" value={ofEnd} onChange={(e) => setOfEnd(e.target.value)} />
          </label>
          <label className="adm-field adm-col-span-2">
            <span>Terms (Iowa-Only)</span>
            <input value={ofTerms} onChange={(e) => setOfTerms(e.target.value)} />
          </label>
          <label className="adm-field adm-col-span-2">
            <span>Single-Use Coupon Codes (A–Z, 0–9, hyphen, underscore · 3–64 chars · max 5,000/batch)</span>
            <textarea
              rows={5}
              value={ofCodesCsv}
              onChange={(e) => setOfCodesCsv(e.target.value)}
              placeholder={'IOWA-PERK-1001\nIOWA-PERK-1002\nIOWA-PERK-1003'}
            />
          </label>
        </div>

        {ofCodesCsv.trim().length > 0 && (
          <div className={`adm-callout ${codeValidation.rejectedCodes.length > 0 ? 'kind-error' : 'kind-ok'}`}>
            <b>
              Batch Check: {codeValidation.acceptedCodes.length} valid unique code(s) ·{' '}
              {codeValidation.duplicateCodes.length} duplicate(s) skipped · {codeValidation.rejectedCodes.length}{' '}
              invalid rejected
            </b>
            {codeValidation.rejectedCodes.length > 0 && (
              <p>
                Invalid tokens (fix before saving):{' '}
                <code>
                  {codeValidation.rejectedCodes
                    .slice(0, 6)
                    .map((r) => `${r.raw} (${r.reason})`)
                    .join(', ')}
                </code>
              </p>
            )}
          </div>
        )}

        <div className="adm-action-bar">
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={busy || codeValidation.rejectedCodes.length > 0}
            onClick={() => void handleSaveOffer()}
          >
            <Ticket size={15} /> {ofId ? 'Update Perk & Append Codes' : 'Publish Perk & Single-Use Codes'}
          </button>
        </div>
      </section>

      <section className="adm-card">
        <div className="adm-card-head">
          <h3>
            <Upload size={17} /> Active Perks &amp; POS Redeemed-Code Reconciliation
          </h3>
        </div>
        <div className="adm-table-list" style={{ marginBottom: 16 }}>
          {offers.length === 0 && <p className="adm-empty">No Neighbor Perks created yet.</p>}
          {offers.map((o) => {
            const areaTag =
              o.serviceAreaMode === 'statewide'
                ? 'Statewide'
                : o.serviceCounties && o.serviceCounties.length > 1
                  ? `${o.serviceCounties.length} counties`
                  : o.primaryCounty || 'Iowa';
            return (
              <button
                key={o.id}
                type="button"
                className={`adm-list-row-btn ${ofId === o.id ? 'on' : ''}`}
                onClick={() => {
                  setOfId(o.id);
                  setOfSponsorId(o.sponsorId);
                  setOfStatus(o.status ?? (o.active ? 'active' : 'paused'));
                  setOfPrimaryCounty(o.primaryCounty ?? '');
                  setOfPrimaryTown(o.primaryTown ?? '');
                  setOfServiceMode(o.serviceAreaMode ?? 'single_county');
                  setOfServiceCounties(o.serviceCounties ?? []);
                  setOfRedemptionLocations(o.redemptionLocations ?? '');
                  setOfFeaturedCounties(o.featuredCounties ?? []);
                  setOfTitle(o.title);
                  setOfSummary(o.summary);
                  setOfTerms(o.terms);
                  setOfRule(o.unlockRule);
                  setOfCounty(o.unlockCounty ?? '');
                  setOfStart(o.startsOn);
                  setOfEnd(o.endsOn);
                  setRedeemOfferId(o.id);
                }}
              >
                <span>
                  <b>{o.title}</b>
                  <small>
                    {o.sponsorName} · {areaTag}
                    {o.featuredCounties && o.featuredCounties.length > 0
                      ? ` · ★ Featured (${o.featuredCounties.length})`
                      : ''}{' '}
                    · {o.startsOn} → {o.endsOn} · Status: {o.status ?? (o.active ? 'active' : 'paused')}
                  </small>
                </span>
                <span className="adm-tag-pill">
                  {o.claimedCount}/{o.totalCodes} claimed · {o.redeemedCount} POS redeemed
                </span>
              </button>
            );
          })}
        </div>

        <div className="adm-divider" />

        <h4 style={{ marginBottom: 8 }}>Import Confirmed POS-Redeemed Codes Returned by Sponsor</h4>
        <p className="adm-muted" style={{ marginTop: 0 }}>
          Player code claims are tracked separately from confirmed in-store POS redemptions imported below.
        </p>
        <div className="adm-form-grid">
          <label className="adm-field adm-col-span-2">
            <span>Select Offer</span>
            <select value={redeemOfferId} onChange={(e) => setRedeemOfferId(e.target.value)}>
              {offers.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title} ({o.sponsorName})
                </option>
              ))}
            </select>
          </label>
          <label className="adm-field adm-col-span-2">
            <span>Paste POS-Redeemed Codes (CSV or line-separated)</span>
            <textarea
              rows={3}
              value={redeemCsv}
              onChange={(e) => setRedeemCsv(e.target.value)}
              placeholder="IOWA-STOP-5190, IOWA-STOP-6344"
            />
          </label>
        </div>
        <div className="adm-action-bar">
          <button
            type="button"
            className="adm-btn adm-btn-blue"
            disabled={busy || !redeemOfferId || !redeemCsv.trim()}
            onClick={() => void handleImportRedeemed()}
          >
            <Upload size={14} /> Mark Codes POS-Redeemed
          </button>
        </div>
      </section>
    </div>
  );
}
