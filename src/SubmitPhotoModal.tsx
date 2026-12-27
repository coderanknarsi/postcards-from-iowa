import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  Clock,
  ImagePlus,
  Mail,
  MapPin,
  Maximize2,
  Minimize2,
  Move,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  X,
  XCircle,
} from 'lucide-react';
import iowaMap from './iowa-map.json';
import {
  cropRect,
  DEFAULT_CROP,
  loadImage,
  loadImageFile,
  MIN_PHOTO_SIDE,
  normalizePhoto,
  type CropSettings,
} from './photoToLevel';
import {
  getOrCreatePublicAuthorKey,
  isSubmissionUploading,
  submissionService,
  type PhotoSubmission,
} from './submissions';
import { supabaseConfigured } from './supabase';
import type { ArtFile } from './levels';
import { APP_NAME, DEFAULT_STATE_CODE, MIDWEST_STATES } from './brand';
import { trackPhotoSubmitted } from './analytics';
import { CAPTURED_SEASON_OPTIONS, chicagoMonthAndYear, rotatingSeasonalPrompt } from './communityPrompts';
import { formatWeekRange } from './featured';
import {
  PHOTO_APPROVED_COINS,
  PHOTO_APPROVED_DIESEL,
  PHOTO_FEATURED_BONUS_COINS,
  todayDateKey,
} from './progress';

export const IOWA_COUNTIES = (iowaMap as { counties: { name: string }[] }).counties
  .map((county) => county.name)
  .sort((a, b) => a.localeCompare(b));

type Step = 'start' | 'details' | 'done';
type FrameMode = 'fill' | 'fit';

interface Draft {
  photo: string;
  width: number;
  height: number;
}

const MAX_STORY_LENGTH = 150;
const POSTCARD_ASPECT = 4 / 3;

const STATUS_LABEL: Record<PhotoSubmission['status'], string> = {
  pending: 'In review',
  approved: 'Approved!',
  rejected: 'Needs a tweak',
};

const URL_PATTERN = /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|co|us|gov|edu|biz|info|me|tv|app)\b)/i;
const PHONE_PATTERN = /(?:\+?\d[\s().-]*){7,}/;
const PROFANITY_PATTERN =
  /\b(?:fuck(?:ing|ed|er|s)?|shit(?:ty|s)?|bitch(?:es|ing)?|asshole(?:s)?|bastard(?:s)?|cunt(?:s)?|dick(?:head|s)?|slut(?:s)?|whore(?:s)?|nigger(?:s)?|nigga(?:s)?|faggot(?:s)?|retard(?:ed|s)?|porn|xxx|nude(?:s)?)\b/i;

function checkTextHygiene(fields: Record<string, string>): string | null {
  for (const [label, raw] of Object.entries(fields)) {
    const value = raw.trim();
    if (!value) continue;
    if (URL_PATTERN.test(value)) {
      return `Please remove web links from "${label}" — keep it neighborly!`;
    }
    if (PHONE_PATTERN.test(value)) {
      return `Please remove phone numbers from "${label}" to protect privacy.`;
    }
    if (PROFANITY_PATTERN.test(value)) {
      return `Please keep "${label}" family-friendly for all Iowa neighbors.`;
    }
  }
  return null;
}

function suggestCreditFromPhotographer(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].slice(0, 32);
  const lastInitial = parts[parts.length - 1][0]?.toUpperCase() ?? '';
  return `${parts[0]} ${lastInitial}.`.slice(0, 40);
}

/**
 * Renders the player's chosen postcard crop/framing onto a fresh Canvas (<= 1280x960),
 * stripping all EXIF/GPS metadata and guaranteeing vertical phone shots look crisp.
 */
async function bakeFramedPostcardPhoto(
  sourceDataUrl: string,
  frameMode: FrameMode,
  focusX: number,
  focusY: number,
  zoom: number,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImage(sourceDataUrl);
  const natW = img.naturalWidth || 1080;
  const natH = img.naturalHeight || 810;

  if (frameMode === 'fit') {
    const outW = 1200;
    const outH = 900;
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { dataUrl: sourceDataUrl, width: natW, height: natH };

    // Soft blurred warm mat behind full vertical/wide photo so nothing gets awkwardly cut off.
    ctx.fillStyle = '#f4e7cf';
    ctx.fillRect(0, 0, outW, outH);
    ctx.save();
    ctx.filter = 'blur(18px) brightness(0.92)';
    const bgScale = Math.max(outW / natW, outH / natH) * 1.08;
    const bgW = natW * bgScale;
    const bgH = natH * bgScale;
    ctx.drawImage(img, (outW - bgW) / 2, (outH - bgH) / 2, bgW, bgH);
    ctx.restore();

    const fitScale = Math.min((outW - 36) / natW, (outH - 36) / natH);
    const drawW = natW * fitScale;
    const drawH = natH * fitScale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (outW - drawW) / 2, (outH - drawH) / 2, drawW, drawH);
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.86), width: outW, height: outH };
  }

  // 'fill' mode: exact 4:3 postcard crop centered around (focusX, focusY) with zoom
  const outW = 1200;
  const outH = 900;
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl: sourceDataUrl, width: natW, height: natH };

  const safeZoom = Math.max(1, Math.min(2.2, zoom));
  const natAspect = natW / natH;
  let baseCropW = natW;
  let baseCropH = natH;
  if (natAspect > POSTCARD_ASPECT) {
    baseCropW = natH * POSTCARD_ASPECT;
  } else {
    baseCropH = natW / POSTCARD_ASPECT;
  }
  const cropW = baseCropW / safeZoom;
  const cropH = baseCropH / safeZoom;
  const slackX = Math.max(0, natW - cropW);
  const slackY = Math.max(0, natH - cropH);
  const sx = slackX * Math.max(0, Math.min(1, focusX));
  const sy = slackY * Math.max(0, Math.min(1, focusY));

  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, outW, outH);
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.86), width: outW, height: outH };
}

export function ArtPreview({ art, className }: { art: ArtFile; className?: string }) {
  const size = art.rows.length;
  return (
    <svg className={className} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" aria-hidden="true">
      {art.rows.map((row, r) =>
        [...row].map((char, c) => (
          <rect key={`${r}-${c}`} x={c} y={r} width={1.02} height={1.02} fill={art.legend[char] ?? '#f8ecd6'} />
        )),
      )}
    </svg>
  );
}

/** Draws the square crop of a photo into a canvas for Admin Level Studio tuning. */
export function CropPreview({ image, crop, className }: { image: HTMLImageElement; crop: CropSettings; className?: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const rect = cropRect(image.naturalWidth, image.naturalHeight, crop);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, rect.x, rect.y, rect.side, rect.side, 0, 0, canvas.width, canvas.height);
  }, [image, crop]);
  return <canvas ref={ref} className={className} width={480} height={480} aria-label="Square puzzle crop" />;
}

export function SubmitPhotoModal({
  initialCounty,
  promptContext,
  resubmitFrom,
  rewardCoins,
  onSubmitted,
  onOpenMyPostcards,
  onClose,
  onTap,
}: {
  initialCounty?: string;
  /** Optional contextual prompt note (e.g., from an empty county gallery or county victory). */
  promptContext?: string;
  /** Optional rejected submission to pre-fill for a quick Fix & Resubmit. */
  resubmitFrom?: PhotoSubmission;
  /** Coins the next submission will earn today (0 once today's thank-you is paid). */
  rewardCoins: number;
  /** Records the submission reward; returns the coins actually paid. */
  onSubmitted: (opts?: { isResubmit?: boolean }) => number;
  onOpenMyPostcards?: () => void;
  onClose: () => void;
  onTap: () => void;
}) {
  const seasonal = rotatingSeasonalPrompt();
  const { year: chicagoYear } = chicagoMonthAndYear();
  const defaultCounty = (resubmitFrom?.county ?? initialCounty ?? '').replace(/\s*\([A-Z]{2}\)\s*$/i, '').replace(/ County$/i, '').trim();

  const [step, setStep] = useState<Step>(() => (resubmitFrom?.photo ? 'details' : 'start'));
  const [draft, setDraft] = useState<Draft | null>(() =>
    resubmitFrom?.photo
      ? { photo: resubmitFrom.photo, width: resubmitFrom.width || 1080, height: resubmitFrom.height || 810 }
      : null,
  );
  const [frameMode, setFrameMode] = useState<FrameMode>('fill');
  const [focusX, setFocusX] = useState(resubmitFrom?.focusX ?? 0.5);
  const [focusY, setFocusY] = useState(resubmitFrom?.focusY ?? 0.5);
  const [zoom, setZoom] = useState(resubmitFrom?.zoom ?? 1);
  const [title, setTitle] = useState(resubmitFrom?.title ?? '');
  const [stateCode, setStateCode] = useState(resubmitFrom?.stateCode ?? DEFAULT_STATE_CODE);
  const [county, setCounty] = useState(defaultCounty);
  const [town, setTown] = useState(resubmitFrom?.town ?? '');
  const [photographer, setPhotographer] = useState(resubmitFrom?.photographer ?? resubmitFrom?.credit ?? '');
  const [credit, setCredit] = useState(resubmitFrom?.credit ?? '');
  const [creditEdited, setCreditEdited] = useState(Boolean(resubmitFrom?.credit));
  const [story, setStory] = useState((resubmitFrom?.story ?? '').slice(0, MAX_STORY_LENGTH));
  const [capturedSeason, setCapturedSeason] = useState(resubmitFrom?.capturedSeason ?? '');
  const [rights, setRights] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(0);
  const [sent, setSent] = useState<PhotoSubmission[]>([]);
  const pickRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; baseFocusX: number; baseFocusY: number } | null>(null);

  const refreshSent = () =>
    submissionService()
      .list()
      .then(setSent)
      .catch(() => setSent([]));

  useEffect(() => {
    void refreshSent();
  }, []);

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const original = await loadImageFile(file);
      if (Math.min(original.naturalWidth, original.naturalHeight) < MIN_PHOTO_SIDE) {
        throw new Error(`That photo is too small. Please use one at least ${MIN_PHOTO_SIDE}px on each side.`);
      }
      // Canvas re-encoding strips all camera EXIF and GPS coordinates immediately on-device.
      const normalized = normalizePhoto(original);
      const isPortrait = normalized.height > normalized.width * 1.15;
      setDraft({ photo: normalized.dataUrl, width: normalized.width, height: normalized.height });
      setFrameMode(isPortrait ? 'fit' : 'fill');
      setFocusX(0.5);
      setFocusY(0.5);
      setZoom(1);
      setStep('details');
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'That photo could not be opened.');
    } finally {
      setBusy(false);
    }
  };

  const handlePhotographerChange = (value: string) => {
    setPhotographer(value);
    if (!creditEdited) {
      setCredit(suggestCreditFromPhotographer(value));
    }
  };

  const handlePreviewPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (frameMode !== 'fill') return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      baseFocusX: focusX,
      baseFocusY: focusY,
    };
  };

  const handlePreviewPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || frameMode !== 'fill') return;
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = (event.clientX - dragRef.current.startX) / Math.max(120, rect.width);
    const dy = (event.clientY - dragRef.current.startY) / Math.max(90, rect.height);
    setFocusX(Math.max(0, Math.min(1, dragRef.current.baseFocusX - dx * 1.2)));
    setFocusY(Math.max(0, Math.min(1, dragRef.current.baseFocusY - dy * 1.2)));
  };

  const handlePreviewPointerUp = () => {
    dragRef.current = null;
  };

  const cleanCountyInput = county.trim().replace(/ County$/i, '').trim();
  const canSend = Boolean(
    draft &&
      title.trim().length >= 3 &&
      cleanCountyInput.length >= 2 &&
      town.trim().length >= 2 &&
      photographer.trim().length >= 2 &&
      credit.trim().length >= 1 &&
      rights &&
      !busy,
  );

  const formattedCounty =
    stateCode === 'IA'
      ? `${cleanCountyInput} County`.slice(0, 40)
      : `${cleanCountyInput} County (${stateCode})`.slice(0, 40);

  const formattedTown = (() => {
    const cleanTown = town.trim();
    if (!cleanTown) return '';
    if (stateCode === 'IA') return cleanTown.slice(0, 40);
    const suffix = `, ${stateCode}`;
    if (cleanTown.toUpperCase().endsWith(suffix)) return cleanTown.slice(0, 40);
    return `${cleanTown.slice(0, 40 - suffix.length)}${suffix}`;
  })();

  const livePlaceLabel = [town.trim() || cleanCountyInput || 'Your Town', stateCode].filter(Boolean).join(', ');
  const liveCreditBadge = `Photo: ${credit.trim() || 'Your Name'}${town.trim() ? ` · ${town.trim()}, ${stateCode}` : ` · ${stateCode}`}`;

  const send = async () => {
    if (!draft || !canSend) return;
    const hygieneIssue = checkTextHygiene({
      'Photo title': title,
      'Town or spot': town,
      Photographer: photographer,
      'Photo credit': credit,
      'Postcard story': story,
    });
    if (hygieneIssue) {
      setError(hygieneIssue);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const baked = await bakeFramedPostcardPhoto(draft.photo, frameMode, focusX, focusY, zoom);
      await submissionService().submit({
        photo: baked.dataUrl,
        width: baked.width,
        height: baked.height,
        ...DEFAULT_CROP,
        focusX: frameMode === 'fill' ? focusX : 0.5,
        focusY: frameMode === 'fill' ? focusY : 0.5,
        zoom: frameMode === 'fill' ? zoom : 1,
        title: title.trim(),
        stateCode,
        county: formattedCounty,
        town: formattedTown,
        story: story.trim().slice(0, MAX_STORY_LENGTH),
        capturedSeason: capturedSeason.trim(),
        photographer: photographer.trim(),
        credit: credit.trim(),
        authorKey: getOrCreatePublicAuthorKey(),
        rightsConfirmed: true,
      });
      trackPhotoSubmitted({ state: stateCode, county: formattedCounty });
      const isResubmit = Boolean(resubmitFrom);
      setPaid(isResubmit ? 0 : onSubmitted({ isResubmit: false }));
      setStep('done');
      void refreshSent();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Sending failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const restartFlow = () => {
    setDraft(null);
    setTitle('');
    setTown('');
    setStory('');
    setCapturedSeason('');
    setRights(false);
    setFrameMode('fill');
    setFocusX(0.5);
    setFocusY(0.5);
    setZoom(1);
    setStep('start');
  };

  const back = () => {
    onTap();
    if (step === 'details') setStep('start');
  };

  const seasonChoices = CAPTURED_SEASON_OPTIONS.map((s) => `${s} ${chicagoYear}`).concat(
    CAPTURED_SEASON_OPTIONS.map((s) => `${s} ${chicagoYear - 1}`),
  );

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="submit-title">
      <div className="settings-sheet submit-sheet">
        <div className="settings-head">
          {step === 'details' && (
            <button className="sheet-back" onClick={back} aria-label="Back">
              <ChevronLeft size={20} />
            </button>
          )}
          <h2 id="submit-title">{resubmitFrom ? 'Fix & Resubmit Postcard' : 'Share a Hometown Postcard'}</h2>
          <button className="sheet-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <input id="submit-photo-file" name="photoFile" ref={pickRef} type="file" accept="image/*" hidden onChange={choose} />
        <input id="submit-photo-camera" name="photoCamera" ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={choose} />

        {/* Rotating seasonal prompt banner */}
        {step !== 'done' && (
          <div className="submit-seasonal-banner">
            <span className="submit-seasonal-tag">
              <Sparkles size={12} /> {seasonal.seasonLabel}
            </span>
            <p>{promptContext || seasonal.headline}</p>
          </div>
        )}

        {resubmitFrom && (resubmitFrom.rejectionReason || resubmitFrom.reviewNote) && step !== 'done' && (
          <div className="submit-resubmit-note" role="status">
            <b>Reviewer tip:</b> {resubmitFrom.rejectionReason || resubmitFrom.reviewNote}
          </div>
        )}

        {step === 'start' && (
          <div className="submit-body">
            <div className="submit-hero">
              <span className="submit-hero-postcard" aria-hidden="true">
                <span className="submit-hero-postcard-airmail" />
                <svg viewBox="0 0 64 42" className="submit-hero-postcard-svg">
                  <rect width="64" height="42" fill="#8fd0ff" />
                  <circle cx="50" cy="11" r="5.5" fill="#ffe27a" />
                  <path d="M0 28 Q18 19 36 26 T64 23 L64 42 L0 42 Z" fill="#63b549" />
                  <path d="M0 33 Q24 27 46 33 T64 31 L64 42 L0 42 Z" fill="#418c34" />
                  <rect x="26" y="16" width="5" height="12" rx="1.5" fill="#f3e6cc" stroke="#7c4a21" strokeWidth="0.9" />
                  <path d="M13 22 L19.5 16.5 L26 22 L26 29 L13 29 Z" fill="#c93b2b" stroke="#6a1f16" strokeWidth="1" />
                  <rect x="17.5" y="23.5" width="4" height="5.5" fill="#fffaf0" />
                </svg>
                <span className="submit-hero-postcard-stamp">IA</span>
              </span>
              <p>
                Help put your town on Iowa&apos;s 99-county scrapbook! Share local landmarks, hometown traditions,
                beautiful scenery, or everyday moments that make your town special.
              </p>
            </div>
            {initialCounty && (
              <p className="submit-county-pill">
                <MapPin size={14} /> {initialCounty.replace(/ County$/, '')} County needs hometown postcards!
              </p>
            )}
            <div className="sheet-actions">
              <button className="chunky chunky-green" disabled={busy} onClick={() => pickRef.current?.click()}>
                <ImagePlus size={18} /> {busy ? 'Opening…' : 'Choose a Photo'}
              </button>
              <button className="chunky chunky-blue" disabled={busy} onClick={() => cameraRef.current?.click()}>
                <Camera size={18} /> Take a Photo
              </button>
            </div>
            <div className="submit-reward-tiers" aria-label="Photo submission rewards">
              <div className="submit-reward-tier">
                <span className="submit-reward-tier-label">Your photo joins Neighbors&apos; Postcards</span>
                <strong>+{PHOTO_APPROVED_COINS} Coins + {PHOTO_APPROVED_DIESEL} Sweet Corn</strong>
              </div>
              <div className="submit-reward-tier is-spotlight">
                <span className="submit-reward-tier-label">Selected as the Weekly Neighbor Puzzle</span>
                <strong>+{PHOTO_FEATURED_BONUS_COINS} Coins</strong>
              </div>
            </div>
            <p className="submit-reward">
              <span className="coin-dot" />{' '}
              {resubmitFrom
                ? `Resubmissions keep your place in review — no extra daily coin bonus.`
                : rewardCoins > 0
                  ? `+${rewardCoins} Coins today on submit · +${PHOTO_APPROVED_COINS} Coins + ${PHOTO_APPROVED_DIESEL} Sweet Corn when approved!`
                  : `Today's +25 Coin daily bonus is collected — approvals (+${PHOTO_APPROVED_COINS} Coins + ${PHOTO_APPROVED_DIESEL} Sweet Corn) & Weekly Spotlights still earn full rewards!`}
            </p>
            <p className="submit-privacy-callout">
              <ShieldCheck size={14} /> Your photo&apos;s GPS coordinates and hidden location data are automatically
              removed before it&apos;s shared.
            </p>
            {error && <p className="submit-error">{error}</p>}
            {sent.length > 0 && (
              <div className="submit-sent">
                <div className="submit-sent-head">
                  <h3>Your sent postcards ({sent.length})</h3>
                  {onOpenMyPostcards && (
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        onTap();
                        onClose();
                        onOpenMyPostcards();
                      }}
                    >
                      Open My Postcards
                    </button>
                  )}
                </div>
                {sent.slice(0, 4).map((item) => (
                  <div key={item.id} className="submit-sent-row">
                    <span className="submit-sent-thumb" style={{ backgroundImage: `url(${item.photo})` }} />
                    <span className="submit-sent-info">
                      <b>{item.title}</b>
                      <small>
                        {item.town ? `${item.town} · ` : ''}
                        {item.county}
                      </small>
                    </span>
                    {item.featuredOn ? (
                      <span className="submit-status status-featured">
                        <Star size={12} fill="currentColor" />
                        {item.featuredOn <= todayDateKey() ? 'Featured' : 'Coming'}{' '}
                        {formatWeekRange(item.featuredOn, { withPrefix: false })}
                      </span>
                    ) : item.galleryPublished ? (
                      <span className="submit-status status-gallery">
                        <Camera size={12} />
                        Live!
                      </span>
                    ) : item.status === 'pending' && isSubmissionUploading(item.id) ? (
                      <span className="submit-status status-pending">
                        <RefreshCw size={12} />
                        Uploading…
                      </span>
                    ) : item.status === 'pending' && supabaseConfigured && !item.synced ? (
                      <span className="submit-status status-pending">
                        <Clock size={12} />
                        Saved on device
                      </span>
                    ) : (
                      <span className={`submit-status status-${item.status}`}>
                        {item.status === 'pending' ? <Clock size={12} /> : item.status === 'approved' ? <Check size={12} /> : <XCircle size={12} />}
                        {STATUS_LABEL[item.status]}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 'details' && draft && (
          <form
            className="submit-body submit-form"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            {/* Live framed postcard crop preview (exact 4:3 display aspect ratio) */}
            <div className="submit-postcard-preview" aria-label="Postcard crop preview">
              <div
                className={`submit-postcard-photo-wrap is-framed ${frameMode === 'fill' ? 'is-draggable' : 'is-fit'}`}
                onPointerDown={handlePreviewPointerDown}
                onPointerMove={handlePreviewPointerMove}
                onPointerUp={handlePreviewPointerUp}
                onPointerCancel={handlePreviewPointerUp}
              >
                {frameMode === 'fit' && (
                  <img
                    src={draft.photo}
                    alt=""
                    aria-hidden="true"
                    className="submit-postcard-img-bg-blur"
                  />
                )}
                <img
                  src={draft.photo}
                  alt={title.trim() || 'Your postcard preview'}
                  className={`submit-postcard-img ${frameMode === 'fit' ? 'is-fit-mode' : ''}`}
                  draggable={false}
                  style={
                    frameMode === 'fill'
                      ? {
                          objectPosition: `${Math.round(focusX * 100)}% ${Math.round(focusY * 100)}%`,
                          transform: `scale(${zoom})`,
                          transformOrigin: `${Math.round(focusX * 100)}% ${Math.round(focusY * 100)}%`,
                        }
                      : undefined
                  }
                />
                <span className="submit-postcard-stamp-pill">
                  <MapPin size={11} /> {livePlaceLabel}
                </span>
                <span className="submit-postcard-credit-pill">{liveCreditBadge}</span>
                {frameMode === 'fill' && (
                  <span className="submit-postcard-drag-hint" aria-hidden="true">
                    <Move size={11} /> Drag to frame
                  </span>
                )}
              </div>

              <div className="submit-frame-controls">
                <div className="submit-frame-mode-pills" role="group" aria-label="Photo framing">
                  <button
                    type="button"
                    className={frameMode === 'fill' ? 'on' : ''}
                    onClick={() => {
                      onTap();
                      setFrameMode('fill');
                    }}
                  >
                    <Maximize2 size={12} /> Fill Frame
                  </button>
                  <button
                    type="button"
                    className={frameMode === 'fit' ? 'on' : ''}
                    onClick={() => {
                      onTap();
                      setFrameMode('fit');
                    }}
                  >
                    <Minimize2 size={12} /> Fit Whole Photo
                  </button>
                </div>
                <button
                  type="button"
                  className="submit-swap-btn"
                  onClick={() => pickRef.current?.click()}
                >
                  <RefreshCw size={12} /> Change photo
                </button>
              </div>

              {frameMode === 'fill' && (
                <label className="submit-zoom-slider">
                  <span>Zoom ({zoom.toFixed(1)}×)</span>
                  <input
                    id="submit-photo-zoom"
                    name="photoZoom"
                    type="range"
                    min={1}
                    max={2}
                    step={0.05}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                  />
                </label>
              )}
            </div>

            <label className="submit-field">
              <span>What is in the photo? *</span>
              <input
                id="submit-photo-title"
                name="photoTitle"
                value={title}
                maxLength={60}
                placeholder="e.g. Covered Bridge, Town Water Tower, Sunset over Lake"
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </label>

            <div className="submit-two">
              <label className="submit-field">
                <span>Home State *</span>
                <select
                  id="submit-photo-state"
                  name="photoState"
                  value={stateCode}
                  onChange={(e) => {
                    const next = e.target.value;
                    setStateCode(next);
                    if (next !== stateCode) setCounty('');
                  }}
                >
                  {MIDWEST_STATES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.name} ({st.code})
                    </option>
                  ))}
                </select>
              </label>

              <label className="submit-field">
                <span>{stateCode === 'IA' ? 'Iowa County *' : 'County or Region *'}</span>
                {stateCode === 'IA' ? (
                  <select id="submit-photo-county" name="photoCounty" value={county} onChange={(e) => setCounty(e.target.value)} required>
                    <option value="">Choose…</option>
                    {IOWA_COUNTIES.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="submit-photo-county"
                    name="photoCounty"
                    value={county}
                    maxLength={28}
                    placeholder="e.g. Olmsted"
                    onChange={(e) => setCounty(e.target.value)}
                    required
                  />
                )}
              </label>
            </div>

            <div className="submit-two">
              <label className="submit-field">
                <span>Town or Exact Spot *</span>
                <input
                  id="submit-photo-town"
                  name="photoTown"
                  value={town}
                  maxLength={34}
                  placeholder="e.g. Winterset — City Park"
                  onChange={(e) => setTown(e.target.value)}
                  required
                />
              </label>
              <label className="submit-field">
                <span>When Taken (optional)</span>
                <select id="submit-photo-season" name="capturedSeason" value={capturedSeason} onChange={(e) => setCapturedSeason(e.target.value)}>
                  <option value="">Any season</option>
                  {seasonChoices.map((season) => (
                    <option key={season} value={season}>
                      {season}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="submit-two">
              <label className="submit-field">
                <span>Taken by (Photographer) *</span>
                <input
                  id="submit-photo-photographer"
                  name="photographer"
                  value={photographer}
                  maxLength={60}
                  placeholder="e.g. Mark Miller"
                  onChange={(e) => handlePhotographerChange(e.target.value)}
                  required
                />
              </label>
              <label className="submit-field">
                <span>Name for Photo Credit *</span>
                <input
                  id="submit-photo-credit"
                  name="photoCredit"
                  value={credit}
                  maxLength={40}
                  placeholder="e.g. Mark M."
                  onChange={(e) => {
                    setCreditEdited(true);
                    setCredit(e.target.value);
                  }}
                  required
                />
              </label>
            </div>

            <label className="submit-field">
              <span className="submit-field-head">
                <span>1-Line Postcard Story (optional)</span>
                <small>{story.length}/{MAX_STORY_LENGTH}</small>
              </span>
              <textarea
                id="submit-photo-story"
                name="photoStory"
                value={story}
                maxLength={MAX_STORY_LENGTH}
                rows={2}
                placeholder="Why is this spot special to you?"
                onChange={(e) => setStory(e.target.value.slice(0, MAX_STORY_LENGTH))}
              />
            </label>

            <label className="submit-rights">
              <input id="submit-photo-rights" name="photoRights" type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} />
              <span>
                <ShieldCheck size={14} /> I took this photo myself (or have permission from the photographer) and grant{' '}
                {APP_NAME} permission to feature it in Neighbors&apos; Postcards, the Weekly Neighbor Puzzle, and store
                highlights, credited as <b>{credit.trim() || 'your credit name'}</b>.
              </span>
            </label>

            <p className="submit-privacy-callout">
              <ShieldCheck size={14} /> Your photo&apos;s GPS coordinates and hidden location data are automatically
              removed before it&apos;s shared.
            </p>

            {error && <p className="submit-error">{error}</p>}
            <div className="sheet-actions">
              <button type="submit" className="chunky chunky-green" disabled={!canSend}>
                <Mail size={18} /> {busy ? 'Sending…' : resubmitFrom ? 'Resubmit Postcard' : 'Send Postcard'}
              </button>
            </div>
            <p className="submit-fine">
              Usually reviewed within 24–48 hours. Approved postcards earn +{PHOTO_APPROVED_COINS} Coins +{' '}
              {PHOTO_APPROVED_DIESEL} Sweet Corn (0 Pop Cans).
            </p>
          </form>
        )}

        {step === 'done' && (
          <div className="submit-body submit-done">
            <span className="submit-done-badge">
              <Check size={34} strokeWidth={3} />
            </span>
            <h3>Postcard sent!</h3>
            <p>
              Thanks, neighbor! Usually reviewed within <b>24–48 hours</b>. Approved photos join{' '}
              <b>Neighbors&apos; Postcards</b> (+{PHOTO_APPROVED_COINS} Coins + {PHOTO_APPROVED_DIESEL} Sweet Corn), and
              standout picks can become the <b>Weekly Neighbor Puzzle</b> (+{PHOTO_FEATURED_BONUS_COINS} Coins)!
            </p>
            {paid > 0 && (
              <p className="coin-reward">
                <span className="coin-dot" /> +{paid} coins
              </p>
            )}
            <div className="sheet-actions">
              <button className="chunky chunky-blue" onClick={restartFlow}>
                <ImagePlus size={18} /> Send Another
              </button>
              <button className="chunky chunky-green" onClick={onClose}>
                <Check size={18} /> Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
