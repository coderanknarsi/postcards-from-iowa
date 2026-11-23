import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  CalendarPlus,
  Camera,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  ImagePlus,
  Play,
  RefreshCw,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { STORAGE_PREFIX } from '../../brand';
import {
  formatCommunityPhotoTitle,
  type CommunityPhoto,
} from '../../communityPhotos';
import { formatDay, nextOpenSunday, publicCredit, type FeaturedPuzzle } from '../../featured';
import { parSeconds, type Level, type Tier } from '../../game';
import { tuneSeed, type LevelCheck } from '../../levelCheck';
import type { ArtFile } from '../../levels';
import {
  countyLabel,
  creditLine,
  DEFAULT_STUDIO,
  loadImage,
  loadImageFile,
  makePhotoLevel,
  normalizePhoto,
  quantizePhoto,
  slugify,
  type StudioSettings,
} from '../../photoToLevel';
import { PixelPostcard } from '../../Postcard';
import { todayDateKey } from '../../progress';
import { isSponsorClearedToPublish, type SponsorAdminRecord } from '../../sponsors';
import type { PhotoSubmission, SubmissionStatus } from '../../submissions';
import { CropPreview, IOWA_COUNTIES } from '../../SubmitPhotoModal';
import { toDataUrl } from '../../supabase';
import posthog from '../../posthog';
import { AdminPlaytestModal } from '../components/AdminPlaytestModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { adminListSponsors, adminSaveFlight } from '../services/adminSponsors';
import { isAdminDevSandboxActive } from '../supabaseAdmin';
import {
  adminDeleteSubmission,
  adminImportPhotoSubmission,
  adminListCommunityPhotos,
  adminListScheduledFeatured,
  adminListSubmissions,
  adminPublishCommunityPhoto,
  adminScheduleFeaturedPuzzle,
  adminUnpublishCommunityPhoto,
  adminUnscheduleFeaturedPuzzle,
  adminUpdateSubmission,
} from '../services/adminSubmissions';

const SUBMISSION_FORMAT = `${STORAGE_PREFIX}-submission@1`;

export interface SubmissionMeta {
  title: string;
  town: string;
  county: string;
  story: string;
  credit: string;
  slug: string;
}

interface Tuned {
  draftKey: string;
  level: Level;
  check: LevelCheck;
  attempts: number;
}

const TIERS: Tier[] = ['Easy', 'Normal', 'Hard'];
const SIZES: StudioSettings['size'][] = [16, 20, 24];

const quote = (text: string) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const camel = (slug: string) =>
  slug.replace(/-([a-z0-9])/g, (_, ch: string) => ch.toUpperCase()).replace(/^[0-9]/, '_$&');

export function levelsSnippet(level: Level, meta: SubmissionMeta, settings: StudioSettings): string {
  const name = camel(meta.slug);
  return [
    `// 1. Import (top of src/levels.ts):`,
    `import ${name}Art from './art/${meta.slug}.json';`,
    ``,
    `// 2. Add to LANDMARKS:`,
    `  ${name}: {`,
    `    name: ${quote(level.name)},`,
    `    location: ${quote(level.location)},`,
    `    county: ${quote(level.county)},`,
    `    history: ${quote(level.history)},`,
    `    ...board(${name}Art, ${settings.frame}),`,
    `    photo: 'postcards/${meta.slug}.jpg',`,
    `    photoCredit: ${quote(level.photoCredit ?? '')},`,
    `    difficulty: presetForBoard(${quote(settings.tier)}, ${level.difficulty.seed}, ${settings.size}),`,
    `  },`,
    ``,
    `// 3. Add finale('${name}') to the ${level.county} chapter in CHAPTER_DEFS, then run npm run levels:verify.`,
  ].join('\n');
}

function triggerDownload(name: string, href: string) {
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function downloadJson(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  triggerDownload(name, url);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PhotosPanel({ onToast }: { onToast: (msg: string) => void }) {
  const [items, setItems] = useState<PhotoSubmission[]>([]);
  const [scheduled, setScheduled] = useState<FeaturedPuzzle[]>([]);
  const [galleryPhotos, setGalleryPhotos] = useState<CommunityPhoto[]>([]);
  const [clearedSponsors, setClearedSponsors] = useState<SponsorAdminRecord[]>([]);
  const [featureSponsorId, setFeatureSponsorId] = useState('');
  const [filter, setFilter] = useState<SubmissionStatus>('pending');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_STUDIO);
  const [meta, setMeta] = useState<SubmissionMeta>({
    title: '',
    town: '',
    county: '',
    story: '',
    credit: '',
    slug: '',
  });
  const [note, setNote] = useState('');
  const [tuned, setTuned] = useState<Tuned | null>(null);
  const [playtestLevel, setPlaytestLevel] = useState<Level | null>(null);
  const [humanVerifiedSeed, setHumanVerifiedSeed] = useState<number | null>(null);
  const [confirmUnscheduleDay, setConfirmUnscheduleDay] = useState<string | null>(null);
  const [confirmUnpublishGallery, setConfirmUnpublishGallery] = useState<CommunityPhoto | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const addRef = useRef<HTMLInputElement | null>(null);
  const today = todayDateKey();
  const [featureDay, setFeatureDay] = useState('');
  const [featureCredit, setFeatureCredit] = useState('');
  const [galleryCredit, setGalleryCredit] = useState('');
  const [galleryHome, setGalleryHome] = useState(true);
  const [galleryBetween, setGalleryBetween] = useState(true);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const takenDays = useMemo(() => scheduled.map((s: FeaturedPuzzle) => s.day), [scheduled]);
  const galleryBySubmissionId = useMemo(() => {
    const map = new Map<string, CommunityPhoto>();
    for (const gp of galleryPhotos) {
      if (gp.submissionId) map.set(gp.submissionId, gp);
    }
    return map;
  }, [galleryPhotos]);
  const linkedGallery = selected ? (galleryBySubmissionId.get(selected.id) ?? null) : null;

  const refreshAll = async () => {
    try {
      const [subs, sched, gal, sps] = await Promise.all([
        adminListSubmissions(),
        adminListScheduledFeatured(today),
        adminListCommunityPhotos().catch(() => [] as CommunityPhoto[]),
        adminListSponsors().catch(() => [] as SponsorAdminRecord[]),
      ]);
      setItems(subs);
      setScheduled(sched);
      setGalleryPhotos(gal);
      setClearedSponsors(sps.filter((s) => isSponsorClearedToPublish(s, s.privateInfo)));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load photo submissions.');
    }
  };

  useEffect(() => {
    void refreshAll();
  }, []);

  const select = (item: PhotoSubmission) => {
    const existingGallery = galleryBySubmissionId.get(item.id);
    setSelectedId(item.id);
    setSettings(item.studio ?? { ...DEFAULT_STUDIO, focusX: item.focusX, focusY: item.focusY, zoom: item.zoom });
    setMeta({
      title: item.title,
      town: item.town,
      county: item.county.replace(/ County$/, ''),
      story: item.story,
      credit: item.credit,
      slug: item.slug ?? slugify(item.title),
    });
    setNote(item.reviewNote ?? '');
    setFeatureCredit('');
    setFeatureDay(item.featuredOn ?? '');
    setGalleryCredit(existingGallery?.credit ?? '');
    setGalleryHome(existingGallery ? existingGallery.showOnHome : true);
    setGalleryBetween(existingGallery ? existingGallery.showBetweenLevels : true);
    setTuned(null);
    setHumanVerifiedSeed(null);
    setImage(null);
    void loadImage(item.photo).then(setImage).catch(() => onToast('Could not load submission image.'));
  };

  const art: ArtFile | null = useMemo(() => {
    if (!image) return null;
    try {
      return quantizePhoto(image, settings);
    } catch {
      return null;
    }
  }, [image, settings]);

  const draft: Level | null = useMemo(() => {
    if (!art || !selected) return null;
    return makePhotoLevel(art, { ...meta, photo: selected.photo }, settings);
  }, [art, selected, meta, settings]);

  const tuneKey = draft ? String(draft.difficulty.seed) : '';
  useEffect(() => {
    if (!draft || !art || !selected) return undefined;
    const timer = window.setTimeout(() => {
      const meta0 = { ...meta, photo: selected.photo };
      const result = tuneSeed((seed) => makePhotoLevel(art, meta0, settings, seed), draft.difficulty.seed);
      setTuned({ draftKey: tuneKey, level: result.level, check: result.check, attempts: result.attempts });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [tuneKey]);

  const fresh = tuned && tuned.draftKey === tuneKey ? tuned : null;
  const level: Level | null =
    fresh && art && selected
      ? makePhotoLevel(art, { ...meta, photo: selected.photo }, settings, fresh.level.difficulty.seed)
      : null;

  const saveSubmission = async (patch: Partial<PhotoSubmission>, toastMessage?: string) => {
    if (!selected) return;
    setBusy(true);
    try {
      await adminUpdateSubmission(selected.id, {
        studio: settings,
        title: meta.title,
        town: meta.town,
        county: countyLabel(meta.county),
        story: meta.story,
        credit: meta.credit,
        slug: meta.slug,
        reviewNote: note,
        ...patch,
      });
      await refreshAll();
      if (toastMessage) onToast(toastMessage);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save submission.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const normalized = normalizePhoto(await loadImageFile(file));
      const record = await adminImportPhotoSubmission({
        photo: normalized.dataUrl,
        width: normalized.width,
        height: normalized.height,
        focusX: 0.5,
        focusY: 0.5,
        zoom: 1,
        title: '',
        county: '',
        town: '',
        story: '',
        credit: '',
        rightsConfirmed: true,
      });
      setFilter('pending');
      await refreshAll();
      select(record);
      onToast('Photo imported into review queue.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add photo.');
    } finally {
      setBusy(false);
    }
  };

  const check = fresh?.check ?? null;
  const verified = Boolean(check?.solvable && check.engineOk);
  const ready = Boolean(meta.title.trim() && meta.county && meta.credit.trim() && meta.slug);

  const exportBundle = async () => {
    if (!selected || !level || !art || !verified) return;
    await saveSubmission({});
    downloadJson(
      `${meta.slug}.submission.json`,
      JSON.stringify(
        {
          format: SUBMISSION_FORMAT,
          id: selected.id,
          submittedAt: selected.createdAt,
          slug: meta.slug,
          title: level.name,
          town: level.location,
          county: level.county,
          story: level.history,
          credit: meta.credit,
          creditLine: creditLine(meta.credit),
          settings,
          art,
          photo: await toDataUrl(selected.photo),
          snippet: levelsSnippet(level, meta, settings),
        },
        null,
        2,
      ),
    );
    onToast('Bundle exported — run: node scripts/import-submission.mjs <bundle>');
  };

  const copySnippet = async () => {
    if (!level) return;
    try {
      await navigator.clipboard.writeText(levelsSnippet(level, meta, settings));
      onToast('Copied levels.ts snippet to clipboard.');
    } catch {
      onToast('Clipboard unavailable — use Export Bundle instead.');
    }
  };

  const defaultDay = nextOpenSunday(today, takenDays);
  const dayToFeature = featureDay || defaultDay;
  const creditToFeature = featureCredit.trim() || publicCredit(meta.credit, meta.town);
  const creditForGallery = galleryCredit.trim() || publicCredit(meta.credit, meta.town);
  const resolvedGalleryTitle = formatCommunityPhotoTitle(meta.title, meta.town, meta.county);
  const canPublishGallery = Boolean(
    selected &&
      selected.rightsConfirmed &&
      meta.county &&
      creditForGallery &&
      (galleryHome || galleryBetween),
  );

  const publishToNeighborGallery = async () => {
    if (!selected || !canPublishGallery) return;
    setBusy(true);
    try {
      const photoData = await toDataUrl(selected.photo);
      const cleanTitle = meta.title.trim()
        ? formatCommunityPhotoTitle(meta.title, meta.town, meta.county)
        : resolvedGalleryTitle;
      await adminPublishCommunityPhoto({
        id: linkedGallery?.id,
        submissionId: selected.id,
        title: cleanTitle,
        town: meta.town.trim(),
        county: countyLabel(meta.county),
        story: meta.story.trim(),
        credit: creditForGallery,
        photoData,
        width: selected.width || image?.naturalWidth || 1080,
        height: selected.height || image?.naturalHeight || 1080,
        showOnHome: galleryHome,
        showBetweenLevels: galleryBetween,
      });
      await adminUpdateSubmission(selected.id, {
        status: 'approved',
        title: meta.title.trim(),
        town: meta.town.trim(),
        county: countyLabel(meta.county),
        story: meta.story.trim(),
        credit: meta.credit.trim(),
        slug: meta.slug || slugify(cleanTitle),
        reviewNote: note,
      }).catch(() => undefined);
      await refreshAll();
      posthog.capture('admin_gallery_published', {
        action: linkedGallery ? 'updated' : 'published',
        show_on_home: galleryHome,
        show_between_levels: galleryBetween,
      });
      onToast(
        linkedGallery
          ? `Updated "${cleanTitle}" in Neighbor Gallery.`
          : `Published "${cleanTitle}" to Neighbor Gallery!`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not publish to Neighbor Gallery.');
    } finally {
      setBusy(false);
    }
  };

  const scheduleDailyPuzzle = async () => {
    if (!selected || !level || !art || !verified) return;
    setBusy(true);
    try {
      const chosenSponsor = clearedSponsors.find((s) => s.id === featureSponsorId);
      let sponsorshipId: string | undefined;
      if (chosenSponsor && isAdminDevSandboxActive()) {
        const savedFlight = await adminSaveFlight({
          sponsorId: chosenSponsor.id,
          placement: 'sponsored_puzzle',
          periodKind: null,
          periodKey: null,
          county: level.county,
          startsOn: dayToFeature,
          endsOn: dayToFeature,
          status: 'live',
          creative: {
            headline: `${level.name} · Sponsored Puzzle`,
            subline: chosenSponsor.tagline,
            ctaLabel: 'Visit',
          },
        });
        sponsorshipId = savedFlight.id;
      }

      await adminScheduleFeaturedPuzzle({
        day: dayToFeature,
        title: level.name,
        town: level.location === 'Iowa' ? '' : level.location,
        county: level.county,
        story: level.history,
        credit: chosenSponsor ? `Presented by ${chosenSponsor.name}` : creditToFeature,
        art,
        settings,
        seed: level.difficulty.seed,
        photoData: await toDataUrl(selected.photo),
        submissionId: selected.id,
        sponsorId: chosenSponsor?.id,
        sponsorshipId,
        sponsorName: chosenSponsor?.name,
        sponsorTagline: chosenSponsor?.tagline,
        sponsorUrl: chosenSponsor?.websiteUrl,
        sponsorLogoUrl: chosenSponsor?.logoUrl,
      });

      setFeatureDay(dayToFeature);
      await refreshAll();
      posthog.capture('admin_daily_puzzle_scheduled', {
        is_sponsored: Boolean(chosenSponsor),
        replaced_existing_schedule: takenDays.includes(dayToFeature) && selected.featuredOn !== dayToFeature,
      });
      onToast(
        chosenSponsor
          ? `Sponsored Puzzle (${chosenSponsor.name}) scheduled for ${formatDay(dayToFeature)}.`
          : `Featured Daily Puzzle scheduled for ${formatDay(dayToFeature)}.`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not schedule Daily Puzzle.');
    } finally {
      setBusy(false);
    }
  };

  const visible = items.filter((item) => item.status === filter);
  const setSetting = <K extends keyof StudioSettings>(key: K, value: StudioSettings[K]) =>
    setSettings((current) => ({ ...current, [key]: value }));

  return (
    <div className="adm-split-workspace">
      {/* Left Queue & Upcoming Calendar */}
      <aside className="adm-card adm-queue-rail">
        <div className="adm-card-head">
          <h3>Photo Queue</h3>
          <div className="adm-row-gap">
            <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={() => void refreshAll()}>
              <RefreshCw size={13} />
            </button>
            <button type="button" className="adm-btn adm-btn-primary adm-btn-sm" onClick={() => addRef.current?.click()}>
              <ImagePlus size={14} /> Import
            </button>
          </div>
          <input ref={addRef} type="file" accept="image/*" hidden onChange={(e) => void handleImportPhoto(e)} />
        </div>

        <div className="adm-tabs-pill">
          {(['pending', 'approved', 'rejected'] as SubmissionStatus[]).map((st) => (
            <button
              key={st}
              type="button"
              className={filter === st ? 'on' : ''}
              onClick={() => setFilter(st)}
            >
              {st} ({items.filter((i) => i.status === st).length})
            </button>
          ))}
        </div>

        <div className="adm-queue-list">
          {visible.length === 0 && <p className="adm-empty">No {filter} submissions.</p>}
          {visible.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`adm-queue-item ${item.id === selectedId ? 'on' : ''}`}
              onClick={() => select(item)}
            >
              <span className="adm-queue-thumb" style={{ backgroundImage: `url(${item.photo})` }} />
              <span className="adm-queue-meta">
                <b>{item.title || 'Untitled Photo'}</b>
                <small>
                  {item.county || 'No county'} · {new Date(item.createdAt).toLocaleDateString()}
                </small>
                {item.featuredOn && <em className="adm-tag-pill">Featured {item.featuredOn}</em>}
                {galleryBySubmissionId.has(item.id) && (
                  <em className="adm-tag-pill">Neighbor Gallery</em>
                )}
              </span>
            </button>
          ))}
        </div>

        <div className="adm-divider" />

        <div className="adm-schedule-list">
          <h4>
            <Camera size={14} /> Live Neighbor Gallery ({galleryPhotos.length})
          </h4>
          {galleryPhotos.length === 0 && (
            <p className="adm-empty">
              No gallery snapshots published yet. Publish approved photos to show on Home &amp; between levels.
            </p>
          )}
          {galleryPhotos.map((gp) => {
            const linkedItem = gp.submissionId ? items.find((i) => i.id === gp.submissionId) : undefined;
            const surfaces = [
              gp.showOnHome ? 'Home' : null,
              gp.showBetweenLevels ? 'Roadside' : null,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <div key={gp.id} className="adm-schedule-row">
                <div
                  style={{ cursor: linkedItem ? 'pointer' : 'default' }}
                  onClick={() => {
                    if (linkedItem) {
                      setFilter(linkedItem.status);
                      select(linkedItem);
                    }
                  }}
                >
                  <b>{gp.title}</b>
                  <small>
                    {gp.county} · {surfaces || 'Hidden'}
                  </small>
                </div>
                <button
                  type="button"
                  className="adm-icon-btn"
                  onClick={() => setConfirmUnpublishGallery(gp)}
                  aria-label={`Remove ${gp.title} from Neighbor Gallery`}
                >
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>

        <div className="adm-divider" />

        <div className="adm-schedule-list">
          <h4>
            <Star size={14} /> Upcoming Daily Puzzles ({scheduled.length})
          </h4>
          {scheduled.length === 0 && (
            <p className="adm-empty">No scheduled neighbor/sponsored puzzles. Open days serve built-in Iowa puzzles.</p>
          )}
          {scheduled.map((puz) => (
            <div key={puz.day} className="adm-schedule-row">
              <div>
                <b>{formatDay(puz.day)}</b>
                <small>
                  {puz.title}
                  {puz.sponsorName ? ` · Sponsored by ${puz.sponsorName}` : ''}
                </small>
              </div>
              <button
                type="button"
                className="adm-icon-btn"
                onClick={() => setConfirmUnscheduleDay(puz.day)}
                aria-label={`Unschedule ${formatDay(puz.day)}`}
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      </aside>

      {/* Main Quantizer, Solver & Publishing Workspace */}
      <section className="adm-card adm-photo-editor">
        {!selected ? (
          <div className="adm-empty-hero">
            <h3>Select a photo submission or import an Iowa landmark photo</h3>
            <p>
              Tune pixel quantization, verify deterministic solver + real-engine solvability, playtest in an isolated
              sandbox, then schedule as a Daily Puzzle or export an official campaign bundle.
            </p>
          </div>
        ) : (
          <>
            <div className="adm-photo-triptych">
              <figure>
                {image && <CropPreview image={image} crop={settings} className="adm-preview-box" />}
                <figcaption>1. Square Crop</figcaption>
              </figure>
              <figure>
                {draft && (
                  <span className="adm-preview-box adm-board-preview">
                    <PixelPostcard level={draft} />
                  </span>
                )}
                <figcaption>2. Quantized Board ({settings.size}×{settings.size})</figcaption>
              </figure>
              <figure>
                <img className="adm-preview-box adm-photo-preview" src={selected.photo} alt={selected.title} />
                <figcaption>
                  3. Postcard Reveal ({selected.width}×{selected.height})
                </figcaption>
              </figure>
            </div>

            <div className="adm-solver-strip">
              <span>{draft ? `${Object.keys(draft.palette).length} colors` : '—'}</span>
              <span>{check ? `${check.tiles} tiles · ${check.blocks} boxes` : '…'}</span>
              <span className={check ? (verified ? 'is-ok' : 'is-warn') : ''}>
                {!check
                  ? 'Tuning deterministic seed…'
                  : verified
                    ? `✓ Solver + Engine Verified${fresh && fresh.attempts > 1 ? ` (seed try #${fresh.attempts})` : ''}`
                    : '⚠ Unverified — adjust grid, colors, or frame'}
              </span>
              {check && <span>Casual win rate: {Math.round(check.winRate * 100)}%</span>}
              {draft && (
                <span>
                  Par {Math.floor(parSeconds(draft) / 60)}:{String(parSeconds(draft) % 60).padStart(2, '0')}
                </span>
              )}
              {level && humanVerifiedSeed === level.difficulty.seed && (
                <span className="is-ok">✓ Human-Playtested</span>
              )}
            </div>

            <div className="adm-controls-grid">
              <div className="adm-field">
                <span>Board Grid</span>
                <div className="adm-seg">
                  {SIZES.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      className={settings.size === sz ? 'on' : ''}
                      onClick={() => setSetting('size', sz)}
                    >
                      {sz}×{sz}
                    </button>
                  ))}
                </div>
              </div>
              <div className="adm-field">
                <span>Difficulty Tier</span>
                <div className="adm-seg">
                  {TIERS.map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      className={settings.tier === tier ? 'on' : ''}
                      onClick={() => setSetting('tier', tier)}
                    >
                      {tier}
                    </button>
                  ))}
                </div>
              </div>
              <label className="adm-field">
                <span>Palette Colors ({settings.colors})</span>
                <input
                  type="range"
                  min={4}
                  max={10}
                  step={1}
                  value={settings.colors}
                  onChange={(e) => setSetting('colors', Number(e.target.value))}
                />
              </label>
              <label className="adm-field">
                <span>Color Merge ({settings.mergeDistance})</span>
                <input
                  type="range"
                  min={4}
                  max={30}
                  step={1}
                  value={settings.mergeDistance}
                  onChange={(e) => setSetting('mergeDistance', Number(e.target.value))}
                />
              </label>
              <label className="adm-field">
                <span>Saturation ({settings.saturation.toFixed(2)})</span>
                <input
                  type="range"
                  min={0.8}
                  max={1.8}
                  step={0.05}
                  value={settings.saturation}
                  onChange={(e) => setSetting('saturation', Number(e.target.value))}
                />
              </label>
              <label className="adm-field">
                <span>Crop Zoom ({settings.zoom.toFixed(2)}×)</span>
                <input
                  type="range"
                  min={1}
                  max={2.5}
                  step={0.05}
                  value={settings.zoom}
                  onChange={(e) => setSetting('zoom', Number(e.target.value))}
                />
              </label>
              <label className="adm-field">
                <span>Pan Left ↔ Right</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={settings.focusX}
                  onChange={(e) => setSetting('focusX', Number(e.target.value))}
                />
              </label>
              <label className="adm-field">
                <span>Pan Up ↕ Down</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={settings.focusY}
                  onChange={(e) => setSetting('focusY', Number(e.target.value))}
                />
              </label>
              <label className="adm-checkbox adm-col-span-2">
                <input
                  type="checkbox"
                  checked={settings.frame}
                  onChange={(e) => setSetting('frame', e.target.checked)}
                />
                <span>Postcard border frame (seals inner colors so outer ring clears first)</span>
              </label>
            </div>

            <div className="adm-form-grid">
              <label className="adm-field">
                <span>Landmark / Postcard Title</span>
                <input
                  value={meta.title}
                  placeholder={`Optional — defaults to "${resolvedGalleryTitle}"`}
                  onChange={(e) => setMeta({ ...meta, title: e.target.value, slug: meta.slug || slugify(e.target.value) })}
                />
              </label>
              <label className="adm-field">
                <span>Asset Slug</span>
                <input value={meta.slug} onChange={(e) => setMeta({ ...meta, slug: slugify(e.target.value) })} />
              </label>
              <label className="adm-field">
                <span>Iowa County</span>
                <select value={meta.county} onChange={(e) => setMeta({ ...meta, county: e.target.value })}>
                  <option value="">Choose county…</option>
                  {IOWA_COUNTIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label className="adm-field">
                <span>Town / Location</span>
                <input value={meta.town} onChange={(e) => setMeta({ ...meta, town: e.target.value })} />
              </label>
              <label className="adm-field">
                <span>Photographer Credit</span>
                <input value={meta.credit} onChange={(e) => setMeta({ ...meta, credit: e.target.value })} />
              </label>
              <label className="adm-field">
                <span>Private Review Note</span>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Internal fact-check or lighting notes"
                />
              </label>
              <label className="adm-field adm-col-span-2">
                <span>Postcard Story / Did You Know?</span>
                <textarea
                  rows={3}
                  value={meta.story}
                  onChange={(e) => setMeta({ ...meta, story: e.target.value })}
                />
              </label>
            </div>

            <p className="adm-rights-note">
              {selected.rightsConfirmed
                ? '✓ Submitter confirmed original ownership & permission to publish (Neighbor Gallery + puzzle art inspiration).'
                : '⚠ Rights confirmation flag missing — verify permission before publishing.'}
              {selected.photographer || selected.stateCode ? (
                <>
                  {' '}
                  · <b>State:</b> {selected.stateCode ?? 'IA'}
                  {selected.photographer ? (
                    <>
                      {' '}
                      · <b>Taken by:</b> {selected.photographer}
                    </>
                  ) : null}{' '}
                  · <b>Credit badge:</b> {selected.credit}
                </>
              ) : null}
            </p>

            {/* Publish as Real-Photo Neighbor Snapshot (No Pixel Quantization Needed) */}
            <div className="adm-subpanel">
              <h4>
                <Camera size={15} /> Neighbor Gallery — Real Photo on Home &amp; Between Levels
              </h4>
              <p className="adm-empty" style={{ margin: '0 0 10px' }}>
                Publishes the crisp original photo directly as a warm Polaroid postcard (no pixel-grid solver
                verification required) and approves the submission (+250 Pop Cans for the neighbor).
              </p>
              <div className="adm-form-grid">
                <label className="adm-field">
                  <span>Public Credit Line</span>
                  <input
                    value={galleryCredit || creditForGallery}
                    maxLength={48}
                    onChange={(e) => setGalleryCredit(e.target.value)}
                  />
                </label>
                <div className="adm-field">
                  <span>Appear On</span>
                  <div className="adm-row-gap" style={{ flexWrap: 'wrap', paddingTop: 4 }}>
                    <label className="adm-checkbox">
                      <input
                        type="checkbox"
                        checked={galleryHome}
                        onChange={(e) => setGalleryHome(e.target.checked)}
                      />
                      <span>Home Polaroid Pin</span>
                    </label>
                    <label className="adm-checkbox">
                      <input
                        type="checkbox"
                        checked={galleryBetween}
                        onChange={(e) => setGalleryBetween(e.target.checked)}
                      />
                      <span>Between Levels (Roadside)</span>
                    </label>
                  </div>
                </div>
              </div>
              <div className="adm-row-gap" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="adm-btn adm-btn-primary"
                  disabled={!canPublishGallery || busy}
                  onClick={() => void publishToNeighborGallery()}
                >
                  <Camera size={15} />{' '}
                  {busy
                    ? 'Publishing…'
                    : linkedGallery
                      ? 'Update Neighbor Gallery Postcard'
                      : 'Publish to Neighbor Gallery'}
                </button>
                {linkedGallery && (
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost"
                    disabled={busy}
                    onClick={() => setConfirmUnpublishGallery(linkedGallery)}
                  >
                    <X size={14} /> Remove from Gallery
                  </button>
                )}
              </div>
            </div>

            {/* Schedule as Daily Puzzle */}
            <div className="adm-subpanel">
              <h4>
                <Star size={15} /> Schedule as Live Daily Puzzle (America/Chicago)
              </h4>
              <div className="adm-form-grid">
                <label className="adm-field">
                  <span>Target Date (CT)</span>
                  <input
                    type="date"
                    min={today}
                    value={dayToFeature}
                    onChange={(e) => setFeatureDay(e.target.value)}
                  />
                </label>
                <label className="adm-field">
                  <span>Public Credit Line</span>
                  <input
                    value={
                      featureSponsorId
                        ? `Presented by ${clearedSponsors.find((s) => s.id === featureSponsorId)?.name ?? ''}`
                        : featureCredit || creditToFeature
                    }
                    maxLength={48}
                    disabled={Boolean(featureSponsorId)}
                    onChange={(e) => setFeatureCredit(e.target.value)}
                  />
                </label>
                <label className="adm-field">
                  <span>Sponsor Attribution (Cleared Sponsors Only)</span>
                  <select value={featureSponsorId} onChange={(e) => setFeatureSponsorId(e.target.value)}>
                    <option value="">Unsponsored Neighbor Photo</option>
                    {clearedSponsors.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        Sponsored by {sp.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="adm-field" style={{ justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="adm-btn adm-btn-primary"
                    disabled={!verified || !meta.title.trim() || !meta.county || busy}
                    onClick={() => void scheduleDailyPuzzle()}
                  >
                    <CalendarPlus size={15} /> {busy ? 'Scheduling…' : `Publish for ${formatDay(dayToFeature)}`}
                  </button>
                </div>
              </div>
              {takenDays.includes(dayToFeature) && selected.featuredOn !== dayToFeature && (
                <p className="adm-hint-warn">
                  Note: {formatDay(dayToFeature)} already has a scheduled puzzle; publishing will atomically replace it.
                </p>
              )}
            </div>

            {/* Action Bar */}
            <div className="adm-action-bar">
              <button
                type="button"
                className="adm-btn adm-btn-blue"
                disabled={!level}
                onClick={() => {
                  if (level) setPlaytestLevel(level);
                }}
              >
                <Play size={15} /> Playtest in Isolated Engine
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-primary"
                disabled={(!ready && !canPublishGallery) || busy}
                onClick={() =>
                  void (canPublishGallery
                    ? publishToNeighborGallery()
                    : saveSubmission({ status: 'approved' }, 'Submission approved (queue only).'))
                }
              >
                <CheckCircle2 size={15} />{' '}
                {canPublishGallery ? (linkedGallery ? 'Approve & Update Gallery' : 'Approve & Publish') : 'Approve'}
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-amber"
                disabled={busy}
                onClick={() => void saveSubmission({ status: 'rejected' }, 'Submission rejected.')}
              >
                <XCircle size={15} /> Reject
              </button>
              {selected.status !== 'pending' && (
                <button
                  type="button"
                  className="adm-btn adm-btn-ghost"
                  disabled={busy}
                  onClick={() => void saveSubmission({ status: 'pending' }, 'Moved back to pending.')}
                >
                  <RefreshCw size={14} /> Re-open
                </button>
              )}
              <button
                type="button"
                className="adm-btn adm-btn-ghost"
                disabled={!ready || !level || !verified}
                onClick={() => void exportBundle()}
              >
                <FileJson size={15} /> Export Campaign Bundle
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-ghost"
                disabled={!level || !verified}
                onClick={() => void copySnippet()}
              >
                <Copy size={14} /> Copy levels.ts Snippet
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-ghost"
                onClick={async () =>
                  triggerDownload(`${meta.slug || 'photo'}.jpg`, await toDataUrl(selected.photo))
                }
              >
                <Download size={14} /> Download JPG
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-danger"
                disabled={busy}
                onClick={() => setConfirmDeleteId(selected.id)}
              >
                <Trash2 size={14} /> Delete
              </button>
            </div>
          </>
        )}
      </section>

      {playtestLevel && (
        <AdminPlaytestModal
          level={playtestLevel}
          onVerified={(seed) => {
            setHumanVerifiedSeed(seed);
            onToast(`Playtest cleared cleanly (seed ${seed}, zero player side effects).`);
          }}
          onClose={() => setPlaytestLevel(null)}
        />
      )}

      {confirmUnscheduleDay && (
        <ConfirmDialog
          title="Unschedule Featured Daily Puzzle?"
          description={`Remove the scheduled puzzle on ${formatDay(confirmUnscheduleDay)}? Players on that day will fall back to the built-in Iowa picture puzzle.`}
          confirmLabel="Unschedule Day"
          tone="warn"
          busy={busy}
          onCancel={() => setConfirmUnscheduleDay(null)}
          onConfirm={async () => {
            const day = confirmUnscheduleDay;
            setBusy(true);
            try {
              await adminUnscheduleFeaturedPuzzle(day);
              setConfirmUnscheduleDay(null);
              await refreshAll();
              onToast(`Unscheduled ${formatDay(day)}.`);
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Could not unschedule day.');
            } finally {
              setBusy(false);
            }
          }}
        />
      )}

      {confirmUnpublishGallery && (
        <ConfirmDialog
          title="Remove from Neighbor Gallery?"
          description={`Take down "${confirmUnpublishGallery.title}" from the Home Polaroid pin and Between-Level Roadside Snapshots?`}
          confirmLabel="Remove from Gallery"
          tone="warn"
          busy={busy}
          onCancel={() => setConfirmUnpublishGallery(null)}
          onConfirm={async () => {
            const target = confirmUnpublishGallery;
            setBusy(true);
            try {
              await adminUnpublishCommunityPhoto(target.id);
              setConfirmUnpublishGallery(null);
              await refreshAll();
              onToast(`Removed "${target.title}" from Neighbor Gallery.`);
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Could not remove from Neighbor Gallery.');
            } finally {
              setBusy(false);
            }
          }}
        />
      )}

      {confirmDeleteId && (
        <ConfirmDialog
          title="Delete Photo Submission Permanently?"
          description="This removes the photo record and its storage object permanently. If you just want to pass on the photo, use Reject instead."
          confirmLabel="Delete Permanently"
          tone="danger"
          busy={busy}
          onCancel={() => setConfirmDeleteId(null)}
          onConfirm={async () => {
            const id = confirmDeleteId;
            setBusy(true);
            try {
              await adminDeleteSubmission(id);
              if (selectedId === id) setSelectedId(null);
              setConfirmDeleteId(null);
              await refreshAll();
              onToast('Submission deleted.');
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Could not delete submission.');
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}
