import type { Level } from './game';

export function PostcardArt({ level }: { level: Level }) {
  if (level.landmark === 'bridge') {
    return (
      <svg viewBox="0 0 640 390" role="img" aria-label="Illustration of Roseman Covered Bridge">
        <defs>
          <linearGradient id="bridgeSky" x2="0" y2="1">
            <stop stopColor="#f4d8a4" />
            <stop offset="1" stopColor="#f4eed8" />
          </linearGradient>
          <linearGradient id="bridgeRiver" x2="0" y2="1">
            <stop stopColor="#5c9da1" />
            <stop offset="1" stopColor="#245b67" />
          </linearGradient>
        </defs>
        <rect width="640" height="390" fill="url(#bridgeSky)" />
        <circle cx="512" cy="70" r="37" fill="#edb955" />
        <path d="M0 235 Q120 170 245 225T500 215T700 230V390H0Z" fill="#77956a" />
        <path d="M0 270 Q140 220 270 265T640 245V390H0Z" fill="#526f56" />
        <path d="M0 306 Q125 275 245 304T480 290T640 306V390H0Z" fill="url(#bridgeRiver)" />
        <path d="M100 300h440v16H100z" fill="#453e32" />
        <path d="M153 167h337v133H153z" fill="#b63f32" />
        <path d="M132 167l188-93 190 93z" fill="#78382f" />
        <path d="M171 180h300v103H171z" fill="#d55c43" />
        <path d="M190 188h262v90H190z" fill="#663a32" />
        <path d="M203 202h236v76H203z" fill="#243d3c" />
        <path d="M184 180h274v11H184zM184 274h274v10H184z" fill="#e2bb79" />
        <path d="M201 191v86m24-86v86m24-86v86m24-86v86m24-86v86m24-86v86m24-86v86m24-86v86m24-86v86m24-86v86m24-86v86" stroke="#a64736" strokeWidth="5" />
        <path d="M0 286q22-50 47 0 25-64 50 0 23-48 47 0m420 2q23-51 47 0 23-67 47 0 23-48 47 0" fill="#3f6448" />
        <path d="M230 322q77-15 148 2m-90 18q83-16 154 1" stroke="#91c5b8" strokeWidth="3" opacity=".65" />
      </svg>
    );
  }
  if (level.landmark === 'lake') {
    return (
      <svg viewBox="0 0 640 390" role="img" aria-label="Illustration of Lake Okoboji">
        <defs>
          <linearGradient id="lakeSky" x2="0" y2="1">
            <stop stopColor="#f6c880" />
            <stop offset=".68" stopColor="#eff0d6" />
          </linearGradient>
          <linearGradient id="lakeWater" x2="0" y2="1">
            <stop stopColor="#58a8b2" />
            <stop offset="1" stopColor="#276879" />
          </linearGradient>
        </defs>
        <rect width="640" height="390" fill="url(#lakeSky)" />
        <circle cx="502" cy="82" r="45" fill="#f3bd55" />
        <path d="M0 192q125-25 250 0t250 0 200 0v198H0z" fill="url(#lakeWater)" />
        <path d="M0 195q110-15 210 0t220 0 210 0" fill="none" stroke="#e5d49b" strokeWidth="5" />
        <path d="M0 318q150-24 304 0t336-7v79H0z" fill="#d9be85" />
        <path d="M300 202h180v10H300z" fill="#554a3b" />
        <path d="M320 209v60m64-60v60m64-60v60" stroke="#655344" strokeWidth="7" />
        <path d="M330 260q46-14 102 0l-14 24h-74z" fill="#faf2d9" />
        <path d="M375 119v138" stroke="#5b5146" strokeWidth="5" />
        <path d="M370 128l-55 94h55zM380 143l47 79h-47z" fill="#fbf4df" />
        <path d="M100 312q24-45 47 0 25-63 49 0 25-50 50 0m285 0q25-52 48 0 24-62 48 0 25-45 48 0" fill="#647d53" />
        <path d="M45 245q60-15 116 0m250 22q60-14 118 1m-305 24q52-12 103 1" fill="none" stroke="#a6d9cd" strokeWidth="4" opacity=".7" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 640 390" role="img" aria-label="Illustration of an Iowa goldfinch above a cornfield">
      <defs>
        <linearGradient id="birdSky" x2="0" y2="1">
          <stop stopColor="#9ccad1" />
          <stop offset="1" stopColor="#f4e2af" />
        </linearGradient>
      </defs>
      <rect width="640" height="390" fill="url(#birdSky)" />
      <circle cx="108" cy="82" r="35" fill="#f3c15d" />
      <path d="M0 280q120-70 240 0t240 0 240 0v110H0z" fill="#55794d" />
      <path d="M0 330q150-60 290 0t350-7v67H0z" fill="#344e3a" />
      <g stroke="#82934d" strokeWidth="11" strokeLinecap="round">
        <path d="M58 386l-15-137m45 137 2-183m63 183-16-148m415 148 7-174m55 174-15-151m-70 151 3-190" />
      </g>
      <g fill="#e0b748">
        <path d="M35 253q12-25 24 0m-5-26q10-21 20 0m35 4q12-25 24 0m-6-25q11-20 21 0m398 34q12-25 24 0m-8-26q10-20 20 0m43 21q12-24 24 0m-7-26q10-20 20 0" />
      </g>
      <path d="M250 214q30-65 107-50 45 9 50 51-6 39-66 44-60 8-91-22z" fill="#e8bd45" />
      <path d="M291 190q34 20 73 38-42 30-88 18 23-21 15-56z" fill="#26353a" />
      <path d="M361 170q22-38 55-22 20 12 4 41l-20 20z" fill="#e6bf49" />
      <path d="M402 167l37 9-35 11z" fill="#d65e42" />
      <circle cx="391" cy="165" r="4" fill="#26353a" />
      <path d="M273 249l-15 29m48-17-1 24" stroke="#78583c" strokeWidth="5" strokeLinecap="round" />
      <path d="M217 254q-27-4-42 12 31 7 52-1" fill="#29373a" />
      <path d="M155 307q87-15 157 0m125 22q87-15 150 0" stroke="#c6a657" strokeWidth="3" opacity=".65" />
    </svg>
  );
}

