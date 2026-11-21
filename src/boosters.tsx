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

// Country Midwest boosters unlock early in the road trip: Lv.3, Lv.4, Lv.6, Lv.9.
export const BOOSTERS: BoosterDef[] = [
  {
    id: 'extraSlot', name: 'Picnic Basket', description: 'Set out the gingham basket: +1 holding slot for this level (up to 7).',
    unlockLevel: 3, coinCost: 40, armed: false,
  },
  {
    id: 'shuffle', name: 'Farm Windmill', description: 'Catch a country breeze: spins the queue and pops top-row locks.',
    unlockLevel: 4, coinCost: 40, armed: false,
  },
  {
    id: 'pickUp', name: 'Pitchfork', description: 'Lift one jammed block out of a holding slot and set it back in the queue.',
    unlockLevel: 6, coinCost: 50, armed: true, armedHint: 'Tap a block in a holding slot to lift it back',
  },
  {
    id: 'combine', name: 'Porch Broom', description: 'Clean country sweep: whisks away every tile and block of one color at once.',
    unlockLevel: 9, coinCost: 60, armed: true, armedHint: 'Tap a revealed block to sweep its color',
  },
];

export const boosterById = (id: BoosterId): BoosterDef => BOOSTERS.find((booster) => booster.id === id)!;

/* ---------- icons (warm country Midwest farmstead & fairground art) ---------- */

// Picnic Basket (Extra Slot): woven honey-wicker basket with red gingham cloth + "+1" clover badge.
function ExtraSlotIcon() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      {/* Curved wooden basket handle */}
      <path d="M20 27 C20 12 44 12 44 27" fill="none" stroke="#8c4f20" strokeWidth="4.2" strokeLinecap="round" />
      <path d="M20 27 C20 14 44 14 44 27" fill="none" stroke="#c88343" strokeWidth="1.8" strokeLinecap="round" />
      {/* Woven wicker body */}
      <path d="M12 29 H52 L47 52 Q46.2 55 43 55 H21 Q17.8 55 17 52 Z" fill="#d89648" stroke="#5a2f10" strokeWidth="2.3" strokeLinejoin="round" />
      <path d="M15.5 37 H48.5 M17 44.5 H47" stroke="#9e5d21" strokeWidth="2" strokeLinecap="round" />
      <path d="M24 30 L25.5 54 M32 30 V54 M40 30 L38.5 54" stroke="#9e5d21" strokeWidth="1.8" strokeLinecap="round" />
      {/* Red-and-cream gingham napkin trim along rim */}
      <rect x="10" y="25" width="44" height="7" rx="3.2" fill="#fff8ec" stroke="#5a2f10" strokeWidth="2.2" />
      <path d="M15 26 H21 V31 H15 Z M27 26 H33 V31 H27 Z M39 26 H45 V31 H39 Z" fill="#d94436" />
      {/* Warm golden harvest + badge */}
      <circle cx="48" cy="17" r="9.5" fill="#f0ae2c" stroke="#5a2f10" strokeWidth="2.2" />
      <path d="M48 12.6v8.8M43.6 17h8.8" stroke="#fffdf7" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// Farm Windmill (Shuffle): classic country cedar-and-iron windmill wheel catching a warm breeze.
function ShuffleIcon() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      {/* Wooden tower legs */}
      <path d="M23 56 L30 32 M41 56 L34 32 M25.5 48 H38.5" fill="none" stroke="#8b4e20" strokeWidth="3" strokeLinecap="round" />
      {/* Warm swirling breeze arcs */}
      <path d="M14 21 A19 19 0 0 1 45 13" fill="none" stroke="#d9872a" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="4 4" />
      <path d="M47 10 L46.5 16.5 L40.8 14Z" fill="#d9872a" />
      {/* Spinning country windmill wheel */}
      <circle cx="32" cy="27" r="15.5" fill="#fdf3dc" stroke="#6b3b16" strokeWidth="2.4" />
      <g stroke="#b8432e" strokeWidth="3" strokeLinecap="round">
        <line x1="32" y1="13.5" x2="32" y2="40.5" />
        <line x1="18.5" y1="27" x2="45.5" y2="27" />
        <line x1="22.5" y1="17.5" x2="41.5" y2="36.5" />
        <line x1="41.5" y1="17.5" x2="22.5" y2="36.5" />
      </g>
      <circle cx="32" cy="27" r="9" fill="none" stroke="#8b4e20" strokeWidth="1.8" />
      <circle cx="32" cy="27" r="4.2" fill="#e5a235" stroke="#5a2f10" strokeWidth="2" />
    </svg>
  );
}

// Pitchfork (Pick Up): warm hickory-wood handle & wrought-iron tines lifting a 3D block.
function PickUpIcon() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      {/* Lifted 3D country red block */}
      <rect x="24" y="10" width="20" height="17" rx="4.5" fill="#9f2820" />
      <rect x="24" y="8" width="20" height="15" rx="4.5" fill="#e5483d" stroke="#fff8ec" strokeWidth="1.6" />
      {/* Wrought-iron 3-prong pitchfork head */}
      <path
        d="M21 27 Q21 34 32 34 Q43 34 43 27 M23 15 V28 M32 14 V34 M41 15 V28"
        fill="none"
        stroke="#5c4c42"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      {/* Warm hickory wooden shaft */}
      <line x1="32" y1="34" x2="32" y2="57" stroke="#5a2f10" strokeWidth="6.4" strokeLinecap="round" />
      <line x1="32" y1="34" x2="32" y2="57" stroke="#c8823b" strokeWidth="3.8" strokeLinecap="round" />
    </svg>
  );
}

// Porch Broom (Combine): rustic wooden-handle cornstraw broom sweeping blocks clean.
function CombineIcon() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      {/* Swept blocks & warm dust sparkles */}
      <rect x="46" y="15" width="8.5" height="8.5" rx="2.2" transform="rotate(16 50 19)" fill="#48ad49" stroke="#5a2f10" strokeWidth="1.5" />
      <rect x="49" y="30" width="7.5" height="7.5" rx="2" transform="rotate(-14 53 34)" fill="#2f80ed" stroke="#5a2f10" strokeWidth="1.5" />
      <path d="M40 46 Q49 45 55 40 M42 51 Q50 51 56 47" fill="none" stroke="#d9872a" strokeWidth="2.4" strokeLinecap="round" />
      {/* Angled hickory broomstick */}
      <line x1="17" y1="10" x2="31" y2="33" stroke="#5a2f10" strokeWidth="6" strokeLinecap="round" />
      <line x1="17" y1="10" x2="31" y2="33" stroke="#c67d36" strokeWidth="3.4" strokeLinecap="round" />
      {/* Golden cornstraw bristles + red stitched twine band */}
      <path
        d="M25 33 L36 27 L46 44 Q36 53 23 51 Z"
        fill="#eab344"
        stroke="#5a2f10"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M26.5 37 L38 30.5" stroke="#cf3f32" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M29 43 L32 50 M34 40 L38 48 M38 37 L42.5 45" stroke="#b37818" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export const BOOSTER_ICONS: Record<BoosterId, () => ReactElement> = {
  extraSlot: ExtraSlotIcon,
  shuffle: ShuffleIcon,
  pickUp: PickUpIcon,
  combine: CombineIcon,
};
