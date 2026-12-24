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
  Sparkles,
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
import {
  formatWeekRange,
  nextOpenWeek,
  publicCredit,
  upcomingWeekKeys,
  weekKeyForDate,
  type FeaturedPuzzle,
} from '../../featured';
import { parSeconds, type Level, type Tier } from '../../game';
import { tuneSeed, type LevelCheck } from '../../levelCheck';
import { INSPIRATION_DESIGNS, type ArtFile } from '../../levels';
import {
  countyLabel,
  creditLine,
  DEFAULT_STUDIO,
  loadImage,
  loadImageFile,
  makePhotoLevel,
  normalizePhoto,
  photoSwatches,
  slugify,
  snapAiPixelArtToBoard,
  suggestInspirationDesign,
  inspiredArt,
  type AiBoardShape,
  type AiOutlineStyle,
  type PhotoMood,
  type PhotoSwatch,
  type StudioSettings,
} from '../../photoToLevel';
import { PixelPostcard } from '../../Postcard';
import { todayDateKey } from '../../progress';
import { isSponsorClearedToPublish, type SponsorAdminRecord } from '../../sponsors';
import type { PhotoSubmission, SubmissionStatus } from '../../submissions';
import { IOWA_COUNTIES } from '../../SubmitPhotoModal';
import { toDataUrl } from '../../supabase';
import { AdminPlaytestModal } from '../components/AdminPlaytestModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { adminListSponsors, adminSaveFlight } from '../services/adminSponsors';
import { isAdminDevSandboxActive } from '../supabaseAdmin';
import {
  adminDeleteSubmission,
  adminGenerateAiLevelArt,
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

const TIERS: Tier[] = ['Easy', 'Normal', 'Hard', 'Super Hard'];
const SIZES: StudioSettings['size'][] = [16, 20, 24, 28, 32];
const REJECTION_REASON_PRESETS: readonly string[] = [
  'Blurry or dark photo',
  'Visible faces or license plates',
  'Unclear Iowa location',
  'Awkward framing / try a wider shot',
];
const MOOD_LABELS: Record<PhotoMood, string> = {
  water: 'lake & sky blues',
  green: 'field greens',
  gold: 'harvest golds',
  red: 'barn reds',
  blossom: 'blossom pinks',
  snow: 'snowy whites',
  stone: 'stone grays',
};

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
  const [rejectionReason, setRejectionReason] = useState('');
  const [tuned, setTuned] = useState<Tuned | null>(null);
  const [playtestLevel, setPlaytestLevel] = useState<Level | null>(null);
  const [humanVerifiedSeed, setHumanVerifiedSeed] = useState<number | null>(null);
  const [confirmUnscheduleDay, setConfirmUnscheduleDay] = useState<string | null>(null);
  const [confirmUnpublishGallery, setConfirmUnpublishGallery] = useState<CommunityPhoto | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiShapePref, setAiShapePref] = useState<'auto' | AiBoardShape>('auto');
  const [aiOutlinePref, setAiOutlinePref] = useState<'auto' | AiOutlineStyle>('auto');
  const [aiHint, setAiHint] = useState('');

  const addRef = useRef<HTMLInputElement | null>(null);
  const today = todayDateKey();
  const currentWeek = weekKeyForDate(today);
  const [featureDay, setFeatureDay] = useState('');
  const [publicCreditInput, setPublicCreditInput] = useState('');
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
        adminListScheduledFeatured(currentWeek),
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
    setRejectionReason(item.rejectionReason ?? item.reviewNote ?? '');
    setFeatureDay(item.featuredOn ? weekKeyForDate(item.featuredOn) : '');
    setPublicCreditInput(existingGallery?.credit ?? '');
    setGalleryHome(existingGallery ? existingGallery.showOnHome : true);
    setGalleryBetween(existingGallery ? existingGallery.showBetweenLevels : true);
    setTuned(null);
    setHumanVerifiedSeed(null);
    setImage(null);
    void loadImage(item.photo).then(setImage).catch(() => onToast('Could not load submission image.'));
  };

  // The photo inspires the board without becoming it: its colors and look pick and paint a hand-made Iowa
  // design, and the real photo is the postcard reveal.
  const swatches: PhotoSwatch[] = useMemo(() => {
    if (!image) return [];
    try {
      return photoSwatches(image);
    } catch {
      return [];
    }
  }, [image]);
  const suggestion = suggestInspirationDesign(meta, swatches);
  const designId = settings.design ?? suggestion.id;
  const usePhotoColors = settings.photoColors !== false;
  const inspired = useMemo(
    () => (selected ? inspiredArt(designId, settings.size, swatches, usePhotoColors) : null),
    [selected, designId, settings.size, swatches, usePhotoColors],
  );
  const art: ArtFile | null = settings.aiArt ?? inspired?.art ?? null;

  const generateAiBoard = async () => {
    if (!selected) return;
    setAiBusy(true);
    try {
      const photoDataUrl = await toDataUrl(selected.photo);
      const res = await adminGenerateAiLevelArt({
        photoDataUrl,
        title: meta.title || selected.title,
        town: meta.town || selected.town,
        county: meta.county || selected.county,
        story: meta.story || selected.story,
        size: Math.max(20, settings.size),
        tier: settings.tier,
        shape: aiShapePref,
        outline: aiOutlinePref,
        hint: aiHint,
      });
      const aiImg = await loadImage(res.imageDataUrl);
      const snapped = snapAiPixelArtToBoard(aiImg, {
        size: Math.max(20, settings.size),
        colors: res.targetColors,
        shape: res.shape,
        outlineStyle: res.outlineStyle,
        ensurePeel: settings.tier !== 'Easy',
        peelMax: settings.tier === 'Hard' || settings.tier === 'Super Hard' ? 2 : 3,
      });
      setSettings((current) => ({
        ...current,
        size: (Math.max(20, current.size) as StudioSettings['size']),
        frame: res.shape === 'square' ? current.frame : false,
        aiArt: snapped,
        aiConcept: `${res.concept} (${res.shape} · ${res.outlineStyle === 'none' ? 'soft flat' : res.outlineStyle === 'colored' ? 'colored shading' : 'light outline'})`,
        aiShape: res.shape,
        aiOutlineStyle: res.outlineStyle,
      }));
      onToast(`Generated AI board: ${res.concept}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'AI board generation failed.');
    } finally {
      setAiBusy(false);
    }
  };
  const designName = (id: string) => INSPIRATION_DESIGNS.find((d) => d.id === id)?.name ?? id;
  const suggestionReason =
    suggestion.source === 'words'
      ? 'from the title/story'
      : suggestion.source === 'photo'
        ? `the photo's ${MOOD_LABELS[suggestion.mood ?? 'stone']}`
        : 'default';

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

  const defaultWeek = nextOpenWeek(today, takenDays);
  const dayToFeature = featureDay ? weekKeyForDate(featureDay) : defaultWeek;
  const weekOptions = useMemo(() => {
    const base = upcomingWeekKeys(today, 16);
    if (dayToFeature && !base.includes(dayToFeature)) {
      return [dayToFeature, ...base].sort();
    }
    return base;
  }, [today, dayToFeature]);
  const scheduledByWeek = useMemo(() => {
    const map = new Map<string, FeaturedPuzzle>();
    for (const item of scheduled) {
      map.set(weekKeyForDate(item.day), item);
    }
    return map;
  }, [scheduled]);
  const creditForGallery = publicCreditInput.trim() || publicCredit(meta.credit, meta.town);
  const creditToFeature = creditForGallery;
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
      onToast(
        chosenSponsor
          ? `Sponsored Weekly Puzzle (${chosenSponsor.name}) scheduled for ${formatWeekRange(dayToFeature)}.`
          : `Weekly Neighbor Puzzle scheduled for ${formatWeekRange(dayToFeature)}.`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not schedule Weekly Puzzle.');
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
                {item.featuredOn && (
                  <em className="adm-tag-pill">{formatWeekRange(item.featuredOn)}</em>
                )}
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
            <Star size={14} /> Upcoming Weekly Puzzles ({scheduled.length})
          </h4>
          {scheduled.length === 0 && (
            <p className="adm-empty">No scheduled weekly neighbor/sponsored puzzles. Open weeks serve Iowa Classics puzzles.</p>
          )}
          {scheduled.map((puz) => (
            <div key={puz.day} className="adm-schedule-row">
              <div>
                <b>{formatWeekRange(puz.day)}</b>
                <small>
                  {puz.title}
                  {puz.sponsorName ? ` · Sponsored by ${puz.sponsorName}` : ''}
                </small>
              </div>
              <button
                type="button"
                className="adm-icon-btn"
                onClick={() => setConfirmUnscheduleDay(puz.day)}
                aria-label={`Unschedule ${formatWeekRange(puz.day)}`}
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
              The photo inspires the puzzle without becoming it: its subject and colors pick a hand-made Iowa design
              and paint it in the photo&apos;s palette, and the real photo is the postcard reveal. Verify solvability,
              playtest in an isolated sandbox, then schedule as a Weekly Neighbor Puzzle or export an official campaign bundle.
            </p>
          </div>
        ) : (
          <>
            <div className="adm-photo-triptych">
              <figure>
                {draft && (
                  <span className="adm-preview-box adm-board-preview">
                    <PixelPostcard level={draft} />
                  </span>
                )}
                <figcaption>
                  1. Puzzle Board —{' '}
                  {settings.aiArt
                    ? `✨ ${settings.aiConcept || 'AI Generated Board'} (${settings.aiArt.rows.length}×${settings.aiArt.rows.length})`
                    : `${designName(designId)} (${settings.size}×${settings.size})${inspired && inspired.matched > 0 ? ` · ${inspired.matched} colors from the photo` : ''}`}
                </figcaption>
              </figure>
              <figure>
                <img className="adm-preview-box adm-photo-preview" src={selected.photo} alt={selected.title} />
                <figcaption>
                  2. Postcard Reveal ({selected.width}×{selected.height})
                </figcaption>
                {swatches.length > 0 && (
                  <div className="adm-photo-swatches" aria-label="Colors sampled from the photo">
                    {swatches.map((swatch) => (
                      <span
                        key={swatch.hex}
                        className="adm-photo-swatch"
                        style={{ background: swatch.hex, flexGrow: Math.max(1, Math.round(swatch.share * 100)) }}
                        title={`${swatch.hex} · ${Math.round(swatch.share * 100)}% of the photo`}
                      />
                    ))}
                  </div>
                )}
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
                    : '⚠ Unverified — try another design, grid size, or tier'}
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
              <div className="adm-field adm-col-span-2" style={{ padding: '12px', borderRadius: '10px', background: 'rgba(139, 92, 246, 0.08)', border: '1px solid rgba(139, 92, 246, 0.28)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
                  <span style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Sparkles size={14} /> AI Photo-to-Pixel Generator (Gemini Vision + Nano Banana 2.1)
                  </span>
                  <div className="adm-row-gap">
                    {settings.aiArt && (
                      <button
                        type="button"
                        className="adm-btn adm-btn-ghost adm-btn-sm"
                        disabled={aiBusy}
                        onClick={() =>
                          setSettings((cur) => ({
                            ...cur,
                            aiArt: undefined,
                            aiConcept: undefined,
                            aiShape: undefined,
                            aiOutlineStyle: undefined,
                          }))
                        }
                      >
                        Use Template Instead
                      </button>
                    )}
                    <button
                      type="button"
                      className="adm-btn adm-btn-primary adm-btn-sm"
                      disabled={aiBusy || busy}
                      onClick={() => void generateAiBoard()}
                    >
                      <Sparkles size={14} /> {aiBusy ? 'Analyzing & Painting…' : settings.aiArt ? 'Regenerate AI Board' : 'Generate AI Board'}
                    </button>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
                  <label className="adm-field" style={{ margin: 0 }}>
                    <span>Shape</span>
                    <select value={aiShapePref} onChange={(e) => setAiShapePref(e.target.value as 'auto' | AiBoardShape)}>
                      <option value="auto">Auto (AI picks best)</option>
                      <option value="cutout">Shaped Cutout</option>
                      <option value="stamp">Postage Stamp</option>
                      <option value="circle">Circular Medallion</option>
                      <option value="square">Full Square</option>
                    </select>
                  </label>
                  <label className="adm-field" style={{ margin: 0 }}>
                    <span>Outline Style</span>
                    <select value={aiOutlinePref} onChange={(e) => setAiOutlinePref(e.target.value as 'auto' | AiOutlineStyle)}>
                      <option value="auto">Auto (varied, mostly soft)</option>
                      <option value="none">Soft Flat (no outlines)</option>
                      <option value="colored">Colored Shading (no black)</option>
                      <option value="dark">Light Dark Outline</option>
                    </select>
                  </label>
                  <label className="adm-field" style={{ margin: 0 }}>
                    <span>Optional Creative Hint</span>
                    <input
                      value={aiHint}
                      onChange={(e) => setAiHint(e.target.value)}
                      placeholder="e.g. cute red barn owl, sunset bridge…"
                    />
                  </label>
                </div>
              </div>
              <label className="adm-field adm-col-span-2">
                <span>Fallback Template Design (when not using AI Board)</span>
                <select
                  value={settings.design ?? ''}
                  onChange={(e) =>
                    setSettings((cur) => ({
                      ...cur,
                      design: e.target.value || undefined,
                      aiArt: undefined,
                      aiConcept: undefined,
                    }))
                  }
                >
                  <option value="">
                    Auto — {designName(suggestion.id)} ({suggestionReason})
                  </option>
                  {INSPIRATION_DESIGNS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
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
              <label className="adm-checkbox adm-col-span-2">
                <input
                  type="checkbox"
                  checked={settings.frame}
                  onChange={(e) => setSetting('frame', e.target.checked)}
                />
                <span>Seal the design (outline/border so the outer colors clear first — harder)</span>
              </label>
              <label className="adm-checkbox adm-col-span-2">
                <input
                  type="checkbox"
                  checked={usePhotoColors}
                  onChange={(e) => setSetting('photoColors', e.target.checked)}
                />
                <span>
                  Paint the design in the photo&apos;s colors
                  {usePhotoColors && swatches.length > 0 && inspired?.matched === 0 && (
                    <em> — no close color matches for this design, using its original colors</em>
                  )}
                </span>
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
                <span>Public Credit Line (Gallery &amp; Weekly Puzzle)</span>
                <input
                  value={publicCreditInput || creditForGallery}
                  maxLength={48}
                  onChange={(e) => setPublicCreditInput(e.target.value)}
                />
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
                verification required) and approves the submission (+100 Coins + 1 Sweet Corn for the neighbor).
              </p>
              <div className="adm-form-grid">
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
                    className="adm-btn adm-btn-danger"
                    disabled={busy}
                    onClick={() => setConfirmUnpublishGallery(linkedGallery)}
                  >
                    <X size={14} /> Unpublish / Remove from Gallery
                  </button>
                )}
              </div>
            </div>

            {/* Schedule as Weekly Neighbor Puzzle */}
            <div className="adm-subpanel">
              <h4>
                <Star size={15} /> Schedule as Weekly Neighbor Puzzle (Mon–Sun, CT)
              </h4>
              <div className="adm-form-grid">
                <label className="adm-field">
                  <span>Target Week (Mon–Sun CT)</span>
                  <select value={dayToFeature} onChange={(e) => setFeatureDay(e.target.value)}>
                    {weekOptions.map((wk) => {
                      const existing = scheduledByWeek.get(wk);
                      return (
                        <option key={wk} value={wk}>
                          {formatWeekRange(wk)}
                          {existing ? ` — Scheduled: ${existing.title}` : ' (Open)'}
                        </option>
                      );
                    })}
                  </select>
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
                    <CalendarPlus size={15} />{' '}
                    {busy ? 'Scheduling…' : `Assign ${formatWeekRange(dayToFeature, { withPrefix: false })}`}
                  </button>
                </div>
              </div>
              {scheduledByWeek.has(dayToFeature) &&
                scheduledByWeek.get(dayToFeature)?.submissionId !== selected.id && (
                  <p className="adm-hint-warn">
                    Note: {formatWeekRange(dayToFeature)} already has a scheduled puzzle (
                    {scheduledByWeek.get(dayToFeature)?.title}); publishing will atomically replace it.
                  </p>
                )}
            </div>

            {/* Constructive Moderation / Quick Rejection Reason Picker */}
            <div className="adm-subpanel" style={{ marginBottom: 12 }}>
              <h4 style={{ margin: '0 0 6px', fontSize: 13 }}>
                Polite Feedback for &ldquo;Needs a Tweak&rdquo; (shown in player&apos;s My Postcards)
              </h4>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                {REJECTION_REASON_PRESETS.map((preset) => {
                  const active = rejectionReason === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      className={`adm-btn ${active ? 'adm-btn-amber' : 'adm-btn-ghost'}`}
                      style={{ fontSize: 12, padding: '5px 10px' }}
                      onClick={() => setRejectionReason(active ? '' : preset)}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
              <label className="adm-field">
                <span>Custom feedback note (optional — overrides or extends preset)</span>
                <input
                  value={rejectionReason}
                  maxLength={240}
                  placeholder="Pick a preset above or type a friendly tip for resubmission…"
                  onChange={(e) => setRejectionReason(e.target.value)}
                />
              </label>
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
                    : saveSubmission(
                        { status: 'approved', rejectionReason: '' },
                        'Submission approved (queue only).',
                      ))
                }
              >
                <CheckCircle2 size={15} />{' '}
                {canPublishGallery ? (linkedGallery ? 'Approve & Update Gallery' : 'Approve & Publish') : 'Approve'}
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-amber"
                disabled={busy}
                onClick={() => {
                  const cleanReason = rejectionReason.trim() || REJECTION_REASON_PRESETS[0];
                  void saveSubmission(
                    { status: 'rejected', rejectionReason: cleanReason, reviewNote: cleanReason },
                    `Submission marked Needs a Tweak ("${cleanReason}").`,
                  );
                }}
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
          title="Unschedule Weekly Neighbor Puzzle?"
          description={`Remove the scheduled puzzle for ${formatWeekRange(confirmUnscheduleDay)}? Players that week will fall back to an Iowa Classics puzzle.`}
          confirmLabel="Unschedule Week"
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
              onToast(`Unscheduled ${formatWeekRange(day)}.`);
            } catch (err) {
              onToast(err instanceof Error ? err.message : 'Could not unschedule week.');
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
