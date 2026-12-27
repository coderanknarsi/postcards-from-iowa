/*
 * Operations Console — Level Quality & Health Panel (Gameplay Project 12).
 *
 * Displays static `levels:verify` audit data (`reports/level-audit.json`) alongside clean quick-links
 * to PostHog for live player Retention, Funnels, Level Drop-Off, Economy, and Safe A/B Experiments.
 * Keeps Operations Console focused on authoritative repo/Supabase data without duplicating PostHog charts.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { SAFE_EXPERIMENT_DEFAULTS, SAFE_EXPERIMENT_KEYS } from '../../experiments';

export interface LevelAuditEntry {
  id: number;
  key: string;
  name: string;
  county: string;
  chapter: number;
  chapterStep: number;
  tier: string;
  difficultyTag?: string;
  mechanicCategory?: string;
  boardSize: string;
  tileCount: number;
  colorCount: number;
  blockCount: number;
  minBlockSize: number;
  maxBlockSize: number;
  mysteryCount: number;
  hasKeys: boolean;
  hasPollination: boolean;
  hasFieldCache: boolean;
  hasTripleBundles: boolean;
  hasFrozen?: boolean;
  solverStatus: 'solved_booster_free' | 'unverified_timeout' | 'unsolvable';
  humanSolvableStatus?: 'human_solvable' | 'blind_guess_risk' | 'unverified_timeout' | 'unsolvable';
  engineReplayOk: boolean;
  openingMoves?: number;
  peakSlots: number;
  slotCapacity: number;
  peakHoldingSlotPressure?: number;
  forcedMoveRatio?: number;
  meaningfulDecisionCount?: number;
  suboptimalRecoveryDifficulty?: 'forgiving' | 'moderate' | 'punishing';
  carefulLossPct: number | null;
  casualLossPct: number | null;
  randomLossPct: number | null;
  outsideTierBand: boolean;
  finalTapToClearSec: number | null;
  buildMs: number;
  estimatedDurationBand: string;
  flags: string[];
}

export interface LevelAuditReport {
  schemaVersion: number;
  generatedAt: string;
  quickMode: boolean;
  simulationRunsPerLevel: number;
  summary: {
    totalLevels: number;
    solvedBoosterFree: number;
    unverifiedTimeout: number;
    unsolvable: number;
    humanSolvable?: number;
    blindGuessRisk?: number;
    outsideTierBand: number;
    highSlotPressure: number;
    longEndgameTail: number;
    medianFinalTapToClearSec: number | null;
    p90FinalTapToClearSec: number | null;
    tinyCrumbBlocks: number;
  };
  levels: LevelAuditEntry[];
}

type HealthFilter = 'all' | 'flagged' | 'outside_tier_band' | 'high_slot_pressure' | 'unverified';

const POSTHOG_DASHBOARD_BASE = (
  (import.meta.env?.VITE_POSTHOG_PROJECT_URL as string | undefined)?.trim() || 'https://us.posthog.com'
).replace(/\/+$/, '');

const POSTHOG_QUICK_LINKS = [
  {
    title: 'First-Session Funnel',
    desc: 'app_opened → Lv 1–5 → Madison Finale → D1 return',
    path: '/insights',
  },
  {
    title: 'Cohort Retention & Engagement',
    desc: 'D1/D3/D7/D14/D30, DAU/MAU, levels/session, next-level rate',
    path: '/insights',
  },
  {
    title: 'Level Health & Drop-Off',
    desc: 'First-attempt clear, failure_reason, booster/rescue rate by level_id',
    path: '/insights',
  },
  {
    title: 'Ad Impact & Economy Health',
    desc: 'Post-ad continuation, during_ad_display filter, currency_earned vs spent',
    path: '/insights',
  },
  {
    title: 'Safe Feature Flags & Experiments',
    desc: 'Manage allowlisted UX/pacing flags (zero scoring/prize overrides)',
    path: '/feature_flags',
  },
] as const;

export function LevelHealthPanel({ onToast }: { onToast: (msg: string) => void }) {
  const [report, setReport] = useState<LevelAuditReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<HealthFilter>('all');
  const [countyFilter, setCountyFilter] = useState<string>('all');
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const loadReport = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/reports/level-audit.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) {
        throw new Error('Static report reports/level-audit.json has not been generated yet. Run `npm run levels:verify`.');
      }
      const data = (await res.json()) as LevelAuditReport;
      if (!data || !Array.isArray(data.levels)) {
        throw new Error('reports/level-audit.json has an unexpected format.');
      }
      setReport(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load reports/level-audit.json';
      setError(msg);
      setReport(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReport();
  }, []);

  const counties = useMemo(() => {
    if (!report) return [];
    return Array.from(new Set(report.levels.map((l) => l.county)));
  }, [report]);

  const filteredLevels = useMemo(() => {
    if (!report) return [];
    const q = search.trim().toLowerCase();
    return report.levels.filter((lvl) => {
      if (countyFilter !== 'all' && lvl.county !== countyFilter) return false;
      if (tierFilter !== 'all' && lvl.tier !== tierFilter) return false;
      if (filterMode === 'flagged' && lvl.flags.length === 0) return false;
      if (filterMode === 'outside_tier_band' && !lvl.outsideTierBand) return false;
      if (filterMode === 'high_slot_pressure' && !lvl.flags.includes('high_slot_pressure')) return false;
      if (filterMode === 'unverified' && lvl.solverStatus === 'solved_booster_free') return false;
      if (q) {
        const hay = `${lvl.id} ${lvl.key} ${lvl.name} ${lvl.county} ${lvl.tier}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [report, countyFilter, tierFilter, filterMode, search]);

  return (
    <div className="adm-lh-wrap">
      {/* Live Behavioral Analytics Handoff (PostHog Source of Truth) */}
      <section className="adm-card adm-lh-posthog-card">
        <div className="adm-row-between" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div>
            <span className="adm-sc-kicker">POSTHOG LIVE TELEMETRY (SOURCE OF TRUTH)</span>
            <h3 style={{ margin: '3px 0 4px' }}>Retention, Funnels, Level Drop-Off &amp; Safe Experiments</h3>
            <p className="adm-muted" style={{ margin: 0 }}>
              Live player analytics stay in PostHog (anonymous, zero PII, no session recording). Compare live drop-off
              rates in PostHog against the static solver &amp; difficulty audit below. Setup blueprint:{' '}
              <code>docs/posthog-dashboards.md</code>.
            </p>
          </div>
          <a
            href={POSTHOG_DASHBOARD_BASE}
            target="_blank"
            rel="noopener noreferrer"
            className="adm-btn adm-btn-primary adm-btn-sm"
          >
            Open PostHog <ExternalLink size={13} />
          </a>
        </div>

        <div className="adm-lh-links-grid">
          {POSTHOG_QUICK_LINKS.map((item) => (
            <a
              key={item.title}
              href={`${POSTHOG_DASHBOARD_BASE}${item.path}`}
              target="_blank"
              rel="noopener noreferrer"
              className="adm-lh-link-tile"
            >
              <div className="adm-row-between">
                <b>{item.title}</b>
                <ExternalLink size={12} />
              </div>
              <small>{item.desc}</small>
            </a>
          ))}
        </div>

        <div className="adm-lh-flags-strip">
          <span className="adm-lh-flags-label">
            <SlidersHorizontal size={12} /> Allowlisted Safe Feature Flags ({SAFE_EXPERIMENT_KEYS.length}):
          </span>
          {SAFE_EXPERIMENT_KEYS.map((key) => (
            <code key={key} className="adm-lh-flag-chip" title={`Default: ${String(SAFE_EXPERIMENT_DEFAULTS[key])}`}>
              {key}={String(SAFE_EXPERIMENT_DEFAULTS[key])}
            </code>
          ))}
        </div>
      </section>

      {/* Static levels:verify Audit Header & KPIs */}
      <section className="adm-card">
        <div className="adm-row-between" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0 }}>Static Campaign Level Audit (`reports/level-audit.json`)</h3>
            <small className="adm-muted">
              {report
                ? `Generated ${new Date(report.generatedAt).toLocaleString()} · ${
                    report.quickMode
                      ? 'Quick solver mode'
                      : `${report.simulationRunsPerLevel} Monte Carlo runs / level`
                  }`
                : 'Produced automatically by `npm run levels:verify`'}
            </small>
          </div>
          <button
            type="button"
            className="adm-btn adm-btn-ghost adm-btn-sm"
            onClick={() => {
              void loadReport().then(() => onToast('Refreshed static level audit report.'));
            }}
            disabled={loading}
          >
            <RefreshCw size={13} /> Refresh JSON
          </button>
        </div>

        {error && (
          <div className="adm-lh-empty">
            <AlertTriangle size={18} />
            <div>
              <b>Static audit report unavailable</b>
              <p style={{ margin: '4px 0 0' }}>{error}</p>
            </div>
          </div>
        )}

        {report && (
          <>
            <div className="adm-lh-kpis">
              <div className="adm-lh-kpi">
                <span>Audited Levels</span>
                <strong>{report.summary.totalLevels}</strong>
              </div>
              <div className="adm-lh-kpi is-ok">
                <span>
                  <ShieldCheck size={12} /> Booster-Free Verified
                </span>
                <strong>
                  {report.summary.solvedBoosterFree}/{report.summary.totalLevels}
                </strong>
              </div>
              <div className={`adm-lh-kpi ${report.summary.unverifiedTimeout + report.summary.unsolvable > 0 ? 'is-danger' : 'is-ok'}`}>
                <span>Unverified / Unsolvable</span>
                <strong>{report.summary.unverifiedTimeout + report.summary.unsolvable}</strong>
              </div>
              <div className={`adm-lh-kpi ${report.summary.outsideTierBand > 0 ? 'is-warn' : ''}`}>
                <span>Outside Tier Band</span>
                <strong>{report.summary.outsideTierBand}</strong>
              </div>
              <div className="adm-lh-kpi">
                <span>High Slot Pressure</span>
                <strong>{report.summary.highSlotPressure}</strong>
              </div>
              <div className="adm-lh-kpi">
                <span>Median Endgame Tail</span>
                <strong>
                  {report.summary.medianFinalTapToClearSec !== null
                    ? `${report.summary.medianFinalTapToClearSec}s`
                    : '—'}
                </strong>
              </div>
            </div>

            {/* Filters */}
            <div className="adm-lh-filters">
              <div className="adm-row-gap" style={{ flexWrap: 'wrap' }}>
                {(
                  [
                    ['all', `All (${report.levels.length})`],
                    ['flagged', `Flagged (${report.levels.filter((l) => l.flags.length > 0).length})`],
                    ['outside_tier_band', `Outside Band (${report.summary.outsideTierBand})`],
                    ['high_slot_pressure', `High Slot Pressure (${report.summary.highSlotPressure})`],
                    ['unverified', `Unverified (${report.summary.unverifiedTimeout + report.summary.unsolvable})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`adm-btn adm-btn-sm ${filterMode === id ? 'adm-btn-primary' : 'adm-btn-ghost'}`}
                    onClick={() => setFilterMode(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="adm-row-gap" style={{ flexWrap: 'wrap' }}>
                <select
                  value={countyFilter}
                  onChange={(e) => setCountyFilter(e.target.value)}
                  aria-label="Filter by county"
                >
                  <option value="all">All Counties ({counties.length})</option>
                  {counties.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={tierFilter}
                  onChange={(e) => setTierFilter(e.target.value)}
                  aria-label="Filter by difficulty tier"
                >
                  <option value="all">All Tiers</option>
                  <option value="Easy">Easy</option>
                  <option value="Normal">Normal</option>
                  <option value="Hard">Hard</option>
                  <option value="Super Hard">Super Hard</option>
                </select>
                <label className="adm-lh-search">
                  <Search size={13} />
                  <input
                    type="search"
                    placeholder="Search level, key, county…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
              </div>
            </div>

            {/* Table */}
            <div className="adm-table-wrap">
              <table className="adm-table adm-lh-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Level</th>
                    <th>County</th>
                    <th>Tier</th>
                    <th>Board</th>
                    <th>Solver</th>
                    <th>Slots</th>
                    <th>Careful / Random Loss</th>
                    <th>Tail / Est.</th>
                    <th>Flags</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLevels.map((lvl) => (
                    <tr key={lvl.key}>
                      <td>
                        <b>{lvl.id}</b>
                      </td>
                      <td>
                        <b>{lvl.name}</b>
                        <div className="adm-muted" style={{ fontSize: 11 }}>
                          <code>{lvl.key}</code> · {lvl.blockCount} blocks
                        </div>
                      </td>
                      <td>{lvl.county}</td>
                      <td>
                        {lvl.tier}
                        {lvl.difficultyTag && (
                          <div className="adm-muted" style={{ fontSize: 11 }}>
                            {lvl.difficultyTag.replace(/_/g, ' ')}
                          </div>
                        )}
                      </td>
                      <td>
                        {lvl.boardSize}
                        <div className="adm-muted" style={{ fontSize: 11 }}>
                          {lvl.tileCount} tiles · {lvl.colorCount}c
                        </div>
                      </td>
                      <td>
                        {lvl.solverStatus === 'solved_booster_free' ? (
                          <span className="adm-pill status-active">
                            <CheckCircle2 size={11} /> Verified
                          </span>
                        ) : (
                          <span className="adm-pill status-draft">{lvl.solverStatus}</span>
                        )}
                        {lvl.humanSolvableStatus && lvl.humanSolvableStatus !== 'human_solvable' && (
                          <div className="adm-muted" style={{ fontSize: 10 }}>
                            {lvl.humanSolvableStatus.replace(/_/g, ' ')}
                          </div>
                        )}
                      </td>
                      <td>
                        {lvl.peakSlots}/{lvl.slotCapacity}
                        {lvl.meaningfulDecisionCount !== undefined && (
                          <div className="adm-muted" style={{ fontSize: 10 }}>
                            {lvl.meaningfulDecisionCount} decisions
                          </div>
                        )}
                      </td>
                      <td>
                        {lvl.carefulLossPct !== null
                          ? `${lvl.carefulLossPct}% / ${lvl.randomLossPct}%`
                          : 'Quick mode'}
                      </td>
                      <td>
                        {lvl.finalTapToClearSec !== null ? `${lvl.finalTapToClearSec}s` : '—'}
                        <div className="adm-muted" style={{ fontSize: 11 }}>
                          {lvl.estimatedDurationBand}
                        </div>
                      </td>
                      <td>
                        {lvl.flags.length === 0 ? (
                          <span className="adm-muted">Clean</span>
                        ) : (
                          <div className="adm-lh-flag-list">
                            {lvl.flags.map((f) => (
                              <span key={f} className={`adm-pill ${f.includes('un') ? 'status-draft' : 'status-scheduled'}`}>
                                {f.replace(/_/g, ' ')}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredLevels.length === 0 && (
                    <tr>
                      <td colSpan={10} className="adm-muted" style={{ textAlign: 'center', padding: 18 }}>
                        No levels match the current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
