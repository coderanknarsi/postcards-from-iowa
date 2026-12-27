import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type WheelEvent as ReactWheelEvent } from 'react';
import { createPortal } from 'react-dom';
import { Bookmark, Camera, Check, Copy, Download, Heart, Mail, MapPin, RotateCcw, RotateCw, Share2, User, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  trackCommunityPostcardFavorited,
  trackCommunityPostcardFlipped,
  trackCommunityPostcardShared,
  trackCommunityThanksSent,
  trackPostcardEnlarged,
  trackPostcardFlipped,
} from './analytics';
import type { CommunityPhoto } from './communityPhotos';
import { isPostcardDisplayBadge, type ContributorBadgeDef } from './contributorBadges';
import type { Level } from './game';
import {
  formatCommunityPostcardCredit,
  formatOfficialPostcardCredit,
  sanitizePostcardCounty,
} from './postcardAttribution';
import {
  formatThanksFeedback,
  hasThankedPhoto,
  neighborDisplayName,
  resolvedThanksCount,
  sendNeighborThanks,
} from './neighborThanks';
import { isFavoritePostcard, toggleFavoritePostcard } from './postcardFavorites';
import { PostcardArt } from './PostcardArt';
import photoCredits from './photo-credits.json';
import {
  buildPlayShareUrl,
  copyPostcardShareLink,
  downloadPostcardJpeg,
  isMobileTouchWebShareAvailable,
  isNativePlatformRuntime,
  postcardExportFilename,
  PRINTED_POSTCARD_FOOTER,
  renderShareablePostcardBlob,
  sharePostcardImageOrText,
  type ShareablePostcardInput,
  type SharePayload,
} from './share';

export const CREDITS = photoCredits as Record<string, { credit: string; source: string; license: string }>;

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(value.toFixed(2))));
}

export function PhotoLightbox({
  src,
  alt,
  title,
  subtitle,
  credit,
  onClose,
}: {
  src: string;
  alt: string;
  title?: string;
  subtitle?: string;
  credit?: string;
  onClose: () => void;
}) {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    moved: boolean;
    wasPinch: boolean;
    startX: number;
    startY: number;
    lastPinchDist: number | null;
  }>({
    moved: false,
    wasPinch: false,
    startX: 0,
    startY: 0,
    lastPinchDist: null,
  });

  const applyScale = (nextScale: number) => {
    const clamped = clampZoom(nextScale);
    setScale(clamped);
    if (clamped <= 1.01) {
      setPan({ x: 0, y: 0 });
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        setScale((s) => clampZoom(s + 0.5));
      } else if (event.key === '-') {
        event.preventDefault();
        setScale((s) => {
          const next = clampZoom(s - 0.5);
          if (next <= 1.01) setPan({ x: 0, y: 0 });
          return next;
        });
      } else if (event.key === '0') {
        event.preventDefault();
        setScale(1);
        setPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const handleWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const delta = event.deltaY < 0 ? 0.35 : -0.35;
    applyScale(scale + delta);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size === 1) {
      gestureRef.current = {
        moved: false,
        wasPinch: false,
        startX: event.clientX,
        startY: event.clientY,
        lastPinchDist: null,
      };
    } else if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      gestureRef.current.wasPinch = true;
      gestureRef.current.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const prev = pointersRef.current.get(event.pointerId);
    if (!prev) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (gestureRef.current.lastPinchDist && gestureRef.current.lastPinchDist > 8) {
        const ratio = dist / gestureRef.current.lastPinchDist;
        applyScale(scale * ratio);
      }
      gestureRef.current.lastPinchDist = dist;
      gestureRef.current.moved = true;
      return;
    }

    if (pointersRef.current.size === 1) {
      const totalMove = Math.hypot(
        event.clientX - gestureRef.current.startX,
        event.clientY - gestureRef.current.startY,
      );
      if (totalMove > 6) {
        gestureRef.current.moved = true;
      }
      if (scale > 1.01) {
        setIsDragging(true);
        const dx = event.clientX - prev.x;
        const dy = event.clientY - prev.y;
        const maxOffset = (scale - 1) * 320;
        setPan((current) => ({
          x: Math.max(-maxOffset, Math.min(maxOffset, current.x + dx)),
          y: Math.max(-maxOffset, Math.min(maxOffset, current.y + dy)),
        }));
      }
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) {
      gestureRef.current.lastPinchDist = null;
    }
    if (pointersRef.current.size === 0) {
      setIsDragging(false);
      if (!gestureRef.current.moved && !gestureRef.current.wasPinch) {
        // Single tap/click on the photo toggles 1x <-> 2.25x zoom
        if (scale > 1.05) {
          applyScale(1);
        } else {
          applyScale(2.25);
        }
      }
    }
  };

  const cyclePresetZoom = () => {
    if (scale < 1.9) applyScale(2);
    else if (scale < 2.9) applyScale(3);
    else applyScale(1);
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="photo-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title ? `Enlarged photo: ${title}` : 'Enlarged photo'}
      onClick={(event) => {
        event.stopPropagation();
        onClose();
      }}
    >
      <header className="photo-lightbox-top" onClick={(event) => event.stopPropagation()}>
        <div className="photo-lightbox-meta">
          {title && <strong>{title}</strong>}
          {subtitle && <span>{subtitle}</span>}
        </div>
        <button
          type="button"
          className="photo-lightbox-close"
          onClick={onClose}
          aria-label="Close enlarged photo"
        >
          <X size={20} />
        </button>
      </header>

      <div
        className={`photo-lightbox-stage ${scale > 1.01 ? 'is-zoomed' : ''} ${isDragging ? 'is-dragging' : ''}`}
        onClick={(event) => event.stopPropagation()}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <img
          src={src}
          alt={alt}
          className="photo-lightbox-img"
          draggable={false}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
          }}
        />
      </div>

      <footer className="photo-lightbox-bottom" onClick={(event) => event.stopPropagation()}>
        {credit && <p className="photo-lightbox-credit">{credit}</p>}
        <div className="photo-lightbox-controls">
          <button
            type="button"
            className="photo-lightbox-btn"
            onClick={() => applyScale(scale - 0.5)}
            disabled={scale <= MIN_ZOOM + 0.01}
            aria-label="Zoom out"
          >
            <ZoomOut size={16} />
          </button>
          <button
            type="button"
            className="photo-lightbox-btn photo-lightbox-readout"
            onClick={cyclePresetZoom}
            title="Tap to cycle zoom (1x / 2x / 3x)"
          >
            {Math.round(scale * 100)}%
          </button>
          <button
            type="button"
            className="photo-lightbox-btn"
            onClick={() => applyScale(scale + 0.5)}
            disabled={scale >= MAX_ZOOM - 0.01}
            aria-label="Zoom in"
          >
            <ZoomIn size={16} />
          </button>
          {scale > 1.02 && (
            <button
              type="button"
              className="photo-lightbox-btn"
              onClick={() => applyScale(1)}
              aria-label="Reset zoom"
            >
              <RotateCcw size={15} />
            </button>
          )}
        </div>
        <span className="photo-lightbox-hint">
          {scale > 1.02 ? 'Drag to pan · Tap photo to reset' : 'Tap photo or + to zoom in'}
        </span>
      </footer>
    </div>,
    document.body,
  );
}

export const photoUrl = (level: Level) => {
  if (!level.photo) return null;
  // Player submissions under review use data:/blob: URLs; published photos live in public/.
  if (/^(data:|blob:|https?:)/.test(level.photo)) return level.photo;
  return `${import.meta.env.BASE_URL}${level.photo}`;
};

// Fallback reveal: the level's own finished pixel picture, so it always matches the level.
export function PixelPostcard({ level }: { level: Level }) {
  const size = level.board.length;
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      preserveAspectRatio="xMidYMid slice"
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Pixel picture of ${level.name}`}
    >
      <rect width={size} height={size} fill="#f8ecd6" />
      {level.board.map((row, r) =>
        row.map((colorId, c) =>
          colorId > 0 ? (
            <rect key={`${r}-${c}`} x={c} y={r} width={1.02} height={1.02} fill={level.palette[colorId]} />
          ) : null,
        ),
      )}
    </svg>
  );
}

export function PostcardPhoto({ level, zoomable = true }: { level: Level; zoomable?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const src = photoUrl(level);
  // Credits for Wikimedia photos are recorded automatically by scripts/commons.mjs.
  const slug = level.photo?.replace(/^postcards\//, '').replace(/\.[a-z]+$/i, '') ?? '';
  const safeCounty = sanitizePostcardCounty(level.county, 'Iowa');
  const rawCredit = level.photoCredit ?? CREDITS[slug]?.credit;
  const credit = formatOfficialPostcardCredit(rawCredit);
  if (!src || failed) return level.landmark ? <PostcardArt level={level} /> : <PixelPostcard level={level} />;
  if (!zoomable) {
    return (
      <>
        <img
          className="postcard-img"
          src={src}
          alt={`Photo of ${level.name}, ${level.location}, Iowa`}
          onError={() => setFailed(true)}
        />
        {credit && <span className="postcard-credit">{credit}</span>}
      </>
    );
  }
  return (
    <>
      <button
        type="button"
        className="photo-zoom-trigger photo-zoom-trigger-fill"
        onClick={(event) => {
          event.stopPropagation();
          setEnlarged(true);
          trackPostcardEnlarged({ postcard_id: level.key, county: safeCounty, source: 'postcard_photo' });
        }}
        aria-label={`Enlarge photo of ${level.name}`}
      >
        <img
          className="postcard-img"
          src={src}
          alt={`Photo of ${level.name}, ${level.location}, Iowa`}
          onError={() => setFailed(true)}
        />
        <span className="photo-zoom-pill is-compact" aria-hidden="true">
          <ZoomIn size={12} />
        </span>
      </button>
      {credit && <span className="postcard-credit">{credit}</span>}
      {enlarged && (
        <PhotoLightbox
          src={src}
          alt={`Photo of ${level.name}, ${level.location}, Iowa`}
          title={level.name}
          subtitle={`${level.location} · ${safeCounty}`}
          credit={credit === 'Iowa Classics' ? credit : `Photo: ${credit}`}
          onClose={() => setEnlarged(false)}
        />
      )}
    </>
  );
}

export function PostmarkStamp({
  town,
  countyNumber,
  sublabel,
}: {
  town: string;
  countyNumber?: number;
  sublabel?: string;
}) {
  const label = (town || 'IOWA').trim();
  const shortTown = label.length > 15 ? `${label.slice(0, 14).trim()}…` : label;
  const bottomLabel = sublabel ?? (countyNumber ? `CH.1 · ${countyNumber}/10` : 'POSTCARD');
  return (
    <svg className="postmark-stamp" viewBox="0 0 132 92" aria-hidden="true">
      <g transform="translate(45, 46)">
        <circle r="38" fill="rgba(255, 251, 242, 0.86)" stroke="#c9362b" strokeWidth="2.8" />
        <circle r="32.5" fill="none" stroke="#c9362b" strokeWidth="1.35" strokeDasharray="3.5 2.5" />
        <text y="-12" textAnchor="middle" fill="#b42920" fontSize="8.2" fontWeight="800" letterSpacing="0.9">
          {shortTown.toUpperCase()}
        </text>
        <line x1="-24" y1="-6" x2="24" y2="-6" stroke="#c9362b" strokeWidth="1.25" />
        <text y="5.2" textAnchor="middle" fill="#b42920" fontSize="9" fontWeight="900" letterSpacing="0.85">
          IOWA ★ USA
        </text>
        <line x1="-24" y1="11" x2="24" y2="11" stroke="#c9362b" strokeWidth="1.25" />
        <text y="21.5" textAnchor="middle" fill="#b42920" fontSize="7.6" fontWeight="800" letterSpacing="0.8">
          {bottomLabel}
        </text>
      </g>
      <g stroke="#c9362b" strokeWidth="2.1" strokeLinecap="round" fill="none" opacity="0.88">
        <path d="M 86 31 Q 97 27, 108 31 T 128 31" />
        <path d="M 88 44 Q 99 40, 110 44 T 128 44" />
        <path d="M 86 57 Q 97 53, 108 57 T 128 57" />
      </g>
    </svg>
  );
}

export function IowaPostageStamp() {
  return (
    <svg className="iowa-postage-stamp" viewBox="0 0 60 72" aria-hidden="true">
      <defs>
        <mask id="iowa-stamp-perfs">
          <rect width="60" height="72" rx="3" fill="#fff" />
          {[6, 15, 24, 33, 42, 51].map((x) => (
            <g key={`h-${x}`}>
              <circle cx={x} cy="0" r="2.3" fill="#000" />
              <circle cx={x} cy="72" r="2.3" fill="#000" />
            </g>
          ))}
          {[7, 16, 25, 34, 43, 52, 61].map((y) => (
            <g key={`v-${y}`}>
              <circle cx="0" cy={y} r="2.3" fill="#000" />
              <circle cx="60" cy={y} r="2.3" fill="#000" />
            </g>
          ))}
        </mask>
        <clipPath id="iowa-stamp-art">
          <rect x="6" y="7" width="48" height="58" rx="2" />
        </clipPath>
      </defs>
      <g mask="url(#iowa-stamp-perfs)">
        <rect width="60" height="72" rx="3" fill="#fffdf6" />
        <rect x="4.5" y="5.5" width="51" height="61" rx="2" fill="#f7ebd0" stroke="#9e6d3b" strokeWidth="1.2" />
        <g clipPath="url(#iowa-stamp-art)">
          <rect x="6" y="7" width="48" height="44" fill="#fbe09c" />
          <circle cx="30" cy="31" r="11.5" fill="#f5a638" opacity="0.88" />
          <path d="M 6 40 Q 20 33, 36 39 T 54 37 L 54 54 L 6 54 Z" fill="#6ca44a" />
          <path d="M 6 45 Q 22 40, 38 45 T 54 43 L 54 55 L 6 55 Z" fill="#467c33" />
          {/* Little red country barn & silo */}
          <rect x="37" y="29" width="4.2" height="12" rx="1.8" fill="#efe4cc" stroke="#7c4a21" strokeWidth="0.7" />
          <path d="M 22 35 L 29.5 29.5 L 37 35 L 37 42 L 22 42 Z" fill="#c23b2b" stroke="#6a1f16" strokeWidth="0.8" />
          <path d="M 21.3 35.3 L 29.5 29.2 L 37.7 35.3" fill="none" stroke="#fff9ec" strokeWidth="1.2" strokeLinecap="round" />
          <rect x="27.3" y="36.5" width="4.4" height="5.5" fill="#fff9ec" opacity="0.92" />
        </g>
        <rect x="6" y="7" width="48" height="11" fill="rgba(255, 250, 236, 0.86)" />
        <text x="30" y="15.2" textAnchor="middle" fill="#7c281b" fontSize="7.8" fontWeight="900" letterSpacing="1.3">
          IOWA
        </text>
        <rect x="6" y="50" width="48" height="15" fill="#f7ebd0" />
        <text x="30" y="59.8" textAnchor="middle" fill="#5b391b" fontSize="6.1" fontWeight="800" letterSpacing="0.7">
          USA ★ MAIL
        </text>
        <rect x="6" y="7" width="48" height="58" rx="2" fill="none" stroke="#8a5a2d" strokeWidth="1" />
      </g>
    </svg>
  );
}

export function NeighborThanksButton({
  targetKind,
  targetKey,
  localKey,
  initialCount = 0,
  credit,
  county,
  onTap,
  onThanked,
  compact = false,
}: {
  targetKind: 'community_photo' | 'featured_puzzle';
  targetKey: string;
  localKey: string;
  initialCount?: number;
  credit?: string;
  county?: string;
  onTap?: () => void;
  onThanked?: (count: number) => void;
  compact?: boolean;
}) {
  const [thanked, setThanked] = useState(() => hasThankedPhoto(localKey));
  const [count, setCount] = useState(() => resolvedThanksCount(localKey, initialCount));
  const [justThanked, setJustThanked] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setThanked(hasThankedPhoto(localKey));
    setCount(resolvedThanksCount(localKey, initialCount));
    setJustThanked(false);
  }, [localKey, initialCount]);

  const handleThanks = async () => {
    if (thanked || busy) return;
    onTap?.();
    setBusy(true);
    setThanked(true);
    setJustThanked(true);
    setCount((prev) => prev + 1);
    try {
      const res = await sendNeighborThanks({
        targetKind,
        targetKey,
        localKey,
        currentCount: initialCount,
      });
      setThanked(res.thanked);
      setCount(res.count);
      if (!res.alreadyThanked) {
        trackCommunityThanksSent({
          target_kind: targetKind,
          county: county ?? 'Iowa',
          new_count: res.count,
        });
        onThanked?.(res.count);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`neighbor-thanks-wrap ${compact ? 'is-compact' : ''}`}>
      <button
        type="button"
        className={`neighbor-thanks-btn ${thanked ? 'is-thanked' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          void handleThanks();
        }}
        disabled={thanked || busy}
        aria-pressed={thanked}
      >
        <Heart size={15} fill={thanked ? 'currentColor' : 'none'} />
        <span>{thanked ? 'Thanked' : 'Send Thanks'}</span>
        {count > 0 && <span className="neighbor-thanks-pill">{count.toLocaleString()}</span>}
      </button>
      {count > 0 && (
        <span className="neighbor-thanks-caption">
          {justThanked || thanked
            ? formatThanksFeedback(count, credit)
            : count === 1
              ? '1 neighbor sent thanks'
              : `${count.toLocaleString()} neighbors sent thanks`}
        </span>
      )}
    </div>
  );
}

export function NeighborPostcardCard({
  photo,
  titleId,
  eyebrow,
  stampSublabel,
  className = '',
  badge,
  thanksTargetKind = 'community_photo',
  thanksTargetKey,
  thanksLocalKey,
  inviteCode,
  shareSurface = 'postcard',
  hideDefaultActions = false,
  onViewAuthor,
  onFavoriteChanged,
  onTap,
  onClose,
  children,
}: {
  photo: CommunityPhoto;
  titleId: string;
  eyebrow: string;
  stampSublabel: string;
  className?: string;
  badge?: ContributorBadgeDef | null;
  thanksTargetKind?: 'community_photo' | 'featured_puzzle';
  thanksTargetKey?: string;
  thanksLocalKey?: string;
  inviteCode?: string | null;
  shareSurface?: SharePayload['surface'];
  hideDefaultActions?: boolean;
  onViewAuthor?: (authorKey: string | undefined, credit: string) => void;
  onFavoriteChanged?: (favorited: boolean) => void;
  onTap?: () => void;
  onClose?: () => void;
  children?: ReactNode;
}) {
  const [enlarged, setEnlarged] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);

  const favoriteId = photo.submissionId || photo.id;
  const [favorited, setFavorited] = useState(() => isFavoritePostcard(favoriteId));

  const resolvedTargetKey = thanksTargetKey ?? photo.submissionId ?? photo.id;
  const resolvedLocalKey = thanksLocalKey ?? (photo.submissionId ? `sub:${photo.submissionId}` : `photo:${photo.id}`);
  const [thanksCount, setThanksCount] = useState(() => resolvedThanksCount(resolvedLocalKey, photo.thanksCount ?? 0));

  useEffect(() => {
    setFlipped(false);
    setFavorited(isFavoritePostcard(favoriteId));
    setThanksCount(resolvedThanksCount(resolvedLocalKey, photo.thanksCount ?? 0));
    setShareSheetOpen(false);
  }, [favoriteId, resolvedLocalKey, photo.thanksCount]);

  // Keep First Postcard in Profile only; only higher-tier contributor badges appear on real community postcards.
  const formattedCredit = formatCommunityPostcardCredit(photo.credit);
  const safeCounty = sanitizePostcardCounty(photo.county, 'Iowa');
  const displayBadge = !formattedCredit.isOfficial && isPostcardDisplayBadge(badge) ? badge : null;
  const placeLabel = photo.town ? `${photo.town} · ${safeCounty}` : safeCounty;
  const stampTown = photo.town || safeCounty.replace(/ County$/i, '') || 'IOWA';
  const startsWithGreetings = /^greetings\s+from\b/i.test(photo.title.trim());
  const shortAuthor = neighborDisplayName(formattedCredit.label);

  const toggleFlip = () => {
    onTap?.();
    const next = !flipped;
    setFlipped(next);
    trackCommunityPostcardFlipped({
      side: next ? 'back' : 'front',
      county: safeCounty,
      postcard_id: favoriteId,
    });
    trackPostcardFlipped({
      postcard_id: favoriteId,
      county: safeCounty,
      side: next ? 'back' : 'front',
      source: shareSurface ?? 'postcard',
    });
  };

  const handleToggleFavorite = () => {
    onTap?.();
    const result = toggleFavoritePostcard(favoriteId);
    setFavorited(result.favorited);
    trackCommunityPostcardFavorited({
      favorited: result.favorited,
      county: photo.county,
      postcard_id: favoriteId,
    });
    onFavoriteChanged?.(result.favorited);
  };

  const handleOpenShareSheet = () => {
    onTap?.();
    setShareSheetOpen(true);
  };

  return (
    <div
      className={`neighbor-postcard-card ${className}`.trim()}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="neighbor-postcard-airmail neighbor-postcard-airmail-top" aria-hidden="true" />
      <div className={`neighbor-postcard-head ${onClose ? 'has-close' : 'is-centered'}`.trim()}>
        <div className="neighbor-postcard-eyebrow">
          <Camera size={13} />
          <span>{eyebrow}</span>
        </div>
        <div className="neighbor-postcard-head-right">
          <button
            type="button"
            className="postcard-flip-pill"
            onClick={(event) => {
              event.stopPropagation();
              toggleFlip();
            }}
            aria-pressed={flipped}
            aria-label={flipped ? 'Show photo front' : 'Flip postcard to read story'}
          >
            <RotateCw size={12} />
            <span>{flipped ? 'Photo' : 'Flip'}</span>
          </button>
          {onClose && (
            <button className="sheet-close neighbor-postcard-close" onClick={onClose} aria-label="Close neighbor postcard">
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      {/* Tap-to-flip 3D postcard stage */}
      <div
        className={`postcard-flip-scene ${flipped ? 'is-flipped' : ''}`}
        onClick={toggleFlip}
        role="button"
        tabIndex={0}
        aria-label={flipped ? `Back of ${photo.title} postcard. Tap to flip to photo.` : `Front of ${photo.title} postcard. Tap to flip and read the neighbor's story.`}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleFlip();
          }
        }}
      >
        <div className="postcard-flip-inner">
          {/* FRONT FACE */}
          <div className="postcard-face postcard-face-front" aria-hidden={flipped}>
            <div className="neighbor-postcard-photo-mat">
              <img
                className="neighbor-postcard-img"
                src={photo.photo}
                alt={`${photo.title} in ${placeLabel}`}
              />
              <span className="postcard-front-location">
                <MapPin size={11} /> {placeLabel}
              </span>
              <button
                type="button"
                className="postcard-front-zoom"
                onClick={(event) => {
                  event.stopPropagation();
                  setEnlarged(true);
                  trackPostcardEnlarged({
                    postcard_id: favoriteId,
                    county: safeCounty,
                    source: shareSurface ?? 'postcard',
                  });
                }}
                aria-label={`Enlarge photo of ${photo.title}`}
              >
                <ZoomIn size={14} />
              </button>
              <span className="postcard-flip-cue" aria-hidden="true">
                <RotateCw size={11} /> Tap to flip
              </span>
            </div>

            <div className="postcard-front-caption">
              <div className="postcard-front-title-row">
                <h2 id={titleId} className="neighbor-postcard-title">
                  {photo.title}
                </h2>
                {thanksCount > 0 && (
                  <span className="postcard-front-hearts" aria-label={`${thanksCount} thanks`}>
                    ♥ {thanksCount.toLocaleString()}
                  </span>
                )}
              </div>
              <div className="postcard-front-credit-row">
                <span className="neighbor-postcard-credit">
                  {formattedCredit.prefix ? (
                    <>
                      {formattedCredit.prefix} <b>{formattedCredit.label}</b>
                    </>
                  ) : (
                    <b>{formattedCredit.label}</b>
                  )}
                </span>
                {displayBadge && (
                  <span className="contributor-badge-pill" title={displayBadge.description}>
                    <span aria-hidden="true">{displayBadge.icon}</span> {displayBadge.shortLabel}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* BACK FACE (Classic Airmail Postcard) */}
          <div className="postcard-face postcard-face-back" aria-hidden={!flipped}>
            <div className="neighbor-postcard-back">
              <div className="neighbor-postcard-rule" aria-hidden="true">
                <span>✦ POST CARD ✦</span>
              </div>
              <div className="neighbor-postcard-columns">
                <div className="neighbor-postcard-message">
                  <span className="neighbor-postcard-kicker">
                    {startsWithGreetings ? 'Iowa Road Trip' : 'Greetings from'}
                  </span>
                  <h3 className="neighbor-postcard-title">{photo.title}</h3>
                  <p className="neighbor-postcard-place">
                    <MapPin size={13} /> {placeLabel}
                    {photo.capturedSeason ? ` · ${photo.capturedSeason}` : ''}
                  </p>
                  <p className="neighbor-postcard-story">
                    {photo.story?.trim()
                      ? `“${photo.story.trim()}”`
                      : 'A favorite Iowa view shared with neighbors across all 99 counties.'}
                  </p>
                  <div className="postcard-back-meta">
                    <p className="neighbor-postcard-credit">
                      {formattedCredit.prefix ? (
                        <>
                          {formattedCredit.prefix} <b>{formattedCredit.label}</b>
                        </>
                      ) : (
                        <b>{formattedCredit.label}</b>
                      )}
                    </p>
                    {displayBadge && (
                      <span className="contributor-badge-pill" title={displayBadge.description}>
                        <span aria-hidden="true">{displayBadge.icon}</span> {displayBadge.shortLabel}
                      </span>
                    )}
                  </div>
                  <div className="postcard-back-stats">
                    <span className="postcard-back-thanks">
                      ♥ {thanksCount === 1 ? '1 neighbor thanked' : `${thanksCount.toLocaleString()} neighbors thanked`}
                    </span>
                    {onViewAuthor && !formattedCredit.isOfficial && formattedCredit.label && (
                      <button
                        type="button"
                        className="postcard-author-link"
                        onClick={(event) => {
                          event.stopPropagation();
                          onViewAuthor(photo.authorKey, formattedCredit.label);
                        }}
                      >
                        <User size={12} /> More postcards by {shortAuthor}
                      </button>
                    )}
                    <a
                      className="postcard-report-link"
                      href={`mailto:midwestpostcards@gmail.com?subject=${encodeURIComponent(
                        `Report Postcard: ${photo.title} (${safeCounty})`,
                      )}&body=${encodeURIComponent(
                        `Postcard ID: ${photo.id}\nCounty: ${safeCounty}\nTitle: ${photo.title}\nCredit: ${formattedCredit.label}\n\nReason for report:\n`,
                      )}`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      Report
                    </a>
                  </div>
                </div>

                <div className="neighbor-postcard-postage" aria-hidden="true">
                  <IowaPostageStamp />
                  <PostmarkStamp town={stampTown} sublabel={stampSublabel} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {enlarged && (
        <PhotoLightbox
          src={photo.photo}
          alt={`${photo.title} in ${placeLabel}`}
          title={photo.title}
          subtitle={placeLabel}
          credit={formattedCredit.fullText}
          onClose={() => setEnlarged(false)}
        />
      )}

      {!hideDefaultActions && (
        <div className="postcard-trio-actions">
          <div className="postcard-trio-row">
            <NeighborThanksButton
              targetKind={thanksTargetKind}
              targetKey={resolvedTargetKey}
              localKey={resolvedLocalKey}
              initialCount={photo.thanksCount ?? 0}
              credit={photo.credit}
              county={photo.county}
              onTap={onTap}
              onThanked={(next) => setThanksCount(next)}
              compact
            />
            <button
              type="button"
              className={`postcard-action-pill ${favorited ? 'is-saved' : ''}`}
              onClick={handleToggleFavorite}
              aria-pressed={favorited}
            >
              <Bookmark size={15} fill={favorited ? 'currentColor' : 'none'} />
              <span>{favorited ? 'Saved' : 'Save'}</span>
            </button>
            <button
              type="button"
              className="postcard-action-pill is-share"
              onClick={handleOpenShareSheet}
            >
              <Share2 size={15} />
              <span>Share</span>
            </button>
          </div>
        </div>
      )}

      {shareSheetOpen && (
        <PostcardShareSheet
          input={{
            photoUrl: photo.photo,
            title: photo.title,
            town: photo.town,
            county: safeCounty,
            credit: formattedCredit.label,
            inviteCode,
            surface: shareSurface,
          }}
          onTap={onTap}
          onClose={() => setShareSheetOpen(false)}
        />
      )}

      {children && <div className="neighbor-postcard-actions">{children}</div>}
      <div className="neighbor-postcard-airmail neighbor-postcard-airmail-bottom" aria-hidden="true" />
    </div>
  );
}

/* ---------- Resilient In-App Share Preview Sheet ---------- */

export function PostcardShareSheet({
  input,
  onTap,
  onClose,
}: {
  input: ShareablePostcardInput;
  onTap?: () => void;
  onClose: () => void;
}) {
  const [renderedBlob, setRenderedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<'rendering' | 'ready' | 'fallback'>('rendering');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  const isNative = isNativePlatformRuntime();
  const showMobileWebShare = isMobileTouchWebShareAvailable();
  const playUrl = buildPlayShareUrl(input.inviteCode);
  const filename = postcardExportFilename(input.title, input.county);
  const countyTag = [input.town?.trim(), input.county.trim()].filter(Boolean).join(' · ') || 'Iowa';

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setExportStatus('rendering');
    setRenderedBlob(null);
    setPreviewUrl(null);

    void renderShareablePostcardBlob(input).then((blob) => {
      if (cancelled) return;
      if (blob) {
        objectUrl = URL.createObjectURL(blob);
        setRenderedBlob(blob);
        setPreviewUrl(objectUrl);
        setExportStatus('ready');
      } else {
        setExportStatus('fallback');
      }
    });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [input.photoUrl, input.title, input.town, input.county, input.credit]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const handleSaveImageDesktop = () => {
    if (!renderedBlob) return;
    onTap?.();
    downloadPostcardJpeg(renderedBlob, filename);
    trackCommunityPostcardShared({
      mode: 'image',
      county: input.county,
      surface: input.surface ?? 'postcard',
    });
    setSavedFeedback('Postcard saved!');
    window.setTimeout(() => setSavedFeedback(null), 2400);
  };

  const handleNativeOrMobileShare = async () => {
    if (busy) return;
    onTap?.();
    setBusy(true);
    try {
      const res = await sharePostcardImageOrText(input, exportStatus === 'ready' ? renderedBlob : null);
      if (res.outcome === 'shared') {
        setSavedFeedback('Shared!');
        window.setTimeout(() => setSavedFeedback(null), 2200);
      } else if (res.outcome === 'copied') {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2200);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyLink = async () => {
    onTap?.();
    const ok = await copyPostcardShareLink({
      title: input.title,
      town: input.town,
      county: input.county,
      credit: input.credit,
      inviteCode: input.inviteCode,
      surface: input.surface,
    });
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="overlay share-preview-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-preview-title"
      onClick={onClose}
    >
      <div className="share-preview-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="neighbor-postcard-airmail neighbor-postcard-airmail-top" aria-hidden="true" />
        <div className="share-preview-head">
          <span className="share-preview-eyebrow">
            <Mail size={14} /> Ready to Mail
          </span>
          <h2 id="share-preview-title">Share Postcard</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Close share preview">
            <X size={18} />
          </button>
        </div>

        <div className="share-preview-stage">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={`${input.title} shareable postcard`}
              className="share-preview-rendered"
            />
          ) : (
            <div className="share-preview-fallback-card">
              <div className="share-preview-fallback-photo-wrap">
                <img src={input.photoUrl} alt={input.title} className="share-preview-fallback-img" />
                <span className="share-preview-fallback-tag">{countyTag}</span>
              </div>
              <div className="share-preview-fallback-meta">
                <b>{input.title}</b>
                {input.credit && <span>Photo by {input.credit}</span>}
                <small>{PRINTED_POSTCARD_FOOTER}</small>
              </div>
            </div>
          )}
        </div>

        {exportStatus === 'fallback' && (
          <p className="share-preview-notice" role="status">
            Image download isn&apos;t available for this photo right now — you can still copy or share the postcard link!
          </p>
        )}

        <div className="share-preview-link-pill" title={playUrl}>
          <span>{playUrl.replace(/^https?:\/\//, '')}</span>
        </div>

        <div className="share-preview-actions">
          {isNative ? (
            <>
              <button
                type="button"
                className="chunky chunky-green"
                disabled={busy || exportStatus === 'rendering'}
                onClick={() => void handleNativeOrMobileShare()}
              >
                <Share2 size={17} /> {savedFeedback ?? (busy ? 'Preparing…' : 'Share / Save Postcard')}
              </button>
              <button
                type="button"
                className="chunky chunky-blue"
                onClick={() => void handleCopyLink()}
              >
                {copied ? <Check size={17} /> : <Copy size={17} />} {copied ? 'Link copied!' : 'Copy Link'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="chunky chunky-green"
                disabled={exportStatus !== 'ready' || !renderedBlob}
                onClick={handleSaveImageDesktop}
              >
                <Download size={17} />{' '}
                {savedFeedback ?? (exportStatus === 'rendering' ? 'Preparing JPEG…' : 'Save Image')}
              </button>
              <button
                type="button"
                className="chunky chunky-blue"
                onClick={() => void handleCopyLink()}
              >
                {copied ? <Check size={17} /> : <Copy size={17} />} {copied ? 'Link copied!' : 'Copy Link'}
              </button>
              {showMobileWebShare && (
                <button
                  type="button"
                  className="share-preview-secondary-btn"
                  disabled={busy}
                  onClick={() => void handleNativeOrMobileShare()}
                >
                  <Share2 size={15} /> {busy ? 'Opening share…' : 'Share'}
                </button>
              )}
            </>
          )}
        </div>
        <div className="neighbor-postcard-airmail neighbor-postcard-airmail-bottom" aria-hidden="true" />
      </div>
    </div>,
    document.body,
  );
}


