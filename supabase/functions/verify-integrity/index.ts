/*
 * Supabase Edge Function: verify-integrity
 *
 * Verifies an Android Google Play Integrity token on Prize Board enrollment and prize claim.
 * Requires GOOGLE_PLAY_SERVICE_ACCOUNT_TOKEN (or OAuth bearer token) and checks package name
 * `com.postcardsfromthemidwest.game`, PLAY_RECOGNIZED app verdict, and MEETS_DEVICE_INTEGRITY.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

const PACKAGE_NAME = 'com.postcardsfromthemidwest.game';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = (Deno.env.get('SB_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY'))!;
  const serviceKey = (Deno.env.get('SB_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'))!;
  const googleAccessToken = Deno.env.get('GOOGLE_PLAY_INTEGRITY_ACCESS_TOKEN');

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: authData } = await userClient.auth.getUser();
  if (!authData.user) return jsonResponse({ error: 'Unauthorized' }, 401);

  const body = (await req.json().catch(() => ({}))) as { integrityToken?: string; requestHash?: string };
  const admin = createClient(supabaseUrl, serviceKey);
  const { data: cfg } = await admin.from('xp_config').select('require_play_integrity').eq('id', 1).maybeSingle();

  if (!cfg?.require_play_integrity && (!body.integrityToken || body.integrityToken.startsWith('dev-'))) {
    return jsonResponse({ verified: true, mode: 'dev-bypass' });
  }
  if (!body.integrityToken || !googleAccessToken) {
    return jsonResponse({ error: 'Play Integrity verification unavailable.' }, 400);
  }

  const decodeRes = await fetch(
    `https://playintegrity.googleapis.com/v1/${PACKAGE_NAME}:decodeIntegrityToken`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${googleAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ integrity_token: body.integrityToken }),
    },
  );
  if (!decodeRes.ok) return jsonResponse({ error: 'Play Integrity decode failed.' }, 403);

  const decoded = (await decodeRes.json()) as {
    tokenPayloadExternal?: {
      requestDetails?: { requestPackageName?: string; requestHash?: string };
      appIntegrity?: { appRecognitionVerdict?: string };
      deviceIntegrity?: { deviceRecognitionVerdict?: string[] };
    };
  };
  const payload = decoded.tokenPayloadExternal;
  const pkgOk = payload?.requestDetails?.requestPackageName === PACKAGE_NAME;
  const hashOk = !body.requestHash || payload?.requestDetails?.requestHash === body.requestHash;
  const appOk = payload?.appIntegrity?.appRecognitionVerdict === 'PLAY_RECOGNIZED';
  const deviceOk = (payload?.deviceIntegrity?.deviceRecognitionVerdict ?? []).includes('MEETS_DEVICE_INTEGRITY');

  if (!pkgOk || !hashOk || !appOk || !deviceOk) {
    await admin.from('anomaly_flags').insert({
      player_id: authData.user.id,
      severity: 'high',
      kind: 'play_integrity',
      detail: `Integrity verdict failed (app=${payload?.appIntegrity?.appRecognitionVerdict ?? 'none'})`,
    });
    return jsonResponse({ error: 'Play Store device check did not pass.' }, 403);
  }

  await admin.from('players').update({ integrity_verified: true }).eq('id', authData.user.id);
  return jsonResponse({ verified: true, mode: 'play-integrity' });
});
