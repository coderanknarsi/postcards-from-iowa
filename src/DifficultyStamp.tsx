/*
 * On-Theme Pre-Level Difficulty Stamps (Gameplay Project 5).
 *
 * Compact vintage stamp badges for Home Play Card & County Intro:
 * - easy          -> Green clover stamp
 * - normal        -> Blue postcard stamp
 * - hard          -> Orange harvest stamp
 * - very_hard     -> Crimson ribbon stamp
 * - county_finale -> Gold county finale seal
 */
import { DIFFICULTY_STAMP_META, type DifficultyStampIconKind, type LevelDifficultyTag } from './levelDifficulty';

function StampIcon({ kind, size }: { kind: DifficultyStampIconKind; size: number }) {
  switch (kind) {
    case 'clover':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="6" cy="5.5" r="2.8" fill="currentColor" />
          <circle cx="10" cy="5.5" r="2.8" fill="currentColor" />
          <circle cx="6" cy="9.5" r="2.8" fill="currentColor" />
          <circle cx="10" cy="9.5" r="2.8" fill="currentColor" />
          <path d="M8 10.5 L8 14.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'postcard':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
          <rect x="1.5" y="3" width="13" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M2.5 4.2 L8 8.4 L13.5 4.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'harvest':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 1.5 L10 5.5 L14.2 6.2 L11.1 9.2 L11.8 13.5 L8 11.4 L4.2 13.5 L4.9 9.2 L1.8 6.2 L6 5.5 Z" fill="currentColor" />
        </svg>
      );
    case 'ribbon':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="6.2" r="4.2" fill="currentColor" />
          <path d="M5.5 9.8 L4.5 14.5 L8 12.8 L11.5 14.5 L10.5 9.8" fill="currentColor" />
        </svg>
      );
    case 'finale':
      return (
        <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2.2 11.5 L3.6 4.8 L6.6 7.8 L8 3.2 L9.4 7.8 L12.4 4.8 L13.8 11.5 Z" fill="currentColor" />
          <rect x="2.6" y="12.2" width="10.8" height="1.8" rx="0.9" fill="currentColor" />
        </svg>
      );
  }
}

export function DifficultyStampBadge({
  tag,
  size = 'sm',
}: {
  tag: LevelDifficultyTag;
  size?: 'sm' | 'md';
}) {
  const meta = DIFFICULTY_STAMP_META[tag] ?? DIFFICULTY_STAMP_META.normal;
  const iconSize = size === 'sm' ? 11 : 13;
  return (
    <span
      className={`diff-stamp diff-stamp-${meta.tag} is-${size}`}
      style={{
        background: meta.bg,
        borderColor: meta.border,
        color: meta.textColor,
      }}
    >
      <span className="diff-stamp-icon" style={{ color: meta.accent }}>
        <StampIcon kind={meta.icon} size={iconSize} />
      </span>
      <span className="diff-stamp-label">{size === 'sm' ? meta.shortLabel : meta.label}</span>
    </span>
  );
}
