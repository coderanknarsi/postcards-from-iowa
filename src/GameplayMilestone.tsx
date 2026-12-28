import { MILESTONE_LABELS, type MilestoneThreshold } from './milestoneState';
import './gameplayMilestone.css';

interface GameplayMilestoneProps {
  threshold: MilestoneThreshold | null;
  activeId: number;
}

/**
 * Brief, understated vintage postal-stamp milestone celebration (25% / 50% / 75%).
 * - Strictly non-blocking (`pointer-events: none`), zero reserved layout space, zero stars/icons/particles.
 * - Cleanly unmounts when `threshold` is `null`.
 */
export function GameplayMilestone({ threshold, activeId }: GameplayMilestoneProps) {
  if (threshold === null) return null;

  return (
    <div
      key={activeId}
      className="gameplay-milestone-stamp"
      data-milestone-threshold={threshold}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <span className="gameplay-milestone-inner">{MILESTONE_LABELS[threshold]}</span>
    </div>
  );
}
