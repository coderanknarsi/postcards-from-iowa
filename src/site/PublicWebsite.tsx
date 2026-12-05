import { useMemo, useState } from 'react';
import {
  Award,
  Camera,
  CheckCircle2,
  Compass,
  Droplets,
  HeartHandshake,
  Mail,
  MapPin,
  Menu,
  ShieldCheck,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import americanGothicArt from '../art/american-gothic.json';
import fieldOfDreamsArt from '../art/field-of-dreams.json';
import lakeOkobojiArt from '../art/lake-okoboji.json';
import stateFairArt from '../art/state-fair.json';
import { APP_NAME, MIDWEST_STATES, PACKAGE_ID } from '../brand';
import iowaMap from '../iowa-map.json';
import { Logo } from '../Logo';
import {
  BeehiveMosaicPreview,
  HoneyJarBadge,
  PopCanBadge,
  ShowdownCrestBadge,
  SunnyMeadowScene,
  type ArtData,
} from './SiteIllustrations';

const SUNNY_QUIPS = [
  'Ope! Ready to buzz, neighbor?',
  'Clover honey’s sweet after a summer rain!',
  'Save room for gas-station breakfast pizza!',
  'Found any spring morels in the timber?',
  'Pork tenderloin bigger than the plate!',
  'Two-finger wave on every gravel road!',
  'Meet ya by the Butter Cow at the Fair!',
  'Prairie wildflowers are blooming along Hwy 30!',
] as const;

interface ShowcaseLandmark {
  id: string;
  title: string;
  town: string;
  county: string;
  chapterStop: string;
  photoUrl: string;
  history: string;
  credit: string;
  art: ArtData;
}

const SHOWCASE_LANDMARKS: readonly ShowcaseLandmark[] = [
  {
    id: 'field-of-dreams',
    title: 'Field of Dreams Ballpark',
    town: 'Dyersville',
    county: 'Dubuque County',
    chapterStop: 'Stop 10 · Levels 91–100',
    photoUrl: '/site/postcards/field-of-dreams.jpg',
    history:
      'Carved out of the Lansing family cornfield outside Dyersville in 1989, this beloved diamond still invites travelers from around the world to step out of the tall corn and play catch.',
    credit: 'Photo: NOAA Photo Library (Public domain), via Wikimedia Commons',
    art: fieldOfDreamsArt,
  },
  {
    id: 'lake-okoboji',
    title: 'West Lake Okoboji & Arnolds Park',
    town: 'Arnolds Park',
    county: 'Dickinson County',
    chapterStop: 'Stop 8 · Levels 71–80',
    photoUrl: '/site/postcards/lake-okoboji.jpg',
    history:
      'Carved by glaciers 14,000 years ago, spring-fed West Lake Okoboji sparkles beside historic Arnolds Park Amusement Park — welcoming summer lakegoers since 1889.',
    credit: 'Photo: MisterE727 (CC0), via Wikimedia Commons',
    art: lakeOkobojiArt,
  },
  {
    id: 'american-gothic',
    title: 'American Gothic House',
    town: 'Eldon',
    county: 'Wapello County',
    chapterStop: 'Stop 4 · Levels 31–40',
    photoUrl: '/site/postcards/american-gothic.jpg',
    history:
      'Built in 1881 with a distinctive carpenter-Gothic upper window, this small-town Eldon cottage caught Grant Wood’s eye in 1930 and inspired one of the world’s most iconic paintings.',
    credit: 'Photo: Eric Friedebach (CC BY 2.0), via Wikimedia Commons',
    art: americanGothicArt,
  },
  {
    id: 'state-fair',
    title: 'Iowa State Fair Midway',
    town: 'Des Moines',
    county: 'Polk County',
    chapterStop: 'Stop 5 · Levels 41–50',
    photoUrl: '/site/postcards/state-fair.jpg',
    history:
      'Every August since 1854, neighbors from every corner of the state gather on the Des Moines fairgrounds for the 600-pound Butter Cow, blue-ribbon exhibits, and warm nights under Midway lights.',
    credit: 'Photo: Phil Roeder (CC BY 2.0), via Wikimedia Commons',
    art: stateFairArt,
  },
];

interface ChapterCountyInfo {
  order: number;
  seat: string;
  levels: string;
  landmark: string;
  blurb: string;
}

const CHAPTER_ONE_COUNTIES: Record<string, ChapterCountyInfo> = {
  Madison: {
    order: 1,
    seat: 'Winterset',
    levels: 'Levels 1–10',
    landmark: 'Roseman Covered Bridge & Clark Tower',
    blurb: 'Six historic timber covered bridges, limestone bluffs, and birthplace of the Red Delicious apple.',
  },
  Warren: {
    order: 2,
    seat: 'Indianola',
    levels: 'Levels 11–20',
    landmark: 'National Balloon Classic & Lake Ahquabi',
    blurb: 'Summer Nite Glow hot-air balloons painting the evening sky above rolling southern prairies.',
  },
  Marion: {
    order: 3,
    seat: 'Knoxville',
    levels: 'Levels 21–30',
    landmark: 'Pella Tulip Time & Vermeer Windmill',
    blurb: '300,000 spring tulips, Dutch canals and bakeries, Red Rock cliffs, and sprint-car heritage.',
  },
  Wapello: {
    order: 4,
    seat: 'Ottumwa',
    levels: 'Levels 31–40',
    landmark: 'American Gothic Cottage & Mars Hill Log Church',
    blurb: 'Des Moines River bridges, Eldon rail history, vintage biplane grass runways, and classic arcade lore.',
  },
  Polk: {
    order: 5,
    seat: 'Des Moines',
    levels: 'Levels 41–50',
    landmark: 'Five-Domed Capitol & Iowa State Fair',
    blurb: '23-karat gold capitol dome, Court Avenue farmers’ markets, Gray’s Lake twilight walks, and the State Fair.',
  },
  Story: {
    order: 6,
    seat: 'Nevada',
    levels: 'Levels 51–60',
    landmark: 'Doolittle Tallgrass Prairie & 1899 Campanile',
    blurb: 'Original pothole prairie wildflowers, American goldfinches, antique carousels, and carillon bells.',
  },
  Boone: {
    order: 7,
    seat: 'Boone',
    levels: 'Levels 61–70',
    landmark: 'High Trestle Trail Bridge & Ledges Canyon',
    blurb: '41 glowing blue steel cribs soaring 13 stories above the Des Moines River valley.',
  },
  Dickinson: {
    order: 8,
    seat: 'Spirit Lake',
    levels: 'Levels 71–80',
    landmark: 'West Lake Okoboji & Historic Arnolds Park',
    blurb: 'Glacial spring-fed blue waters, wooden roller coasters, sailboats, and northern lake trails.',
  },
  Allamakee: {
    order: 9,
    seat: 'Waukon',
    levels: 'Levels 81–90',
    landmark: 'Effigy Mounds & Driftless River Bluffs',
    blurb: 'Ancient Woodland earthen mounds high atop unglaciated limestone bluffs overlooking the Mississippi.',
  },
  Dubuque: {
    order: 10,
    seat: 'Dubuque',
    levels: 'Levels 91–100',
    landmark: 'Field of Dreams & Fenelon Place Elevator',
    blurb: 'Steep riverfront cable cars, Mines of Spain bluffs, and Dyersville’s legendary cornfield diamond.',
  },
};

interface MapCounty {
  fips: string;
  name: string;
  d: string;
  cx: number;
  cy: number;
}

const ALL_IOWA_COUNTIES = (iowaMap as { width: number; height: number; counties: MapCounty[] }).counties;

type ShowcaseMode = 'split' | 'mosaic' | 'postcard';

export function PublicWebsite() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [quipIndex, setQuipIndex] = useState(0);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string>(SHOWCASE_LANDMARKS[0].id);
  const [showcaseMode, setShowcaseMode] = useState<ShowcaseMode>('split');
  const [splitPercent, setSplitPercent] = useState(52);
  const [selectedCounty, setSelectedCounty] = useState<string>('Polk');

  const activeLandmark = useMemo(
    () => SHOWCASE_LANDMARKS.find((item) => item.id === selectedLandmarkId) ?? SHOWCASE_LANDMARKS[0],
    [selectedLandmarkId],
  );

  const routePoints = useMemo(() => {
    const orderedNames = Object.entries(CHAPTER_ONE_COUNTIES)
      .sort((a, b) => a[1].order - b[1].order)
      .map(([name]) => name);
    return orderedNames
      .map((name) => ALL_IOWA_COUNTIES.find((c) => c.name === name))
      .filter((c): c is MapCounty => Boolean(c));
  }, []);

  const routePathD = useMemo(() => {
    if (routePoints.length === 0) return '';
    return routePoints.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.cx},${pt.cy}`).join(' ');
  }, [routePoints]);

  const activeChapterInfo = CHAPTER_ONE_COUNTIES[selectedCounty] ?? null;

  const cycleQuip = () => {
    setQuipIndex((idx) => (idx + 1) % SUNNY_QUIPS.length);
  };

  return (
    <div className="site-page">
      <div className="site-airmail-ribbon" aria-hidden="true" />

      {/* Top Navigation */}
      <header className="site-header">
        <div className="site-container site-header-inner">
          <a href="#top" className="site-brand-link" aria-label={`${APP_NAME} Home`}>
            <Logo className="site-logo" />
          </a>

          <nav className="site-desktop-nav" aria-label="Primary navigation">
            <a href="#mission">Our Mission</a>
            <a href="#how-it-plays">How It Plays</a>
            <a href="#road-trip">99-County Map</a>
            <a href="#neighbor-postcards">Neighbor Photos</a>
            <a href="#fair-play">Fair Play &amp; Prizes</a>
            <a href="#community">Clean Water &amp; Main Street</a>
          </nav>

          <div className="site-header-actions">
            <a href="#get-the-game" className="site-btn site-btn-primary site-btn-sm">
              Launch Roadmap
            </a>
            <button
              type="button"
              className="site-menu-toggle"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen((open) => !open)}
            >
              {mobileNavOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <nav className="site-mobile-nav" aria-label="Mobile navigation">
            <a href="#mission" onClick={() => setMobileNavOpen(false)}>
              Our Mission
            </a>
            <a href="#how-it-plays" onClick={() => setMobileNavOpen(false)}>
              How It Plays
            </a>
            <a href="#road-trip" onClick={() => setMobileNavOpen(false)}>
              99-County Map
            </a>
            <a href="#neighbor-postcards" onClick={() => setMobileNavOpen(false)}>
              Neighbor Photos
            </a>
            <a href="#fair-play" onClick={() => setMobileNavOpen(false)}>
              Fair Play &amp; Prizes
            </a>
            <a href="#community" onClick={() => setMobileNavOpen(false)}>
              Clean Water &amp; Main Street
            </a>
            <a href="#get-the-game" className="site-btn site-btn-primary" onClick={() => setMobileNavOpen(false)}>
              Android &amp; iOS Launch Info
            </a>
          </nav>
        )}
      </header>

      <main id="top">
        {/* Hero */}
        <section className="site-hero">
          <div className="site-container site-hero-grid">
            <div className="site-hero-copy">
              <div className="site-eyebrow-pill">
                <Sparkles size={15} />
                <span>CHAPTER 1 · IOWA EDITION · 10 COUNTIES · 100 LEVELS</span>
              </div>

              <h1>A cozy prairie honeybee puzzle road trip across real Midwest towns.</h1>

              <p className="site-hero-lead">
                <strong>Postcards from the Midwest</strong> turns real county landmarks, small-town history, and
                neighbor-submitted photography into colorful, 100% solvable 3D mosaic puzzles. Send{' '}
                <strong>Sunny</strong> and her color-matched honeybees buzzing around the clover track, collect
                authentic local stories, and compete on strictly fair, purchase-neutral community boards.
              </p>

              <div className="site-hero-ctas">
                <a href="#how-it-plays" className="site-btn site-btn-primary">
                  Try the Postcard Reveal
                </a>
                <a href="#road-trip" className="site-btn site-btn-secondary">
                  Explore the 99-County Map
                </a>
              </div>

              <ul className="site-trust-list" aria-label="Core fair-play promises">
                <li>
                  <CheckCircle2 size={18} />
                  <span>
                    <strong>100% Fair by Math</strong> — Reverse-peeled boards verified winnable before your first tap
                  </span>
                </li>
                <li>
                  <ShieldCheck size={18} />
                  <span>
                    <strong>Zero-Friction Privacy</strong> — Play right away with no email login or GPS location prompt
                  </span>
                </li>
                <li>
                  <Award size={18} />
                  <span>
                    <strong>Never Pay-to-Win</strong> — Real money and ads never buy leaderboard Pop Cans
                  </span>
                </li>
              </ul>
            </div>

            <div className="site-hero-visual">
              <SunnyMeadowScene quip={SUNNY_QUIPS[quipIndex]} onClickBee={cycleQuip} />
            </div>
          </div>
        </section>

        {/* Mission Manifesto */}
        <section id="mission" className="site-section site-section-alt">
          <div className="site-container">
            <div className="site-section-head">
              <span className="site-kicker">WHAT WE ARE TRYING TO DO</span>
              <h2>Built like a handwritten postcard — not a slot machine.</h2>
              <p>
                Too many mobile puzzle games bury players under impossible luck walls and forgettable
                clip-art. We started <strong>Postcards from the Midwest</strong> to prove a mobile game can feel warm,
                local, neighborly, and genuinely fair.
              </p>
            </div>

            <div className="site-pillars-grid">
              <article className="site-card">
                <div className="site-card-icon icon-amber">
                  <Compass size={22} />
                </div>
                <h3>Spotlight Real Small-Town Places</h3>
                <p>
                  Every chapter tours real counties, county seats, state parks, river bluffs, historic depots, and
                  hometown traditions — pairing hand-crafted mosaic art with true local history and credited
                  photography.
                </p>
              </article>

              <article className="site-card">
                <div className="site-card-icon icon-green">
                  <ShieldCheck size={22} />
                </div>
                <h3>Fair Puzzles &amp; Personal Bests</h3>
                <p>
                  Every puzzle is mathematically verified solvable by an automated solver before shipping. An elapsed-time
                  stopwatch tracks your clear time so you can challenge your personal best, with clean-run times used in
                  competitive tiebreakers. Leaderboard points cannot be bought at any price.
                </p>
              </article>

              <article className="site-card">
                <div className="site-card-icon icon-red">
                  <Camera size={22} />
                </div>
                <h3>Give Every County a Voice</h3>
                <p>
                  Players from all 99 Iowa counties — and soon all 12 Midwest states — can submit photos from their own
                  hometowns to become credited roadside postcards and featured Sunday Neighbor Daily Puzzles.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* Interactive Gameplay & Mosaic-to-Postcard Showcase */}
        <section id="how-it-plays" className="site-section">
          <div className="site-container">
            <div className="site-section-head">
              <span className="site-kicker">HOW IT PLAYS</span>
              <h2>Buzz out of the hive, harvest the mosaic, and unlock the real postcard.</h2>
              <p>
                Tap numbered color crates below the wooden beehive to send color-matched prairie honeybees cruising
                along the clover-lined track. As outer blocks clear, inner layers open up — revealing a real Midwest
                landmark when the final cube lands home.
              </p>
            </div>

            <div className="site-showcase-shell">
              <div className="site-showcase-controls">
                <div className="site-landmark-tabs" role="tablist" aria-label="Choose an Iowa landmark">
                  {SHOWCASE_LANDMARKS.map((item) => {
                    const active = item.id === activeLandmark.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        className={`site-landmark-tab ${active ? 'is-active' : ''}`}
                        onClick={() => setSelectedLandmarkId(item.id)}
                      >
                        <strong>{item.title}</strong>
                        <small>
                          {item.town} · {item.county}
                        </small>
                      </button>
                    );
                  })}
                </div>

                <div className="site-loop-notes">
                  <div className="site-loop-step">
                    <span className="site-step-num">1</span>
                    <div>
                      <strong>Color-Matched Honeybee Flights</strong>
                      <p>
                        Each bee launches from the painted wooden hive, follows the sunny perimeter lane, and collects
                        accessible outer cubes matching its color.
                      </p>
                    </div>
                  </div>
                  <div className="site-loop-step">
                    <span className="site-step-num">2</span>
                    <div>
                      <strong>Wildflower Honey Jars</strong>
                      <p>
                        Bees fly on golden prairie Honey Jars that refill naturally over time — keeping road-trip stakes
                        cozy without wiping your county progress.
                      </p>
                    </div>
                  </div>
                  <div className="site-loop-step">
                    <span className="site-step-num">3</span>
                    <div>
                      <strong>1v1 Iowa Showdown Mode</strong>
                      <p>
                        Want a pure-skill race? Enter asynchronous head-to-head duels on identical boards with{' '}
                        <b>0 boosters, 0 rescues, and a locked 1× clock</b> from Clover to Blue Ribbon League.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="site-showcase-stage">
                <div className="site-mode-bar">
                  <div className="site-mode-pills" role="group" aria-label="Preview display mode">
                    <button
                      type="button"
                      className={showcaseMode === 'mosaic' ? 'is-on' : ''}
                      onClick={() => setShowcaseMode('mosaic')}
                    >
                      Mosaic Board
                    </button>
                    <button
                      type="button"
                      className={showcaseMode === 'split' ? 'is-on' : ''}
                      onClick={() => setShowcaseMode('split')}
                    >
                      Split Reveal
                    </button>
                    <button
                      type="button"
                      className={showcaseMode === 'postcard' ? 'is-on' : ''}
                      onClick={() => setShowcaseMode('postcard')}
                    >
                      Unlocked Postcard
                    </button>
                  </div>
                  <span className="site-stop-tag">{activeLandmark.chapterStop}</span>
                </div>

                <div className="site-reveal-frame">
                  {showcaseMode === 'mosaic' && (
                    <div className="site-mosaic-only">
                      <BeehiveMosaicPreview art={activeLandmark.art} label={activeLandmark.title} />
                    </div>
                  )}

                  {showcaseMode === 'postcard' && (
                    <div className="site-photo-only">
                      <img src={activeLandmark.photoUrl} alt={`${activeLandmark.title} in ${activeLandmark.town}, Iowa`} />
                    </div>
                  )}

                  {showcaseMode === 'split' && (
                    <div className="site-split-Stage">
                      <img
                        className="site-split-photo"
                        src={activeLandmark.photoUrl}
                        alt={`${activeLandmark.title} in ${activeLandmark.town}, Iowa`}
                      />
                      <div
                        className="site-split-mosaic-overlay"
                        style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                      >
                        <div className="site-split-mosaic-inner">
                          <BeehiveMosaicPreview art={activeLandmark.art} label={activeLandmark.title} />
                        </div>
                      </div>
                      <div className="site-split-divider" style={{ left: `${splitPercent}%` }} aria-hidden="true">
                        <span>⇄</span>
                      </div>
                    </div>
                  )}
                </div>

                {showcaseMode === 'split' && (
                  <label className="site-slider-row">
                    <span>Slide to peel mosaic into postcard:</span>
                    <input
                      type="range"
                      min={12}
                      max={88}
                      value={splitPercent}
                      onChange={(e) => setSplitPercent(Number(e.target.value))}
                    />
                  </label>
                )}

                <div className="site-postcard-caption">
                  <div className="site-postcard-caption-top">
                    <div>
                      <span className="site-county-chip">
                        <MapPin size={13} /> {activeLandmark.town} · {activeLandmark.county}
                      </span>
                      <h3>{activeLandmark.title}</h3>
                    </div>
                    <span className="site-mini-stamp">IOWA EDITION</span>
                  </div>
                  <p>{activeLandmark.history}</p>
                  <small className="site-photo-credit">{activeLandmark.credit}</small>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 99-County Interactive Map + 12-State Midwest Postcard Rack */}
        <section id="road-trip" className="site-section site-section-alt">
          <div className="site-container">
            <div className="site-section-head">
              <span className="site-kicker">THE HEARTLAND ROAD TRIP</span>
              <h2>Starting across 99 Iowa counties — expanding to all 12 Midwest states.</h2>
              <p>
                Chapter 1 launches with a 10-county, 100-level campaign winding from Madison County’s covered bridges to
                Dubuque County’s Mississippi River bluffs, while opening community postcard submissions to all 99 Iowa
                counties from day one.
              </p>
            </div>

            <div className="site-map-layout">
              <div className="site-map-card">
                <div className="site-map-legend">
                  <span>
                    <i className="legend-dot is-chapter" /> 10 Chapter 1 Campaign Counties (100 Levels)
                  </span>
                  <span>
                    <i className="legend-dot is-neighbor" /> 89 Neighbor Postcard Counties (Tap any county!)
                  </span>
                </div>

                <svg
                  className="site-iowa-svg"
                  viewBox="0 0 600 380"
                  role="img"
                  aria-label="Interactive map of all 99 Iowa counties"
                >
                  {ALL_IOWA_COUNTIES.map((county) => {
                    const isChapter = Boolean(CHAPTER_ONE_COUNTIES[county.name]);
                    const isSelected = county.name === selectedCounty;
                    return (
                      <path
                        key={county.fips}
                        d={county.d}
                        className={`site-county-path ${isChapter ? 'is-chapter' : 'is-neighbor'} ${
                          isSelected ? 'is-selected' : ''
                        }`}
                        onClick={() => setSelectedCounty(county.name)}
                      >
                        <title>{county.name} County, Iowa</title>
                      </path>
                    );
                  })}

                  {/* Dotted Chapter 1 honeybee flight route */}
                  <path
                    d={routePathD}
                    fill="none"
                    stroke="#9a3412"
                    strokeWidth="2.8"
                    strokeDasharray="5 5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    pointerEvents="none"
                  />

                  {routePoints.map((pt) => {
                    const info = CHAPTER_ONE_COUNTIES[pt.name];
                    const active = pt.name === selectedCounty;
                    return (
                      <g
                        key={pt.fips}
                        transform={`translate(${pt.cx}, ${pt.cy})`}
                        onClick={() => setSelectedCounty(pt.name)}
                        style={{ cursor: 'pointer' }}
                      >
                        <circle
                          r={active ? 11.5 : 9.5}
                          fill={active ? '#e5483d' : '#78350f'}
                          stroke="#fffaf0"
                          strokeWidth="2"
                        />
                        <text
                          y="3.6"
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="700"
                          fill="#fffaf0"
                          fontFamily="Fredoka, system-ui, sans-serif"
                        >
                          {info.order}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <aside className="site-county-inspector" aria-live="polite">
                {activeChapterInfo ? (
                  <>
                    <span className="site-inspector-badge is-live">
                      Chapter 1 · Stop #{activeChapterInfo.order} · {activeChapterInfo.levels}
                    </span>
                    <h3>{selectedCounty} County, Iowa</h3>
                    <p className="site-inspector-seat">County Seat: {activeChapterInfo.seat}</p>
                    <div className="site-inspector-highlight">
                      <strong>Featured Stop</strong>
                      <span>{activeChapterInfo.landmark}</span>
                    </div>
                    <p>{activeChapterInfo.blurb}</p>
                    <div className="site-chapter-chips">
                      {Object.entries(CHAPTER_ONE_COUNTIES)
                        .sort((a, b) => a[1].order - b[1].order)
                        .map(([name, meta]) => (
                          <button
                            key={name}
                            type="button"
                            className={name === selectedCounty ? 'is-on' : ''}
                            onClick={() => setSelectedCounty(name)}
                          >
                            {meta.order}. {name}
                          </button>
                        ))}
                    </div>
                  </>
                ) : (
                  <>
                    <span className="site-inspector-badge is-open">Neighbor Postcards Open</span>
                    <h3>{selectedCounty} County, Iowa</h3>
                    <p>
                      Live in or love <strong>{selectedCounty} County</strong>? While Chapter 1’s first 100 campaign
                      levels wind through our initial 10 stops, players can submit hometown photos from{' '}
                      <strong>all 99 Iowa counties</strong> right inside the app!
                    </p>
                    <div className="site-inspector-highlight">
                      <strong>How {selectedCounty} County Appears In-Game</strong>
                      <span>
                        Approved neighbor photos appear in between-level Roadside Snapshots and featured Sunday Daily
                        Puzzles — credited to your first name &amp; town.
                      </span>
                    </div>
                    <p className="site-inspector-tip">
                      Tap any numbered gold stop on the map to inspect Chapter 1’s 10 campaign counties.
                    </p>
                  </>
                )}
              </aside>
            </div>

            {/* 12-State Midwest Postcard Rack */}
            <div className="site-rack-block">
              <div className="site-rack-head">
                <h3>The 12-State Midwest Postcard Rack</h3>
                <p>One umbrella home, state by state — starting in the Hawkeye State.</p>
              </div>

              <div className="site-states-grid">
                {MIDWEST_STATES.map((st) => (
                  <div key={st.code} className={`site-state-card ${st.status === 'live' ? 'is-live' : ''}`}>
                    <div className="site-state-top">
                      <span className="site-state-code">{st.code}</span>
                      <span className={`site-state-pill ${st.status === 'live' ? 'pill-live' : 'pill-soon'}`}>
                        {st.status === 'live' ? 'Chapter 1' : 'Planned'}
                      </span>
                    </div>
                    <strong>{st.name}</strong>
                    <small>{st.nickname}</small>
                    <p>{st.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Neighbor Postcards & Privacy-First Photo Pipeline */}
        <section id="neighbor-postcards" className="site-section">
          <div className="site-container site-two-col">
            <div>
              <span className="site-kicker">NEIGHBORS’ POSTCARDS</span>
              <h2>Put your hometown landmark in the game — with privacy built in.</h2>
              <p className="site-body-lg">
                The soul of the Midwest lives in places guidebooks miss: brick Main Street clocktowers, painted barn
                quilts, county fairgrounds, river overlooks, and historic depots. Inside the app, any player can send in
                a photo from their own community.
              </p>

              <div className="site-feature-stack">
                <div className="site-feature-row">
                  <ShieldCheck size={20} />
                  <div>
                    <strong>EXIF &amp; GPS Stripped On-Device Before Upload</strong>
                    <p>
                      Before a photo ever leaves your phone, the app resizes it locally and strips camera EXIF and GPS
                      metadata so personal location coordinates are never transmitted or stored.
                    </p>
                  </div>
                </div>

                <div className="site-feature-row">
                  <Camera size={20} />
                  <div>
                    <strong>Roadside Snapshots &amp; Sunday Neighbor Puzzles</strong>
                    <p>
                      Approved submissions are celebrated as credited Roadside Postcards between levels (prioritizing
                      the county you’re currently touring) and adapted into featured Sunday Daily Puzzles.
                    </p>
                  </div>
                </div>

                <div className="site-feature-row">
                  <Mail size={20} />
                  <div>
                    <strong>You Keep Ownership &amp; Full Control</strong>
                    <p>
                      Every postcard displays your chosen credit name and hometown (like <em>“Sam · Des Moines”</em>),
                      and you can request removal of a photo anytime with a single email.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="site-polaroid-stack" aria-hidden="true">
              <div className="site-polaroid card-tilt-left">
                <img src="/site/postcards/american-gothic.jpg" alt="" />
                <div className="site-polaroid-meta">
                  <strong>Greetings from Eldon</strong>
                  <span>Wapello County · Neighbor Postcard</span>
                </div>
              </div>
              <div className="site-polaroid card-tilt-right">
                <img src="/site/postcards/lake-okoboji.jpg" alt="" />
                <div className="site-polaroid-meta">
                  <strong>Summer on West Okoboji</strong>
                  <span>Dickinson County · Roadside Snapshot</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Fair Play, Prizes, Clean Water & Main Street */}
        <section id="fair-play" className="site-section site-section-alt">
          <div className="site-container">
            <div className="site-section-head">
              <span className="site-kicker">PURCHASE-NEUTRAL FAIRNESS &amp; COMMUNITY IMPACT</span>
              <h2>Skill earns bragging rights. Community support helps Iowa thrive.</h2>
              <p>
                We separated competition completely from monetization so every neighbor stands on equal footing —
                whether you spend zero dollars forever or choose to support clean water.
              </p>
            </div>

            <div id="community" className="site-impact-grid">
              <article className="site-impact-card">
                <div className="site-impact-head">
                  <PopCanBadge size={28} />
                  <span className="site-tag">NO PURCHASE NECESSARY · 18+</span>
                </div>
                <h3>Skill-Only Pop Can Standings</h3>
                <p>
                  <strong>Pop Cans</strong> are earned strictly by clearing puzzles — campaign levels, clean 3-star
                  bonuses, Daily Puzzles, and Iowa Showdown streaks — with a fair Central Time daily cap and server-side
                  deterministic replay checks.
                </p>
                <ul className="site-check-bullets">
                  <li>Watching ads, inviting friends, or buying a pass awards 0 Pop Cans</li>
                  <li>$50 Weekly, $100 Monthly &amp; $1,000 Yearly Iowa 18+ Prize Boards</li>
                  <li>
                    Full eligibility, tiebreakers &amp; cooldowns published in our{' '}
                    <a href="/terms.html">Official Contest Rules</a>
                  </li>
                </ul>
              </article>

              <article className="site-impact-card">
                <div className="site-impact-head">
                  <div className="site-icon-badge icon-blue">
                    <Droplets size={22} />
                  </div>
                  <span className="site-tag">15% FOR IOWA CLEAN WATER</span>
                </div>
                <h3>Iowa Clean Water Pass</h3>
                <p>
                  Prefer uninterrupted, ad-free play? Our optional supporter pass removes forced banner and post-level
                  interstitial ads and adds a cosmetic water-drop supporter badge beside your handle.
                </p>
                <ul className="site-check-bullets">
                  <li>Zero gameplay advantage — no extra Pop Cans, coins, boosters, or speed</li>
                  <li>15% of net supporter proceeds go toward clean water initiatives in Iowa</li>
                  <li>Cancel anytime in Google Play or Apple App Store settings</li>
                </ul>
              </article>

              <article className="site-impact-card">
                <div className="site-impact-head">
                  <div className="site-icon-badge icon-amber">
                    <Store size={22} />
                  </div>
                  <span className="site-tag">LOCAL MAIN STREET PARTNERS</span>
                </div>
                <h3>Neighbor Perks &amp; Local Sponsors</h3>
                <p>
                  Instead of noisy generic ad clutter, we built native ways to spotlight real Midwest coffee roasters,
                  bakeries, creameries, orchards, and hometown shops as we grow.
                </p>
                <ul className="site-check-bullets">
                  <li>Free-to-earn in-store Neighbor Perks unlocked simply by playing puzzles</li>
                  <li>Category exclusivity &amp; transparent Proof-of-Performance reporting</li>
                  <li>
                    Own a local Midwest business? Say hello at{' '}
                    <a href="mailto:midwestpostcards@gmail.com">midwestpostcards@gmail.com</a>
                  </li>
                </ul>
              </article>
            </div>
          </div>
        </section>

        {/* Launch Callout */}
        <section id="get-the-game" className="site-section">
          <div className="site-container">
            <div className="site-launch-banner">
              <div className="site-launch-copy">
                <span className="site-kicker">GET READY TO BUZZ</span>
                <h2>Coming soon to Google Play &amp; iOS.</h2>
                <p>
                  <strong>Postcards from the Midwest: Iowa Edition (Chapter 1)</strong> is in final launch preparation
                  for Android and iOS. Have a hometown landmark we shouldn’t miss, want to join early testing, or
                  interested in partnering as a local Midwest business? We’d love to hear from you.
                </p>

                <div className="site-store-badges">
                  <div className="site-store-pill">
                    <HoneyJarBadge count="IA" size={26} />
                    <div>
                      <small>Android Release · Preparing Launch</small>
                      <strong>Google Play Store</strong>
                    </div>
                  </div>
                  <div className="site-store-pill">
                    <ShowdownCrestBadge size={26} />
                    <div>
                      <small>iPhone &amp; iPad · In Testing</small>
                      <strong>Apple App Store</strong>
                    </div>
                  </div>
                </div>
              </div>

              <div className="site-contact-box">
                <h3>Write to Us</h3>
                <p>Every note goes straight to our team — no bots, no ticket black holes.</p>
                <a className="site-contact-link" href="mailto:midwestpostcards@gmail.com">
                  <Mail size={18} />
                  <div>
                    <strong>Player Support &amp; Feedback</strong>
                    <span>midwestpostcards@gmail.com</span>
                  </div>
                </a>
                <a className="site-contact-link" href="mailto:midwestpostcards@gmail.com">
                  <HeartHandshake size={18} />
                  <div>
                    <strong>Local Main Street Partnerships</strong>
                    <span>midwestpostcards@gmail.com</span>
                  </div>
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Official Publisher & Legal Footer */}
      <footer className="site-footer">
        <div className="site-container">
          <div className="site-footer-top">
            <div className="site-footer-brand">
              <Logo className="site-footer-logo" />
              <p>
                <strong>{APP_NAME}</strong> is an independent cozy puzzle road-trip game celebrating real small-town
                landmarks, neighbor photography, and fair community play across the American Heartland.
              </p>
              <p className="site-footer-appid">
                Official Domain: <code>postcardsfromthemidwest.com</code> · App ID: <code>{PACKAGE_ID}</code>
              </p>
            </div>

            <div className="site-footer-links">
              <div>
                <h4>Explore</h4>
                <a href="#mission">Our Mission</a>
                <a href="#how-it-plays">How It Plays</a>
                <a href="#road-trip">99-County Map</a>
                <a href="#neighbor-postcards">Neighbors’ Postcards</a>
              </div>

              <div>
                <h4>Official &amp; Legal</h4>
                <a href="/privacy.html">Privacy Policy</a>
                <a href="/terms.html">Terms &amp; Official Rules</a>
                <a href="/delete-data.html">Account &amp; Data Deletion</a>
                <a href="/app-ads.txt">app-ads.txt</a>
              </div>

              <div>
                <h4>Contact</h4>
                <a href="mailto:midwestpostcards@gmail.com">midwestpostcards@gmail.com</a>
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
    </div>
  );
}
