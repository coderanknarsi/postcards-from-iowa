/*
 * Operations Console — Seasonal Collections Builder & Analytics Panel (Gameplay Project 11).
 *
 * Reuses existing Weekly Neighbor Puzzle / Photos tools (`photoToLevel`, `tuneSeed`, `checkLevel`,
 * `AdminPlaytestModal`, `adminListCommunityPhotos`, `adminListScheduledFeatured`, `listAdminSponsors`,
 * `listAdminFlights`) — zero duplicated gameplay engine or parallel photo database.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Award,
  Calendar,
  CheckCircle2,
  Eye,
  Play,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { CommunityPhoto } from '../../communityPhotos';
import type { FeaturedPuzzle } from '../../featured';
import type { Level } from '../../game';
import { checkLevel, tuneSeed } from '../../levelCheck';
import { LEVELS } from '../../levels';
import {
  DEFAULT_STUDIO,
  inspiredArt,
  loadImage,
  makePhotoLevel,
  photoSwatches,
  suggestInspirationDesign,
} from '../../photoToLevel';
import { RACCOON_WARDROBE_CATALOG } from '../../raccoonWardrobe';
import { SeasonalAlbumModal } from '../../SeasonalAlbumModal';
import {
  buildSeasonalPlayableLevel,
  defaultSeasonalProgress,
  IOWA_SEASONAL_CALENDAR_TEMPLATES,
  resolveEffectiveSeasonalStatus,
  SEASONAL_THEMES,
  type SeasonalCollection,
  type SeasonalCollectionStatus,
  type SeasonalPostcardItem,
  type SeasonalThemeId,
} from '../../seasonalCollections';
import {
  isSponsorClearedToPublish,
  type LiveSponsorBundle,
  type SponsorAdminRecord,
  type SponsorshipFlight,
} from '../../sponsors';
import { AdminPlaytestModal } from '../components/AdminPlaytestModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  adminDeleteSeasonalCollection,
  adminListSeasonalCollections,
  adminSaveSeasonalCollection,
  buildDraftFromCalendarTemplate,
} from '../services/adminSeasonalCollections';
import { listAdminFlights, listAdminSponsors } from '../services/adminSponsors';
import {
  adminListCommunityPhotos,
  adminListScheduledFeatured,
} from '../services/adminSubmissions';

type SourcePickerTab = 'official' | 'weekly' | 'community';

function resolvePreviewImg(photo: string): string {
  if (!photo) return '';
  if (/^(https?:|data:|blob:|\/)/i.test(photo)) return photo;
  return `${import.meta.env.BASE_URL}${photo}`;
}

export function SeasonalCollectionsPanel({ onToast }: { onToast: (msg: string) => void }) {
  const [collections, setCollections] = useState<SeasonalCollection[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SeasonalCollection | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyBoardId, setBusyBoardId] = useState<string | null>(null);

  // Template scaffolder controls
  const [templateMonth, setTemplateMonth] = useState<number>(1);
  const [templateYear, setTemplateYear] = useState<number>(2027);

  // Reusable asset pools from existing official/community/weekly sources
  const [sourceTab, setSourceTab] = useState<SourcePickerTab>('official');
  const [sourceSearch, setSourceSearch] = useState('');
  const [communityPhotos, setCommunityPhotos] = useState<CommunityPhoto[]>([]);
  const [featuredPuzzles, setFeaturedPuzzles] = useState<FeaturedPuzzle[]>([]);
  const [sponsors, setSponsors] = useState<SponsorAdminRecord[]>([]);
  const [flights, setFlights] = useState<SponsorshipFlight[]>([]);

  // Overlays
  const [playtestLevel, setPlaytestLevel] = useState<{
    level: Level;
    postcardId: string;
    subtitle: string;
  } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [colList, commList, featList, sponsorList, flightList] = await Promise.all([
        adminListSeasonalCollections(),
        adminListCommunityPhotos().catch(() => [] as CommunityPhoto[]),
        adminListScheduledFeatured().catch(() => [] as FeaturedPuzzle[]),
        listAdminSponsors().catch(() => [] as SponsorAdminRecord[]),
        listAdminFlights().catch(() => [] as SponsorshipFlight[]),
      ]);
      setCollections(colList);
      setCommunityPhotos(commList);
      setFeaturedPuzzles(featList);
      setSponsors(sponsorList);
      setFlights(flightList);
      if (colList.length > 0) {
        const keep = selectedId ? colList.find((c) => c.id === selectedId) : undefined;
        const pick = keep ?? colList[0];
        setSelectedId(pick.id);
        setDraft(pick);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load seasonal collections.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const clearedSponsors = useMemo(
    () => sponsors.filter((s) => isSponsorClearedToPublish(s, s.privateInfo)),
    [sponsors],
  );

  const seasonalCosmetics = useMemo(
    () =>
      RACCOON_WARDROBE_CATALOG.filter(
        (item) => item.unlockRule.kind === 'seasonal_event',
      ),
    [],
  );

  const previewSponsorBundle = useMemo<LiveSponsorBundle>(
    () => ({
      day: draft?.startsOn ?? '2026-12-25',
      sponsorships: flights,
      roster: clearedSponsors,
      offers: [],
    }),
    [draft?.startsOn, flights, clearedSponsors],
  );

  const filteredOfficialLevels = useMemo(() => {
    const q = sourceSearch.trim().toLowerCase();
    return LEVELS.filter((l) => l.photo).filter((l) => {
      if (!q) return true;
      return `${l.name} ${l.county} ${l.location} ${l.key}`.toLowerCase().includes(q);
    });
  }, [sourceSearch]);

  const filteredWeeklyPuzzles = useMemo(() => {
    const q = sourceSearch.trim().toLowerCase();
    return featuredPuzzles.filter((f) => {
      if (!q) return true;
      return `${f.title} ${f.county} ${f.town} ${f.day}`.toLowerCase().includes(q);
    });
  }, [featuredPuzzles, sourceSearch]);

  const filteredCommunityPhotos = useMemo(() => {
    const q = sourceSearch.trim().toLowerCase();
    return communityPhotos.filter((p) => {
      if (!q) return true;
      return `${p.title} ${p.county} ${p.town} ${p.credit}`.toLowerCase().includes(q);
    });
  }, [communityPhotos, sourceSearch]);

  const handleCreateFromTemplate = () => {
    const tpl =
      IOWA_SEASONAL_CALENDAR_TEMPLATES.find((t) => t.month === templateMonth) ??
      IOWA_SEASONAL_CALENDAR_TEMPLATES[0];
    const scaffold = buildDraftFromCalendarTemplate(tpl, templateYear);
    if (collections.some((c) => c.id === scaffold.id)) {
      onToast(`Collection "${scaffold.id}" already exists — selecting it.`);
      const existing = collections.find((c) => c.id === scaffold.id)!;
      setSelectedId(existing.id);
      setDraft(existing);
      return;
    }
    setCollections((prev) => [scaffold, ...prev]);
    setSelectedId(scaffold.id);
    setDraft(scaffold);
    onToast(`Created draft "${scaffold.id}" — add 8–15 postcards and Save.`);
  };

  const handleSave = async (overrideStatus?: SeasonalCollectionStatus) => {
    if (!draft || saving) return;
    setSaving(true);
    try {
      const toSave: SeasonalCollection = overrideStatus
        ? { ...draft, status: overrideStatus }
        : draft;
      const saved = await adminSaveSeasonalCollection(toSave);
      setCollections((prev) => {
        const exists = prev.some((c) => c.id === saved.id);
        return exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...prev];
      });
      setSelectedId(saved.id);
      setDraft(saved);
      onToast(
        overrideStatus
          ? `"${saved.title}" saved as ${overrideStatus.toUpperCase()}.`
          : `Saved "${saved.title}" (${saved.postcards.length} postcards).`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await adminDeleteSeasonalCollection(draft.id);
      const remaining = collections.filter((c) => c.id !== draft.id);
      setCollections(remaining);
      setSelectedId(remaining[0]?.id ?? null);
      setDraft(remaining[0] ?? null);
      setConfirmDelete(false);
      onToast(`Deleted collection "${draft.id}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setSaving(false);
    }
  };

  const addOfficialPostcard = (lvl: Level) => {
    if (!draft) return;
    if (draft.postcards.some((p) => p.officialLevelKey === lvl.key)) {
      onToast(`"${lvl.name}" is already in this collection.`);
      return;
    }
    const nextItem: SeasonalPostcardItem = {
      id: `${draft.id}-p${Date.now().toString(36)}`,
      order: draft.postcards.length + 1,
      sourceType: 'official',
      officialLevelKey: lvl.key,
      sourceRefId: lvl.key,
      title: lvl.name,
      town: lvl.location,
      county: lvl.county,
      caption: lvl.history,
      credit: lvl.photoCredit || 'Iowa Classics',
      photo: lvl.photo ?? '',
      solverVerified: true,
    };
    setDraft({ ...draft, postcards: [...draft.postcards, nextItem] });
  };

  const addWeeklyPostcard = (puzzle: FeaturedPuzzle) => {
    if (!draft) return;
    if (draft.postcards.some((p) => p.sourceRefId === `weekly:${puzzle.day}`)) {
      onToast(`"${puzzle.title}" is already in this collection.`);
      return;
    }
    const nextItem: SeasonalPostcardItem = {
      id: `${draft.id}-w${Date.now().toString(36)}`,
      order: draft.postcards.length + 1,
      sourceType: 'weekly_archive',
      sourceRefId: `weekly:${puzzle.day}`,
      title: puzzle.title,
      town: puzzle.town,
      county: puzzle.county,
      caption: puzzle.story,
      credit: puzzle.credit,
      photo: puzzle.photo,
      art: puzzle.art,
      settings: puzzle.settings,
      seed: puzzle.seed,
      solverVerified: true,
    };
    setDraft({ ...draft, postcards: [...draft.postcards, nextItem] });
  };

  const addCommunityPostcardWithBoard = async (photo: CommunityPhoto) => {
    if (!draft) return;
    if (draft.postcards.some((p) => p.sourceRefId === `community:${photo.id}`)) {
      onToast(`"${photo.title}" is already in this collection.`);
      return;
    }
    setBusyBoardId(photo.id);
    try {
      // Reuse existing Weekly Neighbor Puzzle board generation + solver verification pipeline
      const settings = { ...DEFAULT_STUDIO };
      const photoMeta = {
        title: photo.title,
        town: photo.town || 'Iowa',
        county: photo.county,
        story: photo.story || `${photo.title} in ${photo.county}.`,
        credit: photo.credit,
        photo: photo.photo,
      };
      let art;
      try {
        const img = await loadImage(photo.photo);
        const swatches = photoSwatches(img);
        const suggestion = suggestInspirationDesign(photoMeta, swatches);
        art = inspiredArt(suggestion.id, settings.size, swatches, true).art;
      } catch {
        art = inspiredArt('barn', settings.size, [], false).art;
      }

      const itemId = `${draft.id}-c${Date.now().toString(36)}`;
      const tuned = tuneSeed(
        (seed) => ({
          ...makePhotoLevel(art, photoMeta, settings, seed),
          id: 950_000,
          key: `seasonal:${draft.id}:${itemId}`,
        }),
        101,
        10,
      );

      const nextItem: SeasonalPostcardItem = {
        id: itemId,
        order: draft.postcards.length + 1,
        sourceType: 'community',
        sourceRefId: `community:${photo.id}`,
        title: photo.title,
        town: photo.town || '',
        county: photo.county,
        caption: photo.story || `Neighbor postcard from ${photo.county}.`,
        credit: photo.credit,
        photo: photo.photo,
        art,
        settings,
        seed: tuned.seed,
        solverVerified: Boolean(tuned.check.solvable && tuned.check.engineOk),
      };
      setDraft({ ...draft, postcards: [...draft.postcards, nextItem] });
      onToast(
        nextItem.solverVerified
          ? `Added "${photo.title}" with solver-verified board (Seed #${tuned.seed}).`
          : `Added "${photo.title}" — click Verify Board or Playtest before publishing.`,
      );
    } finally {
      setBusyBoardId(null);
    }
  };

  const movePostcard = (idx: number, dir: -1 | 1) => {
    if (!draft) return;
    const target = idx + dir;
    if (target < 0 || target >= draft.postcards.length) return;
    const copy = [...draft.postcards];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setDraft({
      ...draft,
      postcards: copy.map((p, i) => ({ ...p, order: i + 1 })),
    });
  };

  const removePostcard = (id: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      postcards: draft.postcards
        .filter((p) => p.id !== id)
        .map((p, i) => ({ ...p, order: i + 1 })),
    });
  };

  const verifyPostcardSolver = (card: SeasonalPostcardItem) => {
    if (!draft) return;
    const lvl = buildSeasonalPlayableLevel(draft, card);
    if (!lvl) {
      onToast('Could not build board for this postcard.');
      return;
    }
    const res = checkLevel(lvl, 12);
    const ok = Boolean(res.solvable && res.engineOk);
    setDraft({
      ...draft,
      postcards: draft.postcards.map((p) =>
        p.id === card.id ? { ...p, solverVerified: ok } : p,
      ),
    });
    onToast(
      ok
        ? `"${card.title}" passed solver + real-engine replay verification!`
        : `"${card.title}" failed solver check — try another seed or board.`,
    );
  };

  const openPlaytest = (card: SeasonalPostcardItem) => {
    if (!draft) return;
    const lvl = buildSeasonalPlayableLevel(draft, card);
    if (!lvl) {
      onToast('No playable board attached to this postcard yet.');
      return;
    }
    setPlaytestLevel({
      level: lvl,
      postcardId: card.id,
      subtitle: `${draft.title} · #${card.order}`,
    });
  };

  const metrics = draft?.metrics ?? {
    startsCount: 0,
    postcardClearsCount: 0,
    liveCompletionsCount: 0,
    archiveCompletionsCount: 0,
  };
  const totalCompletions = metrics.liveCompletionsCount + metrics.archiveCompletionsCount;
  const completionRate =
    metrics.startsCount > 0 ? Math.round((totalCompletions / metrics.startsCount) * 100) : 0;

  return (
    <div className="adm-sc-layout">
      {/* Left Sidebar: Collections List & 12-Month Calendar Template Creator */}
      <aside className="adm-card adm-sc-sidebar">
        <div className="adm-row-between" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Collections ({collections.length})</h3>
          <button
            type="button"
            className="adm-btn adm-btn-ghost adm-btn-sm"
            onClick={() => void loadAll()}
            disabled={loading}
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        <div className="adm-sc-template-box">
          <span className="adm-sc-kicker">12-MONTH IOWA TEMPLATE</span>
          <div className="adm-sc-template-row">
            <select
              value={templateMonth}
              onChange={(e) => setTemplateMonth(Number(e.target.value))}
              aria-label="Select Iowa seasonal month template"
            >
              {IOWA_SEASONAL_CALENDAR_TEMPLATES.map((t) => (
                <option key={t.month} value={t.month}>
                  {String(t.month).padStart(2, '0')} · {t.defaultTitle}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={2025}
              max={2099}
              value={templateYear}
              onChange={(e) => setTemplateYear(Number(e.target.value) || 2027)}
              aria-label="Collection year"
              style={{ width: 76 }}
            />
          </div>
          <button
            type="button"
            className="adm-btn adm-btn-primary adm-btn-sm"
            style={{ width: '100%', marginTop: 6 }}
            onClick={handleCreateFromTemplate}
          >
            <Plus size={14} /> New Yearly Draft
          </button>
        </div>

        <div className="adm-sc-list">
          {collections.map((col) => {
            const eff = resolveEffectiveSeasonalStatus(col);
            const active = col.id === selectedId;
            return (
              <button
                key={col.id}
                type="button"
                className={`adm-sc-item ${active ? 'is-selected' : ''}`}
                onClick={() => {
                  setSelectedId(col.id);
                  setDraft(col);
                }}
              >
                <div className="adm-row-between">
                  <b>
                    {SEASONAL_THEMES[col.themeId]?.badgeEmoji ?? '📮'} {col.title}
                  </b>
                  <span className={`adm-pill status-${eff}`}>{eff}</span>
                </div>
                <small>
                  <code>{col.id}</code> · {col.startsOn} → {col.endsOn} · {col.postcards.length} cards
                </small>
              </button>
            );
          })}
          {!loading && collections.length === 0 && (
            <p className="adm-muted">No seasonal collections yet — create one from a template above.</p>
          )}
        </div>
      </aside>

      {/* Main Editor Column */}
      <section className="adm-sc-editor">
        {!draft ? (
          <div className="adm-card">
            <p className="adm-muted">Select or create a seasonal collection to begin.</p>
          </div>
        ) : (
          <>
            {/* Top Action Bar */}
            <div className="adm-card adm-sc-actions-bar">
              <div>
                <h2 style={{ margin: 0 }}>{draft.title}</h2>
                <small className="adm-muted">
                  ID: <code>{draft.id}</code> · Stored: <b>{draft.status}</b> · Effective CT:{' '}
                  <b>{resolveEffectiveSeasonalStatus(draft)}</b>
                </small>
              </div>
              <div className="adm-row-gap" style={{ flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="adm-btn adm-btn-ghost adm-btn-sm"
                  onClick={() => setPreviewOpen(true)}
                >
                  <Eye size={14} /> Preview Album
                </button>
                <button
                  type="button"
                  className="adm-btn adm-btn-primary adm-btn-sm"
                  disabled={saving}
                  onClick={() => void handleSave()}
                >
                  <Save size={14} /> {saving ? 'Saving…' : 'Save'}
                </button>
                {draft.status !== 'scheduled' && (
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost adm-btn-sm"
                    disabled={saving}
                    onClick={() => void handleSave('scheduled')}
                  >
                    <Calendar size={14} /> Schedule
                  </button>
                )}
                {draft.status !== 'active' && (
                  <button
                    type="button"
                    className="adm-btn adm-btn-primary adm-btn-sm"
                    disabled={saving}
                    onClick={() => void handleSave('active')}
                  >
                    <Sparkles size={14} /> Publish Live
                  </button>
                )}
                {draft.status !== 'archived' && (
                  <button
                    type="button"
                    className="adm-btn adm-btn-ghost adm-btn-sm"
                    disabled={saving}
                    onClick={() => void handleSave('archived')}
                  >
                    <Archive size={14} /> Archive
                  </button>
                )}
                <button
                  type="button"
                  className="adm-btn adm-btn-danger adm-btn-sm"
                  disabled={saving}
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            {/* Collection Participation Analytics */}
            <div className="adm-sc-metrics-grid">
              <div className="adm-card adm-sc-metric">
                <span>Collection Starts</span>
                <strong>{metrics.startsCount.toLocaleString()}</strong>
              </div>
              <div className="adm-card adm-sc-metric">
                <span>Postcard Clears</span>
                <strong>{metrics.postcardClearsCount.toLocaleString()}</strong>
              </div>
              <div className="adm-card adm-sc-metric">
                <span>Live Event Completions</span>
                <strong>{metrics.liveCompletionsCount.toLocaleString()}</strong>
              </div>
              <div className="adm-card adm-sc-metric">
                <span>Archive Completions</span>
                <strong>{metrics.archiveCompletionsCount.toLocaleString()}</strong>
                <small>{completionRate}% overall finish rate</small>
              </div>
            </div>

            {/* Metadata, Dates, Stamp, Cosmetic & Optional Sponsor */}
            <div className="adm-card adm-sc-form-grid">
              <label className="adm-field">
                <span>Yearly Collection ID (unique per year)</span>
                <input
                  value={draft.id}
                  onChange={(e) => setDraft({ ...draft, id: e.target.value })}
                />
              </label>
              <label className="adm-field">
                <span>Year</span>
                <input
                  type="number"
                  value={draft.year}
                  onChange={(e) => setDraft({ ...draft, year: Number(e.target.value) || 2026 })}
                />
              </label>
              <label className="adm-field">
                <span>Title</span>
                <input
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                />
              </label>
              <label className="adm-field">
                <span>Theme Palette</span>
                <select
                  value={draft.themeId}
                  onChange={(e) => setDraft({ ...draft, themeId: e.target.value as SeasonalThemeId })}
                >
                  {Object.values(SEASONAL_THEMES).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.badgeEmoji} {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="adm-field">
                <span>Start Date (America/Chicago)</span>
                <input
                  type="date"
                  value={draft.startsOn}
                  onChange={(e) => setDraft({ ...draft, startsOn: e.target.value })}
                />
              </label>
              <label className="adm-field">
                <span>End Date (America/Chicago)</span>
                <input
                  type="date"
                  value={draft.endsOn}
                  onChange={(e) => setDraft({ ...draft, endsOn: e.target.value })}
                />
              </label>
              <label className="adm-field" style={{ gridColumn: '1 / -1' }}>
                <span>Subtitle</span>
                <input
                  value={draft.subtitle}
                  onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
                />
              </label>
              <label className="adm-field" style={{ gridColumn: '1 / -1' }}>
                <span>Scrapbook Description</span>
                <textarea
                  rows={2}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                />
              </label>
              <label className="adm-field">
                <span>
                  <Award size={12} /> Passport Stamp ID
                </span>
                <input
                  value={draft.stampId}
                  onChange={(e) => setDraft({ ...draft, stampId: e.target.value })}
                />
              </label>
              <label className="adm-field">
                <span>Passport Stamp Title</span>
                <input
                  value={draft.stampTitle}
                  onChange={(e) => setDraft({ ...draft, stampTitle: e.target.value })}
                />
              </label>
              <label className="adm-field">
                <span>Optional Wardrobe Cosmetic Reward (100% Cosmetic)</span>
                <select
                  value={draft.rewardCosmeticId ?? ''}
                  onChange={(e) =>
                    setDraft({ ...draft, rewardCosmeticId: e.target.value || null })
                  }
                >
                  <option value="">None (Stamp &amp; Coins only)</option>
                  {seasonalCosmetics.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.slot})
                    </option>
                  ))}
                </select>
              </label>
              <label className="adm-field">
                <span>Optional Seasonal Sponsor (Header / Completion Only)</span>
                <select
                  value={draft.sponsorId ?? ''}
                  onChange={(e) => {
                    const spId = e.target.value || null;
                    const matchedFlight = spId
                      ? flights.find((f) => f.sponsorId === spId && f.status === 'active')
                      : null;
                    setDraft({
                      ...draft,
                      sponsorId: spId,
                      sponsorshipId: matchedFlight?.id ?? null,
                    });
                  }}
                >
                  <option value="">Unsponsored (collapses cleanly)</option>
                  {clearedSponsors.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} ({sp.homeCounty})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Postcard Lineup (Reorder, Solver Check, Isolated Playtest) */}
            <div className="adm-card">
              <div className="adm-row-between" style={{ marginBottom: 10 }}>
                <div>
                  <h3 style={{ margin: 0 }}>
                    Collection Postcards ({draft.postcards.length} / 8–15 recommended)
                  </h3>
                  <small className="adm-muted">
                    Reused puzzles never duplicate first-clear Pop Cans. Playtest any board in isolation.
                  </small>
                </div>
              </div>

              {draft.postcards.length === 0 ? (
                <p className="adm-muted">Add postcards from the verified Official, Weekly, or Community library below.</p>
              ) : (
                <div className="adm-sc-cards">
                  {draft.postcards.map((card, idx) => (
                    <div key={card.id} className="adm-sc-postcard-row">
                      <span className="adm-sc-order">#{idx + 1}</span>
                      {card.photo ? (
                        <img
                          src={resolvePreviewImg(card.photo)}
                          alt={card.title}
                          className="adm-sc-thumb"
                        />
                      ) : (
                        <div className="adm-sc-thumb adm-sc-thumb-empty">No img</div>
                      )}
                      <div className="adm-sc-card-info">
                        <b>{card.title}</b>
                        <small>
                          {card.county} · {card.sourceType} · {card.credit}
                        </small>
                        <span
                          className={`adm-pill ${card.solverVerified ? 'status-active' : 'status-draft'}`}
                        >
                          {card.solverVerified ? 'Solver Verified' : 'Unverified'}
                        </span>
                      </div>
                      <div className="adm-row-gap">
                        <button
                          type="button"
                          className="adm-btn adm-btn-ghost adm-btn-sm"
                          disabled={idx === 0}
                          onClick={() => movePostcard(idx, -1)}
                          aria-label="Move up"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          className="adm-btn adm-btn-ghost adm-btn-sm"
                          disabled={idx === draft.postcards.length - 1}
                          onClick={() => movePostcard(idx, 1)}
                          aria-label="Move down"
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          className="adm-btn adm-btn-ghost adm-btn-sm"
                          onClick={() => verifyPostcardSolver(card)}
                        >
                          <CheckCircle2 size={13} /> Verify
                        </button>
                        <button
                          type="button"
                          className="adm-btn adm-btn-primary adm-btn-sm"
                          onClick={() => openPlaytest(card)}
                        >
                          <Play size={13} /> Playtest
                        </button>
                        <button
                          type="button"
                          className="adm-btn adm-btn-danger adm-btn-sm"
                          onClick={() => removePostcard(card.id)}
                          aria-label="Remove postcard"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Verified Photo & Board Picker (Reuses Official LEVELS, Weekly Archive & Approved Community Photos) */}
            <div className="adm-card">
              <div className="adm-row-between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                <div className="adm-row-gap">
                  <button
                    type="button"
                    className={`adm-btn adm-btn-sm ${sourceTab === 'official' ? 'adm-btn-primary' : 'adm-btn-ghost'}`}
                    onClick={() => setSourceTab('official')}
                  >
                    Official Levels ({LEVELS.filter((l) => l.photo).length})
                  </button>
                  <button
                    type="button"
                    className={`adm-btn adm-btn-sm ${sourceTab === 'weekly' ? 'adm-btn-primary' : 'adm-btn-ghost'}`}
                    onClick={() => setSourceTab('weekly')}
                  >
                    Past Weekly Puzzles ({featuredPuzzles.length})
                  </button>
                  <button
                    type="button"
                    className={`adm-btn adm-btn-sm ${sourceTab === 'community' ? 'adm-btn-primary' : 'adm-btn-ghost'}`}
                    onClick={() => setSourceTab('community')}
                  >
                    Approved Community ({communityPhotos.length})
                  </button>
                </div>
                <input
                  type="search"
                  placeholder="Filter by landmark or county…"
                  value={sourceSearch}
                  onChange={(e) => setSourceSearch(e.target.value)}
                  style={{ minWidth: 200 }}
                />
              </div>

              {sourceTab === 'official' && (
                <div className="adm-sc-picker-grid">
                  {filteredOfficialLevels.slice(0, 24).map((lvl) => (
                    <div key={lvl.key} className="adm-sc-pick-card">
                      {lvl.photo && (
                        <img src={resolvePreviewImg(lvl.photo)} alt={lvl.name} />
                      )}
                      <div>
                        <b>{lvl.name}</b>
                        <small>{lvl.county}</small>
                      </div>
                      <button
                        type="button"
                        className="adm-btn adm-btn-ghost adm-btn-sm"
                        onClick={() => addOfficialPostcard(lvl)}
                      >
                        <Plus size={12} /> Add
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {sourceTab === 'weekly' && (
                <div className="adm-sc-picker-grid">
                  {filteredWeeklyPuzzles.map((puzzle) => (
                    <div key={puzzle.day} className="adm-sc-pick-card">
                      {puzzle.photo && <img src={puzzle.photo} alt={puzzle.title} />}
                      <div>
                        <b>{puzzle.title}</b>
                        <small>
                          {puzzle.county} · {puzzle.day}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="adm-btn adm-btn-ghost adm-btn-sm"
                        onClick={() => addWeeklyPostcard(puzzle)}
                      >
                        <Plus size={12} /> Add
                      </button>
                    </div>
                  ))}
                  {filteredWeeklyPuzzles.length === 0 && (
                    <p className="adm-muted">No scheduled Weekly Neighbor Puzzles found.</p>
                  )}
                </div>
              )}

              {sourceTab === 'community' && (
                <div className="adm-sc-picker-grid">
                  {filteredCommunityPhotos.map((photo) => (
                    <div key={photo.id} className="adm-sc-pick-card">
                      <img src={photo.photo} alt={photo.title} />
                      <div>
                        <b>{photo.title}</b>
                        <small>
                          {photo.county} · {photo.credit}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="adm-btn adm-btn-primary adm-btn-sm"
                        disabled={busyBoardId === photo.id}
                        onClick={() => void addCommunityPostcardWithBoard(photo)}
                      >
                        <Wand2 size={12} />{' '}
                        {busyBoardId === photo.id ? 'Generating…' : 'Generate & Add'}
                      </button>
                    </div>
                  ))}
                  {filteredCommunityPhotos.length === 0 && (
                    <p className="adm-muted">No approved community photos found.</p>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {/* Isolated Playtest Modal (Zero Player Side Effects) */}
      {playtestLevel && (
        <AdminPlaytestModal
          level={playtestLevel.level}
          subtitle={playtestLevel.subtitle}
          onVerified={(seed) => {
            if (!draft) return;
            setDraft({
              ...draft,
              postcards: draft.postcards.map((p) =>
                p.id === playtestLevel.postcardId
                  ? { ...p, seed, solverVerified: true }
                  : p,
              ),
            });
            onToast(`Marked board verified in isolated playtest (Seed #${seed}).`);
          }}
          onClose={() => setPlaytestLevel(null)}
        />
      )}

      {/* Player-Facing Album Preview */}
      {previewOpen && draft && (
        <SeasonalAlbumModal
          collection={draft}
          seasonalProgress={defaultSeasonalProgress()}
          sponsorBundle={previewSponsorBundle}
          previewMode
          onClose={() => setPreviewOpen(false)}
        />
      )}

      {/* Confirm Delete Dialog */}
      {confirmDelete && draft && (
        <ConfirmDialog
          title={`Delete "${draft.title}"?`}
          description={`This removes "${draft.id}" from seasonal collections. Players who already earned its permanent Passport stamp keep their stamp.`}
          confirmLabel="Delete Collection"
          tone="danger"
          busy={saving}
          onConfirm={() => void handleDelete()}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </div>
  );
}
