/*
 * Player photo submissions ("Send an Iowa Postcard").
 *
 * Submissions are curated: players send photos, and we review, tune and publish the best ones, either as
 * featured Daily Puzzles (src/featured.ts) or as official county levels, with the Level Studio.
 *
 * Storage goes through the SubmissionService contract:
 * - IndexedDbSubmissionAdapter: everything on this device (offline builds, and the player's own copy).
 * - SupabaseSubmissionAdapter: keeps the player's copy locally AND uploads it to the Supabase review queue.
 *   Used automatically when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are set. See supabase/README.md.
 * - SupabaseAdminAdapter: the Level Studio's view of the whole Supabase queue (requires an admin sign-in).
 */
import type { StudioSettings } from './photoToLevel';
import { STORAGE_PREFIX } from './brand';
import { dataUrlToBlob, getSupabase, supabaseConfigured, withTimeout } from './supabase';

export type SubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface NewPhotoSubmission {
  /** Normalized JPEG data URL (<= 1280px, EXIF/GPS stripped). In the admin queue, a signed https URL. */
  photo: string;
  width: number;
  height: number;
  /** Default/studio framing for optional square puzzle crop in Admin Studio. */
  focusX: number;
  focusY: number;
  zoom: number;
  title: string;
  /** Two-letter Midwest state code where the photo was taken (defaults to 'IA'). */
  stateCode?: string;
  county: string;
  town: string;
  story: string;
  /** Full name of the person who took the photo (provenance record for admin review). */
  photographer?: string;
  /** Name the player typed for public photo credit on the postcard. */
  credit: string;
  /** Optional season/month label when the photo was captured, e.g. 'Fall 2026'. */
  capturedSeason?: string;
  /** Opaque public author key shared across this device's submissions (never raw email/user_id). */
  authorKey?: string;
  /** Player confirmed they took the photo and grant permission to use it in the game. */
  rightsConfirmed: true;
}

export interface PhotoSubmission extends NewPhotoSubmission {
  id: string;
  createdAt: string;
  status: SubmissionStatus;
  /** True once the submission reached the remote review queue (always false in local-only mode). */
  synced: boolean;
  reviewNote?: string;
  /** Polite moderation note shown in My Postcards when status === 'rejected' ("Needs a Tweak"). */
  rejectionReason?: string;
  /** Live neighbor thanks count once published in community_photos / featured_puzzles. */
  thanksCount?: number;
  /** Level Studio tuning saved by the reviewer. */
  studio?: StudioSettings;
  /** Published asset name (public/postcards/<slug>.jpg, src/art/<slug>.json). */
  slug?: string;
  /** YYYY-MM-DD when this photo is (or was) the featured Daily Puzzle. */
  featuredOn?: string;
  /** True when published to the live Neighbor Gallery (Home Polaroid / Roadside Snapshots). */
  galleryPublished?: boolean;
}

export interface SubmissionService {
  list(): Promise<PhotoSubmission[]>;
  submit(input: NewPhotoSubmission): Promise<PhotoSubmission>;
  update(id: string, patch: Partial<Omit<PhotoSubmission, 'id'>>): Promise<PhotoSubmission>;
  remove(id: string): Promise<void>;
}

/* ---------- IndexedDB (on-device) ---------- */

const DB_NAME = `${STORAGE_PREFIX}:submissions:v1`;
export const SUBMISSIONS_STORE = 'submissions';
const STORE = SUBMISSIONS_STORE;
/** Featured Daily Puzzles saved on this device (dev/offline stand-in for Supabase; see featured.ts). */
export const FEATURED_STORE = 'featured';
/** Approved Neighbor Gallery snapshots saved on this device (dev/offline stand-in; see communityPhotos.ts). */
export const GALLERY_STORE = 'community_photos';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Photo storage is not available on this device.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 3);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(FEATURED_STORE)) db.createObjectStore(FEATURED_STORE, { keyPath: 'day' });
      if (!db.objectStoreNames.contains(GALLERY_STORE)) db.createObjectStore(GALLERY_STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open photo storage.'));
  });
}

export async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const request = run(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error ?? new Error('Photo storage failed.'));
      tx.onabort = () => reject(tx.error ?? new Error('Photo storage is full.'));
    });
  } finally {
    db.close();
  }
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
        const random = (Math.random() * 16) | 0;
        return (char === 'x' ? random : (random & 0x3) | 0x8).toString(16);
      });

export class IndexedDbSubmissionAdapter implements SubmissionService {
  async list(): Promise<PhotoSubmission[]> {
    const all = await withStore<PhotoSubmission[]>(STORE, 'readonly', (store) => store.getAll());
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async submit(input: NewPhotoSubmission): Promise<PhotoSubmission> {
    const record: PhotoSubmission = {
      ...input,
      id: newId(),
      createdAt: new Date().toISOString(),
      status: 'pending',
      synced: false,
    };
    await withStore(STORE, 'readwrite', (store) => store.put(record));
    return record;
  }

  async update(id: string, patch: Partial<Omit<PhotoSubmission, 'id'>>): Promise<PhotoSubmission> {
    const current = await withStore<PhotoSubmission | undefined>(STORE, 'readonly', (store) => store.get(id));
    if (!current) throw new Error('That submission no longer exists.');
    const next = { ...current, ...patch, id };
    await withStore(STORE, 'readwrite', (store) => store.put(next));
    return next;
  }

  async remove(id: string): Promise<void> {
    await withStore(STORE, 'readwrite', (store) => store.delete(id));
  }
}

/* ---------- Supabase: player side ---------- */

const AUTHOR_KEY_STORAGE_KEY = `${STORAGE_PREFIX}:author-key:v1`;

/**
 * Deterministic opaque public author key derived from a stable player/auth ID.
 * Uses two independent 32-bit FNV-1a hashes so raw auth.uid() / emails are never exposed publicly.
 */
export function deriveOpaqueAuthorKey(seed: string): string {
  const input = `pfi-author-v1:${seed.trim()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + ((i * 31) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const hex = `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`.slice(0, 14);
  return `nbr_${hex}`;
}

/**
 * Stable opaque public author identifier for this player (never raw user_id or email).
 * When an authenticated Supabase auth.uid() or stable player profile ID is provided, derives
 * a linked opaque key from it; otherwise falls back to a persisted anonymous localStorage key.
 */
export function getOrCreatePublicAuthorKey(stablePlayerId?: string | null): string {
  const cleanStable = (stablePlayerId ?? '').trim();
  if (cleanStable.length >= 4) {
    const linked = deriveOpaqueAuthorKey(cleanStable);
    try {
      localStorage.setItem(AUTHOR_KEY_STORAGE_KEY, linked);
    } catch {
      // Ignore storage quota / private-mode errors.
    }
    return linked;
  }
  try {
    const existing = localStorage.getItem(AUTHOR_KEY_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? `nbr_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`
        : `nbr_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36).slice(-4)}`;
    localStorage.setItem(AUTHOR_KEY_STORAGE_KEY, generated);
    return generated;
  } catch {
    return 'nbr_local_neighbor';
  }
}

/* ---------- Upload state notifications (for honest "Uploading…" / "Saved on device" UI) ---------- */

const activeUploadIds = new Set<string>();
const uploadListeners = new Set<() => void>();

function notifyUploadListeners(): void {
  for (const listener of uploadListeners) {
    try {
      listener();
    } catch {
      // Keep other subscribers running.
    }
  }
}

export function isSubmissionUploading(id: string): boolean {
  return activeUploadIds.has(id);
}

export function subscribeSubmissionUploads(listener: () => void): () => void {
  uploadListeners.add(listener);
  return () => {
    uploadListeners.delete(listener);
  };
}

export interface ServerPhotoRewardClaimResult {
  claimed: boolean;
  alreadyClaimed: boolean;
  coins: number;
  diesel: number;
  offlineFallback?: boolean;
}

/**
 * Calls server-authoritative idempotent `claim_photo_submission_rewards` RPC when online & authenticated.
 * Falls back gracefully when offline or before the migration is pushed so local players still receive their reward once.
 */
export async function claimServerPhotoReward(
  submissionId: string,
  rewardType: 'approved' | 'featured',
): Promise<ServerPhotoRewardClaimResult> {
  if (!supabaseConfigured || !submissionId) {
    return { claimed: true, alreadyClaimed: false, coins: 0, diesel: 0, offlineFallback: true };
  }
  try {
    const supabase = await getSupabase();
    const { data: sessionData } = await withTimeout(supabase.auth.getSession(), 5000);
    if (!sessionData.session?.user?.id) {
      return { claimed: true, alreadyClaimed: false, coins: 0, diesel: 0, offlineFallback: true };
    }
    const { data, error } = await withTimeout(
      supabase.rpc('claim_photo_submission_rewards', {
        p_submission_id: submissionId,
        p_reward_type: rewardType,
      }),
      8000,
    );
    if (error || !data || typeof data !== 'object') {
      return { claimed: true, alreadyClaimed: false, coins: 0, diesel: 0, offlineFallback: true };
    }
    const payload = data as {
      claimed?: boolean;
      alreadyClaimed?: boolean;
      coins?: number;
      diesel?: number;
    };
    return {
      claimed: Boolean(payload.claimed),
      alreadyClaimed: Boolean(payload.alreadyClaimed),
      coins: typeof payload.coins === 'number' ? payload.coins : 0,
      diesel: typeof payload.diesel === 'number' ? payload.diesel : 0,
    };
  } catch {
    return { claimed: true, alreadyClaimed: false, coins: 0, diesel: 0, offlineFallback: true };
  }
}

const photoPath = (id: string) => `pending/${id}.jpg`;

/**
 * Keeps the player's copy on this device and uploads each submission to the private Supabase queue.
 * Offline sends stay queued locally and are retried the next time the list is opened.
 */
export class SupabaseSubmissionAdapter implements SubmissionService {
  constructor(private readonly local = new IndexedDbSubmissionAdapter()) {}

  private async upload(record: PhotoSubmission): Promise<boolean> {
    if (activeUploadIds.has(record.id)) return false;
    activeUploadIds.add(record.id);
    notifyUploadListeners();
    try {
      const supabase = await getSupabase();
      const path = photoPath(record.id);
      const blob = dataUrlToBlob(record.photo);

      // Idempotent storage upload using stable UUID path (`pending/<id>.jpg`).
      // Attempt upsert first; if insert-only storage RLS rejects overwrite of an already-uploaded
      // object on retry, confirm with upsert:false where "already exists" proves the file is stored.
      const stored = await withTimeout(
        supabase.storage.from('submissions').upload(path, blob, { contentType: 'image/jpeg', upsert: true }),
        20000,
      );
      if (stored.error && !/exists|duplicate|already/i.test(stored.error.message)) {
        const retryNoUpsert = await withTimeout(
          supabase.storage.from('submissions').upload(path, blob, { contentType: 'image/jpeg', upsert: false }),
          20000,
        );
        if (retryNoUpsert.error && !/exists|duplicate|already/i.test(retryNoUpsert.error.message)) {
          return false;
        }
      }

      // If an authenticated Supabase session exists, link an opaque author_key to auth.uid().
      let resolvedAuthorKey = record.authorKey ?? getOrCreatePublicAuthorKey();
      try {
        const { data: sessionData } = await withTimeout(supabase.auth.getSession(), 3000);
        const uid = sessionData.session?.user?.id;
        if (uid) {
          resolvedAuthorKey = getOrCreatePublicAuthorKey(uid);
        }
      } catch {
        // Guest / offline session lookup fallback: keep local opaque author_key.
      }

      const baseRow = {
        id: record.id,
        title: record.title,
        county: record.county,
        town: record.town,
        story: record.story,
        credit: record.credit,
        rights_confirmed: true,
        photo_path: path,
        width: record.width,
        height: record.height,
        focus_x: record.focusX,
        focus_y: record.focusY,
        zoom: record.zoom,
      };
      const isDuplicateErr = (err: { code?: string; message?: string } | null | undefined) =>
        Boolean(err && (err.code === '23505' || /duplicate|unique constraint/i.test(err.message ?? '')));

      let inserted = await withTimeout(
        supabase.from('submissions').upsert(
          {
            ...baseRow,
            state_code: record.stateCode ?? 'IA',
            photographer: record.photographer ?? record.credit,
            captured_season: record.capturedSeason ?? '',
            author_key: resolvedAuthorKey,
          },
          { onConflict: 'id', ignoreDuplicates: true },
        ),
      );
      if (inserted.error && /column|schema cache/i.test(inserted.error.message)) {
        inserted = await withTimeout(
          supabase.from('submissions').upsert(
            {
              ...baseRow,
              state_code: record.stateCode ?? 'IA',
              photographer: record.photographer ?? record.credit,
            },
            { onConflict: 'id', ignoreDuplicates: true },
          ),
        );
      }
      if (inserted.error && /column|schema cache/i.test(inserted.error.message)) {
        inserted = await withTimeout(
          supabase.from('submissions').upsert(baseRow, { onConflict: 'id', ignoreDuplicates: true }),
        );
      }
      return !inserted.error || isDuplicateErr(inserted.error);
    } catch {
      return false;
    } finally {
      activeUploadIds.delete(record.id);
      notifyUploadListeners();
    }
  }

  /** Uploads anything sent offline, then pulls review status for everything already sent. */
  private async sync(items: PhotoSubmission[]): Promise<PhotoSubmission[]> {
    let changed = false;
    for (const item of items.filter((entry) => !entry.synced)) {
      if (await this.upload(item)) {
        await this.local.update(item.id, { synced: true });
        changed = true;
      } else {
        break;
      }
    }
    const sent = items.filter((entry) => entry.synced).map((entry) => entry.id);
    if (sent.length > 0) {
      try {
        const supabase = await getSupabase();
        const { data } = await withTimeout(supabase.rpc('submission_statuses', { ids: sent.slice(0, 50) }));
        for (const row of (data ?? []) as {
          id: string;
          status: SubmissionStatus;
          featured_on: string | null;
          gallery_published?: boolean | null;
          rejection_reason?: string | null;
          thanks_count?: number | null;
        }[]) {
          const item = items.find((entry) => entry.id === row.id);
          const featuredOn = row.featured_on ?? undefined;
          const galleryPublished = row.gallery_published ? true : undefined;
          const rejectionReason = (row.rejection_reason ?? '').trim() || undefined;
          const thanksCount = typeof row.thanks_count === 'number' ? Math.max(0, row.thanks_count) : item?.thanksCount;
          if (
            item &&
            (item.status !== row.status ||
              item.featuredOn !== featuredOn ||
              item.galleryPublished !== galleryPublished ||
              item.rejectionReason !== rejectionReason ||
              item.thanksCount !== thanksCount)
          ) {
            await this.local.update(row.id, {
              status: row.status,
              featuredOn,
              galleryPublished,
              rejectionReason,
              thanksCount,
            });
            changed = true;
          }
        }
      } catch {
        // Offline: show the last known status.
      }
    }
    return changed ? this.local.list() : items;
  }

  async list(): Promise<PhotoSubmission[]> {
    return this.sync(await this.local.list());
  }

  async submit(input: NewPhotoSubmission): Promise<PhotoSubmission> {
    const record = await this.local.submit(input);
    if (await this.upload(record)) return this.local.update(record.id, { synced: true });
    return record;
  }

  update(id: string, patch: Partial<Omit<PhotoSubmission, 'id'>>) {
    return this.local.update(id, patch);
  }

  remove(id: string) {
    return this.local.remove(id);
  }
}

/* ---------- service selection ---------- */

let service: SubmissionService | null = null;

/** The player's submission service: Supabase when configured, otherwise this device only. */
export function submissionService(): SubmissionService {
  service ??= supabaseConfigured ? new SupabaseSubmissionAdapter() : new IndexedDbSubmissionAdapter();
  return service;
}

/** Swap the backend (e.g. a custom adapter) at startup. */
export function setSubmissionService(next: SubmissionService): void {
  service = next;
}

/** Retries any locally queued unsynced submissions and refreshes statuses (safe to call on startup / online events). */
export async function retryPendingSubmissions(): Promise<PhotoSubmission[]> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return [];
  }
  try {
    return await submissionService().list();
  } catch {
    return [];
  }
}
