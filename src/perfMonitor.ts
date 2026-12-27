export type FxTier = 'full' | 'reduced' | 'minimal';

export interface PerfMonitorOptions {
  initialAvgFrameMs?: number;
  alpha?: number;
  reducedThresholdMs?: number;
  minimalThresholdMs?: number;
  recoverToReducedMs?: number;
  recoverToFullMs?: number;
  recoveryFramesRequired?: number;
}

export interface FxBudget {
  tier: FxTier;
  particlesEnabled: boolean;
  reducedMotion: boolean;
  /** Multiplier on decorative burst particle counts (0..1). */
  particleDensity: number;
  /** Allow subtle raccoon dust puffs on launch/turn. */
  allowDust: boolean;
  /** Allow secondary color-clear glow/sparkles and tile highlights. */
  allowSecondaryGlow: boolean;
  /** Allow subtle ear/tail micro-animation on raccoons. */
  allowEarTailLife: boolean;
}

export interface PerfMonitor {
  recordFrameDelta(deltaMs: number): FxTier;
  getFxTier(): FxTier;
  getAvgFrameMs(): number;
  reset(): void;
}

/**
 * Tracks rolling frame duration EMA from rAF deltas and steps decorative FX down
 * ('full' -> 'reduced' -> 'minimal') under sustained frame pressure with smooth hysteresis recovery.
 * Purely visual: never influences simulation stepping, scoring, or competitive timing.
 */
export function createPerfMonitor(opts: PerfMonitorOptions = {}): PerfMonitor {
  const initialAvgFrameMs = opts.initialAvgFrameMs ?? 16.67;
  const alpha = opts.alpha ?? 0.14;
  const reducedThresholdMs = opts.reducedThresholdMs ?? 22;
  const minimalThresholdMs = opts.minimalThresholdMs ?? 30;
  const recoverToReducedMs = opts.recoverToReducedMs ?? 25;
  const recoverToFullMs = opts.recoverToFullMs ?? 18.5;
  const recoveryFramesRequired = opts.recoveryFramesRequired ?? 15;

  let avgFrameMs = initialAvgFrameMs;
  let fxTier: FxTier = 'full';
  let healthyStreak = 0;

  return {
    recordFrameDelta(deltaMs: number): FxTier {
      if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
        return fxTier;
      }
      const clamped = Math.max(1, Math.min(100, deltaMs));
      avgFrameMs = avgFrameMs * (1 - alpha) + clamped * alpha;

      if (avgFrameMs > minimalThresholdMs) {
        fxTier = 'minimal';
        healthyStreak = 0;
      } else if (avgFrameMs > reducedThresholdMs) {
        if (fxTier === 'full') {
          fxTier = 'reduced';
          healthyStreak = 0;
        } else if (fxTier === 'minimal') {
          if (avgFrameMs < recoverToReducedMs) {
            healthyStreak += 1;
            if (healthyStreak >= recoveryFramesRequired) {
              fxTier = 'reduced';
              healthyStreak = 0;
            }
          } else {
            healthyStreak = 0;
          }
        }
      } else {
        if (fxTier === 'minimal') {
          if (avgFrameMs < recoverToReducedMs) {
            healthyStreak += 1;
            if (healthyStreak >= recoveryFramesRequired) {
              fxTier = 'reduced';
              healthyStreak = 0;
            }
          } else {
            healthyStreak = 0;
          }
        } else if (fxTier === 'reduced') {
          if (avgFrameMs < recoverToFullMs) {
            healthyStreak += 1;
            if (healthyStreak >= recoveryFramesRequired) {
              fxTier = 'full';
              healthyStreak = 0;
            }
          } else {
            healthyStreak = 0;
          }
        } else {
          healthyStreak = 0;
        }
      }

      return fxTier;
    },

    getFxTier(): FxTier {
      return fxTier;
    },

    getAvgFrameMs(): number {
      return avgFrameMs;
    },

    reset(): void {
      avgFrameMs = initialAvgFrameMs;
      fxTier = 'full';
      healthyStreak = 0;
    },
  };
}

export function fxBudgetForTier(
  tier: FxTier,
  settingsParticles = true,
  reducedMotion = false,
): FxBudget {
  if (!settingsParticles || reducedMotion) {
    return {
      tier: reducedMotion ? 'minimal' : tier,
      particlesEnabled: false,
      reducedMotion,
      particleDensity: 0,
      allowDust: false,
      allowSecondaryGlow: !reducedMotion && settingsParticles && tier !== 'minimal',
      allowEarTailLife: false,
    };
  }
  if (tier === 'minimal') {
    return {
      tier,
      particlesEnabled: true,
      reducedMotion: false,
      particleDensity: 0.2,
      allowDust: false,
      allowSecondaryGlow: false,
      allowEarTailLife: false,
    };
  }
  if (tier === 'reduced') {
    return {
      tier,
      particlesEnabled: true,
      reducedMotion: false,
      particleDensity: 0.5,
      allowDust: false,
      allowSecondaryGlow: true,
      allowEarTailLife: true,
    };
  }
  return {
    tier: 'full',
    particlesEnabled: true,
    reducedMotion: false,
    particleDensity: 1,
    allowDust: true,
    allowSecondaryGlow: true,
    allowEarTailLife: true,
  };
}
