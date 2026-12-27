/*
 * Shared wooden Iowa "Presented by" sign lockup + 50%/1s IntersectionObserver impression hook.
 *
 * Every sponsor surface in the app renders through `SponsorLockup` so:
 * - Disclosures ("Sponsored", "Presented by", "Postage paid by") are consistent and unmistakable.
 * - Impressions count at most once per session per placement ONLY after >=50% viewport visibility
 *   for >=1,000 ms while the tab is visible, the element is actually visible, the flight is active,
 *   and no modal/overlay occludes the surface (never on rerenders, hidden states, or navigation dupes).
 * - Outbound taps use `https://` + UTM tags and sit safely away from gameplay / primary navigation CTAs.
 * - When no active sponsor flight matches, nothing renders (never an empty "Your ad here" box).
 */
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { Clock, ExternalLink, Gift, ShieldCheck, Sparkles, Stamp, Ticket } from 'lucide-react';
import { ENABLE_SPONSORS } from './brand';
import {
  buildSponsorLink,
  IMPRESSION_MIN_DWELL_MS,
  IMPRESSION_MIN_VISIBLE_RATIO,
  isFlightActiveAt,
  isSponsorAllowedOnSurface,
  sponsorService,
  sponsorTracker,
  subscribeSponsorBundle,
  type LiveSponsorBundle,
  type SponsorshipFlight,
  type SponsorSurface,
} from './sponsors';

export function useLiveSponsors(): LiveSponsorBundle {
  // Fetch live bundle (including Neighbor Perks offers when Supabase is configured, or empty when
  // unconfigured without sandbox). Promotional SponsorLockup banners and telemetry stay gated by ENABLE_SPONSORS.
  const [bundle, setBundle] = useState<LiveSponsorBundle>(() => sponsorService().getCachedBundle());

  useEffect(() => {
    let alive = true;
    const load = (force = false) => {
      void sponsorService()
        .getLiveBundle(force)
        .then((next) => {
          if (alive) setBundle(next);
        })
        .catch(() => {
          // Always fail open: sponsor/perk fetch failures never affect gameplay or postcards.
        });
    };
    load(false);
    const unsub = subscribeSponsorBundle(() => load(true));
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  return bundle;
}

/**
 * Checks real rendered visibility in the current viewport:
 * connected in DOM, tab visible, not hidden/aria-hidden/inert, computed style visible with opacity > 0,
 * and at least 50% of its bounding box inside the viewport.
 */
export function isElementActuallyVisible(node: HTMLElement | null): { visible: boolean; ratio: number } {
  if (!node || !node.isConnected) return { visible: false, ratio: 0 };
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    return { visible: false, ratio: 0 };
  }
  if (typeof node.closest === 'function' && node.closest('[hidden], [aria-hidden="true"], [inert]')) {
    return { visible: false, ratio: 0 };
  }
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const style = window.getComputedStyle(node);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse' ||
      Number.parseFloat(style.opacity || '1') <= 0
    ) {
      return { visible: false, ratio: 0 };
    }
  }
  if (typeof node.getBoundingClientRect === 'function' && typeof window !== 'undefined') {
    const rect = node.getBoundingClientRect();
    const totalArea = rect.width * rect.height;
    if (totalArea <= 0) return { visible: false, ratio: 0 };
    const vw = window.innerWidth || document.documentElement?.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement?.clientHeight || 0;
    if (vw <= 0 || vh <= 0) return { visible: false, ratio: 0 };
    const visW = Math.max(0, Math.min(rect.right, vw) - Math.max(rect.left, 0));
    const visH = Math.max(0, Math.min(rect.bottom, vh) - Math.max(rect.top, 0));
    const ratio = (visW * visH) / totalArea;
    return { visible: ratio >= IMPRESSION_MIN_VISIBLE_RATIO, ratio };
  }
  return { visible: true, ratio: 1 };
}

export function useSponsorImpression(
  sponsorshipId: string | undefined | null,
  surface: SponsorSurface,
  disabled = false,
  flight?: SponsorshipFlight | null,
  occluded = false,
): (node: HTMLElement | null) => void {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const visibleSinceRef = useRef<number | null>(null);
  const flightRef = useRef<SponsorshipFlight | null | undefined>(flight);
  flightRef.current = flight;

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      visibleSinceRef.current = null;
    };

    if (disabled || occluded || !ENABLE_SPONSORS || !node || !sponsorshipId) {
      clearTimer();
      return undefined;
    }
    if (!isSponsorAllowedOnSurface(surface)) return undefined;
    if (flightRef.current && !isFlightActiveAt(flightRef.current)) return undefined;
    if (sponsorTracker.hasImpressed(sponsorshipId, surface)) return undefined;

    const tryRecord = (observedRatio: number) => {
      const check = isElementActuallyVisible(node);
      const effectiveRatio = Math.min(observedRatio, check.ratio);
      const dwellMs = visibleSinceRef.current !== null ? Date.now() - visibleSinceRef.current : 0;
      sponsorTracker.recordQualifiedImpression({
        sponsorshipId,
        surface,
        flight: flightRef.current ?? undefined,
        previewMode: false,
        occluded,
        documentVisible: typeof document === 'undefined' || document.visibilityState === 'visible',
        elementVisible: check.visible,
        intersectionRatio: effectiveRatio,
        dwellMs: Math.max(dwellMs, IMPRESSION_MIN_DWELL_MS),
      });
    };

    const startDwellTimer = (observedRatio: number) => {
      if (timerRef.current !== null || sponsorTracker.hasImpressed(sponsorshipId, surface)) return;
      const check = isElementActuallyVisible(node);
      if (!check.visible) return;
      visibleSinceRef.current = Date.now();
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        tryRecord(observedRatio);
      }, IMPRESSION_MIN_DWELL_MS);
    };

    const onVisChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        clearTimer();
      }
    };
    const onBlur = () => clearTimer();

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('blur', onBlur);
    }

    if (typeof IntersectionObserver === 'undefined') {
      const check = isElementActuallyVisible(node);
      if (check.visible) {
        startDwellTimer(check.ratio);
      }
      return () => {
        clearTimer();
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisChange);
        if (typeof window !== 'undefined') window.removeEventListener('blur', onBlur);
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (
          entry &&
          entry.isIntersecting &&
          entry.intersectionRatio >= IMPRESSION_MIN_VISIBLE_RATIO &&
          (typeof document === 'undefined' || document.visibilityState === 'visible')
        ) {
          startDwellTimer(entry.intersectionRatio);
        } else {
          clearTimer();
        }
      },
      { threshold: [0, IMPRESSION_MIN_VISIBLE_RATIO, 1] },
    );

    observer.observe(node);
    return () => {
      clearTimer();
      observer.disconnect();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisChange);
      if (typeof window !== 'undefined') window.removeEventListener('blur', onBlur);
    };
  }, [disabled, occluded, node, sponsorshipId, surface]);

  return setNode;
}

function SponsorCrest({
  name,
  logoUrl,
  brandColor,
  size = 28,
}: {
  name: string;
  logoUrl?: string;
  brandColor?: string;
  size?: number;
}) {
  const [broken, setBroken] = useState(false);
  const initials = name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z0-9]/.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

  if (logoUrl && !broken) {
    return (
      <img
        className="sp-crest-img"
        src={logoUrl}
        alt=""
        width={size}
        height={size}
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span
      className="sp-crest-monogram"
      style={{ width: size, height: size, backgroundColor: brandColor || '#b85a1a' }}
      aria-hidden="true"
    >
      {initials || 'IA'}
    </span>
  );
}

export type SponsorLockupVariant = 'banner' | 'home-card' | 'quiet-line' | 'fuel-stop' | 'postage';

export function SponsorLockup({
  flight,
  surface,
  variant,
  previewMode = false,
  occluded = false,
  prefixLabel,
  prizeTitle,
  prizeDescription,
  countdownLabel,
  teaserNote,
  offerCount = 0,
  onPrimaryOpen,
  onOpenRules,
  onOpenOffers,
  extraFooter,
}: {
  flight: SponsorshipFlight | null | undefined;
  surface: SponsorSurface;
  variant: SponsorLockupVariant;
  /** Disables impression & tap telemetry when rendered inside Admin Console previews. */
  previewMode?: boolean;
  /** True when a modal/lightbox overlays this screen so background lockups never record phantom impressions. */
  occluded?: boolean;
  prefixLabel?: string;
  prizeTitle?: string;
  prizeDescription?: string;
  countdownLabel?: string;
  teaserNote?: string;
  offerCount?: number;
  /** Optional in-app action (e.g. Home prize card opening the Ranks tab). */
  onPrimaryOpen?: () => void;
  onOpenRules?: () => void;
  onOpenOffers?: () => void;
  extraFooter?: ReactNode;
}) {
  const surfaceAllowed = isSponsorAllowedOnSurface(surface);
  const flightIsLive = Boolean(flight && (previewMode || isFlightActiveAt(flight)));
  const attachRef = useSponsorImpression(
    flight?.id,
    surface,
    previewMode || !ENABLE_SPONSORS || !surfaceAllowed || !flightIsLive,
    flight,
    occluded,
  );
  if (!surfaceAllowed || (!ENABLE_SPONSORS && !previewMode) || !flight || !flightIsLive) return null;

  const rawHref = flight.creative.targetUrl || flight.sponsorUrl;
  const outUrl = buildSponsorLink(rawHref, surface);
  const ctaText = flight.creative.ctaLabel || 'Visit';
  const accentStyle = { '--sp-accent': flight.brandColor || '#b85a1a' } as CSSProperties;

  const handleOutboundTap = () => {
    if (!previewMode && !occluded) sponsorTracker.recordTap(flight.id, surface);
  };

  if (variant === 'quiet-line') {
    return (
      <div ref={attachRef} className="sp-lockup sp-quiet-line" style={accentStyle} data-surface={surface}>
        <span className="sp-quiet-pill">Sponsored</span>
        <span className="sp-quiet-copy">
          {prefixLabel ?? 'This week’s prize presented by'} <b>{flight.sponsorName}</b>
        </span>
        {outUrl && (
          <a
            className="sp-quiet-link"
            href={outUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleOutboundTap}
            aria-label={`Visit sponsor ${flight.sponsorName} (opens external site)`}
          >
            {ctaText} <ExternalLink size={11} />
          </a>
        )}
      </div>
    );
  }

  if (variant === 'fuel-stop') {
    return (
      <div ref={attachRef} className="sp-lockup sp-fuel-stop" style={accentStyle} data-surface={surface}>
        <div className="sp-fuel-head">
          <SponsorCrest
            name={flight.sponsorName}
            logoUrl={flight.sponsorLogoUrl}
            brandColor={flight.brandColor}
            size={30}
          />
          <div className="sp-fuel-text">
            <span className="sp-eyebrow-row">
              <span className="sp-eyebrow-label">
                <Sparkles size={11} /> {prefixLabel ?? 'Sweet Corn stand presented by'} <b>{flight.sponsorName}</b>
              </span>
              <span className="sp-badge">Sponsored</span>
            </span>
            <small className="sp-subline">{flight.creative.headline || flight.sponsorTagline}</small>
          </div>
        </div>
        {(outUrl || (offerCount > 0 && onOpenOffers)) && (
          <div className="sp-fuel-actions">
            {offerCount > 0 && onOpenOffers && (
              <button type="button" className="sp-offer-pill" onClick={onOpenOffers}>
                <Ticket size={12} /> Neighbor Perk ({offerCount})
              </button>
            )}
            {outUrl && (
              <a
                className="sp-visit-chip"
                href={outUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleOutboundTap}
              >
                {ctaText} <ExternalLink size={11} />
              </a>
            )}
          </div>
        )}
      </div>
    );
  }

  if (variant === 'postage') {
    return (
      <div ref={attachRef} className="sp-lockup sp-postage" style={accentStyle} data-surface={surface}>
        <div className="sp-postage-left">
          <SponsorCrest
            name={flight.sponsorName}
            logoUrl={flight.sponsorLogoUrl}
            brandColor={flight.brandColor}
            size={26}
          />
          <div>
            <span className="sp-postage-kicker">
              <Stamp size={11} /> {prefixLabel ?? 'Postage paid by'} <b>{flight.sponsorName}</b>
              {flight.homeTown ? ` · ${flight.homeTown}` : ''}
            </span>
            <small className="sp-postage-line">{flight.creative.headline || flight.sponsorTagline}</small>
          </div>
        </div>
        <div className="sp-postage-right">
          <span className="sp-badge">Sponsored</span>
          {outUrl && (
            <a
              className="sp-visit-chip"
              href={outUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleOutboundTap}
            >
              {ctaText} <ExternalLink size={11} />
            </a>
          )}
        </div>
      </div>
    );
  }

  if (variant === 'home-card') {
    const title = prizeTitle || flight.creative.prizeTitle || flight.creative.headline || 'Weekly Iowa Prize';
    return (
      <div ref={attachRef} className="sp-lockup sp-home-card" style={accentStyle} data-surface={surface}>
        <button
          type="button"
          className="sp-home-main"
          onClick={() => {
            if (!previewMode && !occluded) sponsorTracker.recordTap(flight.id, surface);
            onPrimaryOpen?.();
          }}
          aria-label={`This week’s prize: ${title}, presented by ${flight.sponsorName}. ${teaserNote || countdownLabel || 'Open Prize Board.'}`}
        >
          <SponsorCrest
            name={flight.sponsorName}
            logoUrl={flight.sponsorLogoUrl}
            brandColor={flight.brandColor}
            size={30}
          />
          <span className="sp-home-copy">
            <span className="sp-home-top">
              <span className="sp-home-kicker">
                <Gift size={11} /> This Week’s Prize
              </span>
              <span className="sp-badge">Sponsored</span>
            </span>
            <b className="sp-home-title">{title}</b>
            <small className="sp-home-sub">
              Presented by <b>{flight.sponsorName}</b>
              {teaserNote ? ` · ${teaserNote}` : countdownLabel ? ` · ${countdownLabel}` : ''}
            </small>
          </span>
        </button>
      </div>
    );
  }

  // Default: 'banner' (Ranks tab Prize Board card)
  const bannerTitle = prizeTitle || flight.creative.prizeTitle || flight.creative.headline || 'Sponsored Iowa Prize';
  const bannerDesc = prizeDescription || flight.creative.prizeDescription || flight.creative.subline || flight.sponsorTagline;

  return (
    <div ref={attachRef} className="sponsor-banner sp-lockup sp-banner" style={accentStyle} data-surface={surface}>
      <div className="sponsor-banner-top">
        <span className="sponsor-eyebrow">
          <SponsorCrest
            name={flight.sponsorName}
            logoUrl={flight.sponsorLogoUrl}
            brandColor={flight.brandColor}
            size={22}
          />
          <span>
            {prefixLabel ?? 'This Week’s Prize'} · Presented by <b>{flight.sponsorName}</b>
          </span>
        </span>
        <span className="sponsor-tag">Sponsored</span>
      </div>
      <h3 className="sponsor-prize-title">{bannerTitle}</h3>
      {bannerDesc && <p className="sponsor-prize-desc">{bannerDesc}</p>}
      <div className="sponsor-banner-foot">
        {countdownLabel && (
          <span className="sponsor-countdown">
            <Clock size={13} /> {countdownLabel}
          </span>
        )}
        <span className="sp-banner-links">
          {offerCount > 0 && onOpenOffers && (
            <button type="button" className="sp-offer-pill" onClick={onOpenOffers}>
              <Ticket size={12} /> Perks ({offerCount})
            </button>
          )}
          {outUrl && (
            <a
              className="sponsor-rules-link sp-outbound"
              href={outUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleOutboundTap}
            >
              {ctaText} <ExternalLink size={12} />
            </a>
          )}
          {onOpenRules && (
            <button type="button" className="sponsor-rules-link" onClick={onOpenRules}>
              <ShieldCheck size={13} /> Official Rules
            </button>
          )}
        </span>
      </div>
      {extraFooter}
    </div>
  );
}
