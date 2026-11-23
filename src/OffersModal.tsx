/*
 * Player-facing Sponsor Surfaces:
 * 1. `OffersModal` — Free-to-earn Iowa in-store coupon codes ("Neighbor Perks"), unlocked by puzzle play
 *    (never tied to rank or real-money purchases), with Iowa-location confirmation and 1-per-player codes.
 * 2. `OurIowaSponsorsPanel` — Roster of active cleared Iowa sponsors + "Become a Sponsor" inquiry CTA
 *    (`VITE_SPONSOR_CONTACT_URL` with mailto fallback) inside Settings.
 */
import { useState } from 'react';
import { Check, Copy, ExternalLink, HeartHandshake, Lock, MapPin, Sparkles, Ticket, X } from 'lucide-react';
import { ENABLE_SPONSORS } from './brand';
import posthog from './posthog';
import type { Progress } from './progress';
import {
  buildSponsorLink,
  isOfferUnlockedForPlayer,
  SPONSOR_CATEGORY_LABELS,
  sponsorInquiryHref,
  sponsorService,
  sponsorTracker,
  type LiveSponsorBundle,
  type SponsorOffer,
} from './sponsors';

export function OffersModal({
  bundle,
  progress,
  onClose,
}: {
  bundle: LiveSponsorBundle;
  progress: Progress;
  onClose: () => void;
}) {
  const [iowaConfirmed, setIowaConfirmed] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [localCodes, setLocalCodes] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!ENABLE_SPONSORS) return null;

  const claim = async (offer: SponsorOffer) => {
    setError(null);
    setClaimingId(offer.id);
    try {
      const res = await sponsorService().claimOffer(offer.id, iowaConfirmed);
      setLocalCodes((prev) => ({ ...prev, [offer.id]: res.code }));
      posthog.capture('sponsor_offer_claimed', { unlock_rule: offer.unlockRule });
      if (offer.sponsorshipId) {
        sponsorTracker.recordTap(offer.sponsorshipId, 'offer_sheet');
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not claim offer code.');
    } finally {
      setClaimingId(null);
    }
  };

  const copyCode = async (offerId: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(offerId);
      window.setTimeout(() => setCopiedId((cur) => (cur === offerId ? null : cur)), 1800);
    } catch {
      // Clipboard API unavailable; code remains selectable.
    }
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="offers-modal-title" onClick={onClose}>
      <div className="settings-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2 id="offers-modal-title">Neighbor Perks</h2>
          <button className="sheet-close" onClick={onClose} aria-label="Close Neighbor Perks">
            <X size={18} />
          </button>
        </div>

        <p className="join-intro">
          Free in-store treats from local Iowa sponsors, unlocked simply by playing puzzles — never tied to rank or
          purchases.
        </p>

        <label className="join-check" style={{ marginBottom: 10 }}>
          <input type="checkbox" checked={iowaConfirmed} onChange={(e) => setIowaConfirmed(e.target.checked)} />
          <span>I am redeeming in Iowa at a participating sponsor location.</span>
        </label>

        {error && <p className="join-error">{error}</p>}

        {bundle.offers.length === 0 ? (
          <p className="settings-version">No active sponsor perks today — check back soon!</p>
        ) : (
          <div className="offers-modal-list">
            {bundle.offers.map((offer) => {
              const gate = isOfferUnlockedForPlayer(offer, progress);
              const code = localCodes[offer.id] ?? offer.claimedCode ?? null;
              const outUrl = buildSponsorLink(offer.sponsorUrl, 'offer_sheet');
              return (
                <div key={offer.id} className="offer-card">
                  <div className="sponsor-roster-top">
                    <div className="sponsor-roster-meta">
                      <span className="sp-eyebrow-row">
                        <small>
                          Presented by <b>{offer.sponsorName}</b>
                        </small>
                        <span className="sp-badge">Sponsored</span>
                      </span>
                      <b>{offer.title}</b>
                    </div>
                  </div>
                  <p className="sponsor-roster-tagline">{offer.summary}</p>

                  {code ? (
                    <div className="offer-code-box">
                      <span>{code}</span>
                      <button
                        type="button"
                        className="sp-visit-chip"
                        onClick={() => void copyCode(offer.id, code)}
                        aria-label={`Copy code ${code}`}
                      >
                        {copiedId === offer.id ? (
                          <>
                            <Check size={12} /> Copied
                          </>
                        ) : (
                          <>
                            <Copy size={12} /> Copy
                          </>
                        )}
                      </button>
                    </div>
                  ) : !gate.unlocked ? (
                    <span className="sp-visit-chip" style={{ alignSelf: 'flex-start', opacity: 0.85 }}>
                      <Lock size={12} /> {gate.requirementText}
                    </span>
                  ) : offer.remainingCodes <= 0 ? (
                    <span className="sp-visit-chip" style={{ alignSelf: 'flex-start', opacity: 0.75 }}>
                      All codes claimed for this batch
                    </span>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <small style={{ color: '#6b4523', fontSize: 11 }}>
                        <Sparkles size={11} /> {offer.remainingCodes} codes left
                      </small>
                      <button
                        type="button"
                        className="chunky chunky-green"
                        style={{ padding: '6px 12px', fontSize: 12.5 }}
                        disabled={claimingId === offer.id || !iowaConfirmed}
                        onClick={() => void claim(offer)}
                      >
                        <Ticket size={14} /> {claimingId === offer.id ? 'Claiming…' : 'Claim Free Code'}
                      </button>
                    </div>
                  )}

                  <p className="offer-terms">
                    {offer.terms}
                    {outUrl && (
                      <>
                        {' · '}
                        <a
                          href={outUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            if (offer.sponsorshipId) sponsorTracker.recordTap(offer.sponsorshipId, 'offer_sheet');
                          }}
                        >
                          Locations <ExternalLink size={10} style={{ display: 'inline' }} />
                        </a>
                      </>
                    )}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function OurIowaSponsorsPanel({ bundle }: { bundle: LiveSponsorBundle }) {
  const inquiryHref = sponsorInquiryHref();
  const isExternalHttp = /^https:\/\//i.test(inquiryHref);

  return (
    <div className="settings-text">
      <p style={{ marginTop: 0 }}>
        These Iowa businesses fund Weekly, Monthly, Year-End, and County prizes so the Prize Board stays 100% free to
        compete on.
      </p>

      {bundle.roster.length === 0 ? (
        <p>New local Iowa sponsors are joining soon!</p>
      ) : (
        <div className="sponsors-roster-list">
          {bundle.roster.map((sp) => {
            const outUrl = buildSponsorLink(sp.websiteUrl, 'sponsors_roster');
            const matchingFlight = bundle.sponsorships.find((f) => f.sponsorId === sp.id);
            return (
              <div key={sp.id} className="sponsor-roster-card">
                <div className="sponsor-roster-top">
                  <span
                    className="sp-crest-monogram"
                    style={{ width: 32, height: 32, backgroundColor: sp.brandColor || '#b85a1a' }}
                    aria-hidden="true"
                  >
                    {sp.name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((w) => w[0]?.toUpperCase() ?? '')
                      .join('')}
                  </span>
                  <div className="sponsor-roster-meta">
                    <b>{sp.name}</b>
                    <small>
                      <MapPin size={10} style={{ display: 'inline', verticalAlign: '-1px' }} />{' '}
                      {[sp.homeTown, sp.homeCounty].filter(Boolean).join(', ') || 'Iowa'} ·{' '}
                      {SPONSOR_CATEGORY_LABELS[sp.category]}
                    </small>
                  </div>
                  {outUrl && (
                    <a
                      className="sp-visit-chip"
                      href={outUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        if (matchingFlight) sponsorTracker.recordTap(matchingFlight.id, 'sponsors_roster');
                      }}
                    >
                      Visit <ExternalLink size={11} />
                    </a>
                  )}
                </div>
                {sp.tagline && <p className="sponsor-roster-tagline">{sp.tagline}</p>}
              </div>
            );
          })}
        </div>
      )}

      <div className="sponsor-become-box">
        <p style={{ margin: '0 0 7px' }}>
          <b>Own an Iowa business?</b> Present a Weekly/Monthly Prize, sponsor a County Postcard, or share an in-store
          Neighbor Perk.
        </p>
        <a
          className="sp-offer-pill"
          href={inquiryHref}
          target={isExternalHttp ? '_blank' : undefined}
          rel={isExternalHttp ? 'noopener noreferrer' : undefined}
        >
          <HeartHandshake size={13} /> Become a Sponsor
        </a>
      </div>
    </div>
  );
}
