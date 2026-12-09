/*
 * Shared wooden Iowa "Presented by" sign lockup + 50%/1s IntersectionObserver impression hook.
 *
 * Every sponsor surface in the app renders through `SponsorLockup` so:
 * - Disclosures ("Sponsored", "Presented by", "Postage paid by") are consistent and unmistakable.
 * - Impressions count at most once per session per placement after >=50% visibility for >=1,000 ms.
 * - Outbound taps use `https://` + UTM tags and sit safely away from gameplay / primary navigation CTAs.
 * - When no sponsor flight is live, nothing renders (never an empty "Your ad here" box).
 */
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { Clock, ExternalLink, Gift, ShieldCheck, Sparkles, Stamp, Ticket } from 'lucide-react';
import { ENABLE_SPONSORS } from './brand';
import {
  buildSponsorLink,
  sponsorService,
  sponsorTracker,
  subscribeSponsorBundle,
  type LiveSponsorBundle,
  type SponsorshipFlight,
  type SponsorSurface,
} from './sponsors';

const EMPTY_SPONSOR_BUNDLE: LiveSponsorBundle = {
  day: '',
  sponsorships: [],
  roster: [],
  offers: [],
};

export function useLiveSponsors(): LiveSponsorBundle {
  const [bundle, setBundle] = useState<LiveSponsorBundle>(() =>
    ENABLE_SPONSORS ? sponsorService().getCachedBundle() : EMPTY_SPONSOR_BUNDLE,
  );

  useEffect(() => {
    if (!ENABLE_SPONSORS) return undefined;
    let alive = true;
    const load = (force = false) => {
      void sponsorService()
        .getLiveBundle(force)
        .then((next) => {
          if (alive) setBundle(next);
        });
    };
    load(false);
    const unsub = subscribeSponsorBundle(() => load(true));
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  return ENABLE_SPONSORS ? bundle : EMPTY_SPONSOR_BUNDLE;
}

export function useSponsorImpression(
  sponsorshipId: string | undefined | null,
  surface: SponsorSurface,
  disabled = false,
): (node: HTMLElement | null) => void {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (disabled || !ENABLE_SPONSORS || !node || !sponsorshipId) return undefined;
    if (sponsorTracker.hasImpressed(sponsorshipId, surface)) return undefined;

    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const onVisChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        clearTimer();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisChange);
    }

    if (typeof IntersectionObserver === 'undefined') {
      timerRef.current = window.setTimeout(() => {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          sponsorTracker.recordImpression(sponsorshipId, surface);
        }
      }, 1000);
      return () => {
        clearTimer();
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisChange);
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (
          entry &&
          entry.isIntersecting &&
          entry.intersectionRatio >= 0.5 &&
          (typeof document === 'undefined' || document.visibilityState === 'visible')
        ) {
          if (timerRef.current === null && !sponsorTracker.hasImpressed(sponsorshipId, surface)) {
            timerRef.current = window.setTimeout(() => {
              timerRef.current = null;
              if (typeof document === 'undefined' || document.visibilityState === 'visible') {
                sponsorTracker.recordImpression(sponsorshipId, surface);
              }
            }, 1000);
          }
        } else {
          clearTimer();
        }
      },
      { threshold: [0, 0.5, 1] },
    );

    observer.observe(node);
    return () => {
      clearTimer();
      observer.disconnect();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [disabled, node, sponsorshipId, surface]);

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
  const attachRef = useSponsorImpression(flight?.id, surface, previewMode || !ENABLE_SPONSORS);
  if ((!ENABLE_SPONSORS && !previewMode) || !flight) return null;

  const rawHref = flight.creative.targetUrl || flight.sponsorUrl;
  const outUrl = buildSponsorLink(rawHref, surface);
  const ctaText = flight.creative.ctaLabel || 'Visit';
  const accentStyle = { '--sp-accent': flight.brandColor || '#b85a1a' } as CSSProperties;

  const handleOutboundTap = () => {
    if (!previewMode) sponsorTracker.recordTap(flight.id, surface);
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
            if (!previewMode) sponsorTracker.recordTap(flight.id, surface);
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
