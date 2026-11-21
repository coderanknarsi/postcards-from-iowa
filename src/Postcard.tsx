import { useState } from 'react';
import type { Level } from './game';
import { PostcardArt } from './PostcardArt';
import photoCredits from './photo-credits.json';

export const CREDITS = photoCredits as Record<string, { credit: string; source: string; license: string }>;

export const photoUrl = (level: Level) => {
  if (!level.photo) return null;
  // Player submissions under review use data:/blob: URLs; published photos live in public/.
  if (/^(data:|blob:|https?:)/.test(level.photo)) return level.photo;
  return `${import.meta.env.BASE_URL}${level.photo}`;
};

// Fallback reveal: the level's own finished pixel picture, so it always matches the level.
export function PixelPostcard({ level }: { level: Level }) {
  const size = level.board.length;
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      preserveAspectRatio="xMidYMid slice"
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Pixel picture of ${level.name}`}
    >
      <rect width={size} height={size} fill="#f8ecd6" />
      {level.board.map((row, r) =>
        row.map((colorId, c) =>
          colorId > 0 ? (
            <rect key={`${r}-${c}`} x={c} y={r} width={1.02} height={1.02} fill={level.palette[colorId]} />
          ) : null,
        ),
      )}
    </svg>
  );
}

export function PostcardPhoto({ level }: { level: Level }) {
  const [failed, setFailed] = useState(false);
  const src = photoUrl(level);
  // Credits for Wikimedia photos are recorded automatically by scripts/commons.mjs.
  const slug = level.photo?.replace(/^postcards\//, '').replace(/\.[a-z]+$/i, '') ?? '';
  const credit = level.photoCredit ?? CREDITS[slug]?.credit;
  if (!src || failed) return level.landmark ? <PostcardArt level={level} /> : <PixelPostcard level={level} />;
  return (
    <>
      <img
        className="postcard-img"
        src={src}
        alt={`Photo of ${level.name}, ${level.location}, Iowa`}
        onError={() => setFailed(true)}
      />
      {credit && <span className="postcard-credit">{credit}</span>}
    </>
  );
}

export function PostmarkStamp({
  town,
  countyNumber,
  sublabel,
}: {
  town: string;
  countyNumber?: number;
  sublabel?: string;
}) {
  const label = (town || 'IOWA').trim();
  const shortTown = label.length > 15 ? `${label.slice(0, 14).trim()}…` : label;
  const bottomLabel = sublabel ?? (countyNumber ? `COUNTY ${countyNumber}/99` : 'POSTCARD');
  return (
    <svg className="postmark-stamp" viewBox="0 0 132 92" aria-hidden="true">
      <g transform="translate(45, 46)">
        <circle r="38" fill="rgba(255, 251, 242, 0.86)" stroke="#c9362b" strokeWidth="2.8" />
        <circle r="32.5" fill="none" stroke="#c9362b" strokeWidth="1.35" strokeDasharray="3.5 2.5" />
        <text y="-12" textAnchor="middle" fill="#b42920" fontSize="8.2" fontWeight="800" letterSpacing="0.9">
          {shortTown.toUpperCase()}
        </text>
        <line x1="-24" y1="-6" x2="24" y2="-6" stroke="#c9362b" strokeWidth="1.25" />
        <text y="5.5" textAnchor="middle" fill="#b42920" fontSize="10.2" fontWeight="900" letterSpacing="1.3">
          IOWA ★ USA
        </text>
        <line x1="-24" y1="11" x2="24" y2="11" stroke="#c9362b" strokeWidth="1.25" />
        <text y="21.5" textAnchor="middle" fill="#b42920" fontSize="7.6" fontWeight="800" letterSpacing="0.8">
          {bottomLabel}
        </text>
      </g>
      <g stroke="#c9362b" strokeWidth="2.1" strokeLinecap="round" fill="none" opacity="0.88">
        <path d="M 86 31 Q 97 27, 108 31 T 128 31" />
        <path d="M 88 44 Q 99 40, 110 44 T 128 44" />
        <path d="M 86 57 Q 97 53, 108 57 T 128 57" />
      </g>
    </svg>
  );
}

