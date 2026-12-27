/*
 * Player-facing Sponsor Surfaces:
 * 1. `OffersModal` — Regional Neighbor Perks discovery (Near Home, My County, Exploring, All Iowa,
 *    manual county browsing without changing Home County, category chips, and preserved "My Perks"
 *    claimed-code history). Free-to-earn via puzzle play — zero Pop Cans or leaderboard advantages.
 * 2. `OurIowaSponsorsPanel` — Roster of active cleared Iowa sponsors + "Become a Sponsor" inquiry CTA
 *    (`VITE_SPONSOR_CONTACT_URL` with live partners contact fallback) inside Settings.
 */
import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Compass,
  Copy,
  ExternalLink,
  HeartHandshake,
  Home as HomeIcon,
  Lock,
  MapPin,
  Sparkles,
  Store,
  Ticket,
  X,
} from 'lucide-react';
import { findIowaCounty, IOWA_COUNTY_REGIONS } from './countyRegions';
import {
  discoverNeighborPerks,
  isOfferActiveForDiscovery,
  mergeHistoricalClaimedPerks,
  resolveOfferGeography,
  type PerkDiscoveryFilter,
} from './hometownHubModel';
import { chapterOf, currentLevelId, effectiveHomeCounty, type Progress } from './progress';
import {
  buildSponsorLink,
  isOfferUnlockedForPlayer,
  readLocalClaimedOffers,
  saveLocalClaimedOffer,
  SPONSOR_CATEGORY_LABELS,
  sponsorInquiryHref,
  sponsorService,
  sponsorTracker,
  type ClaimedOfferRecord,
  type LiveSponsorBundle,
  type SponsorCategory,
  type SponsorOffer,
} from './sponsors';
import { chicagoDateKey } from './xp';

type OffersModalView = 'discover' | 'my_perks';

const FILTER_OPTIONS: ReadonlyArray<{ id: PerkDiscoveryFilter; label: string }> = [
  { id: 'near_home', label: 'Near Home' },
  { id: 'my_county', label: 'My County' },
  { id: 'exploring', label: 'Exploring' },
  { id: 'all_iowa', label: 'All Iowa' },
];

export function OffersModal({
  bundle,
  progress,
  initialFilter,
  initialCounty,
  onClose,
}: {
  bundle: LiveSponsorBundle;
  progress: Progress;
  initialFilter?: PerkDiscoveryFilter;
  /** Optional initial manual county browse filter (never mutates player's saved Home County). */
  initialCounty?: string | null;
  onClose: () => void;
}) {
  const homeCounty = effectiveHomeCounty(progress);
  const exploringCounty = chapterOf(currentLevelId(progress)).county;

  const [view, setView] = useState<OffersModalView>('discover');
  const [filter, setFilter] = useState<PerkDiscoveryFilter>(
    () => initialFilter ?? (homeCounty ? 'near_home' : 'all_iowa'),
  );
  const [manualCounty, setManualCounty] = useState<string>(() => findIowaCounty(initialCounty)?.label ?? '');
  const [selectedCategory, setSelectedCategory] = useState<SponsorCategory | 'all'>('all');
  const [iowaConfirmed, setIowaConfirmed] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [localClaims, setLocalClaims] = useState<Record<string, ClaimedOfferRecord>>(() =>
    readLocalClaimedOffers(),
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const nowMs = useMemo(() => Date.now(), [bundle.day, bundle.offers.length]);
  const today = chicagoDateKey(nowMs);

  const availableCategories = useMemo(() => {
    const cats = new Set<SponsorCategory>();
    const rosterCatBySponsor = new Map(bundle.roster.map((sp) => [sp.id, sp.category]));
    for (const offer of bundle.offers) {
      if (!isOfferActiveForDiscovery(offer, today)) continue;
      const cat = offer.category ?? rosterCatBySponsor.get(offer.sponsorId);
      if (cat && cat in SPONSOR_CATEGORY_LABELS) cats.add(cat);
    }
    return Array.from(cats).sort((a, b) =>
      SPONSOR_CATEGORY_LABELS[a].localeCompare(SPONSOR_CATEGORY_LABELS[b]),
    );
  }, [bundle.offers, bundle.roster, today]);

  const discovered = useMemo(
    () =>
      discoverNeighborPerks(bundle, {
        filter,
        homeCounty,
        exploringCounty,
        manualCounty: manualCounty || null,
        category: selectedCategory,
        nowMs,
      }),
    [bundle, filter, homeCounty, exploringCounty, manualCounty, selectedCategory, nowMs],
  );

  const myClaimedPerks = useMemo(
    () => mergeHistoricalClaimedPerks(bundle, localClaims, nowMs),
    [bundle, localClaims, nowMs],
  );

  const claim = async (offer: SponsorOffer) => {
    setError(null);
    setClaimingId(offer.id);
    try {
      const res = await sponsorService().claimOffer(offer.id, iowaConfirmed);
      const geo = resolveOfferGeography(offer, bundle, nowMs);
      const snapshot: ClaimedOfferRecord = {
        offerId: offer.id,
        code: res.code,
        claimedAt: res.claimedAt,
        redeemedAt: null,
        sponsorId: offer.sponsorId,
        sponsorName: offer.sponsorName,
        sponsorUrl: offer.sponsorUrl,
        brandColor: offer.brandColor,
        title: offer.title,
        summary: offer.summary,
        terms: offer.terms,
        redemptionLocations: geo.redemptionLocations,
        primaryCounty: geo.primaryCounty?.label ?? offer.primaryCounty ?? null,
        primaryTown: geo.primaryTown || offer.primaryTown || null,
        endsOn: offer.endsOn,
      };
      saveLocalClaimedOffer(snapshot);
      setLocalClaims(readLocalClaimedOffers());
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

  const needsHomeCountyForFilter =
    !manualCounty && !homeCounty && (filter === 'near_home' || filter === 'my_county');

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="offers-modal-title" onClick={onClose}>
      <div className="settings-sheet offers-discovery-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <h2 id="offers-modal-title">Neighbor Perks</h2>
          <button className="sheet-close" onClick={onClose} aria-label="Close Neighbor Perks">
            <X size={18} />
          </button>
        </div>

        <p className="join-intro">
          Free in-store treats from local Iowa businesses, unlocked by puzzle play — <b>0 Pop Cans</b> and never tied to
          rank or purchases.
        </p>

        {/* Primary View Tabs: Discover vs. Preserved My Perks */}
        <div className="offers-view-tabs" role="tablist" aria-label="Neighbor Perks views">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'discover'}
            className={`offers-view-tab ${view === 'discover' ? 'is-active' : ''}`}
            onClick={() => setView('discover')}
          >
            <Compass size={14} /> Discover Perks
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'my_perks'}
            className={`offers-view-tab ${view === 'my_perks' ? 'is-active' : ''}`}
            onClick={() => setView('my_perks')}
          >
            <Ticket size={14} /> My Perks ({myClaimedPerks.length})
          </button>
        </div>

        {view === 'discover' ? (
          <>
            {/* 4 Regional Discovery Filters */}
            <div className="offers-filter-bar" role="group" aria-label="Filter Neighbor Perks by area">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`offers-filter-pill ${filter === opt.id && !manualCounty ? 'is-active' : ''}`}
                  onClick={() => {
                    setFilter(opt.id);
                    setManualCounty('');
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Manual County Browse (never changes player's saved Home County) */}
            <div className="offers-county-browse">
              <label className="offers-county-browse-label" htmlFor="offers-manual-county">
                <MapPin size={13} /> Browse county:
              </label>
              <select
                id="offers-manual-county"
                name="manualCounty"
                className="offers-county-select"
                value={manualCounty}
                onChange={(e) => setManualCounty(e.target.value)}
                aria-label="Browse perks in any Iowa county without changing Home County"
              >
                <option value="">
                  {filter === 'exploring'
                    ? `Current road trip (${exploringCounty})`
                    : homeCounty
                      ? `Using ${homeCounty}`
                      : 'Choose any Iowa county…'}
                </option>
                {IOWA_COUNTY_REGIONS.map((c) => (
                  <option key={c.id} value={c.label}>
                    {c.label}
                  </option>
                ))}
              </select>
              {manualCounty && (
                <button
                  type="button"
                  className="offers-county-reset"
                  onClick={() => setManualCounty('')}
                  aria-label="Clear manual county filter"
                >
                  Reset
                </button>
              )}
            </div>

            {manualCounty && (
              <p className="offers-browse-note">
                Showing perks around <b>{manualCounty}</b> — your saved Home County is unchanged.
              </p>
            )}

            {/* Optional Category Filter Chips */}
            {availableCategories.length > 1 && (
              <div className="offers-category-chips" role="group" aria-label="Filter Neighbor Perks by category">
                <button
                  type="button"
                  className={`offers-cat-chip ${selectedCategory === 'all' ? 'is-active' : ''}`}
                  onClick={() => setSelectedCategory('all')}
                >
                  All Categories
                </button>
                {availableCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`offers-cat-chip ${selectedCategory === cat ? 'is-active' : ''}`}
                    onClick={() => setSelectedCategory(cat)}
                  >
                    {SPONSOR_CATEGORY_LABELS[cat]}
                  </button>
                ))}
              </div>
            )}

            <label className="join-check" style={{ marginBottom: 10 }}>
              <input id="offers-iowa-confirmed" name="iowaConfirmed" type="checkbox" checked={iowaConfirmed} onChange={(e) => setIowaConfirmed(e.target.checked)} />
              <span>I am redeeming in Iowa at a participating sponsor location.</span>
            </label>

            {error && <p className="join-error">{error}</p>}

            {needsHomeCountyForFilter ? (
              <div className="offers-empty-card">
                <HomeIcon size={24} />
                <p>
                  <b>No Home County set yet.</b> Pick any county above to browse locally, or switch to{' '}
                  <b>Exploring ({exploringCounty})</b> or <b>All Iowa</b>.
                </p>
                <div className="offers-empty-actions">
                  <button type="button" className="offers-filter-pill is-active" onClick={() => setFilter('exploring')}>
                    Exploring ({exploringCounty.replace(/ County$/i, '')})
                  </button>
                  <button type="button" className="offers-filter-pill" onClick={() => setFilter('all_iowa')}>
                    See All Iowa
                  </button>
                </div>
              </div>
            ) : discovered.length === 0 ? (
              <div className="offers-empty-card">
                <p>
                  No active Neighbor Perks match this area right now. Try switching to <b>All Iowa</b> or browsing a
                  nearby county!
                </p>
                {filter !== 'all_iowa' && (
                  <button
                    type="button"
                    className="offers-filter-pill is-active"
                    onClick={() => {
                      setManualCounty('');
                      setSelectedCategory('all');
                      setFilter('all_iowa');
                    }}
                  >
                    Show All Iowa Perks
                  </button>
                )}
              </div>
            ) : (
              <div className="offers-modal-list">
                {discovered.map((item) => {
                  const { offer, geo } = item;
                  const gate = isOfferUnlockedForPlayer(offer, progress);
                  const savedClaim = localClaims[offer.id];
                  const code = savedClaim?.code ?? offer.claimedCode ?? null;
                  const redeemedAt = savedClaim?.redeemedAt ?? offer.redeemedAt ?? null;
                  const outUrl = buildSponsorLink(offer.sponsorUrl, 'offer_sheet');
                  const physicalLocation = [geo.primaryTown, geo.primaryCounty?.label].filter(Boolean).join(' · ');
                  return (
                    <div
                      key={offer.id}
                      className={`offer-card ${item.isFeaturedForView ? 'is-featured-perk' : ''}`}
                    >
                      <div className="sponsor-roster-top">
                        <div className="sponsor-roster-meta">
                          <span className="sp-eyebrow-row">
                            <small>
                              Presented by <b>{offer.sponsorName}</b>
                            </small>
                            {item.isFeaturedForView ? (
                              <span className="sp-badge is-featured">Featured Partner</span>
                            ) : (
                              <span className="sp-badge">Sponsored</span>
                            )}
                          </span>
                          <b>{offer.title}</b>
                          <div className="offer-geo-badges">
                            {physicalLocation && (
                              <span className="offer-geo-pill">
                                <MapPin size={10} /> {physicalLocation}
                              </span>
                            )}
                            {item.isFromNeighboringCounty && (
                              <span className="offer-geo-pill is-neighbor">
                                From {item.originCountyLabel}
                              </span>
                            )}
                            {item.matchOrigin === 'statewide' && (
                              <span className="offer-geo-pill">Statewide Iowa</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <p className="sponsor-roster-tagline">{offer.summary}</p>

                      <p className="offer-redemption-where">
                        <Store size={12} /> <b>Redeem at:</b> {geo.redemptionLocations}
                      </p>

                      {code ? (
                        <div className="offer-code-wrap">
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
                          <small className={`offer-claim-status ${redeemedAt ? 'is-redeemed' : ''}`}>
                            {redeemedAt ? (
                              <>
                                <CheckCircle2 size={11} /> Confirmed redeemed in store
                              </>
                            ) : (
                              'Claimed — show this code at the counter to redeem'
                            )}
                          </small>
                        </div>
                      ) : !gate.unlocked ? (
                        <span className="sp-visit-chip" style={{ alignSelf: 'flex-start', opacity: 0.85 }}>
                          <Lock size={12} /> {gate.requirementText}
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
          </>
        ) : (
          /* Preserved "My Perks" Historical Claimed Codes Tab */
          <div className="offers-my-perks">
            {myClaimedPerks.length === 0 ? (
              <div className="offers-empty-card">
                <Ticket size={24} />
                <p>
                  You haven&apos;t claimed any Neighbor Perk codes yet. Unlock free in-store treats by playing puzzles —
                  your claimed codes stay saved right here!
                </p>
                <button
                  type="button"
                  className="offers-filter-pill is-active"
                  onClick={() => setView('discover')}
                >
                  Browse Neighbor Perks
                </button>
              </div>
            ) : (
              <div className="offers-modal-list">
                {myClaimedPerks.map((perk) => {
                  const outUrl = buildSponsorLink(perk.sponsorUrl, 'offer_sheet');
                  return (
                    <div key={perk.offerId} className="offer-card is-my-perk">
                      <div className="sponsor-roster-top">
                        <div className="sponsor-roster-meta">
                          <span className="sp-eyebrow-row">
                            <small>
                              <b>{perk.sponsorName}</b>
                              {perk.primaryCounty ? ` · ${perk.primaryCounty}` : ''}
                            </small>
                            <span
                              className={`offer-state-pill ${
                                perk.redemptionState === 'redeemed' ? 'is-redeemed' : 'is-claimed'
                              }`}
                            >
                              {perk.redemptionState === 'redeemed' ? 'Redeemed in Store' : 'Code Claimed'}
                            </span>
                          </span>
                          <b>{perk.title}</b>
                        </div>
                      </div>

                      <div className="offer-code-box">
                        <span>{perk.code}</span>
                        <button
                          type="button"
                          className="sp-visit-chip"
                          onClick={() => void copyCode(perk.offerId, perk.code)}
                          aria-label={`Copy code ${perk.code}`}
                        >
                          {copiedId === perk.offerId ? (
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

                      <p className="offer-redemption-where">
                        <Store size={12} /> <b>Redeem at:</b> {perk.redemptionLocations}
                      </p>

                      <p className="offer-terms">
                        {perk.redemptionState === 'redeemed'
                          ? `Confirmed redeemed via store POS${perk.redeemedAt ? ` on ${perk.redeemedAt.slice(0, 10)}` : ''}.`
                          : 'Claimed (not yet confirmed redeemed in store). Show code at counter.'}
                        {!perk.isOfferCurrentlyActive && perk.endsOn ? ` · Campaign window ended ${perk.endsOn}.` : ''}
                        {outUrl && (
                          <>
                            {' · '}
                            <a href={outUrl} target="_blank" rel="noopener noreferrer">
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
