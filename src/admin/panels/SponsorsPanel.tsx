import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  FileCheck2,
  HeartHandshake,
  ImagePlus,
  RefreshCw,
} from 'lucide-react';
import { APP_NAME, MIDWEST_STATES } from '../../brand';
import { SponsorLockup } from '../../SponsorLockup';
import {
  checkSponsorshipConflicts,
  chicagoDateRangeToHalfOpen,
  DEFAULT_SPONSOR_STATE,
  EXCLUSIVITY_SCOPE_LABELS,
  isSponsorClearedToPublish,
  MAX_SPONSOR_LOGO_BYTES,
  PAYMENT_STATUS_LABELS,
  SPONSOR_CATEGORY_LABELS,
  SPONSORSHIP_INVENTORY_RULES,
  SPONSORSHIP_STATUS_LABELS,
  statusIsPubliclyActive,
  validateSponsorInput,
  validateSponsorLogoMeta,
  type ExclusivityScope,
  type SponsorAdminRecord,
  type SponsorCategory,
  type SponsorshipFlight,
  type SponsorshipPaymentStatus,
  type SponsorshipPlacement,
  type SponsorshipStatus,
} from '../../sponsors';
import { IOWA_COUNTIES } from '../../SubmitPhotoModal';
import { chicagoDateKey, chicagoPeriodKey, type LeaderboardPeriod } from '../../xp';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  adminListFlights,
  adminListSponsors,
  adminSaveFlight,
  adminSaveSponsor,
  adminUploadSponsorLogo,
} from '../services/adminSponsors';

function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta, 12)).toISOString().slice(0, 10);
}

export function SponsorsPanel({ onToast }: { onToast: (msg: string) => void }) {
  const [subView, setSubView] = useState<'roster' | 'flights'>('roster');
  const [sponsors, setSponsors] = useState<SponsorAdminRecord[]>([]);
  const [flights, setFlights] = useState<SponsorshipFlight[]>([]);
  const [confirmLiveFlight, setConfirmLiveFlight] = useState(false);
  const [busy, setBusy] = useState(false);

  // Roster state
  const [editId, setEditId] = useState<string | undefined>(undefined);
  const [spName, setSpName] = useState('');
  const [spTagline, setSpTagline] = useState('');
  const [spCategory, setSpCategory] = useState<SponsorCategory>('food_dining');
  const [spUrl, setSpUrl] = useState('');
  const [spColor, setSpColor] = useState('#b85a1a');
  const [spTown, setSpTown] = useState('');
  const [spCounty, setSpCounty] = useState('Polk County');
  const [spLogoUrl, setSpLogoUrl] = useState<string | undefined>(undefined);
  const [spLogoApprovedAt, setSpLogoApprovedAt] = useState<string | null>(null);
  const [spActive, setSpActive] = useState(true);
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [signedOn, setSignedOn] = useState('');
  const [brandPerm, setBrandPerm] = useState(false);
  const [deliveryNote, setDeliveryNote] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Flight & contract state
  const today = chicagoDateKey();
  const [flId, setFlId] = useState<string | undefined>(undefined);
  const [flSponsorId, setFlSponsorId] = useState('');
  const [flPlacement, setFlPlacement] = useState<SponsorshipPlacement>('weekly_community');
  const [flState, setFlState] = useState<string>(DEFAULT_SPONSOR_STATE);
  const [flPeriodKind, setFlPeriodKind] = useState<LeaderboardPeriod>('week');
  const [flPeriodKey, setFlPeriodKey] = useState(() => chicagoPeriodKey('week'));
  const [flCounties, setFlCounties] = useState<string[]>([]);
  const [flStart, setFlStart] = useState(today);
  const [flEnd, setFlEnd] = useState(() => shiftDay(today, 6));
  const [flStatus, setFlStatus] = useState<SponsorshipStatus>('reserved');
  const [flExclusivity, setFlExclusivity] = useState<ExclusivityScope>('placement_default');
  const [flPauseReleases, setFlPauseReleases] = useState(false);
  const [flContractValueUsd, setFlContractValueUsd] = useState('');
  const [flPaymentStatus, setFlPaymentStatus] = useState<SponsorshipPaymentStatus>('unpaid');
  const [flContractNotes, setFlContractNotes] = useState('');
  const [flSaveError, setFlSaveError] = useState<string | null>(null);
  const [flHeadline, setFlHeadline] = useState('');
  const [flSubline, setFlSubline] = useState('');
  const [flCta, setFlCta] = useState('Visit');
  const [flArv, setFlArv] = useState('50');

  const refreshAll = async () => {
    setBusy(true);
    try {
      const [spList, flList] = await Promise.all([adminListSponsors(), adminListFlights()]);
      setSponsors(spList);
      setFlights(flList);
      if (!flSponsorId && spList[0]) setFlSponsorId(spList[0].id);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load sponsor data.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void refreshAll();
  }, []);

  const selectSponsor = (sp: SponsorAdminRecord) => {
    setEditId(sp.id);
    setSpName(sp.name);
    setSpTagline(sp.tagline);
    setSpCategory(sp.category);
    setSpUrl(sp.websiteUrl ?? '');
    setSpColor(sp.brandColor || '#b85a1a');
    setSpTown(sp.homeTown);
    setSpCounty(sp.homeCounty || 'Polk County');
    setSpLogoUrl(sp.logoUrl);
    setSpLogoApprovedAt(sp.logoApprovedAt ?? null);
    setSpActive(sp.active);
    setContactName(sp.privateInfo.contactName);
    setContactEmail(sp.privateInfo.contactEmail);
    setContactPhone(sp.privateInfo.contactPhone);
    setSignedOn(sp.privateInfo.agreementSignedOn ?? '');
    setBrandPerm(sp.privateInfo.brandPermissionGranted);
    setDeliveryNote(sp.privateInfo.prizeDeliveryNote);
    setInternalNotes(sp.privateInfo.internalNotes);
  };

  const resetSponsorForm = () => {
    setEditId(undefined);
    setSpName('');
    setSpTagline('');
    setSpCategory('food_dining');
    setSpUrl('');
    setSpColor('#b85a1a');
    setSpTown('');
    setSpCounty('Polk County');
    setSpLogoUrl(undefined);
    setSpLogoApprovedAt(null);
    setSpActive(true);
    setContactName('');
    setContactEmail('');
    setContactPhone('');
    setSignedOn('');
    setBrandPerm(false);
    setDeliveryNote('');
    setInternalNotes('');
  };

  const draftSponsorCheck = validateSponsorInput({
    name: spName || 'Draft',
    tagline: spTagline,
    category: spCategory,
    websiteUrl: spUrl || undefined,
    brandColor: spColor,
  });

  const draftCleared = isSponsorClearedToPublish(
    {
      active: spActive,
      category: spCategory,
      name: spName || 'Draft',
      tagline: spTagline,
      logoUrl: spLogoUrl,
      logoApprovedAt: spLogoApprovedAt,
    },
    { agreementSignedOn: signedOn || null, brandPermissionGranted: brandPerm },
  );

  const handleSaveSponsor = async () => {
    setBusy(true);
    try {
      const saved = await adminSaveSponsor(
        {
          id: editId,
          name: spName,
          tagline: spTagline,
          logoUrl: spLogoUrl,
          websiteUrl: spUrl || undefined,
          category: spCategory,
          brandColor: spColor,
          homeTown: spTown,
          homeCounty: spCounty,
          logoApprovedAt: spLogoApprovedAt,
          active: spActive,
        },
        {
          contactName,
          contactEmail,
          contactPhone,
          agreementSignedOn: signedOn || null,
          brandPermissionGranted: brandPerm,
          prizeDeliveryNote: deliveryNote,
          internalNotes,
        },
      );
      setEditId(saved.id);
      onToast(`Saved sponsor "${saved.name}".`);
      await refreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save sponsor.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogoFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const metaCheck = validateSponsorLogoMeta({ mimeType: file.type, sizeBytes: file.size });
    if (!metaCheck.ok) {
      onToast(metaCheck.reason!);
      return;
    }
    if (!editId) {
      onToast('Save the sponsor record first, then upload its PNG/WebP logo.');
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read logo file.'));
        reader.readAsDataURL(file);
      });
      const uploadedUrl = await adminUploadSponsorLogo(editId, {
        name: file.name,
        type: file.type,
        size: file.size,
        dataUrl,
      });
      setSpLogoUrl(uploadedUrl);
      setSpLogoApprovedAt(new Date().toISOString());
      onToast('Logo verified (PNG/WebP, 32..2048px, ≤128 KB) & approved.');
      await refreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const selectedFlightSponsor = useMemo(
    () => sponsors.find((s) => s.id === flSponsorId) ?? null,
    [sponsors, flSponsorId],
  );

  const placementSupportsCounties =
    flPlacement === 'county_presenting' ||
    flPlacement === 'county_postage' ||
    flPlacement === 'featured_neighbor_perk' ||
    flPlacement === 'standard_neighbor_perk' ||
    flExclusivity === 'county_industry' ||
    flExclusivity === 'multi_county_industry';

  const placementUsesPrizePeriod =
    flPlacement === 'prize_presenter' ||
    flPlacement === 'weekly_community' ||
    flPlacement === 'monthly_championship' ||
    flPlacement === 'statewide_presenting_annual';

  const effectivePeriodKind: LeaderboardPeriod | null =
    flPlacement === 'weekly_community'
      ? 'week'
      : flPlacement === 'monthly_championship'
        ? 'month'
        : flPlacement === 'statewide_presenting_annual'
          ? 'year'
          : flPlacement === 'prize_presenter'
            ? flPeriodKind
            : null;

  const liveConflicts = useMemo(() => {
    const halfOpen = flEnd >= flStart ? chicagoDateRangeToHalfOpen(flStart, flEnd) : null;
    return checkSponsorshipConflicts(
      {
        id: flId ?? '__new__',
        sponsorId: flSponsorId,
        sponsorName: selectedFlightSponsor?.name,
        category: selectedFlightSponsor?.category,
        industryCategory: selectedFlightSponsor?.category,
        placement: flPlacement,
        state: flState,
        periodKind: effectivePeriodKind,
        periodKey: effectivePeriodKind ? flPeriodKey : null,
        county: placementSupportsCounties && flCounties.length === 1 ? flCounties[0] : null,
        counties: placementSupportsCounties ? flCounties : [],
        startsOn: flStart,
        endsOn: flEnd,
        startsAt: halfOpen?.startsAt ?? null,
        endsAt: halfOpen?.endsAt ?? null,
        status: flStatus,
        exclusivityScope: flExclusivity,
        pauseReleasesInventory: flPauseReleases,
      },
      flights,
    );
  }, [
    flId,
    flSponsorId,
    selectedFlightSponsor,
    flPlacement,
    flState,
    effectivePeriodKind,
    flPeriodKey,
    placementSupportsCounties,
    flCounties,
    flStart,
    flEnd,
    flStatus,
    flExclusivity,
    flPauseReleases,
    flights,
  ]);

  const previewFlight: SponsorshipFlight | null = useMemo(() => {
    const sp = selectedFlightSponsor;
    if (!sp) return null;
    return {
      id: flId ?? 'preview-flight',
      sponsorId: sp.id,
      sponsorName: sp.name,
      sponsorTagline: sp.tagline,
      sponsorLogoUrl: sp.logoUrl,
      sponsorUrl: sp.websiteUrl,
      category: sp.category,
      industryCategory: sp.category,
      brandColor: sp.brandColor,
      homeTown: sp.homeTown,
      homeCounty: sp.homeCounty,
      placement: flPlacement,
      state: flState,
      periodKind: effectivePeriodKind,
      periodKey: effectivePeriodKind ? flPeriodKey : null,
      county: placementSupportsCounties && flCounties.length === 1 ? flCounties[0] : null,
      counties: placementSupportsCounties ? flCounties : [],
      startsOn: flStart,
      endsOn: flEnd,
      status: flStatus,
      exclusivityScope: flExclusivity,
      pauseReleasesInventory: flPauseReleases,
      creative: {
        headline: flHeadline || sp.tagline,
        subline: flSubline,
        ctaLabel: flCta || 'Visit',
        prizeTitle: flHeadline || 'Sponsored Iowa Prize',
        prizeDescription: flSubline || sp.tagline,
        arvUsd: Number(flArv) || 0,
      },
    };
  }, [
    selectedFlightSponsor,
    flId,
    flPlacement,
    flState,
    effectivePeriodKind,
    flPeriodKey,
    placementSupportsCounties,
    flCounties,
    flStart,
    flEnd,
    flStatus,
    flExclusivity,
    flPauseReleases,
    flHeadline,
    flSubline,
    flCta,
    flArv,
  ]);

  const commitFlightSave = async () => {
    if (!flSponsorId) {
      onToast('Choose a sponsor first.');
      return;
    }
    setBusy(true);
    setFlSaveError(null);
    try {
      const parsedUsd = flContractValueUsd.trim() === '' ? null : Number(flContractValueUsd);
      const contractValueCents =
        parsedUsd !== null && Number.isFinite(parsedUsd) && parsedUsd >= 0 ? Math.round(parsedUsd * 100) : null;
      const halfOpen = chicagoDateRangeToHalfOpen(flStart, flEnd);
      await adminSaveFlight({
        id: flId,
        sponsorId: flSponsorId,
        placement: flPlacement,
        state: flState,
        periodKind: effectivePeriodKind,
        periodKey: effectivePeriodKind ? flPeriodKey : null,
        county: placementSupportsCounties && flCounties.length === 1 ? flCounties[0] : null,
        counties: placementSupportsCounties ? flCounties : [],
        industryCategory: selectedFlightSponsor?.category ?? null,
        startsOn: flStart,
        endsOn: flEnd,
        startsAt: halfOpen.startsAt,
        endsAt: halfOpen.endsAt,
        status: flStatus,
        exclusivityScope: flExclusivity,
        pauseReleasesInventory: flPauseReleases,
        contract: {
          contractValueCents,
          paymentStatus: flPaymentStatus,
          internalNotes: flContractNotes.trim(),
        },
        creative: {
          headline: flHeadline.trim(),
          subline: flSubline.trim(),
          ctaLabel: flCta.trim() || 'Visit',
          prizeTitle: placementUsesPrizePeriod ? flHeadline.trim() : undefined,
          prizeDescription: placementUsesPrizePeriod ? flSubline.trim() : undefined,
          arvUsd: placementUsesPrizePeriod ? Math.max(0, Number(flArv) || 0) : undefined,
        },
      });
      setFlId(undefined);
      setConfirmLiveFlight(false);
      setFlSaveError(null);
      onToast('Sponsorship saved.');
      await refreshAll();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not save sponsorship.';
      setFlSaveError(message);
      setConfirmLiveFlight(false);
      onToast(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="adm-subbar">
        <div className="adm-seg">
          <button
            type="button"
            className={subView === 'roster' ? 'on' : ''}
            onClick={() => setSubView('roster')}
          >
            <HeartHandshake size={14} /> Sponsor Roster &amp; Agreements ({sponsors.length})
          </button>
          <button
            type="button"
            className={subView === 'flights' ? 'on' : ''}
            onClick={() => setSubView('flights')}
          >
            <Calendar size={14} /> Flights &amp; Non-Tracking Surface Previews ({flights.length})
          </button>
        </div>
        <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" disabled={busy} onClick={() => void refreshAll()}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {subView === 'roster' ? (
        <div className="adm-two-col">
          <section className="adm-card">
            <div className="adm-card-head">
              <h3>
                <HeartHandshake size={17} /> Iowa Sponsor Roster
              </h3>
              <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={resetSponsorForm}>
                + New Sponsor
              </button>
            </div>
            <p className="adm-muted">
              Brand-use guardrail: No sponsor name or logo can go live publicly until a signed agreement date and
              explicit brand permission are recorded in admin-only <code>sponsor_private</code>.
            </p>
            <div className="adm-table-list">
              {sponsors.length === 0 && <p className="adm-empty">No sponsors added yet.</p>}
              {sponsors.map((sp) => {
                const cleared = isSponsorClearedToPublish(sp, sp.privateInfo);
                return (
                  <button
                    key={sp.id}
                    type="button"
                    className={`adm-list-row-btn ${editId === sp.id ? 'on' : ''}`}
                    onClick={() => selectSponsor(sp)}
                  >
                    <span>
                      <b>
                        {sp.name} {cleared ? '✓ Cleared' : '· Draft / Hold'}
                      </b>
                      <small>
                        {sp.homeTown ? `${sp.homeTown}, ` : ''}
                        {sp.homeCounty} · {SPONSOR_CATEGORY_LABELS[sp.category]}
                      </small>
                    </span>
                    <span className="adm-tag-pill">
                      {sp.privateInfo.agreementSignedOn ? `Signed ${sp.privateInfo.agreementSignedOn}` : 'Unsigned'}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="adm-card">
            <div className="adm-card-head">
              <h3>
                <FileCheck2 size={17} /> {editId ? 'Edit Sponsor & Private Agreement' : 'Add Sponsor & Private Agreement'}
              </h3>
            </div>

            <div className="adm-compliance-strip">
              <span>{draftSponsorCheck.ok ? '✓ Category & brand terms clean' : `⚠ ${draftSponsorCheck.reason}`}</span>
              <span>{signedOn ? `✓ Agreement signed (${signedOn})` : '⚠ Missing agreement date'}</span>
              <span>{brandPerm ? '✓ Brand-use permission checked' : '⚠ Missing brand permission'}</span>
              <span>{!spLogoUrl || spLogoApprovedAt ? '✓ Logo clear' : '⚠ Logo awaiting approval'}</span>
              <b className={draftCleared ? 'is-ok' : 'is-warn'}>
                {draftCleared ? 'READY FOR LIVE PLACEMENTS' : 'HELD FROM PUBLIC'}
              </b>
            </div>

            <div className="adm-form-grid">
              <label className="adm-field">
                <span>Public Business Name</span>
                <input value={spName} onChange={(e) => setSpName(e.target.value)} placeholder="Heartland Farm & Creamery" />
              </label>
              <label className="adm-field">
                <span>Approved Category (Alcohol/Tobacco/Gambling blocked)</span>
                <select value={spCategory} onChange={(e) => setSpCategory(e.target.value as SponsorCategory)}>
                  {(Object.keys(SPONSOR_CATEGORY_LABELS) as SponsorCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {SPONSOR_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="adm-field adm-col-span-2">
                <span>Public Tagline</span>
                <input value={spTagline} maxLength={140} onChange={(e) => setSpTagline(e.target.value)} />
              </label>
              <label className="adm-field">
                <span>Website (https:// only)</span>
                <input value={spUrl} onChange={(e) => setSpUrl(e.target.value)} placeholder="https://example.com" />
              </label>
              <label className="adm-field">
                <span>Sign Accent Color</span>
                <input type="color" value={spColor} onChange={(e) => setSpColor(e.target.value)} />
              </label>
              <label className="adm-field">
                <span>Iowa Town</span>
                <input value={spTown} onChange={(e) => setSpTown(e.target.value)} placeholder="Winterset" />
              </label>
              <label className="adm-field">
                <span>Home County</span>
                <select value={spCounty} onChange={(e) => setSpCounty(e.target.value)}>
                  <option value="Statewide">Statewide</option>
                  {IOWA_COUNTIES.map((c) => (
                    <option key={c} value={`${c} County`}>
                      {c} County
                    </option>
                  ))}
                </select>
              </label>
              <label className="adm-field">
                <span>Contact Name (Admin-Only)</span>
                <input value={contactName} onChange={(e) => setContactName(e.target.value)} />
              </label>
              <label className="adm-field">
                <span>Contact Email (Admin-Only)</span>
                <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
              </label>
              <label className="adm-field">
                <span>Contact Phone (Admin-Only)</span>
                <input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
              </label>
              <label className="adm-field">
                <span>Agreement Signed Date (Required)</span>
                <input type="date" value={signedOn} onChange={(e) => setSignedOn(e.target.value)} />
              </label>
              <label className="adm-field adm-col-span-2">
                <span>Prize / Gift Card Delivery Note (Admin-Only)</span>
                <input value={deliveryNote} onChange={(e) => setDeliveryNote(e.target.value)} />
              </label>
              <label className="adm-field adm-col-span-2">
                <span>Internal Notes (Admin-Only)</span>
                <input value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} />
              </label>
            </div>

            <label className="adm-checkbox" style={{ marginTop: 10 }}>
              <input type="checkbox" checked={brandPerm} onChange={(e) => setBrandPerm(e.target.checked)} />
              <span>Signed agreement grants explicit permission to display sponsor name &amp; logo in {APP_NAME}</span>
            </label>
            <label className="adm-checkbox">
              <input type="checkbox" checked={spActive} onChange={(e) => setSpActive(e.target.checked)} />
              <span>Sponsor active</span>
            </label>

            <div className="adm-action-bar">
              <button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={() => void handleSaveSponsor()}>
                <CheckCircle2 size={15} /> Save Sponsor &amp; Agreement
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-blue"
                disabled={busy || !editId}
                onClick={() => logoInputRef.current?.click()}
              >
                <ImagePlus size={15} /> Upload Logo (PNG/WebP ≤{MAX_SPONSOR_LOGO_BYTES / 1024}KB)
              </button>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/webp"
                hidden
                onChange={(e) => void handleLogoFile(e)}
              />
            </div>
          </section>
        </div>
      ) : (
        <div className="adm-two-col">
          <section className="adm-card">
            <div className="adm-card-head">
              <h3>
                <Calendar size={17} /> Schedule &ldquo;Presented By&rdquo; Flight
              </h3>
              {flId && (
                <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={() => setFlId(undefined)}>
                  + New Flight
                </button>
              )}
            </div>

            <div className="adm-form-grid">
              <label className="adm-field">
                <span>Sponsor</span>
                <select value={flSponsorId} onChange={(e) => setFlSponsorId(e.target.value)}>
                  {sponsors.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} {isSponsorClearedToPublish(s, s.privateInfo) ? '✓' : '(Held)'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="adm-field">
                <span>Placement Type</span>
                <select
                  value={flPlacement}
                  onChange={(e) => {
                    const next = e.target.value as SponsorshipPlacement;
                    setFlPlacement(next);
                    setFlSaveError(null);
                    if (next === 'weekly_community') {
                      setFlPeriodKind('week');
                      setFlPeriodKey(chicagoPeriodKey('week'));
                    } else if (next === 'monthly_championship') {
                      setFlPeriodKind('month');
                      setFlPeriodKey(chicagoPeriodKey('month'));
                    } else if (next === 'statewide_presenting_annual') {
                      setFlPeriodKind('year');
                      setFlPeriodKey(chicagoPeriodKey('year'));
                    }
                  }}
                >
                  <optgroup label="Commercial Placements">
                    {(Object.keys(SPONSORSHIP_INVENTORY_RULES) as Array<keyof typeof SPONSORSHIP_INVENTORY_RULES>).map(
                      (key) => (
                        <option key={key} value={key}>
                          {SPONSORSHIP_INVENTORY_RULES[key].label}
                        </option>
                      ),
                    )}
                  </optgroup>
                  <optgroup label="Legacy Placements">
                    <option value="prize_presenter">Legacy: Prize Presenter</option>
                    <option value="county_postage">Legacy: County Postcard Postage</option>
                    <option value="sponsored_puzzle">Legacy: Sponsored Weekly Puzzle</option>
                    <option value="fuel_stop">Legacy: Fuel Stop Sponsor</option>
                    <option value="supporting">Supporting Roster Listing</option>
                  </optgroup>
                </select>
              </label>

              <label className="adm-field">
                <span>State</span>
                <select value={flState} onChange={(e) => setFlState(e.target.value)}>
                  {MIDWEST_STATES.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.code} — {st.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="adm-field">
                <span>Exclusivity Scope</span>
                <select
                  value={flExclusivity}
                  onChange={(e) => {
                    setFlExclusivity(e.target.value as ExclusivityScope);
                    setFlSaveError(null);
                  }}
                >
                  {(Object.keys(EXCLUSIVITY_SCOPE_LABELS) as ExclusivityScope[]).map((scope) => (
                    <option key={scope} value={scope}>
                      {EXCLUSIVITY_SCOPE_LABELS[scope]}
                    </option>
                  ))}
                </select>
              </label>

              {placementUsesPrizePeriod && (
                <>
                  {flPlacement === 'prize_presenter' && (
                    <label className="adm-field">
                      <span>Prize Period</span>
                      <select
                        value={flPeriodKind}
                        onChange={(e) => {
                          const next = e.target.value as LeaderboardPeriod;
                          setFlPeriodKind(next);
                          setFlPeriodKey(chicagoPeriodKey(next));
                        }}
                      >
                        <option value="week">Weekly</option>
                        <option value="month">Monthly</option>
                        <option value="year">Year-End Grand</option>
                      </select>
                    </label>
                  )}
                  <label className="adm-field">
                    <span>Period Key (CT)</span>
                    <input value={flPeriodKey} onChange={(e) => setFlPeriodKey(e.target.value)} />
                  </label>
                  <label className="adm-field">
                    <span>Prize Value ($ USD)</span>
                    <input type="number" min="0" value={flArv} onChange={(e) => setFlArv(e.target.value)} />
                  </label>
                </>
              )}

              {placementSupportsCounties && (
                <label className="adm-field adm-col-span-2">
                  <span>
                    Target County / Multi-County Agreement{' '}
                    <small>(leave unselected for statewide fallback; Ctrl/Cmd-click for multi-county)</small>
                  </span>
                  <select
                    multiple
                    size={4}
                    value={flCounties}
                    onChange={(e) => {
                      const picked = Array.from(e.target.selectedOptions)
                        .map((o) => o.value)
                        .filter(Boolean);
                      setFlCounties(picked);
                      setFlSaveError(null);
                    }}
                  >
                    {IOWA_COUNTIES.map((c) => (
                      <option key={c} value={`${c} County`}>
                        {c} County
                      </option>
                    ))}
                  </select>
                  {flCounties.length > 0 && (
                    <small className="adm-muted">
                      Selected ({flCounties.length}): {flCounties.join(', ')}{' '}
                      <button
                        type="button"
                        className="adm-btn adm-btn-ghost adm-btn-sm"
                        style={{ marginLeft: 6, padding: '1px 6px' }}
                        onClick={() => setFlCounties([])}
                      >
                        Clear (Statewide)
                      </button>
                    </small>
                  )}
                </label>
              )}

              <label className="adm-field">
                <span>Starts On (CT, 00:00 inclusive)</span>
                <input
                  type="date"
                  value={flStart}
                  onChange={(e) => {
                    setFlStart(e.target.value);
                    setFlSaveError(null);
                  }}
                />
              </label>
              <label className="adm-field">
                <span>Ends On (CT, exclusive next 00:00)</span>
                <input
                  type="date"
                  value={flEnd}
                  onChange={(e) => {
                    setFlEnd(e.target.value);
                    setFlSaveError(null);
                  }}
                />
              </label>
              <label className="adm-field">
                <span>Lifecycle Status</span>
                <select
                  value={flStatus}
                  onChange={(e) => {
                    setFlStatus(e.target.value as SponsorshipStatus);
                    setFlSaveError(null);
                  }}
                >
                  {(
                    [
                      'draft',
                      'pending',
                      'reserved',
                      'active',
                      'paused',
                      'completed',
                      'expired',
                      'cancelled',
                      'approved',
                      'live',
                      'ended',
                    ] as SponsorshipStatus[]
                  ).map((st) => (
                    <option key={st} value={st}>
                      {SPONSORSHIP_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="adm-field">
                <span>CTA Button Label</span>
                <input value={flCta} maxLength={22} onChange={(e) => setFlCta(e.target.value)} />
              </label>
              {flStatus === 'paused' && (
                <label className="adm-checkbox adm-col-span-2">
                  <input
                    type="checkbox"
                    checked={flPauseReleases}
                    onChange={(e) => setFlPauseReleases(e.target.checked)}
                  />
                  <span>Release inventory slot while paused (default unchecked holds the slot)</span>
                </label>
              )}
              <label className="adm-field adm-col-span-2">
                <span>Headline / Prize Title</span>
                <input value={flHeadline} onChange={(e) => setFlHeadline(e.target.value)} />
              </label>
              <label className="adm-field adm-col-span-2">
                <span>Subline / Prize Details</span>
                <input value={flSubline} onChange={(e) => setFlSubline(e.target.value)} />
              </label>

              {/* Admin-only confidential contract fields (isolated in sponsorship_contracts) */}
              <label className="adm-field">
                <span>Contract Value ($ USD, Admin-Only)</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="500"
                  value={flContractValueUsd}
                  onChange={(e) => setFlContractValueUsd(e.target.value)}
                />
              </label>
              <label className="adm-field">
                <span>Payment Status (Admin-Only)</span>
                <select
                  value={flPaymentStatus}
                  onChange={(e) => setFlPaymentStatus(e.target.value as SponsorshipPaymentStatus)}
                >
                  {(Object.keys(PAYMENT_STATUS_LABELS) as SponsorshipPaymentStatus[]).map((ps) => (
                    <option key={ps} value={ps}>
                      {PAYMENT_STATUS_LABELS[ps]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="adm-field adm-col-span-2">
                <span>Internal Contract Notes (Admin-Only — Never Exposed Publicly)</span>
                <input
                  value={flContractNotes}
                  maxLength={2000}
                  placeholder="Billing cadence, renewal notes, or negotiated terms..."
                  onChange={(e) => setFlContractNotes(e.target.value)}
                />
              </label>
            </div>

            {liveConflicts.length > 0 && (
              <div className="adm-callout kind-error">
                <b>
                  <AlertTriangle size={14} /> Inventory Conflict Detected ({liveConflicts.length})
                </b>
                {liveConflicts.map((c, idx) => (
                  <p key={`${c.code}-${idx}`} style={{ marginTop: 4 }}>
                    {c.reason}
                  </p>
                ))}
              </div>
            )}

            {flSaveError && liveConflicts.length === 0 && (
              <div className="adm-callout kind-error">
                <b>
                  <AlertTriangle size={14} /> Server Conflict / Validation Error
                </b>
                <p>{flSaveError}</p>
              </div>
            )}

            <div className="adm-action-bar">
              <button
                type="button"
                className="adm-btn adm-btn-primary"
                disabled={busy || liveConflicts.length > 0}
                onClick={() => {
                  if (statusIsPubliclyActive(flStatus)) setConfirmLiveFlight(true);
                  else void commitFlightSave();
                }}
              >
                <CheckCircle2 size={15} /> {flId ? 'Update Sponsorship' : 'Save Sponsorship'}
              </button>
            </div>

            <div className="adm-table-list" style={{ marginTop: 14 }}>
              {flights.map((fl) => (
                <button
                  key={fl.id}
                  type="button"
                  className={`adm-list-row-btn ${flId === fl.id ? 'on' : ''}`}
                  onClick={() => {
                    setFlId(fl.id);
                    setFlSponsorId(fl.sponsorId);
                    setFlPlacement(fl.placement);
                    setFlState(fl.state ?? DEFAULT_SPONSOR_STATE);
                    if (fl.periodKind) setFlPeriodKind(fl.periodKind);
                    if (fl.periodKey) setFlPeriodKey(fl.periodKey);
                    setFlCounties(fl.counties && fl.counties.length > 0 ? fl.counties : fl.county ? [fl.county] : []);
                    setFlStart(fl.startsOn);
                    setFlEnd(fl.endsOn);
                    setFlStatus(fl.status);
                    setFlExclusivity(fl.exclusivityScope ?? 'placement_default');
                    setFlPauseReleases(Boolean(fl.pauseReleasesInventory));
                    setFlContractValueUsd(
                      fl.contract?.contractValueCents != null ? String(fl.contract.contractValueCents / 100) : '',
                    );
                    setFlPaymentStatus(fl.contract?.paymentStatus ?? 'unpaid');
                    setFlContractNotes(fl.contract?.internalNotes ?? '');
                    setFlSaveError(null);
                    setFlHeadline(fl.creative.headline ?? fl.creative.prizeTitle ?? '');
                    setFlSubline(fl.creative.subline ?? fl.creative.prizeDescription ?? '');
                    setFlCta(fl.creative.ctaLabel ?? 'Visit');
                  }}
                >
                  <span>
                    <b>
                      [{fl.state ?? 'IA'} · {fl.placement}] {fl.sponsorName}{' '}
                      {fl.counties && fl.counties.length > 0
                        ? `· ${fl.counties.join(', ')}`
                        : fl.county
                          ? `· ${fl.county}`
                          : ''}
                    </b>
                    <small>
                      {fl.startsOn} → {fl.endsOn} · Status: <b>{fl.status}</b>
                      {fl.exclusivityScope && fl.exclusivityScope !== 'placement_default'
                        ? ` · ${fl.exclusivityScope}`
                        : ''}
                      {fl.contract?.paymentStatus ? ` · Payment: ${fl.contract.paymentStatus}` : ''}
                    </small>
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="adm-card">
            <div className="adm-card-head">
              <h3>Non-Tracking Live Surface Previews</h3>
            </div>
            <p className="adm-muted">
              Rendered with <code>previewMode=&#123;true&#125;</code> — impressions and taps in the Admin Console never
              pollute sponsor analytics.
            </p>
            {previewFlight && (
              <div className="adm-lockup-preview-stack">
                <div>
                  <small className="adm-preview-label">1. Home Prize Plaque</small>
                  <div className="adm-home-plaque-preview">
                    <SponsorLockup
                      flight={previewFlight}
                      surface="home_prize_card"
                      variant="home-card"
                      previewMode
                      countdownLabel="Closes in 4d 11h"
                    />
                  </div>
                </div>
                <div>
                  <small className="adm-preview-label">2. Ranks Prize Banner</small>
                  <SponsorLockup
                    flight={previewFlight}
                    surface="ranks_banner"
                    variant="banner"
                    previewMode
                    countdownLabel="Closes in 4d 11h (CT)"
                  />
                </div>
                <div style={{ background: '#2b1d12', padding: '8px 12px 12px', borderRadius: 12 }}>
                  <small className="adm-preview-label" style={{ color: '#f7e6c4' }}>
                    3. Victory Quiet Footer (1st win + every 5th win)
                  </small>
                  <SponsorLockup flight={previewFlight} surface="victory_footer" variant="quiet-line" previewMode />
                </div>
                <div>
                  <small className="adm-preview-label">4. Fuel Stop Sheet</small>
                  <SponsorLockup flight={previewFlight} surface="fuel_stop" variant="fuel-stop" offerCount={1} previewMode />
                </div>
                <div>
                  <small className="adm-preview-label">5. County Complete Postcard Stamp</small>
                  <SponsorLockup flight={previewFlight} surface="county_postage" variant="postage" previewMode />
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {confirmLiveFlight && (
        <ConfirmDialog
          title="Publish Sponsorship Flight Live?"
          description={`This makes the ${flPlacement} placement for ${sponsors.find((s) => s.id === flSponsorId)?.name ?? 'this sponsor'} eligible to appear to players during ${flStart} → ${flEnd} (CT).`}
          confirmLabel="Publish Live Flight"
          tone="primary"
          busy={busy}
          onCancel={() => setConfirmLiveFlight(false)}
          onConfirm={() => void commitFlightSave()}
        />
      )}
    </div>
  );
}
