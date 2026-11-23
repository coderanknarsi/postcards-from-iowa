import { useEffect, useRef, useState, type ReactNode } from 'react';
import { KeyRound, Lock, LogIn, LogOut, ShieldAlert, ShieldCheck, Wrench } from 'lucide-react';
import { APP_NAME } from '../../brand';
import posthog from '../../posthog';
import {
  beginTotpEnrollment,
  enterAdminDevSandbox,
  inspectAdminSession,
  requestAdminPasswordReset,
  signInAdminWithPassword,
  signOutAdmin,
  subscribeAdminAuthChanges,
  updateAdminPassword,
  verifyTotpFactor,
  type AdminAuthSnapshot,
  type TotpEnrollment,
} from '../services/adminAuth';
import { getAdminEnvKind } from '../supabaseAdmin';

const INITIAL_SNAPSHOT: AdminAuthSnapshot = {
  phase: 'loading',
  user: null,
  session: null,
  email: null,
  verifiedFactorId: null,
  currentLevel: null,
  nextLevel: null,
};

export function AdminAuthGate({
  children,
}: {
  children: (ctx: {
    snapshot: AdminAuthSnapshot;
    email: string;
    isSandbox: boolean;
    refreshAuth: () => Promise<void>;
    signOut: () => Promise<void>;
  }) => ReactNode;
}) {
  const [snapshot, setSnapshot] = useState<AdminAuthSnapshot>(INITIAL_SNAPSHOT);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const enrollInFlightRef = useRef(false);
  const identifiedUserIdRef = useRef<string | null>(null);
  const [forgotMode, setForgotMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);

  const refreshAuth = async (recoveryOverride = false) => {
    try {
      const next = await inspectAdminSession(recoveryOverride);
      setSnapshot(next);
      if (next.phase !== 'mfa-enroll') setEnrollment(null);
    } catch (err) {
      setSnapshot({ ...INITIAL_SNAPSHOT, phase: 'signed-out' });
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Session check failed.' });
    }
  };

  useEffect(() => {
    void refreshAuth();
    const unsubscribe = subscribeAdminAuthChanges((event, next) => {
      setSnapshot(next);
      if (event === 'SIGNED_OUT') {
        setEnrollment(null);
        setTotpCode('');
      }
    });
    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const user = snapshot.user;
    if (!user) {
      if (identifiedUserIdRef.current) {
        posthog.reset();
        identifiedUserIdRef.current = null;
      }
      return;
    }

    if (identifiedUserIdRef.current && identifiedUserIdRef.current !== user.id) {
      posthog.reset();
    }

    if (identifiedUserIdRef.current !== user.id) {
      posthog.identify(user.id, { email: user.email });
      identifiedUserIdRef.current = user.id;
    }
  }, [snapshot.user]);

  // Automatically start QR enrollment when entering mfa-enroll phase if not started yet.
  useEffect(() => {
    if (snapshot.phase !== 'mfa-enroll' || enrollment || enrollInFlightRef.current) return;
    let cancelled = false;
    enrollInFlightRef.current = true;
    setEnrolling(true);
    void beginTotpEnrollment(false)
      .then((payload) => {
        if (!cancelled) setEnrollment(payload);
      })
      .catch((err) => {
        if (!cancelled) {
          setMessage({
            kind: 'error',
            text: err instanceof Error ? err.message : 'Could not start TOTP authenticator setup.',
          });
        }
      })
      .finally(() => {
        enrollInFlightRef.current = false;
        if (!cancelled) setEnrolling(false);
      });
    return () => {
      cancelled = true;
    };
  }, [snapshot.phase, enrollment]);

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await signOutAdmin();
      setEnrollment(null);
      setTotpCode('');
      setMessage(null);
      await refreshAuth();
    } finally {
      setBusy(false);
    }
  };

  if (snapshot.phase === 'ready' || snapshot.phase === 'dev-sandbox') {
    return (
      <>
        {children({
          snapshot,
          email: snapshot.email ?? 'admin',
          isSandbox: snapshot.phase === 'dev-sandbox',
          refreshAuth: () => refreshAuth(),
          signOut: handleSignOut,
        })}
      </>
    );
  }

  const envKind = getAdminEnvKind();

  return (
    <div className="adm-auth-screen">
      <div className="adm-auth-card">
        <div className="adm-auth-brand">
          <span className={`adm-env-pill env-${envKind}`}>{envKind.toUpperCase()}</span>
          <h1>{APP_NAME} Admin Console</h1>
          <p className="adm-muted">
            Private operations console for photos, Daily Puzzles, Pop Cans prizes, and local sponsors.
          </p>
        </div>

        {message && (
          <div className={`adm-callout ${message.kind === 'error' ? 'kind-error' : 'kind-ok'}`} role="alert">
            <p>{message.text}</p>
          </div>
        )}

        {snapshot.phase === 'loading' && <p className="adm-muted">Checking administrator session…</p>}

        {snapshot.phase === 'setup-required' && (
          <div className="adm-setup-box">
            <h3>
              <ShieldAlert size={18} /> Supabase Connection Required
            </h3>
            <p className="adm-muted">
              This deployment does not have <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>{' '}
              configured yet. Release builds never serve mock player, prize, or sponsor data.
            </p>
            <ol className="adm-muted" style={{ paddingLeft: 18 }}>
              <li>Create your staging or production Supabase project and apply <code>supabase/schema.sql</code>.</li>
              <li>
                Enable Email/Password + TOTP MFA in Supabase Auth, and add your user UUID to{' '}
                <code>public.admins</code>.
              </li>
              <li>
                Configure <code>VITE_SUPABASE_URL</code>, <code>VITE_SUPABASE_ANON_KEY</code>, and{' '}
                <code>VITE_ADMIN_ENV</code> in <code>.env.local</code> or Vercel Project Environment Variables.
              </li>
            </ol>
            {import.meta.env.DEV && (
              <div className="adm-callout kind-ok">
                <p>
                  <b>Local Vite Dev Only:</b> Open the offline sandbox to exercise photo quantization, puzzle
                  playtesting, sponsor flights, coupon validation, and proof-of-performance reports locally before
                  connecting Supabase.
                </p>
                <div className="adm-action-bar">
                  <button
                    type="button"
                    className="adm-btn adm-btn-amber"
                    onClick={() => {
                      enterAdminDevSandbox();
                      void refreshAuth();
                    }}
                  >
                    <Wrench size={15} /> Launch Local Dev Sandbox
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {snapshot.phase === 'signed-out' && !forgotMode && (
          <form
            className="adm-stack"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setMessage(null);
              try {
                await signInAdminWithPassword(email, password);
                setPassword('');
                await refreshAuth();
              } catch (err) {
                setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Sign-in failed.' });
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="adm-field">
              <span>Administrator Email</span>
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@postcardsfromthemidwest.com"
              />
            </label>
            <label className="adm-field">
              <span>Password</span>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
              <LogIn size={16} /> {busy ? 'Signing in…' : 'Sign In'}
            </button>
            <div className="adm-action-bar">
              <button
                type="button"
                className="adm-btn adm-btn-ghost adm-btn-sm"
                onClick={() => {
                  setForgotMode(true);
                  setMessage(null);
                }}
              >
                Forgot password?
              </button>
              {import.meta.env.DEV && (
                <button
                  type="button"
                  className="adm-btn adm-btn-ghost adm-btn-sm"
                  onClick={() => {
                    enterAdminDevSandbox();
                    void refreshAuth();
                  }}
                >
                  Use Local Dev Sandbox
                </button>
              )}
            </div>
          </form>
        )}

        {snapshot.phase === 'signed-out' && forgotMode && (
          <form
            className="adm-stack"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setMessage(null);
              try {
                await requestAdminPasswordReset(email);
                setMessage({
                  kind: 'info',
                  text: 'If that email belongs to an account, a password recovery link has been sent.',
                });
              } catch (err) {
                setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Could not send reset email.' });
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="adm-field">
              <span>Administrator Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@postcardsfromthemidwest.com"
              />
            </label>
            <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
              <KeyRound size={16} /> {busy ? 'Sending…' : 'Send Password Recovery Link'}
            </button>
            <button
              type="button"
              className="adm-btn adm-btn-ghost adm-btn-sm"
              onClick={() => {
                setForgotMode(false);
                setMessage(null);
              }}
            >
              Back to Sign In
            </button>
          </form>
        )}

        {snapshot.phase === 'password-recovery' && (
          <form
            className="adm-stack"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setMessage(null);
              try {
                await updateAdminPassword(newPassword);
                setNewPassword('');
                setMessage({ kind: 'info', text: 'Password updated. Complete MFA verification if prompted.' });
                await refreshAuth(false);
              } catch (err) {
                setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Password update failed.' });
              } finally {
                setBusy(false);
              }
            }}
          >
            <h3>Set a New Administrator Password</h3>
            <label className="adm-field">
              <span>New Password (minimum 10 characters)</span>
              <input
                type="password"
                minLength={10}
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </label>
            <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
              <Lock size={16} /> {busy ? 'Updating…' : 'Save New Password'}
            </button>
          </form>
        )}

        {snapshot.phase === 'not-authorized' && (
          <div className="adm-setup-box">
            <h3>
              <ShieldAlert size={18} /> Account Not Authorized
            </h3>
            <p className="adm-muted">
              Signed in as <b>{snapshot.email ?? snapshot.user?.id}</b>, which is not listed in{' '}
              <code>public.admins</code>. All database policies deny access to non-allowlisted accounts.
            </p>
            {snapshot.user?.id && (
              <pre className="adm-code-block">{`insert into public.admins (user_id, label)\nvalues ('${snapshot.user.id}', 'Owner');`}</pre>
            )}
            <button type="button" className="adm-btn adm-btn-ghost" onClick={() => void handleSignOut()} disabled={busy}>
              <LogOut size={15} /> Sign Out
            </button>
          </div>
        )}

        {snapshot.phase === 'mfa-enroll' && (
          <form
            className="adm-stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!enrollment) return;
              setBusy(true);
              setMessage(null);
              try {
                await verifyTotpFactor(enrollment.factorId, totpCode);
                setTotpCode('');
                await refreshAuth();
              } catch (err) {
                setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Invalid 6-digit code.' });
              } finally {
                setBusy(false);
              }
            }}
          >
            <h3>
              <ShieldCheck size={18} /> Enroll Authenticator App (Required)
            </h3>
            <p className="adm-muted">
              Admin database policies require two-factor authentication (<code>aal2</code>). Scan this QR code in
              1Password, Google Authenticator, or Apple Passwords, then enter the 6-digit code.
            </p>
            {enrollment ? (
              <div>
                <div className="adm-auth-qr">
                  <img
                    src={
                      enrollment.qrCode.startsWith('data:')
                        ? enrollment.qrCode
                        : `data:image/svg+xml;utf-8,${encodeURIComponent(enrollment.qrCode)}`
                    }
                    alt="TOTP QR Code"
                  />
                </div>
                <code className="adm-code-block">Manual secret: {enrollment.secret}</code>
              </div>
            ) : (
              <p className="adm-muted">Generating TOTP secret…</p>
            )}
            <label className="adm-field">
              <span>6-Digit Authenticator Code</span>
              <input
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoComplete="one-time-code"
                required
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
              />
            </label>
            <div className="adm-action-bar">
              <button type="submit" className="adm-btn adm-btn-primary" disabled={busy || enrolling || !enrollment}>
                <ShieldCheck size={16} /> {busy ? 'Verifying…' : 'Verify & Unlock Console'}
              </button>
              <button
                type="button"
                className="adm-btn adm-btn-ghost"
                disabled={busy || enrolling}
                onClick={async () => {
                  setEnrolling(true);
                  setMessage(null);
                  setTotpCode('');
                  try {
                    const fresh = await beginTotpEnrollment(true);
                    setEnrollment(fresh);
                  } catch (err) {
                    setMessage({
                      kind: 'error',
                      text: err instanceof Error ? err.message : 'Could not generate a new QR code.',
                    });
                  } finally {
                    setEnrolling(false);
                  }
                }}
              >
                New QR Code
              </button>
              <button type="button" className="adm-btn adm-btn-ghost" onClick={() => void handleSignOut()} disabled={busy || enrolling}>
                Sign Out
              </button>
            </div>
          </form>
        )}

        {snapshot.phase === 'mfa-challenge' && (
          <form
            className="adm-stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!snapshot.verifiedFactorId) return;
              setBusy(true);
              setMessage(null);
              try {
                await verifyTotpFactor(snapshot.verifiedFactorId, totpCode);
                setTotpCode('');
                await refreshAuth();
              } catch (err) {
                setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Invalid 6-digit code.' });
              } finally {
                setBusy(false);
              }
            }}
          >
            <h3>
              <ShieldCheck size={18} /> Two-Factor Verification
            </h3>
            <p className="adm-muted">
              Signed in as <b>{snapshot.email}</b>. Enter the 6-digit code from your authenticator app to elevate to{' '}
              <code>aal2</code>.
            </p>
            <label className="adm-field">
              <span>6-Digit Authenticator Code</span>
              <input
                autoFocus
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoComplete="one-time-code"
                required
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
              />
            </label>
            <div className="adm-action-bar">
              <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
                <ShieldCheck size={16} /> {busy ? 'Verifying…' : 'Verify Code'}
              </button>
              <button type="button" className="adm-btn adm-btn-ghost" onClick={() => void handleSignOut()} disabled={busy}>
                Sign Out
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
