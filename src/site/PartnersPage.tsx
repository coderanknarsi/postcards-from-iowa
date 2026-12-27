import {
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coffee,
  Gift,
  HeartHandshake,
  Landmark,
  MapPin,
  ShieldCheck,
  Sparkles,
  Store,
  Ticket,
  Trophy,
} from 'lucide-react';
import { CONTACT_EMAIL, SiteFooter, SiteHeader } from './SiteChrome';

const PARTNER_MAILTO = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
  'Local Business Partnership — Postcards from the Midwest',
)}`;

const REPORTING_STATS = [
  {
    value: '12,480',
    label: 'Verified Impressions',
    detail: '50%+ visible for 1+ sec',
  },
  {
    value: '386',
    label: 'Sponsor Taps',
    detail: 'Direct taps on your business card',
  },
  {
    value: '124',
    label: 'Offers Claimed',
    detail: 'Players saving your Neighbor Perk',
  },
  {
    value: '47',
    label: 'Recorded Redemptions',
    detail: 'Optional in-store tracking',
  },
] as const;

const PARTNER_FAQS: ReadonlyArray<{ question: string; answer: string }> = [
  {
    question: 'What does a sponsorship cost, and are launch rates available?',
    answer:
      'Options are tailored for independent hometown shops, regional businesses, and statewide organizations. During our Iowa launch, we offer introductory Founding Iowa Partner rates with straightforward flat pricing — reach out with your county or timing and we will share clear options with zero pressure.',
  },
  {
    question: 'How is a free Neighbor Perk different from a cash prize sponsorship?',
    answer:
      'Standard Neighbor Perk listings are free during our Iowa launch and let you welcome nearby players with an optional in-store offer. Cash prize and county sponsorships fund community prizes ($50 weekly, $100 monthly, or $1,000 annually) and include prominent “Presented by” recognition across the Prize Board, county galleries, and announcements.',
  },
  {
    question: 'Can we target a specific county, season, or multi-county service area?',
    answer:
      'Yes. You can support a single home county, cover a multi-county regional footprint, sponsor a seasonal stretch like summer lake season or county fair month, or partner statewide across Iowa.',
  },
  {
    question: 'How do in-store Neighbor Perk redemptions work?',
    answer:
      'Players simply show their unlocked Neighbor Perk card at your counter — no new register hardware or complex software needed. If you want redemption counts included in your recap, we also support simple batch offer codes or optional staff-tap tracking.',
  },
  {
    question: 'What reporting metrics do partners receive?',
    answer:
      'Every sponsorship includes a plain-English, shareable CSV summary covering verified impressions (counted only when 50%+ visible for at least 1 second), direct sponsor taps, offer claims, and optional recorded redemptions — always privacy-first with zero personal player data or GPS tracking shared.',
  },
  {
    question: 'How does placement exclusivity work?',
    answer:
      'Exclusivity applies to your agreed placement, geography, and campaign dates — so your business is the sole featured partner for that category and county or prize window — unless broader exclusivity is separately negotiated.',
  },
];

export function PartnersPage() {
  return (
    <div className="site-page">
      <div className="site-airmail-ribbon" aria-hidden="true" />
      <SiteHeader variant="partners" />

      <main id="top">
        {/* 1. 2-Column Desktop Hero */}
        <section className="site-hero site-partners-hero">
          <div className="site-container">
            <a href="/" className="site-back-link">
              <ArrowLeft size={16} aria-hidden="true" /> Back to Postcards from the Midwest
            </a>

            <div className="site-partners-hero-grid">
              <div className="site-partners-hero-copy">
                <span className="site-kicker">LOCAL BUSINESS PARTNERS</span>
                <h1>Put your business on Iowa’s map.</h1>
                <p className="site-partners-lead">
                  Connect with players as they explore Iowa’s 99 counties, solve daily puzzles, and collect local
                  postcards. Sponsor a community prize, support your county, or give neighbors a reason to walk through
                  your door.
                </p>

                <p className="site-partners-origin">
                  <MapPin size={15} aria-hidden="true" />
                  <span>Built in Spencer, Iowa. Supporting Iowa communities.</span>
                </p>

                <div className="site-hero-ctas">
                  <a href="/partners/contact?interest=founding" className="site-btn site-btn-primary">
                    Become a Founding Partner <ArrowRight size={17} aria-hidden="true" />
                  </a>
                  <a href="#placement-examples" className="site-btn site-btn-secondary">
                    See Examples
                  </a>
                </div>
              </div>

              {/* Subtly tilted above-the-fold preview card */}
              <div className="site-partners-hero-visual">
                <div className="site-partners-hero-preview">
                  <div className="site-mockup-postcard-border is-compact">
                    <div className="site-mockup-postcard-inner">
                      <div className="site-mockup-postcard-top">
                        <div className="site-postmark">
                          <strong>GREETINGS FROM IOWA</strong>
                          <small>SPONSORED POSTCARD</small>
                        </div>
                        <span className="site-example-pill">Illustrative Example</span>
                      </div>

                      <div className="site-mockup-photo-frame">
                        <img
                          src="/site/postcards/lake-okoboji.jpg"
                          alt="Illustrative Dickinson County Lake Okoboji sponsored postcard preview"
                        />
                        <span className="site-mockup-county-chip">
                          <MapPin size={12} aria-hidden="true" /> Dickinson County, IA
                        </span>
                      </div>

                      <div className="site-mockup-postcard-caption">
                        <h3>Dickinson County · Weekly Neighbor Puzzle</h3>
                        <p>Real neighbor photography · Celebrated across Iowa</p>
                      </div>

                      <div className="site-mockup-sponsor-lockup">
                        <div className="site-mockup-sponsor-mark" aria-hidden="true">
                          <Landmark size={17} />
                        </div>
                        <div className="site-mockup-sponsor-text">
                          <strong>Presented by Hometown Community Bank</strong>
                          <span>Supporting local stories &amp; $50 weekly prize</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. 4-Card Placement Grid */}
        <section className="site-section site-section-alt">
          <div className="site-container">
            <div className="site-section-head">
              <span className="site-kicker">WHERE YOUR BUSINESS APPEARS</span>
              <h2>Where neighbors discover your business.</h2>
              <p>
                Four straightforward, welcoming ways for hometown shops, regional businesses, and community
                organizations to show up right inside the journey.
              </p>
            </div>

            <div className="site-placements-grid">
              <article className="site-card">
                <div className="site-card-icon icon-amber">
                  <Calendar size={22} aria-hidden="true" />
                </div>
                <h3>Weekly Community Sponsor</h3>
                <p>
                  Support a real neighbor’s photo puzzle and the weekly $50 cash prize together in one coordinated
                  sponsorship.
                </p>
              </article>

              <article className="site-card">
                <div className="site-card-icon icon-red">
                  <MapPin size={22} aria-hidden="true" />
                </div>
                <h3>Sponsor Your County</h3>
                <p>
                  Celebrate the community you serve across your county’s postcard gallery, county journey, and hometown
                  experience.
                </p>
              </article>

              <article className="site-card">
                <div className="site-card-icon icon-blue">
                  <Trophy size={22} aria-hidden="true" />
                </div>
                <h3>Sponsor a Championship Prize</h3>
                <p>
                  Fund monthly ($100) or annual ($1,000) prizes with prominent recognition on the Prize Board and winner
                  announcements.
                </p>
              </article>

              <article className="site-card">
                <div className="site-card-icon icon-green">
                  <Gift size={22} aria-hidden="true" />
                </div>
                <h3>Offer a Neighbor Perk</h3>
                <p>
                  Give nearby players a tangible reason to visit — like a free coffee with breakfast or $10 off an oil
                  change.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* 3. 3 Example Mockups + 4. Illustrative Campaign Reporting Strip */}
        <section id="placement-examples" className="site-section">
          <div className="site-container">
            <div className="site-section-head">
              <span className="site-kicker">EXAMPLE PLACEMENTS</span>
              <h2>See how your business appears in the game.</h2>
              <p>
                From sponsoring a community prize to welcoming players through your front door, every sponsorship
                placement is designed to feel like part of the journey.
              </p>
            </div>

            <div className="site-mockups-grid site-mockups-grid-three">
              {/* Mockup 1: Sponsored Prize Board */}
              <article className="site-mockup-shell">
                <div className="site-mockup-meta-bar">
                  <span className="site-mockup-label">Sponsored Prize Board</span>
                  <span className="site-example-pill">Illustrative Example</span>
                </div>

                <div className="site-mockup-prize-card">
                  <div className="site-mockup-prize-ribbon" aria-hidden="true" />

                  <div className="site-mockup-prize-body">
                    <div className="site-mockup-prize-top">
                      <span className="site-mockup-prize-kicker">WEEKLY IOWA CHAMPIONSHIP</span>
                      <div className="site-mockup-trophy-badge" aria-hidden="true">
                        <Trophy size={22} />
                      </div>
                    </div>

                    <div className="site-mockup-prize-amount">
                      <strong>$50 Weekly Cash Prize</strong>
                      <span>Free-to-enter skill competition · Open to eligible Iowa players</span>
                    </div>

                    <div className="site-mockup-sponsor-lockup is-prize">
                      <div className="site-mockup-sponsor-mark" aria-hidden="true">
                        <Landmark size={18} />
                      </div>
                      <div className="site-mockup-sponsor-text">
                        <strong>Presented by Hometown Community Bank</strong>
                        <span>Supporting Iowa communities, one postcard at a time.</span>
                      </div>
                    </div>

                    <div className="site-mockup-prize-standings" aria-hidden="true">
                      <div className="site-mockup-standing-row">
                        <span className="site-standing-rank">1</span>
                        <span className="site-standing-name">Clay County · Spencer</span>
                        <span className="site-standing-tag">Leading</span>
                      </div>
                      <div className="site-mockup-standing-row">
                        <span className="site-standing-rank">2</span>
                        <span className="site-standing-name">Madison County · Winterset</span>
                        <span className="site-standing-tag">Top 3</span>
                      </div>
                    </div>
                  </div>

                  <div className="site-mockup-perk-footer">
                    <Clock size={15} aria-hidden="true" />
                    <span>Next winner determined Sunday at midnight</span>
                  </div>
                </div>
              </article>

              {/* Mockup 2: Sponsored Weekly Neighbor Puzzle */}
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

              {/* Mockup 3: Neighbor Perk Card */}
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
                      <path
                        d="M0 156 L0 94 L54 94 L54 74 L118 74 L118 102 L152 102 L152 62 L210 62 L210 52 L270 52 L270 62 L328 62 L328 96 L376 96 L376 78 L434 78 L434 98 L480 98 L480 156 Z"
                        fill="#e4b77d"
                      />
                      <rect x="164" y="66" width="152" height="90" rx="6" fill="#7c411c" />
                      <rect x="172" y="74" width="136" height="82" rx="4" fill="#fff6e2" />
                      <path d="M168 94 L312 94 L306 112 L174 112 Z" fill="#d94136" />
                      <path
                        d="M192 94 L212 94 L210 112 L192 112 Z M232 94 L252 94 L252 112 L232 112 Z M272 94 L292 94 L288 112 L272 112 Z"
                        fill="#fffaf0"
                      />
                      <rect x="184" y="120" width="44" height="28" rx="4" fill="#fcd37a" stroke="#7c411c" strokeWidth="2.5" />
                      <rect x="252" y="120" width="44" height="28" rx="4" fill="#fcd37a" stroke="#7c411c" strokeWidth="2.5" />
                      <rect x="234" y="120" width="12" height="36" rx="2" fill="#9a5122" />
                      <circle cx="240" cy="48" r="22" fill="#462309" stroke="#fffaf0" strokeWidth="3" />
                      <path
                        d="M231 46 H247 V54 C247 57.5 244.5 60 241 60 H237 C233.5 60 231 57.5 231 54 Z"
                        fill="#fde68a"
                      />
                      <path
                        d="M247 48 H250 C251.8 48 253 49.2 253 51 C253 52.8 251.8 54 250 54 H247"
                        fill="none"
                        stroke="#fde68a"
                        strokeWidth="2.2"
                      />
                      <path
                        d="M235 42 Q236 38 235 35 M240 42 Q241 38 240 35 M244 42 Q245 38 244 35"
                        fill="none"
                        stroke="#fff5d1"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                      <rect x="0" y="148" width="480" height="8" fill="#c79558" />
                    </svg>
                    <span className="site-mockup-county-chip">
                      <Coffee size={12} aria-hidden="true" /> Roadside Stop · Unlocked
                    </span>
                  </div>

                  <div className="site-mockup-perk-header">
                    <div className="site-mockup-shop-emblem" aria-hidden="true">
                      <Coffee size={20} />
                    </div>
                    <div className="site-mockup-shop-meta">
                      <span className="site-mockup-stop-kicker">ROADSIDE STOP · CLAY COUNTY</span>
                      <h3>Main Street Coffee Roasters</h3>
                      <p>
                        <MapPin size={13} aria-hidden="true" />
                        <span>Spencer, IA · Local coffee &amp; bakery</span>
                      </p>
                    </div>
                  </div>

                  <div className="site-mockup-offer-ticket">
                    <div className="site-mockup-offer-badge">
                      <Ticket size={15} aria-hidden="true" />
                      <span>10% Off Your Next Visit</span>
                    </div>
                    <p className="site-mockup-offer-note">
                      Unlocked for free by exploring local county postcards. Show this card at the counter to redeem.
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
                    <span>Optional local perk · Never affects game scores</span>
                  </div>
                </div>
              </article>
            </div>

            {/* 4. Illustrative Campaign Reporting Strip */}
            <div className="site-reporting-card">
              <div className="site-reporting-head">
                <div className="site-reporting-title">
                  <div className="site-card-icon icon-green">
                    <BarChart3 size={22} aria-hidden="true" />
                  </div>
                  <div>
                    <span className="site-sub-kicker">CAMPAIGN REPORTING</span>
                    <h3>See what your partnership delivers.</h3>
                  </div>
                </div>
                <span className="site-example-pill">Sample Recap Format</span>
              </div>

              <div className="site-reporting-stats">
                {REPORTING_STATS.map((stat) => (
                  <div key={stat.label} className="site-reporting-stat">
                    <strong>{stat.value}</strong>
                    <span className="site-reporting-stat-label">{stat.label}</span>
                    <small>{stat.detail}</small>
                  </div>
                ))}
              </div>

              <p className="site-reporting-disclaimer">
                Illustrative campaign results only. Figures shown do not represent actual player activity.
              </p>

              <ul className="site-reporting-bullets">
                <li>
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>
                    <strong>Verified visibility:</strong> Impressions only count when at least 50% of your placement is
                    visible on screen for 1 second or longer.
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>
                    <strong>Claims vs. redemptions tracked separately:</strong> Clearly see how many players saved your
                    offer alongside optional in-store redemptions.
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>
                    <strong>Shareable CSV summaries:</strong> Receive clean, straightforward campaign recaps ready to
                    share with your team or board.
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>
                    <strong>Privacy-first reporting:</strong> Zero player contact information, personal profiles, or GPS
                    location data are ever shared.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* 5. Two Commercial Tiers */}
        <section className="site-section site-section-alt">
          <div className="site-container">
            <div className="site-section-head">
              <span className="site-kicker">PARTNERSHIP OPTIONS</span>
              <h2>Two simple ways to partner.</h2>
              <p>
                Whether you want prominent community sponsorship recognition or an easy way to welcome nearby players
                through your door, getting started is simple.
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
                    <span>Weekly Community sponsorship (Neighbor Puzzle + $50 weekly prize together)</span>
                  </li>
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>Monthly ($100) or Annual ($1,000) Championship Prize recognition</span>
                  </li>
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>County Presenting sponsorships (quarterly, seasonal, or annual) and multi-county campaigns</span>
                  </li>
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>
                      <strong>Clear category exclusivity:</strong> applies to your agreed placement, geography, and
                      campaign dates unless separately negotiated
                    </span>
                  </li>
                </ul>
                <div className="site-tier-cta">
                  <a href="/partners/contact?interest=county-seasonal" className="site-btn site-btn-primary site-btn-sm">
                    Explore Sponsorships <ArrowRight size={16} aria-hidden="true" />
                  </a>
                </div>
              </article>

              <article className="site-tier-card is-perk">
                <div className="site-card-top">
                  <div className="site-card-icon icon-amber">
                    <Store size={22} aria-hidden="true" />
                  </div>
                  <span className="site-tier-badge-warm">Free to Join at Launch</span>
                </div>
                <h3>Neighbor Perk Partner</h3>
                <p className="site-tier-tagline">Give players a reason to stop by.</p>
                <ul className="site-tier-list">
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>
                      <strong>Standard listings are free</strong> during our Iowa launch
                    </span>
                  </li>
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>Featured local business profile with your hometown location and optional in-store offer</span>
                  </li>
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>Optional featured visibility available across county and partner stops</span>
                  </li>
                  <li>
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>No cash prize sponsorship required</span>
                  </li>
                </ul>
                <div className="site-tier-cta">
                  <a href="/partners/contact?interest=neighbor-perk" className="site-btn site-btn-secondary site-btn-sm">
                    Offer a Neighbor Perk <ArrowRight size={16} aria-hidden="true" />
                  </a>
                </div>
              </article>
            </div>

            <p className="site-tier-footnote">
              Flexible options are available for independent hometown shops, regional organizations, and statewide
              brands. Founding partner rates are available during our Iowa launch, and businesses can combine both.
            </p>
          </div>
        </section>

        {/* 6. Founding Iowa Partners + Founder Intro (Merged Card) */}
        <section className="site-section">
          <div className="site-container">
            <div className="site-founder-card">
              <div className="site-hero-airmail-bar" aria-hidden="true" />

              <div className="site-founder-grid">
                <div className="site-founder-intro">
                  <span className="site-kicker">FOUNDING IOWA PARTNERS</span>
                  <h2>Help us bring all 99 Iowa counties to life.</h2>

                  <div className="site-founder-profile">
                    {/* Swap this monogram badge for an <img> (e.g. /site/founder-ankit.jpg) whenever a headshot is ready. */}
                    <div className="site-founder-avatar" aria-hidden="true">
                      <span>A</span>
                    </div>
                    <div>
                      <strong>Ankit</strong>
                      <span>Founder · Spencer, Iowa</span>
                    </div>
                  </div>

                  <p>
                    Hi, I’m Ankit — I’m building <strong>Postcards from the Midwest</strong> right here in Spencer,
                    Iowa. I started this project to celebrate the real small towns, local landmarks, and hometown
                    businesses that give Iowa its heart.
                  </p>
                  <p>
                    Our founding partners help us roll out community prizes and county postcards across all 99 Iowa
                    counties while locking in personal setup and introductory launch pricing.
                  </p>
                </div>

                <div className="site-founder-benefits">
                  <div className="site-founder-benefits-head">
                    <Sparkles size={18} aria-hidden="true" />
                    <h3>Founding Partner Benefits</h3>
                  </div>

                  <ul className="site-tier-list">
                    <li>
                      <CheckCircle2 size={17} aria-hidden="true" />
                      <span>
                        <strong>Founding Partner recognition</strong> during our inaugural Iowa launch
                      </span>
                    </li>
                    <li>
                      <CheckCircle2 size={17} aria-hidden="true" />
                      <span>
                        <strong>Introductory launch rates</strong> for early hometown and regional sponsors
                      </span>
                    </li>
                    <li>
                      <CheckCircle2 size={17} aria-hidden="true" />
                      <span>
                        <strong>Hands-on personal setup</strong> — no ad portal to learn
                      </span>
                    </li>
                    <li>
                      <CheckCircle2 size={17} aria-hidden="true" />
                      <span>
                        <strong>Direct founder contact</strong> from planning through your final recap
                      </span>
                    </li>
                  </ul>

                  <a
                    href="/partners/contact?interest=founding"
                    className="site-btn site-btn-primary site-contact-cta-btn"
                  >
                    Become a Founding Iowa Partner <ArrowRight size={17} aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 7. Built on Fair Play + Direct Founder Contact + Collapsible FAQ */}
        <section className="site-section site-section-alt">
          <div className="site-container">
            <div className="site-launch-banner site-partners-cta-card">
              <div className="site-launch-copy">
                <span className="site-kicker">BUILT ON FAIR PLAY</span>
                <h2>Good for local businesses, strictly fair for players.</h2>
                <p>
                  Community trust matters to us and to the businesses we feature. Sponsorships and Neighbor Perks never
                  influence puzzle outcomes, player scores, leaderboard standings, or prize winners.
                </p>
                <ul className="site-check-bullets">
                  <li>
                    <ShieldCheck size={16} className="site-inline-icon" aria-hidden="true" /> Privacy-first community
                    game — no invasive GPS tracking or sold player lists
                  </li>
                  <li>
                    <Award size={16} className="site-inline-icon" aria-hidden="true" /> Launching first across all 99
                    Iowa counties before expanding across the Midwest
                  </li>
                </ul>
              </div>

              <div className="site-contact-box">
                <h3>Talk Directly With Our Founder</h3>
                <p>
                  Tell us about your business, county, and timing. Every note goes directly to Ankit in Spencer, IA.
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

            {/* Compact Collapsible FAQ */}
            <div className="site-faq-wrap">
              <div className="site-section-head site-faq-head">
                <span className="site-kicker">COMMON QUESTIONS</span>
                <h2>Partnership FAQ</h2>
              </div>

              <div className="site-faq-list">
                {PARTNER_FAQS.map((item) => (
                  <details key={item.question} className="site-faq-item">
                    <summary>
                      <span>{item.question}</span>
                      <ChevronDown size={18} className="site-faq-chevron" aria-hidden="true" />
                    </summary>
                    <p>{item.answer}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter variant="partners" />
    </div>
  );
}
