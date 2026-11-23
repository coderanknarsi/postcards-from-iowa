/*
 * Supabase Edge Function: admob-ssv
 *
 * Google AdMob Server-Side Verification (SSV) callback endpoint for rewarded ads.
 * Configure this URL in the AdMob console on your Rewarded Ad Unit, and pass the player's
 * auth uid in `userId` and a random `adNonce` in `customData` when calling showRewardVideoAd().
 * Rewarded ads never award Pop Cans, so this only records Google-signed ad completions for fraud auditing.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const GOOGLE_KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';

interface VerifierKey {
  keyId: number;
  pem: string;
  base64: string;
}

function derToP1363(der: Uint8Array): Uint8Array {
  // Converts ASN.1 DER ECDSA (r, s) signature into 64-byte IEEE P1363 format expected by Web Crypto.
  if (der[0] !== 0x30) return der;
  let offset = 2;
  if (der[1] & 0x80) offset += der[1] & 0x7f;
  if (der[offset] !== 0x02) return der;
  const rLen = der[offset + 1];
  const r = der.slice(offset + 2, offset + 2 + rLen);
  offset += 2 + rLen;
  if (der[offset] !== 0x02) return der;
  const sLen = der[offset + 1];
  const s = der.slice(offset + 2, offset + 2 + sLen);
  const out = new Uint8Array(64);
  const rTrim = r.length > 32 ? r.slice(r.length - 32) : r;
  const sTrim = s.length > 32 ? s.slice(s.length - 32) : s;
  out.set(rTrim, 32 - rTrim.length);
  out.set(sTrim, 64 - sTrim.length);
  return out;
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(input.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const rawQuery = url.search.slice(1);
  const sigIndex = rawQuery.indexOf('&signature=');
  const keyId = Number(url.searchParams.get('key_id') ?? '0');
  const signatureB64 = url.searchParams.get('signature') ?? '';
  const transactionId = url.searchParams.get('transaction_id') ?? '';
  const userId = url.searchParams.get('user_id') ?? '';
  const customData = url.searchParams.get('custom_data') ?? transactionId;

  if (sigIndex < 0 || !keyId || !signatureB64 || !customData) {
    return new Response('Missing SSV parameters', { status: 400 });
  }

  const signedMessage = new TextEncoder().encode(rawQuery.slice(0, sigIndex));
  const keysRes = await fetch(GOOGLE_KEYS_URL);
  const { keys } = (await keysRes.json()) as { keys: VerifierKey[] };
  const match = keys.find((k) => k.keyId === keyId);
  if (!match) return new Response('Unknown verifier key', { status: 400 });

  const spki = Uint8Array.from(atob(match.base64), (c) => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey(
    'spki',
    spki,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );
  const rawSig = derToP1363(base64UrlToBytes(signatureB64));
  const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, cryptoKey, rawSig, signedMessage);
  if (!valid) return new Response('Invalid SSV signature', { status: 403 });

  const serviceKey = (Deno.env.get('SB_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'))!;
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey);
  await admin.from('ad_ssv_nonces').upsert({
    nonce: customData,
    player_id: /^[0-9a-f-]{36}$/i.test(userId) ? userId : null,
    placement: url.searchParams.get('reward_item') ?? 'rewarded',
  });

  return new Response('OK', { status: 200 });
});
