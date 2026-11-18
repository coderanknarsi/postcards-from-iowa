# Deploying the Private Admin Console to Vercel

The **Postcards from Iowa Operations Console** builds from this repository into a standalone static bundle (`dist-admin`) completely isolated from the mobile player bundle (`dist`).

- **Player build (Android / Capacitor / Web game):** `npm run build` → `dist/` (contains **zero** admin UI, studio modals, or privileged service modules, enforced automatically by `npm run admin:verify`).
- **Admin Console build (Vercel):** `npm run build:admin` → `dist-admin/` (configured automatically via [`../vercel.json`](../vercel.json)).

---

## 1. Push Codebase to a Private GitHub Repository

From the project folder (`Iowa Colony Flow`), initialize Git and push to a new **Private** GitHub repository:

```powershell
git init -b main
git add .
git commit -m "Initial commit: Postcards from Iowa + Vercel Operations Console"
git remote add origin https://github.com/<your-github-username>/postcards-from-iowa.git
git push -u origin main
```

Every push and pull request automatically runs [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) (`build`, `build:admin`, `levels:verify`, `xp:verify`, `sponsors:verify`, and `admin:verify`).

---

## 2. Provision Staging & Production Supabase Backends

Follow [`../supabase/README.md`](../supabase/README.md) to set up:
1. **Staging Supabase project** (for Vercel Preview branches)
2. **Production Supabase project** (for Vercel Production + mobile Play Store builds)

On each project:
- Run [`../supabase/schema.sql`](../supabase/schema.sql) and [`../supabase/seed-level-meta.sql`](../supabase/seed-level-meta.sql) in the SQL Editor.
- Disable public Email sign-ups, enable **Anonymous Sign-Ins** (for players), and enable **TOTP App Authenticator MFA** (required by `public.is_admin()` `aal2` policy).
- Create your owner account under **Authentication → Users → Add user**, then allowlist its UUID:
  ```sql
  insert into public.admins (user_id, label)
  select id, 'Owner' from auth.users where email = 'you@example.com'
  on conflict (user_id) do nothing;
  ```

---

## 3. Import the Private Repository into Vercel

1. Sign in to <https://vercel.com> → **Add New… → Project** → Import your private `postcards-from-iowa` GitHub repository.
2. Vercel automatically reads [`../vercel.json`](../vercel.json):
   - **Build Command:** `npm run build:admin`
   - **Output Directory:** `dist-admin`
   - **Security Headers:** `X-Robots-Tag: noindex, nofollow, noarchive`, `Cache-Control: no-store, max-age=0`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and strict `Content-Security-Policy`.
3. Under **Environment Variables**, configure separate Staging vs Production values (never add `SUPABASE_SERVICE_ROLE_KEY`):

| Variable | Vercel Environment | Value |
|---|---|---|
| `VITE_SUPABASE_URL` | **Preview** | `https://<staging-project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | **Preview** | `<staging anon public key>` |
| `VITE_ADMIN_ENV` | **Preview** | `staging` |
| `VITE_SUPABASE_URL` | **Production** | `https://<prod-project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | **Production** | `<prod anon public key>` |
| `VITE_ADMIN_ENV` | **Production** | `production` |

4. Click **Deploy**.

---

## 4. Private Domain, Deployment Protection & First MFA Sign-In

1. **Custom Admin Subdomain (Recommended):** In Vercel → **Project Settings → Domains**, attach a non-obvious subdomain such as `ops.<yourdomain>.com`.
2. **Deployment Protection:** Keep **Vercel Authentication** enabled on Preview deployments under **Project Settings → Deployment Protection** so branch preview URLs require your Vercel login before even reaching the Supabase login screen.
3. **Supabase Auth Allowed URLs:** Add your Vercel domain (`https://ops.<yourdomain>.com`) as **Site URL** in Production Supabase (**Authentication → URL Configuration**), and your `*.vercel.app` preview URL pattern in Staging Supabase.
4. **Enroll TOTP MFA (`aal2`):**
   - Visit your deployed Admin Console URL and sign in with your owner email + password.
   - Scan the TOTP QR code with your authenticator app and enter the 6-digit code.
   - Confirm the top header displays **`PRODUCTION`** (or **`STAGING`**) and **`MFA Verified (aal2)`**.

---

## 5. Operations & Emergency Runbook

- **Routine Operations:**
  - **Photos & Daily:** Review pending neighbor submissions, tune quantization, click **Playtest** to test in the zero-side-effect puzzle engine, optionally attach a cleared sponsor, and schedule onto an upcoming Daily Puzzle date.
  - **Prizes & Standings:** Verify top candidates' deterministic replay logs (**Verify Replays**), close due Central Time periods, approve winner notifications, review `18+` Iowa shipping claims (kept in memory only, never persisted to browser storage), and mark prizes shipped.
  - **Sponsors & Flights:** Complete the 3-gate compliance checklist (`active`, `brand_permission_granted`, `agreement_signed_on`), upload PNG/WebP logos (`<= 128 KB`, no SVG), check placement exclusivity conflicts, and preview all 5 lockup surfaces without incrementing player analytics.
  - **Neighbor Perks:** Paste single-use coupon batches (duplicates and malformed codes are flagged before upload) and reconcile redeemed POS codes.
  - **Sponsor Reports:** Export CSV or print/save 1-page PDF Proof-of-Performance reports (`Ctrl+P` / **Print / Save 1-Page PDF**), transparently reporting **Summed Daily Reach**.
  - **Activity Log:** Inspect the append-only, non-PII `admin_audit_log` trail.
- **Instant Frontend Rollback:** In Vercel → **Deployments**, click `⋯` next to the previous green deployment → **Instant Rollback**.
- **Emergency Access Revocation:** To immediately revoke admin privileges for an account even if it holds an active JWT, run in Supabase SQL Editor:
  ```sql
  delete from public.admins where user_id = '<uuid>';
  ```
  Every RLS policy and admin RPC checks `public.is_admin()` live on each request, cutting off access immediately.
