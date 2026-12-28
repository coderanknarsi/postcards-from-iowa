// Stage G & Section 12 — Gemini Vision Photography Evaluator & 3-Round Budget Manager
// - Reuses GEMINI_API_KEY configuration safely (never logs or leaks API keys).
// - Verifies multimodal vision model availability via /v1beta/models; NEVER invokes image-generation models.
// - Enforces strict hard cap <= 40 shortlisted evaluations AND <= 40 total live HTTP requests INCLUDING retries.
// - Distributes budget across Round 1 (25 distinct subjects), Round 2 (10 alternatives), Round 3 (5 variety/Finale).
// - Inspects BOTH the original photograph and the intended 1280x780 mobile Victory/postcard crop.
// - Calculates total score programmatically from validated rubric sub-scores (A:25, B:15, C:15, D:15, E:15, F:10, G:5).
// - When unavailable/disabled, marks VISUAL_REVIEW_PENDING, generates a numbered contact sheet, and never fabricates scores.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { VISION_CONFIG, VISION_RUBRIC_VERSION, readEnvSecret } from './config.mjs';

export const VISION_STATUS = {
  EVALUATED: 'EVALUATED',
  CACHED: 'CACHED',
  VISUAL_REVIEW_PENDING: 'VISUAL_REVIEW_PENDING',
  BUDGET_DEFERRED: 'BUDGET_DEFERRED',
  PRIVATE_UPLOAD_SKIPPED: 'PRIVATE_UPLOAD_SKIPPED',
};

const RUBRIC_MAX = {
  visualBeauty: 25,
  composition: 15,
  lightingAndColor: 15,
  localIdentity: 15,
  mosaicPotential: 15,
  postcardShareability: 10,
  mobilePresentation: 5,
};

export async function checkGeminiVisionAvailability({
  noVision = false,
  offline = false,
  customEnvDir = undefined,
  visionLedgerPath = null,
} = {}) {
  if (noVision) {
    return {
      available: false,
      credentialPresent: readEnvSecret('GEMINI_API_KEY', customEnvDir).present,
      reason: 'Disabled via --no-vision flag',
      model: null,
    };
  }
  if (offline) {
    return {
      available: false,
      credentialPresent: readEnvSecret('GEMINI_API_KEY', customEnvDir).present,
      reason: 'Offline mode active',
      model: null,
    };
  }

  // G1.5 Section 12: Never repeatedly probe/hit a known unavailable/depleted paid API (HTTP 401/402/403)
  if (visionLedgerPath && fs.existsSync(visionLedgerPath)) {
    try {
      const prior = JSON.parse(fs.readFileSync(visionLedgerPath, 'utf8'));
      if (prior?.apiCircuitBrokenReason) {
        return {
          available: false,
          credentialPresent: readEnvSecret('GEMINI_API_KEY', customEnvDir).present,
          reason: `Skipped live paid API call (prior circuit breaker active: ${prior.apiCircuitBrokenReason})`,
          model: null,
          circuitBroken: true,
        };
      }
    } catch {
      // Ignore unreadable ledger
    }
  }

  const secret = readEnvSecret('GEMINI_API_KEY', customEnvDir);
  if (!secret.present) {
    return {
      available: false,
      credentialPresent: false,
      credentialSource: null,
      reason: 'GEMINI_API_KEY missing from environment, .env.local, and .env',
      model: null,
    };
  }

  try {
    const res = await fetch(VISION_CONFIG.apiBase, {
      headers: { 'x-goog-api-key': secret.value },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      return {
        available: false,
        credentialPresent: true,
        credentialSource: secret.source,
        reason: `Gemini model list endpoint returned HTTP ${res.status}`,
        model: null,
      };
    }
    const data = await res.json();
    const operational = new Set(
      (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        // Strictly exclude image-generation / audio / TTS / embedding models during G1
        .filter((n) => !/banana|image|imagen|veo|tts|embedding|transcribe|audio/i.test(n)),
    );

    const candidates = [VISION_CONFIG.primaryModel, ...VISION_CONFIG.fallbackModels];
    const chosen = candidates.find((m) => operational.has(m)) || [...operational].find((m) => /gemini.*flash/i.test(m)) || null;
    if (!chosen) {
      return {
        available: false,
        credentialPresent: true,
        credentialSource: secret.source,
        reason: 'No compatible multimodal text/vision model found in /v1beta/models',
        model: null,
      };
    }

    return {
      available: true,
      credentialPresent: true,
      credentialSource: secret.source,
      model: chosen,
      reason: `Verified operational multimodal model "${chosen}" via /v1beta/models`,
      _apiKey: secret.value, // Internal runtime only; NEVER serialized to disk!
    };
  } catch (err) {
    return {
      available: false,
      credentialPresent: true,
      credentialSource: secret.source,
      reason: `Gemini availability check failed: ${err.message}`,
      model: null,
    };
  }
}

/**
 * Selects up to 40 shortlisted candidates across Round 1 (25 distinct subjects),
 * Round 2 (10 alternatives for top subjects), and Round 3 (5 variety & County Finale comparisons),
 * redistributing unused slots cleanly without exhausting budget on a single landmark.
 */
export function buildVisionShortlist(eligibleEntries, maxShortlist = VISION_CONFIG.maxShortlistedEvaluations) {
  const cap = Math.max(0, Math.min(VISION_CONFIG.maxShortlistedEvaluations, maxShortlist));
  if (cap === 0 || eligibleEntries.length === 0) return [];

  // Group eligible entries by assigned subjectId, sorted within each subject by priorityFlag then technicalScore
  const bySubject = new Map();
  for (const item of eligibleEntries) {
    const sid = item.subject?.id || 'unassigned';
    if (!bySubject.has(sid)) bySubject.set(sid, []);
    bySubject.get(sid).push(item);
  }
  for (const list of bySubject.values()) {
    list.sort((a, b) => {
      if (Boolean(b.candidate.priorityFlag) !== Boolean(a.candidate.priorityFlag)) {
        return b.candidate.priorityFlag ? 1 : -1;
      }
      if (a.candidate.providerPriority !== b.candidate.providerPriority) {
        return a.candidate.providerPriority - b.candidate.providerPriority;
      }
      return (b.technical.technicalScore || 0) - (a.technical.technicalScore || 0);
    });
  }

  // Order subjects to maximize categorical & geographic diversity first (outer towns + Finale candidates + distinct categories)
  const subjectGroups = [...bySubject.entries()].map(([sid, list]) => ({
    sid,
    subject: list[0].subject,
    list,
    topTech: list[0].technical.technicalScore || 0,
    hasPriority: Boolean(list[0].candidate.priorityFlag),
  }));

  subjectGroups.sort((a, b) => {
    if (a.hasPriority !== b.hasPriority) return b.hasPriority ? 1 : -1;
    if (Boolean(b.subject?.finaleCandidate) !== Boolean(a.subject?.finaleCandidate)) {
      return b.subject?.finaleCandidate ? 1 : -1;
    }
    return b.topTech - a.topTech;
  });

  const shortlisted = [];
  const chosenIds = new Set();
  const perSubjectCount = new Map();
  const MAX_PER_SUBJECT = 3; // Never exhaust budget on one landmark!

  const addPick = (entry, roundLabel) => {
    if (shortlisted.length >= cap || chosenIds.has(entry.candidate.id)) return false;
    const sid = entry.subject?.id || 'unassigned';
    const count = perSubjectCount.get(sid) || 0;
    if (count >= MAX_PER_SUBJECT) return false;
    chosenIds.add(entry.candidate.id);
    perSubjectCount.set(sid, count + 1);
    shortlisted.push({ entry, round: roundLabel });
    return true;
  };

  // ROUND 1 — Up to 25 distinct subjects, interleaved across categories & towns for maximum spread
  const r1Cap = Math.min(cap, VISION_CONFIG.roundBudgets.round1DistinctSubjects);
  const seenCatsR1 = new Set();
  // First pass: one per unseen category
  for (const grp of subjectGroups) {
    if (shortlisted.length >= r1Cap) break;
    const cat = grp.subject?.category || 'landmark';
    if (!seenCatsR1.has(cat)) {
      seenCatsR1.add(cat);
      addPick(grp.list[0], 'ROUND_1_PRIMARY_SUBJECTS');
    }
  }
  // Second pass: remaining distinct subjects up to r1Cap
  for (const grp of subjectGroups) {
    if (shortlisted.length >= r1Cap) break;
    addPick(grp.list[0], 'ROUND_1_PRIMARY_SUBJECTS');
  }

  // Remaining distinct subjects beyond 25 if R2/R3 have room later, OR R2 alternatives first:
  // ROUND 2 — Up to 10 alternative photographs (2nd-best candidate for strongest subjects)
  const r2Target = Math.min(cap, shortlisted.length + VISION_CONFIG.roundBudgets.round2Alternatives);
  for (const grp of subjectGroups) {
    if (shortlisted.length >= r2Target) break;
    if (grp.list.length >= 2) {
      addPick(grp.list[1], 'ROUND_2_SUBJECT_ALTERNATIVES');
    }
  }

  // ROUND 3 (+ redistributed unused R1/R2 budget up to cap) — Variety gap subjects & 3rd Finale/showcase contenders
  for (const grp of subjectGroups) {
    if (shortlisted.length >= cap) break;
    if (!perSubjectCount.has(grp.sid)) {
      addPick(grp.list[0], 'ROUND_3_VARIETY_AND_FINALE');
    }
  }
  for (const grp of subjectGroups) {
    if (shortlisted.length >= cap) break;
    for (let k = 1; k < grp.list.length && shortlisted.length < cap; k += 1) {
      addPick(grp.list[k], 'ROUND_3_VARIETY_AND_FINALE');
    }
  }

  return shortlisted;
}

function visionCacheKey(origSha256, cropFingerprint, modelName) {
  return crypto
    .createHash('sha256')
    .update(`${origSha256}:${cropFingerprint}:${VISION_RUBRIC_VERSION}:${modelName}`)
    .digest('hex')
    .slice(0, 24);
}

function clampInt(val, min, max) {
  const n = Math.round(Number(val) || 0);
  return Math.max(min, Math.min(max, n));
}

function parseJsonResponse(rawText) {
  const trimmed = String(rawText ?? '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(candidate.slice(start, end + 1));
    throw new Error(`Invalid JSON from Vision evaluator: ${trimmed.slice(0, 180)}`);
  }
}

/**
 * Validates model output and calculates total score PROGRAMMATICALLY (never trusting model arithmetic).
 */
export function validateAndComputeVisionScore(rawObj) {
  const rawScores = rawObj?.scores || rawObj || {};
  const breakdown = {
    visualBeauty: clampInt(rawScores.visualBeauty, 0, RUBRIC_MAX.visualBeauty),
    composition: clampInt(rawScores.composition, 0, RUBRIC_MAX.composition),
    lightingAndColor: clampInt(rawScores.lightingAndColor, 0, RUBRIC_MAX.lightingAndColor),
    localIdentity: clampInt(rawScores.localIdentity, 0, RUBRIC_MAX.localIdentity),
    mosaicPotential: clampInt(rawScores.mosaicPotential, 0, RUBRIC_MAX.mosaicPotential),
    postcardShareability: clampInt(rawScores.postcardShareability, 0, RUBRIC_MAX.postcardShareability),
    mobilePresentation: clampInt(rawScores.mobilePresentation, 0, RUBRIC_MAX.mobilePresentation),
  };

  const totalScore =
    breakdown.visualBeauty +
    breakdown.composition +
    breakdown.lightingAndColor +
    breakdown.localIdentity +
    breakdown.mosaicPotential +
    breakdown.postcardShareability +
    breakdown.mobilePresentation;

  let tierBand = 'REJECT_BELOW_70';
  if (totalScore >= VISION_CONFIG.thresholds.exceptionalFinale) tierBand = 'EXCEPTIONAL_90_100';
  else if (totalScore >= VISION_CONFIG.thresholds.strongCampaign) tierBand = 'STRONG_85_89';
  else if (totalScore >= VISION_CONFIG.thresholds.acceptableCampaign) tierBand = 'ACCEPTABLE_80_84';
  else if (totalScore >= VISION_CONFIG.thresholds.continueSearching) tierBand = 'CONTINUE_SEARCHING_70_79';

  const mosaicStyle = ['OBJECT', 'LANDMARK', 'SCENIC'].includes(String(rawObj?.recommendedMosaicStyle || '').toUpperCase())
    ? String(rawObj.recommendedMosaicStyle).toUpperCase()
    : 'LANDMARK';

  return {
    rubricVersion: VISION_RUBRIC_VERSION,
    breakdown,
    totalScore,
    tierBand,
    eligibleForAutoSelection: totalScore >= VISION_CONFIG.thresholds.acceptableCampaign,
    isGenuinePhotographConfirmed: rawObj?.isGenuinePhotograph !== false,
    visualStrengths: Array.isArray(rawObj?.visualStrengths) ? rawObj.visualStrengths.slice(0, 6) : [],
    visualWeaknesses: Array.isArray(rawObj?.visualWeaknesses) ? rawObj.visualWeaknesses.slice(0, 6) : [],
    recommendedCropAdjustment: rawObj?.recommendedCropAdjustment || 'keep_proposed_crop',
    primarySubject: String(rawObj?.primarySubject || '').trim(),
    essentialDistinguishingFeatures: Array.isArray(rawObj?.essentialDistinguishingFeatures)
      ? rawObj.essentialDistinguishingFeatures.slice(0, 6)
      : [],
    dominantColorRelationships: String(rawObj?.dominantColorRelationships || '').trim(),
    recognizableSilhouette: String(rawObj?.recognizableSilhouette || '').trim(),
    recommendedMosaicStyle: mosaicStyle,
    recommendedMosaicComposition: String(rawObj?.recommendedMosaicComposition || '').trim(),
    backgroundElementsToSimplify: Array.isArray(rawObj?.backgroundElementsToSimplify)
      ? rawObj.backgroundElementsToSimplify.slice(0, 5)
      : [],
    featuresNeverToInvent: Array.isArray(rawObj?.featuresNeverToInvent)
      ? rawObj.featuresNeverToInvent.slice(0, 5)
      : [],
    recommendation: String(rawObj?.recommendation || '').trim(),
    evaluationConfidence: ['high', 'medium', 'low'].includes(String(rawObj?.evaluationConfidence || '').toLowerCase())
      ? String(rawObj.evaluationConfidence).toLowerCase()
      : 'medium',
  };
}

function getEffectiveCropFingerprint(entry) {
  if (
    entry.recovery?.applied &&
    entry.recovery?.requiresReevaluation &&
    entry.recovery?.improvedCropFingerprint
  ) {
    return entry.recovery.improvedCropFingerprint;
  }
  return entry.technical.cropProposal.cropFingerprint;
}

function getEffectiveExtractBox(entry) {
  if (entry.recovery?.applied && entry.recovery?.improvedCropBox) {
    return entry.recovery.improvedCropBox;
  }
  return entry.technical.cropProposal.extractBox;
}

/**
 * Runs Stage G Vision Evaluation across eligible candidates with strict 40-request budget enforcement and disk caching.
 * - Reuses cached/imported scores for unchanged (sha256, cropFingerprint) pairs.
 * - Requires fresh reevaluation when recovery materially alters crop coordinates (improvedCropFingerprint).
 * - Never repeats paid API requests when prior ledger or current run triggers HTTP 401/402/403 circuit breaker.
 */
export async function evaluateShortlistWithVision({
  eligibleEntries,
  countyRecord,
  dirs,
  visionAvailability,
  maxEvaluations = VISION_CONFIG.maxShortlistedEvaluations,
  maxLiveRequests = VISION_CONFIG.maxLiveRequestsIncludingRetries,
  importedScoresMap = null,
  fetchImpl = fetch,
}) {
  const visionCacheDir = dirs?.visionCacheDir || null;
  if (visionCacheDir) fs.mkdirSync(visionCacheDir, { recursive: true });

  // Inspect prior ledger so an unavailable paid Vision API (e.g. HTTP 402) does NOT repeat paid requests across runs
  let priorCircuitBreaker = null;
  if (dirs?.files?.visionLedger && fs.existsSync(dirs.files.visionLedger)) {
    try {
      const priorLedger = JSON.parse(fs.readFileSync(dirs.files.visionLedger, 'utf8'));
      if (priorLedger?.apiCircuitBrokenReason) {
        priorCircuitBreaker = priorLedger.apiCircuitBrokenReason;
      }
    } catch {
      // Ignore corrupt prior ledger
    }
  }

  // Load run request ledger
  const ledger = {
    maxEvaluations: Math.min(VISION_CONFIG.maxShortlistedEvaluations, maxEvaluations),
    maxLiveRequests: Math.min(VISION_CONFIG.maxLiveRequestsIncludingRetries, maxLiveRequests),
    liveRequestsConsumed: 0,
    liveRetriesConsumed: 0,
    cacheHits: 0,
    directReviewCount: 0,
    evaluatedCount: 0,
    pendingCount: 0,
    reevaluationRequiredCount: 0,
    modelUsed: visionAvailability?.model || null,
    apiCircuitBrokenReason: priorCircuitBreaker,
  };

  const shortlist = buildVisionShortlist(eligibleEntries, ledger.maxEvaluations);
  const shortlistMap = new Map(shortlist.map((s) => [s.entry.candidate.id, s.round]));
  const resultsById = new Map();

  let billingOrAuthBlockedReason = priorCircuitBreaker;
  for (const entry of eligibleEntries) {
    const cid = entry.candidate.id;
    const effectiveCropFp = getEffectiveCropFingerprint(entry);
    const needsRecoveryReeval = Boolean(entry.recovery?.applied && entry.recovery?.requiresReevaluation);

    // 1. Check imported direct visual review scores (enforcing reevaluation when crop materially changed!)
    if (importedScoresMap && (importedScoresMap[`${cid}:recovered`] || importedScoresMap[cid])) {
      const origRaw = importedScoresMap[cid] || null;
      const recRaw = importedScoresMap[`${cid}:recovered`] || null;
      const origValidated = origRaw ? validateAndComputeVisionScore(origRaw) : null;

      if (needsRecoveryReeval) {
        const inlineMatchesRecovery = Boolean(
          origRaw &&
            (origRaw.evaluatedRecovery === true ||
              (origRaw.cropFingerprint && origRaw.cropFingerprint === effectiveCropFp)),
        );
        const activeRecRaw = recRaw || (inlineMatchesRecovery ? origRaw : null);
        if (activeRecRaw) {
          const recValidated = validateAndComputeVisionScore(activeRecRaw);
          const origScore = origValidated?.totalScore ?? activeRecRaw.originalScore ?? null;
          const useRecovered = activeRecRaw.useRecoveredVersion !== false;
          entry.recovery.originalScore = origScore;
          entry.recovery.updatedReviewedScore = recValidated.totalScore;
          entry.recovery.genuinelyImproved =
            origScore != null ? recValidated.totalScore > origScore : Boolean(activeRecRaw.genuinelyImproved);
          entry.recovery.reevaluationComplete = true;
          entry.recovery.useRecoveredVersion = useRecovered;

          const chosenScoreObj = !useRecovered && origValidated ? origValidated : recValidated;
          resultsById.set(cid, {
            status: VISION_STATUS.EVALUATED,
            source: useRecovered ? 'direct_visual_review_recovered' : 'direct_visual_review',
            round: shortlistMap.get(cid) || 'IMPORTED',
            model: 'direct_multimodal_review',
            cropFingerprintEvaluated: useRecovered ? effectiveCropFp : entry.technical.cropProposal.cropFingerprint,
            ...chosenScoreObj,
          });
          ledger.evaluatedCount += 1;
          ledger.directReviewCount += 1;
          continue;
        }
        // Materially changed crop does NOT yet have a recovered reevaluation -> preserve original score on recovery metadata
        // and fall through to cache/live/pending so stale pre-recovery score is NOT silently reused as recovered!
        if (origValidated) {
          entry.recovery.originalScore = origValidated.totalScore;
        }
        entry.recovery.reevaluationComplete = false;
        ledger.reevaluationRequiredCount += 1;
      } else if (recRaw && entry.recovery?.applied) {
        const recValidated = validateAndComputeVisionScore(recRaw);
        const origScore = origValidated?.totalScore ?? recRaw.originalScore ?? null;
        const useRecovered = recRaw.useRecoveredVersion !== false;
        entry.recovery.originalScore = origScore;
        entry.recovery.updatedReviewedScore = recValidated.totalScore;
        entry.recovery.genuinelyImproved =
          origScore != null ? recValidated.totalScore > origScore : Boolean(recRaw.genuinelyImproved);
        entry.recovery.reevaluationComplete = true;
        entry.recovery.useRecoveredVersion = useRecovered;
        const chosenScoreObj = !useRecovered && origValidated ? origValidated : recValidated;
        resultsById.set(cid, {
          status: VISION_STATUS.EVALUATED,
          source: useRecovered ? 'direct_visual_review_recovered' : 'direct_visual_review',
          round: shortlistMap.get(cid) || 'IMPORTED',
          model: 'direct_multimodal_review',
          cropFingerprintEvaluated: effectiveCropFp,
          ...chosenScoreObj,
        });
        ledger.evaluatedCount += 1;
        ledger.directReviewCount += 1;
        continue;
      } else if (origValidated) {
        if (entry.recovery?.applied) {
          entry.recovery.originalScore = origValidated.totalScore;
          entry.recovery.updatedReviewedScore = origValidated.totalScore;
          entry.recovery.genuinelyImproved = false;
          entry.recovery.reevaluationComplete = true;
        }
        resultsById.set(cid, {
          status: VISION_STATUS.EVALUATED,
          source: 'direct_visual_review',
          round: shortlistMap.get(cid) || 'IMPORTED',
          model: 'direct_multimodal_review',
          cropFingerprintEvaluated: effectiveCropFp,
          ...origValidated,
        });
        ledger.evaluatedCount += 1;
        ledger.directReviewCount += 1;
        continue;
      }
    }

    // 2. If not shortlisted, mark BUDGET_DEFERRED cleanly (zero fabricated score)
    const round = shortlistMap.get(cid);
    if (!round) {
      resultsById.set(cid, {
        status: VISION_STATUS.BUDGET_DEFERRED,
        round: null,
        totalScore: null,
        breakdown: null,
        note: 'Valid candidate preserved as reserve outside top-40 Vision shortlist',
      });
      continue;
    }

    // 3. Respect private developer image upload guard
    if (entry.candidate.provider === 'local_developer' && entry.candidate.allowVisionUpload === false) {
      resultsById.set(cid, {
        status: VISION_STATUS.PRIVATE_UPLOAD_SKIPPED,
        round,
        totalScore: null,
        breakdown: null,
        note: 'Local developer manifest set allowVisionUpload=false; held for local human scoring',
      });
      ledger.pendingCount += 1;
      continue;
    }

    // 4. Check content-addressed evaluation cache using EFFECTIVE cropFingerprint (misses automatically when crop materially changed!)
    const modelForCache = visionAvailability?.model || VISION_CONFIG.primaryModel;
    const cKey = visionCacheKey(
      entry.technical.sha256,
      effectiveCropFp,
      modelForCache,
    );
    const cacheFile = visionCacheDir ? path.join(visionCacheDir, `${cKey}.json`) : null;
    if (cacheFile && fs.existsSync(cacheFile)) {
      try {
        const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
        const validated = validateAndComputeVisionScore(cached.rawEvaluation || cached);
        resultsById.set(cid, {
          status: VISION_STATUS.CACHED,
          source: 'vision_cache',
          round,
          model: cached.model || modelForCache,
          cacheKey: cKey,
          cropFingerprintEvaluated: effectiveCropFp,
          ...validated,
        });
        ledger.cacheHits += 1;
        ledger.evaluatedCount += 1;
        continue;
      } catch {
        // Re-evaluate if cache corrupted
      }
    }

    // 5. If Vision API is unavailable, circuit-broken by HTTP 401/402/403, or hard live-request budget is reached, mark VISUAL_REVIEW_PENDING!
    if (!visionAvailability?.available || !visionAvailability?._apiKey || billingOrAuthBlockedReason) {
      resultsById.set(cid, {
        status: VISION_STATUS.VISUAL_REVIEW_PENDING,
        round,
        totalScore: null,
        breakdown: null,
        reevaluationRequired: needsRecoveryReeval,
        note: needsRecoveryReeval
          ? `Materially improved crop (${effectiveCropFp}) requires fresh visual reevaluation (${billingOrAuthBlockedReason || visionAvailability?.reason || 'API unavailable'})`
          : `Vision evaluation pending (${billingOrAuthBlockedReason || visionAvailability?.reason || 'API unavailable'})`,
      });
      ledger.pendingCount += 1;
      continue;
    }

    if (ledger.liveRequestsConsumed >= ledger.maxLiveRequests) {
      resultsById.set(cid, {
        status: VISION_STATUS.VISUAL_REVIEW_PENDING,
        round,
        totalScore: null,
        breakdown: null,
        reevaluationRequired: needsRecoveryReeval,
        note: `Hard live request cap (${ledger.maxLiveRequests}) reached; preserved for manual review`,
      });
      ledger.pendingCount += 1;
      continue;
    }

    // 6. Encode BOTH original photograph (<=1024px) and intended mobile postcard crop (<=800px)
    const { origB64, cropB64 } = await encodeOriginalAndCropForVision(entry.buffer, getEffectiveExtractBox(entry));

    const prompt = buildVisionEvaluatorPrompt(entry, countyRecord);
    const requestBody = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: 'IMAGE 1 — FULL ORIGINAL PHOTOGRAPH:' },
            { inlineData: { mimeType: 'image/jpeg', data: origB64 } },
            { text: 'IMAGE 2 — PROPOSED 1280x780 MOBILE VICTORY POSTCARD CROP:' },
            { inlineData: { mimeType: 'image/jpeg', data: cropB64 } },
            { text: prompt },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.15,
        responseMimeType: 'application/json',
      },
    };

    let evalSuccess = null;
    let lastError = null;
    const maxAttempts = Math.min(
      1 + VISION_CONFIG.maxRetriesPerImage,
      ledger.maxLiveRequests - ledger.liveRequestsConsumed,
    );

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      ledger.liveRequestsConsumed += 1;
      if (attempt > 0) {
        ledger.liveRetriesConsumed += 1;
        await new Promise((r) => setTimeout(r, 1800 * attempt));
      }
      try {
        const url = `${VISION_CONFIG.apiBase}/${visionAvailability.model}:generateContent`;
        const res = await fetchImpl(url, {
          method: 'POST',
          headers: {
            'x-goog-api-key': visionAvailability._apiKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(requestBody),
          signal: AbortSignal.timeout(VISION_CONFIG.requestTimeoutMs),
        });
        if (!res.ok) {
          const errTxt = (await res.text()).slice(0, 200);
          if (res.status === 401 || res.status === 402 || res.status === 403) {
            billingOrAuthBlockedReason = `Vision API HTTP ${res.status} (account credits/billing or authorization unavailable — circuit-broken cleanly)`;
            ledger.apiCircuitBrokenReason = billingOrAuthBlockedReason;
            lastError = new Error(billingOrAuthBlockedReason);
            break;
          }
          throw new Error(`HTTP ${res.status}: ${errTxt}`);
        }
        const payload = await res.json();
        const textOut = payload?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        const parsed = parseJsonResponse(textOut);
        evalSuccess = validateAndComputeVisionScore(parsed);

        if (cacheFile) {
          fs.writeFileSync(
            cacheFile,
            JSON.stringify(
              {
                cacheKey: cKey,
                evaluatedAt: new Date().toISOString(),
                model: visionAvailability.model,
                rubricVersion: VISION_RUBRIC_VERSION,
                origSha256: entry.technical.sha256,
                cropFingerprint: effectiveCropFp,
                rawEvaluation: parsed,
              },
              null,
              2,
            ),
            'utf8',
          );
        }
        break;
      } catch (err) {
        lastError = err;
      }
    }

    if (evalSuccess) {
      if (needsRecoveryReeval && entry.recovery) {
        entry.recovery.updatedReviewedScore = evalSuccess.totalScore;
        entry.recovery.genuinelyImproved =
          entry.recovery.originalScore != null ? evalSuccess.totalScore > entry.recovery.originalScore : null;
        entry.recovery.reevaluationComplete = true;
      }
      resultsById.set(cid, {
        status: VISION_STATUS.EVALUATED,
        source: 'gemini_vision_live',
        round,
        model: visionAvailability.model,
        cacheKey: cKey,
        cropFingerprintEvaluated: effectiveCropFp,
        ...evalSuccess,
      });
      ledger.evaluatedCount += 1;
    } else {
      resultsById.set(cid, {
        status: VISION_STATUS.VISUAL_REVIEW_PENDING,
        round,
        totalScore: null,
        breakdown: null,
        note: `Vision request did not complete (${lastError?.message || 'unknown error'}); marked pending without fabricated score`,
      });
      ledger.pendingCount += 1;
    }
  }

  // Persist sanitized vision budget ledger (zero secrets!)
  if (dirs?.files?.visionLedger) {
    fs.mkdirSync(path.dirname(dirs.files.visionLedger), { recursive: true });
    fs.writeFileSync(dirs.files.visionLedger, JSON.stringify(ledger, null, 2), 'utf8');
  }

  // If any shortlisted candidates remain VISUAL_REVIEW_PENDING, generate a numbered contact sheet for offline human scoring
  let contactSheetPath = null;
  if (ledger.pendingCount > 0 && dirs?.previewsDir) {
    const pendingEntries = shortlist
      .map((s) => s.entry)
      .filter((e) => resultsById.get(e.candidate.id)?.status === VISION_STATUS.VISUAL_REVIEW_PENDING);
    if (pendingEntries.length > 0) {
      contactSheetPath = await generateNumberedContactSheet(pendingEntries, dirs.previewsDir);
    }
  }

  return {
    ledger,
    shortlistIds: shortlist.map((s) => ({ id: s.entry.candidate.id, round: s.round })),
    resultsById,
    contactSheetPath,
  };
}

async function encodeOriginalAndCropForVision(buffer, extractBox) {
  const origBuf = await sharp(buffer)
    .rotate()
    .resize(VISION_CONFIG.evalOrigMaxDim, VISION_CONFIG.evalOrigMaxDim, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: 82 })
    .toBuffer();

  const cropBuf = await sharp(buffer)
    .rotate()
    .extract(extractBox)
    .resize(VISION_CONFIG.evalCropMaxDim, Math.round(VISION_CONFIG.evalCropMaxDim / (1280 / 780)), {
      fit: 'cover',
      withoutEnlargement: true,
    })
    .jpeg({ quality: 84 })
    .toBuffer();

  return {
    origB64: origBuf.toString('base64'),
    cropB64: cropBuf.toString('base64'),
  };
}

function buildVisionEvaluatorPrompt(entry, countyRecord) {
  const subj = entry.subject;
  return `You are an experienced travel photographer, Iowa tourism creative director, and mobile puzzle-game art director evaluating a REAL candidate photograph for "Postcards from the Midwest" (${countyRecord.label}, ${countyRecord.state}).

TARGET SUBJECT: "${subj?.name || entry.candidate.title}" (${subj?.town || countyRecord.seat}, ${countyRecord.label}, ${countyRecord.state})
SHOWCASE CATEGORY: ${subj?.category || 'landmark'}
SOURCE TITLE: "${entry.candidate.title}"
SOURCE DESCRIPTION: "${(entry.candidate.description || '').slice(0, 350)}"
NATIVE RESOLUTION: ${entry.technical.nativeWidth}x${entry.technical.nativeHeight}

Evaluate BOTH Image 1 (full original photograph) and Image 2 (proposed 1280x780 mobile Victory postcard crop).
Be honest, rigorous, and discerning—like a Spencer/Clay County local resident and a National Geographic travel editor:
- Reward warm lighting, clear hero focal subjects, authentic Iowa small-town/fair/prairie/wildlife beauty, clean composition, and strong shapes that can inspire a recognizable 26x26–36x36 pixel-art mosaic.
- Penalize large empty parking lots, flat dreary municipal snapshots, informational signs substituting for attractions, cluttered power lines, distracting foreground cars/crowds blocking the subject, washed-out gray skies, tiny distant subjects, or archival black-and-white/damaged scans when vibrant postcard appeal is lacking.
- Verify Image 1 is a genuine photograph (not an illustration, painting, map, vintage printed postcard border, or aerial orthophoto grid).

Score strictly using these exact integer point ranges:
- visualBeauty: 0..25 (scroll-stopping beauty, warmth, nostalgia, hometown pride, reward payoff)
- composition: 0..15 (clear focal subject, balance, depth, subject framing in the crop)
- lightingAndColor: 0..15 (attractive light, rich harmonious colors, natural contrast)
- localIdentity: 0..15 (memorable connection to ${subj?.town || countyRecord.seat} / ${countyRecord.label}, Iowa character)
- mosaicPotential: 0..15 (bold recognizable silhouette, clear layers, recreatable in chunky 5-7 color pixel art)
- postcardShareability: 0..10 (would someone proudly send/share this as a postcard?)
- mobilePresentation: 0..5 (stays crisp and readable on a mobile phone screen)

Calibration anchors:
- 90-100: Exceptional travel-magazine / County Finale showstopper.
- 85-89: Strong, proud hometown postcard candidate.
- 80-84: Solid, attractive, authentic campaign postcard.
- 70-79: Serviceable documentary photo, but flat lighting, cluttered framing, or ordinary composition—keep searching if possible.
- <70: Unsuitable for automatic campaign selection (dreary, cluttered, non-postcard snapshot, B&W archival document, or poor crop).

Return ONLY valid JSON matching this schema:
{
  "isGenuinePhotograph": true,
  "scores": {
    "visualBeauty": 0,
    "composition": 0,
    "lightingAndColor": 0,
    "localIdentity": 0,
    "mosaicPotential": 0,
    "postcardShareability": 0,
    "mobilePresentation": 0
  },
  "visualStrengths": ["string"],
  "visualWeaknesses": ["string"],
  "recommendedCropAdjustment": "keep_proposed_crop | shift_up | shift_down | shift_left | shift_right | tighter_on_subject",
  "primarySubject": "concise description of actual photographed hero subject",
  "essentialDistinguishingFeatures": ["feature 1", "feature 2"],
  "dominantColorRelationships": "how the key colors interact",
  "recognizableSilhouette": "what bold shape reads in 0.5s",
  "recommendedMosaicStyle": "OBJECT | LANDMARK | SCENIC",
  "recommendedMosaicComposition": "how G2 should frame the playable pixel-art mosaic while staying faithful to this exact photo",
  "backgroundElementsToSimplify": ["clutter G2 may simplify"],
  "featuresNeverToInvent": ["non-existent mountains/towers/elements G2 must never invent"],
  "recommendation": "STRONG_SELECT | ACCEPTABLE_SELECT | HOLD_AS_ALTERNATIVE | REJECT_FIND_BETTER",
  "evaluationConfidence": "high | medium | low"
}`;
}

export async function generateNumberedContactSheet(entries, previewsDir) {
  const shown = entries.slice(0, 24);
  const cols = 3;
  const cellW = 320;
  const cellH = 210;
  const composites = [];

  for (let i = 0; i < shown.length; i += 1) {
    const thumb = await sharp(shown[i].buffer)
      .rotate()
      .resize(cellW - 8, cellH - 8, { fit: 'cover' })
      .jpeg({ quality: 80 })
      .toBuffer();
    const labelSvg = Buffer.from(
      `<svg width="${cellW - 8}" height="32">
        <rect x="0" y="0" width="${cellW - 8}" height="32" fill="black" opacity="0.72"/>
        <text x="8" y="21" font-size="14" font-family="Arial, sans-serif" font-weight="bold" fill="white">#${i + 1} · ${shown[i].candidate.id.slice(-10)}</text>
      </svg>`,
    );
    const left = (i % cols) * cellW + 4;
    const top = Math.floor(i / cols) * cellH + 4;
    composites.push({ input: thumb, left, top });
    composites.push({ input: labelSvg, left, top });
  }

  const outPath = path.join(previewsDir, 'contact-sheet.png');
  fs.mkdirSync(previewsDir, { recursive: true });
  await sharp({
    create: {
      width: cols * cellW,
      height: Math.max(1, Math.ceil(shown.length / cols)) * cellH,
      channels: 3,
      background: '#fffaf0',
    },
  })
    .composite(composites)
    .png()
    .toFile(outPath);
  return outPath;
}
