import { ArrowLeft, ArrowRight, Award, BarChart3, Gift, HeartHandshake, Mail, ShieldCheck, Store } from 'lucide-react';
import { CONTACT_EMAIL, SiteFooter, SiteHeader } from './SiteChrome';

const PARTNER_MAILTO = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
  'Local Business Partnership — Postcards from the Midwest',
)}`;

export function PartnersPage() {
  return (
    <div className="site-page">
      <div className="site-airmail-ribbon" aria-hidden="true" />
      <SiteHeader variant="partners" />

      <main id="top">
        <section className="site-hero site-partners-hero">
          <div className="site-container">
            <a href="/" className="site-back-link">
              <ArrowLeft size={16} aria-hidden="true" /> Back to Postcards from the Midwest
            </a>

            <div className="site-partners-hero-card">
              <div className="site-hero-airmail-bar" aria-hidden="true" />
              <span className="site-kicker">LOCAL MAIN STREET PARTNERS</span>
              <h1>Spotlight your Midwest business alongside real hometown pride.</h1>
              <p className="site-partners-lead">
                Instead of noisy generic ad clutter, <strong>Postcards from the Midwest</strong> builds warm, native
                ways for Iowa coffee roasters, bakeries, creameries, orchards, museums, and Main Street shops to greet
                neighbors right inside the road trip.
              </p>

              <div className="site-hero-ctas">
                <a href="/partners/contact" className="site-btn site-btn-primary">
                  <Mail size={18} aria-hidden="true" /> Contact Partnerships
                </a>
                <a href="/#how-it-plays" className="site-btn site-btn-secondary">
                  See the Game Experience
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="site-section site-section-alt">
          <div className="site-container">
            <div className="site-section-head">
              <span className="site-kicker">HOW LOCAL PARTNERSHIPS WORK</span>
              <h2>Neighborly placements players genuinely enjoy.</h2>
              <p>
                Every placement is designed to feel like a friendly roadside stop — respecting players’ time while
                giving local Midwest businesses meaningful visibility.
              </p>
            </div>

            <div className="site-pillars-grid">
              <article className="site-card">
                <div className="site-card-icon icon-amber">
                  <Gift size={22} aria-hidden="true" />
                </div>
                <h3>Free-to-Earn Neighbor Perks</h3>
                <p>
                  Players unlock optional in-store Neighbor Perks simply by clearing puzzles — turning warm digital
                  postcards into real foot traffic for local coffee shops, bakeries, orchards, and creameries.
                </p>
              </article>

              <article className="site-card">
                <div className="site-card-icon icon-red">
                  <Store size={22} aria-hidden="true" />
                </div>
                <h3>Category Exclusivity</h3>
                <p>
                  Each featured flight reserves clean category exclusivity during its run, so your local brand is
                  celebrated without competing banner noise or cluttered ad walls.
                </p>
              </article>

              <article className="site-card">
                <div className="site-card-icon icon-green">
                  <BarChart3 size={22} aria-hidden="true" />
                </div>
                <h3>Proof-of-Performance Reporting</h3>
                <p>
                  Clear, straightforward post-campaign recaps showing postcard impressions, perk unlocks, and regional
                  engagement — built on honest, privacy-first counts with no murky third-party ad brokers.
                </p>
              </article>
            </div>
          </div>
        </section>

        <section className="site-section">
          <div className="site-container">
            <div className="site-launch-banner site-partners-cta-card">
              <div className="site-launch-copy">
                <span className="site-kicker">BUILT ON FAIR PLAY</span>
                <h2>Good for local businesses, strictly fair for players.</h2>
                <p>
                  Partnering with us never tilts the leaderboard. Sponsored postcards and Neighbor Perks award zero
                  extra Pop Cans or competitive advantages — keeping community trust high for both players and the
                  local brands they see.
                </p>
                <ul className="site-check-bullets">
                  <li>
                    <ShieldCheck size={16} className="site-inline-icon" aria-hidden="true" /> Privacy-first community
                    game — no invasive GPS tracking
                  </li>
                  <li>
                    <Award size={16} className="site-inline-icon" aria-hidden="true" /> Launching first across all 99
                    Iowa counties before expanding across the Midwest
                  </li>
                </ul>
              </div>

              <div className="site-contact-box">
                <h3>Local Main Street Partnerships</h3>
                <p>
                  Tell us about your shop, hometown, and what season fits best. Every note goes directly to our founder.
                </p>
                <a href="/partners/contact" className="site-btn site-btn-primary site-btn-sm site-contact-cta-btn">
                  Open Partner Contact Form <ArrowRight size={16} aria-hidden="true" />
                </a>
                <a className="site-contact-link" href={PARTNER_MAILTO}>
                  <HeartHandshake size={18} aria-hidden="true" />
                  <div>
                    <strong>Or Email Directly</strong>
                    <span>{CONTACT_EMAIL}</span>
                  </div>
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter variant="partners" />
    </div>
  );
}
