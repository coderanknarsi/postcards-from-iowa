export const MAX_PARTICLES = 120;

export type ParticleKind = 'pollen' | 'sparkle' | 'ring' | 'popCube' | 'dust';

export interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: ParticleKind;
}

export interface SpawnParticleOptions {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  maxLife: number;
  size: number;
  color: string;
  kind: ParticleKind;
}

/**
 * Fixed-capacity pre-allocated ring-buffer particle pool.
 * Zero per-frame object allocations and zero array filter/splice churn.
 */
export class ParticlePool {
  readonly capacity: number;
  readonly slots: ParticleSlot[];
  private cursor = 0;
  private active = 0;

  constructor(capacity = MAX_PARTICLES) {
    const safeCapacity = Math.max(1, Math.floor(capacity));
    this.capacity = safeCapacity;
    this.slots = new Array<ParticleSlot>(safeCapacity);
    for (let i = 0; i < safeCapacity; i += 1) {
      this.slots[i] = {
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 0.4,
        size: 2,
        color: '#ffffff',
        kind: 'pollen',
      };
    }
  }

  activeCount(): number {
    return this.active;
  }

  spawn(opts: SpawnParticleOptions): boolean {
    const { x, y, maxLife, size, color, kind } = opts;
    const vx = opts.vx ?? 0;
    const vy = opts.vy ?? 0;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(vx) ||
      !Number.isFinite(vy) ||
      !Number.isFinite(maxLife) ||
      !Number.isFinite(size) ||
      maxLife <= 0 ||
      size <= 0
    ) {
      return false;
    }

    let targetIndex = -1;
    for (let offset = 0; offset < this.capacity; offset += 1) {
      const idx = (this.cursor + offset) % this.capacity;
      if (!this.slots[idx].active) {
        targetIndex = idx;
        break;
      }
    }

    if (targetIndex < 0) {
      // Ring buffer overwrite of oldest cursor slot when at full capacity.
      targetIndex = this.cursor;
    } else {
      this.active += 1;
    }

    const slot = this.slots[targetIndex];
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.vx = vx;
    slot.vy = vy;
    slot.life = 0;
    slot.maxLife = maxLife;
    slot.size = size;
    slot.color = color || '#ffffff';
    slot.kind = kind;

    this.cursor = (targetIndex + 1) % this.capacity;
    return true;
  }

  step(dt: number): number {
    if (!Number.isFinite(dt) || dt <= 0) {
      return this.active;
    }
    const clampedDt = Math.min(dt, 0.1);
    const drag = Math.pow(0.18, clampedDt);
    const dustDrag = Math.pow(0.08, clampedDt);
    let nextActive = 0;

    for (let i = 0; i < this.capacity; i += 1) {
      const slot = this.slots[i];
      if (!slot.active) continue;

      slot.life += clampedDt;
      if (slot.life >= slot.maxLife) {
        slot.active = false;
        continue;
      }

      if (slot.kind === 'pollen' || slot.kind === 'sparkle') {
        slot.vx *= drag;
        slot.vy = slot.vy * drag - 12 * clampedDt;
        slot.x += slot.vx * clampedDt;
        slot.y += slot.vy * clampedDt;
      } else if (slot.kind === 'dust') {
        slot.vx *= dustDrag;
        slot.vy = slot.vy * dustDrag - 6 * clampedDt;
        slot.x += slot.vx * clampedDt;
        slot.y += slot.vy * clampedDt;
      }

      nextActive += 1;
    }

    this.active = nextActive;
    return nextActive;
  }

  clear(): void {
    for (let i = 0; i < this.capacity; i += 1) {
      this.slots[i].active = false;
    }
    this.cursor = 0;
    this.active = 0;
  }
}

export function createParticlePool(capacity = MAX_PARTICLES): ParticlePool {
  return new ParticlePool(capacity);
}
