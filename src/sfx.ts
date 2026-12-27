import type { Settings } from './progress';

// Zero-latency Web Audio API synthesizer for Midwest tractor/puzzle SFX and casino-style reward audio.
// No external audio files required; respects Settings.sound / Settings.vibration and unlocks on first touch.

type AudioContextCtor = typeof AudioContext;

let audio: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let activeSettings: Settings = { sound: true, particles: true, vibration: true };
let unlockInstalled = false;

let lastPluckWallMs = 0;
let internalPluckCombo = 0;
let lastChugWallMs = 0;
let lastFrostCrackWallMs = 0;
let lastHornWallMs = 0;
let lastTornadoWallMs = 0;
let lastObstructedWallMs = 0;
let lastColorClearWallMs = 0;

function audioCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function getContext(): AudioContext | null {
  const Ctor = audioCtor();
  if (!Ctor) return null;
  if (!audio) {
    audio = new Ctor();
  }
  if (audio.state === 'suspended') {
    void audio.resume().catch(() => undefined);
  }
  return audio;
}

/** Unlocks Web Audio on iOS/Android WebView during the very first user gesture. */
export function unlockAudio(): void {
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined);
  }
  try {
    const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
    const src = ctx.createBufferSource();
    src.buffer = silent;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // Ignore unlock errors on restricted environments.
  }
}

function installAutoUnlock(): void {
  if (unlockInstalled || typeof window === 'undefined') return;
  unlockInstalled = true;
  const onFirstGesture = () => {
    unlockAudio();
    if (audio && audio.state === 'running') {
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('touchstart', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
    }
  };
  window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
  window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
  window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
}

installAutoUnlock();

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const length = Math.floor(ctx.sampleRate * 0.45);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function resolveSettings(override?: Settings): Settings {
  return override ?? activeSettings;
}

function canPlay(override?: Settings): boolean {
  return resolveSettings(override).sound;
}

function buzz(override: Settings | undefined, pattern: number | number[]): void {
  const settings = resolveSettings(override);
  if (settings.vibration && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore vibration permission restrictions.
    }
  }
}

/** Syncs global sound/haptic preferences so component callbacks always honor Settings. */
export function setSoundSettings(settings: Settings): void {
  activeSettings = settings;
}

function scheduleTone(
  ctx: AudioContext,
  opts: {
    freq: number;
    endFreq?: number;
    start: number;
    duration: number;
    volume: number;
    type?: OscillatorType;
    attack?: number;
    filterFreq?: number;
    filterEndFreq?: number;
    filterType?: BiquadFilterType;
    filterQ?: number;
  },
): void {
  const at = ctx.currentTime + Math.max(0, opts.start);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type ?? 'triangle';
  osc.frequency.setValueAtTime(opts.freq, at);
  if (opts.endFreq !== undefined && opts.endFreq !== opts.freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), at + opts.duration);
  }

  const attack = Math.min(opts.attack ?? 0.008, opts.duration * 0.45);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.volume), at + Math.max(0.002, attack));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + opts.duration);

  if (opts.filterFreq !== undefined) {
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType ?? 'lowpass';
    filter.Q.setValueAtTime(opts.filterQ ?? 1.2, at);
    filter.frequency.setValueAtTime(opts.filterFreq, at);
    if (opts.filterEndFreq !== undefined && opts.filterEndFreq !== opts.filterFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.filterEndFreq), at + opts.duration);
    }
    osc.connect(filter).connect(gain).connect(ctx.destination);
  } else {
    osc.connect(gain).connect(ctx.destination);
  }

  osc.start(at);
  osc.stop(at + opts.duration + 0.025);
}

function scheduleNoise(
  ctx: AudioContext,
  opts: {
    start: number;
    duration: number;
    volume: number;
    filterType: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
  },
): void {
  const at = ctx.currentTime + Math.max(0, opts.start);
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType;
  filter.Q.setValueAtTime(opts.q ?? 1.4, at);
  filter.frequency.setValueAtTime(opts.freqStart, at);
  if (opts.freqEnd !== undefined && opts.freqEnd !== opts.freqStart) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, opts.freqEnd), at + opts.duration);
  }

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.volume), at + Math.min(0.008, opts.duration * 0.3));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + opts.duration);

  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(at);
  src.stop(at + opts.duration + 0.02);
}

/* ============================================================================
 * 1. Prairie Honeybee & Melodic Tile Sound Synthesizer
 * ========================================================================== */

/**
 * Soft, warm, muted wooden "pop" / subtle bubble-wrap tap on tile pickup.
 * Low volume (~0.075 gain), ultra-short 40ms exponential decay, warm low-mid frequency
 * (320 Hz -> 460 Hz) with only a subtle capped +15 Hz step drift and a strict 55ms cooldown
 * so simultaneous bee harvests never stack, clip, or ring shrilly.
 */
export function playTilePluck(comboIndex?: number, settings?: Settings): void {
  if (!canPlay(settings)) return;
  const nowMs = performance.now();
  // Strict 55ms minimum cooldown between triggers so simultaneous harvests never stack or clip.
  if (nowMs - lastPluckWallMs < 55) return;

  if (nowMs - lastPluckWallMs > 900) {
    internalPluckCombo = 0;
  }
  const effectiveCombo =
    comboIndex !== undefined && Number.isFinite(comboIndex)
      ? Math.max(0, Math.floor(comboIndex))
      : internalPluckCombo;
  // Cap subtle pitch drift softly (+15 Hz steps, max 4 steps = +60 Hz) so chains sound tactile, never shrill.
  const driftSteps = Math.min(4, effectiveCombo);
  internalPluckCombo = Math.min(4, effectiveCombo + 1);
  lastPluckWallMs = nowMs;

  const ctx = getContext();
  if (!ctx) return;

  const driftHz = driftSteps * 15;
  const startFreq = 320 + driftHz * 0.5;
  const endFreq = 460 + driftHz * 0.5;

  // Warm muted bubble/wooden pop fundamental — low-passed with zero high harmonics
  scheduleTone(ctx, {
    freq: startFreq,
    endFreq,
    start: 0,
    duration: 0.04,
    volume: 0.075,
    type: 'sine',
    attack: 0.003,
    filterType: 'lowpass',
    filterFreq: 760,
    filterEndFreq: 480,
    filterQ: 0.7,
  });

  // Subtle muted wood-body resonance tap (ultra-low volume, 22ms, low-mid only)
  scheduleTone(ctx, {
    freq: 210 + driftHz * 0.25,
    endFreq: 165,
    start: 0,
    duration: 0.022,
    volume: 0.018,
    type: 'triangle',
    attack: 0.002,
    filterType: 'lowpass',
    filterFreq: 420,
    filterEndFreq: 280,
    filterQ: 0.65,
  });
}

/**
 * Project 8: Subtle, crisp crystalline crack when a raccoon unit cracks intact frost (`frostHealth: 2 -> 1`).
 * Rate-limited (65ms cooldown) and honors Sound & Haptics toggles independently.
 */
export function playFrostCrack(settings?: Settings): void {
  const nowMs = performance.now();
  if (nowMs - lastFrostCrackWallMs < 65) return;
  lastFrostCrackWallMs = nowMs;

  if (canPlay(settings)) {
    const ctx = getContext();
    if (ctx) {
      scheduleNoise(ctx, {
        start: 0,
        duration: 0.045,
        volume: 0.048,
        filterType: 'bandpass',
        freqStart: 2200,
        freqEnd: 3600,
        q: 2.2,
      });
      scheduleTone(ctx, {
        freq: 1480,
        endFreq: 1960,
        start: 0.004,
        duration: 0.055,
        volume: 0.038,
        type: 'triangle',
        attack: 0.002,
      });
    }
  }
  buzz(settings, 8);
}

/**
 * Feather-light, soothing wing-flutter breeze when a Prairie Honeybee launches onto a lane.
 * Replaces the former diesel engine chug with an airy, relaxing whoosh.
 */
export function playBeeFlutter(settings?: Settings): void {
  if (!canPlay(settings)) return;
  const nowMs = performance.now();
  if (nowMs - lastChugWallMs < 150) return;
  lastChugWallMs = nowMs;

  const ctx = getContext();
  if (!ctx) return;

  // Soft airy wing-flutter whoosh (band-passed breeze with gentle attack)
  scheduleNoise(ctx, {
    start: 0,
    duration: 0.095,
    volume: 0.032,
    filterType: 'bandpass',
    freqStart: 880,
    freqEnd: 1580,
    q: 1.5,
  });

  // Whisper-soft warm lift (G4 -> B4) so launches feel weightless and cozy
  scheduleTone(ctx, {
    freq: 392.0,
    endFreq: 493.88,
    start: 0.006,
    duration: 0.085,
    volume: 0.036,
    type: 'sine',
    attack: 0.014,
  });
}

/** Backwards-compatible alias routed to `playBeeFlutter`. */
export const playTractorChug = playBeeFlutter;

/**
 * Gentle sunlit wind-chime (G5 -> D6 pure sine celesta) when a bee stream clears 5+ tiles
 * in a run—light, celebratory, and never loud or brassy.
 */
export function playPollenChime(settings?: Settings): void {
  if (!canPlay(settings)) return;
  const nowMs = performance.now();
  if (nowMs - lastHornWallMs < 1400) return;
  lastHornWallMs = nowMs;

  const ctx = getContext();
  if (!ctx) return;

  const chimeNotes = [783.99, 1174.66]; // G5 -> D6 open fifth
  chimeNotes.forEach((freq, idx) => {
    const start = idx * 0.075;
    scheduleTone(ctx, {
      freq,
      start,
      duration: 0.21,
      volume: 0.052,
      type: 'sine',
      attack: 0.008,
    });
    scheduleTone(ctx, {
      freq: freq * 2,
      start: start + 0.004,
      duration: 0.13,
      volume: 0.016,
      type: 'triangle',
      attack: 0.006,
      filterFreq: 2800,
    });
  });
  buzz(settings, 12);
}

/** Backwards-compatible alias routed to `playPollenChime`. */
export const playTractorHorn = playPollenChime;

/**
 * Playful Midwest mini-tornado ("twister") wind-vortex swirl when an active holding-slot
 * cube runs out of numbers and spirals up out of play.
 */
export function playTornadoWhirl(settings?: Settings): void {
  if (!canPlay(settings)) return;
  const nowMs = performance.now();
  if (nowMs - lastTornadoWallMs < 140) return;
  lastTornadoWallMs = nowMs;

  const ctx = getContext();
  if (!ctx) return;

  // Swirling wind funnel: rising bandpass noise sweep + rotary flutter pulses
  scheduleNoise(ctx, {
    start: 0,
    duration: 0.42,
    volume: 0.085,
    filterType: 'bandpass',
    freqStart: 260,
    freqEnd: 1950,
    q: 2.4,
  });
  for (let i = 0; i < 5; i += 1) {
    const f = 380 + i * 260;
    scheduleNoise(ctx, {
      start: 0.03 + i * 0.068,
      duration: 0.075,
      volume: 0.055 * (1 - i * 0.11),
      filterType: 'bandpass',
      freqStart: f,
      freqEnd: f * 1.35,
      q: 3.4,
    });
  }

  // Light upward corkscrew whistle + airy pop as the cube vanishes at the top of the funnel
  scheduleTone(ctx, {
    freq: 330,
    endFreq: 880,
    start: 0.02,
    duration: 0.34,
    volume: 0.055,
    type: 'sine',
    attack: 0.02,
  });
  scheduleTone(ctx, {
    freq: 1046.5,
    endFreq: 1318.5,
    start: 0.31,
    duration: 0.09,
    volume: 0.06,
    type: 'triangle',
    attack: 0.004,
  });
}

/* ============================================================================
 * 2. Casino-Style Reward & UI Sound Synthesizer
 * ========================================================================== */

/**
 * Snappy, hollow woodblock / water-drop tap (420 Hz -> 760 Hz over 55 ms)
 * for primary buttons (Level X, Collect, 2x Coins, tab switches).
 */
export function playUiPop(settings?: Settings): void {
  if (canPlay(settings)) {
    const ctx = getContext();
    if (ctx) {
      scheduleTone(ctx, {
        freq: 420,
        endFreq: 760,
        start: 0,
        duration: 0.055,
        volume: 0.13,
        type: 'sine',
        attack: 0.004,
      });
      scheduleTone(ctx, {
        freq: 840,
        endFreq: 1120,
        start: 0,
        duration: 0.032,
        volume: 0.045,
        type: 'triangle',
        attack: 0.003,
      });
    }
  }
  buzz(settings, 10);
}

/**
 * Soft filtered-noise upward whoosh + quick 4-note major arpeggio (C5 -> E5 -> G5 -> C6)
 * when entering or exiting a puzzle board.
 */
export function playTransitionWhoosh(settings?: Settings): void {
  if (!canPlay(settings)) return;
  const ctx = getContext();
  if (!ctx) return;

  scheduleNoise(ctx, {
    start: 0,
    duration: 0.23,
    volume: 0.065,
    filterType: 'bandpass',
    freqStart: 320,
    freqEnd: 2400,
    q: 1.8,
  });

  const arp = [523.25, 659.25, 783.99, 1046.5];
  arp.forEach((freq, idx) => {
    scheduleTone(ctx, {
      freq,
      start: 0.02 + idx * 0.046,
      duration: 0.14,
      volume: 0.09,
      type: 'triangle',
      attack: 0.006,
      filterFreq: 2800,
    });
  });
}

/**
 * Confetti pop + upbeat 4-note brass/marimba major-triad fanfare (C5 -> E5 -> G5 -> C6
 * with a G6 sparkle shimmer) on level or Daily Puzzle clear.
 */
export function playVictoryFanfare(settings?: Settings): void {
  if (canPlay(settings)) {
    const ctx = getContext();
    if (ctx) {
      // Confetti pop: soft low cork thump + crisp paper burst
      scheduleTone(ctx, {
        freq: 190,
        endFreq: 68,
        start: 0,
        duration: 0.07,
        volume: 0.16,
        type: 'sine',
        attack: 0.004,
      });
      scheduleNoise(ctx, {
        start: 0.005,
        duration: 0.048,
        volume: 0.09,
        filterType: 'highpass',
        freqStart: 1600,
        freqEnd: 3400,
        q: 1.1,
      });

      // Upbeat 4-note brass/marimba fanfare: C5 -> E5 -> G5 -> C6
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const start = 0.06 + idx * 0.095;
        const isFinal = idx === notes.length - 1;
        const dur = isFinal ? 0.44 : 0.22;
        // Marimba fundamental
        scheduleTone(ctx, {
          freq,
          start,
          duration: dur,
          volume: isFinal ? 0.16 : 0.135,
          type: 'triangle',
          attack: 0.006,
        });
        // Warm brassy overtone
        scheduleTone(ctx, {
          freq: freq * 0.5,
          start,
          duration: dur * 0.9,
          volume: 0.075,
          type: 'sawtooth',
          attack: 0.014,
          filterFreq: 1450,
          filterEndFreq: 800,
        });
      });

      // G6 sparkle shimmer atop the landing chord
      scheduleTone(ctx, {
        freq: 1567.98,
        start: 0.36,
        duration: 0.48,
        volume: 0.095,
        type: 'sine',
        attack: 0.015,
      });
      scheduleTone(ctx, {
        freq: 1318.51,
        start: 0.36,
        duration: 0.42,
        volume: 0.07,
        type: 'sine',
        attack: 0.015,
      });
    }
  }
  buzz(settings, [30, 50, 30, 50, 85]);
}

function coinCascadeTicks(coinCount: number): number {
  const safe = Math.max(1, Math.round(coinCount));
  // 8 to 22 ticks based on coinCount (maps small wins ~8-12 ticks, big bonuses up to 20-22 ticks)
  return Math.max(8, Math.min(22, Math.round(7 + safe * 0.11)));
}

/** Duration (ms) for the animated HUD coin counter to land right on the final jackpot bell chord. */
export function coinCascadeDurationMs(coinCount: number): number {
  const ticks = coinCascadeTicks(coinCount);
  // Keep HUD counter roll-up synced to the tick cascade (~500–900 ms)
  return Math.max(500, Math.min(900, 60 + ticks * 45));
}

/**
 * Slot-machine coin roll-up cascade:
 * 1) Initial metallic coin-burst clink (2,200 Hz + 3,350 Hz bell partials).
 * 2) Rapid staccato metallic ticks every 45 ms (8..22 ticks) stepping upward 980 Hz -> 1,760 Hz.
 * 3) Final jackpot bell chord (E6 + G#6 + B6, 180 ms ring) the exact tick the counter lands.
 */
export function playCoinCascade(coinCount: number, settings?: Settings): number {
  const ticks = coinCascadeTicks(coinCount);
  const landAtSec = 0.06 + ticks * 0.045;
  const durationMs = Math.round(landAtSec * 1000);

  if (!canPlay(settings)) return Math.max(500, Math.min(900, durationMs));
  const ctx = getContext();
  if (!ctx) return Math.max(500, Math.min(900, durationMs));

  // 1. Initial metallic coin-burst clink (2,200 Hz + 3,350 Hz)
  scheduleTone(ctx, { freq: 2200, start: 0, duration: 0.11, volume: 0.11, type: 'sine', attack: 0.002 });
  scheduleTone(ctx, { freq: 3350, start: 0.006, duration: 0.095, volume: 0.075, type: 'triangle', attack: 0.002 });

  // 2. Rapid staccato metallic ticks every 45 ms, stepping 980 Hz -> 1,760 Hz
  const denom = Math.max(1, ticks - 1);
  for (let i = 0; i < ticks; i += 1) {
    const frac = i / denom;
    const freq = 980 + frac * (1760 - 980);
    const start = 0.055 + i * 0.045;
    scheduleTone(ctx, {
      freq,
      start,
      duration: 0.036,
      volume: 0.075 + frac * 0.025,
      type: 'triangle',
      attack: 0.002,
    });
    scheduleTone(ctx, {
      freq: freq * 2.02,
      start,
      duration: 0.028,
      volume: 0.038,
      type: 'sine',
      attack: 0.002,
    });
  }

  // 3. Final jackpot bell chord (E6 + G#6 + B6, 180 ms ring) right as counter lands
  const jackpotChord = [1318.51, 1661.22, 1975.53];
  for (const freq of jackpotChord) {
    scheduleTone(ctx, {
      freq,
      start: landAtSec,
      duration: 0.24,
      volume: 0.095,
      type: 'sine',
      attack: 0.004,
    });
    scheduleTone(ctx, {
      freq: freq * 1.5,
      start: landAtSec,
      duration: 0.18,
      volume: 0.035,
      type: 'triangle',
      attack: 0.003,
    });
  }

  buzz(settings, [15, 35, 15, 35, 40]);
  return Math.max(500, Math.min(900, durationMs));
}

/**
 * Crisp aluminum-can clink + rising 3-note chime (F5 -> A5 -> C6) when Pop Cans tally into the leaderboard badge.
 */
export function playPopCanBank(canCount: number, settings?: Settings): void {
  if (canCount <= 0 || !canPlay(settings)) return;
  const ctx = getContext();
  if (!ctx) return;

  // Aluminum can clink (metallic high partials + crisp tab snap)
  scheduleTone(ctx, { freq: 2860, start: 0, duration: 0.085, volume: 0.095, type: 'sine', attack: 0.002 });
  scheduleTone(ctx, { freq: 4140, start: 0.005, duration: 0.07, volume: 0.06, type: 'triangle', attack: 0.002 });
  scheduleNoise(ctx, {
    start: 0,
    duration: 0.02,
    volume: 0.065,
    filterType: 'highpass',
    freqStart: 3200,
    q: 1.5,
  });

  // Rising 3-note chime: F5 -> A5 -> C6
  const notes = [698.46, 880.0, 1046.5];
  notes.forEach((freq, idx) => {
    scheduleTone(ctx, {
      freq,
      start: 0.06 + idx * 0.07,
      duration: idx === 2 ? 0.26 : 0.14,
      volume: 0.115,
      type: 'triangle',
      attack: 0.005,
    });
  });
}

/**
 * Punchy low thump (140 Hz -> 65 Hz) + warm double-chime when unlocking a County Postcard,
 * rank tier, or streak milestone.
 */
export function playMilestonePop(settings?: Settings): void {
  if (canPlay(settings)) {
    const ctx = getContext();
    if (ctx) {
      // Punchy low thump (140 Hz -> 65 Hz)
      scheduleTone(ctx, {
        freq: 140,
        endFreq: 65,
        start: 0,
        duration: 0.12,
        volume: 0.22,
        type: 'sine',
        attack: 0.004,
      });
      scheduleTone(ctx, {
        freq: 185,
        endFreq: 90,
        start: 0,
        duration: 0.075,
        volume: 0.11,
        type: 'triangle',
        attack: 0.003,
      });

      // Warm celebratory double-chime (G5+B5 -> C6+E6)
      [783.99, 987.77].forEach((freq) => {
        scheduleTone(ctx, { freq, start: 0.07, duration: 0.22, volume: 0.11, type: 'triangle', attack: 0.006 });
      });
      [1046.5, 1318.51, 1567.98].forEach((freq) => {
        scheduleTone(ctx, { freq, start: 0.19, duration: 0.42, volume: 0.11, type: 'sine', attack: 0.008 });
      });
    }
  }
  buzz(settings, [40, 55, 70]);
}

/**
 * Subdued warm wooden thud when tapping an obstructed or locked piece.
 * Rate-limited (~90ms) and respects `Settings.sound` and `Settings.vibration`.
 */
export function playObstructedTap(settings?: Settings): void {
  const nowMs = performance.now();
  if (nowMs - lastObstructedWallMs < 90) return;
  lastObstructedWallMs = nowMs;

  if (canPlay(settings)) {
    const ctx = getContext();
    if (ctx) {
      scheduleTone(ctx, {
        freq: 170,
        endFreq: 108,
        start: 0,
        duration: 0.065,
        volume: 0.09,
        type: 'triangle',
        attack: 0.003,
        filterType: 'lowpass',
        filterFreq: 380,
        filterEndFreq: 220,
        filterQ: 0.9,
      });
    }
  }
  buzz(settings, 14);
}

/**
 * Tier 4 moderate celebratory two-note chime when an entire color family clears on the board.
 */
export function playColorClearChime(settings?: Settings): void {
  const nowMs = performance.now();
  if (nowMs - lastColorClearWallMs < 240) return;
  lastColorClearWallMs = nowMs;

  if (canPlay(settings)) {
    const ctx = getContext();
    if (ctx) {
      const notes = [659.25, 987.77]; // E5 -> B5
      notes.forEach((freq, idx) => {
        scheduleTone(ctx, {
          freq,
          start: idx * 0.06,
          duration: 0.19,
          volume: 0.065,
          type: 'sine',
          attack: 0.005,
        });
      });
    }
  }
  buzz(settings, [10, 25, 14]);
}

/** Resets the banjo combo counter (e.g., when restarting or starting a fresh level). */
export function resetTileCombo(): void {
  internalPluckCombo = 0;
  lastPluckWallMs = 0;
}

export const sfx = {
  setSettings: setSoundSettings,
  unlockAudio,
  resetTileCombo,
  coinCascadeDurationMs,

  // Prairie Honeybee & Casino Sound API
  playTilePluck,
  playFrostCrack,
  playBeeFlutter,
  playPollenChime,
  playTractorChug,
  playTractorHorn,
  playTornadoWhirl,
  playUiPop,
  playTransitionWhoosh,
  playVictoryFanfare,
  playCoinCascade,
  playPopCanBank,
  playMilestonePop,
  playObstructedTap,
  playColorClearChime,

  // Backwards-compatible aliases routed to upgraded synthesis
  tap(settings?: Settings) {
    playUiPop(settings);
  },
  pick(settings?: Settings) {
    playUiPop(settings);
    playBeeFlutter(settings);
    buzz(settings, 12);
  },
  win(settings?: Settings) {
    playVictoryFanfare(settings);
  },
  celebrate(settings?: Settings) {
    playVictoryFanfare(settings);
    window.setTimeout(() => playMilestonePop(settings), 380);
    buzz(settings, [35, 45, 35, 45, 50, 75, 120]);
  },
  fail(settings?: Settings) {
    if (canPlay(settings)) {
      const ctx = getContext();
      if (ctx) {
        scheduleTone(ctx, {
          freq: 392,
          endFreq: 330,
          start: 0,
          duration: 0.24,
          volume: 0.12,
          type: 'sawtooth',
          filterFreq: 950,
          filterEndFreq: 420,
        });
        scheduleTone(ctx, {
          freq: 262,
          endFreq: 196,
          start: 0.19,
          duration: 0.42,
          volume: 0.11,
          type: 'sawtooth',
          filterFreq: 760,
          filterEndFreq: 300,
        });
      }
    }
    buzz(settings, [80, 60, 120]);
  },
};
