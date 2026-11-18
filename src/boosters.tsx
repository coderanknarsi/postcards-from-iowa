import type { ReactElement } from 'react';

export type BoosterId = 'extraSlot' | 'shuffle' | 'pickUp' | 'combine';

export interface BoosterDef {
  id: BoosterId;
  name: string;
  /** Short line for the bar tooltip, shop and unlock pop-up. */
  description: string;
  /** Level id at which the booster unlocks (and is granted for free once). */
  unlockLevel: number;
  coinCost: number;
  /** Armed boosters wait for the player to tap a box; instant ones apply immediately. */
  armed: boolean;
  /** Hint shown while an armed booster waits for a tap. */
  armedHint?: string;
}

/** Free stock granted the first time each booster unlocks (spec §3.6: start stock 2). */
export const BOOSTER_UNLOCK_GRANT = 2;

// Boosters unlock early in the road trip: Lv.3, Lv.4, Lv.6, Lv.9.
export const BOOSTERS: BoosterDef[] = [
  {
    id: 'extraSlot', name: 'Hay Wagon', description: 'Hitch a hay wagon: +1 holding slot for this level (up to 7).',
    unlockLevel: 3, coinCost: 40, armed: false,
  },
  {
    id: 'shuffle', name: 'Weather Vane', description: 'Give the queue a spin: re-orders remaining boxes and uncovers top locks.',
    unlockLevel: 4, coinCost: 40, armed: false,
  },
  {
    id: 'pickUp', name: 'Pitchfork', description: 'Jam-breaker: pitch a clogged box from a holding slot back onto the queue.',
    unlockLevel: 6, coinCost: 50, armed: true, armedHint: 'Tap a box in a holding slot to pitch it back',
  },
  {
    id: 'combine', name: 'Combine', description: 'Harvest every tile and box of one revealed color at once.',
    unlockLevel: 9, coinCost: 60, armed: true, armedHint: 'Tap a revealed box to harvest its color',
  },
];

export const boosterById = (id: BoosterId): BoosterDef => BOOSTERS.find((booster) => booster.id === id)!;

/* ---------- icons (original art in the chunky toy style) ---------- */

// Hay Wagon (Extra Slot): hitch one more wagon to the slot row.
function ExtraSlotIcon() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path d="M2 45 L12 42" stroke="#6b3a14" strokeWidth="3.5" strokeLinecap="round" />
      <rect x="9" y="36" width="49" height="8" rx="2" fill="#a72a22" />
      <rect x="9" y="34" width="49" height="7" rx="2" fill="#d23c32" />
      <rect x="11" y="19" width="45" height="4" rx="2" fill="#b5651d" />
      {[12, 23, 34, 45, 54].map((x) => (
        <rect key={x} x={x} y="19" width="3" height="16" rx="1.5" fill="#b5651d" />
      ))}
      <rect x="15" y="24" width="18" height="11" rx="2.5" fill="#f2c230" />
      <rect x="34" y="24" width="18" height="11" rx="2.5" fill="#f2c230" />
      <path d="M20 24v11M28 24v11M39 24v11M47 24v11" stroke="#c99400" strokeWidth="1.6" />
      <path d="M17 27h14M36 27h14" stroke="#ffe08a" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="19" cy="49" r="8" fill="#26282c" />
      <circle cx="19" cy="49" r="3.5" fill="#ffd23f" />
      <circle cx="48" cy="49" r="8" fill="#26282c" />
      <circle cx="48" cy="49" r="3.5" fill="#ffd23f" />
      <circle cx="52" cy="11" r="9" fill="#2f9a3a" stroke="#fff" strokeWidth="2" />
      <path d="M52 6.5v9M47.5 11h9" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// Weather Vane (Shuffle): give the queue a spin.
function ShuffleIcon() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path d="M8 40 A24 9 0 0 0 52 45" fill="none" stroke="#2f7fe0" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M48 38.5 L57 44.5 L47.5 50Z" fill="#2f7fe0" />
      <rect x="30.5" y="22" width="3" height="34" rx="1.5" fill="#4a4f59" />
      <path d="M16 63 L32 51 L48 63Z" fill="#d23c32" stroke="#fffaf0" strokeWidth="2" strokeLinejoin="round" />
      <path d="M12 18.5 L18 23.5 L12 28.5 L7.5 28.5 L12.5 23.5 L7.5 18.5Z" fill="#3b3f47" />
      <rect x="12" y="22" width="40" height="3" rx="1.5" fill="#3b3f47" />
      <path d="M51 18 L60 23.5 L51 29Z" fill="#3b3f47" />
      <g fill="#3b3f47">
        <path d="M21 15 Q15 5 22 2 Q22 9 27 12Z" />
        <ellipse cx="31" cy="15" rx="8.5" ry="5" />
        <circle cx="39.5" cy="9.5" r="3.8" />
        <path d="M27 19 L26 22.5 M33 19.5 L34 22.5" stroke="#3b3f47" strokeWidth="2" />
      </g>
      <path d="M37.3 6.6 q0.8 -3.2 2.4 -1.2 q1 -2.6 2.6 0.6 q1.2 0.6 0.2 1.6Z" fill="#e5483d" />
      <path d="M43 9 L46.5 10.2 L43 11.4Z" fill="#f2c230" />
      <path d="M8 40 A24 9 0 0 1 30 31" fill="none" stroke="#7ab8ff" strokeWidth="4.5" strokeLinecap="round" opacity=".9" />
    </svg>
  );
}

// Pitchfork (Pick Up): pitch any box out of the queue.
function PickUpIcon() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <g transform="rotate(28 32 36)">
        <rect x="29" y="34" width="6" height="32" rx="3" fill="#b5651d" />
        <rect x="30.5" y="36" width="2" height="26" rx="1" fill="#d9924a" />
        <rect x="27.5" y="29.5" width="9" height="6" rx="2" fill="#8a95a5" />
        <path d="M17 32 Q32 24 47 32" fill="none" stroke="#aeb7c4" strokeWidth="4.2" strokeLinecap="round" />
        <path d="M17 32 V13 M32 28 V12 M47 32 V13" stroke="#aeb7c4" strokeWidth="3.8" strokeLinecap="round" />
        <path d="M17 31 V15 M32 27 V14 M47 31 V15" stroke="#eef2f7" strokeWidth="1.3" strokeLinecap="round" />
        <path d="M17 13 l-1.6 -3 h3.2Z M32 12 l-1.6 -3 h3.2Z M47 13 l-1.6 -3 h3.2Z" fill="#aeb7c4" />
      </g>
      <g transform="rotate(-14 46 9)">
        <rect x="38" y="2" width="16" height="13" rx="3.5" fill="#d9543a" />
        <rect x="38" y="2" width="16" height="5" rx="2.5" fill="#ff8a6a" />
      </g>
      <path d="M30 4 q4 -3 7 -1 M28 10 q3 -2 6 -1" stroke="#c4a27a" strokeWidth="2" strokeLinecap="round" fill="none" />
    </svg>
  );
}

function CombineIcon() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect x="4" y="38" width="16" height="12" rx="3" fill="#f2c230" />
      <path d="M4 40 h16 M4 45 h16" stroke="#c99400" strokeWidth="2" />
      <rect x="18" y="26" width="36" height="20" rx="5" fill="#3fa34a" />
      <rect x="34" y="12" width="18" height="18" rx="4" fill="#2e8b3e" />
      <rect x="37" y="15" width="12" height="9" rx="2" fill="#c9ecff" />
      <rect x="22" y="31" width="28" height="4" rx="2" fill="#ffd23f" />
      <circle cx="26" cy="50" r="9" fill="#26282c" />
      <circle cx="26" cy="50" r="4" fill="#ffd23f" />
      <circle cx="48" cy="52" r="7" fill="#26282c" />
      <circle cx="48" cy="52" r="3" fill="#ffd23f" />
    </svg>
  );
}

export const BOOSTER_ICONS: Record<BoosterId, () => ReactElement> = {
  extraSlot: ExtraSlotIcon,
  shuffle: ShuffleIcon,
  pickUp: PickUpIcon,
  combine: CombineIcon,
};
