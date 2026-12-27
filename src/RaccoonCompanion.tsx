/*
 * Expressive Midwest Raccoon Companion & Multi-Slot Cosmetic Wardrobe Renderer (Gameplay Project 10).
 *
 * Variants:
 * - `meadow`: Full 340x185 Home meadow scene (picnic basket, sweet corn, prairie wildflowers, grounded raccoon).
 * - `portrait`: 132x132 standalone companion for Passport, Wardrobe, Daily Mail delivery, Victory 3★ & County Finale.
 * - `mini`: 44x44 compact HUD companion peeking gently when holding slots tighten.
 *
 * Moods: `happy` | `celebrate` | `concerned` | `sleepy` | `mail`
 * Honors `prefers-reduced-motion: reduce`.
 */
import { useEffect, useId, useRef } from 'react';
import { DEFAULT_WARDROBE_LOADOUT, type RaccoonWardrobeLoadout } from './raccoonWardrobe';

export type RaccoonMood = 'happy' | 'celebrate' | 'concerned' | 'sleepy' | 'mail';

function RaccoonHeadwearSvg({ headwear }: { headwear: string }) {
  switch (headwear) {
    case 'head_straw_hat':
      return (
        <g aria-hidden="true">
          <ellipse cx="174" cy="59" rx="44" ry="9.5" fill="#eab94f" stroke="#6b3e11" strokeWidth="2.2" />
          <path
            d="M148 58 Q152 37 174 37 Q196 37 200 58 Z"
            fill="#f4ce6a"
            stroke="#6b3e11"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M149 53 Q174 59 199 53" fill="none" stroke="#c8372d" strokeWidth="5.2" strokeLinecap="round" />
          <path d="M156 46 Q174 49 192 46" fill="none" stroke="#c98e27" strokeWidth="1.2" opacity="0.6" />
        </g>
      );
    case 'head_iowa_cap':
      return (
        <g aria-hidden="true">
          <path
            d="M146 62 C148 40 200 40 202 62 Z"
            fill="#245494"
            stroke="#132b4f"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M160 61 C174 54 206 54 214 63 C202 67 174 66 160 61 Z"
            fill="#1c4175"
            stroke="#132b4f"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="174" cy="43" r="3.4" fill="#facc15" stroke="#132b4f" strokeWidth="1.3" />
          <path d="M169 51 H179 M174 47 V56" stroke="#fff9eb" strokeWidth="2" strokeLinecap="round" />
        </g>
      );
    case 'head_winter_hat':
      return (
        <g aria-hidden="true">
          <path
            d="M145 62 C148 37 200 37 203 62 Z"
            fill="#2b8ad4"
            stroke="#14436b"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M153 50 Q174 45 195 50" fill="none" stroke="#e0f2fe" strokeWidth="3.2" strokeDasharray="4 4" />
          <rect x="142" y="56" width="64" height="10.5" rx="5.2" fill="#f8fafc" stroke="#14436b" strokeWidth="2" />
          <circle cx="174" cy="36" r="7.2" fill="#f8fafc" stroke="#14436b" strokeWidth="2" />
        </g>
      );
    case 'head_champion_hat':
      return (
        <g aria-hidden="true">
          <ellipse cx="174" cy="59" rx="44" ry="9" fill="#d99a1e" stroke="#693b08" strokeWidth="2.2" />
          <path
            d="M148 58 L155 37 L166 47 L174 33 L182 47 L193 37 L200 58 Z"
            fill="#facc15"
            stroke="#693b08"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="174" cy="48" r="3.6" fill="#dc2626" stroke="#7f1d1d" strokeWidth="1.2" />
        </g>
      );
    default:
      return null;
  }
}

function RaccoonNeckwearSvg({
  neckwear,
  hasSupporterPass,
}: {
  neckwear: string;
  hasSupporterPass: boolean;
}) {
  if (neckwear === 'neck_prairie_scarf' || neckwear === 'neck_autumn_scarf') {
    const primary = neckwear === 'neck_autumn_scarf' ? '#b45309' : '#d97706';
    const stripe = neckwear === 'neck_autumn_scarf' ? '#fef3c7' : '#fde68a';
    const stroke = '#5c2808';
    return (
      <g aria-hidden="true">
        <rect x="150" y="106" width="48" height="13.5" rx="6.5" fill={primary} stroke={stroke} strokeWidth="2" />
        <line x1="160" y1="108" x2="160" y2="118" stroke={stripe} strokeWidth="3" />
        <line x1="174" y1="108" x2="174" y2="118" stroke={stripe} strokeWidth="3" />
        <line x1="188" y1="108" x2="188" y2="118" stroke={stripe} strokeWidth="3" />
        <path
          d="M179 116 L192 117 L195 142 L182 140 Z"
          fill={primary}
          stroke={stroke}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <line x1="184" y1="130" x2="193" y2="131" stroke={stripe} strokeWidth="2.6" />
      </g>
    );
  }

  let fill = hasSupporterPass ? '#0ea5e9' : '#dc2626';
  let stroke = hasSupporterPass ? '#075985' : '#7f1d1d';
  let accent = 'rgba(255,255,255,0.65)';
  if (neckwear === 'neck_blue_ribbon_bandana') {
    fill = '#2563eb';
    stroke = '#1e3a8a';
    accent = '#facc15';
  } else if (neckwear === 'neck_champion_bandana') {
    fill = '#f59e0b';
    stroke = '#78350f';
    accent = '#fffbeb';
  }

  return (
    <g aria-hidden="true">
      <path
        d="M152 108 Q174 119 196 108 L184 123 Q174 129 164 123 Z"
        fill={fill}
        stroke={stroke}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {neckwear === 'neck_champion_bandana' ? (
        <path
          d="M174 114.5 L175.4 118 L179 118.2 L176.2 120.5 L177 124 L174 122.1 L171 124 L171.8 120.5 L169 118.2 L172.6 118 Z"
          fill={accent}
        />
      ) : (
        <circle cx="174" cy="119.5" r="2.3" fill={accent} />
      )}
    </g>
  );
}

function RaccoonBackpackBackSvg({ backpack }: { backpack: string }) {
  if (backpack === 'pack_none') return null;
  let packFill = '#c8432b';
  let packStroke = '#6d1d12';
  let strapColor = '#f5d0a1';
  if (backpack === 'pack_explorer') {
    packFill = '#4d7c0f';
    packStroke = '#274007';
    strapColor = '#a16207';
  } else if (backpack === 'pack_champion') {
    packFill = '#d99a1e';
    packStroke = '#6b3e06';
    strapColor = '#fff7d6';
  }

  return (
    <g aria-hidden="true">
      {/* Side pack bulging behind the shoulders */}
      <rect x="139" y="108" width="22" height="36" rx="9" fill={packFill} stroke={packStroke} strokeWidth="2.2" />
      <rect x="187" y="108" width="22" height="36" rx="9" fill={packFill} stroke={packStroke} strokeWidth="2.2" />
      {backpack === 'pack_explorer' && (
        <rect x="142" y="102" width="64" height="8" rx="4" fill="#fde68a" stroke="#78350f" strokeWidth="1.6" />
      )}
      {/* Subtle shoulder strap hint */}
      <line x1="150" y1="112" x2="152" y2="144" stroke={strapColor} strokeWidth="2.2" opacity="0.8" />
      <line x1="198" y1="112" x2="196" y2="144" stroke={strapColor} strokeWidth="2.2" opacity="0.8" />
    </g>
  );
}

function RaccoonSeasonalPinSvg({ seasonal }: { seasonal: string }) {
  if (seasonal === 'seasonal_autumn_leaf') {
    return (
      <g transform="translate(157 132)" aria-hidden="true">
        <path
          d="M0 -6 L2.5 -2 L6 -2.5 L3 1.2 L4.2 5 L0 3 L-4.2 5 L-3 1.2 L-6 -2.5 L-2.5 -2 Z"
          fill="#f97316"
          stroke="#7c2d12"
          strokeWidth="1.1"
        />
      </g>
    );
  }
  if (seasonal === 'seasonal_winter_snowflake') {
    return (
      <g transform="translate(157 132)" aria-hidden="true">
        <circle r="5.5" fill="#e0f2fe" stroke="#0369a1" strokeWidth="1.1" />
        <path
          d="M0 -3.8 V3.8 M-3.8 0 H3.8 M-2.6 -2.6 L2.6 2.6 M2.6 -2.6 L-2.6 2.6"
          stroke="#0284c7"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </g>
    );
  }
  if (seasonal === 'seasonal_holiday_holly') {
    return (
      <g transform="translate(157 132)" aria-hidden="true">
        <ellipse cx="-3.2" cy="0" rx="4" ry="2.4" transform="rotate(-24 -3.2 0)" fill="#16a34a" stroke="#14532d" strokeWidth="1" />
        <ellipse cx="3.2" cy="0" rx="4" ry="2.4" transform="rotate(24 3.2 0)" fill="#16a34a" stroke="#14532d" strokeWidth="1" />
        <circle cx="0" cy="1" r="2.2" fill="#dc2626" />
      </g>
    );
  }
  return null;
}

function RaccoonEyesAndMouth({ mood }: { mood: RaccoonMood }) {
  if (mood === 'sleepy') {
    return (
      <g aria-hidden="true">
        {/* Peaceful closed curved eyes */}
        <path d="M156 81.5 Q161.5 85.8 167 81.5" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M181 81.5 Q186.5 85.8 192 81.5" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
        {/* Soft content sleeping smile */}
        <ellipse cx="174" cy="93.5" rx="12.5" ry="8.8" fill="#fffaf3" />
        <ellipse cx="174" cy="89.8" rx="5.2" ry="3.7" fill="#1a120d" />
        <ellipse cx="172.3" cy="88.6" rx="1.6" ry="0.9" fill="rgba(255,255,255,0.85)" />
        <path d="M170 97.2 Q174 99.6 178 97.2" fill="none" stroke="#2c221b" strokeWidth="2" strokeLinecap="round" />
        {/* Gentle floating zZz */}
        <g className="raccoon-zzz" fill="#4f331b" fontWeight="900" fontFamily="Fredoka, system-ui, sans-serif">
          <text x="205" y="64" fontSize="11" opacity="0.72">z</text>
          <text x="214" y="53" fontSize="14" opacity="0.86">Z</text>
          <text x="225" y="42" fontSize="11" opacity="0.65">z</text>
        </g>
      </g>
    );
  }

  if (mood === 'concerned') {
    return (
      <g aria-hidden="true">
        {/* Slightly widened concerned eyes + worried inner brows */}
        <circle cx="161.5" cy="81" r="5.4" fill="#ffffff" />
        <circle cx="186.5" cy="81" r="5.4" fill="#ffffff" />
        <circle cx="162.2" cy="82.2" r="2.7" fill="#17110d" />
        <circle cx="185.8" cy="82.2" r="2.7" fill="#17110d" />
        <circle cx="163.4" cy="80.5" r="1.2" fill="#ffffff" />
        <circle cx="187" cy="80.5" r="1.2" fill="#ffffff" />
        <path d="M155 74.5 Q162 72.5 167 76" fill="none" stroke="#f5efe6" strokeWidth="2" strokeLinecap="round" />
        <path d="M193 74.5 Q186 72.5 181 76" fill="none" stroke="#f5efe6" strokeWidth="2" strokeLinecap="round" />
        {/* Gentle worried muzzle */}
        <ellipse cx="174" cy="93.5" rx="12.5" ry="8.8" fill="#fffaf3" />
        <ellipse cx="174" cy="89.8" rx="5" ry="3.5" fill="#1a120d" />
        <path d="M169.5 98.8 Q174 95.6 178.5 98.8" fill="none" stroke="#2c221b" strokeWidth="2.1" strokeLinecap="round" />
      </g>
    );
  }

  if (mood === 'celebrate') {
    return (
      <g aria-hidden="true">
        {/* Joyful crescent happy eyes */}
        <path d="M156 82 Q161.5 75.5 167 82" fill="none" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" />
        <path d="M181 82 Q186.5 75.5 192 82" fill="none" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" />
        {/* Big joyful grin */}
        <ellipse cx="174" cy="93.5" rx="12.5" ry="8.8" fill="#fffaf3" />
        <ellipse cx="174" cy="89.6" rx="5.2" ry="3.6" fill="#1a120d" />
        <ellipse cx="172.3" cy="88.5" rx="1.6" ry="0.9" fill="rgba(255,255,255,0.85)" />
        <path d="M166.5 95.5 Q174 103.5 181.5 95.5 Z" fill="#dc2626" stroke="#2c221b" strokeWidth="1.8" strokeLinejoin="round" />
        {/* Celebration sparkles */}
        <path d="M135 55 L137 59 L141 61 L137 63 L135 67 L133 63 L129 61 L133 59 Z" fill="#facc15" />
        <path d="M215 52 L216.5 55.5 L220 57 L216.5 58.5 L215 62 L213.5 58.5 L210 57 L213.5 55.5 Z" fill="#f59e0b" />
      </g>
    );
  }

  // Default happy & mail eyes
  return (
    <g aria-hidden="true">
      <circle cx="161.5" cy="80.5" r="5.3" fill="#ffffff" />
      <circle cx="186.5" cy="80.5" r="5.3" fill="#ffffff" />
      <circle cx="162.5" cy="80.8" r="3" fill="#17110d" />
      <circle cx="185.5" cy="80.8" r="3" fill="#17110d" />
      <circle cx="163.8" cy="79.3" r="1.25" fill="#ffffff" />
      <circle cx="186.8" cy="79.3" r="1.25" fill="#ffffff" />
      <circle cx="161.2" cy="82.2" r="0.55" fill="#ffffff" />
      <circle cx="184.2" cy="82.2" r="0.55" fill="#ffffff" />
      <ellipse cx="174" cy="93.5" rx="12.5" ry="8.8" fill="#fffaf3" />
      <ellipse cx="174" cy="89.8" rx="5.2" ry="3.7" fill="#1a120d" />
      <ellipse cx="172.3" cy="88.6" rx="1.6" ry="0.9" fill="rgba(255,255,255,0.85)" />
      <path d="M167.5 96.5 Q174 102.2 180.5 96.5" fill="none" stroke="#2c221b" strokeWidth="2.3" strokeLinecap="round" />
    </g>
  );
}

export interface RaccoonCompanionProps {
  variant?: 'meadow' | 'portrait' | 'mini';
  mood?: RaccoonMood;
  wardrobe?: RaccoonWardrobeLoadout | null;
  hasSupporterPass?: boolean;
  /** Incremented on Home tap to trigger a friendly hop & wave. */
  zipNonce?: number;
  className?: string;
  size?: number;
}

export function RaccoonCompanion({
  variant = 'portrait',
  mood = 'happy',
  wardrobe,
  hasSupporterPass = false,
  zipNonce = 0,
  className,
  size,
}: RaccoonCompanionProps) {
  const uid = useId().replace(/:/g, '');
  const active = wardrobe ?? DEFAULT_WARDROBE_LOADOUT;
  const bodyBounceRef = useRef<SVGGElement | null>(null);
  const shadowRef = useRef<SVGEllipseElement | null>(null);
  const waveArmRef = useRef<SVGGElement | null>(null);
  const tailRef = useRef<SVGGElement | null>(null);
  const headTiltRef = useRef<SVGGElement | null>(null);
  const celebrateUntilRef = useRef(0);

  useEffect(() => {
    if (zipNonce > 0) {
      celebrateUntilRef.current = performance.now() + 950;
    }
  }, [zipNonce]);

  useEffect(() => {
    if (variant !== 'meadow') return undefined;
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return undefined;

    let rafId = 0;
    const tick = (now: number) => {
      const t = now * 0.001;
      const celebLeft = Math.max(0, celebrateUntilRef.current - now) / 950;
      const celebWave = celebLeft > 0 ? Math.sin((1 - celebLeft) * Math.PI * 3) * celebLeft : 0;

      const isSleeping = mood === 'sleepy' && celebLeft <= 0;
      const breathSpeed = isSleeping ? 1.35 : 2.6;
      const breath = Math.sin(t * breathSpeed);
      const sx = 1 + breath * (isSleeping ? 0.024 : 0.018) - celebWave * 0.04;
      const sy = 1 - breath * (isSleeping ? 0.028 : 0.02) + celebWave * 0.045;
      const hopY = celebLeft > 0 ? -Math.abs(Math.sin((1 - celebLeft) * Math.PI * 2)) * 5.5 * celebLeft : 0;

      if (bodyBounceRef.current) {
        bodyBounceRef.current.setAttribute(
          'transform',
          `translate(174 ${(168 + hopY).toFixed(2)}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(-174 -168)`,
        );
      }

      if (shadowRef.current) {
        const shadowScale = 1 - Math.abs(hopY) * 0.025 + breath * 0.015;
        shadowRef.current.setAttribute('rx', (34 * shadowScale).toFixed(2));
        shadowRef.current.setAttribute('opacity', (0.26 - Math.abs(hopY) * 0.012).toFixed(3));
      }

      if (waveArmRef.current) {
        const waveFreq = celebLeft > 0 ? 15 : isSleeping ? 1.1 : 4.2;
        const waveAmp = celebLeft > 0 ? 16 : isSleeping ? 2.2 : 9.5;
        const waveDeg = Math.sin(t * waveFreq) * waveAmp - (isSleeping ? -14 : 4);
        waveArmRef.current.setAttribute('transform', `rotate(${waveDeg.toFixed(2)} 195 117)`);
      }

      if (tailRef.current) {
        const tailFreq = celebLeft > 0 ? 11 : isSleeping ? 1.1 : 2.3;
        const tailDeg = Math.sin(t * tailFreq) * (celebLeft > 0 ? 13 : isSleeping ? 2.5 : 6.5);
        tailRef.current.setAttribute('transform', `rotate(${tailDeg.toFixed(2)} 150 144)`);
      }

      if (headTiltRef.current) {
        const headDeg = isSleeping
          ? 7 + Math.sin(t * 1.1) * 1.5
          : Math.sin(t * 1.9 + 0.6) * 2.4 + celebWave * 4.5;
        headTiltRef.current.setAttribute('transform', `rotate(${headDeg.toFixed(2)} 174 102)`);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [variant, mood]);

  const vestTop = hasSupporterPass ? '#38bdf8' : active.headwear === 'head_champion_hat' ? '#f59e0b' : '#2f7de8';
  const vestBot = hasSupporterPass ? '#0284c7' : active.headwear === 'head_champion_hat' ? '#b45309' : '#1d56b8';
  const vestStroke = hasSupporterPass ? '#0c4a6e' : active.headwear === 'head_champion_hat' ? '#693b08' : '#14387a';

  // Basket colorway from Wardrobe `basket` slot
  const isGoldenBasket = active.basket === 'basket_golden';
  const isHarvestBasket = active.basket === 'basket_harvest';
  const basketStops = isGoldenBasket
    ? ['#fff3a8', '#facc15', '#b47b08']
    : isHarvestBasket
      ? ['#e8a665', '#b56124', '#74360f']
      : ['#f3c47c', '#d49348', '#995823'];
  const ginghamTint = isGoldenBasket
    ? 'rgba(217, 119, 6, 0.45)'
    : isHarvestBasket
      ? 'rgba(154, 52, 18, 0.5)'
      : 'rgba(220, 38, 38, 0.45)';

  // Compact mini variant (head & neckwear only — ideal for gameplay tight-slot peek!)
  if (variant === 'mini') {
    const px = size ?? 44;
    return (
      <svg
        width={px}
        height={px}
        viewBox="122 28 104 104"
        className={`raccoon-mini-svg mood-${mood} ${className ?? ''}`}
        role="img"
        aria-label={
          mood === 'concerned'
            ? 'Raccoon companion looking concerned about full holding slots'
            : 'Midwest raccoon companion'
        }
      >
        <defs>
          <radialGradient id={`${uid}-racHead`} cx="38%" cy="30%" r="68%">
            <stop offset="0%" stopColor="#cbc5bd" />
            <stop offset="52%" stopColor="#9c968e" />
            <stop offset="100%" stopColor="#6f6962" />
          </radialGradient>
        </defs>
        <circle cx="174" cy="82" r="46" fill="#fff8e8" stroke={mood === 'concerned' ? '#d97706' : '#8c4e1c'} strokeWidth="4" />
        <RaccoonNeckwearSvg neckwear={active.neckwear} hasSupporterPass={hasSupporterPass} />
        <path d="M148 72 L144 48 L166 59 Z" fill="#736d66" stroke="#2c221b" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M151 67 L149 55 L162 61 Z" fill="#f3d6c6" />
        <path d="M200 72 L204 48 L182 59 Z" fill="#736d66" stroke="#2c221b" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M197 67 L199 55 L186 61 Z" fill="#f3d6c6" />
        <ellipse cx="174" cy="84" rx="33" ry="27.5" fill={`url(#${uid}-racHead)`} stroke="#2c221b" strokeWidth="2.6" />
        <path d="M144 90 Q174 114 204 90 Q190 81 174 83 Q158 81 144 90 Z" fill="#f8f3eb" />
        <ellipse cx="160" cy="81" rx="12.5" ry="9.2" transform="rotate(-14 160 81)" fill="#2d2520" />
        <ellipse cx="188" cy="81" rx="12.5" ry="9.2" transform="rotate(14 188 81)" fill="#2d2520" />
        <RaccoonEyesAndMouth mood={mood} />
        <RaccoonHeadwearSvg headwear={active.headwear} />
      </svg>
    );
  }

  const raccoonBody = (
    <g ref={bodyBounceRef}>
      {/* Fluffy ringed tail */}
      <g ref={tailRef}>
        <path
          d="M152 151 C124 156 112 138 124 123 C133 112 146 121 153 139 Z"
          fill="#9e9890"
          stroke="#2c221b"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path d="M123 131 Q134 128 144 134" stroke="#2d2520" strokeWidth="5.6" strokeLinecap="round" fill="none" />
        <path d="M123 144 Q135 142 146 146" stroke="#2d2520" strokeWidth="5.6" strokeLinecap="round" fill="none" />
        <ellipse cx="127" cy="123" rx="5.2" ry="3.1" transform="rotate(-32 127 123)" fill="#2d2520" />
      </g>

      {/* Equipped Backpack behind shoulders */}
      <RaccoonBackpackBackSvg backpack={active.backpack} />

      {/* Grounded paws */}
      <ellipse cx="161" cy="164.5" rx="11.5" ry="6.2" fill="#3a3029" stroke="#2c221b" strokeWidth="2.2" />
      <ellipse cx="187" cy="164.5" rx="11.5" ry="6.2" fill="#3a3029" stroke="#2c221b" strokeWidth="2.2" />
      <ellipse cx="158" cy="162.8" rx="3.4" ry="1.4" fill="rgba(255,255,255,0.22)" />
      <ellipse cx="184" cy="162.8" rx="3.4" ry="1.4" fill="rgba(255,255,255,0.22)" />

      {/* Torso */}
      <ellipse cx="174" cy="135" rx="28" ry="30" fill="#9a948c" stroke="#2c221b" strokeWidth="2.6" />
      <ellipse cx="174" cy="142" rx="17.5" ry="19" fill="#dfd9d0" />

      {/* Road-trip vest */}
      <path
        d="M148 117 Q174 110 200 117 C203 134 201 146 196 152 Q184 155 182 146 V121 H166 V146 Q164 155 152 152 C147 146 145 134 148 117 Z"
        fill={`url(#${uid}-racVest)`}
        stroke={vestStroke}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M153 121 V147 M195 121 V147"
        stroke="rgba(255,255,255,0.42)"
        strokeWidth="1.4"
        strokeDasharray="3 3"
        strokeLinecap="round"
      />
      {hasSupporterPass && (
        <path
          d="M190 128 C190 128 193.2 132 193.2 134.1 A3.2 3.2 0 1 1 186.8 134.1 C186.8 132 190 128 190 128 Z"
          fill="#e0f2fe"
          stroke="#075985"
          strokeWidth="1.1"
        />
      )}
      <RaccoonSeasonalPinSvg seasonal={active.seasonal} />

      {/* Equipped Neckwear */}
      <RaccoonNeckwearSvg neckwear={active.neckwear} hasSupporterPass={hasSupporterPass} />

      {/* Left arm (raised when celebrating!) */}
      {mood === 'celebrate' ? (
        <g>
          <path d="M152 118 C140 112 134 102 134 91" fill="none" stroke="#2c221b" strokeWidth="11.5" strokeLinecap="round" />
          <path d="M152 118 C140 112 134 102 134 91" fill="none" stroke="#9a948c" strokeWidth="7.5" strokeLinecap="round" />
          <ellipse cx="134" cy="88" rx="6.5" ry="6.2" fill="#3a3029" stroke="#2c221b" strokeWidth="1.8" />
        </g>
      ) : (
        <g>
          <path d="M150 119 C139 125 140 138 151 141" fill="none" stroke="#2c221b" strokeWidth="11.5" strokeLinecap="round" />
          <path d="M150 119 C139 125 140 138 151 141" fill="none" stroke="#9a948c" strokeWidth="7.5" strokeLinecap="round" />
          <circle cx="152" cy="141" r="5.5" fill="#3a3029" stroke="#2c221b" strokeWidth="1.8" />
        </g>
      )}

      {/* Right arm waving or delivering Daily Mail */}
      <g ref={waveArmRef}>
        <path d="M196 118 C208 112 214 102 214 91" fill="none" stroke="#2c221b" strokeWidth="11.5" strokeLinecap="round" />
        <path d="M196 118 C208 112 214 102 214 91" fill="none" stroke="#9a948c" strokeWidth="7.5" strokeLinecap="round" />
        <ellipse cx="214" cy="88" rx="6.5" ry="6.2" fill="#3a3029" stroke="#2c221b" strokeWidth="1.8" />
        <circle cx="212" cy="86.2" r="1.4" fill="rgba(255,255,255,0.28)" />
        {mood === 'mail' && (
          <g transform="translate(206 67) rotate(12)">
            <rect x="0" y="0" width="24" height="17" rx="2.6" fill="#fffdf6" stroke="#7c3d12" strokeWidth="1.8" />
            <path d="M1.5 1.8 L12 10 L22.5 1.8" fill="none" stroke="#c8432b" strokeWidth="1.8" strokeLinejoin="round" />
            <line x1="3" y1="14" x2="10" y2="14" stroke="#2d6eb5" strokeWidth="1.5" strokeLinecap="round" />
          </g>
        )}
      </g>

      {/* Head & Equipped Headwear */}
      <g ref={headTiltRef}>
        <path d="M148 72 L144 48 L166 59 Z" fill="#736d66" stroke="#2c221b" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M151 67 L149 55 L162 61 Z" fill="#f3d6c6" />
        <path d="M200 72 L204 48 L182 59 Z" fill="#736d66" stroke="#2c221b" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M197 67 L199 55 L186 61 Z" fill="#f3d6c6" />

        <ellipse cx="174" cy="84" rx="33" ry="27.5" fill={`url(#${uid}-racHead)`} stroke="#2c221b" strokeWidth="2.6" />
        <ellipse cx="163" cy="67" rx="13" ry="5.5" transform="rotate(-14 163 67)" fill="rgba(255, 255, 255, 0.34)" />

        <path d="M144 90 Q174 114 204 90 Q190 81 174 83 Q158 81 144 90 Z" fill="#f8f3eb" />
        <ellipse cx="160" cy="81" rx="12.5" ry="9.2" transform="rotate(-14 160 81)" fill="#2d2520" />
        <ellipse cx="188" cy="81" rx="12.5" ry="9.2" transform="rotate(14 188 81)" fill="#2d2520" />

        <circle cx="149" cy="91.5" r="4.2" fill="#fda4af" opacity="0.65" />
        <circle cx="199" cy="91.5" r="4.2" fill="#fda4af" opacity="0.65" />

        <RaccoonEyesAndMouth mood={mood} />
        <RaccoonHeadwearSvg headwear={active.headwear} />
      </g>
    </g>
  );

  // Portrait variant (Passport, Wardrobe, Victory, County Finale, Daily Mail)
  if (variant === 'portrait') {
    const px = size ?? 120;
    return (
      <svg
        width={px}
        height={px}
        viewBox="108 26 132 152"
        className={`raccoon-portrait-svg mood-${mood} ${className ?? ''}`}
        role="img"
        aria-label="Your Midwest raccoon traveling companion"
      >
        <defs>
          <radialGradient id={`${uid}-racHead`} cx="38%" cy="30%" r="68%">
            <stop offset="0%" stopColor="#cbc5bd" />
            <stop offset="52%" stopColor="#9c968e" />
            <stop offset="100%" stopColor="#6f6962" />
          </radialGradient>
          <linearGradient id={`${uid}-racVest`} x1="0.2" y1="0" x2="0.85" y2="1">
            <stop offset="0%" stopColor={vestTop} />
            <stop offset="100%" stopColor={vestBot} />
          </linearGradient>
        </defs>
        <ellipse cx="174" cy="170" rx="34" ry="6.2" fill="rgba(52, 28, 8, 0.22)" />
        {raccoonBody}
      </svg>
    );
  }

  // Full Home Meadow variant (340x185) — preserves original Home composition + dynamic Basket & Wardrobe!
  return (
    <svg
      className={`mascot mood-${mood} ${className ?? ''}`}
      viewBox="0 0 340 185"
      role="img"
      aria-label={
        mood === 'sleepy'
          ? 'Cozy Midwest raccoon taking a sunny nap beside the picnic basket'
          : 'Cozy Midwest raccoon waving beside a woven picnic basket and prairie wildflowers'
      }
    >
      <defs>
        <linearGradient id={`${uid}-wickerBody`} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor={basketStops[0]} />
          <stop offset="55%" stopColor={basketStops[1]} />
          <stop offset="100%" stopColor={basketStops[2]} />
        </linearGradient>
        <linearGradient id={`${uid}-wickerLid`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={basketStops[0]} />
          <stop offset="100%" stopColor={basketStops[1]} />
        </linearGradient>
        <linearGradient id={`${uid}-cornCob`} x1="0.2" y1="0.1" x2="0.85" y2="0.9">
          <stop offset="0%" stopColor="#fff282" />
          <stop offset="42%" stopColor="#ffc524" />
          <stop offset="85%" stopColor="#e68d0d" />
          <stop offset="100%" stopColor="#c46b06" />
        </linearGradient>
        <linearGradient id={`${uid}-cornHusk`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#85e056" />
          <stop offset="55%" stopColor="#4bae2d" />
          <stop offset="100%" stopColor="#28731a" />
        </linearGradient>
        <radialGradient id={`${uid}-racHead`} cx="38%" cy="30%" r="68%">
          <stop offset="0%" stopColor="#cbc5bd" />
          <stop offset="52%" stopColor="#9c968e" />
          <stop offset="100%" stopColor="#6f6962" />
        </radialGradient>
        <linearGradient id={`${uid}-racVest`} x1="0.2" y1="0" x2="0.85" y2="1">
          <stop offset="0%" stopColor={vestTop} />
          <stop offset="100%" stopColor={vestBot} />
        </linearGradient>
        <pattern id={`${uid}-gingham`} width="8" height="8" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill="#fff7ed" />
          <rect width="4" height="8" fill={ginghamTint} />
          <rect width="8" height="4" fill={ginghamTint} />
        </pattern>
      </defs>

      {/* Stationary ground shadows */}
      <ellipse cx="56" cy="170" rx="44" ry="7" fill="rgba(52, 28, 8, 0.25)" />
      <ellipse cx="118" cy="168" rx="14" ry="3.4" fill="rgba(52, 28, 8, 0.16)" />
      <ellipse cx="274" cy="169" rx="52" ry="6.8" fill="rgba(52, 28, 8, 0.22)" />
      <ellipse ref={shadowRef} cx="174" cy="170" rx="34" ry="6.2" fill="rgba(52, 28, 8, 0.26)" />

      {/* Woven Picnic Basket (Classic / Harvest / Golden Wardrobe slot!) */}
      <g transform="translate(14 96)">
        <path d="M17 30 C17 3 63 3 63 30" fill="none" stroke="#5c3415" strokeWidth="6.4" strokeLinecap="round" />
        <path d="M17 30 C17 3 63 3 63 30" fill="none" stroke={basketStops[1]} strokeWidth="3.8" strokeLinecap="round" />
        <path d="M19 25 C20 8 44 5 52 12" fill="none" stroke="rgba(255, 240, 210, 0.72)" strokeWidth="1.3" strokeLinecap="round" />
        <path d="M9 32 Q40 20 71 32 L68 38 Q40 31 12 38 Z" fill={`url(#${uid}-wickerLid)`} stroke="#5c3415" strokeWidth="2.1" strokeLinejoin="round" />
        <path d="M9 34 Q18 24 31 29 Q42 22 52 29 Q63 25 71 34 L69 40 H11 Z" fill={`url(#${uid}-gingham)`} stroke="#7f1d1d" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M9 36 H71 L65 69 Q64 73 59 73 H21 Q16 73 15 69 Z" fill={`url(#${uid}-wickerBody)`} stroke="#5c3415" strokeWidth="2.2" strokeLinejoin="round" />
        <g stroke="#7a431b" strokeWidth="1.3" opacity="0.55" strokeLinecap="round">
          <line x1="12" y1="45" x2="68" y2="45" />
          <line x1="13.5" y1="53.5" x2="66.5" y2="53.5" />
          <line x1="15" y1="62" x2="65" y2="62" />
          <line x1="23" y1="37" x2="25" y2="71" />
          <line x1="34" y1="37" x2="35" y2="71" />
          <line x1="46" y1="37" x2="45" y2="71" />
          <line x1="57" y1="37" x2="55" y2="71" />
        </g>
        {isGoldenBasket && (
          <path d="M18 48 L21 44 L24 48 L21 52 Z M52 57 L54 54 L56 57 L54 60 Z" fill="#fffbeb" opacity="0.88" />
        )}
        <ellipse cx="26" cy="50" rx="9" ry="5.5" transform="rotate(-18 26 50)" fill="rgba(255, 250, 232, 0.34)" />
        <rect x="6" y="33" width="68" height="7.5" rx="3.7" fill={basketStops[1]} stroke="#5c3415" strokeWidth="2" />
        <path d="M11 35.5 H52" stroke="rgba(255, 238, 206, 0.65)" strokeWidth="1.3" strokeLinecap="round" />
        <path d="M12 39 Q21 43 32 42 L23 56 Z" fill={`url(#${uid}-gingham)`} stroke="#7f1d1d" strokeWidth="1.5" strokeLinejoin="round" />
        <g>
          <rect x="47" y="39" width="5.2" height="14.5" rx="1.8" fill="#7c2d12" stroke="#431407" strokeWidth="1.2" />
          <rect x="47.8" y="47.5" width="3.6" height="3.2" rx="0.8" fill="#fbbf24" stroke="#78350f" strokeWidth="0.9" />
          <rect x="57.5" y="39" width="5.2" height="14.5" rx="1.8" fill="#7c2d12" stroke="#431407" strokeWidth="1.2" />
          <rect x="58.3" y="47.5" width="3.6" height="3.2" rx="0.8" fill="#fbbf24" stroke="#78350f" strokeWidth="0.9" />
        </g>

        {/* Golden Sweet Corn */}
        <g transform="translate(65 38) rotate(12)">
          <path d="M10 3 C14 3 16.5 8 16.5 16 C16.5 23 14.5 29 10 30 C5.5 29 3.5 23 3.5 16 C3.5 8 6 3 10 3 Z" fill={`url(#${uid}-cornCob)`} stroke="#5c3108" strokeWidth="1.6" />
          <g stroke="#c8730a" strokeWidth="0.9" opacity="0.72" fill="none">
            <line x1="7.5" y1="6" x2="7.5" y2="25" />
            <line x1="12.5" y1="6" x2="12.5" y2="25" />
            <path d="M4.5 11 Q10 12.6 15.5 11 M4.2 17 Q10 18.6 15.8 17 M5 23 Q10 24.4 15 23" />
          </g>
          <ellipse cx="7.4" cy="9" rx="1.3" ry="2.2" fill="rgba(255,255,255,0.72)" />
          <path d="M10 33 C5 32 1.5 26 1 18 C4.5 19.5 7.5 23 9.5 29 Z" fill={`url(#${uid}-cornHusk)`} stroke="#1f5414" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M10 33 C15 32 18.5 26 19 18 C15.5 19.5 12.5 23 10.5 29 Z" fill={`url(#${uid}-cornHusk)`} stroke="#1f5414" strokeWidth="1.4" strokeLinejoin="round" />
        </g>
        <g transform="translate(74 44) rotate(26) scale(0.84)">
          <path d="M10 3 C14 3 16.5 8 16.5 16 C16.5 23 14.5 29 10 30 C5.5 29 3.5 23 3.5 16 C3.5 8 6 3 10 3 Z" fill={`url(#${uid}-cornCob)`} stroke="#5c3108" strokeWidth="1.7" />
          <path d="M10 33 C5 32 1.5 26 1 18 C4.5 19.5 7.5 23 9.5 29 Z" fill={`url(#${uid}-cornHusk)`} stroke="#1f5414" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M10 33 C15 32 18.5 26 19 18 C15.5 19.5 12.5 23 10.5 29 Z" fill={`url(#${uid}-cornHusk)`} stroke="#1f5414" strokeWidth="1.5" strokeLinejoin="round" />
        </g>
        <path d="M6 74 Q3 65 0 61 M10 74 Q11 65 15 61 M72 74 Q76 66 82 63" stroke="#35822b" strokeWidth="2.6" strokeLinecap="round" fill="none" />
      </g>

      {/* Left Pink Prairie Clover */}
      <g className="meadow-sway meadow-sway-1" style={{ transformOrigin: '118px 168px' }}>
        <path d="M118 168 Q115 150 118 130" stroke="#35822b" strokeWidth="3.4" strokeLinecap="round" fill="none" />
        <ellipse cx="110" cy="154" rx="7" ry="4" transform="rotate(-24 110 154)" fill="#49a838" />
        <ellipse cx="126" cy="151" rx="7" ry="4" transform="rotate(24 126 151)" fill="#49a838" />
        <circle cx="118" cy="127" r="9.5" fill="#ec4899" stroke="#9d174d" strokeWidth="1.6" />
        <circle cx="114.5" cy="124" r="5.2" fill="#f472b6" />
        <circle cx="121.5" cy="125" r="4.6" fill="#f9a8d4" opacity="0.85" />
      </g>

      {/* Right Iowa Prairie Wildflowers */}
      <g>
        <path d="M224 170 Q216 146 210 132 M258 170 Q256 142 262 124 M296 170 Q302 146 312 134 M322 170 Q328 154 333 144" stroke="#2f7d28" strokeWidth="3" strokeLinecap="round" fill="none" />
        <g className="meadow-sway meadow-sway-2" style={{ transformOrigin: '240px 169px' }}>
          <path d="M242 169 Q234 142 238 112" stroke="#3b8c2e" strokeWidth="3.8" strokeLinecap="round" fill="none" />
          <ellipse cx="229" cy="146" rx="9" ry="4.4" transform="rotate(-28 229 146)" fill="#4cb03c" />
          <ellipse cx="247" cy="140" rx="8.5" ry="4.2" transform="rotate(25 247 140)" fill="#4cb03c" />
          <g transform="translate(238 110)">
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
              <ellipse key={deg} cx="10.5" cy="0" rx="7.5" ry="3.6" transform={`rotate(${deg})`} fill="#facc15" stroke="#ca8a04" strokeWidth="1.1" />
            ))}
            <circle cx="0" cy="0" r="6.2" fill="#451a03" stroke="#290f02" strokeWidth="1.3" />
          </g>
        </g>
        <g className="meadow-sway meadow-sway-3" style={{ transformOrigin: '276px 170px' }}>
          <path d="M275 170 Q282 136 278 98" stroke="#2f7d28" strokeWidth="4" strokeLinecap="round" fill="none" />
          <ellipse cx="268" cy="138" rx="10" ry="4.6" transform="rotate(-24 268 138)" fill="#4cb03c" />
          <ellipse cx="288" cy="132" rx="9.5" ry="4.5" transform="rotate(24 288 132)" fill="#4cb03c" />
          <g transform="translate(278 96)">
            {[-62, -38, -14, 14, 38, 62].map((deg, idx) => (
              <ellipse key={idx} cx="0" cy="10.5" rx="3.8" ry="9.2" transform={`rotate(${deg})`} fill="#c084fc" stroke="#7e22ce" strokeWidth="1.1" />
            ))}
            <ellipse cx="0" cy="-1.5" rx="7.2" ry="6.2" fill="#ea580c" stroke="#7c2d12" strokeWidth="1.4" />
          </g>
        </g>
        <g className="meadow-sway meadow-sway-1" style={{ transformOrigin: '304px 169px' }}>
          <path d="M303 169 Q310 150 308 130" stroke="#3b8c2e" strokeWidth="3.5" strokeLinecap="round" fill="none" />
          <ellipse cx="316" cy="152" rx="8" ry="4" transform="rotate(28 316 152)" fill="#4cb03c" />
          <g transform="translate(308 128)">
            {[0, 51, 102, 153, 204, 255, 306].map((deg) => (
              <ellipse key={deg} cx="8.5" cy="0" rx="6.2" ry="3.2" transform={`rotate(${deg})`} fill="#fffbeb" stroke="#d97706" strokeWidth="1" />
            ))}
            <circle cx="0" cy="0" r="5" fill="#f59e0b" stroke="#92400e" strokeWidth="1.2" />
          </g>
        </g>
      </g>

      {/* Center Grounded Raccoon Companion */}
      {raccoonBody}
    </svg>
  );
}
