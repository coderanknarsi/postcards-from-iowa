// Stages H, I, J, 19 & 20 — County-Wide Collection Optimizer, Three-Peak Ordering,
// Photograph-Locked Mosaic Briefs, Local Photography Requests & Developer Preference Calibration.
import fs from 'node:fs';
import {
  COLLECTION_CONFIG,
  THREE_PEAK_WAVE,
  VISION_CONFIG,
} from './config.mjs';
import { classifySubjectArchetype, evaluateCampaignVarietyImpact } from './campaignIndex.mjs';
import { hammingDistanceHex, labDistance } from './technicalQuality.mjs';
import {
  APPROVAL_STATUS,
  CONTENT_STATUS,
  classifySubjectContentStatus,
  evaluateCountyProductionReadiness,
  scoreSubjectPotential,
} from './subjectScoring.mjs';

export const REVIEW_DECISION_TYPES = {
  APPROVE: 'APPROVE',
  REJECT: 'REJECT',
  FIND_BETTER_PHOTO: 'FIND_BETTER_PHOTO',
  KEEP_SUBJECT_CHANGE_PHOTO: 'KEEP_SUBJECT_CHANGE_PHOTO',
  CHANGE_SUBJECT: 'CHANGE_SUBJECT',
};

/**
 * Loads existing developer review decisions and validates cached approvals against current candidate
 * photo SHA-256, crop fingerprint, license/attribution, and geographic verification status.
 */
export function reconcileReviewDecisions({
  decisionsPath,
  evaluatedPool,
  reconsiderIds = [],
}) {
  let doc = {
    schemaVersion: '1.0.0',
    updatedAt: null,
    decisions: {},
    calibrationHistory: [],
  };
  if (decisionsPath && fs.existsSync(decisionsPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(decisionsPath, 'utf8'));
      doc = {
        schemaVersion: parsed.schemaVersion || '1.0.0',
        updatedAt: parsed.updatedAt || null,
        decisions: parsed.decisions || {},
        calibrationHistory: Array.isArray(parsed.calibrationHistory) ? parsed.calibrationHistory : [],
      };
    } catch {
      // Fresh decisions manifest
    }
  }

  const reconsiderSet = new Set(reconsiderIds);
  const byId = new Map(evaluatedPool.map((e) => [e.candidate.id, e]));
  const activeDecisions = {};
  const invalidatedApprovals = [];

  for (const [candId, dec] of Object.entries(doc.decisions)) {
    if (reconsiderSet.has(candId)) {
      invalidatedApprovals.push({ candidateId: candId, reason: 'Developer explicitly requested reconsideration' });
      continue;
    }

    if (dec.decision === REVIEW_DECISION_TYPES.APPROVE) {
      const live = byId.get(candId);
      if (!live) {
        invalidatedApprovals.push({ candidateId: candId, reason: 'Approved candidate no longer present in discovery pool' });
        continue;
      }
      const reasons = [];
      if (dec.lockedPhotoSha256 && dec.lockedPhotoSha256 !== live.technical?.sha256) {
        reasons.push('Original photograph bytes/SHA-256 changed');
      }
      const activeCropFp =
        (live.recovery?.applied && live.recovery?.useRecoveredVersion !== false && live.recovery?.improvedCropFingerprint) ||
        live.technical?.cropProposal?.cropFingerprint;
      if (dec.lockedCropFingerprint && dec.lockedCropFingerprint !== activeCropFp) {
        reasons.push('Approved mobile crop changed');
      }
      if (dec.lockedAttribution && dec.lockedAttribution !== live.rights?.record?.requiredAttribution) {
        reasons.push('Source or required attribution changed materially');
      }
      if (live.rights?.status !== 'ELIGIBLE') {
        reasons.push(`Rights eligibility changed to ${live.rights?.status}`);
      }
      if (live.geography?.status !== 'VERIFIED') {
        reasons.push(`Geographic verification changed to ${live.geography?.status}`);
      }
      if (reasons.length > 0) {
        invalidatedApprovals.push({ candidateId: candId, reason: reasons.join('; ') });
        activeDecisions[candId] = {
          ...dec,
          decision: 'APPROVAL_INVALIDATED',
          invalidationReason: reasons.join('; '),
        };
        continue;
      }
    }
    activeDecisions[candId] = dec;
  }

  return {
    manifest: { ...doc, decisions: activeDecisions },
    invalidatedApprovals,
  };
}

/**
 * Deduplicates exact SHA-256 matches and clusters perceptual near-duplicates (dHash <= 10).
 */
export function deduplicateCandidates(pool) {
  const sorted = [...pool].sort((a, b) => {
    const scoreA = a.vision?.totalScore ?? a.technical?.technicalScore ?? 0;
    const scoreB = b.vision?.totalScore ?? b.technical?.technicalScore ?? 0;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return String(a.candidate.id).localeCompare(String(b.candidate.id));
  });

  const seenSha = new Map();
  const exactDuplicatesRejected = [];
  const uniqueList = [];

  for (const item of sorted) {
    const sha = item.technical?.sha256;
    if (sha && seenSha.has(sha)) {
      exactDuplicatesRejected.push({
        candidate: item.candidate,
        duplicateOf: seenSha.get(sha),
        reason: `Exact SHA-256 file duplicate of ${seenSha.get(sha)}`,
      });
      continue;
    }
    if (sha) seenSha.set(sha, item.candidate.id);
    uniqueList.push(item);
  }

  // Flag perceptual near-duplicates across remaining unique files
  const nearDuplicateGroups = [];
  for (let i = 0; i < uniqueList.length; i += 1) {
    uniqueList[i].nearDuplicates = [];
  }
  for (let i = 0; i < uniqueList.length; i += 1) {
    const hA = uniqueList[i].technical?.dHash;
    if (!hA) continue;
    for (let j = i + 1; j < uniqueList.length; j += 1) {
      const hB = uniqueList[j].technical?.dHash;
      if (!hB) continue;
      const dist = hammingDistanceHex(hA, hB);
      if (dist <= 10) {
        uniqueList[i].nearDuplicates.push({ id: uniqueList[j].candidate.id, hammingDistance: dist });
        uniqueList[j].nearDuplicates.push({ id: uniqueList[i].candidate.id, hammingDistance: dist });
        nearDuplicateGroups.push({
          primaryId: uniqueList[i].candidate.id,
          nearDuplicateId: uniqueList[j].candidate.id,
          hammingDistance: dist,
        });
      }
    }
  }

  return {
    uniqueCandidates: uniqueList,
    exactDuplicatesRejected,
    nearDuplicateGroups,
  };
}

/**
 * Stage H — Selects the strongest COUNTY-WIDE COLLECTION of up to 10 distinct subjects
 * using bounded beam search + deterministic local swap optimization.
 * Never lowers quality below threshold (80) or accepts unverified geography/rights to fill 10 slots!
 */
export function selectOptimalCountyCollection({
  uniqueCandidates,
  research,
  countyRecord,
  campaignIndex = null,
  reviewManifest = null,
  minAutoScore = VISION_CONFIG.thresholds.acceptableCampaign,
}) {
  const decisions = reviewManifest?.decisions || {};
  const rejectedSubjectIds = new Set();
  const changePhotoSubjectIds = new Set();

  for (const [, dec] of Object.entries(decisions)) {
    if (dec.decision === REVIEW_DECISION_TYPES.CHANGE_SUBJECT && dec.subjectId) {
      rejectedSubjectIds.add(dec.subjectId);
    }
    if (
      (dec.decision === REVIEW_DECISION_TYPES.FIND_BETTER_PHOTO ||
        dec.decision === REVIEW_DECISION_TYPES.KEEP_SUBJECT_CHANGE_PHOTO) &&
      dec.subjectId
    ) {
      changePhotoSubjectIds.add(dec.subjectId);
    }
  }

  // Ensure every researched subject has an independent Subject Potential Score (never reduced by missing photography!)
  for (const subj of research?.subjects || []) {
    if (!subj.subjectScore) {
      subj.subjectScore = scoreSubjectPotential(subj, countyRecord, campaignIndex);
    }
  }

  // Group qualifying candidates by subjectId
  const bySubject = new Map();
  const excludedForScoreOrDecision = [];

  for (const entry of uniqueCandidates) {
    const cid = entry.candidate.id;
    const sid = entry.subject?.id;
    if (!sid) continue;

    const dec = decisions[cid];
    if (
      dec?.decision === REVIEW_DECISION_TYPES.REJECT ||
      dec?.decision === REVIEW_DECISION_TYPES.FIND_BETTER_PHOTO ||
      dec?.decision === REVIEW_DECISION_TYPES.KEEP_SUBJECT_CHANGE_PHOTO ||
      rejectedSubjectIds.has(sid)
    ) {
      excludedForScoreOrDecision.push({
        entry,
        reason: `Excluded by developer review decision (${dec?.decision || 'CHANGE_SUBJECT'})`,
      });
      continue;
    }

    const isHumanApproved = dec?.decision === REVIEW_DECISION_TYPES.APPROVE;
    const variety = evaluateCampaignVarietyImpact(entry.subject, entry.technical?.sha256, campaignIndex);
    entry.campaignVariety = variety;
    if (variety.exactCampaignPhotoReuse) {
      excludedForScoreOrDecision.push({
        entry,
        reason: variety.warnings[0],
      });
      continue;
    }

    // Require actual completed Vision (or imported manual) score >= minAutoScore, OR explicit human APPROVE!
    // Candidates with VISUAL_REVIEW_PENDING are never auto-promoted as scored winners.
    const visionScore = entry.vision?.totalScore;
    if (!isHumanApproved) {
      if (typeof visionScore !== 'number') {
        excludedForScoreOrDecision.push({
          entry,
          reason: `Visual evaluation pending (${entry.vision?.status || 'UNSCORED'}) — awaiting Vision or manual review`,
        });
        continue;
      }
      if (entry.vision?.isGenuinePhotographConfirmed === false) {
        excludedForScoreOrDecision.push({
          entry,
          reason: 'Flagged during visual inspection as non-photographic / archival scan graphic',
        });
        continue;
      }
      if (visionScore < minAutoScore) {
        excludedForScoreOrDecision.push({
          entry,
          reason: `Vision quality score ${visionScore}/100 is below automatic campaign threshold (${minAutoScore}/100)`,
        });
        continue;
      }
    }

    const priorityBoost = entry.candidate.priorityFlag ? 3.5 : entry.candidate.provider === 'local_developer' ? 2.0 : 0;
    const approvalBoost = isHumanApproved ? 500 : 0;
    entry.effectiveRankScore = Number(
      ((visionScore ?? 85) + priorityBoost + (variety.varietyAdjustment || 0) + approvalBoost).toFixed(2),
    );
    entry.isHumanApproved = isHumanApproved;

    if (!bySubject.has(sid)) bySubject.set(sid, []);
    bySubject.get(sid).push(entry);
  }

  // Sort alternatives within each subject deterministically
  const subjectWinners = [];
  const alternativesBySubject = {};

  for (const [sid, list] of bySubject.entries()) {
    list.sort((a, b) => {
      if (b.effectiveRankScore !== a.effectiveRankScore) return b.effectiveRankScore - a.effectiveRankScore;
      if ((b.vision?.totalScore || 0) !== (a.vision?.totalScore || 0)) {
        return (b.vision?.totalScore || 0) - (a.vision?.totalScore || 0);
      }
      return String(a.candidate.id).localeCompare(String(b.candidate.id));
    });
    subjectWinners.push(list[0]);
    alternativesBySubject[sid] = list.slice(1, 4);
  }

  // Also record sub-80 (70..79) evaluated alternatives for human comparison without auto-selecting them!
  for (const entry of uniqueCandidates) {
    const sid = entry.subject?.id;
    const score = entry.vision?.totalScore;
    if (!sid || typeof score !== 'number' || score < 70 || score >= minAutoScore) continue;
    alternativesBySubject[sid] = alternativesBySubject[sid] || [];
    if (alternativesBySubject[sid].length < 3 && !alternativesBySubject[sid].some((x) => x.candidate.id === entry.candidate.id)) {
      alternativesBySubject[sid].push(entry);
    }
  }

  // Deterministic ordering of candidate subjects before Bounded Beam Search
  subjectWinners.sort((a, b) => {
    if (b.effectiveRankScore !== a.effectiveRankScore) return b.effectiveRankScore - a.effectiveRankScore;
    return String(a.subject.id).localeCompare(String(b.subject.id));
  });

  const targetK = Math.min(COLLECTION_CONFIG.targetCount, subjectWinners.length);
  const selectedEntries = runBoundedBeamCollectionSearch(subjectWinners, targetK, countyRecord);

  // Explain why any higher-raw-score subject was passed over in favor of collection diversity
  const selectedIds = new Set(selectedEntries.map((e) => e.candidate.id));
  const passedOverHighScorers = subjectWinners
    .filter((e) => !selectedIds.has(e.candidate.id))
    .map((e) => ({
      candidateId: e.candidate.id,
      subjectId: e.subject.id,
      subjectName: e.subject.name,
      category: e.subject.category,
      photoScore: e.vision?.totalScore ?? null,
      reasonExcludedFromTop10: explainCollectionExclusion(e, selectedEntries),
    }));

  // Stage J — Order selected entries into Three-Peak Rolling Wave (positions 1..10)
  const orderedLineup = orderLineupIntoThreePeakWave(selectedEntries, countyRecord);

  // Stage I & G1.5 Sections 5, 9, 10, 11 — Attach dual G2 creative briefs, content statuses, independent approval statuses,
  // and populate remaining wave slots with the strongest diverse COMMUNITY_WANTED county subjects
  const leadsBySubject = new Map();
  for (const lead of research?.tourismLeads || []) {
    if (lead.subjectId) leadsBySubject.set(lead.subjectId, lead);
  }

  const bestPhotoBySubjectId = new Map();
  for (const entry of uniqueCandidates) {
    const sid = entry.subject?.id;
    if (!sid) continue;
    const prev = bestPhotoBySubjectId.get(sid);
    if (!prev || (entry.vision?.totalScore ?? -1) > (prev.vision?.totalScore ?? -1)) {
      bestPhotoBySubjectId.set(sid, entry);
    }
  }

  // Build complete independent subject inventory across ALL researched subjects (Section 4 & 5)
  const subjectInventory = (research?.subjects || []).map((subj) => {
    const sScore = subj.subjectScore || scoreSubjectPotential(subj, countyRecord, campaignIndex);
    const bestWin = bySubject.get(subj.id)?.[0] || null;
    const bestAny = bestWin || bestPhotoBySubjectId.get(subj.id) || null;
    const cls = classifySubjectContentStatus({
      subject: subj,
      subjectScore: sScore,
      bestEligiblePhoto: bestWin,
      minPhotoScore: minAutoScore,
    });
    return {
      subjectId: subj.id,
      subjectName: subj.name,
      displayTitle: bestWin?.geography?.resolvedDisplayTitle || bestWin?.displayTitle || subj.name,
      town: bestWin?.geography?.resolvedDisplayTown || bestWin?.displayTown || subj.town || countyRecord.seat,
      category: subj.category,
      season: subj.season || 'all',
      finaleCandidate: Boolean(subj.finaleCandidate),
      subjectPotentialScore: sScore.totalScore,
      subjectPotentialTier: sScore.tier,
      subjectScoreBreakdown: sScore.breakdown,
      subjectScoreReasoning: sScore.reasoning,
      photographyQualityScore: bestAny?.vision?.totalScore ?? null,
      geographicVerification: bestAny?.geography?.verificationLevel || bestAny?.geography?.status || 'NO_PHOTOGRAPH',
      rightsStatus: bestAny?.rights?.status || 'NO_PHOTOGRAPH',
      photographAvailability: bestWin
        ? 'ELIGIBLE_PHOTO_AVAILABLE'
        : bestAny
          ? 'ONLY_BELOW_THRESHOLD_OR_PENDING'
          : 'UNAVAILABLE',
      mosaicPotential: sScore.breakdown.mosaicPotential,
      collectionContribution: sScore.breakdown.varietyContribution,
      contentStatus: cls.contentStatus,
      approvalStatus: cls.approvalStatus,
      classificationReason: cls.reason,
      recommendedAction: cls.recommendedAction,
      bestCandidateId: bestWin?.candidate?.id || bestAny?.candidate?.id || null,
    };
  });

  // 1. Annotate every PHOTO_READY slot with honest geo title/town, independent subject score, content/approval status, and PHOTO_REFERENCE brief
  const usedSubjectIds = new Set();
  const usedCategories = {};
  const fairSeriesCount = { count: 0 };

  for (const slot of orderedLineup) {
    if (slot.selected) {
      const e = slot.selected;
      const sScore = e.subject.subjectScore || scoreSubjectPotential(e.subject, countyRecord, campaignIndex);
      slot.displayTitle = e.geography?.resolvedDisplayTitle || e.displayTitle || e.subject.name;
      slot.displayTown = e.geography?.resolvedDisplayTown || e.displayTown || e.subject.town || countyRecord.seat;
      slot.subjectScore = sScore;
      slot.contentStatus = CONTENT_STATUS.PHOTO_READY;
      slot.approvalStatus = e.isHumanApproved ? APPROVAL_STATUS.APPROVED : APPROVAL_STATUS.PENDING_REVIEW;
      slot.proposedSubject = {
        id: e.subject.id,
        name: e.subject.name,
        displayTitle: slot.displayTitle,
        town: slot.displayTown,
        category: e.subject.category,
        season: e.subject.season || 'all',
        localSignificance: e.subject.localSignificance || '',
        historicalRelevance: e.subject.historicalRelevance || '',
        supportingUrls: e.subject.supportingUrls || [],
      };
      slot.mosaicBrief = buildPhotographLockedMosaicBrief(e, slot);
      slot.postcardsWanted = null;
      usedSubjectIds.add(e.subject.id);
      usedCategories[e.subject.category] = (usedCategories[e.subject.category] || 0) + 1;
      if (/^clay-fair-/i.test(e.subject.id)) fairSeriesCount.count += 1;
    }
  }

  // 2. Assign strongest diverse COMMUNITY_WANTED subjects to unfilled slots (never lowering photo standards, reserving Lv 10 for County Finale!)
  const wantedPool = (research?.subjects || [])
    .filter((s) => !usedSubjectIds.has(s.id) && !rejectedSubjectIds.has(s.id))
    .map((subj) => {
      const sScore = subj.subjectScore || scoreSubjectPotential(subj, countyRecord, campaignIndex);
      const cls = classifySubjectContentStatus({
        subject: subj,
        subjectScore: sScore,
        bestEligiblePhoto: null,
        minPhotoScore: minAutoScore,
      });
      return { subj, sScore, cls };
    })
    .filter((item) => item.cls.contentStatus === CONTENT_STATUS.COMMUNITY_WANTED);

  const unfilledSlots = orderedLineup.filter((s) => !s.selected);
  // Assign Finale slot (10) first so the county's marquee Finale subject claims Level 10!
  const assignOrder = [
    ...unfilledSlots.filter((s) => s.position === 10),
    ...unfilledSlots.filter((s) => s.position !== 10),
  ];

  for (const slot of assignOrder) {
    if (wantedPool.length === 0) {
      slot.contentStatus = CONTENT_STATUS.BLOCKED;
      slot.approvalStatus = APPROVAL_STATUS.PENDING_REVIEW;
      slot.proposedSubject = null;
      slot.mosaicBrief = null;
      slot.postcardsWanted = null;
      continue;
    }

    let bestIdx = 0;
    let bestRank = -Infinity;
    for (let i = 0; i < wantedPool.length; i += 1) {
      const { subj, sScore } = wantedPool[i];
      let rank = sScore.totalScore;
      const isFairSub = /^clay-fair-/i.test(subj.id);

      if (slot.position === 10) {
        if (subj.finaleCandidate) rank += 35;
      } else {
        // Reserve non-Finale slots for broad county diversity rather than stacking multiple Clay County Fair sub-events!
        if (subj.finaleCandidate) rank -= 20;
        if (isFairSub && fairSeriesCount.count >= 1) rank -= 22;
      }

      const catUsed = usedCategories[subj.category] || 0;
      if (catUsed === 0) rank += 12;
      else if (catUsed >= 2) rank -= 10;

      if (subj.town && countyRecord?.seat && subj.town.toLowerCase() !== countyRecord.seat.toLowerCase()) {
        rank += 5;
      }
      if (leadsBySubject.has(subj.id)) rank += 4;

      if (rank > bestRank) {
        bestRank = rank;
        bestIdx = i;
      }
    }

    const picked = wantedPool.splice(bestIdx, 1)[0];
    const subj = picked.subj;
    const lead = leadsBySubject.get(subj.id) || null;
    slot.contentStatus = CONTENT_STATUS.COMMUNITY_WANTED;
    slot.approvalStatus = APPROVAL_STATUS.PENDING_REVIEW;
    slot.displayTitle = subj.name;
    slot.displayTown = subj.town || countyRecord.seat;
    slot.subjectScore = picked.sScore;
    slot.proposedSubject = {
      id: subj.id,
      name: subj.name,
      displayTitle: subj.name,
      town: slot.displayTown,
      category: subj.category,
      season: subj.season || 'all',
      localSignificance: subj.localSignificance || '',
      historicalRelevance: subj.historicalRelevance || '',
      supportingUrls: subj.supportingUrls || [],
    };
    slot.selectionReason = `High-potential ${countyRecord.label} subject (Subject Score ${picked.sScore.totalScore}/100, ${subj.category}) reserved as COMMUNITY_WANTED for Level ${slot.position} (${slot.difficulty}, ${slot.intendedBoardSize}) while awaiting an authentic local photograph.`;
    slot.mosaicBrief = buildOriginalResearchedMosaicBrief(subj, slot, countyRecord);
    slot.postcardsWanted = buildPostcardsWantedMetadata(subj, slot, countyRecord, lead);

    usedSubjectIds.add(subj.id);
    usedCategories[subj.category] = (usedCategories[subj.category] || 0) + 1;
    if (/^clay-fair-/i.test(subj.id)) fairSeriesCount.count += 1;
  }

  // Section 6 — Production Readiness Evaluation (8/2 rules, zero consecutive COMMUNITY_WANTED, Lv 1 & Lv 10 PHOTO_READY)
  const productionReadiness = evaluateCountyProductionReadiness(orderedLineup);

  // Section 19 & G1.5 13.D — Generate prioritized Local Photography / Developer Acquisition Requests
  const photographyRequests = generateLocalPhotographyRequests({
    orderedLineup,
    research,
    countyRecord,
    uniqueCandidates,
    changePhotoSubjectIds,
  });

  // Collection quality diagnostics (Section 22.F)
  const collectionDiagnostics = computeCollectionDiagnostics(orderedLineup, countyRecord);

  return {
    selectedCount: selectedEntries.length,
    targetCount: COLLECTION_CONFIG.targetCount,
    orderedLineup,
    subjectInventory,
    productionReadiness,
    alternativesBySubject,
    passedOverHighScorers,
    excludedForScoreOrDecision,
    photographyRequests,
    collectionDiagnostics,
  };
}

function scoreCollectionSubset(subset, countyRecord) {
  if (subset.length === 0) return 0;
  let total = 0;
  const catCounts = {};
  const towns = new Set();
  const seasons = new Set();
  const styles = new Set();
  const archetypes = {};

  for (const item of subset) {
    total += item.effectiveRankScore;
    const cat = item.subject.category;
    catCounts[cat] = (catCounts[cat] || 0) + 1;
    towns.add((item.subject.town || countyRecord.seat).toLowerCase());
    if (item.subject.season && item.subject.season !== 'all') seasons.add(item.subject.season);
    styles.add(item.vision?.recommendedMosaicStyle || item.subject.mosaicStyle || 'LANDMARK');
    const arch = classifySubjectArchetype(item.subject.name);
    archetypes[arch] = (archetypes[arch] || 0) + 1;
  }

  // Reward distinct showcase categories (+5.5 per distinct category up to 8)
  const distinctCats = Object.keys(catCounts).length;
  total += Math.min(8, distinctCats) * 5.5;

  // Penalize exceeding MAX_PER_CATEGORY (3)
  for (const count of Object.values(catCounts)) {
    if (count > COLLECTION_CONFIG.maxPerCategory) {
      total -= (count - COLLECTION_CONFIG.maxPerCategory) * 18;
    } else if (count === 3) {
      total -= 3.5;
    }
  }

  // Reward outer-county towns beyond county seat (+4.5 per non-seat community)
  const seatLower = (countyRecord.seat || '').toLowerCase();
  const outerTownCount = [...towns].filter((t) => t && t !== seatLower).length;
  total += outerTownCount * 4.5;

  // Reward seasonal & mosaic composition style variety (OBJECT / LANDMARK / SCENIC)
  total += seasons.size * 2.2 + styles.size * 3.0;

  // Penalize near-duplicate images or repetitive visual archetypes inside the same 10-level chapter
  for (let i = 0; i < subset.length; i += 1) {
    for (let j = i + 1; j < subset.length; j += 1) {
      const a = subset[i];
      const b = subset[j];
      if ((a.nearDuplicates || []).some((nd) => nd.id === b.candidate.id)) {
        total -= 35;
      }
      const palDist = paletteSimilarityDistance(a.technical?.dominantColors, b.technical?.dominantColors);
      if (palDist < 12) total -= 4.0;
    }
  }
  for (const [arch, count] of Object.entries(archetypes)) {
    if (arch !== 'distinct_local_feature' && count > 2) {
      total -= (count - 2) * 7.5;
    }
  }

  // Bonus if at least one strong Finale candidate (>=88 or finaleCandidate) is present
  if (subset.some((s) => s.subject.finaleCandidate || (s.vision?.totalScore || 0) >= 88)) {
    total += 6.0;
  }

  return Number(total.toFixed(3));
}

function runBoundedBeamCollectionSearch(candidates, targetK, countyRecord) {
  if (targetK <= 0) return [];
  if (candidates.length <= targetK) return [...candidates];

  const beamWidth = COLLECTION_CONFIG.beamWidth;
  let beam = [{ items: [], nextIdx: 0, score: 0 }];

  for (let step = 0; step < targetK; step += 1) {
    const nextBeam = [];
    for (const state of beam) {
      const maxStart = candidates.length - (targetK - step);
      for (let idx = state.nextIdx; idx <= maxStart; idx += 1) {
        const nextItems = [...state.items, candidates[idx]];
        nextBeam.push({
          items: nextItems,
          nextIdx: idx + 1,
          score: scoreCollectionSubset(nextItems, countyRecord),
        });
      }
    }
    nextBeam.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const idsA = a.items.map((x) => x.candidate.id).join(',');
      const idsB = b.items.map((x) => x.candidate.id).join(',');
      return idsA.localeCompare(idsB);
    });
    beam = nextBeam.slice(0, beamWidth);
  }

  // Deterministic 1-swap local refinement pass
  let best = beam[0].items;
  let bestScore = beam[0].score;
  const inBest = new Set(best.map((x) => x.candidate.id));

  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < best.length; i += 1) {
      for (const outsider of candidates) {
        if (inBest.has(outsider.candidate.id)) continue;
        const trial = [...best];
        trial[i] = outsider;
        const s = scoreCollectionSubset(trial, countyRecord);
        if (s > bestScore + 0.01) {
          inBest.delete(best[i].candidate.id);
          inBest.add(outsider.candidate.id);
          best = trial;
          bestScore = s;
          improved = true;
          break;
        }
      }
      if (improved) break;
    }
  }

  return best;
}

function explainCollectionExclusion(excludedEntry, selectedEntries) {
  const sameCat = selectedEntries.filter((s) => s.subject.category === excludedEntry.subject.category);
  if (sameCat.length >= COLLECTION_CONFIG.maxPerCategory) {
    return `Category "${excludedEntry.subject.category}" already reached cap of ${COLLECTION_CONFIG.maxPerCategory} stops (${sameCat.map((s) => s.subject.name).join(', ')})`;
  }
  const nearDup = selectedEntries.find((s) =>
    (excludedEntry.nearDuplicates || []).some((nd) => nd.id === s.candidate.id),
  );
  if (nearDup) {
    return `Visually similar / perceptual near-duplicate of selected subject "${nearDup.subject.name}"`;
  }
  return 'Outranked on combined photographic score, geographic town spread, and county showcase variety';
}

/**
 * Stage J — Assigns selected photographs to the 10-position Three-Peak Rolling Wave,
 * reserving the strongest signature payoff for Level 10 (County Finale), a welcoming opener for Level 1,
 * a cheerful recovery stop for Level 5, strong peaks for Levels 4 & 8, and avoiding adjacent palette collisions.
 */
export function orderLineupIntoThreePeakWave(selectedEntries, countyRecord) {
  const slots = THREE_PEAK_WAVE.map((w) => ({
    position: w.position,
    difficulty: w.difficulty,
    role: w.role,
    intendedBoardSize: `${w.boardSize}x${w.boardSize}`,
    boardDimension: w.boardSize,
    status: 'NEEDS_LOCAL_PHOTO',
    selected: null,
    selectionReason: null,
    mosaicBrief: null,
  }));

  if (selectedEntries.length === 0) return slots;

  const remaining = [...selectedEntries];
  const takeBest = (scoreFn) => {
    if (remaining.length === 0) return null;
    let bestIdx = 0;
    let bestVal = -Infinity;
    for (let i = 0; i < remaining.length; i += 1) {
      const val = scoreFn(remaining[i]);
      if (val > bestVal) {
        bestVal = val;
        bestIdx = i;
      }
    }
    return remaining.splice(bestIdx, 1)[0];
  };

  // 1. If we have a genuine Finale-caliber signature landmark/event (finaleCandidate or >= 88 score & >= 8 items), reserve Slot 10!
  // Otherwise, if < 10 photos exist, check whether the county's top signature Finale subject has an eligible photo; if NOT, leave Slot 10 open as NEEDS_LOCAL_PHOTO for the true Finale!
  const hasDedicatedFinalePhoto = remaining.some(
    (e) => e.subject.finaleCandidate || ((e.vision?.totalScore || 0) >= 89 && ['festival', 'landmark'].includes(e.subject.category)),
  );

  if (hasDedicatedFinalePhoto || remaining.length === 10) {
    const finalePick = takeBest(
      (e) =>
        (e.vision?.totalScore || 80) +
        (e.subject.finaleCandidate ? 12 : 0) +
        (['festival', 'landmark'].includes(e.subject.category) ? 4 : 0),
    );
    if (finalePick) {
      slots[9].selected = finalePick;
      slots[9].status = finalePick.isHumanApproved ? 'HUMAN_APPROVED' : 'STAGED_PENDING_APPROVAL';
      slots[9].selectionReason = buildSlotSelectionReason(finalePick, slots[9], countyRecord);
    }
  }

  // 2. Slot 1 (Welcoming colorful opener — favor OBJECT or vibrant approachable landmark/food-farm/nature)
  if (remaining.length > 0) {
    const openerPick = takeBest((e) => {
      const style = e.vision?.recommendedMosaicStyle || e.subject.mosaicStyle;
      return (
        (e.vision?.totalScore || 80) +
        (style === 'OBJECT' ? 6 : 0) +
        (['food-farm', 'nature', 'culture', 'only-here'].includes(e.subject.category) ? 4 : 0)
      );
    });
    slots[0].selected = openerPick;
    slots[0].status = openerPick.isHumanApproved ? 'HUMAN_APPROVED' : 'STAGED_PENDING_APPROVAL';
    slots[0].selectionReason = buildSlotSelectionReason(openerPick, slots[0], countyRecord);
  }

  // 3. Priority fill order for remaining wave slots: Peaks (4, 8), Recovery (5), Early (2), Mid/Late (6, 9, 3, 7), and 10 if still empty & items remain.
  // This guarantees non-adjacent COMMUNITY_WANTED slots whenever 7–9 PHOTO_READY photographs exist (e.g. 8 photos leave Lv 3 & Lv 7 open!).
  const fillOrder = [3, 7, 4, 1, 5, 8, 2, 6, 9];
  for (const slotIdx of fillOrder) {
    if (slots[slotIdx].selected || remaining.length === 0) continue;
    const prevSelected = slotIdx > 0 ? slots[slotIdx - 1].selected : null;

    const pick = takeBest((e) => {
      let val = e.vision?.totalScore || 80;
      const isPeak = slotIdx === 3 || slotIdx === 7;
      const isRecovery = slotIdx === 4;
      const style = e.vision?.recommendedMosaicStyle || e.subject.mosaicStyle;

      if (isPeak && (style === 'LANDMARK' || style === 'SCENIC')) val += 5;
      if (isRecovery && (style === 'OBJECT' || ['nature', 'food-farm', 'person'].includes(e.subject.category))) val += 5;

      // Avoid adjacent identical palette or category!
      if (prevSelected) {
        if (prevSelected.subject.category === e.subject.category) val -= 8;
        if ((prevSelected.vision?.recommendedMosaicStyle || prevSelected.subject.mosaicStyle) === style) val -= 3;
        const pDist = paletteSimilarityDistance(
          prevSelected.technical?.dominantColors,
          e.technical?.dominantColors,
        );
        if (pDist < 16) val -= 7;
      }
      return val;
    });

    if (pick) {
      slots[slotIdx].selected = pick;
      slots[slotIdx].status = pick.isHumanApproved ? 'HUMAN_APPROVED' : 'STAGED_PENDING_APPROVAL';
      slots[slotIdx].selectionReason = buildSlotSelectionReason(pick, slots[slotIdx], countyRecord);
    }
  }

  return slots;
}

function buildSlotSelectionReason(entry, slot, countyRecord) {
  const score = entry.vision?.totalScore ?? 'Approved';
  const town = entry.geography?.resolvedDisplayTown || entry.displayTown || entry.subject.town || countyRecord.seat;
  const geoLvl = entry.geography?.verificationLevel || entry.geography?.status || 'VERIFIED';
  const outerNote =
    town.toLowerCase() !== (countyRecord.seat || '').toLowerCase() && town.toLowerCase() !== countyRecord.label.toLowerCase()
      ? ` Highlights outer-county community (${town}).`
      : '';
  return `Scored ${score}/100 with ${geoLvl} ${countyRecord.label} provenance (${entry.subject.category}). Assigned to Level ${slot.position} (${slot.difficulty}, ${slot.intendedBoardSize}) as ${slot.role.toLowerCase()}.${outerNote}`;
}

/**
 * Stage I / G1.5 Section 10 (Path A) — Generates a structured PHOTO_REFERENCE Mosaic Brief for PHOTO_READY levels.
 * Strictly anchors the future mosaic to the actual approved photograph & honest geographic title/town.
 */
export function buildPhotographLockedMosaicBrief(entry, slot) {
  const v = entry.vision || {};
  const subj = entry.subject;
  const displayTitle = slot.displayTitle || entry.geography?.resolvedDisplayTitle || subj.name;
  const displayTown = slot.displayTown || entry.geography?.resolvedDisplayTown || subj.town || '';
  const style = v.recommendedMosaicStyle || subj.mosaicStyle || 'LANDMARK';
  const domColors = (entry.technical?.dominantColors || []).map((c) => c.hex);
  const activeCrop =
    entry.recovery?.applied && entry.recovery?.useRecoveredVersion !== false && entry.recovery?.improvedCropBox
      ? {
          strategy: 'g1.5_recovered_crop',
          extractBox: entry.recovery.improvedCropBox,
          normalizedBox: entry.recovery.normalizedImprovedBox,
          cropFingerprint: entry.recovery.improvedCropFingerprint,
        }
      : entry.technical?.cropProposal || null;

  return {
    briefType: 'PHOTO_REFERENCE',
    forbidsUnlicensedPhotoReference: true,
    candidateId: entry.candidate.id,
    subjectId: subj.id,
    subjectName: displayTitle,
    displayTown,
    geographicVerificationLevel: entry.geography?.verificationLevel || entry.geography?.status || 'VERIFIED',
    intendedCountyPosition: slot.position,
    intendedDifficulty: slot.difficulty,
    targetGridSize: slot.intendedBoardSize,
    sourcePhotographSha256: entry.technical?.sha256 || null,
    intendedCrop: activeCrop,
    mosaicStyle: style,
    primarySubject: v.primarySubject || subj.mosaicSubject || displayTitle,
    secondaryVisualFeatures:
      v.essentialDistinguishingFeatures?.length > 0
        ? v.essentialDistinguishingFeatures
        : [subj.visualCharacteristics].filter(Boolean),
    recognizableSilhouette:
      v.recognizableSilhouette || `Clear centered silhouette of ${subj.mosaicSubject || displayTitle}`,
    dominantColorLayout: {
      extractedPaletteHexes: domColors,
      relationships:
        v.dominantColorRelationships ||
        'High-contrast sunlit hero colors separated from a clean sky or natural ground backdrop with 1px dark plum/charcoal outlines',
    },
    essentialLandmarkCharacteristics:
      v.essentialDistinguishingFeatures?.length > 0
        ? v.essentialDistinguishingFeatures
        : [displayTitle, displayTown].filter(Boolean),
    backgroundElementsToSimplify:
      v.backgroundElementsToSimplify?.length > 0
        ? v.backgroundElementsToSimplify
        : ['Minor background clutter, distant wires, incidental signage, and fine foliage speckle'],
    importantDetailsToRetain: [
      `Exact photographed subject identity of ${displayTitle} (never substitute an unrelated generic icon)`,
      ...(v.essentialDistinguishingFeatures || []).slice(0, 3),
    ],
    featuresNeverToInvent: [
      'Never invent mountains, bluffs, ocean coastlines, buildings, or landmarks absent from the photograph',
      'Never substitute an unrelated generic thematic symbol (e.g. snowman, ticket stub, generic barn)',
      ...(v.featuresNeverToInvent || []),
    ],
    suggestedVisualComposition:
      v.recommendedMosaicComposition ||
      `Frame ${subj.mosaicSubject || displayTitle} prominently at ${slot.intendedBoardSize} using chunky 5–7 vivid colors and crisp 1px dark outlines matching the approved photograph's perspective.`,
    suggestedArtisticComplexity:
      slot.boardDimension >= 34
        ? 'Showcase detail (34x34–36x36): rich architectural/scenic layering with 6–7 vivid colors'
        : slot.boardDimension >= 30
          ? 'Mid-county richness (30x30–32x32): bold hero subject + 1–2 clean scenic layers'
          : 'Snappy early-county clarity (26x26–28x28): single bold centered icon silhouette with large readable color regions',
    victoryConnectionRationale: `On the Victory screen, players see their completed ${slot.intendedBoardSize} mosaic directly beside this exact ${displayTown} photograph—instantly recognizing the same silhouette, color palette, and landmark proportions.`,
  };
}

/**
 * G1.5 Section 10 (Path B) — Generates an ORIGINAL_RESEARCHED Mosaic Brief for COMMUNITY_WANTED subjects.
 * Strictly built from verified factual research & independently composed direction — ZERO unlicensed
 * photographs or direct image-generation inputs permitted.
 */
export function buildOriginalResearchedMosaicBrief(subject, slot, countyRecord) {
  const town = subject.town || countyRecord.seat;
  const style = subject.mosaicStyle || 'LANDMARK';
  return {
    briefType: 'ORIGINAL_RESEARCHED',
    forbidsUnlicensedPhotoReference: true,
    referenceImages: [],
    unlicensedPhotoReferencesExcluded: true,
    subjectId: subject.id,
    subjectName: subject.name,
    displayTown: town,
    intendedCountyPosition: slot.position,
    intendedDifficulty: slot.difficulty,
    targetGridSize: slot.intendedBoardSize,
    sourcePhotographSha256: null,
    mosaicStyle: style,
    primarySubject: subject.mosaicSubject || subject.name,
    verifiedFactualSummary: `${subject.localSignificance} ${subject.historicalRelevance || ''}`.trim(),
    supportingFactualSources: [...(subject.supportingUrls || [])],
    architecturalAndVisualDescription:
      subject.visualCharacteristics ||
      `Distinctive ${subject.category} landmark in ${town}, ${countyRecord.label}, Iowa.`,
    recognizableSilhouette: `Bold, independently composed ${style} silhouette of ${subject.mosaicSubject || subject.name} readable within 0.5 seconds on mobile`,
    independentCompositionDirection:
      `Compose an original, charming cozy pixel-art scene of ${subject.mosaicSubject || subject.name} (${town}, ${countyRecord.label}) at ${slot.intendedBoardSize} with 5–7 vibrant Midwest colors and crisp 1px dark outlines. Derive strictly from verified factual descriptions—never trace, convert, or feed any unlicensed web photograph into image generation.`,
    featuresNeverToInvent: [
      'Never trace or pixel-convert unlicensed or restricted online photographs',
      'Never invent mountains, coastal cliffs, or out-of-state architecture incompatible with Northwest Iowa',
      'Never render a fake or AI-generated photograph as a real-world Victory reveal',
    ],
    requestedFuturePhotographSummary:
      subject.photographicCompositions?.[0] ||
      `Real-world high-resolution landscape photograph of ${subject.name} in ${town}, ${countyRecord.label}, Iowa.`,
    suggestedArtisticComplexity:
      slot.boardDimension >= 34
        ? 'Showcase detail (34x34–36x36): rich architectural/scenic layering with 6–7 vivid colors'
        : slot.boardDimension >= 30
          ? 'Mid-county richness (30x30–32x32): bold hero subject + 1–2 clean scenic layers'
          : 'Snappy early-county clarity (26x26–28x28): single bold centered icon silhouette with large readable color regions',
  };
}

/**
 * G1.5 Section 9 — Reusable Future Postcards Wanted Metadata (data-only preparation; zero UI/DB changes in G1.5).
 * Designed so a future approved photo attaches seamlessly to an existing level without changing its queue
 * or resetting player progress when the photo matches the original mosaic subject.
 */
export function buildPostcardsWantedMetadata(subject, slot, countyRecord, lead = null) {
  const stateName = countyRecord.state === 'IA' ? 'Iowa' : countyRecord.state;
  const town = subject.town || countyRecord.seat;
  const countySlug = countyRecord.slug || String(countyRecord.name || '').toLowerCase();
  const proposedLevelKey = `${countySlug}-${slot.position}`;

  return {
    title: 'Help us complete this postcard!',
    subject: subject.name,
    location: `${town}, ${stateName}`,
    message: `Have a great photo of ${subject.name}? Share it with your neighbors and your photograph could become the official postcard for this puzzle.`,
    suggestedAction: 'Share Your Photo',
    canonicalCountyId: `${countyRecord.state}:${countySlug}`,
    countyFips: countyRecord.fips,
    proposedLevelKey,
    targetLevelPosition: slot.position,
    requestedSubjectId: subject.id,
    town,
    county: countyRecord.label,
    requestedPhotographDescription:
      lead?.desiredPhotograph ||
      subject.photographicCompositions?.[0] ||
      `High-resolution (1600px+ wide) landscape photograph of ${subject.name} in ${town}, ${stateName} with clear focal framing and natural light.`,
    recommendedShootingLocation:
      `${subject.name}, ${town}, ${countyRecord.label}, ${stateName}` +
      (Number.isFinite(subject.lat) && Number.isFinite(subject.lon)
        ? ` (approx. ${subject.lat.toFixed(4)}, ${subject.lon.toFixed(4)})`
        : ''),
    recommendedSeason: subject.season === 'all' ? 'Late spring through autumn golden hour' : capitalize(subject.season),
    suggestedComposition:
      `Frame ${subject.mosaicSubject || subject.name} unobstructed near the center with balanced margins so both the 1280x780 postcard reveal and 1:1 Victory comparison pane read clearly.`,
    existingArtworkReferenceId: `g2-pending:${proposedLevelKey}:${subject.id}`,
    permissionRequirements:
      'Original photograph taken by submitter (or written owner license) granting commercial in-game display, non-destructive crop/resize, and public photographer attribution across Postcards from the Midwest.',
    publicPhotographerCreditTemplate: 'Photo: <Contributor Display Name> · Hometown Postcard Contributor',
    moderationStatus: 'AWAITING_SUBMISSION',
    inPlaceAttachmentContract: {
      preservesLevelQueueAndPlayerProgress: true,
      requiresSubjectMatchWithOriginalArtwork: true,
      onMaterialSubjectMismatch: 'FLAG_FOR_SEPARATE_EDITORIAL_AND_MOSAIC_REVIEW',
    },
  };
}

/**
 * Section 19 — Generates prioritized Local Photography Requests (`NEEDS_LOCAL_PHOTO`)
 * whenever fewer than 10 high-quality photographs are available or key county icons lack eligible open-licensed photos.
 */
export function generateLocalPhotographyRequests({
  orderedLineup,
  research,
  countyRecord,
  uniqueCandidates,
  changePhotoSubjectIds,
}) {
  const selectedSubjectIds = new Set(
    orderedLineup.filter((s) => s.selected).map((s) => s.selected.subject.id),
  );
  const selectedCategories = new Set(
    orderedLineup.filter((s) => s.selected).map((s) => s.selected.subject.category),
  );

  const leadsBySubject = new Map();
  for (const lead of research.tourismLeads || []) {
    if (lead.subjectId) leadsBySubject.set(lead.subjectId, lead);
  }

  // Rank unselected researched subjects by lineup priority: Finale/COMMUNITY_WANTED lineup slots -> developer FIND_BETTER_PHOTO -> high Subject Potential Score -> missing categories
  const wantedSlotsBySubjId = new Map();
  for (const slot of orderedLineup) {
    if (!slot.selected && slot.proposedSubject?.id) {
      wantedSlotsBySubjId.set(slot.proposedSubject.id, slot);
    }
  }

  const candidateSubjects = (research.subjects || [])
    .filter((s) => !selectedSubjectIds.has(s.id) || changePhotoSubjectIds.has(s.id))
    .map((s) => {
      const wantedSlot = wantedSlotsBySubjId.get(s.id) || null;
      let priorityScore = (s.subjectScore?.totalScore || 70) * 0.6;
      if (s.finaleCandidate || wantedSlot?.position === 10) priorityScore += 60;
      if (wantedSlot) priorityScore += 32;
      if (changePhotoSubjectIds.has(s.id)) priorityScore += 35;
      if (!selectedCategories.has(s.category)) priorityScore += 18;
      if ((s.town || '').toLowerCase() !== (countyRecord.seat || '').toLowerCase()) priorityScore += 10;
      if (leadsBySubject.has(s.id)) priorityScore += 8;
      return { subject: s, priorityScore, wantedSlot, lead: leadsBySubject.get(s.id) || null };
    })
    .sort((a, b) => b.priorityScore - a.priorityScore);

  const unfilledSlots = [...orderedLineup.filter((s) => !s.selected)];
  const takeTargetSlotForSubject = (subj, wantedSlot) => {
    if (wantedSlot) {
      const exactIdx = unfilledSlots.findIndex((s) => s.position === wantedSlot.position);
      if (exactIdx >= 0) return unfilledSlots.splice(exactIdx, 1)[0];
    }
    if (unfilledSlots.length === 0) return null;
    if (subj.finaleCandidate) {
      const idx10 = unfilledSlots.findIndex((s) => s.position === 10);
      if (idx10 >= 0) return unfilledSlots.splice(idx10, 1)[0];
    }
    const nonFinaleIdx = unfilledSlots.findIndex((s) => s.position !== 10);
    return unfilledSlots.splice(nonFinaleIdx >= 0 ? nonFinaleIdx : 0, 1)[0];
  };
  const requestCount = Math.max(orderedLineup.filter((s) => !s.selected).length, Math.min(7, candidateSubjects.length));
  const requests = [];

  for (let i = 0; i < Math.min(requestCount, candidateSubjects.length); i += 1) {
    const { subject, wantedSlot, lead } = candidateSubjects[i];
    const targetSlot = takeTargetSlotForSubject(subject, wantedSlot);
    const bestAttempt = uniqueCandidates.find((c) => c.subject?.id === subject.id);
    const gapDiagnostic = bestAttempt
      ? `Best discovered open-license candidate scored ${bestAttempt.vision?.totalScore ?? 'unscored'}/100 (${bestAttempt.candidate.title}) — below our travel-postcard bar.`
      : 'No commercial-use, derivative-eligible genuine photograph was found in open public repositories.';

    requests.push({
      priority: i + 1,
      status: 'NEEDS_LOCAL_PHOTO',
      contentStatus: wantedSlot ? CONTENT_STATUS.COMMUNITY_WANTED : CONTENT_STATUS.COMMUNITY_WANTED,
      targetLevelPosition: targetSlot ? targetSlot.position : null,
      targetDifficulty: targetSlot ? targetSlot.difficulty : 'Showcase / Reserve',
      subjectId: subject.id,
      subject: subject.name,
      subjectPotentialScore: subject.subjectScore?.totalScore ?? null,
      location: `${subject.town || countyRecord.seat}, ${countyRecord.label}, ${countyRecord.state === 'IA' ? 'Iowa' : countyRecord.state}`,
      category: subject.category,
      impactTowardProductionReadiness:
        targetSlot?.position === 10
          ? 'CRITICAL — Unlocks Level 10 County Finale photographic reward required for production readiness'
          : targetSlot
            ? `HIGH — Converts Level ${targetSlot.position} (${targetSlot.difficulty}) from COMMUNITY_WANTED to PHOTO_READY toward 8/2 target`
            : 'RESERVE — Strengthens county variety and provides backup showcase coverage',
      desiredPhotograph:
        lead?.desiredPhotograph ||
        subject.photographicCompositions?.[0] ||
        `High-resolution (1600–3000px+ wide) landscape photograph of ${subject.name} in attractive natural light with an unobstructed hero focal subject.`,
      recommendedComposition:
        `Keep the complete ${subject.mosaicSubject || subject.name} unobstructed near the frame center with clean sky/ground separation so both the 1280x780 postcard crop and 1:1 Victory comparison pane read clearly on mobile.`,
      recommendedSeason: subject.season === 'all' ? 'Late spring through autumn golden hour' : capitalize(subject.season),
      reason:
        lead?.whyExceptional ||
        `${subject.localSignificance} (${gapDiagnostic})`,
      potentialLocalPartners: lead
        ? `${lead.organization} (${lead.sourcePage}${lead.contactInfo ? ` · ${lead.contactInfo}` : ''})`
        : `Local developer photography (Spencer/Clay County), Explore Clay County Tourism, or approved community submission with campaign rights`,
    });
  }

  return requests;
}

function computeCollectionDiagnostics(orderedLineup, countyRecord) {
  const active = orderedLineup.filter((s) => s.selected);
  const categoryDistribution = {};
  const geographicDistribution = {};
  const seasonalDistribution = {};
  const mosaicStyleDistribution = {};
  const similarityWarnings = [];
  const exceptions = [];

  for (const slot of active) {
    const subj = slot.selected.subject;
    categoryDistribution[subj.category] = (categoryDistribution[subj.category] || 0) + 1;
    const town = slot.displayTown || subj.town || countyRecord.seat;
    geographicDistribution[town] = (geographicDistribution[town] || 0) + 1;
    const season = subj.season || 'summer';
    seasonalDistribution[season] = (seasonalDistribution[season] || 0) + 1;
    const style = slot.mosaicBrief?.mosaicStyle || subj.mosaicStyle || 'LANDMARK';
    mosaicStyleDistribution[style] = (mosaicStyleDistribution[style] || 0) + 1;
  }

  for (let i = 1; i < orderedLineup.length; i += 1) {
    const prev = orderedLineup[i - 1].selected;
    const cur = orderedLineup[i].selected;
    if (!prev || !cur) continue;
    const pDist = paletteSimilarityDistance(prev.technical?.dominantColors, cur.technical?.dominantColors);
    if (pDist < 15) {
      similarityWarnings.push(
        `Adjacent Levels ${i} (${prev.subject.name}) and ${i + 1} (${cur.subject.name}) share close dominant color palettes (Lab delta ${pDist.toFixed(1)})`,
      );
    }
  }

  const distinctCategories = Object.keys(categoryDistribution).length;
  if (active.length < COLLECTION_CONFIG.targetCount) {
    exceptions.push(
      `Selected ${active.length}/${COLLECTION_CONFIG.targetCount} positions that met strict geographic + commercial rights + >=80 photography quality standards; ${COLLECTION_CONFIG.targetCount - active.length} gap(s) documented as NEEDS_LOCAL_PHOTO rather than lowering quality standards.`,
    );
  }
  if (distinctCategories < COLLECTION_CONFIG.minDistinctCategories) {
    exceptions.push(
      `Currently covers ${distinctCategories} showcase categories across ${active.length} verified photos (target ${COLLECTION_CONFIG.minDistinctCategories}+ once NEEDS_LOCAL_PHOTO requests are fulfilled).`,
    );
  }
  for (const [cat, count] of Object.entries(categoryDistribution)) {
    if (count > COLLECTION_CONFIG.maxPerCategory) {
      exceptions.push(`Category "${cat}" has ${count} stops (standard cap ${COLLECTION_CONFIG.maxPerCategory}).`);
    }
  }

  const finaleSlot = orderedLineup[9];
  return {
    selectedCount: active.length,
    unfilledGapCount: COLLECTION_CONFIG.targetCount - active.length,
    distinctCategories,
    categoryDistribution,
    geographicDistribution,
    seasonalDistribution,
    mosaicStyleDistribution,
    dominantColorVariety: active.map((s) => ({
      position: s.position,
      subject: s.displayTitle || s.selected.subject.name,
      colors: (s.selected.technical?.dominantColors || []).map((c) => c.hex),
    })),
    similarityWarnings,
    proposedCountyFinale: finaleSlot?.selected
      ? {
          status: 'SELECTED',
          candidateId: finaleSlot.selected.candidate.id,
          subject: finaleSlot.displayTitle || finaleSlot.selected.subject.name,
          score: finaleSlot.selected.vision?.totalScore ?? null,
        }
      : {
          status: finaleSlot?.contentStatus || 'NEEDS_LOCAL_PHOTO',
          recommendedSubject: finaleSlot?.displayTitle || 'Clay County Fair Midway & Illuminated Ferris Wheel',
        },
    showcaseGuidelineExceptions: exceptions,
  };
}

function paletteSimilarityDistance(colorsA, colorsB) {
  if (!colorsA?.length || !colorsB?.length) return 50;
  return labDistance(colorsA[0].lab, colorsB[0].lab);
}

function capitalize(s) {
  const str = String(s || '');
  return str ? str[0].toUpperCase() + str.slice(1) : '';
}
