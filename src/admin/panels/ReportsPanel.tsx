import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, Info, Lock, Printer, RefreshCw } from 'lucide-react';
import {
  buildSponsorSafeRecap,
  formatCampaignDisplayName,
  formatSponsorReportCsv,
  SPONSORSHIP_STATUS_LABELS,
  type SponsorAdminRecord,
  type SponsorMonthlyReport,
  type SponsorshipFlight,
} from '../../sponsors';
import { chicagoDateKey } from '../../xp';
import { adminGetSponsorReport, adminListFlights, adminListSponsors } from '../services/adminSponsors';

function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta, 12)).toISOString().slice(0, 10);
}

function formatUsd(cents: number): string {
  return (Math.max(0, cents) / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
  });
}

export function ReportsPanel({ onToast }: { onToast: (msg: string) => void }) {
  const today = chicagoDateKey();
  const [sponsors, setSponsors] = useState<SponsorAdminRecord[]>([]);
  const [flights, setFlights] = useState<SponsorshipFlight[]>([]);
  const [sponsorId, setSponsorId] = useState('');
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('');
  const [from, setFrom] = useState(() => shiftDay(today, -30));
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<SponsorMonthlyReport | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void Promise.all([adminListSponsors(), adminListFlights()])
      .then(([spList, flList]) => {
        setSponsors(spList);
        setFlights(flList);
        if (spList[0]) setSponsorId(spList[0].id);
      })
      .catch((err) => onToast(err instanceof Error ? err.message : 'Could not load sponsors.'));
  }, []);

  // Preserves all active, completed, and expired campaigns for historical reporting.
  const sponsorCampaigns = useMemo(
    () =>
      flights
        .filter((f) => f.sponsorId === sponsorId && f.status !== 'draft' && f.status !== 'cancelled')
        .sort((a, b) => b.startsOn.localeCompare(a.startsOn)),
    [flights, sponsorId],
  );

  const runReport = async (targetId = sponsorId, rangeFrom = from, rangeTo = to) => {
    if (!targetId) return;
    setBusy(true);
    try {
      const res = await adminGetSponsorReport(targetId, rangeFrom, rangeTo);
      setReport(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not generate sponsor report.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!sponsorId) return;
    setSelectedCampaignId('');
    void runReport(sponsorId, from, to);
  }, [sponsorId]);

  const handleSelectCampaign = (nextCampaignId: string) => {
    setSelectedCampaignId(nextCampaignId);
    if (!nextCampaignId) return;
    const match = sponsorCampaigns.find((c) => c.id === nextCampaignId);
    if (match) {
      setFrom(match.startsOn);
      setTo(match.endsOn);
      void runReport(sponsorId, match.startsOn, match.endsOn);
    }
  };

  // Strictly allowlisted sponsor-safe recap used for BOTH the printable one-pager and CSV download.
  const safeRecap = useMemo(
    () => (report ? buildSponsorSafeRecap(report, { selectedCampaignId: selectedCampaignId || null }) : null),
    [report, selectedCampaignId],
  );

  const downloadCsv = () => {
    if (!report) return;
    const csv = formatSponsorReportCsv(report, { selectedCampaignId: selectedCampaignId || null });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sponsor-recap-${report.sponsor.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${report.from}-to-${report.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const revenue = report?.adminRevenue;

  return (
    <div>
      {/* Admin Controls (never printed) */}
      <section className="adm-card no-print" style={{ marginBottom: 16 }}>
        <div className="adm-card-head" style={{ flexWrap: 'wrap', gap: 12 }}>
          <h3>
            <BarChart3 size={17} /> Sponsor Reporting &amp; Sponsor-Safe Recap
          </h3>
          <div className="adm-row-gap" style={{ flexWrap: 'wrap' }}>
            <select
              value={sponsorId}
              onChange={(e) => setSponsorId(e.target.value)}
              aria-label="Select sponsor"
            >
              {sponsors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {!s.active ? '(Historical)' : ''}
                </option>
              ))}
            </select>
            <select
              value={selectedCampaignId}
              onChange={(e) => handleSelectCampaign(e.target.value)}
              aria-label="Filter by active or expired campaign"
            >
              <option value="">All Campaigns in Date Window</option>
              {sponsorCampaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {formatCampaignDisplayName(c)} ({c.startsOn} → {c.endsOn} ·{' '}
                  {SPONSORSHIP_STATUS_LABELS[c.status] ?? c.status})
                </option>
              ))}
            </select>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Start date" />
            <span>to</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="End date" />
            <button
              type="button"
              className="adm-btn adm-btn-blue adm-btn-sm"
              disabled={busy}
              onClick={() => void runReport()}
            >
              <RefreshCw size={13} /> Run Report
            </button>
            <button
              type="button"
              className="adm-btn adm-btn-primary adm-btn-sm"
              disabled={!report}
              onClick={downloadCsv}
            >
              <Download size={13} /> Export Sponsor-Safe CSV
            </button>
            <button
              type="button"
              className="adm-btn adm-btn-amber adm-btn-sm"
              disabled={!report}
              onClick={() => window.print()}
            >
              <Printer size={13} /> Print / Save Sponsor Recap
            </button>
          </div>
        </div>
      </section>

      {/* Admin-Only Revenue Panel (STRICTLY excluded from sponsor-facing CSV & Print via .no-print) */}
      {report && revenue && (
        <section className="adm-card adm-revenue-card no-print" style={{ marginBottom: 16 }}>
          <div className="adm-card-head" style={{ marginBottom: 10 }}>
            <h3>
              <Lock size={15} /> Contracted vs. Collected Revenue
            </h3>
            <span className="adm-tag-pill">Admin Only · Stripped from Sponsor CSV &amp; Print</span>
          </div>
          <div className="adm-report-kpis adm-report-kpis-4" style={{ marginBottom: 8 }}>
            <div className="adm-kpi-card">
              <span>Contracted Revenue</span>
              <b>{formatUsd(revenue.contractedRevenueCents)}</b>
              <small className="adm-kpi-help">
                Across {revenue.campaignCount} active/historical campaign{revenue.campaignCount === 1 ? '' : 's'} in window
              </small>
            </div>
            <div className="adm-kpi-card">
              <span>Collected Revenue</span>
              <b>{formatUsd(revenue.collectedRevenueCents)}</b>
              <small className="adm-kpi-help">Paid invoices only</small>
            </div>
            <div className="adm-kpi-card">
              <span>Outstanding / Invoiced</span>
              <b>{formatUsd(revenue.outstandingRevenueCents)}</b>
              <small className="adm-kpi-help">Unpaid, invoiced, or partial</small>
            </div>
            <div className="adm-kpi-card">
              <span>Comped / Launch Flights</span>
              <b>{revenue.compedCampaignCount}</b>
              <small className="adm-kpi-help">Excluded from contracted revenue</small>
            </div>
          </div>
          <p className="adm-muted" style={{ margin: 0 }}>
            Internal billing figures, payment status, private contacts, and internal admin notes never appear in
            exported CSV files or printed sponsor recaps.
          </p>
        </section>
      )}

      {/* Clean Sponsor-Facing Printable Recap (Allowlisted Fields Only) */}
      {safeRecap ? (
        <section className="adm-report-sheet adm-printable">
          <header className="adm-report-header">
            <div>
              <small className="adm-report-eyebrow">{safeRecap.appName} · Sponsor Proof-of-Performance Recap</small>
              <h2>{safeRecap.sponsorName}</h2>
              <p>
                <b>Campaign:</b> {safeRecap.campaignName}
              </p>
              <p>
                {safeRecap.sponsorCategory} · {safeRecap.sponsorLocation}
              </p>
            </div>
            <div className="adm-report-window">
              <b>Active Reporting Window (America/Chicago)</b>
              <div>
                {safeRecap.activeDates.from} → {safeRecap.activeDates.to}
              </div>
            </div>
          </header>

          {/* Primary Delivery Metrics */}
          <div className="adm-report-kpis adm-report-kpis-4">
            <div className="adm-kpi-card">
              <span>Verified Impressions</span>
              <b>{safeRecap.qualifiedMetrics.verifiedImpressions.toLocaleString()}</b>
              <small className="adm-kpi-help">≥50% visible for ≥1s · 1/session per placement</small>
            </div>
            <div
              className="adm-kpi-card"
              title="Sum of anonymous daily reach counts across days in this window. Because reach tokens rotate daily for privacy, this is NOT unique multi-day or monthly campaign reach."
            >
              <span className="adm-kpi-label-help">
                Summed Daily Reach <Info size={12} aria-hidden="true" />
              </span>
              <b>{safeRecap.qualifiedMetrics.summedDailyReach.toLocaleString()}</b>
              <small className="adm-kpi-help">Daily anonymous reach sum — not unique campaign reach</small>
            </div>
            <div className="adm-kpi-card">
              <span>Sponsor Taps</span>
              <b>{safeRecap.qualifiedMetrics.sponsorTaps.toLocaleString()}</b>
              <small className="adm-kpi-help">Direct sponsor card &amp; outbound link taps</small>
            </div>
            <div className="adm-kpi-card">
              <span>CTR (Tap-Through Rate)</span>
              <b>{safeRecap.qualifiedMetrics.ctrPct.toFixed(2)}%</b>
              <small className="adm-kpi-help">Sponsor Taps ÷ Verified Impressions</small>
            </div>
          </div>

          {/* Separated Offer Conversion Metrics (Claims vs. Confirmed POS Redemptions) */}
          <div className="adm-report-kpis adm-report-kpis-3">
            <div className="adm-kpi-card">
              <span>Offers Claimed (In-App)</span>
              <b>{safeRecap.offerTotals.totalOffersClaimed.toLocaleString()}</b>
              <small className="adm-kpi-help">Single-use codes claimed by players (not yet redeemed)</small>
            </div>
            <div className="adm-kpi-card">
              <span>Confirmed POS Redemptions</span>
              <b>{safeRecap.offerTotals.totalConfirmedPosRedemptions.toLocaleString()}</b>
              <small className="adm-kpi-help">Verified in-store via sponsor POS reconciliation</small>
            </div>
            <div className="adm-kpi-card">
              <span>Claim-to-Redemption Rate</span>
              <b>
                {safeRecap.offerTotals.claimToRedemptionRatePct !== null
                  ? `${safeRecap.offerTotals.claimToRedemptionRatePct.toFixed(2)}%`
                  : 'N/A'}
              </b>
              <small className="adm-kpi-help">Confirmed POS Redemptions ÷ Offers Claimed</small>
            </div>
          </div>

          {safeRecap.activeDates.campaigns.length > 0 && (
            <>
              <h4>Campaigns Included in This Recap</h4>
              <table className="adm-report-table">
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Placement</th>
                    <th>Geography</th>
                    <th>Active Dates (CT)</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {safeRecap.activeDates.campaigns.map((c, idx) => (
                    <tr key={`${c.campaignName}-${idx}`}>
                      <td>{c.campaignName}</td>
                      <td>{c.placementLabel}</td>
                      <td>{c.geography}</td>
                      <td>
                        {c.startsOn} → {c.endsOn}
                      </td>
                      <td>{c.statusLabel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          <h4>Placement Breakdown</h4>
          <table className="adm-report-table">
            <thead>
              <tr>
                <th>Placement Surface</th>
                <th>Verified Impressions</th>
                <th>Sponsor Taps</th>
                <th>CTR</th>
                <th title="Daily anonymous device-day reach sum — not unique multi-day campaign reach">
                  Summed Daily Reach
                </th>
              </tr>
            </thead>
            <tbody>
              {safeRecap.placementBreakdown.length === 0 ? (
                <tr>
                  <td colSpan={5}>No qualified impressions recorded in this date window.</td>
                </tr>
              ) : (
                safeRecap.placementBreakdown.map((s) => (
                  <tr key={s.surface}>
                    <td>{s.placementLabel}</td>
                    <td>{s.verifiedImpressions.toLocaleString()}</td>
                    <td>{s.sponsorTaps.toLocaleString()}</td>
                    <td>{s.ctrPct.toFixed(2)}%</td>
                    <td>{s.summedDailyReach.toLocaleString()}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          <h4>Recorded Neighbor Perk Offer Results</h4>
          <table className="adm-report-table">
            <thead>
              <tr>
                <th>Offer</th>
                <th>Codes Issued</th>
                <th>Offers Claimed (In-App)</th>
                <th>Confirmed POS Redemptions</th>
                <th>Claim-to-Redemption Rate</th>
              </tr>
            </thead>
            <tbody>
              {safeRecap.offerResults.length === 0 ? (
                <tr>
                  <td colSpan={5}>No Neighbor Perk offers recorded for this sponsor in this window.</td>
                </tr>
              ) : (
                safeRecap.offerResults.map((o, idx) => (
                  <tr key={`${o.title}-${idx}`}>
                    <td>{o.title}</td>
                    <td>{o.codesIssued.toLocaleString()}</td>
                    <td>{o.offersClaimed.toLocaleString()}</td>
                    <td>{o.confirmedPosRedemptions.toLocaleString()}</td>
                    <td>
                      {o.claimToRedemptionRatePct !== null ? `${o.claimToRedemptionRatePct.toFixed(2)}%` : 'N/A'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          <section className="adm-definitions-box" aria-label="Plain-English Metric Definitions">
            <h4>Metric Definitions</h4>
            <dl className="adm-definitions-list">
              {safeRecap.metricDefinitions.map((def) => (
                <div key={def.metric} className="adm-definition-row">
                  <dt>{def.metric}</dt>
                  <dd>{def.definition}</dd>
                </div>
              ))}
            </dl>
          </section>
        </section>
      ) : (
        <section className="adm-card">
          <p className="adm-empty">Select a sponsor above to generate a proof-of-performance recap.</p>
        </section>
      )}
    </div>
  );
}
