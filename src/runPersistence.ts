import { isComplete, type GameState, type Level } from './game';

export const ACTIVE_RUN_STORAGE_KEY = 'postcards-from-the-midwest:active-run:v1';
export const ACTIVE_RUN_CHECKPOINT_VERSION = 1 as const;

export type ResumableRunMode = 'campaign' | 'daily' | 'weekly' | 'album' | 'seasonal';
export type ActiveRunStatus = 'active' | 'jammed';

const RESUMABLE_MODES: ReadonlySet<string> = new Set<ResumableRunMode>([
  'campaign',
  'daily',
  'weekly',
  'album',
  'seasonal',
]);

export interface ActiveRunCheckpoint {
  checkpointVersion: 1;
  mode: ResumableRunMode;
  levelId: number;
  levelKey: string;
  boardVersion: 1 | 2;
  timingVersion: 1 | 2;
  dailyDateKey?: string;
  weeklyPeriodKey?: string;
  weeklySeed?: number;
  seasonalStopKey?: string;
  customLevel?: Level;
  status: ActiveRunStatus;
  usedBooster: boolean;
  usedRescue: boolean;
  boostersUsedCount: number;
  dieselCommitted?: boolean;
  normalizedElapsedMs: number;
  speed: 1 | 2;
  savedAtMs: number;
  gameStateSnapshot: GameState;
  /**
   * Client-side FNV-1a integrity digest for corruption and casual-edit detection only.
   * Server-side replay verification remains authoritative for competitive scores and prizes.
   */
  integrityDigest: string;
}

export type ActiveRunSaveInput = Omit<
  ActiveRunCheckpoint,
  'checkpointVersion' | 'integrityDigest' | 'savedAtMs'
> & {
  savedAtMs?: number;
};

export interface CheckpointValidationExpected {
  mode?: string;
  levelKey?: string;
  boardVersion?: 1 | 2;
  clearOnVersionMismatch?: boolean;
}

export type CheckpointValidationFailureReason =
  | 'invalid_shape'
  | 'version_mismatch'
  | 'digest_mismatch'
  | 'board_version_mismatch'
  | 'level_mismatch'
  | 'mode_mismatch'
  | 'complete_or_non_resumable';

export type CheckpointValidationResult =
  | { ok: true; checkpoint: ActiveRunCheckpoint }
  | { ok: false; reason: CheckpointValidationFailureReason };

export function isResumableRunMode(mode: string): mode is ResumableRunMode {
  return RESUMABLE_MODES.has(mode);
}

function stableCanonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) return 'null';
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : stableCanonicalStringify(item))).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const parts: string[] = [];
  for (const key of keys) {
    const val = record[key];
    if (val === undefined) continue;
    parts.push(`${JSON.stringify(key)}:${stableCanonicalStringify(val)}`);
  }
  return `{${parts.join(',')}}`;
}

function fnv1aHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (code + i) & 0xffff;
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function computeCheckpointDigest(
  payload: Omit<ActiveRunCheckpoint, 'integrityDigest'>,
): string {
  return fnv1aHex(`iowa-run-v1:${stableCanonicalStringify(payload)}`);
}

function hasValidGameStateShape(snapshot: unknown): snapshot is GameState {
  if (!snapshot || typeof snapshot !== 'object') return false;
  const gs = snapshot as Partial<GameState>;
  if (!Number.isFinite(gs.levelId)) return false;
  if (!Array.isArray(gs.board) || gs.board.length === 0) return false;
  for (const row of gs.board) {
    if (!Array.isArray(row) || row.length !== gs.board.length) return false;
    for (const tile of row) {
      if (!tile || typeof tile !== 'object') return false;
      if (!Number.isFinite((tile as { colorId?: unknown }).colorId)) return false;
      const state = (tile as { state?: unknown }).state;
      if (state !== 'EMPTY' && state !== 'SOLID' && state !== 'RESERVED') return false;
      const frostHealth = (tile as { frostHealth?: unknown }).frostHealth;
      if (frostHealth !== undefined && frostHealth !== 1 && frostHealth !== 2) return false;
    }
  }
  if (!Array.isArray(gs.columns) || !Array.isArray(gs.slots) || !Array.isArray(gs.collectors)) return false;
  if (!Array.isArray(gs.actionLog) || !Array.isArray(gs.undoStack)) return false;
  if (!Number.isFinite(gs.slotCapacity) || (gs.slotCapacity as number) < 1) return false;
  if (!Number.isFinite(gs.simSteps) || (gs.simSteps as number) < 0) return false;
  if (!Number.isFinite(gs.elapsedSeconds) || (gs.elapsedSeconds as number) < 0) return false;
  if (typeof gs.clockStarted !== 'boolean') return false;
  return true;
}

export function validateActiveRunCheckpoint(
  raw: unknown,
  expected?: CheckpointValidationExpected,
): CheckpointValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'invalid_shape' };
  }
  const obj = raw as Partial<ActiveRunCheckpoint>;
  if (obj.checkpointVersion !== ACTIVE_RUN_CHECKPOINT_VERSION) {
    return { ok: false, reason: 'version_mismatch' };
  }
  if (typeof obj.mode !== 'string' || !isResumableRunMode(obj.mode)) {
    return { ok: false, reason: 'invalid_shape' };
  }
  if (!Number.isFinite(obj.levelId) || typeof obj.levelKey !== 'string' || !obj.levelKey.trim()) {
    return { ok: false, reason: 'invalid_shape' };
  }
  if (obj.boardVersion !== 1 && obj.boardVersion !== 2) {
    return { ok: false, reason: 'version_mismatch' };
  }
  if (obj.timingVersion !== 1 && obj.timingVersion !== 2) {
    return { ok: false, reason: 'version_mismatch' };
  }
  if (obj.status !== 'active' && obj.status !== 'jammed') {
    return { ok: false, reason: 'invalid_shape' };
  }
  if (
    typeof obj.usedBooster !== 'boolean' ||
    typeof obj.usedRescue !== 'boolean' ||
    !Number.isFinite(obj.boostersUsedCount) ||
    (obj.boostersUsedCount as number) < 0 ||
    !Number.isFinite(obj.normalizedElapsedMs) ||
    (obj.normalizedElapsedMs as number) < 0 ||
    (obj.speed !== 1 && obj.speed !== 2) ||
    !Number.isFinite(obj.savedAtMs) ||
    typeof obj.integrityDigest !== 'string' ||
    !obj.integrityDigest
  ) {
    return { ok: false, reason: 'invalid_shape' };
  }
  if (!hasValidGameStateShape(obj.gameStateSnapshot)) {
    return { ok: false, reason: 'invalid_shape' };
  }

  const { integrityDigest, ...unsignedPayload } = obj as ActiveRunCheckpoint;
  const expectedDigest = computeCheckpointDigest(unsignedPayload);
  if (integrityDigest !== expectedDigest) {
    return { ok: false, reason: 'digest_mismatch' };
  }

  if (isComplete(obj.gameStateSnapshot)) {
    return { ok: false, reason: 'complete_or_non_resumable' };
  }

  if (expected?.mode && obj.mode !== expected.mode) {
    return { ok: false, reason: 'mode_mismatch' };
  }
  if (expected?.levelKey && obj.levelKey !== expected.levelKey) {
    return { ok: false, reason: 'level_mismatch' };
  }
  if (expected?.boardVersion && obj.boardVersion !== expected.boardVersion) {
    return { ok: false, reason: 'board_version_mismatch' };
  }

  return { ok: true, checkpoint: obj as ActiveRunCheckpoint };
}

function getStorageSafe(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return (globalThis as { localStorage?: Storage }).localStorage ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

export function clearActiveRunCheckpoint(): void {
  const storage = getStorageSafe();
  if (storage) {
    try {
      storage.removeItem(ACTIVE_RUN_STORAGE_KEY);
    } catch {
      // Ignore storage failures cleanly.
    }
  }
}

export function saveActiveRunCheckpoint(input: ActiveRunSaveInput): ActiveRunCheckpoint | null {
  if (!isResumableRunMode(input.mode)) return null;
  if (!hasValidGameStateShape(input.gameStateSnapshot) || isComplete(input.gameStateSnapshot)) {
    clearActiveRunCheckpoint();
    return null;
  }
  const unsignedPayload: Omit<ActiveRunCheckpoint, 'integrityDigest'> = {
    ...input,
    checkpointVersion: ACTIVE_RUN_CHECKPOINT_VERSION,
    normalizedElapsedMs: Math.max(0, Math.round(input.normalizedElapsedMs)),
    boostersUsedCount: Math.max(0, Math.floor(input.boostersUsedCount)),
    savedAtMs: Number.isFinite(input.savedAtMs) ? Math.floor(input.savedAtMs!) : Date.now(),
  };
  const checkpoint: ActiveRunCheckpoint = {
    ...unsignedPayload,
    integrityDigest: computeCheckpointDigest(unsignedPayload),
  };
  const storage = getStorageSafe();
  if (storage) {
    try {
      storage.setItem(ACTIVE_RUN_STORAGE_KEY, JSON.stringify(checkpoint));
    } catch {
      // Ignore quota/private-mode storage failures cleanly without failing gameplay.
    }
  }
  return checkpoint;
}

export function inspectActiveRunCheckpoint(
  expected?: CheckpointValidationExpected,
): { status: 'missing' } | { status: 'valid'; checkpoint: ActiveRunCheckpoint } | { status: 'corrupted'; reason: CheckpointValidationFailureReason | 'json_parse_error' } {
  const storage = getStorageSafe();
  if (!storage) return { status: 'missing' };
  let rawText: string | null = null;
  try {
    rawText = storage.getItem(ACTIVE_RUN_STORAGE_KEY);
  } catch {
    return { status: 'missing' };
  }
  if (!rawText) return { status: 'missing' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { status: 'corrupted', reason: 'json_parse_error' };
  }
  const result = validateActiveRunCheckpoint(parsed, expected);
  if (!result.ok) {
    return { status: 'corrupted', reason: result.reason };
  }
  return { status: 'valid', checkpoint: result.checkpoint };
}

/**
 * Loads and validates the stored active-run checkpoint.
 * Fails safe: if the checkpoint is corrupted, digest-mismatched, completed, or version-mismatched,
 * ONLY `postcards-from-the-midwest:active-run:v1` is cleared; `progress:v1` is never touched.
 */
export function loadActiveRunCheckpoint(expected?: CheckpointValidationExpected): ActiveRunCheckpoint | null {
  const inspected = inspectActiveRunCheckpoint(expected);
  if (inspected.status === 'missing') return null;
  if (inspected.status === 'valid') return inspected.checkpoint;
  const shouldClear =
    inspected.reason === 'json_parse_error' ||
    inspected.reason === 'invalid_shape' ||
    inspected.reason === 'digest_mismatch' ||
    inspected.reason === 'version_mismatch' ||
    inspected.reason === 'complete_or_non_resumable' ||
    inspected.reason === 'board_version_mismatch' ||
    Boolean(expected?.clearOnVersionMismatch);
  if (shouldClear) {
    clearActiveRunCheckpoint();
  }
  return null;
}
