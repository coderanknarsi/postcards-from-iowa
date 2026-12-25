import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  HeartHandshake,
  Loader2,
  Mail,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { CONTACT_EMAIL, SiteFooter, SiteHeader } from './SiteChrome';

const BUSINESS_CATEGORIES = [
  'Coffee Shop or Roaster',
  'Bakery, Creamery or Diner',
  'Orchard, Farmstead or Market',
  'Museum, Park or Attraction',
  'Main Street Shop or Retail',
  'County Fair, Festival or Chamber',
  'Hardware, Garden or Country Store',
  'Other Local Midwest Business',
] as const;

const SPONSORSHIP_INTERESTS = [
  'Just exploring options',
  'County Postcard Sponsorship',
  'Free-to-Earn Neighbor Perk',
  'Weekly Spotlight Sponsorship',
  'Multi-County or Seasonal Flight',
] as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function PartnerContactPage() {
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState<string>('');
  const [interest, setInterest] = useState<string>(SPONSORSHIP_INTERESTS[0]);
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // invisible honeypot
  const [status, setStatus] = useState<'idle' | 'submitting' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [fallbackMailto, setFallbackMailto] = useState<string | null>(null);

  const buildMailtoHref = () => {
    const subject = encodeURIComponent(
      `Local Business Partnership — ${businessName.trim() || 'Postcards from the Midwest'}`,
    );
    const body = encodeURIComponent(
      [
        `Name: ${name.trim()}`,
        `Business: ${businessName.trim()}`,
        `Email: ${email.trim()}`,
        location.trim() ? `Town / County: ${location.trim()}` : null,
        category ? `Category: ${category}` : null,
        interest ? `Interested in: ${interest}` : null,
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
      setError('Tell us a little about your business and what timing or county you have in mind.');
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
          category,
          interest,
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
    setCategory('');
    setInterest(SPONSORSHIP_INTERESTS[0]);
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
                <span className="site-kicker">SPONSOR &amp; PARTNER INQUIRIES</span>
                <h1>Let’s put your Midwest business on the road trip.</h1>
                <p className="site-contact-intro">
                  Tell us about your shop, town, and the season you have in mind. Every inquiry goes straight to our
                  founder — no ad brokers or sales call loops.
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
                          placeholder="Covered Bridge Coffee Co."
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
                          placeholder="sarah@yourshop.com"
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (error) setError(null);
                          }}
                        />
                      </div>

                      <div className="site-form-field">
                        <label htmlFor="partner-location">Town, County &amp; State</label>
                        <input
                          id="partner-location"
                          name="location"
                          type="text"
                          maxLength={120}
                          placeholder="Winterset, Madison County, IA"
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                        />
                      </div>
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
                        <label htmlFor="partner-interest">What are you interested in?</label>
                        <select
                          id="partner-interest"
                          name="interest"
                          value={interest}
                          onChange={(e) => setInterest(e.target.value)}
                        >
                          {SPONSORSHIP_INTERESTS.map((item) => (
                            <option key={item} value={item}>
                              {item}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="site-form-field">
                      <label htmlFor="partner-message">
                        Tell us about your business &amp; ideal timing <span aria-hidden="true">*</span>
                      </label>
                      <textarea
                        id="partner-message"
                        name="message"
                        required
                        rows={5}
                        maxLength={2500}
                        placeholder="Share what makes your shop special, which Iowa counties or seasons fit best, or any Neighbor Perk idea you'd love to offer players."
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
                      <span>We confirm category exclusivity for your county and seasonal dates.</span>
                    </li>
                    <li>
                      <strong>Simple, transparent options</strong>
                      <span>We share straightforward flight options and optional Neighbor Perk ideas.</span>
                    </li>
                    <li>
                      <strong>Clear recap after your run</strong>
                      <span>Honest, privacy-first impression and perk counts — zero murky ad brokers.</span>
                    </li>
                  </ol>
                </div>

                <div className="site-contact-box">
                  <h3>Prefer to email directly?</h3>
                  <p>You can always reach our founder directly at our main inbox:</p>
                  <a className="site-contact-link" href={directMailto}>
                    <HeartHandshake size={18} aria-hidden="true" />
                    <div>
                      <strong>Direct Partnerships Inbox</strong>
                      <span>{CONTACT_EMAIL}</span>
                    </div>
                  </a>
                  <p className="site-contact-partner-note">
                    <ShieldCheck size={14} className="site-inline-icon" aria-hidden="true" /> Family-friendly Midwest
                    brands only — sponsorships never grant leaderboard advantages.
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
