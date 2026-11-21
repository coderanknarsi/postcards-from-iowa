import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Camera, Check, ChevronLeft, Clock, ImagePlus, Mail, MapPin, ShieldCheck, Star, X, XCircle } from 'lucide-react';
import iowaMap from './iowa-map.json';
import {
  cropRect,
  DEFAULT_CROP,
  loadImage,
  loadImageFile,
  MIN_PHOTO_SIDE,
  normalizePhoto,
  quantizePhoto,
  type CropSettings,
} from './photoToLevel';
import { submissionService, type PhotoSubmission } from './submissions';
import type { ArtFile } from './levels';
import { APP_NAME } from './brand';
import { formatDay } from './featured';
import { todayDateKey } from './progress';

export const IOWA_COUNTIES = (iowaMap as { counties: { name: string }[] }).counties
  .map((county) => county.name)
  .sort((a, b) => a.localeCompare(b));

type Step = 'start' | 'frame' | 'details' | 'done';

interface Draft {
  photo: string;
  width: number;
  height: number;
  image: HTMLImageElement;
}

const STATUS_LABEL: Record<PhotoSubmission['status'], string> = {
  pending: 'In review',
  approved: 'Approved!',
  rejected: 'Not selected',
};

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

/** Draws the square crop of a photo into a canvas so players see exactly what the puzzle will use. */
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
  const [crop, setCrop] = useState<CropSettings>(DEFAULT_CROP);
  const [title, setTitle] = useState('');
  const [county, setCounty] = useState(initialCounty?.replace(/ County$/, '') ?? '');
  const [town, setTown] = useState('');
  const [story, setStory] = useState('');
  const [credit, setCredit] = useState('');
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

  const preview = useMemo(() => {
    if (!draft) return null;
    try {
      return quantizePhoto(draft.image, { ...crop, size: 20, colors: 7, saturation: 1.25, mergeDistance: 14 });
    } catch {
      return null;
    }
  }, [draft, crop]);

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
      const image = await loadImage(normalized.dataUrl);
      setDraft({ photo: normalized.dataUrl, width: normalized.width, height: normalized.height, image });
      setCrop(DEFAULT_CROP);
      setStep('frame');
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'That photo could not be opened.');
    } finally {
      setBusy(false);
    }
  };

  const canSend = Boolean(draft && title.trim().length >= 3 && county && credit.trim() && rights && !busy);

  const send = async () => {
    if (!draft || !canSend) return;
    setBusy(true);
    setError(null);
    try {
      await submissionService().submit({
        photo: draft.photo,
        width: draft.width,
        height: draft.height,
        ...crop,
        title: title.trim(),
        county: `${county} County`,
        town: town.trim(),
        story: story.trim(),
        credit: credit.trim(),
        rightsConfirmed: true,
      });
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
    if (step === 'frame') setStep('start');
    else if (step === 'details') setStep('frame');
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="submit-title">
      <div className="settings-sheet submit-sheet">
        <div className="settings-head">
          {(step === 'frame' || step === 'details') && (
            <button className="sheet-back" onClick={back} aria-label="Back">
              <ChevronLeft size={20} />
            </button>
          )}
          <h2 id="submit-title">Send an Iowa Postcard</h2>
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
                Got a great photo from around Iowa? A covered bridge, hometown mural, water tower, county fair, or barn
                quilt? Approved photos can appear as Neighbor Snapshots on the Home screen and between levels—or become
                a featured Daily Puzzle—with your first name and town on the postcard!
              </p>
            </div>
            {initialCounty && (
              <p className="submit-county-pill">
                <MapPin size={14} /> {initialCounty.replace(/ County$/, '')} County needs postcards!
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
            <p className="submit-reward">
              <span className="coin-dot" />{' '}
              {rewardCoins > 0 ? `+${rewardCoins} coins thank-you for today's photo` : "Today's coin thank-you is collected. Send more anytime!"}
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
                        {item.featuredOn <= todayDateKey() ? 'Featured' : 'Coming'} {formatDay(item.featuredOn)}!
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

        {step === 'frame' && draft && (
          <div className="submit-body">
            <p className="submit-hint">Frame the square for the puzzle. The postcard shows your whole photo.</p>
            <div className="submit-frame-row">
              <CropPreview image={draft.image} crop={crop} className="submit-crop" />
              {preview && (
                <span className="submit-pixel">
                  <ArtPreview art={preview} />
                  <small>Puzzle preview</small>
                </span>
              )}
            </div>
            <div className="submit-sliders">
              {draft.width > draft.height || crop.zoom > 1 ? (
                <label>
                  <span>Left ↔ Right</span>
                  <input type="range" min={0} max={1} step={0.01} value={crop.focusX} onChange={(e) => setCrop({ ...crop, focusX: Number(e.target.value) })} />
                </label>
              ) : null}
              {draft.height > draft.width || crop.zoom > 1 ? (
                <label>
                  <span>Up ↕ Down</span>
                  <input type="range" min={0} max={1} step={0.01} value={crop.focusY} onChange={(e) => setCrop({ ...crop, focusY: Number(e.target.value) })} />
                </label>
              ) : null}
              <label>
                <span>Zoom</span>
                <input type="range" min={1} max={2.5} step={0.05} value={crop.zoom} onChange={(e) => setCrop({ ...crop, zoom: Number(e.target.value) })} />
              </label>
            </div>
            <div className="sheet-actions">
              <button
                className="chunky chunky-green"
                onClick={() => {
                  onTap();
                  setStep('details');
                }}
              >
                Looks good <Check size={18} />
              </button>
            </div>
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
            <label className="submit-field">
              <span>What is it? *</span>
              <input value={title} maxLength={60} placeholder="e.g. Winterset Water Tower" onChange={(e) => setTitle(e.target.value)} required />
            </label>
            <div className="submit-two">
              <label className="submit-field">
                <span>County *</span>
                <select value={county} onChange={(e) => setCounty(e.target.value)} required>
                  <option value="">Choose…</option>
                  {IOWA_COUNTIES.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="submit-field">
                <span>Town</span>
                <input value={town} maxLength={40} placeholder="e.g. Winterset" onChange={(e) => setTown(e.target.value)} />
              </label>
            </div>
            <label className="submit-field">
              <span>Tell us about it</span>
              <textarea
                value={story}
                maxLength={280}
                rows={3}
                placeholder="A fun fact or memory for the back of the postcard"
                onChange={(e) => setStory(e.target.value)}
              />
            </label>
            <label className="submit-field">
              <span>Photo credit name *</span>
              <input value={credit} maxLength={40} placeholder="We show your first name and town" onChange={(e) => setCredit(e.target.value)} required />
            </label>
            <label className="submit-rights">
              <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} />
              <span>
                <ShieldCheck size={14} /> I took this photo myself, and I give {APP_NAME} permission to use it in the
                game and its store listing, credited with my first name and town.
              </span>
            </label>
            {error && <p className="submit-error">{error}</p>}
            <div className="sheet-actions">
              <button type="submit" className="chunky chunky-green" disabled={!canSend}>
                <Mail size={18} /> {busy ? 'Sending…' : 'Send Postcard'}
              </button>
            </div>
            <p className="submit-fine">
              Photos are resized and location data is removed before sending. Our team reviews every photo before it
              appears in the game.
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
              Thanks, neighbor! Once reviewed, your photo can appear in the Neighbor Gallery on Home &amp; between
              levels—or as a featured Daily Puzzle.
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
