import type { Session, User } from '@supabase/supabase-js';
import { APP_NAME, STORAGE_PREFIX } from '../../brand';
import {
  adminSupabaseConfigured,
  canUseAdminDevSandbox,
  getAdminSupabase,
  isAdminDevSandboxActive,
  setAdminDevSandboxActive,
} from '../supabaseAdmin';

export type AdminAuthPhase =
  | 'loading'
  | 'setup-required'
  | 'dev-sandbox'
  | 'signed-out'
  | 'password-recovery'
  | 'not-authorized'
  | 'mfa-enroll'
  | 'mfa-challenge'
  | 'ready';

export interface TotpEnrollment {
  factorId: string;
  qrCode: string;
  secret: string;
  uri: string;
}

export interface AdminAuthSnapshot {
  phase: AdminAuthPhase;
  user: User | null;
  session: Session | null;
  email: string | null;
  verifiedFactorId: string | null;
  currentLevel: string | null;
  nextLevel: string | null;
  error?: string;
}

/**
 * Evaluates the current Supabase session, `public.is_admin_member()` allowlist membership,
 * and Authenticator Assurance Level (`aal2` required for all `public.is_admin()` writes).
 */
export async function inspectAdminSession(recoveryOverride = false): Promise<AdminAuthSnapshot> {
  if (isAdminDevSandboxActive()) {
    return {
      phase: 'dev-sandbox',
      user: null,
      session: null,
      email: 'sandbox@localhost',
      verifiedFactorId: null,
      currentLevel: 'sandbox',
      nextLevel: 'sandbox',
    };
  }

  if (!adminSupabaseConfigured) {
    return {
      phase: 'setup-required',
      user: null,
      session: null,
      email: null,
      verifiedFactorId: null,
      currentLevel: null,
      nextLevel: null,
    };
  }

  const sb = getAdminSupabase();
  const { data: sessionRes, error: sessionErr } = await sb.auth.getSession();
  if (sessionErr || !sessionRes.session) {
    return {
      phase: 'signed-out',
      user: null,
      session: null,
      email: null,
      verifiedFactorId: null,
      currentLevel: null,
      nextLevel: null,
      error: sessionErr?.message,
    };
  }

  const session = sessionRes.session;
  const user = session.user;
  if (recoveryOverride) {
    return {
      phase: 'password-recovery',
      user,
      session,
      email: user.email ?? null,
      verifiedFactorId: null,
      currentLevel: null,
      nextLevel: null,
    };
  }

  // Verify membership in public.admins (`aal1`-safe RPC so MFA enrollment can happen for allowlisted admins only).
  const { data: memberOk, error: memberErr } = await sb.rpc('is_admin_member');
  if (memberErr) {
    return {
      phase: 'not-authorized',
      user,
      session,
      email: user.email ?? null,
      verifiedFactorId: null,
      currentLevel: null,
      nextLevel: null,
      error: `Admin membership check failed: ${memberErr.message}. Run supabase/schema.sql first.`,
    };
  }
  if (!memberOk) {
    return {
      phase: 'not-authorized',
      user,
      session,
      email: user.email ?? null,
      verifiedFactorId: null,
      currentLevel: null,
      nextLevel: null,
      error: `Account ${user.email ?? user.id} is not in public.admins.`,
    };
  }

  const { data: aal, error: aalErr } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalErr) {
    return {
      phase: 'signed-out',
      user,
      session,
      email: user.email ?? null,
      verifiedFactorId: null,
      currentLevel: null,
      nextLevel: null,
      error: aalErr.message,
    };
  }

  const { data: factors } = await sb.auth.mfa.listFactors();
  const verifiedTotp = factors?.totp?.find((f) => f.status === 'verified') ?? null;

  if (aal.currentLevel === 'aal2') {
    return {
      phase: 'ready',
      user,
      session,
      email: user.email ?? null,
      verifiedFactorId: verifiedTotp?.id ?? null,
      currentLevel: aal.currentLevel,
      nextLevel: aal.nextLevel,
    };
  }

  if (verifiedTotp) {
    return {
      phase: 'mfa-challenge',
      user,
      session,
      email: user.email ?? null,
      verifiedFactorId: verifiedTotp.id,
      currentLevel: aal.currentLevel,
      nextLevel: aal.nextLevel,
    };
  }

  return {
    phase: 'mfa-enroll',
    user,
    session,
    email: user.email ?? null,
    verifiedFactorId: null,
    currentLevel: aal.currentLevel,
    nextLevel: aal.nextLevel,
  };
}

export async function signInAdminWithPassword(email: string, password: string): Promise<void> {
  const sb = getAdminSupabase();
  const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(error.message);
}

export async function requestAdminPasswordReset(email: string): Promise<void> {
  const sb = getAdminSupabase();
  const redirectTo = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : undefined;
  const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo });
  if (error) throw new Error(error.message);
}

export async function updateAdminPassword(newPassword: string): Promise<void> {
  if (newPassword.length < 10) {
    throw new Error('Admin password must be at least 10 characters.');
  }
  const sb = getAdminSupabase();
  const { error } = await sb.auth.updateUser({ password: newPassword });
  if (error) throw new Error(error.message);
}

const PENDING_TOTP_STORAGE_KEY = `${STORAGE_PREFIX}:admin-pending-totp`;

interface StoredPendingTotp extends TotpEnrollment {
  userId: string;
}

function readPendingTotp(userId: string): TotpEnrollment | null {
  try {
    const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(PENDING_TOTP_STORAGE_KEY) : null;
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPendingTotp>;
    if (
      parsed.userId === userId &&
      typeof parsed.factorId === 'string' &&
      typeof parsed.qrCode === 'string' &&
      typeof parsed.secret === 'string' &&
      typeof parsed.uri === 'string'
    ) {
      return {
        factorId: parsed.factorId,
        qrCode: parsed.qrCode,
        secret: parsed.secret,
        uri: parsed.uri,
      };
    }
  } catch {
    // Ignore restricted sessionStorage environments.
  }
  return null;
}

function writePendingTotp(userId: string, enrollment: TotpEnrollment): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const payload: StoredPendingTotp = { userId, ...enrollment };
    sessionStorage.setItem(PENDING_TOTP_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore restricted sessionStorage environments.
  }
}

export function clearPendingTotp(): void {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(PENDING_TOTP_STORAGE_KEY);
  } catch {
    // Ignore restricted sessionStorage environments.
  }
}

function normalizeQrDataUrl(qrCode: string): string {
  const rawPrefix = 'data:image/svg+xml;utf-8,';
  if (qrCode.startsWith(rawPrefix) && qrCode.slice(rawPrefix.length).trimStart().startsWith('<')) {
    return `${rawPrefix}${encodeURIComponent(qrCode.slice(rawPrefix.length))}`;
  }
  return qrCode;
}

export async function beginTotpEnrollment(forceReset = false): Promise<TotpEnrollment> {
  const sb = getAdminSupabase();
  const { data: userRes } = await sb.auth.getUser();
  const userId = userRes.user?.id ?? '';
  const { data: existing } = await sb.auth.mfa.listFactors();

  // Reuse an active pending enrollment across page refreshes / app-switches so scanning
  // the QR code on a phone and returning to the browser never invalidates the factor.
  if (!forceReset && userId) {
    const cached = readPendingTotp(userId);
    if (cached) {
      const stillPending = (existing?.all ?? []).some(
        (f) => f.id === cached.factorId && f.factor_type === 'totp' && f.status === 'unverified',
      );
      if (stillPending) return cached;
    }
  }

  // Clean up any stale unverified TOTP factors before enrolling a fresh QR code.
  for (const factor of existing?.all ?? []) {
    if (factor.factor_type === 'totp' && factor.status === 'unverified') {
      await sb.auth.mfa.unenroll({ factorId: factor.id });
    }
  }
  const { data, error } = await sb.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: `${APP_NAME} Admin`,
  });
  if (error || !data) throw new Error(error?.message ?? 'Could not start TOTP MFA enrollment.');
  const enrollment: TotpEnrollment = {
    factorId: data.id,
    qrCode: normalizeQrDataUrl(data.totp.qr_code),
    secret: data.totp.secret,
    uri: data.totp.uri,
  };
  if (userId) writePendingTotp(userId, enrollment);
  return enrollment;
}

export async function verifyTotpFactor(factorId: string, code: string): Promise<void> {
  const digits = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(digits)) {
    throw new Error('Enter the 6-digit code from your authenticator app.');
  }
  const sb = getAdminSupabase();
  const { data: challenge, error: challengeErr } = await sb.auth.mfa.challenge({ factorId });
  if (challengeErr || !challenge) throw new Error(challengeErr?.message ?? 'Could not create MFA challenge.');
  const { error: verifyErr } = await sb.auth.mfa.verify({
    factorId,
    challengeId: challenge.id,
    code: digits,
  });
  if (verifyErr) throw new Error(verifyErr.message);
  clearPendingTotp();
}

export async function signOutAdmin(): Promise<void> {
  clearPendingTotp();
  if (isAdminDevSandboxActive()) {
    setAdminDevSandboxActive(false);
    return;
  }
  if (!adminSupabaseConfigured) return;
  const sb = getAdminSupabase();
  await sb.auth.signOut();
}

export function enterAdminDevSandbox(): void {
  if (!canUseAdminDevSandbox()) {
    throw new Error('Local Dev Sandbox is disabled outside local Vite dev mode.');
  }
  setAdminDevSandboxActive(true);
}

export function subscribeAdminAuthChanges(
  onChange: (event: string, snapshot: AdminAuthSnapshot) => void,
): () => void {
  if (!adminSupabaseConfigured) return () => undefined;
  const sb = getAdminSupabase();
  const { data } = sb.auth.onAuthStateChange((event) => {
    void inspectAdminSession(event === 'PASSWORD_RECOVERY').then((next) => {
      onChange(event, next);
    });
  });
  return () => {
    data.subscription.unsubscribe();
  };
}
