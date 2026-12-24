import { useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { CONTACT_EMAIL, WAITLIST_INPUT_ID } from './SiteChrome';
import { joinWaitlist, validateEmail, waitlistConfigured, type WaitlistPlatform } from './waitlist';

const PLATFORM_OPTIONS: ReadonlyArray<{ value: WaitlistPlatform; label: string }> = [
  { value: 'ios', label: 'iPhone' },
  { value: 'android', label: 'Android' },
  { value: 'either', label: 'Either' },
];

type FormState = 'idle' | 'submitting' | 'done';

export function WaitlistForm() {
  const [email, setEmail] = useState('');
  const [platform, setPlatform] = useState<WaitlistPlatform>('either');
  const [state, setState] = useState<FormState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [alreadyListed, setAlreadyListed] = useState(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (state === 'submitting') return;
    const problem = validateEmail(email);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setState('submitting');
    const result = await joinWaitlist(email, platform);
    if (result.status === 'ok' || result.status === 'duplicate') {
      setAlreadyListed(result.status === 'duplicate');
      setState('done');
      return;
    }
    setState('idle');
    setError(
      result.status === 'unconfigured'
        ? `The waitlist isn’t connected on this preview yet. Please email ${CONTACT_EMAIL} and we’ll add you by hand.`
        : result.message,
    );
  };

  if (state === 'done') {
    return (
      <div className="site-waitlist-done" role="status" aria-live="polite">
        <CheckCircle2 size={26} aria-hidden="true" />
        <div>
          <strong>{alreadyListed ? 'You’re already on the list, neighbor!' : 'You’re on the list, neighbor!'}</strong>
          <p>We’ll send one note when Iowa Edition goes live.</p>
        </div>
      </div>
    );
  }

  const errorId = `${WAITLIST_INPUT_ID}-error`;
  return (
    <form className="site-waitlist-form" onSubmit={onSubmit} noValidate>
      <label className="site-waitlist-label" htmlFor={WAITLIST_INPUT_ID}>
        Email address
      </label>
      <div className="site-waitlist-row">
        <input
          id={WAITLIST_INPUT_ID}
          className="site-waitlist-input"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          maxLength={254}
          onChange={(e) => {
            setEmail(e.target.value);
            if (error) setError(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          disabled={state === 'submitting'}
          required
        />
        <button type="submit" className="site-btn site-btn-primary site-waitlist-submit" disabled={state === 'submitting'}>
          {state === 'submitting' ? (
            <>
              <Loader2 size={18} className="site-spin" aria-hidden="true" /> Saving…
            </>
          ) : (
            'Notify Me at Launch'
          )}
        </button>
      </div>

      <fieldset className="site-waitlist-platforms">
        <legend>I play on (optional)</legend>
        {PLATFORM_OPTIONS.map((option) => (
          <label key={option.value} className={`site-platform-pill ${platform === option.value ? 'is-on' : ''}`}>
            <input
              type="radio"
              name="waitlist-platform"
              value={option.value}
              checked={platform === option.value}
              onChange={() => setPlatform(option.value)}
              disabled={state === 'submitting'}
            />
            {option.label}
          </label>
        ))}
      </fieldset>

      {error ? (
        <p id={errorId} className="site-waitlist-error" role="alert">
          {error}
        </p>
      ) : (
        <p className="site-waitlist-note">
          One email at launch. No spam, never sold.{!waitlistConfigured && import.meta.env.DEV ? ' (Local preview: waitlist not connected.)' : ''}
        </p>
      )}
    </form>
  );
}
