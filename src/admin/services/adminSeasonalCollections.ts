/*
 * Admin Operations Console service for Seasonal Postcard Collections (Gameplay Project 11).
 * Supports both Supabase (`seasonal_collections` behind MFA aal2 `public.is_admin()`)
 * and Local Dev Sandbox (`SEASONAL_SANDBOX_KEY`).
 *
 * Strictly isolated under `src/admin/` — never imported by the player bundle.
 */
import {
  BUILT_IN_SEASONAL_COLLECTIONS,
  SEASONAL_SANDBOX_KEY,
  SEASONAL_THEMES,
  type SeasonalCalendarTemplate,
  type SeasonalCollection,
  type SeasonalCollectionStatus,
  type SeasonalPostcardItem,
  type SeasonalThemeId,
} from '../../seasonalCollections';
import { withTimeout } from '../../supabase';
import { getAdminSupabase, isAdminDevSandboxActive } from '../supabaseAdmin';
import { recordSandboxAudit } from './adminAudit';

const VALID_ID_RE = /^[a-z0-9][a-z0-9-]{2,79}$/;
const VALID_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function readSandboxStore(): SeasonalCollection[] {
  if (typeof localStorage === 'undefined') return [...BUILT_IN_SEASONAL_COLLECTIONS];
  try {
    const raw = JSON.parse(localStorage.getItem(SEASONAL_SANDBOX_KEY) ?? 'null');
    if (Array.isArray(raw) && raw.length > 0) {
      return raw as SeasonalCollection[];
    }
    const seeded = [...BUILT_IN_SEASONAL_COLLECTIONS];
    localStorage.setItem(SEASONAL_SANDBOX_KEY, JSON.stringify(seeded));
    return seeded;
  } catch {
    return [...BUILT_IN_SEASONAL_COLLECTIONS];
  }
}

function writeSandboxStore(list: SeasonalCollection[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SEASONAL_SANDBOX_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota issues.
  }
}

function mapAdminRow(row: Record<string, unknown>): SeasonalCollection {
  const themeCandidate = String(row.theme_id ?? 'winter_frost') as SeasonalThemeId;
  const statusCandidate = String(row.status ?? 'draft') as SeasonalCollectionStatus;
  const postcards = Array.isArray(row.postcards) ? (row.postcards as SeasonalPostcardItem[]) : [];
  return {
    id: String(row.id),
    templateSlug: String(row.template_slug ?? row.id),
    year: Number(row.year ?? 2026),
    title: String(row.title ?? 'Seasonal Collection'),
    subtitle: String(row.subtitle ?? ''),
    description: String(row.description ?? ''),
    themeId: SEASONAL_THEMES[themeCandidate] ? themeCandidate : 'winter_frost',
    startsOn: String(row.starts_on ?? '2026-01-01'),
    endsOn: String(row.ends_on ?? '2026-01-31'),
    status: ['draft', 'scheduled', 'active', 'archived'].includes(statusCandidate)
      ? statusCandidate
      : 'draft',
    stampId: String(row.stamp_id ?? `seasonal-${String(row.id)}`),
    stampTitle: String(row.stamp_title ?? String(row.title ?? 'Iowa Stamp')),
    stampSubtitle: String(row.stamp_subtitle ?? ''),
    rewardCosmeticId: row.reward_cosmetic_id ? String(row.reward_cosmetic_id) : null,
    sponsorId: row.sponsor_id ? String(row.sponsor_id) : null,
    sponsorshipId: row.sponsorship_id ? String(row.sponsorship_id) : null,
    postcards: postcards
      .map((p, idx) => ({ ...p, order: Number.isFinite(p.order) ? p.order : idx + 1 }))
      .sort((a, b) => a.order - b.order),
    metrics: {
      startsCount: Number(row.starts_count ?? 0),
      postcardClearsCount: Number(row.postcard_clears_count ?? 0),
      liveCompletionsCount: Number(row.live_completions_count ?? 0),
      archiveCompletionsCount: Number(row.archive_completions_count ?? 0),
    },
  };
}

export function validateSeasonalCollectionDraft(
  col: SeasonalCollection,
): { ok: true } | { ok: false; reason: string } {
  const id = col.id.trim().toLowerCase();
  if (!VALID_ID_RE.test(id)) {
    return {
      ok: false,
      reason: 'Yearly Collection ID must be lowercase letters, numbers, and hyphens (e.g. frozen-iowa-2027).',
    };
  }
  if (!col.title.trim() || col.title.trim().length < 2) {
    return { ok: false, reason: 'Please enter a collection title.' };
  }
  if (!VALID_DATE_RE.test(col.startsOn) || !VALID_DATE_RE.test(col.endsOn)) {
    return { ok: false, reason: 'Start and end dates must use YYYY-MM-DD (America/Chicago).' };
  }
  if (col.endsOn < col.startsOn) {
    return { ok: false, reason: 'End date must be on or after the start date.' };
  }
  if (!col.stampId.trim() || !col.stampTitle.trim()) {
    return { ok: false, reason: 'Please assign a Passport Stamp ID and title.' };
  }
  if (col.status === 'active' || col.status === 'scheduled') {
    if (col.postcards.length === 0) {
      return {
        ok: false,
        reason: 'Add at least 1 playable postcard (8–15 recommended) before scheduling or publishing.',
      };
    }
  }
  return { ok: true };
}

export function buildDraftFromCalendarTemplate(
  template: SeasonalCalendarTemplate,
  year: number,
): SeasonalCollection {
  const safeYear = Math.max(2025, Math.min(2100, Math.floor(year)));
  const id = `${template.templateSlug}-${safeYear}`;
  return {
    id,
    templateSlug: template.templateSlug,
    year: safeYear,
    title: template.defaultTitle,
    subtitle: template.defaultSubtitle,
    description: template.defaultDescription,
    themeId: template.themeId,
    startsOn: `${safeYear}-${template.defaultStartMmDd}`,
    endsOn: `${safeYear}-${template.defaultEndMmDd}`,
    status: 'draft',
    stampId: `seasonal-${id}`,
    stampTitle: template.defaultTitle,
    stampSubtitle: `${safeYear} Keepsake`,
    rewardCosmeticId: template.suggestedCosmeticId,
    sponsorId: null,
    sponsorshipId: null,
    postcards: [],
    metrics: {
      startsCount: 0,
      postcardClearsCount: 0,
      liveCompletionsCount: 0,
      archiveCompletionsCount: 0,
    },
  };
}

export async function adminListSeasonalCollections(): Promise<SeasonalCollection[]> {
  if (isAdminDevSandboxActive()) {
    return readSandboxStore().sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  }
  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb
      .from('seasonal_collections')
      .select('*')
      .order('starts_on', { ascending: false })
      .limit(120),
  );
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map(mapAdminRow);
}

export async function adminSaveSeasonalCollection(
  input: SeasonalCollection,
): Promise<SeasonalCollection> {
  const normalized: SeasonalCollection = {
    ...input,
    id: input.id.trim().toLowerCase(),
    templateSlug: (input.templateSlug || input.id).trim().toLowerCase(),
    title: input.title.trim(),
    subtitle: input.subtitle.trim(),
    description: input.description.trim(),
    stampId: input.stampId.trim(),
    stampTitle: input.stampTitle.trim(),
    stampSubtitle: input.stampSubtitle.trim(),
    postcards: input.postcards.map((p, idx) => ({ ...p, order: idx + 1 })),
  };
  const check = validateSeasonalCollectionDraft(normalized);
  if (!check.ok) throw new Error(check.reason);

  if (isAdminDevSandboxActive()) {
    const list = readSandboxStore();
    const idx = list.findIndex((c) => c.id === normalized.id);
    const merged: SeasonalCollection = {
      ...normalized,
      metrics:
        idx >= 0 && list[idx].metrics
          ? list[idx].metrics
          : normalized.metrics ?? {
              startsCount: 0,
              postcardClearsCount: 0,
              liveCompletionsCount: 0,
              archiveCompletionsCount: 0,
            },
    };
    if (idx >= 0) list[idx] = merged;
    else list.unshift(merged);
    writeSandboxStore(list);
    recordSandboxAudit('save_seasonal_collection', 'seasonal_collections', merged.id, {
      status: merged.status,
      year: merged.year,
      postcards: merged.postcards.length,
    });
    return merged;
  }

  const sb = getAdminSupabase();
  const payload = {
    id: normalized.id,
    template_slug: normalized.templateSlug,
    year: normalized.year,
    title: normalized.title,
    subtitle: normalized.subtitle,
    description: normalized.description,
    theme_id: normalized.themeId,
    starts_on: normalized.startsOn,
    ends_on: normalized.endsOn,
    status: normalized.status,
    stamp_id: normalized.stampId,
    stamp_title: normalized.stampTitle,
    stamp_subtitle: normalized.stampSubtitle,
    reward_cosmetic_id: normalized.rewardCosmeticId || null,
    sponsor_id: normalized.sponsorId || null,
    sponsorship_id: normalized.sponsorshipId || null,
    postcards: normalized.postcards,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await withTimeout(
    sb.from('seasonal_collections').upsert(payload, { onConflict: 'id' }).select('*').single(),
  );
  if (error) throw new Error(error.message);
  return mapAdminRow(data as Record<string, unknown>);
}

export async function adminDeleteSeasonalCollection(collectionId: string): Promise<void> {
  if (isAdminDevSandboxActive()) {
    const next = readSandboxStore().filter((c) => c.id !== collectionId);
    writeSandboxStore(next);
    recordSandboxAudit('delete_seasonal_collection', 'seasonal_collections', collectionId, {});
    return;
  }
  const sb = getAdminSupabase();
  const { error } = await withTimeout(
    sb.from('seasonal_collections').delete().eq('id', collectionId),
  );
  if (error) throw new Error(error.message);
}
