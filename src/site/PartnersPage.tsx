import {
  ArrowLeft,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Coffee,
  Gift,
  HeartHandshake,
  Landmark,
  Mail,
  MapPin,
  ShieldCheck,
  Store,
  Ticket,
} from 'lucide-react';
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
        {/* 1. Mission-First Hero */}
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
                Help put Iowa’s 99 counties and small-town stories on the map. More than advertising,{' '}
                <strong>Postcards from the Midwest</strong> gives coffee roasters, bakeries, creameries, orchards,
                museums, credit unions, and Main Street shops a warm, memorable place inside the story neighbors love to
                play and share.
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

        {/* 2. Where Your Business Appears */}
        <section className="site-section site-section-alt">
          <div className="site-container">
            <div className="site-section-head">
              <span className="site-kicker">NATIVE PLACEMENTS</span>
              <h2>Where neighbors discover your business.</h2>
              <p>
                Three cozy, built-in touchpoints woven naturally into the road trip — welcoming players without
                interrupting their puzzle.
              </p>
            </div>

            <div className="site-pillars-grid">
              <article className="site-card">
                <div className="site-card-icon icon-amber">
                  <Calendar size={22} aria-hidden="true" />
                </div>
                <h3>Weekly Neighbor Puzzle</h3>
                <p>
                  Featured “Presented by” recognition on the community’s weekly neighbor photo puzzle and spotlight
                  announcement.
                </p>
              </article>

              <article className="site-card">
                <div className="site-card-icon icon-red">
                  <MapPin size={22} aria-hidden="true" />
                </div>
                <h3>Iowa County Postcards</h3>
                <p>
                  Appear alongside a specific county’s postcard collection and map stop — launching across all 99 Iowa
                  counties.
                </p>
              </article>

              <article className="site-card">
                <div className="site-card-icon icon-green">
                  <Gift size={22} aria-hidden="true" />
                </div>
                <h3>Neighbor Perks Stop</h3>
                <p>
                  Listed as a friendly local stop where players unlock or claim an optional in-store offer after
                  exploring their county.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* 3. See How It Looks (Illustrative In-Game Mockups) */}
        <section className="site-section">
          <div className="site-container">
            <div className="site-section-head">
              <span className="site-kicker">EXAMPLE PLACEMENTS</span>
              <h2>Warm, native placements — never noisy banner ads.</h2>
              <p>
                See how your local brand blends right into the postcard road trip with clean typography, genuine local
                photography, and zero clutter.
              </p>
            </div>

            <div className="site-mockups-grid">
              {/* Mockup 1: Sponsored Weekly Neighbor Puzzle */}
              <article className="site-mockup-shell">
                <div className="site-mockup-meta-bar">
                  <span className="site-mockup-label">Sponsored Weekly Neighbor Puzzle</span>
                  <span className="site-example-pill">Illustrative Example</span>
                </div>

                <div className="site-mockup-postcard-border">
                  <div className="site-mockup-postcard-inner">
                    <div className="site-mockup-postcard-top">
                      <div className="site-postmark">
                        <strong>GREETINGS FROM IOWA</strong>
                        <small>WEEKLY SPOTLIGHT</small>
                      </div>
                      <span className="site-stamp-chip">PLAYABLE PUZZLE</span>
                    </div>

                    <div className="site-mockup-photo-frame">
                      <img
                        src="/site/postcards/lake-okoboji.jpg"
                        alt="Sample Lake Okoboji waterfront postcard for Dickinson County"
                        loading="lazy"
                      />
                      <span className="site-mockup-county-chip">
                        <MapPin size={12} aria-hidden="true" /> Dickinson County, IA
                      </span>
                    </div>

                    <div className="site-mockup-postcard-caption">
                      <h3>Dickinson County · Weekly Neighbor Puzzle</h3>
                      <p>Community photo spotlight · Solved by neighbors statewide</p>
                    </div>

                    <div className="site-mockup-sponsor-lockup">
                      <div className="site-mockup-sponsor-mark" aria-hidden="true">
                        <Landmark size={18} />
                      </div>
                      <div className="site-mockup-sponsor-text">
                        <strong>Presented by Hometown Credit Union</strong>
                        <span>Supporting local stories</span>
                      </div>
                    </div>
                  </div>
                </div>
              </article>

              {/* Mockup 2: Neighbor Perk Card */}
              <article className="site-mockup-shell">
                <div className="site-mockup-meta-bar">
                  <span className="site-mockup-label">Roadside Stop · Neighbor Perk Card</span>
                  <span className="site-example-pill">Illustrative Example</span>
                </div>

                <div className="site-mockup-perk-card">
                  <div className="site-mockup-perk-awning" aria-hidden="true" />

                  <div className="site-mockup-perk-scene" aria-hidden="true">
                    <svg viewBox="0 0 480 156" className="site-mockup-perk-svg" role="presentation">
                      <defs>
                        <linearGradient id="perkSky" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#fbe3b5" />
                          <stop offset="100%" stopColor="#f5cf93" />
                        </linearGradient>
                      </defs>
                      <rect width="480" height="156" fill="url(#perkSky)" />
                      <circle cx="394" cy="40" r="24" fill="#fff5d1" opacity="0.88" />
                      {/* Warm Midwest storefront skyline silhouette */}
                      <path
                        d="M0 156 L0 94 L54 94 L54 74 L118 74 L118 102 L152 102 L152 62 L210 62 L210 52 L270 52 L270 62 L328 62 L328 96 L376 96 L376 78 L434 78 L434 98 L480 98 L480 156 Z"
                        fill="#e4b77d"
                      />
                      {/* Cozy Main Street cafe facade center */}
                      <rect x="164" y="66" width="152" height="90" rx="6" fill="#7c411c" />
                      <rect x="172" y="74" width="136" height="82" rx="4" fill="#fff6e2" />
                      {/* Mini striped cafe awning */}
                      <path d="M168 94 L312 94 L306 112 L174 112 Z" fill="#d94136" />
                      <path d="M192 94 L212 94 L210 112 L192 112 Z M232 94 L252 94 L252 112 L232 112 Z M272 94 L292 94 L288 112 L272 112 Z" fill="#fffaf0" />
                      {/* Warm cafe windows & door */}
                      <rect x="184" y="120" width="44" height="28" rx="4" fill="#fcd37a" stroke="#7c411c" strokeWidth="2.5" />
                      <rect x="252" y="120" width="44" height="28" rx="4" fill="#fcd37a" stroke="#7c411c" strokeWidth="2.5" />
                      <rect x="234" y="120" width="12" height="36" rx="2" fill="#9a5122" />
                      {/* Hanging steaming coffee sign */}
                      <circle cx="240" cy="48" r="22" fill="#462309" stroke="#fffaf0" strokeWidth="3" />
                      <path d="M231 46 H247 V54 C247 57.5 244.5 60 241 60 H237 C233.5 60 231 57.5 231 54 Z" fill="#fde68a" />
                      <path d="M247 48 H250 C251.8 48 253 49.2 253 51 C253 52.8 251.8 54 250 54 H247" fill="none" stroke="#fde68a" strokeWidth="2.2" />
                      <path d="M235 42 Q236 38 235 35 M240 42 Q241 38 240 35 M244 42 Q245 38 244 35" fill="none" stroke="#fff5d1" strokeWidth="1.8" strokeLinecap="round" />
                      {/* Sidewalk */}
                      <rect x="0" y="148" width="480" height="8" fill="#c79558" />
                    </svg>
                    <span className="site-mockup-county-chip">
                      <Coffee size={12} aria-hidden="true" /> Roadside Stop · Unlocked
                    </span>
                  </div>

                  <div className="site-mockup-perk-header">
                    <div className="site-mockup-shop-emblem" aria-hidden="true">
                      <Coffee size={22} />
                    </div>
                    <div className="site-mockup-shop-meta">
                      <span className="site-mockup-stop-kicker">ROADSIDE STOP · CLAY COUNTY</span>
                      <h3>Main Street Coffee Roasters</h3>
                      <p>
                        <MapPin size={13} aria-hidden="true" />
                        <span>Spencer, IA · Fresh-roasted local beans &amp; pastries</span>
                      </p>
                    </div>
                  </div>

                  <div className="site-mockup-offer-ticket">
                    <div className="site-mockup-offer-badge">
                      <Ticket size={15} aria-hidden="true" />
                      <span>10% Off Your Next Visit</span>
                    </div>
                    <p className="site-mockup-offer-note">
                      Earned for free by exploring local county postcards. Show this card at the counter to redeem.
                    </p>
                    <button
                      type="button"
                      className="site-mockup-redeem-btn"
                      disabled
                      aria-disabled="true"
                      title="Preview only"
                    >
                      Redeem in store
                    </button>
                  </div>

                  <div className="site-mockup-perk-footer">
                    <ShieldCheck size={15} aria-hidden="true" />
                    <span>No Pop Cans or leaderboard advantages</span>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* 4. Two Simple Ways to Partner */}
        <section className="site-section site-section-alt">
          <div className="site-container">
            <div className="site-section-head">
              <span className="site-kicker">PARTNERSHIP OPTIONS</span>
              <h2>Two simple ways to partner.</h2>
              <p>
                Whether you want statewide category recognition or a cozy way to invite neighbors through your front
                door, we keep things clear and straightforward.
              </p>
            </div>

            <div className="site-partner-tiers-grid">
              <article className="site-tier-card is-sponsor">
                <div className="site-card-top">
                  <div className="site-card-icon icon-red">
                    <Award size={22} aria-hidden="true" />
                  </div>
                  <span className="site-card-badge">Exclusive Placement</span>
                </div>
                <h3>Community Sponsor</h3>
                <p className="site-tier-tagline">Support the game. Celebrate your community.</p>
                <ul className="site-tier-list">
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>Sponsor a weekly, monthly, or annual prize</span>
                  </li>
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>Sponsor a county collection or Weekly Neighbor Puzzle</span>
                  </li>
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>
                      <strong>Category exclusivity</strong> during your featured flight
                    </span>
                  </li>
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>Honest, privacy-first post-campaign recap</span>
                  </li>
                </ul>
              </article>

              <article className="site-tier-card is-perk">
                <div className="site-card-top">
                  <div className="site-card-icon icon-amber">
                    <Store size={22} aria-hidden="true" />
                  </div>
                  <span className="site-tier-badge-warm">Local Main Street</span>
                </div>
                <h3>Neighbor Perk Partner</h3>
                <p className="site-tier-tagline">Give players a reason to stop by.</p>
                <ul className="site-tier-list">
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>Featured local business profile &amp; hometown location</span>
                  </li>
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>Optional in-store offer or player perk</span>
                  </li>
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>Visibility in county &amp; partner stops</span>
                  </li>
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>No cash prize sponsorship required</span>
                  </li>
                </ul>
              </article>
            </div>

            <p className="site-tier-footnote">
              Businesses can combine both. We personally onboard our founding Iowa partners — no complicated ad
              portals.
            </p>
          </div>
        </section>

        {/* 5. Built on Fair Play & Direct Founder Contact CTA */}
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
