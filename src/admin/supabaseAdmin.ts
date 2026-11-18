import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { STORAGE_PREFIX } from '../brand';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

export const adminSupabaseConfigured = Boolean(url && key);

export type AdminEnvKind = 'production' | 'staging' | 'local-supabase' | 'unconfigured';

export function getAdminEnvKind(): AdminEnvKind {
  if (!adminSupabaseConfigured) return 'unconfigured';
  const explicit = (import.meta.env.VITE_ADMIN_ENV ?? import.meta.env.VITE_APP_ENV)?.trim().toLowerCase();
  const vercelEnv = import.meta.env.VITE_VERCEL_ENV?.trim().toLowerCase();
  if (explicit === 'production' || vercelEnv === 'production') return 'production';
  if (explicit === 'staging' || explicit === 'preview' || vercelEnv === 'preview') return 'staging';
  return 'local-supabase';
}

export function getAdminEnvLabel(): 'production' | 'staging' | 'local' {
  const kind = getAdminEnvKind();
  if (kind === 'production') return 'production';
  if (kind === 'staging') return 'staging';
  return 'local';
}

const SANDBOX_SESSION_KEY = `${STORAGE_PREFIX}:admin-dev-sandbox`;

export function canUseAdminDevSandbox(): boolean {
  return Boolean(import.meta.env.DEV);
}

export function isAdminDevSandboxActive(): boolean {
  if (!canUseAdminDevSandbox()) return false;
  if (import.meta.env.VITE_ADMIN_DEV_SANDBOX?.trim() === 'true') return true;
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(SANDBOX_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAdminDevSandboxActive(active: boolean): void {
  if (!canUseAdminDevSandbox()) return;
  try {
    if (active) sessionStorage.setItem(SANDBOX_SESSION_KEY, '1');
    else sessionStorage.removeItem(SANDBOX_SESSION_KEY);
  } catch {
    // Ignore restricted sessionStorage environments.
  }
}

let adminClient: SupabaseClient | null = null;

/**
 * Isolated Supabase client exclusively for the Admin Console.
 * Uses a separate auth storageKey (`:admin-auth`) so admin email + TOTP MFA
 * sessions never collide with or overwrite anonymous player sessions on localhost.
 */
export function getAdminSupabase(): SupabaseClient {
  if (!adminClient) {
    if (!url || !key) {
      throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
    }
    adminClient = createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: `${STORAGE_PREFIX}:admin-auth`,
      },
    });
  }
  return adminClient;
}
