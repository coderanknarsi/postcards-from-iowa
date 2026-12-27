import {
  formatCommunityCountyLabel,
  type CommunityPhoto,
} from '../../communityPhotos';
import { weekKeyForDate, type ScheduleInput, type FeaturedPuzzle } from '../../featured';
import type { ArtFile } from '../../levels';
import type { AiBoardShape, AiOutlineStyle, StudioSettings } from '../../photoToLevel';
import { OFFICIAL_PHOTO_LABEL, sanitizePostcardCounty } from '../../postcardAttribution';
import {
  FEATURED_STORE,
  GALLERY_STORE,
  SUBMISSIONS_STORE,
  withStore,
  type NewPhotoSubmission,
  type PhotoSubmission,
  type SubmissionStatus,
} from '../../submissions';
import { dataUrlToBlob, withTimeout } from '../../supabase';
import { getAdminSupabase, isAdminDevSandboxActive } from '../supabaseAdmin';
import { recordSandboxAudit } from './adminAudit';

interface SubmissionRow {
  id: string;
  created_at: string;
  status: SubmissionStatus;
  title: string;
  state_code?: string | null;
  county: string;
  town: string;
  story: string;
  photographer?: string | null;
  credit: string;
  photo_path: string;
  width: number;
  height: number;
  focus_x: number;
  focus_y: number;
  zoom: number;
  review_note: string | null;
  rejection_reason?: string | null;
  captured_season?: string | null;
  author_key?: string | null;
  studio: StudioSettings | null;
  slug: string | null;
  featured_on: string | null;
}

interface FeaturedRow {
  day: string;
  title: string;
  town: string;
  county: string;
  story: string;
  credit: string;
  art: ArtFile;
  settings: StudioSettings;
  seed: number;
  photo_path: string;
  submission_id: string | null;
  captured_season?: string | null;
  author_key?: string | null;
  sponsor_id?: string | null;
  sponsorship_id?: string | null;
  sponsor_name?: string | null;
  sponsor_tagline?: string | null;
  sponsor_url?: string | null;
  sponsor_logo_url?: string | null;
}

interface CommunityPhotoRow {
  id: string;
  submission_id: string | null;
  title: string;
  town: string;
  county: string;
  story: string;
  credit: string;
  photo_path: string;
  width: number;
  height: number;
  show_on_home: boolean;
  show_between_levels: boolean;
  active: boolean;
  published_at: string;
}

export interface PublishCommunityPhotoInput {
  id?: string;
  submissionId?: string;
  title: string;
  town: string;
  county: string;
  story: string;
  credit: string;
  /** Normalized JPEG data URL to upload into the public `featured` bucket (`gallery/<id>.jpg`). */
  photoData: string;
  width: number;
  height: number;
  showOnHome: boolean;
  showBetweenLevels: boolean;
}

const newUuid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
        const random = (Math.random() * 16) | 0;
        return (char === 'x' ? random : (random & 0x3) | 0x8).toString(16);
      });

export async function listAdminSubmissions(): Promise<PhotoSubmission[]> {
  if (isAdminDevSandboxActive()) {
    const all = await withStore<PhotoSubmission[]>(SUBMISSIONS_STORE, 'readonly', (store) => store.getAll());
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb.from('submissions').select('*').order('created_at', { ascending: false }).limit(250),
  );
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as SubmissionRow[];
  const signed = rows.length
    ? await sb.storage.from('submissions').createSignedUrls(
        rows.map((r) => r.photo_path),
        60 * 60,
      )
    : { data: [] };
  const urls = new Map((signed.data ?? []).map((entry) => [entry.path, entry.signedUrl]));
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    status: row.status,
    synced: true,
    photo: urls.get(row.photo_path) ?? '',
    width: row.width,
    height: row.height,
    focusX: row.focus_x,
    focusY: row.focus_y,
    zoom: row.zoom,
    title: row.title,
    stateCode: row.state_code ?? 'IA',
    county: row.county,
    town: row.town,
    story: row.story,
    photographer: row.photographer || row.credit,
    credit: row.credit,
    rightsConfirmed: true,
    reviewNote: row.review_note ?? undefined,
    rejectionReason: row.rejection_reason ?? undefined,
    capturedSeason: (row.captured_season ?? '').trim() || undefined,
    authorKey: (row.author_key ?? '').trim() || undefined,
    studio: row.studio ?? undefined,
    slug: row.slug ?? undefined,
    featuredOn: row.featured_on ?? undefined,
  }));
}

export async function submitAdminStudioPhoto(input: NewPhotoSubmission): Promise<PhotoSubmission> {
  const id = newUuid();
  if (isAdminDevSandboxActive()) {
    const record: PhotoSubmission = {
      ...input,
      id,
      createdAt: new Date().toISOString(),
      status: 'pending',
      synced: false,
    };
    await withStore(SUBMISSIONS_STORE, 'readwrite', (store) => store.put(record));
    recordSandboxAudit('submission.studio_import', 'submission', id, { county: input.county });
    return record;
  }

  const sb = getAdminSupabase();
  const path = `pending/${id}.jpg`;
  const stored = await withTimeout(
    sb.storage.from('submissions').upload(path, dataUrlToBlob(input.photo), { contentType: 'image/jpeg' }),
    20_000,
  );
  if (stored.error) throw new Error(stored.error.message);
  const { error } = await withTimeout(
    sb.from('submissions').insert({
      id,
      title: input.title.length >= 3 ? input.title : 'Iowa photo',
      county: sanitizePostcardCounty(input.county, 'Iowa'),
      town: input.town,
      story: input.story,
      credit: input.credit?.trim() || OFFICIAL_PHOTO_LABEL,
      rights_confirmed: true,
      photo_path: path,
      width: input.width,
      height: input.height,
      focus_x: input.focusX,
      focus_y: input.focusY,
      zoom: input.zoom,
    }),
  );
  if (error) {
    await sb.storage.from('submissions').remove([path]).catch(() => undefined);
    throw new Error(error.message);
  }
  const all = await listAdminSubmissions();
  const created = all.find((item) => item.id === id);
  if (!created) throw new Error('The photo was uploaded but could not be read back.');
  return created;
}

export async function updateAdminSubmission(
  id: string,
  patch: Partial<Omit<PhotoSubmission, 'id'>>,
): Promise<PhotoSubmission> {
  if (isAdminDevSandboxActive()) {
    const existing = await withStore<PhotoSubmission | undefined>(SUBMISSIONS_STORE, 'readonly', (store) =>
      store.get(id),
    );
    if (!existing) throw new Error('That submission no longer exists.');
    const next: PhotoSubmission = { ...existing, ...patch, id };
    await withStore(SUBMISSIONS_STORE, 'readwrite', (store) => store.put(next));
    recordSandboxAudit('submission.update', 'submission', id, {
      status: next.status,
      county: next.county,
    });
    return next;
  }

  const sb = getAdminSupabase();
  const columns: Record<string, unknown> = {};
  if (patch.status !== undefined) columns.status = patch.status;
  if (patch.reviewNote !== undefined) columns.review_note = patch.reviewNote;
  if (patch.rejectionReason !== undefined) columns.rejection_reason = patch.rejectionReason || null;
  if (patch.capturedSeason !== undefined) columns.captured_season = patch.capturedSeason;
  if (patch.studio !== undefined) columns.studio = patch.studio;
  if (patch.slug !== undefined) columns.slug = patch.slug;
  if (patch.title !== undefined) columns.title = patch.title;
  if (patch.county !== undefined) columns.county = patch.county;
  if (patch.town !== undefined) columns.town = patch.town;
  if (patch.story !== undefined) columns.story = patch.story;
  if (patch.credit !== undefined) columns.credit = patch.credit;
  if (patch.featuredOn !== undefined) columns.featured_on = patch.featuredOn || null;
  let res = await withTimeout(sb.from('submissions').update(columns).eq('id', id));
  if (res.error && /column|schema cache/i.test(res.error.message)) {
    const fallback = { ...columns };
    delete fallback.rejection_reason;
    delete fallback.captured_season;
    res = await withTimeout(sb.from('submissions').update(fallback).eq('id', id));
  }
  if (res.error) throw new Error(res.error.message);
  const all = await listAdminSubmissions();
  const updated = all.find((item) => item.id === id);
  if (!updated) throw new Error('That submission no longer exists.');
  return updated;
}

export async function reviewAdminSubmission(id: string, status: SubmissionStatus): Promise<PhotoSubmission> {
  return updateAdminSubmission(id, { status });
}

export async function deleteAdminSubmission(id: string): Promise<void> {
  if (isAdminDevSandboxActive()) {
    await withStore(SUBMISSIONS_STORE, 'readwrite', (store) => store.delete(id));
    recordSandboxAudit('submission.delete', 'submission', id, {});
    return;
  }

  const sb = getAdminSupabase();
  const { data } = await withTimeout(sb.from('submissions').select('photo_path').eq('id', id).maybeSingle());
  const photoPath = (data as { photo_path?: string } | null)?.photo_path;
  if (photoPath) {
    await sb.storage.from('submissions').remove([photoPath]);
  }
  const { error } = await withTimeout(sb.from('submissions').delete().eq('id', id));
  if (error) throw new Error(error.message);
}

export async function listScheduledFeaturedDays(fromDay: string): Promise<string[]> {
  if (isAdminDevSandboxActive()) {
    const all = await withStore<FeaturedPuzzle[]>(FEATURED_STORE, 'readonly', (store) => store.getAll());
    return all
      .map((item) => item.day)
      .filter((day) => day >= fromDay)
      .sort();
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb.from('featured_puzzles').select('day').gte('day', fromDay).order('day', { ascending: true }),
  );
  if (error) throw new Error(error.message);
  return ((data ?? []) as { day: string }[]).map((row) => row.day);
}

export async function listScheduledFeaturedPuzzles(fromDay?: string): Promise<FeaturedPuzzle[]> {
  if (isAdminDevSandboxActive()) {
    const all = await withStore<FeaturedPuzzle[]>(FEATURED_STORE, 'readonly', (store) => store.getAll());
    return all
      .filter((item) => (!fromDay ? true : item.day >= fromDay))
      .sort((a, b) => a.day.localeCompare(b.day));
  }

  const sb = getAdminSupabase();
  let query = sb.from('featured_puzzles').select('*').order('day', { ascending: true }).limit(120);
  if (fromDay) query = query.gte('day', fromDay);
  const { data, error } = await withTimeout(query);
  if (error) throw new Error(error.message);
  return ((data ?? []) as FeaturedRow[]).map((row) => ({
    day: row.day,
    title: row.title,
    town: row.town,
    county: row.county,
    story: row.story,
    credit: row.credit,
    art: row.art,
    settings: row.settings,
    seed: row.seed,
    photo: sb.storage.from('featured').getPublicUrl(row.photo_path).data.publicUrl,
    submissionId: row.submission_id ?? undefined,
    capturedSeason: (row.captured_season ?? '').trim() || undefined,
    authorKey: (row.author_key ?? '').trim() || undefined,
    sponsorId: row.sponsor_id ?? undefined,
    sponsorshipId: row.sponsorship_id ?? undefined,
    sponsorName: row.sponsor_name ?? undefined,
    sponsorTagline: row.sponsor_tagline ?? undefined,
    sponsorUrl: row.sponsor_url ?? undefined,
    sponsorLogoUrl: row.sponsor_logo_url ?? undefined,
  }));
}

export async function scheduleAdminFeaturedPuzzle({ photoData, ...puzzle }: ScheduleInput): Promise<FeaturedPuzzle> {
  const normalizedDay = weekKeyForDate(puzzle.day);
  const normalizedPuzzle = { ...puzzle, day: normalizedDay };
  if (isAdminDevSandboxActive()) {
    const saved: FeaturedPuzzle = { ...normalizedPuzzle, photo: photoData };
    await withStore(FEATURED_STORE, 'readwrite', (store) => store.put(saved));
    if (normalizedPuzzle.submissionId) {
      await updateAdminSubmission(normalizedPuzzle.submissionId, {
        status: 'approved',
        featuredOn: normalizedDay,
      });
    }
    recordSandboxAudit('featured_puzzle.schedule', 'featured_puzzle', normalizedDay, {
      county: normalizedPuzzle.county,
      sponsored: Boolean(normalizedPuzzle.sponsorId || normalizedPuzzle.sponsorshipId),
    });
    return saved;
  }

  const sb = getAdminSupabase();
  const path = `${normalizedDay}-${Math.random().toString(36).slice(2, 10)}.jpg`;
  const upload = await sb.storage
    .from('featured')
    .upload(path, dataUrlToBlob(photoData), { contentType: 'image/jpeg' });
  if (upload.error) throw new Error(upload.error.message);

  try {
    const { data, error } = await withTimeout(
      sb.rpc('admin_schedule_featured_puzzle', {
        p_day: normalizedDay,
        p_title: normalizedPuzzle.title,
        p_town: normalizedPuzzle.town,
        p_county: normalizedPuzzle.county,
        p_story: normalizedPuzzle.story,
        p_credit: normalizedPuzzle.credit,
        p_art: normalizedPuzzle.art,
        p_settings: normalizedPuzzle.settings,
        p_seed: normalizedPuzzle.seed,
        p_photo_path: path,
        p_submission_id: normalizedPuzzle.submissionId ?? null,
        p_studio: normalizedPuzzle.settings,
        p_slug: null,
        p_sponsor_id: normalizedPuzzle.sponsorId ?? null,
        p_sponsor_story_blurb: normalizedPuzzle.story || null,
      }),
    );
    if (error) throw new Error(error.message);
    const result = (data ?? {}) as { previousPhotoPath?: string | null; sponsorshipId?: string | null };
    if (result.previousPhotoPath && result.previousPhotoPath !== path) {
      await sb.storage.from('featured').remove([result.previousPhotoPath]).catch(() => undefined);
    }
    return {
      ...normalizedPuzzle,
      sponsorshipId: result.sponsorshipId ?? normalizedPuzzle.sponsorshipId,
      photo: sb.storage.from('featured').getPublicUrl(path).data.publicUrl,
    };
  } catch (err) {
    // Clean up newly uploaded blob so failed RPC transactions never leave orphaned objects.
    await sb.storage.from('featured').remove([path]).catch(() => undefined);
    throw err;
  }
}

export async function unscheduleAdminFeaturedPuzzle(day: string): Promise<void> {
  if (isAdminDevSandboxActive()) {
    await withStore(FEATURED_STORE, 'readwrite', (store) => store.delete(day));
    recordSandboxAudit('featured_puzzle.unschedule', 'featured_puzzle', day, {});
    return;
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb.rpc('admin_unschedule_featured_puzzle', { p_day: day }),
  );
  if (error) throw new Error(error.message);
  const res = (data ?? {}) as { removedPhotoPath?: string | null };
  if (res.removedPhotoPath) {
    await sb.storage.from('featured').remove([res.removedPhotoPath]).catch(() => undefined);
  }
}

export async function listAdminCommunityPhotos(): Promise<CommunityPhoto[]> {
  if (isAdminDevSandboxActive()) {
    const all = await withStore<(CommunityPhoto & { active?: boolean })[]>(
      GALLERY_STORE,
      'readonly',
      (store) => store.getAll(),
    );
    return all
      .filter((item) => item.active !== false)
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb
      .from('community_photos')
      .select('*')
      .eq('active', true)
      .order('published_at', { ascending: false })
      .limit(200),
  );
  if (error) throw new Error(error.message);
  return ((data ?? []) as CommunityPhotoRow[]).map((row) => ({
    id: row.id,
    submissionId: row.submission_id ?? undefined,
    title: row.title,
    town: row.town,
    county: formatCommunityCountyLabel(row.county),
    story: row.story,
    credit: row.credit,
    photo: sb.storage.from('featured').getPublicUrl(row.photo_path).data.publicUrl,
    width: row.width || 1080,
    height: row.height || 1080,
    showOnHome: row.show_on_home,
    showBetweenLevels: row.show_between_levels,
    publishedAt: row.published_at,
  }));
}

export async function publishAdminCommunityPhoto(
  input: PublishCommunityPhotoInput,
): Promise<CommunityPhoto> {
  const normalizedCounty = formatCommunityCountyLabel(input.county);

  if (isAdminDevSandboxActive()) {
    const existingAll = await withStore<CommunityPhoto[]>(GALLERY_STORE, 'readonly', (store) =>
      store.getAll(),
    );
    const existing = existingAll.find(
      (entry) =>
        (input.id && entry.id === input.id) ||
        (input.submissionId && entry.submissionId === input.submissionId),
    );
    const id = existing?.id ?? input.id ?? newUuid();
    const saved: CommunityPhoto = {
      id,
      submissionId: input.submissionId,
      title: input.title.trim(),
      town: input.town.trim(),
      county: normalizedCounty,
      story: input.story.trim(),
      credit: input.credit.trim(),
      photo: input.photoData,
      width: input.width || 1080,
      height: input.height || 1080,
      showOnHome: input.showOnHome,
      showBetweenLevels: input.showBetweenLevels,
      publishedAt: existing?.publishedAt ?? new Date().toISOString(),
    };
    await withStore(GALLERY_STORE, 'readwrite', (store) => store.put(saved));
    if (input.submissionId) {
      await updateAdminSubmission(input.submissionId, {
        status: 'approved',
        galleryPublished: true,
      }).catch(() => undefined);
    }
    recordSandboxAudit('community_photo.publish', 'community_photo', id, {
      submissionId: input.submissionId ?? null,
      county: normalizedCounty,
      showOnHome: input.showOnHome,
      showBetweenLevels: input.showBetweenLevels,
    });
    return saved;
  }

  const sb = getAdminSupabase();
  const baseId = input.id ?? input.submissionId ?? newUuid();
  const path = `gallery/${baseId}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const upload = await withTimeout(
    sb.storage
      .from('featured')
      .upload(path, dataUrlToBlob(input.photoData), { contentType: 'image/jpeg' }),
    20_000,
  );
  if (upload.error) throw new Error(upload.error.message);

  try {
    const { data, error } = await withTimeout(
      sb.rpc('admin_publish_community_photo', {
        p_id: input.id ?? null,
        p_submission_id: input.submissionId ?? null,
        p_title: input.title.trim(),
        p_town: input.town.trim(),
        p_county: normalizedCounty,
        p_story: input.story.trim(),
        p_credit: input.credit.trim(),
        p_photo_path: path,
        p_width: input.width || 1080,
        p_height: input.height || 1080,
        p_show_on_home: input.showOnHome,
        p_show_between_levels: input.showBetweenLevels,
        p_active: true,
      }),
    );
    if (error) throw new Error(error.message);
    const result = (data ?? {}) as { id?: string; previousPhotoPath?: string | null };
    if (result.previousPhotoPath && result.previousPhotoPath !== path) {
      await sb.storage.from('featured').remove([result.previousPhotoPath]).catch(() => undefined);
    }
    return {
      id: result.id ?? input.id ?? baseId,
      submissionId: input.submissionId,
      title: input.title.trim(),
      town: input.town.trim(),
      county: normalizedCounty,
      story: input.story.trim(),
      credit: input.credit.trim(),
      photo: sb.storage.from('featured').getPublicUrl(path).data.publicUrl,
      width: input.width || 1080,
      height: input.height || 1080,
      showOnHome: input.showOnHome,
      showBetweenLevels: input.showBetweenLevels,
      publishedAt: new Date().toISOString(),
    };
  } catch (err) {
    await sb.storage.from('featured').remove([path]).catch(() => undefined);
    throw err;
  }
}

export async function unpublishAdminCommunityPhoto(id: string): Promise<void> {
  if (isAdminDevSandboxActive()) {
    const existing = await withStore<CommunityPhoto | undefined>(
      GALLERY_STORE,
      'readonly',
      (store) => store.get(id),
    );
    await withStore(GALLERY_STORE, 'readwrite', (store) => store.delete(id));
    if (existing?.submissionId) {
      await updateAdminSubmission(existing.submissionId, {
        galleryPublished: undefined,
      }).catch(() => undefined);
    }
    recordSandboxAudit('community_photo.unpublish', 'community_photo', id, {});
    return;
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb.rpc('admin_unpublish_community_photo', { p_id: id }),
  );
  if (error) throw new Error(error.message);
  const res = (data ?? {}) as { removedPhotoPath?: string | null };
  if (res.removedPhotoPath) {
    await sb.storage.from('featured').remove([res.removedPhotoPath]).catch(() => undefined);
  }
}

export interface GenerateAiBoardInput {
  photoDataUrl: string;
  title?: string;
  town?: string;
  county?: string;
  story?: string;
  size?: number;
  tier?: string;
  shape?: 'auto' | AiBoardShape;
  outline?: 'auto' | AiOutlineStyle;
  hint?: string;
}

export interface GenerateAiBoardResult {
  photoElements: string;
  concept: string;
  shape: AiBoardShape;
  outlineStyle: AiOutlineStyle;
  targetColors: number;
  imageDataUrl: string;
}

export async function generateAdminAiLevelArt(input: GenerateAiBoardInput): Promise<GenerateAiBoardResult> {
  if (isAdminDevSandboxActive()) {
    throw new Error('AI Board generation requires a live signed-in Supabase Admin session (not local dev sandbox).');
  }
  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb.functions.invoke('generate-level-art', { body: input }),
    60_000,
  );
  if (error) {
    throw new Error(error.message || 'Could not reach generate-level-art Edge Function.');
  }
  const res = (data ?? {}) as Partial<GenerateAiBoardResult> & { error?: string };
  if (res.error) throw new Error(res.error);
  if (!res.imageDataUrl) throw new Error('AI generator returned no image.');
  return {
    photoElements: res.photoElements ?? '',
    concept: res.concept ?? 'AI Pixel Board',
    shape: res.shape ?? 'square',
    outlineStyle: res.outlineStyle ?? 'colored',
    targetColors: res.targetColors ?? 6,
    imageDataUrl: res.imageDataUrl,
  };
}

export {
  listAdminSubmissions as adminListSubmissions,
  submitAdminStudioPhoto as adminImportPhotoSubmission,
  updateAdminSubmission as adminUpdateSubmission,
  deleteAdminSubmission as adminDeleteSubmission,
  listScheduledFeaturedPuzzles as adminListScheduledFeatured,
  scheduleAdminFeaturedPuzzle as adminScheduleFeaturedPuzzle,
  unscheduleAdminFeaturedPuzzle as adminUnscheduleFeaturedPuzzle,
  listAdminCommunityPhotos as adminListCommunityPhotos,
  publishAdminCommunityPhoto as adminPublishCommunityPhoto,
  unpublishAdminCommunityPhoto as adminUnpublishCommunityPhoto,
  generateAdminAiLevelArt as adminGenerateAiLevelArt,
};
