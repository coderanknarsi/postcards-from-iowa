/*
 * Supabase Edge Function: generate-level-art
 *
 * Admin-only AI pixel-art board generator for Postcards from the Midwest.
 * Step 1: Gemini 3.8 Flash Vision inspects the real neighbor photo (thematic inspiration ONLY — never copying
 *         foreground tree trunks, overcast skies, or muddy brown clutter) and designs a crisp Colony-Flow
 *         pixel-art brief (~24-30px chunky density, clean bright backdrop, ~75-80% dark plum outlines, 5-7 vivid colors).
 * Step 2: Nano Banana 2.1 (gemini-nano-banana-2.1) paints the crisp 1:1 chunky pixel-art illustration.
 * Step 3: Fast Blind Gemini Vision Critique checks instant 0.5s readability and catches muddy-blob collapses,
 *         auto-retrying once with concrete visual fix advice if flagged muddy or below 7.0/10.
 * Returns { concept, photoElements, shape, outlineStyle, targetColors, imageDataUrl, ... } for client-side grid snap.
 *
 * Requires:
 *   - Authenticated Supabase Admin session (public.is_admin() === true, including MFA aal2).
 *   - GEMINI_API_KEY secret configured via `supabase secrets set GEMINI_API_KEY=...`.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const VISION_MODEL = 'gemini-3.8-flash';
const IMAGE_MODEL = 'gemini-nano-banana-2.1';
const MIN_BLIND_SCORE = 7.0;

interface GenerateRequest {
  photoDataUrl: string;
  referenceImageDataUrl?: string;
  usePhotoReference?: boolean;
  title?: string;
  town?: string;
  county?: string;
  story?: string;
  size?: number;
  tier?: string;
  shape?: 'auto' | 'cutout' | 'stamp' | 'circle' | 'square';
  outline?: 'auto' | 'none' | 'colored' | 'dark';
  hint?: string;
}

interface VisionPlan {
  photoElements: string;
  photoOcclusions: string;
  photoHasCleanSilhouette: boolean;
  concept: string;
  shape: 'cutout' | 'stamp' | 'circle' | 'square';
  outlineStyle: 'none' | 'colored' | 'dark';
  targetColors: number;
  usePhotoReference: boolean;
  imagePrompt: string;
}

interface BlindCritique {
  blindGuess: string;
  instantReadability: boolean;
  isMuddyOrBlob: boolean;
  score: number;
  issues: string[];
  fixAdvice: string;
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!m) return null;
  return { mimeType: m[1], data: m[2].replace(/\s+/g, '') };
}

function extractJsonObject<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1)) as T;
    }
    throw new Error(`Model did not return valid JSON: ${trimmed.slice(0, 200)}`);
  }
}

async function callGemini(apiKey: string, model: string, body: Record<string, unknown>) {
  const res = await fetch(`${API_BASE}/${model}:generateContent`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${model} HTTP ${res.status}: ${text.slice(0, 260)}`);
  }
  return JSON.parse(text);
}

async function runBlindCritique(
  apiKey: string,
  mimeType: string,
  imageB64: string,
): Promise<BlindCritique | null> {
  try {
    const prompt = `You are a strict mobile pixel-art puzzle QA reviewer.
You are NOT told what this image is supposed to show — perform a BLIND 0.5-second readability check.
Return ONLY valid JSON:
{
  "blindGuess": "concrete 2-6 word identification of what you immediately see (or 'unreadable blob' if unclear)",
  "instantReadability": true,
  "isMuddyOrBlob": false,
  "score": 8.0,
  "issues": [],
  "fixAdvice": "1-2 concrete visual instructions to fix muddiness/clutter/weak contrast (empty if score >= 8.5)"
}
Flag isMuddyOrBlob=true and score < 6 if muddy browns/olives/dark colors fuse together, foreground trees obscure the hero, or shapes look too dense/noisy for a ~26x26 pixel puzzle grid.`;

    const resp = await callGemini(apiKey, VISION_MODEL, {
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType, data: imageB64 } },
            { text: prompt },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.15,
      },
    });
    const raw = (resp.candidates?.[0]?.content?.parts ?? [])
      .map((p: { text?: string }) => p.text ?? '')
      .join('');
    const parsed = extractJsonObject<Partial<BlindCritique>>(raw);
    return {
      blindGuess: String(parsed.blindGuess ?? 'unreadable blob').trim(),
      instantReadability: Boolean(parsed.instantReadability),
      isMuddyOrBlob: Boolean(parsed.isMuddyOrBlob),
      score: Math.max(1, Math.min(10, Number(parsed.score) || 1)),
      issues: Array.isArray(parsed.issues) ? parsed.issues.map(String).slice(0, 5) : [],
      fixAdvice: String(parsed.fixAdvice ?? '').trim(),
    };
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = (Deno.env.get('SB_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY'))!;
  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
  if (!geminiKey) {
    return jsonResponse({ error: 'GEMINI_API_KEY secret is not configured on this Supabase project.' }, 500);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader) return jsonResponse({ error: 'Missing Authorization header' }, 401);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: authData, error: authErr } = await userClient.auth.getUser();
  if (authErr || !authData.user) return jsonResponse({ error: 'Unauthorized' }, 401);

  const { data: isAdmin, error: adminErr } = await userClient.rpc('is_admin');
  if (adminErr || isAdmin !== true) {
    return jsonResponse({ error: 'Admin MFA session required to generate AI level art.' }, 403);
  }

  const body = (await req.json().catch(() => ({}))) as Partial<GenerateRequest>;
  const primaryPhoto = typeof body.photoDataUrl === 'string' ? parseDataUrl(body.photoDataUrl) : null;
  if (!primaryPhoto) {
    return jsonResponse({ error: 'Valid base64 image data URL (photoDataUrl) is required.' }, 400);
  }
  const refPhoto = typeof body.referenceImageDataUrl === 'string' ? parseDataUrl(body.referenceImageDataUrl) : null;
  const inspiration = refPhoto ?? primaryPhoto;

  if (inspiration.data.length > 6_000_000) {
    return jsonResponse({ error: 'Photo payload is too large; resize below 1280px before generating.' }, 400);
  }

  const targetSize = Math.max(16, Math.min(38, Math.round(Number(body.size) || 28)));
  const nativeGridTarget = Math.min(36, Math.max(24, targetSize - 2));
  const shapePref = body.shape && body.shape !== 'auto' ? body.shape : 'auto';
  const outlinePref = body.outline && body.outline !== 'auto' ? body.outline : 'auto';
  const hint = typeof body.hint === 'string' ? body.hint.trim().slice(0, 240) : '';

  const shapeRule =
    shapePref !== 'auto'
      ? `MUST use shape="${shapePref}".`
      : 'Choose naturally among "cutout", "stamp", "circle", or "square" based on what makes the subject look boldest and most iconic.';

  const outlineRule =
    outlinePref !== 'auto'
      ? `MUST use outlineStyle="${outlinePref}".`
      : `Follow Colony Flow's ~75-80% crisp dark-outline standard so neighboring color zones NEVER fuse into blobs:
- "dark" (~75-80%, DEFAULT): crisp 1px dark plum-charcoal ink outline (#2a2233 / #2c1e2e) around the hero silhouette AND separating major internal color zones. Always prefer "dark" for buildings, stone/timber landmarks, animals, mascots, food, vehicles, and objects.
- "colored" (~10-15%): deep saturated darker-hue outlines ONLY when bright complementary hues separate naturally with zero brown/olive overlap.
- "none" (~10%): flat contrasting color blocks ONLY for ultra-graphic geometric motifs (quilts, suns, rainbow stripes).`;

  const buildVisionPrompt = (retryFix: string | null) => `You are the lead pixel-art director for "Postcards from the Midwest", a joyful pixel-art puzzle game matching Colony Flow's iconic 0.1-second readability.

Look closely at the attached real photo and submission details:
- Title: ${body.title || 'Midwest Postcard'}
- Town / County: ${body.town || ''} ${body.county || 'Iowa'}
- Story: ${body.story || ''}
- Difficulty Tier: ${body.tier || 'Normal'}
- Target Grid Size: ${targetSize}x${targetSize} pixels
${hint ? `- Admin Creative Hint (HIGH PRIORITY): ${hint}` : ''}
${retryFix ? `\nPREVIOUS ATTEMPT WAS REJECTED FOR MUDDINESS / LOW READABILITY — MUST FIX:\n${retryFix}\n` : ''}
Treat the attached real photo as THEMATIC INSPIRATION ONLY — NEVER copy its camera clutter, foreground occlusions, dark shadows, or overcast lighting!

CRITICAL COLONY-FLOW & ANTI-BLOB RULES:
1. ${shapeRule}
2. ${outlineRule}
3. STRICTLY FORBIDDEN:
   - NEVER copy foreground tree trunks, overhanging leafy branches, bushes, utility poles, power lines, parking lots, cars, or crowded horizon clutter!
   - NEVER use overcast gray skies, muddy brown-on-brown, dark olive-on-brown, or low-contrast dark shadows!
   - NEVER paint a busy 80x80 realistic mini-landscape — paint at TRUE NATIVE ~${nativeGridTarget}x${nativeGridTarget} chunky pixel density (big flat crisp square pixels, ZERO tiny brick/shingle/leaf speckle)!
   - ZERO accidental tiny/garbled text, ZERO watermarks, ZERO game UI overlays, ZERO pixel grid lines! (Deliberate bold chunky 3-5 letter graphic word-art like "IOWA", "1UP", "SURF", or "LOVE" paired with an emblem/character is allowed ONLY when explicitly requested in the Admin Creative Hint.)
4. SINGLE HERO SUBJECT + CLEAN BRIGHT BACKDROP:
   - Center ONE unmistakable, iconic hero subject filling ~68-82% of the square on a clean, bright, airy or solid backdrop (pure crisp white, sunny sky blue, turquoise water & sky, pastel pink/mint, or flat hot-magenta #FF00FF for shape="cutout").
   - Brighten stone/wood landmarks to sunlit cream/sandstone (#f2dec0) paired with vivid roofs, turquoise water, or emerald grass, separated by crisp 1px dark plum outlines (#2a2233).
5. Use 5 to 7 super-vivid, high-contrast candy/toy-box colors with wide perceptual separation.
6. CRITICAL SHAPE & FRAMING RULES (NEVER double-frame!):
   - If shape="cutout": center ONE bold, chunky subject filling ~82-86% of the square on a completely FLAT, SOLID pure hot-magenta (#FF00FF) backdrop with NO shadows or gradients on the magenta.
   - If shape="stamp", "circle", or "square": paint a FULL-BLEED, EDGE-TO-EDGE 1:1 scene filling 100% of the square — NEVER paint a postage stamp border, scalloped edges, circle frame, or outer margin (the app adds the stamp/circle mask cleanly!).
7. PHOTO REFERENCE POLICY ("usePhotoReference"):
   - Report "photoOcclusions" (foreground trees, poles, shadows, overcast sky, clutter, or "none") and "photoHasCleanSilhouette" (true ONLY if the photo shows a single bright, unobstructed landmark/object silhouette with zero blocking foreground tree trunks or clutter).
   - Set "usePhotoReference": false by default! Only true when "photoHasCleanSilhouette" is true AND Nano Banana needs that exact unobstructed silhouette.
8. Write a rich, concrete 1:1 retro pixel-art "imagePrompt" specifying native chunky ~${nativeGridTarget}x${nativeGridTarget} square pixel blocks, exact unobstructed centered subject, exact 5-7 vivid colors, exact outline treatment, and "FULL-BLEED edge-to-edge 1:1 pixel art, ZERO borders, ZERO frames, ZERO grid lines, ZERO text, ZERO numbers".

Return ONLY valid JSON:
{
  "photoElements": "short list of main components in the photo",
  "photoOcclusions": "foreground trees, poles, shadows, overcast sky, clutter (or 'none')",
  "photoHasCleanSilhouette": false,
  "concept": "catchy 4-8 word concept label",
  "shape": "cutout" | "stamp" | "circle" | "square",
  "outlineStyle": "dark" | "colored" | "none",
  "targetColors": 6,
  "usePhotoReference": false,
  "imagePrompt": "full image generation prompt"
}`;

  try {
    let best: {
      plan: VisionPlan;
      outMime: string;
      outData: string;
      critique: BlindCritique | null;
      attempt: number;
    } | null = null;

    let retryFix: string | null = null;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const visionResp = await callGemini(geminiKey, VISION_MODEL, {
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: inspiration.mimeType, data: inspiration.data } },
              { text: buildVisionPrompt(retryFix) },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: attempt === 1 ? 0.72 : 0.62,
        },
      });

      const rawJson = (visionResp.candidates?.[0]?.content?.parts ?? [])
        .map((p: { text?: string }) => p.text ?? '')
        .join('');
      const plan = extractJsonObject<VisionPlan>(rawJson);
      if (shapePref !== 'auto') plan.shape = shapePref;
      if (outlinePref !== 'auto') plan.outlineStyle = outlinePref;
      if (!['cutout', 'stamp', 'circle', 'square'].includes(plan.shape)) plan.shape = 'square';
      if (!['dark', 'colored', 'none'].includes(plan.outlineStyle)) plan.outlineStyle = 'dark';
      plan.targetColors = Math.max(5, Math.min(7, Math.round(Number(plan.targetColors) || 6)));
      plan.photoOcclusions = String(plan.photoOcclusions ?? 'none').trim() || 'none';
      plan.photoHasCleanSilhouette = Boolean(plan.photoHasCleanSilhouette);

      const noOcclusions = /^none\b/i.test(plan.photoOcclusions);
      if (body.usePhotoReference === true) {
        plan.usePhotoReference = true;
      } else if (body.usePhotoReference === false) {
        plan.usePhotoReference = false;
      } else if (refPhoto) {
        plan.usePhotoReference = Boolean(plan.usePhotoReference && plan.photoHasCleanSilhouette);
      } else {
        plan.usePhotoReference = Boolean(plan.usePhotoReference && plan.photoHasCleanSilhouette && noOcclusions);
      }

      const outlineDirective =
        plan.outlineStyle === 'dark'
          ? 'Draw crisp 1-pixel-wide dark plum-charcoal outlines (#2a2233) separating the silhouette and all major color zones so neighboring colors NEVER bleed or fuse.'
          : plan.outlineStyle === 'colored'
            ? 'Use crisp saturated darker-hue pixel outlines separating regions with strong contrast (zero muddy browns).'
            : 'Use clean flat high-contrast color blocks with razor-sharp pixel edges.';

      const paintPrompt = `${plan.imagePrompt}

MANDATORY COLONY-FLOW PIXEL-ART RULES:
- True chunky ~${nativeGridTarget}x${nativeGridTarget} pixel density (large flat crisp square pixels — NEVER blurry 80x80 high-res mini-paintings!).
- ${outlineDirective}
- Clean, bright, unobstructed background — ZERO foreground tree trunks/branches blocking the subject, ZERO muddy brown-on-brown or olive-on-brown blobs.
- Single centered 1:1 FULL-BLEED pixel-art illustration — ZERO borders, ZERO frames, ZERO postage stamp edges, ZERO grid lines, ZERO text, ZERO numbers.${retryFix ? `\nCRITICAL FIX: ${retryFix}` : ''}`;

      const imgParts: Array<Record<string, unknown>> = [];
      if (plan.usePhotoReference) {
        imgParts.push({ inlineData: { mimeType: inspiration.mimeType, data: inspiration.data } });
        imgParts.push({
          text: `Use the attached photo ONLY as a loose silhouette reference for the iconic hero subject — IGNORE its realistic textures, shadows, overcast sky, foreground trees, and muddy colors! Paint this clean chunky outlined Colony-Flow pixel-art board instead:\n\n${paintPrompt}`,
        });
      } else {
        imgParts.push({ text: paintPrompt });
      }

      const imageResp = await callGemini(geminiKey, IMAGE_MODEL, {
        contents: [{ role: 'user', parts: imgParts }],
        generationConfig: {
          responseModalities: ['IMAGE'],
          imageConfig: { aspectRatio: '1:1' },
        },
      });

      const parts = (imageResp.candidates?.[0]?.content?.parts ?? []) as Array<{
        inlineData?: { mimeType?: string; data?: string };
        text?: string;
      }>;
      const imgPart = parts.find((p) => p.inlineData?.data);
      if (!imgPart?.inlineData?.data) {
        if (attempt === 2 && best) break;
        return jsonResponse({ error: 'Nano Banana did not return an image; please try again.' }, 502);
      }

      const outMime = imgPart.inlineData.mimeType || 'image/jpeg';
      const outData = imgPart.inlineData.data;
      const critique = await runBlindCritique(geminiKey, outMime, outData);
      const current = { plan, outMime, outData, critique, attempt };

      const currentScore = critique ? critique.score - (critique.isMuddyOrBlob ? 3 : 0) : 7.5;
      const bestScore = best
        ? (best.critique ? best.critique.score - (best.critique.isMuddyOrBlob ? 3 : 0) : 7.5)
        : -Infinity;
      if (!best || currentScore > bestScore) {
        best = current;
      }

      const passed =
        !critique ||
        (critique.score >= MIN_BLIND_SCORE &&
          critique.instantReadability &&
          !critique.isMuddyOrBlob &&
          !/unreadable|muddy blob|abstract|unclear|mess/i.test(critique.blindGuess));
      if (passed) break;

      retryFix = [
        `Blind viewer saw "${critique.blindGuess}" (score ${critique.score.toFixed(1)}/10, muddy=${critique.isMuddyOrBlob}).`,
        critique.issues.length ? `Issues: ${critique.issues.join('; ')}.` : '',
        critique.fixAdvice || 'Simplify silhouette, brighten palette, add crisp 1px dark plum outlines (#2a2233) on a clean bright solid/sky backdrop, and remove all foreground trees or muddy browns.',
      ]
        .filter(Boolean)
        .join(' ');
    }

    if (!best) {
      return jsonResponse({ error: 'Nano Banana did not return an image; please try again.' }, 502);
    }

    return jsonResponse({
      photoElements: best.plan.photoElements ?? '',
      photoOcclusions: best.plan.photoOcclusions ?? 'none',
      concept: best.plan.concept ?? 'AI Pixel Board',
      shape: best.plan.shape,
      outlineStyle: best.plan.outlineStyle,
      targetColors: best.plan.targetColors,
      imageDataUrl: `data:${best.outMime};base64,${best.outData}`,
      critiqueScore: best.critique?.score ?? null,
      blindGuess: best.critique?.blindGuess ?? null,
      attempts: best.attempt,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI generation failed.';
    return jsonResponse({ error: msg }, 502);
  }
});
