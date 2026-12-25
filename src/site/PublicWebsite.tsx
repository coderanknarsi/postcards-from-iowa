import { useMemo, useState, type MouseEvent } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Compass,
  Droplets,
  Heart,
  Mail,
  MapPin,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import showcaseArt from './showcase-art.json';
import { MIDWEST_STATES } from '../brand';
import iowaMap from '../iowa-map.json';
import { GameplayPreview } from './GameplayPreview';
import { CONTACT_EMAIL, focusWaitlist, SiteFooter, SiteHeader, WAITLIST_SECTION_ID } from './SiteChrome';
import {
  PicnicMosaicPreview,
  PopCanBadge,
  RaccoonMeadowScene,
  ShowdownCrestBadge,
  SweetCornBadge,
  type ArtData,
} from './SiteIllustrations';
import { WaitlistForm } from './WaitlistForm';

const RACCOON_QUIPS = [
  'Ope! Ready for a picnic road trip, neighbor?',
  'Iowa sweet corn’s best right off the roadside stand!',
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
    art: showcaseArt['field-of-dreams'],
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
    art: showcaseArt['lake-okoboji'],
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
    art: showcaseArt['american-gothic'],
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
    art: showcaseArt['state-fair'],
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
    setQuipIndex((idx) => (idx + 1) % RACCOON_QUIPS.length);
  };

  const onHeroWaitlistClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (focusWaitlist()) event.preventDefault();
  };

  return (
    <div className="site-page">
      <div className="site-airmail-ribbon" aria-hidden="true" />
      <SiteHeader variant="home" />

      <main id="top">
        {/* Hero */}
        <section className="site-hero">
          <div className="site-container site-hero-grid">
            <div className="site-hero-copy">
              <div className="site-eyebrow-pill">
                <Sparkles size={15} aria-hidden="true" />
                <span>CHAPTER 1 · IOWA EDITION · OPENING 10 COUNTIES · ALL 99 OPEN FOR POSTCARDS</span>
              </div>

              <h1>Play Iowa’s small towns. Put your hometown on the map.</h1>

              <p className="site-hero-lead">
                Take a cozy puzzle road trip across Iowa, one county at a time. Solve 100% solvable 3D mosaic puzzles
                inspired by real landmarks, uncover local history, and explore hometown postcards shared by neighbors
                across all 99 counties — with standout photos featured as the Weekly Neighbor Puzzle.
              </p>

              <div className="site-hero-ctas">
                <a
                  href={`#${WAITLIST_SECTION_ID}`}
                  className="site-btn site-btn-primary"
                  onClick={onHeroWaitlistClick}
                >
                  Join Early Access
                </a>
                <a href="#how-it-plays" className="site-btn site-btn-secondary">
                  See How It Plays
                </a>
              </div>

              <ul className="site-trust-list" aria-label="Core game highlights">
                <li>
                  <CheckCircle2 size={18} aria-hidden="true" />
                  <span>
                    <strong>Every puzzle is solvable</strong> — Tested winnable before your first tap, with zero
                    impossible luck walls.
                  </span>
                </li>
                <li>
                  <MapPin size={18} aria-hidden="true" />
                  <span>
                    <strong>Built with real Iowa neighbors</strong> — Explore hometown photos and flip-side stories
                    across all 99 counties.
                  </span>
                </li>
                <li>
                  <ShieldCheck size={18} aria-hidden="true" />
                  <span>
                    <strong>Play right away, never pay-to-win</strong> — Start in seconds with no account or GPS
                    required; Pop Cans can never be bought.
                  </span>
                </li>
              </ul>
            </div>

            <div className="site-hero-visual">
              <GameplayPreview variant="hero" />
            </div>
          </div>
        </section>

        {/* Mission Manifesto */}
        <section id="mission" className="site-section site-section-alt">
          <div className="site-container">
            <div className="site-section-head">
              <span className="site-kicker">WHAT WE ARE TRYING TO DO</span>
              <h2>More than a puzzle game. A postcard from somewhere real.</h2>
              <p>
                We believe a mobile game can be more than something you play to pass the time. It can help you discover
                the places around you, celebrate the small towns you call home, and preserve the everyday Midwest
                moments worth remembering.
              </p>
            </div>

            <div className="site-pillars-grid">
              <article className="site-card">
                <div className="site-card-icon icon-amber">
                  <Compass size={22} aria-hidden="true" />
                </div>
                <h3>Discover the Places Behind the Postcards</h3>
                <p>
                  Travel through Iowa one county at a time. Solve puzzles inspired by historic town squares, state
                  parks, river bluffs, county fairs, and the local landmarks that make each community unique.
                </p>
              </article>

              <article className="site-card">
                <div className="site-card-icon icon-green">
                  <ShieldCheck size={22} aria-hidden="true" />
                </div>
                <h3>Puzzles Built Around Skill</h3>
                <p>
                  Every board is tested solvable before it ever reaches your phone. Learn the patterns, beat your
                  personal bests, and climb fair community standings — competitive Pop Cans can never be bought at any
                  price.
                </p>
              </article>

              <article className="site-card site-card-featured">
                <div className="site-card-top">
                  <div className="site-card-icon icon-red">
                    <Camera size={22} aria-hidden="true" />
                  </div>
                  <span className="site-card-badge">99-County Scrapbook</span>
                </div>
                <h3>Your Hometown Belongs Here</h3>
                <p>
                  Share a photo of your town, favorite local spot, or everyday memory. Approved submissions join our
                  99-county Neighbors’ Postcards scrapbook, and standout shots become the playable Weekly Neighbor
                  Puzzle.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* How It Plays: Looping Gameplay Preview + Interactive Mosaic-to-Postcard Showcase */}
        <section id="how-it-plays" className="site-section">
          <div className="site-container">
            <div className="site-section-head">
              <span className="site-kicker">HOW IT PLAYS</span>
              <h2>Trot out of the picnic basket, clear the mosaic, and unlock the real postcard.</h2>
              <p>
                Tap numbered color crates below the woven picnic basket to send color-matched Midwest raccoons trotting
                along the clover-lined track. As outer 3D cubes clear, inner layers open up — revealing a real Midwest
                landmark when the final cube lands home.
              </p>
            </div>

            {/* Interactive clay raccoon postcard + plain-English loop steps */}
            <div className="site-gameplay-panel">
              <div className="site-gameplay-postcard-col">
                <RaccoonMeadowScene quip={RACCOON_QUIPS[quipIndex]} onClickRaccoon={cycleQuip} />
              </div>

              <div className="site-gameplay-copy-col">
                <span className="site-sub-kicker">MEET THE PICNIC CREW</span>
                <h3>Tap a crate, watch the raccoons roll, peel back the picture.</h3>
                <p className="site-gameplay-lead">
                  Each board is a tiny three-minute road-trip break: quick to learn on your very first tap, thoughtful
                  enough to keep your mind happy over morning coffee.
                </p>

                <div className="site-loop-notes">
                  <div className="site-loop-step">
                    <span className="site-step-num">1</span>
                    <div>
                      <strong>Color-Matched Raccoon Runs</strong>
                      <p>
                        Each raccoon climbs out of the woven picnic basket, follows the sunny perimeter lane, grabs an
                        accessible outer 3D cube matching its vest, and carries it home.
                      </p>
                    </div>
                  </div>
                  <div className="site-loop-step">
                    <span className="site-step-num">2</span>
                    <div>
                      <strong>Golden Iowa Sweet Corn</strong>
                      <p>
                        Raccoons road-trip on golden ears of Iowa Sweet Corn that refill naturally over time — keeping
                        road-trip stakes cozy without wiping your county progress.
                      </p>
                    </div>
                  </div>
                  <div className="site-loop-step">
                    <span className="site-step-num">3</span>
                    <div>
                      <strong>1v1 Iowa Showdown Mode</strong>
                      <p>
                        Want a friendly head-to-head race? Fair 1v1 races on the exact same board — pure skill, no
                        boosters — climbing from Clover to Blue Ribbon League.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive Mosaic-to-Postcard Peel */}
            <div className="site-showcase-head">
              <h3>Slide to peel a mosaic into its real postcard</h3>
              <p>Pick any Iowa stop below and drag the slider to see how each puzzle reveals the real landmark.</p>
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
                      <PicnicMosaicPreview art={activeLandmark.art} label={activeLandmark.title} />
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
                          <PicnicMosaicPreview art={activeLandmark.art} label={activeLandmark.title} />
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
                        <MapPin size={13} aria-hidden="true" /> {activeLandmark.town} · {activeLandmark.county}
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

                  {/* Dotted Chapter 1 road-trip route */}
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
                        Approved neighbor photos join {selectedCounty} County’s Neighbors’ Postcards gallery on the
                        99-county map — and standout shots become the featured Weekly Neighbor Puzzle.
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
          <div className="site-container">
            <div className="site-two-col">
              <div>
                <span className="site-kicker">NEIGHBORS’ POSTCARDS</span>
                <h2>Your neighbors are putting Iowa on the map.</h2>
                <p className="site-body-lg">
                  The scrapbook isn’t just for famous landmarks — it’s for brick Main Street clocktowers, small-town
                  diners, painted barn quilts, county fairgrounds, high school fields, and quiet gravel-road sunsets.
                  Every Iowa county is open from day one, so players from quieter counties can be the first to put their
                  hometown on the map.
                </p>

                <div className="site-feature-stack">
                  <div className="site-feature-row">
                    <Heart size={20} aria-hidden="true" />
                    <div>
                      <strong>Tap-to-Flip Postcards &amp; County Galleries</strong>
                      <p>
                        Every approved photo lives in its county’s gallery on the 99-county map, complete with the
                        contributor’s optional 1-line hometown story, postmark, and ♥ Send Thanks counter.
                      </p>
                    </div>
                  </div>

                  <div className="site-feature-row">
                    <Camera size={20} aria-hidden="true" />
                    <div>
                      <strong>Weekly Neighbor Puzzles &amp; Permanent Archive</strong>
                      <p>
                        Each week, one standout neighbor submission becomes the featured playable puzzle for the whole
                        community, then stays preserved in our Past Weekly Spotlights archive.
                      </p>
                    </div>
                  </div>

                  <div className="site-feature-row">
                    <ShieldCheck size={20} aria-hidden="true" />
                    <div>
                      <strong>Privacy Scrubbed &amp; Ready to Share</strong>
                      <p>
                        Your photo’s GPS coordinates and hidden location metadata are stripped on your phone before
                        upload, you keep full ownership and control, and every approved photo generates a clean digital
                        postcard you can share with friends and family.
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
                    <span>Dickinson County · Weekly Neighbor Puzzle</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="site-community-cta">
              <p>
                <strong>Have a hometown photo of your own?</strong> Join Early Access to help represent your county.
              </p>
              <a
                href={`#${WAITLIST_SECTION_ID}`}
                className="site-btn site-btn-primary site-btn-sm"
                onClick={onHeroWaitlistClick}
              >
                Join Early Access <ArrowRight size={16} aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>

        {/* Fair Play & Clean Water (Player-Focused) */}
        <section id="fair-play" className="site-section site-section-alt">
          <div className="site-container">
            <div className="site-section-head">
              <span className="site-kicker">FAIR PLAY &amp; COMMUNITY</span>
              <h2>Skill earns bragging rights. Optional support helps Iowa clean water.</h2>
              <p>
                We keep competition completely separate from spending so every neighbor stands on equal footing —
                whether you play free forever or choose to support clean water.
              </p>
            </div>

            <div id="community" className="site-impact-grid site-impact-grid-two">
              <article className="site-impact-card">
                <div className="site-impact-head">
                  <div className="site-icon-badge icon-amber">
                    <PopCanBadge size={22} />
                  </div>
                  <span className="site-tag">SKILL-ONLY BRAGGING RIGHTS</span>
                </div>
                <h3>Fair Pop Can Standings</h3>
                <p>
                  <strong>Pop Cans</strong> are earned strictly by solving puzzles — campaign stops, clean 3-star
                  clears, Weekly Neighbor Puzzles, and Iowa Showdown streaks — with a fair daily cap so friendly county
                  bragging rights stay honest and fun.
                </p>
                <ul className="site-check-bullets">
                  <li>Watching ads, inviting friends, or subscribing awards 0 Pop Cans</li>
                  <li>Represent your home county and climb weekly, monthly, and yearly boards</li>
                  <li>
                    Eligible Iowa 18+ players can also join our free-to-enter community prize boards (no purchase
                    necessary — see <a href="/terms.html">Official Contest Rules</a>)
                  </li>
                </ul>
              </article>

              <article className="site-impact-card">
                <div className="site-impact-head">
                  <div className="site-icon-badge icon-blue">
                    <Droplets size={22} aria-hidden="true" />
                  </div>
                  <span className="site-tag">15% FOR IOWA CLEAN WATER</span>
                </div>
                <h3>Iowa Clean Water Pass</h3>
                <p>
                  Prefer quiet, uninterrupted play? Our optional supporter pass removes forced banner and post-level
                  ads, dresses your raccoons in a sky-blue road-trip vest, and adds a water-drop badge beside your
                  handle.
                </p>
                <ul className="site-check-bullets">
                  <li>Zero gameplay advantage — no extra Pop Cans, coins, boosters, or speed</li>
                  <li>15% of net supporter proceeds go toward clean water initiatives in Iowa</li>
                  <li>Cancel anytime in Google Play or Apple App Store settings</li>
                </ul>
              </article>
            </div>

            <p className="site-partners-footnote">
              Own a Midwest coffee roaster, bakery, orchard, or hometown shop?{' '}
              <a href="/partners">
                Learn about Local Business Partners <ArrowRight size={14} aria-hidden="true" />
              </a>
            </p>
          </div>
        </section>

        {/* Early Access Waitlist Callout */}
        <section id={WAITLIST_SECTION_ID} className="site-section">
          <div className="site-container">
            <div className="site-launch-banner">
              <div className="site-launch-copy">
                <span className="site-kicker">PACK THE PICNIC BASKET</span>
                <h2>Get one note the day Iowa Edition launches.</h2>
                <p>
                  <strong>Postcards from the Midwest: Iowa Edition (Chapter 1)</strong> is wrapping up final testing for
                  iPhone and Android. Leave your email and we’ll send a single launch note when the doors open.
                </p>

                <WaitlistForm />

                <div className="site-store-badges">
                  <div className="site-store-pill">
                    <SweetCornBadge count="IA" size={24} />
                    <div>
                      <small>Android · Final Prep</small>
                      <strong>Google Play Store</strong>
                    </div>
                  </div>
                  <div className="site-store-pill">
                    <ShowdownCrestBadge size={24} />
                    <div>
                      <small>iPhone &amp; iPad · In Testing</small>
                      <strong>Apple App Store</strong>
                    </div>
                  </div>
                </div>
              </div>

              <div className="site-contact-box">
                <h3>Have a hometown landmark in mind?</h3>
                <p>
                  Every note goes straight to our small team — no bots, no ticket black holes. Tell us about a favorite
                  small-town spot or ask a player question anytime.
                </p>
                <a className="site-contact-link" href={`mailto:${CONTACT_EMAIL}`}>
                  <Mail size={18} aria-hidden="true" />
                  <div>
                    <strong>Player Support &amp; Feedback</strong>
                    <span>{CONTACT_EMAIL}</span>
                  </div>
                </a>
                <p className="site-contact-partner-note">
                  Represent a local shop or hometown brand? Visit our{' '}
                  <a href="/partners">Local Business Partners</a> page.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter variant="home" />
    </div>
  );
}
