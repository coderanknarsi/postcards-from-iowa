/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL, e.g. https://abcd1234.supabase.co (see supabase/README.md). */
  readonly VITE_SUPABASE_URL?: string;
  /** Supabase anon (public) key. Safe to ship: row-level security limits what it can do. */
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** Optional deployment label shown in the admin console header ('development' | 'staging' | 'production'). */
  readonly VITE_APP_ENV?: string;
  /** Optional Vercel environment injected on Vercel builds ('production' | 'preview' | 'development'). */
  readonly VITE_VERCEL_ENV?: string;
  /** Explicit dev-only flag ('true') allowing local offline sandbox mode in dev:admin when Supabase is unset. */
  readonly VITE_ADMIN_DEV_SANDBOX?: string;
}
