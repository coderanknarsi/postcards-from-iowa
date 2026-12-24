/** Drop the recorded clip at `admin/public/media/gameplay-preview.mp4` (served as /media/gameplay-preview.mp4). */
export const GAMEPLAY_VIDEO_SRC = '/media/gameplay-preview.mp4';
export const GAMEPLAY_POSTER_SRC = '/site/gameplay-poster.jpg';

/**
 * Phone-framed, muted, looping gameplay preview.
 * Featured in the homepage hero above the fold so visitors immediately see the core puzzle loop.
 */
export function GameplayPreview({ variant = 'panel' }: { variant?: 'hero' | 'panel' }) {
  const isHero = variant === 'hero';
  return (
    <figure className={`site-phone${isHero ? ' is-hero' : ''}`}>
      <div className="site-phone-frame">
        <span className="site-phone-notch" aria-hidden="true" />
        <div
          className="site-phone-screen"
          style={{ backgroundImage: `url(${GAMEPLAY_POSTER_SRC})` }}
        >
          <video
            autoPlay
            loop
            muted
            playsInline
            preload={isHero ? 'auto' : 'metadata'}
            poster={GAMEPLAY_POSTER_SRC}
            width={540}
            height={996}
            aria-label="Gameplay preview: raccoons carrying colored cubes off the Queen II mosaic puzzle board into their picnic basket and revealing the real Okoboji postcard"
          >
            <source src={GAMEPLAY_VIDEO_SRC} type="video/mp4" />
          </video>
        </div>
      </div>
      <figcaption>Real Level 75 gameplay · Queen II, Dickinson County</figcaption>
    </figure>
  );
}
