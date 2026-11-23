import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Ticket, Upload } from 'lucide-react';
import type { OfferUnlockRule, SponsorAdminRecord, SponsorOffer } from '../../sponsors';
import { IOWA_COUNTIES } from '../../SubmitPhotoModal';
import posthog from '../../posthog';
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

export function OffersPanel({ onToast }: { onToast: (msg: string) => void }) {
  const today = chicagoDateKey();
  const [sponsors, setSponsors] = useState<SponsorAdminRecord[]>([]);
  const [offers, setOffers] = useState<
    Array<SponsorOffer & { totalCodes: number; claimedCount: number; redeemedCount: number }>
  >([]);
  const [busy, setBusy] = useState(false);

  const [ofId, setOfId] = useState<string | undefined>(undefined);
  const [ofSponsorId, setOfSponsorId] = useState('');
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
      if (!ofSponsorId && spList[0]) setOfSponsorId(spList[0].id);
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
        title: ofTitle,
        summary: ofSummary,
        terms: ofTerms,
        unlockRule: ofRule,
        unlockCounty: ofRule === 'county_complete' ? ofCounty || null : null,
        startsOn: ofStart,
        endsOn: ofEnd,
        codesCsv: ofCodesCsv,
      });
      posthog.capture('admin_offer_saved', {
        unlock_rule: ofRule,
        is_new: !ofId,
        imported_code_count: res.insertedCodes,
      });
      setOfId(undefined);
      setOfTitle('');
      setOfSummary('');
      setOfCodesCsv('');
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
      onToast(`Marked ${updated} code(s) redeemed for monthly reporting.`);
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
            <Ticket size={17} /> {ofId ? 'Edit Neighbor Perk & Add Codes' : 'Create In-Store Neighbor Perk'}
          </h3>
          <div className="adm-row-gap">
            {ofId && (
              <button
                type="button"
                className="adm-btn adm-btn-ghost adm-btn-sm"
                onClick={() => {
                  setOfId(undefined);
                  setOfTitle('');
                  setOfSummary('');
                  setOfCodesCsv('');
                }}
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
          Policy &amp; Server Guardrail: Neighbor Perks are unlocked strictly by verified puzzle play on the server —
          never gated on leaderboard rank or purchases, and restricted to participating Iowa locations.
        </p>

        <div className="adm-form-grid">
          <label className="adm-field">
            <span>Sponsor</span>
            <select value={ofSponsorId} onChange={(e) => setOfSponsorId(e.target.value)}>
              {sponsors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="adm-field">
            <span>Server-Enforced Gameplay Unlock Rule</span>
            <select value={ofRule} onChange={(e) => setOfRule(e.target.value as OfferUnlockRule)}>
              <option value="any_play">Clear any puzzle</option>
              <option value="daily_complete">Complete any Daily Puzzle</option>
              <option value="county_complete">Complete an Iowa County</option>
              <option value="sponsored_puzzle">Play Featured / Sponsored Puzzle</option>
            </select>
          </label>

          {ofRule === 'county_complete' && (
            <label className="adm-field adm-col-span-2">
              <span>Specific County (optional)</span>
              <select value={ofCounty} onChange={(e) => setOfCounty(e.target.value)}>
                <option value="">Any completed Iowa county</option>
                {IOWA_COUNTIES.map((c) => (
                  <option key={c} value={`${c} County`}>
                    {c} County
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
            <span>Single-Use Coupon Codes (A–Z, 0–9, hyphen, underscore · 4–64 chars · max 5,000/batch)</span>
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
          {offers.map((o) => (
            <button
              key={o.id}
              type="button"
              className={`adm-list-row-btn ${ofId === o.id ? 'on' : ''}`}
              onClick={() => {
                setOfId(o.id);
                setOfSponsorId(o.sponsorId);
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
                  {o.sponsorName} · {o.startsOn} → {o.endsOn} · Rule: {o.unlockRule}
                </small>
              </span>
              <span className="adm-tag-pill">
                {o.claimedCount}/{o.totalCodes} claimed · {o.redeemedCount} redeemed
              </span>
            </button>
          ))}
        </div>

        <div className="adm-divider" />

        <h4 style={{ marginBottom: 8 }}>Import Redeemed Codes Returned by Sponsor POS</h4>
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
            <span>Paste Redeemed Codes (CSV or line-separated)</span>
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
            <Upload size={14} /> Mark Codes Redeemed
          </button>
        </div>
      </section>
    </div>
  );
}
