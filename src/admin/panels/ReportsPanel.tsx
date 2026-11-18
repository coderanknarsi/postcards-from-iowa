import { useEffect, useState } from 'react';
import { BarChart3, Download, Printer, RefreshCw } from 'lucide-react';
import { APP_NAME } from '../../brand';
import {
  formatSponsorReportCsv,
  SPONSOR_CATEGORY_LABELS,
  type SponsorAdminRecord,
  type SponsorMonthlyReport,
} from '../../sponsors';
import { chicagoDateKey } from '../../xp';
import { adminGetSponsorReport, adminListSponsors } from '../services/adminSponsors';

function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta, 12)).toISOString().slice(0, 10);
}

export function ReportsPanel({ onToast }: { onToast: (msg: string) => void }) {
  const today = chicagoDateKey();
  const [sponsors, setSponsors] = useState<SponsorAdminRecord[]>([]);
  const [sponsorId, setSponsorId] = useState('');
  const [from, setFrom] = useState(() => shiftDay(today, -30));
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<SponsorMonthlyReport | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void adminListSponsors()
      .then((list) => {
        setSponsors(list);
        if (list[0]) setSponsorId(list[0].id);
      })
      .catch((err) => onToast(err instanceof Error ? err.message : 'Could not load sponsors.'));
  }, []);

  const runReport = async (targetId = sponsorId) => {
    if (!targetId) return;
    setBusy(true);
    try {
      const res = await adminGetSponsorReport(targetId, from, to);
      setReport(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not generate sponsor report.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (sponsorId) void runReport(sponsorId);
  }, [sponsorId]);

  const downloadCsv = () => {
    if (!report) return;
    const csv = formatSponsorReportCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sponsor-report-${report.sponsor.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${report.from}-to-${report.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <section className="adm-card no-print" style={{ marginBottom: 16 }}>
        <div className="adm-card-head" style={{ flexWrap: 'wrap', gap: 12 }}>
          <h3>
            <BarChart3 size={17} /> Sponsor Proof-of-Performance Generator
          </h3>
          <div className="adm-row-gap" style={{ flexWrap: 'wrap' }}>
            <select value={sponsorId} onChange={(e) => setSponsorId(e.target.value)}>
              {sponsors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            <span>to</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            <button type="button" className="adm-btn adm-btn-blue adm-btn-sm" disabled={busy} onClick={() => void runReport()}>
              <RefreshCw size={13} /> Run Report
            </button>
            <button type="button" className="adm-btn adm-btn-primary adm-btn-sm" disabled={!report} onClick={downloadCsv}>
              <Download size={13} /> Export CSV
            </button>
            <button type="button" className="adm-btn adm-btn-amber adm-btn-sm" disabled={!report} onClick={() => window.print()}>
              <Printer size={13} /> Print / Save PDF One-Pager
            </button>
          </div>
        </div>
      </section>

      {report ? (
        <section className="adm-report-sheet adm-printable">
          <header className="adm-report-header">
            <div>
              <small className="adm-report-eyebrow">{APP_NAME} · Sponsor Proof of Performance</small>
              <h2>{report.sponsor.name}</h2>
              <p>
                {SPONSOR_CATEGORY_LABELS[report.sponsor.category]} ·{' '}
                {[report.sponsor.homeTown, report.sponsor.homeCounty].filter(Boolean).join(', ')}
              </p>
            </div>
            <div className="adm-report-window">
              <b>Reporting Window (America/Chicago)</b>
              <div>
                {report.from} → {report.to}
              </div>
            </div>
          </header>

          <div className="adm-report-kpis">
            <div className="adm-kpi-card">
              <span>Verified Impressions (≥50% / 1s)</span>
              <b>{report.impressions.toLocaleString()}</b>
            </div>
            <div className="adm-kpi-card">
              <span>Outbound &amp; Card Taps</span>
              <b>{report.taps.toLocaleString()}</b>
            </div>
            <div className="adm-kpi-card">
              <span>Tap-Through Rate</span>
              <b>{report.ctrPct.toFixed(2)}%</b>
            </div>
            <div className="adm-kpi-card">
              <span>Summed Daily Reach</span>
              <b>{(report.dailyReachSum ?? report.uniquePlayers).toLocaleString()}</b>
            </div>
            <div className="adm-kpi-card">
              <span>Active Prize Board Players</span>
              <b>{report.activeBoardPlayers.toLocaleString()}</b>
            </div>
          </div>

          <h4>Breakdown by Placement Surface</h4>
          <table className="adm-report-table">
            <thead>
              <tr>
                <th>Surface</th>
                <th>Impressions</th>
                <th>Taps</th>
                <th>CTR</th>
                <th>Daily Reach Sum</th>
              </tr>
            </thead>
            <tbody>
              {report.bySurface.length === 0 ? (
                <tr>
                  <td colSpan={5}>No recorded impressions in this window yet.</td>
                </tr>
              ) : (
                report.bySurface.map((s) => (
                  <tr key={s.surface}>
                    <td>{s.surface}</td>
                    <td>{s.impressions.toLocaleString()}</td>
                    <td>{s.taps.toLocaleString()}</td>
                    <td>{s.impressions > 0 ? `${((s.taps * 100) / s.impressions).toFixed(2)}%` : '0.00%'}</td>
                    <td>{s.uniquePlayers.toLocaleString()}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {report.offers.length > 0 && (
            <>
              <h4>In-Store Neighbor Perks</h4>
              <table className="adm-report-table">
                <thead>
                  <tr>
                    <th>Offer</th>
                    <th>Codes Issued</th>
                    <th>Player Claims</th>
                    <th>POS Redemptions</th>
                  </tr>
                </thead>
                <tbody>
                  {report.offers.map((o) => (
                    <tr key={o.id}>
                      <td>{o.title}</td>
                      <td>{o.totalCodes.toLocaleString()}</td>
                      <td>{o.claimedCount.toLocaleString()}</td>
                      <td>{o.redeemedCount.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {report.winners.length > 0 && (
            <>
              <h4>Sponsored Prize Highlights (Public Handles &amp; Counties Only)</h4>
              <table className="adm-report-table">
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Prize</th>
                    <th>Winner Handle</th>
                    <th>County</th>
                    <th>Pop Cans</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {report.winners.map((w, idx) => (
                    <tr key={`${w.periodKey}-${idx}`}>
                      <td>
                        {w.periodKind.toUpperCase()} {w.periodKey}
                      </td>
                      <td>{w.prizeTitle}</td>
                      <td>{w.handle}</td>
                      <td>{w.homeCounty}</td>
                      <td>{w.countedXp.toLocaleString()}</td>
                      <td>{w.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          <footer className="adm-report-footer">
            Impressions require ≥50% viewport visibility for ≥1,000ms while the tab is visible, deduplicated once per
            placement per session. Summed Daily Reach sums hashed anonymous device reach tokens per day without storing
            personal identifiers.
          </footer>
        </section>
      ) : (
        <section className="adm-card">
          <p className="adm-empty">Select a sponsor above to generate a proof-of-performance report.</p>
        </section>
      )}
    </div>
  );
}
