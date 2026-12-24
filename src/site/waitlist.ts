/*
 * Early Access waitlist for postcardsfromthemidwest.com.
 *
 * Inserts into `public.waitlist_signups` (supabase/migrations/20261218000000_waitlist_signups.sql) through the
 * Supabase REST endpoint with the public anon key. RLS allows INSERT only, so we request `return=minimal`
 * (no row is read back). A plain fetch keeps supabase-js out of the public website bundle.
 */

export type WaitlistPlatform = 'ios' | 'android' | 'either';

export type WaitlistResult =
  | { status: 'ok' }
  | { status: 'duplicate' }
  | { status: 'unconfigured' }
  | { status: 'error'; message: string };

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '') ?? '';
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

export const waitlistConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Returns a friendly validation message, or null when the email looks deliverable. */
export function validateEmail(raw: string): string | null {
  const email = normalizeEmail(raw);
  if (!email) return 'Please enter your email so we can let you know.';
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return 'That email doesn’t look quite right — mind checking it?';
  return null;
}

export async function joinWaitlist(rawEmail: string, platform: WaitlistPlatform): Promise<WaitlistResult> {
  if (!waitlistConfigured) return { status: 'unconfigured' };
  const email = normalizeEmail(rawEmail);

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/waitlist_signups`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ email, platform, source: 'website' }),
      signal: controller.signal,
    });

    if (res.ok) return { status: 'ok' };

    const text = await res.text();
    // Postgres unique_violation (23505) surfaces as HTTP 409 from PostgREST.
    if (res.status === 409 || text.includes('23505')) return { status: 'duplicate' };
    return { status: 'error', message: 'We couldn’t save that just now. Please try again in a minute.' };
  } catch {
    return { status: 'error', message: 'The connection hiccuped. Please check your signal and try again.' };
  } finally {
    window.clearTimeout(timer);
  }
}
