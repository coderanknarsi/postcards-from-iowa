/*
 * PopCan: the game's earn-only XP icon & clear-screen breakdown pill.
 *
 * Designed as a crisp, generic Midwest 5-cent deposit aluminum can (silver rims, pull-tab, sky-blue body,
 * and cream wave stripe) — distinct from the yellow Diesel jerry-can icon and free of any soda brand lookalike.
 */
import { HelpCircle } from 'lucide-react';
import { DAILY_COUNTED_CAP } from './xp';
import type { XpGrantSummary } from './progress';

export function PopCan({ size = 24, className = '' }: { size?: number; className?: string }) {
  const height = Math.round((size * 36) / 28);
  return (
    <svg
      className={`pop-can-icon ${className}`.trim()}
      width={size}
      height={height}
      viewBox="0 0 28 36"
      aria-hidden="true"
    >
      {/* Bottom aluminum rim */}
      <path d="M5.5 30.5h17l-1.5 3.3c-.4.7-1.3 1.2-2.5 1.2H9.5c-1.2 0-2.1-.5-2.5-1.2z" fill="#9ba9ba" stroke="#475569" strokeWidth="1.3" />
      {/* Main cylinder */}
      <rect x="4" y="6.5" width="20" height="24.5" rx="3.2" fill="#2294d6" stroke="#184e77" strokeWidth="1.5" />
      {/* Deeper right-side shading */}
      <path d="M18.5 7.2h2.3c1.3 0 2.4 1.1 2.4 2.4v18.2c0 1.3-1.1 2.4-2.4 2.4h-2.3z" fill="#1773ad" opacity="0.55" />
      {/* Crisp cream/gold Heartland wave band */}
      <path d="M4.8 16.5c4.2-2.6 8.6 2.4 18.4-.4v6.2c-9.8 2.8-14.2-2.2-18.4.4z" fill="#fff7df" />
      <path d="M4.8 21.3c4.2-2.6 8.6 2.4 18.4-.4v2.1c-9.8 2.8-14.2-2.2-18.4.4z" fill="#ffbe3b" />
      {/* Specular vertical sheen */}
      <rect x="6.6" y="8.2" width="2.8" height="21" rx="1.4" fill="#ffffff" opacity="0.48" />
      {/* Tapered neck & top lid */}
      <path d="M4.3 7.5L6.5 4h15l2.2 3.5z" fill="#d8e2ec" stroke="#475569" strokeWidth="1.3" strokeLinejoin="round" />
      <ellipse cx="14" cy="4" rx="7.6" ry="2.5" fill="#f1f5f9" stroke="#475569" strokeWidth="1.4" />
      {/* Pull-tab */}
      <rect x="11.2" y="2.8" width="5.6" height="2.3" rx="1.1" fill="#94a3b8" stroke="#334155" strokeWidth="0.9" />
      <circle cx="15.3" cy="3.95" r="0.65" fill="#e2e8f0" />
    </svg>
  );
}

export function PopCanRewardPill({
  summary,
  light = false,
  onHelp,
}: {
  summary: XpGrantSummary;
  light?: boolean;
  onHelp?: () => void;
}) {
  if (summary.rawTotal <= 0) return null;
  return (
    <div
      className={`popcan-summary ${light ? 'popcan-summary-light' : ''}`}
      aria-label={`Earned ${summary.rawTotal} Pop Cans`}
    >
      {onHelp ? (
        <button
          type="button"
          className="popcan-main-pill popcan-main-btn"
          onClick={onHelp}
          aria-label={`Earned ${summary.rawTotal} Pop Cans. Tap to learn how Pop Cans and Prizes work.`}
        >
          <PopCan size={18} />
          <b>+{summary.rawTotal} Pop Cans</b>
          <HelpCircle size={13} />
        </button>
      ) : (
        <div className="popcan-main-pill">
          <PopCan size={18} />
          <b>+{summary.rawTotal} Pop Cans</b>
        </div>
      )}
      {summary.lines.length > 1 && (
        <span className="popcan-breakdown">
          {summary.lines.map((line) => `${line.label} +${line.xp}`).join(' · ')}
        </span>
      )}
      {summary.cappedAmount > 0 && (
        <small className="popcan-cap-note">
          {summary.countedTotal > 0
            ? `+${summary.countedTotal} counted toward Prize Board (${DAILY_COUNTED_CAP.toLocaleString()}/day cap reached)`
            : `Added to lifetime rank · Daily Prize Board cap (${DAILY_COUNTED_CAP.toLocaleString()}) reached`}
        </small>
      )}
    </div>
  );
}
