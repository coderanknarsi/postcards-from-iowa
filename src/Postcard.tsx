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

