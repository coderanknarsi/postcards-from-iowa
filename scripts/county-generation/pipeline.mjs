// Project G1 — End-to-End County Research & Photography Selection Pipeline Orchestrator
// Stages A -> J: Research, Multi-Source Discovery, Authenticity/Rights, Official Geo Verification,
// Technical Quality & Cropping, Deduplication, 3-Round Gemini Vision Scoring, Collection Optimization,
// Mosaic Briefs, Three-Peak Ordering, Developer Preference Calibration, and Staging Reports.
import fs from 'node:fs';
import {
  VISION_CONFIG,
  VISION_RUBRIC_VERSION,
  getCountyWorkingDir,
} from './config.mjs';
import {
  GEO_STATUS,
  haversineKm,
  loadOfficialCountyBoundaries,
  verifyCandidateGeography,
} from './geo.mjs';
import {
  AUTHENTICITY_STATUS,
  RIGHTS_STATUS,
  verifyPhotographAuthenticity,
  verifyPhotographRights,
} from './rights.mjs';
import { conductCountyResearch } from './research.mjs';
import { PROVIDER_PIPELINE, runMultiSourceDiscovery } from './providers/index.mjs';
import {
  TECH_STATUS,
  acquireCandidateBuffer,
  evaluateTechnicalQualityAndCrop,
} from './technicalQuality.mjs';
import { attemptPhotographRecovery } from './photoRecovery.mjs';
import { scoreSubjectPotential } from './subjectScoring.mjs';
import {
  checkGeminiVisionAvailability,
  evaluateShortlistWithVision,
} from './visionEvaluator.mjs';
import { buildCampaignVarietyIndex } from './campaignIndex.mjs';
import {
  deduplicateCandidates,
  reconcileReviewDecisions,
  selectOptimalCountyCollection,
} from './collectionOptimizer.mjs';
import { writeAllStagingOutputs } from './reportGenerator.mjs';

export async function runCountyGenerationPipeline({
  state = 'IA',
  county,
  resume = false,
  noVision = false,
  offline = false,
  maxVision = VISION_CONFIG.maxShortlistedEvaluations,
  maxLiveVisionRequests = VISION_CONFIG.maxLiveRequestsIncludingRetries,
  outDir = null,
  customLocalDir = null,
  customCommunityManifest = null,
  providerOverrides = null,
  refreshProviders = [],
  importedScoresMap = null,
  reconsiderIds = [],
  skipCampaignIndex = false,
  visionAvailabilityOverride = null,
  visionFetchImpl = undefined,
}) {
  if (!county) {
    throw new Error('Missing required --county argument (e.g. --state IA --county Clay)');
  }

  const timings = {};
  const markTime = async (label, fn) => {
    const t0 = Date.now();
    const res = await fn();
    timings[label] = Date.now() - t0;
    return res;
  };

  // 1. Load & validate official TIGERweb county geometry
  const geoIndex = await markTime('loadOfficialBoundariesMs', () =>
    loadOfficialCountyBoundaries(state, { offline }),
  );
  const countyRecord = geoIndex.findCounty(county);
  if (!countyRecord) {
    throw new Error(`County "${county}" not found in official ${state} county boundaries.`);
  }

  const dirs = getCountyWorkingDir(countyRecord.state, countyRecord.slug, outDir);
  fs.mkdirSync(dirs.root, { recursive: true });

  // 2. Stage A & C — Intelligent County Research (30–40 subjects + anchored search queries)
  const research = await markTime('countyResearchMs', () =>
    conductCountyResearch(countyRecord, { offline }),
  );
  countyRecord.extraCommunities = research.communities || [];

  // 2b. Section 15 Campaign-Wide Variety Index + G1.5 Independent Subject Potential Scoring (independent of photo availability!)
  const campaignIndex = skipCampaignIndex
    ? null
    : await markTime('campaignVarietyIndexMs', () => buildCampaignVarietyIndex());

  await markTime('subjectPotentialScoringMs', () => {
    for (const subj of research.subjects || []) {
      subj.subjectScore = scoreSubjectPotential(subj, countyRecord, campaignIndex);
    }
  });

  // 3. Stage B — Multi-Source Photograph Discovery (8 providers in priority order, resumable)
  const discovery = await markTime('multiSourceDiscoveryMs', () =>
    runMultiSourceDiscovery({
      countyRecord,
      research,
      dirs,
      resume,
      offline,
      customLocalDir,
      customCommunityManifest,
      providerOverrides,
      refreshProviders,
    }),
  );

  // Deduplicate identical candidate IDs across overlapping discovery queries
  const dedupedDiscoveryMap = new Map();
  for (const cand of discovery.candidates) {
    if (!dedupedDiscoveryMap.has(cand.id)) {
      dedupedDiscoveryMap.set(cand.id, cand);
    } else {
      const existing = dedupedDiscoveryMap.get(cand.id);
      existing.hintSubjectIds = [
        ...new Set([...(existing.hintSubjectIds || []), ...(cand.hintSubjectIds || [])]),
      ];
    }
  }
  const uniqueRawCandidates = [...dedupedDiscoveryMap.values()];

  // 4. Stages D, E & F — Authenticity, Rights, Official Geography & Native Technical Quality BEFORE spending Vision budget
  const preVision = await markTime('verificationAndTechQualityMs', async () => {
    const eligiblePreDedup = [];
    const rejected = [];
    const permissionLeads = [];

    for (const candidate of uniqueRawCandidates) {
      const matchedSubject = matchBestSubject(candidate, research.subjects, countyRecord);

      // Stage E.1: Rights check (catches PERMISSION_NEEDED tourism leads & NC/ND licenses early without downloading restricted photos)
      const rights = verifyPhotographRights(candidate);
      if (rights.status === RIGHTS_STATUS.PERMISSION_NEEDED) {
        permissionLeads.push({
          candidate,
          subject: matchedSubject,
          stage: 'RIGHTS_PERMISSION_NEEDED',
          rights,
          reason: rights.reasons.join('; '),
        });
        continue;
      }
      if (rights.status !== RIGHTS_STATUS.ELIGIBLE) {
        rejected.push({
          candidate,
          subject: matchedSubject,
          stage: `RIGHTS_${rights.status}`,
          rights,
          reason: rights.reasons.join('; '),
        });
        continue;
      }

      // Stage E.2: Genuine photograph authenticity check (rejects illustrations, AI art, maps, orthophotos, ISS orbital views, halftone vintage cards)
      const authenticity = verifyPhotographAuthenticity(candidate);
      if (authenticity.status !== AUTHENTICITY_STATUS.AUTHENTIC_PHOTO) {
        rejected.push({
          candidate,
          subject: matchedSubject,
          stage: `AUTHENTICITY_${authenticity.status}`,
          authenticity,
          rights,
          reason: authenticity.reasons.join('; '),
        });
        continue;
      }

      // Stage D: Official EPSG:4326 County Geographic & Subject/Event Verification
      const geography = verifyCandidateGeography(candidate, matchedSubject, countyRecord, geoIndex);
      if (geography.status !== GEO_STATUS.VERIFIED) {
        rejected.push({
          candidate,
          subject: matchedSubject,
          stage: `GEO_${geography.status}`,
          geography,
          authenticity,
          rights,
          reason:
            geography.contradictions.join('; ') ||
            `Geographic status ${geography.status} blocked automatic acceptance`,
        });
        continue;
      }

      // Stage F: Acquire image into isolated staging cache & evaluate native dimensions, sharpness, exposure, and subject-aware crop
      let buffer;
      try {
        buffer = await acquireCandidateBuffer(candidate, dirs.imageCacheDir, { offline });
      } catch (err) {
        rejected.push({
          candidate,
          subject: matchedSubject,
          stage: `TECH_${TECH_STATUS.DOWNLOAD_FAILED}`,
          geography,
          authenticity,
          rights,
          reason: `Staging image retrieval failed: ${err.message}`,
        });
        continue;
      }

      const technical = await evaluateTechnicalQualityAndCrop(candidate, buffer, {
        previewsDir: dirs.previewsDir,
      });
      if (
        technical.status !== TECH_STATUS.ELIGIBLE &&
        technical.status !== TECH_STATUS.ACCEPTABLE_WITH_NOTES
      ) {
        rejected.push({
          candidate,
          subject: matchedSubject,
          stage: `TECH_${technical.status}`,
          geography,
          authenticity,
          rights,
          technical,
          reason: (technical.reasons || []).join('; ') || `Technical quality status ${technical.status}`,
        });
        continue;
      }

      eligiblePreDedup.push({
        candidate,
        subject: matchedSubject,
        displayTitle: geography.resolvedDisplayTitle || matchedSubject?.name || candidate.title,
        displayTown: geography.resolvedDisplayTown || matchedSubject?.town || countyRecord.seat,
        geography,
        authenticity,
        rights,
        technical,
        recovery: null,
        buffer,
      });
    }

    // Exact SHA-256 duplicate removal & perceptual near-duplicate detection BEFORE recovery & Vision budget!
    const dedup = deduplicateCandidates(eligiblePreDedup);
    for (const dup of dedup.exactDuplicatesRejected) {
      rejected.push({
        candidate: dup.candidate,
        subject: null,
        stage: 'DUPLICATE_EXACT_SHA256',
        reason: dup.reason,
      });
    }

    // G1.5 Section 8: Non-destructive staged photography recovery & subject-aware crop optimization
    for (const entry of dedup.uniqueCandidates) {
      const priorHint = importedScoresMap?.[entry.candidate.id]?.recommendedCropAdjustment || '';
      try {
        entry.recovery = await attemptPhotographRecovery({
          entry,
          buffer: entry.buffer,
          previewsDir: dirs.previewsDir,
          priorHint,
        });
      } catch {
        entry.recovery = null;
      }
    }

    return {
      uniqueEligible: dedup.uniqueCandidates,
      nearDuplicateGroups: dedup.nearDuplicateGroups,
      rejected,
      permissionLeads,
    };
  });

  // 5. Stage G & Section 12 — Gemini Vision Photography Evaluation (<= 40 shortlisted, <= 40 total live requests incl. retries)
  const visionSummary = await markTime('visionEvaluationMs', async () => {
    const availability =
      visionAvailabilityOverride ||
      (await checkGeminiVisionAvailability({
        noVision,
        offline,
        visionLedgerPath: dirs.files.visionLedger,
      }));

    const evalOut = await evaluateShortlistWithVision({
      eligibleEntries: preVision.uniqueEligible,
      countyRecord,
      dirs,
      visionAvailability: availability,
      maxEvaluations: maxVision,
      maxLiveRequests: maxLiveVisionRequests,
      importedScoresMap,
      fetchImpl: visionFetchImpl,
    });

    for (const entry of preVision.uniqueEligible) {
      entry.vision = evalOut.resultsById.get(entry.candidate.id) || null;
      // Release raw image buffer from memory once previews, recovery & Vision evaluation finish
      delete entry.buffer;
    }

    return {
      rubricVersion: VISION_RUBRIC_VERSION,
      availability: {
        available: availability.available,
        credentialPresent: availability.credentialPresent,
        credentialSource: availability.credentialSource || null,
        model: availability.model || null,
        reason: availability.reason || '',
      },
      ledger: evalOut.ledger,
      shortlistIds: evalOut.shortlistIds,
      contactSheetPath: evalOut.contactSheetPath,
    };
  });

  // 6. Section 20 — Reconcile saved developer review decisions (preserving valid approvals, invalidating changed photos/crops/rights/geo)
  const reviewReconciliation = reconcileReviewDecisions({
    decisionsPath: dirs.files.decisions,
    evaluatedPool: preVision.uniqueEligible,
    reconsiderIds,
  });

  // 8. Stages H, I, J & Section 19 — County-Wide Collection Optimization, Three-Peak Ordering, Mosaic Briefs & Local Photo Requests
  const collectionResult = await markTime('collectionOptimizationMs', async () =>
    selectOptimalCountyCollection({
      uniqueCandidates: preVision.uniqueEligible,
      research,
      countyRecord,
      campaignIndex,
      reviewManifest: reviewReconciliation.manifest,
    }),
  );

  // 9. Compute per-provider summary table
  const selectedIds = new Set(
    collectionResult.orderedLineup.filter((s) => s.selected).map((s) => s.selected.candidate.id),
  );
  const providerTable = (providerOverrides || PROVIDER_PIPELINE).map((p) => {
    const sum = discovery.providerSummaries.find((s) => s.provider === p.key) || {
      status: 'NOT_RUN',
      candidatesFound: 0,
    };
    const found = uniqueRawCandidates.filter((c) => c.provider === p.key).length;
    const eligible = preVision.uniqueEligible.filter((e) => e.candidate.provider === p.key).length;
    const rejected = preVision.rejected.filter((r) => r.candidate.provider === p.key).length;
    const perm = preVision.permissionLeads.filter((l) => l.candidate.provider === p.key).length;
    const visPending = preVision.uniqueEligible.filter(
      (e) => e.candidate.provider === p.key && e.vision?.status === 'VISUAL_REVIEW_PENDING',
    ).length;
    const selected = preVision.uniqueEligible.filter(
      (e) => e.candidate.provider === p.key && selectedIds.has(e.candidate.id),
    ).length;
    return {
      provider: p.key,
      label: p.label,
      status: sum.status,
      tested: Boolean(sum.tested),
      found,
      eligible,
      rejected,
      pendingReview: perm + visPending,
      selected,
    };
  });

  // 10. Write all JSON manifests, Markdown reports, and offline HTML Visual Review
  await markTime('reportGenerationMs', async () =>
    writeAllStagingOutputs({
      dirs,
      countyRecord,
      research,
      discovery: { ...discovery, candidates: uniqueRawCandidates },
      verifiedEntries: preVision.uniqueEligible,
      rejectedEntries: preVision.rejected,
      permissionLeads: preVision.permissionLeads,
      visionSummary,
      collectionResult,
      reviewReconciliation,
      providerTable,
      timings,
    }),
  );

  return {
    countyRecord,
    dirs,
    research,
    discovery,
    verifiedEntries: preVision.uniqueEligible,
    rejectedEntries: preVision.rejected,
    permissionLeads: preVision.permissionLeads,
    visionSummary,
    collectionResult,
    reviewReconciliation,
    providerTable,
    timings,
  };
}

/**
 * Matches a discovered photograph candidate to its most specific researched county subject.
 */
export function matchBestSubject(candidate, subjects, countyRecord) {
  if (!subjects || subjects.length === 0) return null;

  if (candidate.preferredSubjectId) {
    const direct = subjects.find((s) => s.id === candidate.preferredSubjectId);
    if (direct) return direct;
  }

  const text = `${candidate.title || ''} ${candidate.actualSubject || ''} ${candidate.description || ''} ${(candidate.categories || []).join(' ')} ${candidate.taxonName || ''}`;
  const lower = text.toLowerCase();

  let bestSubject = null;
  let bestScore = -1;

  const isBiologicalObs = candidate.provider === 'inaturalist' || Boolean(candidate.taxonName);
  const collapsedLower = lower.replace(/[^a-z0-9]+/g, '');

  for (const subj of subjects) {
    if (isBiologicalObs && subj.category !== 'nature') continue;
    let score = 0;

    // 1. Exact subject name match
    if (lower.includes(subj.name.toLowerCase())) score += 85;

    // 2. Specific requiredEventTerms / matchKeywords / aliases (longer specific phrases score higher!)
    for (const term of [
      ...(subj.requiredEventTerms || []),
      ...(subj.matchKeywords || []),
      ...(subj.aliases || []),
    ]) {
      const clean = String(term || '').trim().toLowerCase();
      const collapsedTerm = clean.replace(/[^a-z0-9]+/g, '');
      if (
        (clean.length >= 3 && lower.includes(clean)) ||
        (collapsedTerm.length >= 10 && collapsedLower.includes(collapsedTerm))
      ) {
        score += 35 + Math.min(35, clean.length);
      }
    }

    // 3. Accepted wildlife / flora taxa match (iNaturalist etc.)
    if (isBiologicalObs) {
      if (Array.isArray(subj.acceptedTaxa) && subj.acceptedTaxa.length > 0) {
        for (const taxon of subj.acceptedTaxa) {
          if (
            String(candidate.taxonName || '').toLowerCase().includes(taxon.toLowerCase()) ||
            lower.includes(taxon.toLowerCase())
          ) {
            score += 110;
          }
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestSubject = subj;
      }
      continue;
    }

    // 4. Town name match (especially outer communities like Peterson, Everly, Royal, Dickens, Webb)
    if (subj.town && lower.includes(subj.town.toLowerCase())) {
      score += subj.town.toLowerCase() !== (countyRecord.seat || '').toLowerCase() ? 22 : 6;
    }

    // 5. Close GPS proximity for point landmarks (<= 700m)
    if (
      Number.isFinite(candidate.lat) &&
      Number.isFinite(candidate.lon) &&
      Number.isFinite(subj.lat) &&
      Number.isFinite(subj.lon) &&
      !subj.isAreaWide
    ) {
      const distKm = haversineKm(candidate.lat, candidate.lon, subj.lat, subj.lon);
      if (distKm <= 0.65) score += 20;
    }

    // 6. Discovery query hint tie-breaker
    if ((candidate.hintSubjectIds || []).includes(subj.id)) {
      score += 12;
    }

    if (score > bestScore) {
      bestScore = score;
      bestSubject = subj;
    }
  }

  return bestScore > 0 ? bestSubject : subjects[0];
}
