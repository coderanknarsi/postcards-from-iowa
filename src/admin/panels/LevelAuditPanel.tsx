import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, ExternalLink, RotateCcw, Search, ZoomIn, X } from 'lucide-react';
import type { Level } from '../../game';
import { LEVELS } from '../../levels';
import photoCreditsRaw from '../../photo-credits.json';

type PhotoCreditEntry = {
  title?: string;
  author?: string;
  license?: string;
  source?: string;
  credit?: string;
};

type AuditFlag = 'MISSING_PHOTO' | 'DUPLICATE_PHOTO' | 'BW_PHOTO' | 'TITLE_MISMATCH' | 'SLUG_MISMATCH';
type FilterMode = 'all' | 'flagged' | 'DUPLICATE_PHOTO' | 'BW_PHOTO' | 'TITLE_MISMATCH' | 'mine';
type TriageKind = 'Bad Photo' | 'Bad Pixel Art' | 'Both Wrong';

interface UserTriageEntry {
  kind?: TriageKind | '';
  note?: string;
}

const AUDIT_STORAGE_KEY = 'postcards-admin:level-art-audit:v1';
const photoCredits = photoCreditsRaw as Record<string, PhotoCreditEntry>;

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'over', 'near', 'view', 'old', 'new',
  'iowa', 'county', 'state', 'park', 'historic', 'historical', 'museum', 'city', 'town',
  'lake', 'river', 'creek', 'trail', 'file', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'tif',
  'usa', 'lccn', 'area', 'site', 'center', 'hall', 'house', 'building', 'district',
  'national', 'preserve', 'monument', 'memorial', 'north', 'south', 'east', 'west',
  'upper', 'lower', 'little', 'big', 'great', 'des', 'moines', 'september', 'december',
  'october', 'november', 'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
]);

const CONFLICT_WORDS = [
  'bridge', 'mammoth', 'courthouse', 'cabin', 'lighthouse', 'waterfall', 'barn',
  'church', 'school', 'train', 'locomotive', 'depot', 'coaster', 'tulip', 'windmill',
  'prairie', 'tractor', 'corn', 'cemetery', 'capitol', 'theatre', 'theater', 'opera',
  'hotel', 'library', 'mill', 'dam', 'lock', 'boat', 'steamboat', 'sailboat', 'sailing',
  'houseboat', 'passengers', 'ferris', 'stadium', 'fair', 'village', 'grotto',
];

function tokenizeKeywords(text?: string | null): string[] {
  if (!text) return [];
  return String(text)
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 3 && !/^\d+$/.test(tok) && !STOPWORDS.has(tok));
}

function loadSavedTriage(): Record<string, UserTriageEntry> {
  try {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, UserTriageEntry>) : {};
  } catch {
    return {};
  }
}

function saveTriage(state: Record<string, UserTriageEntry>) {
  try {
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues.
  }
}

const BoardPreviewSvg = memo(function BoardPreviewSvg({
  board,
  palette,
}: {
  board: number[][];
  palette: Record<number, string>;
}) {
  const size = board.length;
  const spans = useMemo(() => {
    const list: Array<{ x: number; y: number; w: number; fill: string }> = [];
    for (let r = 0; r < size; r += 1) {
      const row = board[r];
      let c = 0;
      while (c < row.length) {
        const colorId = row[c];
        if (!colorId || colorId <= 0) {
          c += 1;
          continue;
        }
        let end = c + 1;
        while (end < row.length && row[end] === colorId) {
          end += 1;
        }
        list.push({ x: c, y: r, w: end - c, fill: palette[colorId] ?? '#888888' });
        c = end;
      }
    }
    return list;
  }, [board, palette, size]);

  return (
    <svg
      className="adm-audit-board-svg"
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`${size} by ${size} pixel board`}
    >
      <rect width={size} height={size} fill="#f3e3c3" />
      {spans.map((sp, idx) => (
        <rect key={idx} x={sp.x} y={sp.y} width={sp.w} height={1} fill={sp.fill} />
      ))}
    </svg>
  );
});

interface BaseLevelAuditRecord {
  level: Level;
  photoSrc: string | null;
  photoSlug: string;
  wikimediaTitle: string | null;
  sourceUrl: string | null;
  credit: string | null;
  boardSize: number;
  colorCount: number;
  hasCutout: boolean;
  duplicateWith: Array<{ id: number; name: string }>;
  staticFlags: AuditFlag[];
  staticNotes: string[];
}

export function LevelAuditPanel({ onToast }: { onToast: (msg: string) => void }) {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [countyFilter, setCountyFilter] = useState('');
  const [query, setQuery] = useState('');
  const [triage, setTriage] = useState<Record<string, UserTriageEntry>>(() => loadSavedTriage());
  const [bwMap, setBwMap] = useState<Record<number, number>>({});
  const [brokenPhotos, setBrokenPhotos] = useState<Record<number, boolean>>({});
  const [zoomed, setZoomed] = useState<{ src: string; caption: string } | null>(null);
  const satCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const baseRecords = useMemo<BaseLevelAuditRecord[]>(() => {
    const usage = new Map<string, Array<{ id: number; name: string }>>();
    for (const level of LEVELS) {
      if (!level.photo) continue;
      const list = usage.get(level.photo) ?? [];
      list.push({ id: level.id, name: level.name });
      usage.set(level.photo, list);
    }

    return LEVELS.map((level) => {
      const photo = level.photo ?? null;
      const photoSrc = photo ? `/${photo.replace(/^\/+/, '')}` : null;
      const photoSlug = photo ? photo.replace(/^postcards\//, '').replace(/\.[a-z0-9]+$/i, '') : '';
      const creditInfo = photoSlug ? photoCredits[photoSlug] ?? null : null;
      const wikimediaTitle = creditInfo?.title ?? null;
      const sourceUrl = creditInfo?.source ?? null;
      const credit = creditInfo?.credit ?? level.photoCredit ?? null;

      const countyClean = String(level.county ?? '').replace(/\s+County$/i, '').toLowerCase();
      const boardSize = level.board.length;
      const colorCount = new Set(level.board.flat().filter((c) => c > 0)).size;
      const hasCutout = level.board.some((row) => row.includes(0));

      const staticFlags: AuditFlag[] = [];
      const staticNotes: string[] = [];

      if (!photo) {
        staticFlags.push('MISSING_PHOTO');
        staticNotes.push('No photo path set on level');
      }

      const duplicateWith = photo ? (usage.get(photo) ?? []).filter((s) => s.id !== level.id) : [];
      if (duplicateWith.length > 0) {
        staticFlags.push('DUPLICATE_PHOTO');
        staticNotes.push(`Shared with ${duplicateWith.map((s) => `#${s.id} ${s.name}`).join(', ')}`);
      }

      const locationOnlyTokens = new Set([
        ...tokenizeKeywords(level.location),
        ...(countyClean ? countyClean.split(/\s+/).filter((t) => t.length >= 3) : []),
        'okoboji', 'des', 'moines', 'iowa',
      ]);
      const levelNameTokens = tokenizeKeywords(level.name);
      const levelSubjectTokens = levelNameTokens.filter((t) => !locationOnlyTokens.has(t));
      const checkTokens = levelSubjectTokens.length > 0 ? levelSubjectTokens : levelNameTokens;

      if (wikimediaTitle && wikimediaTitle !== 'Original illustration') {
        const wikiTokens = tokenizeKeywords(wikimediaTitle);
        const slugTokens = tokenizeKeywords(photoSlug);
        const combinedTargetTokens = new Set([...wikiTokens, ...slugTokens]);
        const wikiJoined = wikimediaTitle.toLowerCase().replace(/[^a-z0-9]/g, '');

        const wikiMatchesToken = (t: string) => wikiTokens.includes(t) || wikiJoined.includes(t);
        const anyMatchesToken = (t: string) => combinedTargetTokens.has(t) || wikiJoined.includes(t);

        const subjectOverlap = checkTokens.filter(anyMatchesToken);
        const wikiOnlyOverlap = checkTokens.filter(wikiMatchesToken);

        const wikiLower = wikimediaTitle.toLowerCase();
        const levelLower = `${level.name} ${level.location} ${level.history ?? ''}`.toLowerCase();
        const conflictingSubjects = CONFLICT_WORDS.filter((word) => {
          if (word === 'mill' && levelLower.includes('windmill')) return false;
          const inWiki = new RegExp(`\\b${word}\\b`, 'i').test(wikiLower);
          const inLevel = new RegExp(`\\b${word}\\b`, 'i').test(levelLower);
          return inWiki && !inLevel;
        });

        if (
          wikiOnlyOverlap.length === 0 ||
          (subjectOverlap.length === 0 && checkTokens.length > 0) ||
          (conflictingSubjects.length > 0 && wikiOnlyOverlap.length < Math.min(2, checkTokens.length))
        ) {
          staticFlags.push('TITLE_MISMATCH');
          if (conflictingSubjects.length > 0) {
            staticNotes.push(
              `Wikimedia title "${wikimediaTitle}" mentions "${conflictingSubjects.join(', ')}" not in "${level.name}"`,
            );
          } else {
            staticNotes.push(`Subject keywords (${checkTokens.join(', ')}) missing from "${wikimediaTitle}"`);
          }
        }
      }

      if (photoSlug) {
        const slugSubjectTokens = tokenizeKeywords(photoSlug).filter((t) => !locationOnlyTokens.has(t));
        if (slugSubjectTokens.length > 0 && checkTokens.length > 0) {
          const slugOverlap = checkTokens.filter((t) => slugSubjectTokens.includes(t));
          const cleanNameLower = level.name.toLowerCase();
          const slugConflicts = CONFLICT_WORDS.filter(
            (w) =>
              new RegExp(`\\b${w}\\b`, 'i').test(photoSlug.replace(/-/g, ' ')) &&
              !new RegExp(`\\b${w}\\b`, 'i').test(cleanNameLower),
          );
          if (
            slugOverlap.length === 0 &&
            (slugConflicts.length > 0 || staticFlags.includes('TITLE_MISMATCH') || staticFlags.includes('DUPLICATE_PHOTO'))
          ) {
            staticFlags.push('SLUG_MISMATCH');
            staticNotes.push(`Photo slug "${photoSlug}" does not match "${level.name}"`);
          }
        }
      }

      return {
        level,
        photoSrc,
        photoSlug,
        wikimediaTitle,
        sourceUrl,
        credit,
        boardSize,
        colorCount,
        hasCutout,
        duplicateWith,
        staticFlags,
        staticNotes,
      };
    });
  }, []);

  useEffect(() => {
    saveTriage(triage);
  }, [triage]);

  const measurePhotoSaturation = (levelId: number, imgEl: HTMLImageElement) => {
    try {
      let canvas = satCanvasRef.current;
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        satCanvasRef.current = canvas;
      }
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.clearRect(0, 0, 32, 32);
      ctx.drawImage(imgEl, 0, 0, 32, 32);
      const { data } = ctx.getImageData(0, 0, 32, 32);
      let satSum = 0;
      const total = data.length / 4;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        satSum += (mx - mn) / Math.max(1, mx);
      }
      const meanSat = satSum / Math.max(1, total);
      if (meanSat < 0.085) {
        setBwMap((prev) => (prev[levelId] !== undefined ? prev : { ...prev, [levelId]: Number(meanSat.toFixed(3)) }));
      }
    } catch {
      // Ignore canvas readback failures if any image fails to decode.
    }
  };

  const enriched = useMemo(() => {
    return baseRecords.map((rec) => {
      const flags = [...rec.staticFlags];
      const notes = [...rec.staticNotes];
      const sat = bwMap[rec.level.id];
      if (sat !== undefined) {
        flags.push('BW_PHOTO');
        notes.push(`Low color saturation (${sat.toFixed(3)}) — likely B&W / archival`);
      }
      if (brokenPhotos[rec.level.id] && !flags.includes('MISSING_PHOTO')) {
        flags.push('MISSING_PHOTO');
        notes.push(`Failed to load image at ${rec.photoSrc}`);
      }
      return { ...rec, flags, notes };
    });
  }, [baseRecords, bwMap, brokenPhotos]);

  const counties = useMemo(() => Array.from(new Set(LEVELS.map((l) => l.county))), []);

  const counts = useMemo(() => {
    let autoFlagged = 0;
    let duplicates = 0;
    let bw = 0;
    let titleMismatch = 0;
    let userFlagged = 0;
    for (const item of enriched) {
      if (item.flags.length > 0) autoFlagged += 1;
      if (item.flags.includes('DUPLICATE_PHOTO')) duplicates += 1;
      if (item.flags.includes('BW_PHOTO')) bw += 1;
      if (item.flags.includes('TITLE_MISMATCH')) titleMismatch += 1;
      const u = triage[String(item.level.id)];
      if (u && (u.kind || u.note?.trim())) userFlagged += 1;
    }
    return { autoFlagged, duplicates, bw, titleMismatch, userFlagged };
  }, [enriched, triage]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enriched.filter((rec) => {
      const u = triage[String(rec.level.id)];
      const hasUser = Boolean(u && (u.kind || u.note?.trim()));

      if (filter === 'flagged' && rec.flags.length === 0) return false;
      if (filter === 'mine' && !hasUser) return false;
      if (filter !== 'all' && filter !== 'flagged' && filter !== 'mine' && !rec.flags.includes(filter)) return false;

      if (countyFilter && rec.level.county !== countyFilter) return false;
      if (q) {
        const hay = `${rec.level.id} ${rec.level.name} ${rec.level.location} ${rec.level.county} ${rec.level.photo ?? ''} ${rec.wikimediaTitle ?? ''} ${rec.notes.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enriched, filter, countyFilter, query, triage]);

  const setCardKind = (levelId: number, nextKind: TriageKind) => {
    const key = String(levelId);
    setTriage((prev) => {
      const cur = prev[key] ?? {};
      const updatedKind = cur.kind === nextKind ? '' : nextKind;
      const next = { ...prev };
      if (!updatedKind && !cur.note?.trim()) delete next[key];
      else next[key] = { ...cur, kind: updatedKind };
      return next;
    });
  };

  const setCardNote = (levelId: number, note: string) => {
    const key = String(levelId);
    setTriage((prev) => {
      const cur = prev[key] ?? {};
      const next = { ...prev };
      if (!cur.kind && !note.trim()) delete next[key];
      else next[key] = { ...cur, note };
      return next;
    });
  };

  const handleCopyFixList = async () => {
    const lines = ['# Level Art & Photo Fix List', ''];
    for (const rec of enriched) {
      const entry = triage[String(rec.level.id)];
      if (!entry || (!entry.kind && !entry.note?.trim())) continue;
      const label = entry.kind || 'Note';
      const detail = entry.note?.trim() ? ` — ${entry.note.trim()}` : '';
      lines.push(
        `- **Level #${rec.level.id} (${rec.level.key})** — ${rec.level.name} (${rec.level.county}): [${label}]${detail}`,
      );
    }
    if (lines.length === 2) {
      onToast('Flag at least one level first ("Bad Photo", "Bad Pixel Art", or "Both Wrong").');
      return;
    }
    const md = lines.join('\n');
    try {
      await navigator.clipboard.writeText(md);
      onToast(`Copied ${lines.length - 2} flagged level(s) to clipboard!`);
    } catch {
      window.prompt('Copy this Markdown fix list:', md);
    }
  };

  return (
    <div className="adm-col-stack">
      <section className="adm-card">
        <div className="adm-card-head">
          <div>
            <h3>Campaign Level Photo vs. Pixel-Art Audit ({LEVELS.length} Levels)</h3>
            <p className="adm-muted" style={{ margin: '4px 0 0' }}>
              Compare each landmark&apos;s real reference photo side-by-side against the generated pixel-art board.{' '}
              <b>{visible.length}</b> shown · <b>{counts.autoFlagged}</b> auto-flagged.
            </p>
          </div>
          <div className="adm-row-gap">
            <button type="button" className="adm-btn adm-btn-primary adm-btn-sm" onClick={() => void handleCopyFixList()}>
              <Copy size={14} /> Copy Fix List ({counts.userFlagged})
            </button>
            <button
              type="button"
              className="adm-btn adm-btn-ghost adm-btn-sm"
              disabled={counts.userFlagged === 0}
              onClick={() => {
                setTriage({});
                onToast('Cleared your local audit flags.');
              }}
            >
              <RotateCcw size={14} /> Reset Flags
            </button>
          </div>
        </div>

        <div className="adm-audit-toolbar">
          <div className="adm-audit-pills" role="tablist" aria-label="Audit filters">
            {(
              [
                ['all', `All (${LEVELS.length})`],
                ['flagged', `Auto-Flagged (${counts.autoFlagged})`],
                ['DUPLICATE_PHOTO', `Duplicates (${counts.duplicates})`],
                ['BW_PHOTO', `B&W Photos (${counts.bw})`],
                ['TITLE_MISMATCH', `Title Mismatches (${counts.titleMismatch})`],
                ['mine', `My Flagged Fixes (${counts.userFlagged})`],
              ] as Array<[FilterMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className={`adm-audit-pill ${filter === mode ? 'on' : ''}`}
                onClick={() => setFilter(mode)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="adm-row-gap" style={{ flexWrap: 'wrap' }}>
            <label className="adm-field" style={{ minWidth: 180 }}>
              <select value={countyFilter} onChange={(e) => setCountyFilter(e.target.value)} aria-label="Filter by county">
                <option value="">All Counties (10)</option>
                {counties.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="adm-field adm-audit-search">
              <Search size={14} />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, photo, Wikimedia..."
              />
            </label>
          </div>
        </div>
      </section>

      <div className="adm-audit-grid">
        {visible.map((rec) => {
          const u = triage[String(rec.level.id)];
          const hasUser = Boolean(u && (u.kind || u.note?.trim()));
          return (
            <article
              key={rec.level.id}
              className={`adm-card adm-audit-card ${rec.flags.length > 0 ? 'has-auto-flag' : ''} ${hasUser ? 'has-user-flag' : ''}`}
            >
              <div className="adm-audit-head">
                <div>
                  <div className="adm-audit-meta">
                    <span className="adm-rank-pill">#{rec.level.id}</span>
                    <span className="adm-tag-pill">{rec.level.county}</span>
                    <span className="adm-tag-pill">{rec.level.difficulty.tier}</span>
                  </div>
                  <h4>{rec.level.name}</h4>
                  <small className="adm-muted">
                    {rec.level.location} · <code>{rec.level.key}</code>
                  </small>
                </div>
                <div className="adm-audit-badges">
                  {rec.flags.length === 0 ? (
                    <span className="adm-tag-pill is-ok">Clean Match</span>
                  ) : (
                    rec.flags.map((flag) => (
                      <span
                        key={flag}
                        className={`adm-tag-pill ${flag === 'MISSING_PHOTO' || flag === 'TITLE_MISMATCH' ? 'is-err' : 'is-warn'}`}
                        title={rec.notes.join(' | ')}
                      >
                        {flag === 'DUPLICATE_PHOTO'
                          ? `Dup (${rec.duplicateWith.map((s) => `#${s.id}`).join(', ')})`
                          : flag === 'BW_PHOTO'
                            ? `B&W (${bwMap[rec.level.id]?.toFixed(2) ?? '?'})`
                            : flag === 'TITLE_MISMATCH'
                              ? 'Title Mismatch'
                              : flag === 'SLUG_MISMATCH'
                                ? 'Slug Mismatch'
                                : 'Missing Photo'}
                      </span>
                    ))
                  )}
                </div>
              </div>

              <p className="adm-audit-history">{rec.level.history}</p>

              <div className="adm-audit-compare">
                <div className="adm-audit-pane">
                  <div className="adm-audit-pane-label">Real-Life Reference Photo</div>
                  <div className="adm-audit-media">
                    {rec.photoSrc && !brokenPhotos[rec.level.id] ? (
                      <button
                        type="button"
                        className="adm-audit-zoom-btn"
                        onClick={() =>
                          setZoomed({
                            src: rec.photoSrc!,
                            caption: `#${rec.level.id} · ${rec.level.name} (${rec.level.county})`,
                          })
                        }
                        title="Click to enlarge photo"
                      >
                        <img
                          src={rec.photoSrc}
                          alt={rec.level.name}
                          loading="lazy"
                          onLoad={(e) => measurePhotoSaturation(rec.level.id, e.currentTarget)}
                          onError={() =>
                            setBrokenPhotos((prev) =>
                              prev[rec.level.id] ? prev : { ...prev, [rec.level.id]: true },
                            )
                          }
                        />
                        <span className="adm-audit-zoom-chip">
                          <ZoomIn size={12} /> Zoom
                        </span>
                      </button>
                    ) : (
                      <div className="adm-empty">No photo found at {rec.photoSrc ?? 'level.photo'}</div>
                    )}
                  </div>
                  <div className="adm-audit-pane-foot">
                    <div>
                      <b>Path:</b> <code>{rec.level.photo ?? 'none'}</code>
                    </div>
                    <div>
                      <b>Wikimedia:</b>{' '}
                      {rec.wikimediaTitle ? (
                        rec.sourceUrl ? (
                          <a href={rec.sourceUrl} target="_blank" rel="noopener noreferrer">
                            {rec.wikimediaTitle} <ExternalLink size={10} />
                          </a>
                        ) : (
                          rec.wikimediaTitle
                        )
                      ) : (
                        <em>No credit metadata</em>
                      )}
                    </div>
                  </div>
                </div>

                <div className="adm-audit-pane">
                  <div className="adm-audit-pane-label">Generated Pixel-Art Board</div>
                  <div className="adm-audit-media adm-audit-board-box">
                    <BoardPreviewSvg board={rec.level.board} palette={rec.level.palette} />
                  </div>
                  <div className="adm-audit-pane-foot">
                    <div>
                      <b>Grid:</b> {rec.boardSize}×{rec.boardSize} · <b>Colors:</b> {rec.colorCount}
                    </div>
                    <div>
                      <b>Cutout:</b> {rec.hasCutout ? 'Yes' : 'No (Full Grid)'}
                    </div>
                  </div>
                </div>
              </div>

              {rec.notes.length > 0 && (
                <ul className="adm-audit-notes">
                  {rec.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              )}

              <div className="adm-audit-triage">
                <div className="adm-audit-triage-btns">
                  {(['Bad Photo', 'Bad Pixel Art', 'Both Wrong'] as TriageKind[]).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      className={`adm-btn adm-btn-sm ${u?.kind === kind ? 'adm-btn-danger' : 'adm-btn-ghost'}`}
                      onClick={() => setCardKind(rec.level.id, kind)}
                    >
                      {kind}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  className="adm-audit-note-input"
                  value={u?.note ?? ''}
                  onChange={(e) => setCardNote(rec.level.id, e.target.value)}
                  placeholder="Optional fix note (saved on this browser)..."
                />
              </div>
            </article>
          );
        })}
      </div>

      {zoomed && (
        <div
          className="adm-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomed(null)}
        >
          <div className="adm-modal-card adm-audit-lightbox" onClick={(e) => e.stopPropagation()}>
            <div className="adm-card-head">
              <b>{zoomed.caption}</b>
              <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={() => setZoomed(null)}>
                <X size={15} /> Close
              </button>
            </div>
            <img src={zoomed.src} alt={zoomed.caption} className="adm-audit-lightbox-img" />
          </div>
        </div>
      )}
    </div>
  );
}
