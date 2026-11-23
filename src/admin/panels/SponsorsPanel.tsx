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
import { APP_NAME } from '../../brand';
import { SponsorLockup } from '../../SponsorLockup';
import {
  findSponsorshipConflicts,
  isSponsorClearedToPublish,
  MAX_SPONSOR_LOGO_BYTES,
  SPONSOR_CATEGORY_LABELS,
  validateSponsorInput,
  validateSponsorLogoMeta,
  type SponsorAdminRecord,
  type SponsorCategory,
  type SponsorshipFlight,
  type SponsorshipPlacement,
  type SponsorshipStatus,
} from '../../sponsors';
import { IOWA_COUNTIES } from '../../SubmitPhotoModal';
import { chicagoDateKey, chicagoPeriodKey, type LeaderboardPeriod } from '../../xp';
import { ConfirmDialog } from '../components/ConfirmDialog';
import posthog from '../../posthog';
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

  // Flight state
  const today = chicagoDateKey();
  const [flId, setFlId] = useState<string | undefined>(undefined);
  const [flSponsorId, setFlSponsorId] = useState('');
  const [flPlacement, setFlPlacement] = useState<SponsorshipPlacement>('prize_presenter');
  const [flPeriodKind, setFlPeriodKind] = useState<LeaderboardPeriod>('week');
  const [flPeriodKey, setFlPeriodKey] = useState(() => chicagoPeriodKey('week'));
  const [flCounty, setFlCounty] = useState('');
  const [flStart, setFlStart] = useState(today);
  const [flEnd, setFlEnd] = useState(() => shiftDay(today, 30));
  const [flStatus, setFlStatus] = useState<SponsorshipStatus>('live');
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
      posthog.capture('admin_sponsor_saved', { category: spCategory, is_active: spActive, is_new: !editId });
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

  const liveConflicts = useMemo(
    () =>
      findSponsorshipConflicts(
        {
          id: flId ?? '__new__',
          placement: flPlacement,
          periodKind: flPlacement === 'prize_presenter' ? flPeriodKind : null,
          periodKey: flPlacement === 'prize_presenter' ? flPeriodKey : null,
          county: flPlacement === 'county_postage' ? flCounty || null : null,
          startsOn: flStart,
          endsOn: flEnd,
          status: flStatus,
        },
        flights,
      ),
    [flId, flPlacement, flPeriodKind, flPeriodKey, flCounty, flStart, flEnd, flStatus, flights],
  );

  const previewFlight: SponsorshipFlight | null = useMemo(() => {
    const sp = sponsors.find((s) => s.id === flSponsorId);
    if (!sp) return null;
    return {
      id: flId ?? 'preview-flight',
      sponsorId: sp.id,
      sponsorName: sp.name,
      sponsorTagline: sp.tagline,
      sponsorLogoUrl: sp.logoUrl,
      sponsorUrl: sp.websiteUrl,
      category: sp.category,
      brandColor: sp.brandColor,
      homeTown: sp.homeTown,
      homeCounty: sp.homeCounty,
      placement: flPlacement,
      periodKind: flPlacement === 'prize_presenter' ? flPeriodKind : null,
      periodKey: flPlacement === 'prize_presenter' ? flPeriodKey : null,
      county: flPlacement === 'county_postage' ? flCounty || null : null,
      startsOn: flStart,
      endsOn: flEnd,
      status: flStatus,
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
    sponsors,
    flId,
    flSponsorId,
    flPlacement,
    flPeriodKind,
    flPeriodKey,
    flCounty,
    flStart,
    flEnd,
    flStatus,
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
    try {
      await adminSaveFlight({
        id: flId,
        sponsorId: flSponsorId,
        placement: flPlacement,
        periodKind: flPlacement === 'prize_presenter' ? flPeriodKind : null,
        periodKey: flPlacement === 'prize_presenter' ? flPeriodKey : null,
        county: flPlacement === 'county_postage' ? flCounty || null : null,
        startsOn: flStart,
        endsOn: flEnd,
        status: flStatus,
        creative: {
          headline: flHeadline.trim(),
          subline: flSubline.trim(),
          ctaLabel: flCta.trim() || 'Visit',
          prizeTitle: flPlacement === 'prize_presenter' ? flHeadline.trim() : undefined,
          prizeDescription: flPlacement === 'prize_presenter' ? flSubline.trim() : undefined,
          arvUsd: flPlacement === 'prize_presenter' ? Math.max(0, Number(flArv) || 0) : undefined,
        },
      });
      posthog.capture('admin_sponsorship_flight_saved', {
        placement: flPlacement,
        status: flStatus,
        is_new: !flId,
      });
      setFlId(undefined);
      setConfirmLiveFlight(false);
      onToast('Sponsorship flight saved.');
      await refreshAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save sponsorship flight.');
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
                <span>Placement Package</span>
                <select value={flPlacement} onChange={(e) => setFlPlacement(e.target.value as SponsorshipPlacement)}>
                  <option value="prize_presenter">Prize Presenter (Home + Ranks + Victory)</option>
                  <option value="fuel_stop">Fuel Stop Sponsor (Exclusive)</option>
                  <option value="county_postage">County Postcard Postage</option>
                  <option value="sponsored_puzzle">Sponsored Daily Puzzle Slot</option>
                  <option value="supporting">Supporting Roster Listing</option>
                </select>
              </label>

              {flPlacement === 'prize_presenter' && (
                <>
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
                  <label className="adm-field">
                    <span>Period Key (CT)</span>
                    <input value={flPeriodKey} onChange={(e) => setFlPeriodKey(e.target.value)} />
                  </label>
                  <label className="adm-field">
                    <span>Prize ARV ($ USD)</span>
                    <input type="number" min="0" value={flArv} onChange={(e) => setFlArv(e.target.value)} />
                  </label>
                </>
              )}

              {flPlacement === 'county_postage' && (
                <label className="adm-field adm-col-span-2">
                  <span>Target County (or Statewide Adopt-All-Counties Fallback)</span>
                  <select value={flCounty} onChange={(e) => setFlCounty(e.target.value)}>
                    <option value="">Statewide (Adopt All Unclaimed Counties)</option>
                    {IOWA_COUNTIES.map((c) => (
                      <option key={c} value={`${c} County`}>
                        {c} County
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="adm-field">
                <span>Starts On (CT)</span>
                <input type="date" value={flStart} onChange={(e) => setFlStart(e.target.value)} />
              </label>
              <label className="adm-field">
                <span>Ends On (CT)</span>
                <input type="date" value={flEnd} onChange={(e) => setFlEnd(e.target.value)} />
              </label>
              <label className="adm-field">
                <span>Status</span>
                <select value={flStatus} onChange={(e) => setFlStatus(e.target.value as SponsorshipStatus)}>
                  <option value="draft">Draft</option>
                  <option value="approved">Approved</option>
                  <option value="live">Live</option>
                  <option value="ended">Ended</option>
                </select>
              </label>
              <label className="adm-field">
                <span>CTA Button Label</span>
                <input value={flCta} maxLength={22} onChange={(e) => setFlCta(e.target.value)} />
              </label>
              <label className="adm-field adm-col-span-2">
                <span>Headline / Prize Title</span>
                <input value={flHeadline} onChange={(e) => setFlHeadline(e.target.value)} />
              </label>
              <label className="adm-field adm-col-span-2">
                <span>Subline / Prize Details</span>
                <input value={flSubline} onChange={(e) => setFlSubline(e.target.value)} />
              </label>
            </div>

            {liveConflicts.length > 0 && (
              <div className="adm-callout kind-error">
                <b>
                  <AlertTriangle size={14} /> Exclusivity Conflict Detected
                </b>
                <p>
                  Overlaps with {liveConflicts.map((c) => `${c.sponsorName} (${c.startsOn}–${c.endsOn})`).join(', ')}.
                </p>
              </div>
            )}

            <div className="adm-action-bar">
              <button
                type="button"
                className="adm-btn adm-btn-primary"
                disabled={busy || liveConflicts.length > 0}
                onClick={() => {
                  if (flStatus === 'live') setConfirmLiveFlight(true);
                  else void commitFlightSave();
                }}
              >
                <CheckCircle2 size={15} /> {flId ? 'Update Flight' : 'Save Flight'}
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
                    if (fl.periodKind) setFlPeriodKind(fl.periodKind);
                    if (fl.periodKey) setFlPeriodKey(fl.periodKey);
                    setFlCounty(fl.county ?? '');
                    setFlStart(fl.startsOn);
                    setFlEnd(fl.endsOn);
                    setFlStatus(fl.status);
                    setFlHeadline(fl.creative.headline ?? fl.creative.prizeTitle ?? '');
                    setFlSubline(fl.creative.subline ?? fl.creative.prizeDescription ?? '');
                    setFlCta(fl.creative.ctaLabel ?? 'Visit');
                  }}
                >
                  <span>
                    <b>
                      [{fl.placement}] {fl.sponsorName} {fl.county ? `· ${fl.county}` : ''}
                    </b>
                    <small>
                      {fl.startsOn} → {fl.endsOn} · Status: <b>{fl.status}</b>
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
