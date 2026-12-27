import { useEffect, useState, type MouseEvent } from 'react';
import { Mail, Menu, X } from 'lucide-react';
import { APP_NAME } from '../brand';
import { Logo } from '../Logo';

/** Public contact inbox shown across the website. */
export const CONTACT_EMAIL = 'midwestpostcards@gmail.com';

export const WAITLIST_SECTION_ID = 'early-access';
export const WAITLIST_INPUT_ID = 'waitlist-email';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** Smooth-scrolls to the Early Access waitlist and focuses its email input. Returns false when not on the homepage. */
export function focusWaitlist(): boolean {
  const section = document.getElementById(WAITLIST_SECTION_ID);
  const input = document.getElementById(WAITLIST_INPUT_ID) as HTMLInputElement | null;
  if (!section || !input) return false;
  const reduced = prefersReducedMotion();
  section.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
  window.setTimeout(() => input.focus({ preventScroll: true }), reduced ? 0 : 520);
  if (window.location.hash !== `#${WAITLIST_SECTION_ID}`) {
    window.history.replaceState(null, '', `#${WAITLIST_SECTION_ID}`);
  }
  return true;
}

type ChromeVariant = 'home' | 'partners';

const NAV_LINKS: ReadonlyArray<{ hash: string; label: string }> = [
  { hash: 'how-it-plays', label: 'How It Plays' },
  { hash: 'road-trip', label: 'Iowa Map' },
  { hash: 'neighbor-postcards', label: 'Neighbor Photos' },
];

export function SiteHeader({ variant = 'home' }: { variant?: ChromeVariant }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const prefix = variant === 'home' ? '' : '/';

  useEffect(() => {
    if (!mobileNavOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileNavOpen]);

  const onJoinClick = (event: MouseEvent<HTMLAnchorElement>) => {
    setMobileNavOpen(false);
    if (variant === 'home' && focusWaitlist()) event.preventDefault();
  };

  return (
    <header className="site-header">
      <div className="site-container site-header-inner">
        <a href={variant === 'home' ? '#top' : '/'} className="site-brand-link" aria-label={APP_NAME}>
          <Logo className="site-logo" decorative />
        </a>

        <nav className="site-desktop-nav" aria-label="Primary navigation">
          {NAV_LINKS.map((link) => (
            <a key={link.hash} href={`${prefix}#${link.hash}`}>
              {link.label}
            </a>
          ))}
        </nav>

        <div className="site-header-actions">
          {variant === 'partners' ? (
            <a href="/partners/contact" className="site-btn site-btn-primary site-btn-sm">
              Become a Partner
            </a>
          ) : (
            <a
              href={`${prefix}#${WAITLIST_SECTION_ID}`}
              className="site-btn site-btn-primary site-btn-sm"
              onClick={onJoinClick}
            >
              Join Early Access
            </a>
          )}
          <button
            type="button"
            className="site-menu-toggle"
            aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileNavOpen}
            aria-controls="site-mobile-nav"
            onClick={() => setMobileNavOpen((open) => !open)}
          >
            {mobileNavOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {mobileNavOpen && (
        <nav id="site-mobile-nav" className="site-mobile-nav" aria-label="Mobile navigation">
          {NAV_LINKS.map((link) => (
            <a key={link.hash} href={`${prefix}#${link.hash}`} onClick={() => setMobileNavOpen(false)}>
              {link.label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}

export function SiteFooter({ variant = 'home' }: { variant?: ChromeVariant }) {
  const prefix = variant === 'home' ? '' : '/';
  return (
    <footer className="site-footer">
      <div className="site-container">
        <div className="site-footer-top">
          <div className="site-footer-brand">
            <Logo className="site-footer-logo" />
            <p>
              <strong>{APP_NAME}</strong> is an independent, cozy puzzle road-trip game celebrating real small-town
              landmarks, neighbor photography, and fair community play across the American Heartland.
            </p>
            <p className="site-footer-appid">
              Official Website: <code>postcardsfromthemidwest.com</code>
            </p>
          </div>

          <div className="site-footer-links">
            <div>
              <h4>Explore</h4>
              {NAV_LINKS.map((link) => (
                <a key={link.hash} href={`${prefix}#${link.hash}`}>
                  {link.label}
                </a>
              ))}
              <a href={`${prefix}#${WAITLIST_SECTION_ID}`}>Join Early Access</a>
            </div>

            <div>
              <h4>Official &amp; Legal</h4>
              <a href="/privacy.html">Privacy Policy</a>
              <a href="/terms.html">Terms &amp; Official Rules</a>
              <a href="/delete-data.html">Account &amp; Data Deletion</a>
              <a href="/app-ads.txt">app-ads.txt</a>
            </div>

            <div>
              <h4>Say Hello</h4>
              <a href={`mailto:${CONTACT_EMAIL}`} className="site-footer-email">
                <Mail size={14} aria-hidden="true" /> {CONTACT_EMAIL}
              </a>
              <a href="/partners">Local Business Partners</a>
            </div>
          </div>
        </div>

        <div className="site-footer-bottom">
          <p>
            © {new Date().getFullYear()} {APP_NAME}. All rights reserved. Google Play is a trademark of Google LLC.
            Apple and App Store are trademarks of Apple Inc. Google LLC and Apple Inc. are not sponsors of or
            affiliated with in-app Prize Board giveaways.
          </p>
          <p className="site-footer-credits">
            Landmark photography credits: Iowa State Fair by Phil Roeder (CC BY 2.0); American Gothic House in Eldon
            by Eric Friedebach (CC BY 2.0); Field of Dreams by the NOAA Photo Library (Public domain); Arnolds Park /
            West Lake Okoboji by MisterE727 (CC0). Via Wikimedia Commons.
          </p>
        </div>
      </div>
    </footer>
  );
}
