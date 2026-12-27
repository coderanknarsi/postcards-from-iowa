import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  HeartHandshake,
  Loader2,
  Mail,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { CONTACT_EMAIL, SiteFooter, SiteHeader } from './SiteChrome';

const BUSINESS_CATEGORIES = [
  'Banks & Credit Unions',
  'Insurance Agencies',
  'Automotive Sales & Service',
  'Agriculture & Cooperatives',
  'Restaurants, Coffee & Bakeries',
  'Grocery & Convenience',
  'Retail & Main Street',
  'Hotels, Resorts & Campgrounds',
  'Tourism & Chambers of Commerce',
  'Attractions & Fairs',
  'Healthcare & Wellness',
  'Professional Services',
  'Other',
] as const;

const SPONSORSHIP_INTERESTS = [
  { value: 'weekly-community', label: 'Weekly Community Sponsor (Puzzle + $50 Prize)' },
  { value: 'championship-prize', label: 'Monthly or Annual Championship Prize Sponsor' },
  { value: 'county-seasonal', label: 'County Presenting or Seasonal Sponsor' },
  { value: 'neighbor-perk', label: 'Free Neighbor Perk Listing' },
  { value: 'regional-statewide', label: 'Regional or Statewide Partnership' },
  { value: 'exploring', label: 'Just Exploring Options' },
] as const;

type InterestKey = (typeof SPONSORSHIP_INTERESTS)[number]['value'];

const INTEREST_LABEL_BY_KEY: Readonly<Record<InterestKey, string>> = Object.fromEntries(
  SPONSORSHIP_INTERESTS.map((opt) => [opt.value, opt.label]),
) as Record<InterestKey, string>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function readInitialInterest(): { interest: InterestKey; isFounding: boolean } {
  if (typeof window === 'undefined') {
    return { interest: 'exploring', isFounding: false };
  }
  const param = new URLSearchParams(window.location.search).get('interest')?.trim().toLowerCase() ?? '';
  if (param === 'founding') {
    return { interest: 'county-seasonal', isFounding: true };
  }
  if (param in INTEREST_LABEL_BY_KEY) {
    return { interest: param as InterestKey, isFounding: false };
  }
  return { interest: 'exploring', isFounding: false };
}

export function PartnerContactPage() {
  const initial = readInitialInterest();

  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [location, setLocation] = useState('');
  const [serviceArea, setServiceArea] = useState('');
  const [timing, setTiming] = useState('');
  const [category, setCategory] = useState<string>('');
  const [interest, setInterest] = useState<InterestKey>(initial.interest);
  const [isFounding] = useState<boolean>(initial.isFounding);
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // invisible honeypot
  const [status, setStatus] = useState<'idle' | 'submitting' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [fallbackMailto, setFallbackMailto] = useState<string | null>(null);

  const buildMailtoHref = () => {
    const interestLabel = INTEREST_LABEL_BY_KEY[interest] ?? interest;
    const subject = encodeURIComponent(
      `${isFounding ? 'Founding Iowa Partner Inquiry' : 'Local Business Partnership'} — ${
        businessName.trim() || 'Postcards from the Midwest'
      }`,
    );
    const body = encodeURIComponent(
      [
        `Name: ${name.trim()}`,
        `Business: ${businessName.trim()}`,
        `Email: ${email.trim()}`,
        location.trim() ? `Town & State: ${location.trim()}` : null,
        serviceArea.trim() ? `County / Service Area: ${serviceArea.trim()}` : null,
        timing.trim() ? `Preferred Season / Timing: ${timing.trim()}` : null,
        category ? `Category: ${category}` : null,
        `Interested in: ${interestLabel}`,
        isFounding ? 'Founding Iowa Partner Access: Yes' : null,
        '',
        message.trim(),
      ]
        .filter((line): line is string => line !== null)
        .join('\n'),
    );
    return `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status === 'submitting') return;

    const cleanName = name.trim();
    const cleanBusiness = businessName.trim();
    const cleanEmail = email.trim();
    const cleanMessage = message.trim();

    if (cleanName.length < 2) {
      setError('Please enter your name so we know who to write back to.');
      return;
    }
    if (cleanBusiness.length < 2) {
      setError('Please enter your business or organization name.');
      return;
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      setError('Please enter a valid work email address.');
      return;
    }
    if (cleanMessage.length < 10) {
      setError('Tell us a little about your business and what county or timing you have in mind.');
      return;
    }

    setError(null);
    setFallbackMailto(null);
    setStatus('submitting');

    try {
      const response = await fetch('/api/partner-inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          businessName: cleanBusiness,
          email: cleanEmail,
          location: location.trim(),
          serviceArea: serviceArea.trim(),
          timing: timing.trim(),
          category,
          interest,
          foundingPartner: isFounding,
          message: cleanMessage,
          website,
        }),
      });

      const contentType = response.headers.get('content-type') ?? '';
      const data = contentType.includes('application/json')
        ? ((await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null)
        : null;

      if (!response.ok || !data?.ok) {
        setStatus('idle');
        setFallbackMailto(buildMailtoHref());
        setError(
          data?.error ??
            `We couldn’t send your note automatically just now. You can send it directly to ${CONTACT_EMAIL} below.`,
        );
        return;
      }

      setStatus('sent');
    } catch {
      setStatus('idle');
      setFallbackMailto(buildMailtoHref());
      setError(`Connection hiccup while sending your note. You can email ${CONTACT_EMAIL} directly below.`);
    }
  };

  const resetForm = () => {
    setName('');
    setBusinessName('');
    setEmail('');
    setLocation('');
    setServiceArea('');
    setTiming('');
    setCategory('');
    setInterest(initial.interest);
    setMessage('');
    setWebsite('');
    setError(null);
    setFallbackMailto(null);
    setStatus('idle');
  };

  const directMailto = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
    'Local Business Partnership — Postcards from the Midwest',
  )}`;

  return (
    <div className="site-page">
      <div className="site-airmail-ribbon" aria-hidden="true" />
      <SiteHeader variant="partners" />

      <main id="top">
        <section className="site-hero site-partners-hero">
          <div className="site-container">
            <a href="/partners" className="site-back-link">
              <ArrowLeft size={16} aria-hidden="true" /> Back to Local Business Partners
            </a>

            <div className="site-contact-page-grid">
              <div className="site-contact-form-card">
                <div className="site-hero-airmail-bar" aria-hidden="true" />
                <div className="site-contact-kicker-row">
                  <span className="site-kicker">SPONSOR &amp; PARTNER INQUIRIES</span>
                  {isFounding && (
                    <span className="site-founding-badge">
                      <Sparkles size={13} aria-hidden="true" /> Applying for Founding Iowa Partner Access
                    </span>
                  )}
                </div>
                <h1>Let’s put your business on Iowa’s map.</h1>
                <p className="site-contact-intro">
                  Tell us about your business, the communities you serve, and the season you have in mind. Every note
                  goes directly to Ankit in Spencer, IA — no ad brokers or sales portals.
                </p>

                {status === 'sent' ? (
                  <div className="site-contact-success" role="status" aria-live="polite">
                    <CheckCircle2 size={28} aria-hidden="true" />
                    <div>
                      <h2>Inquiry sent, neighbor!</h2>
                      <p>
                        Thanks for reaching out about <strong>{businessName.trim()}</strong>. Your note is in our inbox
                        and we’ll reply to <strong>{email.trim()}</strong> within 1–2 business days.
                      </p>
                      <div className="site-contact-success-actions">
                        <a href="/partners" className="site-btn site-btn-secondary site-btn-sm">
                          Back to Partners
                        </a>
                        <button type="button" className="site-btn site-btn-primary site-btn-sm" onClick={resetForm}>
                          Send Another Note
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <form className="site-partner-form" onSubmit={handleSubmit} noValidate>
                    {/* Invisible honeypot field to catch automated spam bots */}
                    <div className="site-hp-field" aria-hidden="true">
                      <label htmlFor="partner-website">Website</label>
                      <input
                        id="partner-website"
                        name="website"
                        type="text"
                        tabIndex={-1}
                        autoComplete="off"
                        value={website}
                        onChange={(e) => setWebsite(e.target.value)}
                      />
                    </div>

                    <div className="site-form-row-two">
                      <div className="site-form-field">
                        <label htmlFor="partner-name">
                          Your Name <span aria-hidden="true">*</span>
                        </label>
                        <input
                          id="partner-name"
                          name="name"
                          type="text"
                          required
                          maxLength={100}
                          autoComplete="name"
                          placeholder="Sarah Miller"
                          value={name}
                          onChange={(e) => {
                            setName(e.target.value);
                            if (error) setError(null);
                          }}
                        />
                      </div>

                      <div className="site-form-field">
                        <label htmlFor="partner-business">
                          Business or Organization <span aria-hidden="true">*</span>
                        </label>
                        <input
                          id="partner-business"
                          name="businessName"
                          type="text"
                          required
                          maxLength={120}
                          autoComplete="organization"
                          placeholder="Hometown Community Bank"
                          value={businessName}
                          onChange={(e) => {
                            setBusinessName(e.target.value);
                            if (error) setError(null);
                          }}
                        />
                      </div>
                    </div>

                    <div className="site-form-row-two">
                      <div className="site-form-field">
                        <label htmlFor="partner-email">
                          Work Email <span aria-hidden="true">*</span>
                        </label>
                        <input
                          id="partner-email"
                          name="email"
                          type="email"
                          required
                          maxLength={160}
                          autoComplete="email"
                          inputMode="email"
                          placeholder="sarah@yourbusiness.com"
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (error) setError(null);
                          }}
                        />
                      </div>

                      <div className="site-form-field">
                        <label htmlFor="partner-location">Town &amp; State</label>
                        <input
                          id="partner-location"
                          name="location"
                          type="text"
                          maxLength={120}
                          placeholder="Spencer, IA"
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="site-form-field">
                      <label htmlFor="partner-interest">Partnership Interest</label>
                      <select
                        id="partner-interest"
                        name="interest"
                        value={interest}
                        onChange={(e) => setInterest(e.target.value as InterestKey)}
                      >
                        {SPONSORSHIP_INTERESTS.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="site-form-row-two">
                      <div className="site-form-field">
                        <label htmlFor="partner-category">Business Category</label>
                        <select
                          id="partner-category"
                          name="category"
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                        >
                          <option value="">Select a category (optional)</option>
                          {BUSINESS_CATEGORIES.map((item) => (
                            <option key={item} value={item}>
                              {item}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="site-form-field">
                        <label htmlFor="partner-timing">Preferred Season / Timing</label>
                        <input
                          id="partner-timing"
                          name="timing"
                          type="text"
                          maxLength={120}
                          placeholder="Summer 2026, County Fair month, or Q3"
                          value={timing}
                          onChange={(e) => setTiming(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="site-form-field">
                      <label htmlFor="partner-service-area">County or Service Area</label>
                      <input
                        id="partner-service-area"
                        name="serviceArea"
                        type="text"
                        maxLength={120}
                        placeholder="Clay & Dickinson Counties, or Statewide"
                        value={serviceArea}
                        onChange={(e) => setServiceArea(e.target.value)}
                      />
                    </div>

                    <div className="site-form-field">
                      <label htmlFor="partner-message">
                        Tell us about your business &amp; goals <span aria-hidden="true">*</span>
                      </label>
                      <textarea
                        id="partner-message"
                        name="message"
                        required
                        rows={5}
                        maxLength={2500}
                        placeholder="Share what makes your business special, any Neighbor Perk idea you'd like to offer, or questions about Founding Iowa Partner rates."
                        value={message}
                        onChange={(e) => {
                          setMessage(e.target.value);
                          if (error) setError(null);
                        }}
                      />
                    </div>

                    {error && (
                      <div className="site-form-error-box" role="alert">
                        <p>{error}</p>
                        {fallbackMailto && (
                          <a href={fallbackMailto} className="site-form-fallback-link">
                            <Mail size={15} aria-hidden="true" /> Open pre-filled email to {CONTACT_EMAIL}
                          </a>
                        )}
                      </div>
                    )}

                    <div className="site-form-actions">
                      <button
                        type="submit"
                        className="site-btn site-btn-primary"
                        disabled={status === 'submitting'}
                      >
                        {status === 'submitting' ? (
                          <>
                            <Loader2 size={17} className="site-spin" aria-hidden="true" /> Sending Inquiry…
                          </>
                        ) : (
                          <>
                            <Send size={17} aria-hidden="true" /> Send Partnership Inquiry
                          </>
                        )}
                      </button>
                      <span className="site-form-hint">We usually reply within 1–2 business days.</span>
                    </div>
                  </form>
                )}
              </div>

              <aside className="site-contact-sidebar">
                <div className="site-contact-box">
                  <h3>What happens next</h3>
                  <ol className="site-contact-steps">
                    <li>
                      <strong>Check county &amp; category availability</strong>
                      <span>We confirm placement availability for your county, category, and dates.</span>
                    </li>
                    <li>
                      <strong>Simple, transparent options</strong>
                      <span>We share clear sponsorship options, introductory launch rates, or free perk setup.</span>
                    </li>
                    <li>
                      <strong>Personal setup &amp; clear recap</strong>
                      <span>We set everything up for you and send a clean, privacy-first summary afterward.</span>
                    </li>
                  </ol>
                </div>

                <div className="site-contact-box">
                  <h3>Prefer to email directly?</h3>
                  <p>You can always reach Ankit directly at our main inbox:</p>
                  <a className="site-contact-link" href={directMailto}>
                    <HeartHandshake size={18} aria-hidden="true" />
                    <div>
                      <strong>Direct Partnerships Inbox</strong>
                      <span>{CONTACT_EMAIL}</span>
                    </div>
                  </a>
                  <p className="site-contact-partner-note">
                    <ShieldCheck size={14} className="site-inline-icon" aria-hidden="true" /> Family-friendly Midwest
                    businesses only — sponsorships never affect game scores or winners.
                  </p>
                </div>
              </aside>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter variant="partners" />
    </div>
  );
}
