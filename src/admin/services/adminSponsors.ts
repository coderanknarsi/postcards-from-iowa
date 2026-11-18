import { STORAGE_PREFIX } from '../../brand';
import {
  BLOCKED_BRAND_TERMS,
  buildDefaultDevSponsorStore,
  findSponsorshipConflicts,
  isSponsorClearedToPublish,
  notifySponsorBundleChanged,
  validateSponsorInput,
  validateSponsorLogoMeta,
  type OfferUnlockRule,
  type SponsorAdminRecord,
  type SponsorCategory,
  type SponsorDayBreakdown,
  type SponsorMonthlyReport,
  type SponsorOffer,
  type SponsorPrivateInfo,
  type SponsorPublic,
  type SponsorSurfaceBreakdown,
  type SponsorshipCreative,
  type SponsorshipFlight,
  type SponsorshipPlacement,
  type SponsorshipStatus,
} from '../../sponsors';
import { withTimeout } from '../../supabase';
import { chicagoPeriodKey, type LeaderboardPeriod } from '../../xp';
import { getAdminSupabase, isAdminDevSandboxActive } from '../supabaseAdmin';
import { recordSandboxAudit } from './adminAudit';

export interface CouponBatchValidation {
  acceptedCodes: string[];
  duplicateCodes: string[];
  rejectedCodes: Array<{ raw: string; reason: string }>;
}

const VALID_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{1,62}[A-Za-z0-9]$/;

/**
 * Strictly validates pasted coupon code batches (newline, comma, or semicolon separated).
 * Never silently discards malformed or duplicate codes: returns exact accepted, duplicate,
 * and rejected lists so the admin UI can show clear feedback before saving.
 */
export function parseAndValidateCouponCodes(raw: string): CouponBatchValidation {
  const acceptedCodes: string[] = [];
  const duplicateCodes: string[] = [];
  const rejectedCodes: Array<{ raw: string; reason: string }> = [];
  const seenUpper = new Set<string>();

  const tokens = raw
    .split(/[\r\n,;]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  for (const token of tokens) {
    if (token.length < 3) {
      rejectedCodes.push({ raw: token, reason: 'Too short (minimum 3 characters).' });
      continue;
    }
    if (token.length > 64) {
      rejectedCodes.push({ raw: token, reason: 'Too long (maximum 64 characters).' });
      continue;
    }
    if (!VALID_CODE_PATTERN.test(token)) {
      rejectedCodes.push({
        raw: token,
        reason: 'Use letters, numbers, dashes, dots, or underscores only (no spaces or quotes).',
      });
      continue;
    }
    const upper = token.toUpperCase();
    if (seenUpper.has(upper)) {
      duplicateCodes.push(upper);
      continue;
    }
    seenUpper.add(upper);
    acceptedCodes.push(upper);
  }

  return { acceptedCodes, duplicateCodes, rejectedCodes };
}

/** Verifies raster image dimensions in browser before uploading a sponsor logo. */
export async function validateSponsorLogoDimensions(
  dataUrl: string,
): Promise<{ ok: true; width: number; height: number } | { ok: false; reason: string }> {
  if (typeof Image === 'undefined') {
    return { ok: true, width: 256, height: 256 };
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth < 32 || img.naturalHeight < 32) {
        resolve({ ok: false, reason: 'Logo image must be at least 32×32 pixels.' });
      } else if (img.naturalWidth > 2048 || img.naturalHeight > 2048) {
        resolve({ ok: false, reason: 'Logo image dimensions cannot exceed 2048×2048 pixels.' });
      } else {
        resolve({ ok: true, width: img.naturalWidth, height: img.naturalHeight });
      }
    };
    img.onerror = () => resolve({ ok: false, reason: 'Could not decode PNG/WebP logo image.' });
    img.src = dataUrl;
  });
}

const DEV_SPONSORS_KEY = `${STORAGE_PREFIX}:sponsors-dev:v1`;

type SandboxSponsorStore = ReturnType<typeof buildDefaultDevSponsorStore>;

function readSandboxSponsorStore(): SandboxSponsorStore {
  if (typeof localStorage === 'undefined') return buildDefaultDevSponsorStore();
  try {
    const raw = localStorage.getItem(DEV_SPONSORS_KEY);
    if (!raw) {
      const seeded = buildDefaultDevSponsorStore();
      localStorage.setItem(DEV_SPONSORS_KEY, JSON.stringify(seeded));
      return seeded;
    }
    return JSON.parse(raw) as SandboxSponsorStore;
  } catch {
    return buildDefaultDevSponsorStore();
  }
}

function writeSandboxSponsorStore(store: SandboxSponsorStore): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(DEV_SPONSORS_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota issues.
  }
}

export async function listAdminSponsors(): Promise<SponsorAdminRecord[]> {
  if (isAdminDevSandboxActive()) {
    return readSandboxSponsorStore().sponsors;
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb.from('sponsors').select('*, sponsor_private(*)').order('name', { ascending: true }),
  );
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((row) => {
    const privRaw = Array.isArray(row.sponsor_private)
      ? (row.sponsor_private[0] as Record<string, unknown> | undefined)
      : (row.sponsor_private as Record<string, unknown> | undefined);
    const id = String(row.id);
    return {
      id,
      name: String(row.name),
      tagline: String(row.tagline ?? ''),
      logoUrl: row.logo_url ? String(row.logo_url) : undefined,
      websiteUrl: row.website_url ? String(row.website_url) : undefined,
      category: (row.category as SponsorCategory) ?? 'food_dining',
      brandColor: String(row.brand_color ?? '#b85a1a'),
      homeTown: String(row.home_town ?? ''),
      homeCounty: String(row.home_county ?? ''),
      logoApprovedAt: row.logo_approved_at ? String(row.logo_approved_at) : null,
      active: Boolean(row.active),
      privateInfo: {
        sponsorId: id,
        contactName: String(privRaw?.contact_name ?? ''),
        contactEmail: String(privRaw?.contact_email ?? ''),
        contactPhone: String(privRaw?.contact_phone ?? ''),
        agreementSignedOn: privRaw?.agreement_signed_on ? String(privRaw.agreement_signed_on) : null,
        brandPermissionGranted: Boolean(privRaw?.brand_permission_granted),
        prizeDeliveryNote: String(privRaw?.prize_delivery_note ?? ''),
        internalNotes: String(privRaw?.internal_notes ?? ''),
      },
    };
  });
}

export async function saveAdminSponsor(
  sponsor: Omit<SponsorPublic, 'id'> & { id?: string },
  privateInfo: Omit<SponsorPrivateInfo, 'sponsorId'>,
): Promise<SponsorAdminRecord> {
  const check = validateSponsorInput({
    name: sponsor.name,
    tagline: sponsor.tagline,
    category: sponsor.category,
    websiteUrl: sponsor.websiteUrl,
    brandColor: sponsor.brandColor,
  });
  if (!check.ok) throw new Error(check.reason);

  if (isAdminDevSandboxActive()) {
    const store = readSandboxSponsorStore();
    const id = sponsor.id ?? `sp-${Date.now()}`;
    const saved: SponsorAdminRecord = {
      ...sponsor,
      id,
      name: sponsor.name.trim(),
      tagline: sponsor.tagline.trim(),
      websiteUrl: sponsor.websiteUrl?.trim() || undefined,
      homeTown: sponsor.homeTown.trim(),
      homeCounty: sponsor.homeCounty.trim(),
      privateInfo: { ...privateInfo, sponsorId: id },
    };
    const idx = store.sponsors.findIndex((s) => s.id === id);
    if (idx >= 0) store.sponsors[idx] = saved;
    else store.sponsors.unshift(saved);
    store.flights = store.flights.map((f) =>
      f.sponsorId === id
        ? {
            ...f,
            sponsorName: saved.name,
            sponsorTagline: saved.tagline,
            sponsorLogoUrl: saved.logoUrl,
            sponsorUrl: saved.websiteUrl,
            category: saved.category,
            brandColor: saved.brandColor,
            homeTown: saved.homeTown,
            homeCounty: saved.homeCounty,
          }
        : f,
    );
    writeSandboxSponsorStore(store);
    recordSandboxAudit(idx >= 0 ? 'sponsor.update' : 'sponsor.create', 'sponsor', id, {
      category: saved.category,
      active: saved.active,
      brandPermissionGranted: saved.privateInfo.brandPermissionGranted,
    });
    notifySponsorBundleChanged();
    return saved;
  }

  const sb = getAdminSupabase();
  const payload = {
    ...(sponsor.id ? { id: sponsor.id } : {}),
    name: sponsor.name.trim(),
    tagline: sponsor.tagline.trim(),
    logo_url: sponsor.logoUrl || null,
    website_url: sponsor.websiteUrl?.trim() || null,
    category: sponsor.category,
    brand_color: sponsor.brandColor,
    home_town: sponsor.homeTown.trim(),
    home_county: sponsor.homeCounty.trim(),
    logo_approved_at: sponsor.logoApprovedAt ?? null,
    active: sponsor.active,
  };
  const { data, error } = await withTimeout(sb.from('sponsors').upsert(payload).select('*').single());
  if (error || !data) throw new Error(error?.message ?? 'Could not save sponsor.');
  const row = data as Record<string, unknown>;
  const id = String(row.id);

  const { error: privErr } = await withTimeout(
    sb.from('sponsor_private').upsert({
      sponsor_id: id,
      contact_name: privateInfo.contactName.trim(),
      contact_email: privateInfo.contactEmail.trim(),
      contact_phone: privateInfo.contactPhone.trim(),
      agreement_signed_on: privateInfo.agreementSignedOn || null,
      brand_permission_granted: privateInfo.brandPermissionGranted,
      prize_delivery_note: privateInfo.prizeDeliveryNote.trim(),
      internal_notes: privateInfo.internalNotes.trim(),
      updated_at: new Date().toISOString(),
    }),
  );
  if (privErr) throw new Error(privErr.message);

  notifySponsorBundleChanged();
  return {
    ...sponsor,
    id,
    privateInfo: { ...privateInfo, sponsorId: id },
  };
}

export async function uploadAdminSponsorLogo(
  sponsorId: string,
  file: { name: string; type: string; size: number; dataUrl: string },
): Promise<string> {
  const validMeta = validateSponsorLogoMeta({ mimeType: file.type, sizeBytes: file.size });
  if (!validMeta.ok) throw new Error(validMeta.reason);
  const validDims = await validateSponsorLogoDimensions(file.dataUrl);
  if (!validDims.ok) throw new Error(validDims.reason);

  if (isAdminDevSandboxActive()) {
    const store = readSandboxSponsorStore();
    const target = store.sponsors.find((s) => s.id === sponsorId);
    if (!target) throw new Error('Save the sponsor record before uploading a logo.');
    target.logoUrl = file.dataUrl;
    target.logoApprovedAt = new Date().toISOString();
    store.flights = store.flights.map((f) =>
      f.sponsorId === sponsorId ? { ...f, sponsorLogoUrl: file.dataUrl } : f,
    );
    writeSandboxSponsorStore(store);
    recordSandboxAudit('sponsor.logo_upload', 'sponsor', sponsorId, { mimeType: file.type, size: file.size });
    notifySponsorBundleChanged();
    return file.dataUrl;
  }

  const sb = getAdminSupabase();
  const ext = file.type.toLowerCase() === 'image/webp' ? 'webp' : 'png';
  const path = `${sponsorId}-${Date.now()}.${ext}`;
  const res = await fetch(file.dataUrl);
  const blob = await res.blob();
  const up = await withTimeout(
    sb.storage.from('sponsors').upload(path, blob, { contentType: file.type, upsert: true }),
    15_000,
  );
  if (up.error) throw new Error(up.error.message);
  const publicUrl = sb.storage.from('sponsors').getPublicUrl(path).data.publicUrl;
  const { error } = await withTimeout(
    sb
      .from('sponsors')
      .update({ logo_url: publicUrl, logo_approved_at: new Date().toISOString() })
      .eq('id', sponsorId),
  );
  if (error) {
    await sb.storage.from('sponsors').remove([path]).catch(() => undefined);
    throw new Error(error.message);
  }
  notifySponsorBundleChanged();
  return publicUrl;
}

export async function listAdminFlights(): Promise<SponsorshipFlight[]> {
  if (isAdminDevSandboxActive()) {
    return readSandboxSponsorStore().flights;
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb.from('sponsorships').select('*, sponsors(*)').order('starts_on', { ascending: false }),
  );
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((row) => {
    const sp = (row.sponsors ?? {}) as Record<string, unknown>;
    return {
      id: String(row.id),
      sponsorId: String(row.sponsor_id),
      sponsorName: String(sp.name ?? 'Iowa Sponsor'),
      sponsorTagline: String(sp.tagline ?? ''),
      sponsorLogoUrl: sp.logo_url ? String(sp.logo_url) : undefined,
      sponsorUrl: sp.website_url ? String(sp.website_url) : undefined,
      category: (sp.category as SponsorCategory) ?? 'food_dining',
      brandColor: String(sp.brand_color ?? '#b85a1a'),
      homeTown: String(sp.home_town ?? ''),
      homeCounty: String(sp.home_county ?? ''),
      placement: row.placement as SponsorshipPlacement,
      periodKind: (row.period_kind as LeaderboardPeriod | null) ?? null,
      periodKey: row.period_key ? String(row.period_key) : null,
      county: row.county ? String(row.county) : null,
      startsOn: String(row.starts_on),
      endsOn: String(row.ends_on),
      status: (row.status as SponsorshipStatus) ?? 'draft',
      creative: (row.creative as SponsorshipCreative) ?? {},
    };
  });
}

export async function saveAdminFlight(
  input: Omit<
    SponsorshipFlight,
    | 'id'
    | 'sponsorName'
    | 'sponsorTagline'
    | 'sponsorLogoUrl'
    | 'sponsorUrl'
    | 'category'
    | 'brandColor'
    | 'homeTown'
    | 'homeCounty'
  > & { id?: string },
): Promise<SponsorshipFlight> {
  if (input.endsOn < input.startsOn) {
    throw new Error('End date must be on or after start date.');
  }

  if (isAdminDevSandboxActive()) {
    const store = readSandboxSponsorStore();
    const sponsor = store.sponsors.find((s) => s.id === input.sponsorId);
    if (!sponsor) throw new Error('Select a valid sponsor.');
    const id = input.id ?? `fl-${Date.now()}`;
    if (
      (input.status === 'approved' || input.status === 'live') &&
      !isSponsorClearedToPublish(sponsor, sponsor.privateInfo)
    ) {
      throw new Error(
        'Cannot mark approved/live until signed agreement date, brand-use permission, and logo approval (if a logo is set) are checked on this sponsor.',
      );
    }
    const conflicts = findSponsorshipConflicts({ ...input, id }, store.flights);
    if (conflicts.length > 0) {
      const first = conflicts[0];
      throw new Error(
        `Exclusivity conflict with ${first.sponsorName} (${first.placement}${first.county ? ` · ${first.county}` : ''}, ${first.startsOn} to ${first.endsOn}).`,
      );
    }
    const saved: SponsorshipFlight = {
      ...input,
      id,
      sponsorName: sponsor.name,
      sponsorTagline: sponsor.tagline,
      sponsorLogoUrl: sponsor.logoUrl,
      sponsorUrl: sponsor.websiteUrl,
      category: sponsor.category,
      brandColor: sponsor.brandColor,
      homeTown: sponsor.homeTown,
      homeCounty: sponsor.homeCounty,
    };
    const idx = store.flights.findIndex((f) => f.id === id);
    if (idx >= 0) store.flights[idx] = saved;
    else store.flights.unshift(saved);
    writeSandboxSponsorStore(store);
    recordSandboxAudit(idx >= 0 ? 'sponsorship.update' : 'sponsorship.create', 'sponsorship', id, {
      placement: saved.placement,
      status: saved.status,
      startsOn: saved.startsOn,
      endsOn: saved.endsOn,
    });
    notifySponsorBundleChanged();
    return saved;
  }

  const sb = getAdminSupabase();
  const payload = {
    ...(input.id ? { id: input.id } : {}),
    sponsor_id: input.sponsorId,
    placement: input.placement,
    period_kind: input.periodKind ?? null,
    period_key: input.periodKey ?? null,
    county: input.county?.trim() || null,
    starts_on: input.startsOn,
    ends_on: input.endsOn,
    status: input.status,
    creative: input.creative ?? {},
  };
  const { data, error } = await withTimeout(
    sb.from('sponsorships').upsert(payload).select('*, sponsors(*)').single(),
  );
  if (error || !data) throw new Error(error?.message ?? 'Could not save sponsorship flight.');
  notifySponsorBundleChanged();
  const all = await listAdminFlights();
  return all.find((f) => f.id === String((data as Record<string, unknown>).id))!;
}

export async function listAdminOffers(): Promise<
  Array<SponsorOffer & { totalCodes: number; claimedCount: number; redeemedCount: number; active: boolean }>
> {
  if (isAdminDevSandboxActive()) {
    const store = readSandboxSponsorStore();
    const bySponsor = new Map(store.sponsors.map((s) => [s.id, s]));
    return store.offers.map((o) => {
      const sp = bySponsor.get(o.sponsorId);
      const claimedCount = o.codes.filter((c) => Boolean(c.claimedAt)).length;
      const redeemedCount = o.codes.filter((c) => Boolean(c.redeemedAt)).length;
      return {
        id: o.id,
        sponsorId: o.sponsorId,
        sponsorshipId: o.sponsorshipId ?? null,
        sponsorName: sp?.name ?? 'Iowa Sponsor',
        sponsorTagline: sp?.tagline ?? '',
        sponsorLogoUrl: sp?.logoUrl,
        sponsorUrl: sp?.websiteUrl,
        brandColor: sp?.brandColor ?? '#b85a1a',
        title: o.title,
        summary: o.summary,
        terms: o.terms,
        unlockRule: o.unlockRule,
        unlockCounty: o.unlockCounty ?? null,
        startsOn: o.startsOn,
        endsOn: o.endsOn,
        remainingCodes: Math.max(0, o.codes.length - claimedCount),
        totalCodes: o.codes.length,
        claimedCount,
        redeemedCount,
        active: o.active,
      };
    });
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb.from('sponsor_offers').select('*, sponsors(*)').order('created_at', { ascending: false }),
  );
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Record<string, unknown>[];
  return Promise.all(
    rows.map(async (row) => {
      const sp = (row.sponsors ?? {}) as Record<string, unknown>;
      const offerId = String(row.id);
      const [{ count: totalCodes }, { count: claimedCount }, { count: redeemedCount }] = await Promise.all([
        sb.from('offer_codes').select('*', { count: 'exact', head: true }).eq('offer_id', offerId),
        sb
          .from('offer_codes')
          .select('*', { count: 'exact', head: true })
          .eq('offer_id', offerId)
          .not('claimed_by', 'is', null),
        sb
          .from('offer_codes')
          .select('*', { count: 'exact', head: true })
          .eq('offer_id', offerId)
          .not('redeemed_at', 'is', null),
      ]);
      const tot = totalCodes ?? 0;
      const clm = claimedCount ?? 0;
      return {
        id: offerId,
        sponsorId: String(row.sponsor_id),
        sponsorshipId: row.sponsorship_id ? String(row.sponsorship_id) : null,
        sponsorName: String(sp.name ?? 'Iowa Sponsor'),
        sponsorTagline: String(sp.tagline ?? ''),
        sponsorLogoUrl: sp.logo_url ? String(sp.logo_url) : undefined,
        sponsorUrl: sp.website_url ? String(sp.website_url) : undefined,
        brandColor: String(sp.brand_color ?? '#b85a1a'),
        title: String(row.title),
        summary: String(row.summary ?? ''),
        terms: String(row.terms ?? ''),
        unlockRule: (row.unlock_rule as OfferUnlockRule) ?? 'any_play',
        unlockCounty: row.unlock_county ? String(row.unlock_county) : null,
        startsOn: String(row.starts_on),
        endsOn: String(row.ends_on),
        remainingCodes: Math.max(0, tot - clm),
        totalCodes: tot,
        claimedCount: clm,
        redeemedCount: redeemedCount ?? 0,
        active: Boolean(row.active),
      };
    }),
  );
}

export async function saveAdminOfferWithCodes(input: {
  id?: string;
  sponsorId: string;
  sponsorshipId?: string | null;
  title: string;
  summary: string;
  terms: string;
  unlockRule: OfferUnlockRule;
  unlockCounty?: string | null;
  startsOn: string;
  endsOn: string;
  active?: boolean;
  codesCsv: string;
}): Promise<{ offerId: string; insertedCodes: number; skippedDuplicates: number }> {
  if (!input.sponsorId) throw new Error('Select a sponsor first.');
  if (!input.title.trim()) throw new Error('Offer title is required.');
  if (input.endsOn < input.startsOn) throw new Error('End date must be on or after start date.');
  if (BLOCKED_BRAND_TERMS.test(`${input.title} ${input.summary} ${input.terms}`)) {
    throw new Error('Offer text contains a restricted product category.');
  }
  if (input.unlockRule === 'county_complete' && !input.unlockCounty?.trim()) {
    throw new Error('Select the Iowa county required to unlock this county-completion perk.');
  }

  const validation = parseAndValidateCouponCodes(input.codesCsv);
  if (validation.rejectedCodes.length > 0) {
    const sample = validation.rejectedCodes
      .slice(0, 3)
      .map((r) => `"${r.raw}" (${r.reason})`)
      .join('; ');
    throw new Error(
      `Rejected ${validation.rejectedCodes.length} malformed coupon code(s): ${sample}. Fix or remove them before publishing.`,
    );
  }
  if (!input.id && validation.acceptedCodes.length === 0) {
    throw new Error('Paste at least one valid single-use coupon code before creating a new Neighbor Perk.');
  }

  if (isAdminDevSandboxActive()) {
    const store = readSandboxSponsorStore();
    const sponsor = store.sponsors.find((s) => s.id === input.sponsorId);
    if (!sponsor) throw new Error('Select a valid sponsor.');
    const existing = input.id ? store.offers.find((o) => o.id === input.id) : undefined;
    let insertedCodes = 0;
    let skippedDuplicates = validation.duplicateCodes.length;
    let offerId = existing?.id ?? `of-${Date.now()}`;

    if (existing) {
      existing.sponsorId = input.sponsorId;
      existing.sponsorshipId = input.sponsorshipId ?? null;
      existing.title = input.title.trim();
      existing.summary = input.summary.trim();
      existing.terms = input.terms.trim();
      existing.unlockRule = input.unlockRule;
      existing.unlockCounty = input.unlockRule === 'county_complete' ? (input.unlockCounty?.trim() ?? null) : null;
      existing.startsOn = input.startsOn;
      existing.endsOn = input.endsOn;
      existing.active = input.active ?? existing.active;
      const have = new Set(existing.codes.map((c) => c.code.toUpperCase()));
      for (const code of validation.acceptedCodes) {
        if (have.has(code.toUpperCase())) {
          skippedDuplicates += 1;
        } else {
          have.add(code.toUpperCase());
          existing.codes.push({ code });
          insertedCodes += 1;
        }
      }
    } else {
      offerId = `of-${Date.now()}`;
      insertedCodes = validation.acceptedCodes.length;
      store.offers.unshift({
        id: offerId,
        sponsorId: input.sponsorId,
        sponsorshipId: input.sponsorshipId ?? null,
        title: input.title.trim(),
        summary: input.summary.trim(),
        terms: input.terms.trim(),
        unlockRule: input.unlockRule,
        unlockCounty: input.unlockRule === 'county_complete' ? (input.unlockCounty?.trim() ?? null) : null,
        startsOn: input.startsOn,
        endsOn: input.endsOn,
        active: input.active ?? true,
        codes: validation.acceptedCodes.map((code) => ({ code })),
      });
    }
    writeSandboxSponsorStore(store);
    recordSandboxAudit(existing ? 'offer.update' : 'offer.create', 'sponsor_offer', offerId, {
      insertedCodes,
      skippedDuplicates,
      unlockRule: input.unlockRule,
    });
    notifySponsorBundleChanged();
    return { offerId, insertedCodes, skippedDuplicates };
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb
      .from('sponsor_offers')
      .upsert({
        ...(input.id ? { id: input.id } : {}),
        sponsor_id: input.sponsorId,
        sponsorship_id: input.sponsorshipId ?? null,
        title: input.title.trim(),
        summary: input.summary.trim(),
        terms: input.terms.trim(),
        unlock_rule: input.unlockRule,
        unlock_county: input.unlockRule === 'county_complete' ? (input.unlockCounty?.trim() || null) : null,
        starts_on: input.startsOn,
        ends_on: input.endsOn,
        active: input.active ?? true,
      })
      .select('id')
      .single(),
  );
  if (error || !data) throw new Error(error?.message ?? 'Could not save Neighbor Perk offer.');
  const offerId = String((data as Record<string, unknown>).id);

  let insertedCodes = 0;
  let skippedDuplicates = validation.duplicateCodes.length;
  if (validation.acceptedCodes.length > 0) {
    const { data: importRes, error: codeErr } = await withTimeout(
      sb.rpc('admin_import_offer_codes', {
        p_offer_id: offerId,
        p_codes: validation.acceptedCodes,
      }),
    );
    if (codeErr) throw new Error(codeErr.message);
    const parsedRes = (importRes ?? {}) as { insertedCount?: number; duplicateCount?: number };
    insertedCodes = Number(parsedRes.insertedCount ?? validation.acceptedCodes.length);
    skippedDuplicates += Number(parsedRes.duplicateCount ?? 0);
  }
  notifySponsorBundleChanged();
  return { offerId, insertedCodes, skippedDuplicates };
}

export async function importAdminRedeemedCodes(offerId: string, codesCsv: string): Promise<number> {
  const validation = parseAndValidateCouponCodes(codesCsv);
  if (validation.rejectedCodes.length > 0) {
    const sample = validation.rejectedCodes
      .slice(0, 3)
      .map((r) => `"${r.raw}" (${r.reason})`)
      .join('; ');
    throw new Error(`Rejected malformed redeemed code(s): ${sample}`);
  }
  if (validation.acceptedCodes.length === 0) return 0;

  if (isAdminDevSandboxActive()) {
    const store = readSandboxSponsorStore();
    const offer = store.offers.find((o) => o.id === offerId);
    if (!offer) throw new Error('Offer not found.');
    const targetUpper = new Set(validation.acceptedCodes.map((c) => c.toUpperCase()));
    const stamp = new Date().toISOString();
    let updated = 0;
    for (const c of offer.codes) {
      if (targetUpper.has(c.code.toUpperCase()) && !c.redeemedAt) {
        c.claimedAt = c.claimedAt ?? stamp;
        c.redeemedAt = stamp;
        updated += 1;
      }
    }
    writeSandboxSponsorStore(store);
    recordSandboxAudit('offer_codes.mark_redeemed', 'sponsor_offer', offerId, { updatedCount: updated });
    return updated;
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb.rpc('mark_offer_codes_redeemed', {
      p_offer_id: offerId,
      p_codes: validation.acceptedCodes,
    }),
  );
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

export async function getAdminSponsorReport(
  sponsorId: string,
  from: string,
  to: string,
): Promise<SponsorMonthlyReport> {
  if (to < from) throw new Error('Report end date must be on or after start date.');

  if (isAdminDevSandboxActive()) {
    const store = readSandboxSponsorStore();
    const sponsor = store.sponsors.find((s) => s.id === sponsorId);
    if (!sponsor) throw new Error('Sponsor not found.');
    const rows = store.stats.filter((r) => r.sponsorId === sponsorId && r.day >= from && r.day <= to);
    const impressions = rows.reduce((sum, r) => sum + r.impressions, 0);
    const taps = rows.reduce((sum, r) => sum + r.taps, 0);

    const surfMap = new Map<string, SponsorSurfaceBreakdown>();
    const dayMap = new Map<string, SponsorDayBreakdown>();
    for (const r of rows) {
      const s = surfMap.get(r.surface) ?? { surface: r.surface, impressions: 0, taps: 0, uniquePlayers: 0 };
      s.impressions += r.impressions;
      s.taps += r.taps;
      s.uniquePlayers += r.uniquePlayers;
      surfMap.set(r.surface, s);

      const d = dayMap.get(r.day) ?? { day: r.day, impressions: 0, taps: 0, uniquePlayers: 0 };
      d.impressions += r.impressions;
      d.taps += r.taps;
      d.uniquePlayers = Math.max(d.uniquePlayers, r.uniquePlayers);
      dayMap.set(r.day, d);
    }

    const byDay = Array.from(dayMap.values()).sort((a, b) => a.day.localeCompare(b.day));
    const dailyReachSum = byDay.reduce((sum, d) => sum + d.uniquePlayers, 0);
    const { privateInfo: _priv, ...publicSponsor } = sponsor;

    return {
      sponsor: publicSponsor,
      from,
      to,
      impressions,
      taps,
      ctrPct: impressions > 0 ? Number(((taps * 100) / impressions).toFixed(2)) : 0,
      dailyReachSum,
      uniquePlayers: dailyReachSum,
      bySurface: Array.from(surfMap.values()).sort((a, b) => b.impressions - a.impressions),
      byDay,
      offers: store.offers
        .filter((o) => o.sponsorId === sponsorId)
        .map((o) => ({
          id: o.id,
          title: o.title,
          totalCodes: o.codes.length,
          claimedCount: o.codes.filter((c) => Boolean(c.claimedAt)).length,
          redeemedCount: o.codes.filter((c) => Boolean(c.redeemedAt)).length,
        })),
      activeBoardPlayers: 184,
      boardPopCansEarned: 142_650,
      winners: [
        {
          periodKind: 'week',
          periodKey: chicagoPeriodKey('week'),
          prizeTitle: 'Iowa Sweet Corn & Cheese Curd Box',
          handle: 'BarnQuiltBeth',
          homeCounty: 'Madison County',
          countedXp: 2840,
          status: 'shipped',
        },
      ],
    };
  }

  const sb = getAdminSupabase();
  const { data, error } = await withTimeout(
    sb.rpc('sponsor_report', { p_sponsor_id: sponsorId, p_from: from, p_to: to }),
  );
  if (error || !data) throw new Error(error?.message ?? 'Could not build sponsor report.');
  const raw = data as Record<string, unknown>;
  const spRaw = (raw.sponsor ?? {}) as Record<string, unknown>;
  const sponsor: SponsorPublic = {
    id: String(spRaw.id ?? sponsorId),
    name: String(spRaw.name ?? 'Iowa Sponsor'),
    tagline: String(spRaw.tagline ?? ''),
    logoUrl: spRaw.logoUrl ? String(spRaw.logoUrl) : spRaw.logo_url ? String(spRaw.logo_url) : undefined,
    websiteUrl: spRaw.websiteUrl
      ? String(spRaw.websiteUrl)
      : spRaw.website_url
        ? String(spRaw.website_url)
        : undefined,
    category: (spRaw.category as SponsorCategory) ?? 'food_dining',
    brandColor: String(spRaw.brandColor ?? spRaw.brand_color ?? '#b85a1a'),
    homeTown: String(spRaw.homeTown ?? spRaw.home_town ?? ''),
    homeCounty: String(spRaw.homeCounty ?? spRaw.home_county ?? ''),
    logoApprovedAt: (spRaw.logoApprovedAt ?? spRaw.logo_approved_at ?? null) as string | null,
    active: Boolean(spRaw.active ?? true),
  };
  const dailyReachSum = Number(raw.dailyReachSum ?? raw.uniquePlayers ?? 0);
  return {
    sponsor,
    from: String(raw.from ?? from),
    to: String(raw.to ?? to),
    impressions: Number(raw.impressions ?? 0),
    taps: Number(raw.taps ?? 0),
    ctrPct: Number(raw.ctrPct ?? 0),
    dailyReachSum,
    uniquePlayers: dailyReachSum,
    bySurface: Array.isArray(raw.bySurface) ? (raw.bySurface as SponsorSurfaceBreakdown[]) : [],
    byDay: Array.isArray(raw.byDay) ? (raw.byDay as SponsorDayBreakdown[]) : [],
    offers: Array.isArray(raw.offers) ? (raw.offers as SponsorMonthlyReport['offers']) : [],
    activeBoardPlayers: Number(raw.activeBoardPlayers ?? 0),
    boardPopCansEarned: Number(raw.boardPopCansEarned ?? 0),
    winners: Array.isArray(raw.winners) ? (raw.winners as SponsorMonthlyReport['winners']) : [],
  };
}

export {
  listAdminSponsors as adminListSponsors,
  saveAdminSponsor as adminSaveSponsor,
  uploadAdminSponsorLogo as adminUploadSponsorLogo,
  listAdminFlights as adminListFlights,
  saveAdminFlight as adminSaveFlight,
  listAdminOffers as adminListOffers,
  saveAdminOfferWithCodes as adminSaveOfferWithCodes,
  importAdminRedeemedCodes as adminImportRedeemedCodes,
  getAdminSponsorReport as adminGetSponsorReport,
};
