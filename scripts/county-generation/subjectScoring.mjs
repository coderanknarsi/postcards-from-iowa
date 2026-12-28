// Project G1.5 — Independent Subject Potential Scoring Engine (Section 4)
// Evaluates every researched county subject purely on local significance, visual distinctiveness,
// mosaic potential, storytelling, emotional appeal, and variety contribution—COMPLETELY INDEPENDENT
// of whether an eligible photograph is currently available.
import { classifySubjectArchetype } from './campaignIndex.mjs';

export const SUBJECT_RUBRIC_MAX = {
  localSignificance: 25,
  visualDistinctiveness: 20,
  mosaicPotential: 20,
  storytellingValue: 15,
  emotionalAppeal: 10,
  varietyContribution: 10,
};

export const SUBJECT_THRESHOLDS = {
  signatureShowcase: 90,
  strongCampaign: 80,
  secondaryAlternative: 70,
};

export const CONTENT_STATUS = {
  PHOTO_READY: 'PHOTO_READY',
  COMMUNITY_WANTED: 'COMMUNITY_WANTED',
  BLOCKED: 'BLOCKED',
};

export const APPROVAL_STATUS = {
  PENDING_REVIEW: 'PENDING_REVIEW',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  REVISION_REQUESTED: 'REVISION_REQUESTED',
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, Math.round(v)));
}

/**
 * Computes an explainable, deterministic Subject Potential Score (0..100) from verified subject research,
 * identifiable visual characteristics, county context, and optional campaign-wide variety index.
 * NEVER reads photography quality, photo availability, or provider discovery results.
 */
export function scoreSubjectPotential(subject, countyRecord, campaignIndex = null) {
  const reasons = [];
  const text = `${subject.name || ''} ${subject.localSignificance || ''} ${subject.historicalRelevance || ''} ${subject.visualCharacteristics || ''} ${subject.mosaicSubject || ''}`;
  const lower = text.toLowerCase();

  // A. Local significance & hometown pride (0..25)
  let localSignificance = 16;
  if (subject.finaleCandidate) {
    localSignificance += 8;
    reasons.push('Signature county marquee/finale tradition (+8 local significance)');
  }
  if (/national register|nrhp|186\d|190\d|1917|1931|world's greatest|best.?seller|global|first county seat|original county seat/i.test(lower)) {
    localSignificance += 4;
    reasons.push('Verified historic milestone or nationally recognized county identity');
  }
  if ((subject.supportingUrls || []).length >= 2) {
    localSignificance += 2;
  }
  if (subject.authenticityConfidence === 'medium') localSignificance -= 3;
  if (subject.authenticityConfidence === 'low') localSignificance -= 8;
  localSignificance = clamp(localSignificance, 0, SUBJECT_RUBRIC_MAX.localSignificance);

  // B. Visual distinctiveness (0..20)
  let visualDistinctiveness = 13;
  if (/ferris wheel|illuminated|art deco|blockhouse|clock tower|freedom rock|ginger.*cat|yellow-headed|bobolink|pelican|prairie.*wildflower|ccc.*stone|grain elevator|pumpkin|log house|carousel|truss bridge|wind turbine/i.test(lower)) {
    visualDistinctiveness += 5;
    reasons.push('Unmistakable focal landmark/wildlife silhouette');
  } else if (/vivid|golden|dusk|autumn|stained glass|marquee|wildflower|cattail|lake|cabin|river/i.test(lower)) {
    visualDistinctiveness += 3;
  }
  if (subject.category === 'only-here' || subject.category === 'festival') {
    visualDistinctiveness += 2;
  }
  if (/\bcourthouse\b/i.test(subject.name) && !/art deco|limestone|clock tower/i.test(lower)) {
    visualDistinctiveness -= 2;
  }
  visualDistinctiveness = clamp(visualDistinctiveness, 0, SUBJECT_RUBRIC_MAX.visualDistinctiveness);

  // C. Recognizable playable mosaic potential (0..20)
  let mosaicPotential = 14;
  if (subject.mosaicStyle === 'OBJECT') {
    mosaicPotential += 4;
    reasons.push('Bold centered OBJECT silhouette ideal for 0.1s mobile mosaic recognition');
  } else if (subject.mosaicStyle === 'LANDMARK') {
    mosaicPotential += 3;
  } else if (subject.mosaicStyle === 'SCENIC') {
    mosaicPotential += 2;
  }
  if (subject.mosaicSubject && subject.mosaicSubject.length >= 20) {
    mosaicPotential += 2;
  }
  if (/museum exhibits|archives|belt/i.test(lower) && !/exterior|facade|cat|blockhouse|schoolhouse/i.test(lower)) {
    mosaicPotential -= 3;
    reasons.push('Indoor exhibit subject is less visually iconic on a pixel grid than exterior landmarks');
  }
  mosaicPotential = clamp(mosaicPotential, 0, SUBJECT_RUBRIC_MAX.mosaicPotential);

  // D. Storytelling & discovery value (0..15)
  let storytellingValue = 10;
  if (subject.historicalRelevance && subject.historicalRelevance.length >= 45) {
    storytellingValue += 3;
  }
  if (/1931|1862|1934|1988|1917|dewey|pioneer|glacial|prairie pothole|ccc|bonnie|oneota|art deco/i.test(lower)) {
    storytellingValue += 2;
    reasons.push('Rich, shareable local story that rewards curious players');
  }
  storytellingValue = clamp(storytellingValue, 0, SUBJECT_RUBRIC_MAX.storytellingValue);

  // E. Emotional appeal & memorability (0..10)
  let emotionalAppeal = 7;
  if (subject.finaleCandidate || /dewey|fair|ferris|wildflower|freedom rock|blockhouse|pumpkin|sunrise|autumn|lake|cabin|blackbird|bobolink/i.test(lower)) {
    emotionalAppeal += 3;
  } else if (/festival|park|prairie|main street|art deco|theatre/i.test(lower)) {
    emotionalAppeal += 1;
  }
  emotionalAppeal = clamp(emotionalAppeal, 0, SUBJECT_RUBRIC_MAX.emotionalAppeal);

  // F. Contribution to county & campaign variety (0..10)
  let varietyContribution = 7;
  const seatLower = (countyRecord?.seat || '').toLowerCase();
  const isOuterCommunity = Boolean(subject.town && seatLower && subject.town.toLowerCase() !== seatLower);
  if (isOuterCommunity) {
    varietyContribution += 2;
    reasons.push(`Showcases outer-county community (${subject.town}) beyond ${countyRecord.seat}`);
  }
  if (['only-here', 'festival', 'person', 'food-farm', 'culture'].includes(subject.category)) {
    varietyContribution += 1;
  }
  const archetype = classifySubjectArchetype(`${subject.name} ${subject.mosaicSubject || ''}`);
  const campaignCount = campaignIndex?.archetypeCounts?.[archetype] || 0;
  if (archetype === 'courthouse' && campaignCount >= 7) {
    varietyContribution -= 3;
    reasons.push(`Campaign already has ${campaignCount} county courthouses (-3 variety contribution)`);
  } else if (campaignCount >= 12 && archetype !== 'distinct_local_feature') {
    varietyContribution -= 2;
  } else if (campaignCount <= 2 || archetype === 'distinct_local_feature') {
    varietyContribution += 1;
  }
  varietyContribution = clamp(varietyContribution, 0, SUBJECT_RUBRIC_MAX.varietyContribution);

  const totalScore =
    localSignificance +
    visualDistinctiveness +
    mosaicPotential +
    storytellingValue +
    emotionalAppeal +
    varietyContribution;

  let tier = 'LOWER_PRIORITY';
  if (totalScore >= SUBJECT_THRESHOLDS.signatureShowcase) tier = 'SIGNATURE_SHOWCASE';
  else if (totalScore >= SUBJECT_THRESHOLDS.strongCampaign) tier = 'STRONG_CAMPAIGN_SUBJECT';
  else if (totalScore >= SUBJECT_THRESHOLDS.secondaryAlternative) tier = 'SECONDARY_ALTERNATIVE';

  return {
    rubricVersion: 'g1.5-subject-v1.0',
    breakdown: {
      localSignificance,
      visualDistinctiveness,
      mosaicPotential,
      storytellingValue,
      emotionalAppeal,
      varietyContribution,
    },
    totalScore,
    tier,
    archetype,
    isOuterCommunity,
    reasoning: reasons.length > 0 ? reasons : ['Verified local subject with clear visual identity'],
  };
}

/**
 * Classifies a subject's G1.5 Content Status (`PHOTO_READY`, `COMMUNITY_WANTED`, `BLOCKED`)
 * and independent Developer Approval Status (`PENDING_REVIEW` by default).
 */
export function classifySubjectContentStatus({
  subject,
  subjectScore,
  bestEligiblePhoto = null,
  hasGeoOrRightsBlocker = false,
  blockReason = null,
  minPhotoScore = 80,
  minWantedSubjectScore = 76,
}) {
  // 1. Check factual / legal blockers first
  const hasFactualBasis =
    Boolean(subject?.name) &&
    Boolean(subject?.localSignificance) &&
    (subject?.supportingUrls?.length || 0) >= 1 &&
    subject?.authenticityConfidence !== 'low';

  if (!hasFactualBasis || hasGeoOrRightsBlocker) {
    return {
      contentStatus: CONTENT_STATUS.BLOCKED,
      approvalStatus: APPROVAL_STATUS.PENDING_REVIEW,
      reason: blockReason || 'Insufficient factual verification, missing supporting sources, or unresolved geographic/rights blocker',
      recommendedAction: 'Resolve factual provenance or rights contradictions before allowing progression',
    };
  }

  // 2. Check PHOTO_READY (requires verified authentic photo + ELIGIBLE rights + technical pass + >=80 score or human approval)
  if (bestEligiblePhoto) {
    const geoOk = bestEligiblePhoto.geography?.verificationLevel
      ? ['LANDMARK_VERIFIED', 'COUNTY_VERIFIED', 'EVENT_VERIFIED'].includes(
          bestEligiblePhoto.geography.verificationLevel,
        )
      : bestEligiblePhoto.geography?.status === 'VERIFIED';
    const rightsOk = bestEligiblePhoto.rights?.status === 'ELIGIBLE';
    const authOk = bestEligiblePhoto.authenticity?.status === 'AUTHENTIC_PHOTO';
    const score = bestEligiblePhoto.vision?.totalScore;
    const scoreOk = (typeof score === 'number' && score >= minPhotoScore) || Boolean(bestEligiblePhoto.isHumanApproved);

    if (geoOk && rightsOk && authOk && scoreOk) {
      return {
        contentStatus: CONTENT_STATUS.PHOTO_READY,
        approvalStatus: bestEligiblePhoto.isHumanApproved
          ? APPROVAL_STATUS.APPROVED
          : APPROVAL_STATUS.PENDING_REVIEW,
        reason: `Verified authentic photograph (${bestEligiblePhoto.geography?.verificationLevel || bestEligiblePhoto.geography?.status}, ${score ?? 'approved'}/100) ready for developer review`,
        recommendedAction: 'Present photograph & PHOTO_REFERENCE G2 brief for developer approval',
      };
    }
  }

  // 3. Check COMMUNITY_WANTED (strong researched subject with identifiable visual silhouette, awaiting real photograph)
  if ((subjectScore?.totalScore ?? 0) >= minWantedSubjectScore && subject.mosaicSubject) {
    return {
      contentStatus: CONTENT_STATUS.COMMUNITY_WANTED,
      approvalStatus: APPROVAL_STATUS.PENDING_REVIEW,
      reason: `Strong verified subject (${subjectScore.totalScore}/100) without an eligible >=${minPhotoScore} photograph — eligible for ORIGINAL_RESEARCHED mosaic brief & Postcards Wanted request`,
      recommendedAction: 'Reserve subject in county lineup and acquire authentic local photograph via developer or community campaign',
    };
  }

  return {
    contentStatus: CONTENT_STATUS.BLOCKED,
    approvalStatus: APPROVAL_STATUS.PENDING_REVIEW,
    reason: `Subject potential (${subjectScore?.totalScore ?? 0}/100) below automatic COMMUNITY_WANTED threshold (${minWantedSubjectScore}) and lacks an eligible photograph`,
    recommendedAction: 'Hold as low-priority reserve unless developer requests or supplies a strong local photograph',
  };
}

/**
 * Section 6 — Evaluates County Production Readiness against the 8/2 target distribution rules.
 * Never weakens standards or fails research runs on incomplete counties.
 */
export function evaluateCountyProductionReadiness(orderedLineup, { targetPhotoReady = 8, maxCommunityWanted = 2 } = {}) {
  let photoReadyCount = 0;
  let communityWantedCount = 0;
  let blockedCount = 0;
  let emptyCount = 0;
  const ruleViolations = [];

  for (let i = 0; i < orderedLineup.length; i += 1) {
    const slot = orderedLineup[i];
    if (slot.contentStatus === CONTENT_STATUS.PHOTO_READY) photoReadyCount += 1;
    else if (slot.contentStatus === CONTENT_STATUS.COMMUNITY_WANTED) communityWantedCount += 1;
    else if (slot.contentStatus === CONTENT_STATUS.BLOCKED) blockedCount += 1;
    else emptyCount += 1;

    if (
      i > 0 &&
      slot.contentStatus === CONTENT_STATUS.COMMUNITY_WANTED &&
      orderedLineup[i - 1].contentStatus === CONTENT_STATUS.COMMUNITY_WANTED
    ) {
      ruleViolations.push(`Adjacent COMMUNITY_WANTED levels at Levels ${i} and ${i + 1} (production rule prohibits consecutive wanted levels)`);
    }
  }

  if (photoReadyCount < targetPhotoReady) {
    ruleViolations.push(`Only ${photoReadyCount}/${targetPhotoReady} PHOTO_READY levels (need ${targetPhotoReady - photoReadyCount} more verified photograph(s) for 8/2 production target)`);
  }
  if (communityWantedCount > maxCommunityWanted) {
    ruleViolations.push(`${communityWantedCount} COMMUNITY_WANTED levels exceeds production cap of ${maxCommunityWanted}`);
  }
  if (blockedCount > 0) {
    ruleViolations.push(`${blockedCount} BLOCKED level(s) present (production requires 0 BLOCKED levels)`);
  }
  if (orderedLineup[0]?.contentStatus !== CONTENT_STATUS.PHOTO_READY) {
    ruleViolations.push('Level 1 requires a PHOTO_READY real photographic reward');
  }
  if (orderedLineup[9]?.contentStatus !== CONTENT_STATUS.PHOTO_READY) {
    ruleViolations.push('Level 10 County Finale requires a PHOTO_READY real photographic reward');
  }

  const totalSlots = orderedLineup.length || 10;
  const photoCoveragePct = Number(((photoReadyCount / totalSlots) * 100).toFixed(1));
  const photosStillNeededFor8of10 = Math.max(0, targetPhotoReady - photoReadyCount);
  const isProductionReady = ruleViolations.length === 0 && emptyCount === 0;

  let readinessStatus = 'INCOMPLETE_NEEDS_PHOTOS';
  if (isProductionReady) readinessStatus = 'PRODUCTION_READY';
  else if (blockedCount > 0) readinessStatus = 'BLOCKED_ISSUES';

  return {
    isProductionReady,
    readinessStatus,
    photoReadyCount,
    communityWantedCount,
    blockedCount,
    emptyCount,
    photoCoveragePct,
    photosStillNeededFor8of10,
    targetDistribution: `${targetPhotoReady} PHOTO_READY / max ${maxCommunityWanted} COMMUNITY_WANTED / 0 BLOCKED`,
    ruleViolations,
  };
}
