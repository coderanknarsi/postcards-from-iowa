import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, Check, ChevronLeft, Clock, ImagePlus, Mail, MapPin, RefreshCw, ShieldCheck, Sparkles, Star, X, XCircle } from 'lucide-react';
import iowaMap from './iowa-map.json';
import {
  cropRect,
  DEFAULT_CROP,
  loadImageFile,
  MIN_PHOTO_SIDE,
  normalizePhoto,
  type CropSettings,
} from './photoToLevel';
import { submissionService, type PhotoSubmission } from './submissions';
import type { ArtFile } from './levels';
import { APP_NAME, DEFAULT_STATE_CODE, MIDWEST_STATES } from './brand';
import { trackPhotoSubmitted } from './analytics';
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

interface Draft {
  photo: string;
  width: number;
  height: number;
}

const STATUS_LABEL: Record<PhotoSubmission['status'], string> = {
  pending: 'In review',
  approved: 'Approved!',
  rejected: 'Not selected',
};

function suggestCreditFromPhotographer(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].slice(0, 32);
  const lastInitial = parts[parts.length - 1][0]?.toUpperCase() ?? '';
  return `${parts[0]} ${lastInitial}.`.slice(0, 40);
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
  rewardCoins,
  onSubmitted,
  onClose,
  onTap,
}: {
  initialCounty?: string;
  /** Coins the next submission will earn today (0 once today's thank-you is paid). */
  rewardCoins: number;
  /** Records the submission reward; returns the coins actually paid. */
  onSubmitted: () => number;
  onClose: () => void;
  onTap: () => void;
}) {
  const [step, setStep] = useState<Step>('start');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [title, setTitle] = useState('');
  const [stateCode, setStateCode] = useState(DEFAULT_STATE_CODE);
  const [county, setCounty] = useState(initialCounty?.replace(/ County$/i, '') ?? '');
  const [town, setTown] = useState('');
  const [photographer, setPhotographer] = useState('');
  const [credit, setCredit] = useState('');
  const [creditEdited, setCreditEdited] = useState(false);
  const [story, setStory] = useState('');
  const [rights, setRights] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(0);
  const [sent, setSent] = useState<PhotoSubmission[]>([]);
  const pickRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);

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
      const normalized = normalizePhoto(original);
      setDraft({ photo: normalized.dataUrl, width: normalized.width, height: normalized.height });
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
    setBusy(true);
    setError(null);
    try {
      await submissionService().submit({
        photo: draft.photo,
        width: draft.width,
        height: draft.height,
        ...DEFAULT_CROP,
        title: title.trim(),
        stateCode,
        county: formattedCounty,
        town: formattedTown,
        story: story.trim(),
        photographer: photographer.trim(),
        credit: credit.trim(),
        rightsConfirmed: true,
      });
      trackPhotoSubmitted({ state: stateCode, county: formattedCounty });
      setPaid(onSubmitted());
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
    setRights(false);
    setStep('start');
  };

  const back = () => {
    onTap();
    if (step === 'details') setStep('start');
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="submit-title">
      <div className="settings-sheet submit-sheet">
        <div className="settings-head">
          {step === 'details' && (
            <button className="sheet-back" onClick={back} aria-label="Back">
              <ChevronLeft size={20} />
            </button>
          )}
          <h2 id="submit-title">Share a Hometown Postcard</h2>
          <button className="sheet-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <input ref={pickRef} type="file" accept="image/*" hidden onChange={choose} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={choose} />

        {step === 'start' && (
          <div className="submit-body">
            <div className="submit-hero">
              <span className="submit-hero-icon">
                <Mail size={30} />
              </span>
              <p>
                Snap or share a favorite photo from your home state! Approved photos appear as{' '}
                <b>real-photo Neighbor Postcards</b> on the Home screen and between levels—and our favorite local
                landmarks, murals, and icons inspire new <b>hand-crafted puzzle levels</b>, credited to you!
              </p>
            </div>
            {initialCounty && (
              <p className="submit-county-pill">
                <MapPin size={14} /> {initialCounty.replace(/ County$/, '')} County needs hometown photos!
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
                <span className="submit-reward-tier-label">Approved for the Iowa Neighbors Album</span>
                <strong>+{PHOTO_APPROVED_COINS} Coins + {PHOTO_APPROVED_DIESEL} Sweet Corn</strong>
              </div>
              <div className="submit-reward-tier is-spotlight">
                <span className="submit-reward-tier-label">Picked as the Weekly Neighbor Puzzle</span>
                <strong>+{PHOTO_FEATURED_BONUS_COINS} Coins</strong>
              </div>
            </div>
            <p className="submit-reward">
              <span className="coin-dot" />{' '}
              {rewardCoins > 0
                ? `+${rewardCoins} coins instant thank-you today!`
                : `Today's instant thank-you is collected — approvals & Weekly Spotlights still earn full rewards!`}
            </p>
            {error && <p className="submit-error">{error}</p>}
            {sent.length > 0 && (
              <div className="submit-sent">
                <h3>Your sent postcards</h3>
                {sent.map((item) => (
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
                        {item.featuredOn <= todayDateKey() ? 'Featured' : 'Coming'} {formatWeekRange(item.featuredOn, { withPrefix: false })}!
                      </span>
                    ) : item.galleryPublished ? (
                      <span className="submit-status status-gallery">
                        <Camera size={12} />
                        In Neighbor Gallery!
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
            <div className="submit-postcard-preview" aria-label="Postcard preview">
              <div className="submit-postcard-photo-wrap">
                <img src={draft.photo} alt={title.trim() || 'Your postcard preview'} className="submit-postcard-img" />
                <span className="submit-postcard-stamp-pill">
                  <MapPin size={11} /> {livePlaceLabel}
                </span>
                <span className="submit-postcard-credit-pill">{liveCreditBadge}</span>
              </div>
              <div className="submit-postcard-SwapRow">
                <span>
                  <Sparkles size={13} /> Full photo shown on your Neighbor Postcard
                </span>
                <button
                  type="button"
                  className="submit-swap-btn"
                  onClick={() => pickRef.current?.click()}
                >
                  <RefreshCw size={12} /> Change photo
                </button>
              </div>
            </div>

            <label className="submit-field">
              <span>What is in the photo? *</span>
              <input
                value={title}
                maxLength={60}
                placeholder="e.g. Covered Bridge, Town Water Tower, Pickleball Courts"
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </label>

            <div className="submit-two">
              <label className="submit-field">
                <span>Home State *</span>
                <select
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
                  <select value={county} onChange={(e) => setCounty(e.target.value)} required>
                    <option value="">Choose…</option>
                    {IOWA_COUNTIES.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={county}
                    maxLength={28}
                    placeholder="e.g. Olmsted"
                    onChange={(e) => setCounty(e.target.value)}
                    required
                  />
                )}
              </label>
            </div>

            <label className="submit-field">
              <span>Town or Exact Spot *</span>
              <input
                value={town}
                maxLength={34}
                placeholder="e.g. Winterset — City Park"
                onChange={(e) => setTown(e.target.value)}
                required
              />
            </label>

            <div className="submit-two">
              <label className="submit-field">
                <span>Taken by (Photographer) *</span>
                <input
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
              <span>Why is this spot special? (Postcard note &amp; puzzle inspiration)</span>
              <textarea
                value={story}
                maxLength={280}
                rows={3}
                placeholder="A fun fact, local memory, or why this landmark would inspire a cool puzzle piece!"
                onChange={(e) => setStory(e.target.value)}
              />
            </label>

            <label className="submit-rights">
              <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} />
              <span>
                <ShieldCheck size={14} /> I took this photo myself (or have permission from the photographer) and grant{' '}
                {APP_NAME} permission to feature it in the Neighbor Gallery, store listing, and as inspiration for
                puzzle art, credited as <b>{credit.trim() || 'your credit name'}</b>.
              </span>
            </label>
            <div className="submit-reward-tiers" aria-label="Photo submission rewards">
              <div className="submit-reward-tier">
                <span className="submit-reward-tier-label">Approved for the Iowa Neighbors Album</span>
                <strong>+{PHOTO_APPROVED_COINS} Coins + {PHOTO_APPROVED_DIESEL} Sweet Corn</strong>
              </div>
              <div className="submit-reward-tier is-spotlight">
                <span className="submit-reward-tier-label">Picked as the Weekly Neighbor Puzzle</span>
                <strong>+{PHOTO_FEATURED_BONUS_COINS} Coins</strong>
              </div>
            </div>
            {error && <p className="submit-error">{error}</p>}
            <div className="sheet-actions">
              <button type="submit" className="chunky chunky-green" disabled={!canSend}>
                <Mail size={18} /> {busy ? 'Sending…' : 'Send Postcard'}
              </button>
            </div>
            <p className="submit-fine">
              Location metadata (EXIF/GPS) is stripped automatically on your phone before sending. Every photo is
              reviewed before appearing in the Iowa Neighbors Album.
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
              Thanks, neighbor! Once reviewed, your photo can appear in the <b>Iowa Neighbors Album</b> (+
              {PHOTO_APPROVED_COINS} Coins + {PHOTO_APPROVED_DIESEL} Sweet Corn) or be picked as the{' '}
              <b>Weekly Neighbor Puzzle</b> (+{PHOTO_FEATURED_BONUS_COINS} Coins)!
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
