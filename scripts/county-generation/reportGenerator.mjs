// Section 22 & G1.5 Section 13 — Offline Visual Review HTML, Portable Self-Contained HTML,
// G1.5 10-Slot Photographic Contact Sheet (JPG), and Machine-Readable Staging Manifests Generator.
// Strictly embeds ONLY verified rights-eligible photographs (never restricted/unlicensed imagery).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function xmlEsc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapTextLines(text, maxChars = 28, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if ((current + ' ' + w).length <= maxChars) {
      current += ' ' + w;
    } else {
      lines.push(current);
      current = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, Math.max(4, maxChars - 1)) + '…';
  }
  return lines;
}

/**
 * Encodes an eligible local preview image to a compact JPEG base64 data URI for portable standalone HTML.
 * ONLY called on verified rights-eligible images inside dirs.root.
 */
async function buildEmbeddedPreviewMap(dirs, verifiedEntries) {
  const map = new Map();
  if (!dirs?.root) return map;

  const allowedRelPaths = new Set();
  for (const e of verifiedEntries || []) {
    if (e.rights?.status !== 'ELIGIBLE' || e.authenticity?.status !== 'AUTHENTIC_PHOTO') continue;
    for (const rel of [
      e.technical?.previewOrigRel,
      e.technical?.previewCropRel,
      e.recovery?.improvedCropRel,
      e.recovery?.enhancedRel,
    ]) {
      if (rel) allowedRelPaths.add(rel);
    }
  }

  for (const rel of allowedRelPaths) {
    const absPath = path.join(dirs.root, rel);
    if (!fs.existsSync(absPath)) continue;
    try {
      const thumbBuf = await sharp(absPath)
        .resize(520, 360, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 74, mozjpeg: true })
        .toBuffer();
      map.set(rel, `data:image/jpeg;base64,${thumbBuf.toString('base64')}`);
    } catch {
      // Skip unreadable file cleanly
    }
  }
  return map;
}

/**
 * Generates a single portable 10-slot photographic contact sheet (`g15-contact-sheet.jpg`)
 * displaying all 10 proposed county levels: verified photos for PHOTO_READY slots, and warm vintage
 * "POSTCARD WANTED" cards for COMMUNITY_WANTED slots. Zero restricted/unlicensed imagery.
 */
export async function generateG15ContactSheet({
  outPath,
  dirs,
  countyRecord,
  collectionResult,
}) {
  const cols = 5;
  const rows = 2;
  const headerH = 112;
  const pad = 16;
  const cellW = 384;
  const cellH = 446;
  const canvasW = pad * (cols + 1) + cols * cellW;
  const canvasH = headerH + pad * (rows + 1) + rows * cellH + 24;

  const readiness = collectionResult.productionReadiness || {
    photoReadyCount: collectionResult.selectedCount,
    communityWantedCount: 10 - collectionResult.selectedCount,
    blockedCount: 0,
    readinessStatus: 'INCOMPLETE_NEEDS_PHOTOS',
    photoCoveragePct: collectionResult.selectedCount * 10,
    photosStillNeededFor8of10: Math.max(0, 8 - collectionResult.selectedCount),
  };

  const composites = [];

  // Header banner SVG with red-blue vintage airmail border
  const stripeSvgParts = [];
  for (let x = -20; x < canvasW + 40; x += 48) {
    stripeSvgParts.push(`<polygon points="${x},0 ${x + 16},0 ${x + 6},12 ${x - 10},12" fill="#c8372d"/>`);
    stripeSvgParts.push(`<polygon points="${x + 24},0 ${x + 40},0 ${x + 30},12 ${x + 14},12" fill="#2563a6"/>`);
  }
  const headerSvg = Buffer.from(
    `<svg width="${canvasW}" height="${headerH}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${canvasW}" height="${headerH}" fill="#f4e7ce"/>
      ${stripeSvgParts.join('')}
      <text x="${pad}" y="48" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#3b2314">${xmlEsc(countyRecord.label.toUpperCase())}, ${xmlEsc(countyRecord.state)} — G1.5 PROPOSED 10-LEVEL LINEUP</text>
      <text x="${pad}" y="76" font-family="Arial, sans-serif" font-size="16" fill="#6e523e">Staged Pending Developer Approval · ${readiness.photoReadyCount} PHOTO_READY · ${readiness.communityWantedCount} COMMUNITY_WANTED · ${readiness.blockedCount} BLOCKED · Coverage ${readiness.photoCoveragePct}%</text>
      <rect x="${canvasW - 430}" y="26" width="414" height="58" rx="12" fill="${readiness.isProductionReady ? '#217a3c' : '#8c4600'}"/>
      <text x="${canvasW - 223}" y="51" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="bold" fill="#ffffff">${xmlEsc(readiness.readinessStatus)}</text>
      <text x="${canvasW - 223}" y="72" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" fill="#fff3dc">${readiness.isProductionReady ? 'Meets 8/2 target · Awaiting developer approval' : `Needs ${readiness.photosStillNeededFor8of10} more photo(s) + Level 10 Finale for 8/2`}</text>
      <line x1="0" y1="${headerH - 2}" x2="${canvasW}" y2="${headerH - 2}" stroke="#d4b88d" stroke-width="2"/>
    </svg>`,
  );
  composites.push({ input: headerSvg, left: 0, top: 0 });

  for (let i = 0; i < Math.min(10, collectionResult.orderedLineup.length); i += 1) {
    const slot = collectionResult.orderedLineup[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const left = pad + col * (cellW + pad);
    const top = headerH + pad + row * (cellH + pad);

    const isPhotoReady = Boolean(slot.selected && slot.contentStatus === 'PHOTO_READY');
    const title = slot.displayTitle || slot.proposedSubject?.displayTitle || slot.selected?.subject?.name || 'Open Slot';
    const town = slot.displayTown || slot.proposedSubject?.town || countyRecord.seat;
    const subjScore = slot.subjectScore?.totalScore ?? '—';
    const photoScore = slot.selected?.vision?.totalScore ?? null;
    const geoLvl = slot.selected?.geography?.verificationLevel || 'NO_PHOTO';
    const briefType = slot.mosaicBrief?.briefType || 'NONE';

    // Card background shell
    const bgColor = isPhotoReady ? '#fffdf8' : '#fff6e4';
    const borderColor = isPhotoReady ? '#c8a97e' : '#c87f2d';
    const statusBg = isPhotoReady ? '#217a3c' : slot.contentStatus === 'COMMUNITY_WANTED' ? '#b86b11' : '#c8372d';
    const titleLines = wrapTextLines(title, 36, 2);

    const cardFrameSvg = Buffer.from(
      `<svg width="${cellW}" height="${cellH}" xmlns="http://www.w3.org/2000/svg">
        <rect x="1" y="1" width="${cellW - 2}" height="${cellH - 2}" rx="14" fill="${bgColor}" stroke="${borderColor}" stroke-width="2.5" ${isPhotoReady ? '' : 'stroke-dasharray="8 5"'}/>
        <rect x="12" y="12" width="176" height="26" rx="13" fill="#3b2314"/>
        <text x="100" y="29" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#fffaf0">Lv ${slot.position} · ${xmlEsc(slot.difficulty)} · ${xmlEsc(slot.intendedBoardSize)}</text>
        <rect x="${cellW - 182}" y="12" width="170" height="26" rx="13" fill="${statusBg}"/>
        <text x="${cellW - 97}" y="29" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">${xmlEsc(slot.contentStatus || slot.status)}</text>
        ${titleLines
          .map(
            (ln, idx) =>
              `<text x="14" y="${308 + idx * 20}" font-family="Arial, sans-serif" font-size="14.5" font-weight="bold" fill="#3b2314">${xmlEsc(ln)}</text>`,
          )
          .join('')}
        <text x="14" y="356" font-family="Arial, sans-serif" font-size="13" fill="#6e523e">${xmlEsc(town)}, ${xmlEsc(countyRecord.state)} · ${xmlEsc(slot.proposedSubject?.category || slot.selected?.subject?.category || '')}</text>
        <rect x="12" y="368" width="${cellW - 24}" height="64" rx="8" fill="#f6ecda" stroke="#dfC7a2" stroke-width="1"/>
        <text x="22" y="388" font-family="Arial, sans-serif" font-size="12.5" font-weight="bold" fill="#3b2314">Subject Score: ${xmlEsc(String(subjScore))}/100   ·   Photo Score: ${photoScore != null ? `${photoScore}/100` : 'Wanted'}</text>
        <text x="22" y="407" font-family="Arial, sans-serif" font-size="12" fill="#2563a6">Geo: ${xmlEsc(geoLvl)}   ·   G2 Brief: ${xmlEsc(briefType)}</text>
        <text x="22" y="424" font-family="Arial, sans-serif" font-size="11.5" fill="#6e523e">Approval: ${xmlEsc(slot.approvalStatus || 'PENDING_REVIEW')}${slot.selected?.recovery?.genuinelyImproved ? ' · RECOVERED CROP' : ''}</text>
      </svg>`,
    );
    composites.push({ input: cardFrameSvg, left, top });

    const imgW = cellW - 24;
    const imgH = 228;
    const imgLeft = left + 12;
    const imgTop = top + 50;

    if (isPhotoReady && dirs?.root) {
      const e = slot.selected;
      const chosenRel =
        (e.recovery?.applied && e.recovery?.useRecoveredVersion !== false && (e.recovery.enhancedRel || e.recovery.improvedCropRel)) ||
        e.technical?.previewCropRel ||
        e.technical?.previewOrigRel;
      const absImg = chosenRel ? path.join(dirs.root, chosenRel) : null;
      if (absImg && fs.existsSync(absImg) && e.rights?.status === 'ELIGIBLE') {
        const thumbBuf = await sharp(absImg)
          .resize(imgW, imgH, { fit: 'cover' })
          .jpeg({ quality: 86 })
          .toBuffer();
        composites.push({ input: thumbBuf, left: imgLeft, top: imgTop });
      }
    } else {
      // Crisp warm vintage "POSTCARD WANTED" card (zero fabricated photography!)
      const wantLines = wrapTextLines(
        slot.postcardsWanted?.requestedPhotographDescription ||
          `Real photograph of ${title} in ${town}, Iowa needed.`,
        38,
        3,
      );
      const wantedSvg = Buffer.from(
        `<svg width="${imgW}" height="${imgH}" xmlns="http://www.w3.org/2000/svg">
          <rect width="${imgW}" height="${imgH}" rx="10" fill="#f9eed8" stroke="#d9a86c" stroke-width="2"/>
          <rect x="0" y="0" width="${imgW}" height="8" fill="#c8372d"/>
          <rect x="${imgW / 2}" y="0" width="${imgW / 2}" height="8" fill="#2563a6"/>
          <rect x="${imgW - 82}" y="18" width="66" height="44" rx="4" fill="#fffaf0" stroke="#c8372d" stroke-width="1.5" stroke-dasharray="4 3"/>
          <text x="${imgW - 49}" y="38" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="#c8372d">POSTCARD</text>
          <text x="${imgW - 49}" y="52" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="#2563a6">WANTED</text>
          <text x="16" y="42" font-family="Arial, sans-serif" font-size="17" font-weight="bold" fill="#8c4600">Help us complete</text>
          <text x="16" y="64" font-family="Arial, sans-serif" font-size="17" font-weight="bold" fill="#8c4600">this postcard!</text>
          <line x1="16" y1="80" x2="${imgW - 16}" y2="80" stroke="#dec297" stroke-width="1.5"/>
          ${wantLines
            .map(
              (ln, idx) =>
                `<text x="16" y="${106 + idx * 20}" font-family="Arial, sans-serif" font-size="13" fill="#4f3624">${xmlEsc(ln)}</text>`,
            )
            .join('')}
          <rect x="16" y="${imgH - 42}" width="172" height="28" rx="14" fill="#c8372d"/>
          <text x="102" y="${imgH - 23}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12.5" font-weight="bold" fill="#ffffff">Share Your Photo (Future)</text>
          <text x="${imgW - 14}" y="${imgH - 23}" text-anchor="end" font-family="Arial, sans-serif" font-size="11.5" fill="#6e523e">No AI photo substitute</text>
        </svg>`,
      );
      composites.push({ input: wantedSvg, left: imgLeft, top: imgTop });
    }
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 3,
      background: '#fffaf0',
    },
  })
    .composite(composites)
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(outPath);

  return outPath;
}

export async function writeAllStagingOutputs({
  dirs,
  countyRecord,
  research,
  discovery,
  verifiedEntries,
  rejectedEntries,
  permissionLeads,
  visionSummary,
  collectionResult,
  reviewReconciliation,
  providerTable,
  timings,
}) {
  fs.mkdirSync(dirs.root, { recursive: true });

  // Read preserved G1 baseline snapshot when available for Before-and-After comparison
  let g1Baseline = null;
  if (dirs.files.g1BaselineSnapshot && fs.existsSync(dirs.files.g1BaselineSnapshot)) {
    try {
      g1Baseline = JSON.parse(fs.readFileSync(dirs.files.g1BaselineSnapshot, 'utf8'));
    } catch {
      g1Baseline = null;
    }
  }

  // 1. county-research.json
  fs.writeFileSync(
    dirs.files.research,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        pipelineVersion: '1.5.0',
        state: countyRecord.state,
        county: countyRecord.name,
        countyLabel: countyRecord.label,
        fips: countyRecord.fips,
        seat: countyRecord.seat,
        communities: research.communities,
        researchMode: research.researchMode,
        researchSources: research.researchSources,
        subjectCount: research.subjects.length,
        tourismLeadCount: (research.tourismLeads || []).length,
        timings,
      },
      null,
      2,
    ),
    'utf8',
  );

  // 2. subjects.json (includes independent Subject Potential Scores)
  fs.writeFileSync(dirs.files.subjects, JSON.stringify(research.subjects, null, 2), 'utf8');

  // 3. photo-candidates.json (strip raw Buffer objects)
  const cleanCandidates = discovery.candidates.map(sanitizeCandidateForJson);
  fs.writeFileSync(
    dirs.files.candidates,
    JSON.stringify(
      {
        totalDiscovered: cleanCandidates.length,
        providers: discovery.providerSummaries,
        candidates: cleanCandidates,
      },
      null,
      2,
    ),
    'utf8',
  );

  // 4. verified-candidates.json
  fs.writeFileSync(
    dirs.files.verified,
    JSON.stringify(verifiedEntries.map(serializeEvaluatedEntry), null, 2),
    'utf8',
  );

  // 5. rejected-candidates.json
  fs.writeFileSync(
    dirs.files.rejected,
    JSON.stringify(
      {
        rejectedCount: rejectedEntries.length,
        permissionNeededCount: permissionLeads.length,
        rejected: rejectedEntries,
        permissionNeededLeads: permissionLeads,
      },
      null,
      2,
    ),
    'utf8',
  );

  // 6. photography-scores.json
  fs.writeFileSync(
    dirs.files.scores,
    JSON.stringify(
      {
        rubricVersion: visionSummary.rubricVersion,
        visionAvailability: {
          available: visionSummary.availability.available,
          credentialPresent: visionSummary.availability.credentialPresent,
          credentialSource: visionSummary.availability.credentialSource || null,
          model: visionSummary.availability.model,
          reason: visionSummary.availability.reason,
        },
        budgetLedger: visionSummary.ledger,
        contactSheetPath: visionSummary.contactSheetPath,
        scores: verifiedEntries.map((e) => ({
          candidateId: e.candidate.id,
          subjectId: e.subject?.id || null,
          subjectName: e.displayTitle || e.subject?.name || null,
          title: e.candidate.title,
          provider: e.candidate.provider,
          geographicVerificationLevel: e.geography?.verificationLevel || e.geography?.status,
          technicalScore: e.technical?.technicalScore ?? null,
          recovery: e.recovery || null,
          vision: e.vision || null,
        })),
      },
      null,
      2,
    ),
    'utf8',
  );

  // 7. selected-photographs.json (with G1.5 statuses, independent approval, dual G2 briefs, Postcards Wanted, readiness)
  fs.writeFileSync(
    dirs.files.selected,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        pipelineVersion: '1.5.0',
        stageStatus: 'STAGED_PENDING_DEVELOPER_APPROVAL',
        county: countyRecord.label,
        state: countyRecord.state,
        fips: countyRecord.fips,
        selectedCount: collectionResult.selectedCount,
        targetCount: collectionResult.targetCount,
        productionReadiness: collectionResult.productionReadiness,
        collectionDiagnostics: collectionResult.collectionDiagnostics,
        g1BaselineComparison: g1Baseline
          ? {
              g1Subjects: g1Baseline.subjectsResearched,
              g15Subjects: research.subjects.length,
              g1Discovered: g1Baseline.discoveredTotal,
              g15Discovered: cleanCandidates.length,
              g1Eligible: g1Baseline.eligibleReviewedCount,
              g15Eligible: verifiedEntries.length,
              g1Selected: g1Baseline.selectedCount,
              g15PhotoReady: collectionResult.productionReadiness?.photoReadyCount ?? collectionResult.selectedCount,
              g15CommunityWanted: collectionResult.productionReadiness?.communityWantedCount ?? 0,
              g15Blocked: collectionResult.productionReadiness?.blockedCount ?? 0,
            }
          : null,
        lineup: collectionResult.orderedLineup.map((slot) => ({
          position: slot.position,
          difficulty: slot.difficulty,
          role: slot.role,
          intendedBoardSize: slot.intendedBoardSize,
          status: slot.status,
          contentStatus: slot.contentStatus,
          approvalStatus: slot.approvalStatus,
          displayTitle: slot.displayTitle || slot.proposedSubject?.displayTitle || null,
          displayTown: slot.displayTown || slot.proposedSubject?.town || null,
          subjectScore: slot.subjectScore || null,
          proposedSubject: slot.proposedSubject || null,
          selectionReason: slot.selectionReason,
          selected: slot.selected ? serializeEvaluatedEntry(slot.selected) : null,
          mosaicBrief: slot.mosaicBrief,
          postcardsWanted: slot.postcardsWanted || null,
          alternatives: slot.selected
            ? (collectionResult.alternativesBySubject[slot.selected.subject.id] || []).map(serializeEvaluatedEntry)
            : [],
        })),
        subjectInventory: collectionResult.subjectInventory || [],
        passedOverHighScorers: collectionResult.passedOverHighScorers,
        photographyRequests: collectionResult.photographyRequests,
      },
      null,
      2,
    ),
    'utf8',
  );

  // 8. review-decisions.json (never overwrites existing human decisions!)
  const nextDecisionsDoc = {
    ...reviewReconciliation.manifest,
    updatedAt: reviewReconciliation.manifest.updatedAt || new Date().toISOString(),
    invalidatedApprovals: reviewReconciliation.invalidatedApprovals,
  };
  fs.writeFileSync(dirs.files.decisions, JSON.stringify(nextDecisionsDoc, null, 2), 'utf8');

  // 9. photography-requests.md
  fs.writeFileSync(
    dirs.files.requestsMd,
    renderPhotographyRequestsMarkdown(countyRecord, collectionResult.photographyRequests, permissionLeads, collectionResult.productionReadiness),
    'utf8',
  );

  // 10. generation-summary.md
  fs.writeFileSync(
    dirs.files.summaryMd,
    renderGenerationSummaryMarkdown({
      countyRecord,
      research,
      providerTable,
      verifiedEntries,
      rejectedEntries,
      permissionLeads,
      visionSummary,
      collectionResult,
      g1Baseline,
      timings,
    }),
    'utf8',
  );

  // 11. G1.5 10-slot photographic contact sheet (JPG)
  if (dirs.files.g15ContactSheet) {
    await generateG15ContactSheet({
      outPath: dirs.files.g15ContactSheet,
      dirs,
      countyRecord,
      collectionResult,
    });
  }

  // 12. Standard local HTML review report (`county-review.html`)
  const reportInput = {
    countyRecord,
    research,
    providerTable,
    verifiedEntries,
    rejectedEntries,
    permissionLeads,
    visionSummary,
    collectionResult,
    reviewManifest: nextDecisionsDoc,
    g1Baseline,
  };
  fs.writeFileSync(
    dirs.files.reviewHtml,
    renderCountyReviewHtml({ ...reportInput, embeddedImageMap: null, isPortable: false }),
    'utf8',
  );

  // 13. Self-contained Portable HTML report (`county-review-portable.html` with base64-embedded eligible thumbnails!)
  if (dirs.files.portableHtml) {
    const embeddedImageMap = await buildEmbeddedPreviewMap(dirs, verifiedEntries);
    fs.writeFileSync(
      dirs.files.portableHtml,
      renderCountyReviewHtml({ ...reportInput, embeddedImageMap, isPortable: true }),
      'utf8',
    );
  }
}

function sanitizeCandidateForJson(c) {
  const { imageBuffer: _buf, ...rest } = c;
  return rest;
}

function serializeEvaluatedEntry(entry) {
  return {
    candidate: sanitizeCandidateForJson(entry.candidate),
    displayTitle: entry.displayTitle || entry.geography?.resolvedDisplayTitle || entry.subject?.name || null,
    displayTown: entry.displayTown || entry.geography?.resolvedDisplayTown || entry.subject?.town || null,
    subject: entry.subject
      ? {
          id: entry.subject.id,
          name: entry.subject.name,
          town: entry.subject.town,
          category: entry.subject.category,
          season: entry.subject.season,
          localSignificance: entry.subject.localSignificance,
          subjectScore: entry.subject.subjectScore || null,
        }
      : null,
    geography: entry.geography,
    authenticity: entry.authenticity,
    rights: entry.rights,
    technical: entry.technical,
    recovery: entry.recovery || null,
    vision: entry.vision,
    campaignVariety: entry.campaignVariety || null,
    effectiveRankScore: entry.effectiveRankScore ?? null,
    isHumanApproved: Boolean(entry.isHumanApproved),
    nearDuplicates: entry.nearDuplicates || [],
  };
}

function renderPhotographyRequestsMarkdown(countyRecord, requests, permissionLeads, readiness) {
  const lines = [
    `# Developer Photography Acquisition & Postcards Wanted List — ${countyRecord.label}, ${countyRecord.state}`,
    '',
    `Generated for **Postcards from the Midwest** (Stage G1.5). Quality, geographic precision, and honest attribution take precedence over filling slots with sub-par or unverified images.`,
    '',
  ];
  if (readiness) {
    lines.push(
      `- **Production Readiness:** \`${readiness.readinessStatus}\` (${readiness.photoReadyCount} \`PHOTO_READY\`, ${readiness.communityWantedCount} \`COMMUNITY_WANTED\`, ${readiness.blockedCount} \`BLOCKED\`)`,
      `- **Photography Coverage:** ${readiness.photoCoveragePct}% — needs **${readiness.photosStillNeededFor8of10}** additional verified photograph(s) to reach the 8/2 production target.`,
      '',
    );
  }

  if (requests.length === 0) {
    lines.push('All 10 proposed county positions have verified, eligible photographs awaiting developer review.');
  } else {
    for (const req of requests) {
      lines.push(`## Priority ${req.priority} — ${req.subject}${req.targetLevelPosition ? ` (Target Level ${req.targetLevelPosition} · ${req.targetDifficulty})` : ''}`);
      lines.push('');
      lines.push(`- **SUBJECT:** ${req.subject}${req.subjectPotentialScore != null ? ` (Subject Potential: **${req.subjectPotentialScore}/100**)` : ''}`);
      lines.push(`- **LOCATION:** ${req.location}`);
      lines.push(`- **CATEGORY:** \`${req.category}\``);
      if (req.impactTowardProductionReadiness) {
        lines.push(`- **READINESS IMPACT:** ${req.impactTowardProductionReadiness}`);
      }
      lines.push(`- **DESIRED PHOTOGRAPH:** ${req.desiredPhotograph}`);
      lines.push(`- **RECOMMENDED COMPOSITION:** ${req.recommendedComposition}`);
      lines.push(`- **RECOMMENDED SEASON:** ${req.recommendedSeason}`);
      lines.push(`- **REASON:** ${req.reason}`);
      lines.push(`- **POTENTIAL LOCAL PARTNERS / SOURCES:** ${req.potentialLocalPartners}`);
      lines.push(`- **STATUS:** \`${req.status}\``);
      lines.push('');
    }
  }

  if (permissionLeads.length > 0) {
    lines.push('---', '', '## Identified Tourism & Organization Permission Leads (`PERMISSION_NEEDED`)', '');
    lines.push('> No restricted photographs were downloaded and no automated outreach was sent.', '');
    for (const lead of permissionLeads) {
      lines.push(`- **${lead.candidate.photographer}** (${lead.candidate.sourceUrl}) — ${lead.candidate.description}${lead.candidate.contactInfo ? ` · *Public contact:* ${lead.candidate.contactInfo}` : ''}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

function renderGenerationSummaryMarkdown({
  countyRecord,
  research,
  providerTable,
  verifiedEntries,
  rejectedEntries,
  permissionLeads,
  visionSummary,
  collectionResult,
  g1Baseline,
  timings,
}) {
  const readiness = collectionResult.productionReadiness || {};
  const lines = [
    `# Stage G1.5 County Photography Recovery & Subject Intelligence Summary — ${countyRecord.label}, ${countyRecord.state} (FIPS ${countyRecord.fips})`,
    '',
    `- **Status:** Staged Pending Developer Approval (G1.5 Only — zero production assets modified)`,
    `- **Production Readiness:** \`${readiness.readinessStatus || 'INCOMPLETE_NEEDS_PHOTOS'}\` (${readiness.photoReadyCount ?? collectionResult.selectedCount} \`PHOTO_READY\`, ${readiness.communityWantedCount ?? 0} \`COMMUNITY_WANTED\`, ${readiness.blockedCount ?? 0} \`BLOCKED\`)`,
    `- **Photography Coverage:** ${readiness.photoCoveragePct ?? collectionResult.selectedCount * 10}% (${readiness.photosStillNeededFor8of10 ?? Math.max(0, 8 - collectionResult.selectedCount)} photo(s) still needed for 8/2 production target)`,
    `- **Subjects Researched:** ${research.subjects.length} across ${(research.communities || []).join(', ')}`,
    `- **Verified & Rights-Eligible Photographs:** ${verifiedEntries.length}`,
    `- **Rejected Candidates:** ${rejectedEntries.length}`,
    `- **Permission-Needed Leads:** ${permissionLeads.length}`,
    `- **Vision Evaluations:** ${visionSummary.ledger.evaluatedCount} (Live paid calls: ${visionSummary.ledger.liveRequestsConsumed}/${visionSummary.ledger.maxLiveRequests}, Cache hits: ${visionSummary.ledger.cacheHits}, Direct Visual Review: ${visionSummary.ledger.directReviewCount || 0}, Pending: ${visionSummary.ledger.pendingCount})`,
    '',
  ];

  if (g1Baseline) {
    lines.push('## Before-and-After Comparison: Original G1 vs. Updated G1.5', '');
    lines.push('| Metric | Original G1 | Updated G1.5 |');
    lines.push('| :--- | :---: | :---: |');
    lines.push(`| Researched Subjects | ${g1Baseline.subjectsResearched} | ${research.subjects.length} |`);
    lines.push(`| Communities Covered | ${g1Baseline.communitiesCount} | ${(research.communities || []).length} |`);
    lines.push(`| Discovered Candidate Records | ${g1Baseline.discoveredTotal} | ${providerTable.reduce((a, r) => a + r.found, 0)} |`);
    lines.push(`| Verified & Tech-Eligible Photographs | ${g1Baseline.eligibleReviewedCount} | ${verifiedEntries.length} |`);
    lines.push(`| Rejected Candidates | ${g1Baseline.rejectedCount} | ${rejectedEntries.length} |`);
    lines.push(`| Permission Leads | ${g1Baseline.permissionLeadsCount} | ${permissionLeads.length} |`);
    lines.push(`| PHOTO_READY Levels | ${g1Baseline.selectedCount} | ${readiness.photoReadyCount ?? collectionResult.selectedCount} |`);
    lines.push(`| COMMUNITY_WANTED Levels | ${g1Baseline.gapCount} (unassigned gaps) | ${readiness.communityWantedCount ?? 0} (fully researched & briefed) |`);
    lines.push(`| Photography Coverage | ${(g1Baseline.selectedCount * 10).toFixed(1)}% | ${readiness.photoCoveragePct ?? 0}% |`);
    lines.push('');
  }

  lines.push('## Proposed Ten-Level County Lineup', '');
  lines.push('| Level | Difficulty | Subject | Subject Score | Photo Score | Geographic Verification | Content Status | G2 Brief Type |');
  lines.push('| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: |');

  for (const slot of collectionResult.orderedLineup) {
    const title = slot.displayTitle || slot.proposedSubject?.displayTitle || '*Unassigned*';
    const sScore = slot.subjectScore?.totalScore != null ? `${slot.subjectScore.totalScore}/100` : '—';
    const pScore = slot.selected?.vision?.totalScore != null ? `${slot.selected.vision.totalScore}/100` : 'Unavailable';
    const geoLvl = slot.selected?.geography?.verificationLevel || 'NO_PHOTO';
    const briefType = slot.mosaicBrief?.briefType || 'NONE';
    lines.push(
      `| ${slot.position} | ${slot.difficulty} | **${title}** | ${sScore} | ${pScore} | \`${geoLvl}\` | \`${slot.contentStatus}\` | \`${briefType}\` |`,
    );
  }

  lines.push('', '## Provider Discovery Breakdown', '');
  lines.push('| Provider | Status | Candidates Found | Eligible | Rejected | Pending / Permission | Selected |');
  lines.push('| :--- | :--- | :---: | :---: | :---: | :---: | :---: |');
  for (const row of providerTable) {
    lines.push(
      `| ${row.label} | \`${row.status}\` | ${row.found} | ${row.eligible} | ${row.rejected} | ${row.pendingReview} | **${row.selected}** |`,
    );
  }

  if (timings) {
    lines.push('', '## Stage Timings', '');
    for (const [k, ms] of Object.entries(timings)) {
      lines.push(`- **${k}:** ${ms} ms`);
    }
  }

  return `${lines.join('\n')}\n`;
}

export function renderCountyReviewHtml({
  countyRecord,
  research,
  providerTable,
  verifiedEntries,
  rejectedEntries,
  permissionLeads,
  visionSummary,
  collectionResult,
  reviewManifest,
  g1Baseline = null,
  embeddedImageMap = null,
  isPortable = false,
}) {
  const totalDiscovered = providerTable.reduce((acc, r) => acc + r.found, 0);
  const diag = collectionResult.collectionDiagnostics;
  const readiness = collectionResult.productionReadiness || {};
  const savedDecisionsJson = JSON.stringify(reviewManifest?.decisions || {});

  const resolveImgSrc = (relPath) => {
    if (!relPath) return null;
    if (isPortable) {
      return embeddedImageMap?.get(relPath) || null;
    }
    return relPath;
  };

  const recoveredEntries = (verifiedEntries || []).filter((e) => e.recovery?.applied);
  const geoFixedEntries = (verifiedEntries || []).filter((e) => e.geography?.geographicOverstatementPrevented);

  const g1ComparisonHtml = g1Baseline
    ? `<section id="section-g1-compare">
        <h2>A. Original G1 vs. Updated G1.5 Before-and-After Comparison</h2>
        <div class="meta-cols">
          <div class="meta-box">
            <h4>Key Metric Progression</h4>
            <table>
              <thead><tr><th>Metric</th><th>Original G1</th><th>Updated G1.5</th></tr></thead>
              <tbody>
                <tr><td>Researched Subjects</td><td>${g1Baseline.subjectsResearched}</td><td><strong>${research.subjects.length}</strong></td></tr>
                <tr><td>Discovered Candidate Records</td><td>${g1Baseline.discoveredTotal}</td><td><strong>${totalDiscovered}</strong></td></tr>
                <tr><td>Verified Eligible Photographs</td><td>${g1Baseline.eligibleReviewedCount}</td><td><strong>${verifiedEntries.length}</strong></td></tr>
                <tr><td>Rejected Candidates</td><td>${g1Baseline.rejectedCount}</td><td>${rejectedEntries.length}</td></tr>
                <tr><td>Permission Leads</td><td>${g1Baseline.permissionLeadsCount}</td><td>${permissionLeads.length}</td></tr>
                <tr><td>PHOTO_READY Levels</td><td>${g1Baseline.selectedCount} / 10</td><td><strong>${readiness.photoReadyCount ?? collectionResult.selectedCount} / 10</strong></td></tr>
                <tr><td>COMMUNITY_WANTED Levels</td><td>${g1Baseline.gapCount} (blank gaps)</td><td><strong>${readiness.communityWantedCount ?? 0} (fully briefed)</strong></td></tr>
                <tr><td>Photography Coverage</td><td>${(g1Baseline.selectedCount * 10).toFixed(1)}%</td><td><strong>${readiness.photoCoveragePct ?? 0}%</strong></td></tr>
                <tr><td>Production Readiness (8/2 Target)</td><td>Incomplete</td><td><strong>${esc(readiness.readinessStatus || 'INCOMPLETE_NEEDS_PHOTOS')}</strong></td></tr>
              </tbody>
            </table>
          </div>
          <div class="meta-box">
            <h4>Original G1 Selected Photos & Gaps (Preserved Baseline)</h4>
            <ul>
              ${(g1Baseline.lineup || [])
                .filter((s) => s.candidateId)
                .map((s) => `<li><strong>Lv ${s.position}:</strong> ${esc(s.subjectName)} — ${s.photoScore}/100 (<code>${esc(s.candidateId)}</code>)</li>`)
                .join('')}
            </ul>
            <p class="small"><strong>Original G1 Gaps:</strong> Levels ${(g1Baseline.lineup || []).filter((s) => !s.candidateId).map((s) => s.position).join(', ')}.</p>
            <p class="small"><strong>Geographic Overstatements Corrected in G1.5:</strong> ${geoFixedEntries.length} candidate(s) received honest county-level titles instead of unsupported specific park/prairie claims.</p>
          </div>
        </div>
      </section>`
    : '';

  const recoveryRowsHtml = recoveredEntries
    .map((e) => {
      const r = e.recovery;
      const origCropSrc = resolveImgSrc(e.technical?.previewCropRel);
      const impCropSrc = resolveImgSrc(r.improvedCropRel);
      const enhSrc = resolveImgSrc(r.enhancedRel);
      return `
      <tr>
        <td><strong>${esc(e.displayTitle || e.subject?.name || e.candidate.title)}</strong><br/><code>${esc(e.candidate.id)}</code></td>
        <td>${origCropSrc ? `<img class="mini-thumb" src="${esc(origCropSrc)}" alt="Original crop" />` : '—'}</td>
        <td>${impCropSrc ? `<img class="mini-thumb" src="${esc(impCropSrc)}" alt="Improved crop" />` : '—'}</td>
        <td>${enhSrc ? `<img class="mini-thumb" src="${esc(enhSrc)}" alt="Conservative enhancement" />` : '—'}</td>
        <td>${r.originalScore ?? '—'} → <strong>${r.updatedReviewedScore ?? e.vision?.totalScore ?? 'Pending'}</strong><br/><span class="small">${r.genuinelyImproved === true ? 'Improved ✓' : r.genuinelyImproved === false ? 'Kept original / no gain' : 'Awaiting review'}</span></td>
        <td class="small">${esc((r.adjustmentsPerformed || []).join('; '))}</td>
      </tr>`;
    })
    .join('\n');

  const lineupCardsHtml = collectionResult.orderedLineup
    .map((slot) => {
      if (!slot.selected) {
        const subj = slot.proposedSubject;
        const pw = slot.postcardsWanted;
        const brief = slot.mosaicBrief;
        return `
        <article class="card card-gap">
          <div class="card-header">
            <div>
              <span class="level-pill">Level ${slot.position} · ${esc(slot.difficulty)} · ${esc(slot.intendedBoardSize)}</span>
              ${subj?.category ? `<span class="cat-pill">${esc(subj.category)}</span>` : ''}
              ${slot.displayTown ? `<span class="town-pill">📍 ${esc(slot.displayTown)}, ${esc(countyRecord.state)}</span>` : ''}
            </div>
            <div class="badges">
              <span class="badge badge-subj">Subject Score: ${slot.subjectScore?.totalScore ?? '—'}/100</span>
              <span class="badge badge-warn">${esc(slot.contentStatus || 'COMMUNITY_WANTED')}</span>
              <span class="badge badge-staged">Approval: ${esc(slot.approvalStatus || 'PENDING_REVIEW')}</span>
            </div>
          </div>

          <h3>${esc(slot.displayTitle || 'Open Slot — Awaiting Local Photography')}</h3>
          <p class="role-note">${esc(slot.selectionReason || slot.role)}</p>

          <div class="meta-cols">
            ${
              pw
                ? `<div class="req-callout">
                    <h4>Future Postcards Wanted Preview (${esc(pw.proposedLevelKey)})</h4>
                    <p style="font-size:15px;margin:4px 0;"><strong>${esc(pw.title)}</strong> — ${esc(pw.subject)} (${esc(pw.location)})</p>
                    <p style="margin:6px 0;">"${esc(pw.message)}"</p>
                    <p class="small"><strong>Action Label:</strong> <code>${esc(pw.suggestedAction)}</code> · <strong>Season:</strong> ${esc(pw.recommendedSeason)} · <strong>In-place upgrade:</strong> Preserves queue &amp; player progress when subject matches.</p>
                    <p class="small"><strong>Desired Photograph:</strong> ${esc(pw.requestedPhotographDescription)}</p>
                  </div>`
                : ''
            }
            ${
              brief
                ? `<div class="brief-box">
                    <h4>G2 Creative Brief — <code>${esc(brief.briefType)}</code> (${esc(brief.mosaicStyle)})</h4>
                    <p><strong>Hero Subject:</strong> ${esc(brief.primarySubject)}</p>
                    <p class="small"><strong>Composition:</strong> ${esc(brief.independentCompositionDirection)}</p>
                    <p class="small"><strong>Unlicensed Photos Excluded:</strong> <code>referenceImages: []</code> (built strictly from verified factual research; zero AI photo reveals).</p>
                  </div>`
                : ''
            }
          </div>
        </article>`;
      }

      const e = slot.selected;
      const b = e.vision?.breakdown || {};
      const alts = collectionResult.alternativesBySubject[e.subject.id] || [];
      const savedDec = reviewManifest?.decisions?.[e.candidate.id]?.decision || '';
      const savedNote = reviewManifest?.decisions?.[e.candidate.id]?.note || '';
      const origSrc = resolveImgSrc(e.technical?.previewOrigRel);
      const cropSrc = resolveImgSrc(e.technical?.previewCropRel);
      const recSrc = e.recovery?.applied ? resolveImgSrc(e.recovery.enhancedRel || e.recovery.improvedCropRel) : null;

      return `
      <article class="card" data-candidate-id="${esc(e.candidate.id)}" data-subject-id="${esc(e.subject.id)}">
        <div class="card-header">
          <div>
            <span class="level-pill">Level ${slot.position} · ${esc(slot.difficulty)} · ${esc(slot.intendedBoardSize)}</span>
            <span class="cat-pill">${esc(e.subject.category)}</span>
            <span class="town-pill">📍 ${esc(slot.displayTown || e.subject.town)}, ${esc(countyRecord.state)}</span>
          </div>
          <div class="badges">
            <span class="badge badge-subj">Subject: ${slot.subjectScore?.totalScore ?? '—'}/100</span>
            <span class="badge badge-score">Photo: ${e.vision?.totalScore ?? '—'}/100</span>
            <span class="badge badge-ok">Geo: ${esc(e.geography.verificationLevel || e.geography.status)}</span>
            <span class="badge badge-ok">Rights: ${esc(e.rights.status)}</span>
            <span class="badge badge-approved">${esc(slot.contentStatus)}</span>
            <span class="badge ${slot.approvalStatus === 'APPROVED' ? 'badge-approved' : 'badge-staged'}">Approval: ${esc(slot.approvalStatus || 'PENDING_REVIEW')}</span>
          </div>
        </div>

        <h3>${esc(slot.displayTitle || e.subject.name)}</h3>
        <p class="role-note">${esc(slot.selectionReason)}</p>

        <div class="photo-grid ${recSrc ? 'photo-grid-3' : ''}">
          <figure class="photo-pane">
            <figcaption>Original Photograph (${e.technical.nativeWidth}×${e.technical.nativeHeight})</figcaption>
            ${origSrc ? `<img src="${esc(origSrc)}" alt="${esc(e.candidate.title)}" />` : '<div class="no-img">No preview</div>'}
          </figure>
          <figure class="photo-pane">
            <figcaption>Original Mobile Crop (1280×780 · ${esc(e.technical.cropProposal.strategy)})</figcaption>
            ${cropSrc ? `<img src="${esc(cropSrc)}" alt="Mobile crop of ${esc(slot.displayTitle)}" />` : '<div class="no-img">No crop preview</div>'}
          </figure>
          ${
            recSrc
              ? `<figure class="photo-pane">
                  <figcaption>G1.5 Recovered / Enhanced Crop (${e.recovery.useRecoveredVersion === false ? 'Attempted — Kept Original' : 'Active Proposal'})</figcaption>
                  <img src="${esc(recSrc)}" alt="Recovered crop of ${esc(slot.displayTitle)}" />
                </figure>`
              : ''
          }
        </div>

        <div class="meta-cols">
          <div class="meta-box">
            <h4>Source, Attribution & Granular Geographic Proof</h4>
            <ul>
              <li><strong>Candidate ID:</strong> <code>${esc(e.candidate.id)}</code> (${esc(e.candidate.provider)})</li>
              <li><strong>Original File:</strong> <a href="${esc(e.candidate.sourceUrl)}" target="_blank" rel="noopener">${esc(e.candidate.title)}</a></li>
              <li><strong>Photographer:</strong> ${esc(e.rights.record.originalPhotographer)}</li>
              <li><strong>License:</strong> ${esc(e.rights.record.license)} (${esc(e.rights.record.requiredAttribution)})</li>
              <li><strong>Geo Verification Level:</strong> <code>${esc(e.geography.verificationLevel || e.geography.status)}</code> — ${esc((e.geography.evidence || []).join(' · '))}</li>
              ${e.geography.geographicOverstatementPrevented ? `<li><strong>Geographic Correction:</strong> Prevented unsupported specific site claim; assigned honest county-level title.</li>` : ''}
            </ul>
          </div>

          <div class="meta-box">
            <h4>Photography Quality (${e.vision?.totalScore ?? '—'}/100) vs. Subject Potential (${slot.subjectScore?.totalScore ?? '—'}/100)</h4>
            <ul class="score-list">
              <li>Visual Beauty: <strong>${b.visualBeauty ?? '—'}/25</strong> · Composition: <strong>${b.composition ?? '—'}/15</strong> · Light/Color: <strong>${b.lightingAndColor ?? '—'}/15</strong></li>
              <li>Local Identity: <strong>${b.localIdentity ?? '—'}/15</strong> · Mosaic Potential: <strong>${b.mosaicPotential ?? '—'}/15</strong> · Shareability: <strong>${b.postcardShareability ?? '—'}/10</strong> · Mobile: <strong>${b.mobilePresentation ?? '—'}/5</strong></li>
              <li>Review Source: <code>${esc(e.vision?.source || 'pending')}</code></li>
            </ul>
            ${e.vision?.visualStrengths?.length ? `<p class="small"><strong>Strengths:</strong> ${esc(e.vision.visualStrengths.join('; '))}</p>` : ''}
            ${e.vision?.visualWeaknesses?.length ? `<p class="small"><strong>Watchouts:</strong> ${esc(e.vision.visualWeaknesses.join('; '))}</p>` : ''}
          </div>
        </div>

        <div class="brief-box">
          <h4>G2 Creative Brief — <code>${esc(slot.mosaicBrief?.briefType || 'PHOTO_REFERENCE')}</code> (${esc(slot.mosaicBrief?.mosaicStyle)})</h4>
          <p><strong>Hero Mosaic Subject:</strong> ${esc(slot.mosaicBrief?.primarySubject)} · <strong>Silhouette:</strong> ${esc(slot.mosaicBrief?.recognizableSilhouette)}</p>
          <p><strong>Composition Direction:</strong> ${esc(slot.mosaicBrief?.suggestedVisualComposition)}</p>
          <p class="small"><strong>Never Invent:</strong> ${esc((slot.mosaicBrief?.featuresNeverToInvent || []).join('; '))}</p>
        </div>

        ${
          alts.length > 0
            ? `<div class="alts-strip">
                <h4>Eligible Alternative Photographs (${alts.length})</h4>
                <div class="alts-grid">
                  ${alts
                    .map((alt) => {
                      const altSrc = resolveImgSrc(alt.technical?.previewCropRel);
                      return `
                    <div class="alt-card">
                      ${altSrc ? `<img src="${esc(altSrc)}" alt="${esc(alt.candidate.title)}" />` : ''}
                      <div class="alt-meta">
                        <strong>Score: ${alt.vision?.totalScore ?? 'Reserve'}/100</strong> · <code>${esc(alt.candidate.id)}</code><br/>
                        <a href="${esc(alt.candidate.sourceUrl)}" target="_blank" rel="noopener">${esc(alt.candidate.title.slice(0, 58))}</a>
                      </div>
                    </div>`;
                    })
                    .join('')}
                </div>
              </div>`
            : ''
        }

        <div class="review-bar">
          <label><strong>Developer Decision:</strong>
            <select class="dec-select" data-id="${esc(e.candidate.id)}" data-subject="${esc(e.subject.id)}" data-sha="${esc(e.technical.sha256)}" data-crop="${esc((e.recovery?.useRecoveredVersion !== false && e.recovery?.improvedCropFingerprint) || e.technical.cropProposal.cropFingerprint)}" data-attr="${esc(e.rights.record.requiredAttribution)}">
              <option value="" ${!savedDec ? 'selected' : ''}>— Pending Developer Review —</option>
              <option value="APPROVE" ${savedDec === 'APPROVE' ? 'selected' : ''}>APPROVE</option>
              <option value="REJECT" ${savedDec === 'REJECT' ? 'selected' : ''}>REJECT</option>
              <option value="FIND_BETTER_PHOTO" ${savedDec === 'FIND_BETTER_PHOTO' ? 'selected' : ''}>FIND_BETTER_PHOTO</option>
              <option value="KEEP_SUBJECT_CHANGE_PHOTO" ${savedDec === 'KEEP_SUBJECT_CHANGE_PHOTO' ? 'selected' : ''}>KEEP_SUBJECT_CHANGE_PHOTO</option>
              <option value="CHANGE_SUBJECT" ${savedDec === 'CHANGE_SUBJECT' ? 'selected' : ''}>CHANGE_SUBJECT</option>
            </select>
          </label>
          <input type="text" class="dec-note" data-id="${esc(e.candidate.id)}" placeholder="Optional creative direction or calibration note..." value="${esc(savedNote)}" />
        </div>
      </article>`;
    })
    .join('\n');

  const subjectInvRowsHtml = (collectionResult.subjectInventory || [])
    .slice()
    .sort((a, b) => (b.subjectPotentialScore || 0) - (a.subjectPotentialScore || 0))
    .map(
      (s) => `
      <tr>
        <td><strong>${esc(s.displayTitle)}</strong><br/><span class="small">${esc(s.town)} · <code>${esc(s.category)}</code></span></td>
        <td><strong>${s.subjectPotentialScore}/100</strong><br/><span class="small">${esc(s.subjectPotentialTier)}</span></td>
        <td>${s.photographyQualityScore != null ? `<strong>${s.photographyQualityScore}/100</strong>` : 'Unavailable'}</td>
        <td><code>${esc(s.geographicVerification)}</code></td>
        <td><span class="badge ${s.contentStatus === 'PHOTO_READY' ? 'badge-ok' : s.contentStatus === 'COMMUNITY_WANTED' ? 'badge-warn' : 'badge-rej'}">${esc(s.contentStatus)}</span></td>
        <td><code>${esc(s.approvalStatus)}</code></td>
      </tr>`,
    )
    .join('\n');

  const rejectedRowsHtml = rejectedEntries
    .slice(0, 120)
    .map(
      (r) => `
      <tr>
        <td><code>${esc(r.candidate.id)}</code></td>
        <td>${esc(r.candidate.provider)}</td>
        <td><a href="${esc(r.candidate.sourceUrl)}" target="_blank" rel="noopener">${esc((r.candidate.title || r.candidate.filename || '').slice(0, 68))}</a></td>
        <td><span class="badge badge-rej">${esc(r.stage)}</span></td>
        <td>${esc(r.reason)}</td>
      </tr>`,
    )
    .join('\n');

  const requestsHtml = collectionResult.photographyRequests
    .map(
      (req) => `
      <div class="req-card">
        <div class="card-header">
          <strong>#${req.priority} · ${esc(req.subject)} (${esc(req.location)})</strong>
          <div>
            ${req.subjectPotentialScore != null ? `<span class="badge badge-subj">Subject: ${req.subjectPotentialScore}/100</span>` : ''}
            <span class="badge badge-warn">${esc(req.status)}${req.targetLevelPosition ? ` · Target Lv ${req.targetLevelPosition}` : ''}</span>
          </div>
        </div>
        ${req.impactTowardProductionReadiness ? `<p class="small"><strong>Readiness Impact:</strong> ${esc(req.impactTowardProductionReadiness)}</p>` : ''}
        <p><strong>Desired Photograph:</strong> ${esc(req.desiredPhotograph)}</p>
        <p><strong>Composition & Season:</strong> ${esc(req.recommendedComposition)} (${esc(req.recommendedSeason)})</p>
        <p class="small"><strong>Why:</strong> ${esc(req.reason)}<br/><strong>Potential Local Sources:</strong> ${esc(req.potentialLocalPartners)}</p>
      </div>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(countyRecord.label)}, ${esc(countyRecord.state)} — Stage G1.5 Photography Review${isPortable ? ' (Portable Standalone)' : ''}</title>
  <style>
    :root {
      --cream: #fffaf0;
      --tan: #f4e7ce;
      --ink: #3b2314;
      --muted: #6e523e;
      --crimson: #c8372d;
      --blue: #2563a6;
      --green: #217a3c;
      --amber: #b86b11;
      --border: #dfC7a2;
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: var(--cream); color: var(--ink); line-height: 1.48; }
    .airmail { height: 10px; background: repeating-linear-gradient(45deg, var(--crimson) 0 14px, #fffaf0 14px 24px, var(--blue) 24px 38px, #fffaf0 38px 48px); }
    .wrap { max-width: 1260px; margin: 0 auto; padding: 24px 20px 64px; }
    header { background: var(--tan); border: 2px solid var(--border); border-radius: 16px; padding: 20px 24px; margin-bottom: 24px; }
    h1 { margin: 0 0 6px; font-size: 27px; }
    h2 { margin: 34px 0 12px; border-bottom: 2px solid var(--border); padding-bottom: 6px; }
    h3 { margin: 8px 0 6px; font-size: 21px; }
    h4 { margin: 0 0 8px; font-size: 13px; text-transform: uppercase; letter-spacing: 0.03em; color: var(--muted); }
    .stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 10px; margin-top: 14px; }
    .stat-card { background: #fffdf8; border: 1.5px solid var(--border); border-radius: 12px; padding: 10px 12px; }
    .stat-num { font-size: 22px; font-weight: 800; color: var(--crimson); }
    .stat-lbl { font-size: 11.5px; color: var(--muted); font-weight: 600; }
    .readiness-bar { margin-top: 14px; padding: 12px 14px; border-radius: 12px; background: ${readiness.isProductionReady ? '#e3f5e8' : '#fff3dc'}; border: 1.5px solid ${readiness.isProductionReady ? '#88c79b' : '#e0a958'}; font-size: 13.5px; }
    .card { background: #fffdf8; border: 2px solid var(--border); border-radius: 16px; padding: 18px 20px; margin-bottom: 20px; box-shadow: 0 4px 12px rgba(59,35,20,0.06); }
    .card-gap { border-style: dashed; background: #fff8eb; }
    .card-header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; }
    .level-pill { background: var(--ink); color: #fffaf0; padding: 4px 10px; border-radius: 999px; font-weight: 700; font-size: 13px; }
    .cat-pill, .town-pill { background: var(--tan); padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; margin-left: 4px; }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; }
    .badge-score { background: var(--blue); color: white; }
    .badge-subj { background: #5a3e8c; color: white; }
    .badge-ok { background: #e3f5e8; color: var(--green); }
    .badge-approved { background: var(--green); color: white; }
    .badge-staged { background: #fef0d6; color: var(--amber); }
    .badge-warn { background: #fde6c4; color: #8c4600; }
    .badge-rej { background: #fbe2e0; color: var(--crimson); }
    .role-note { color: var(--muted); margin: 4px 0 12px; font-size: 14px; }
    .photo-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
    .photo-grid-3 { grid-template-columns: repeat(3, 1fr); }
    @media (max-width: 820px) { .photo-grid, .photo-grid-3, .meta-cols { grid-template-columns: 1fr !important; } }
    .photo-pane { margin: 0; background: var(--tan); border-radius: 12px; padding: 10px; border: 1px solid var(--border); }
    .photo-pane figcaption { font-size: 12px; font-weight: 700; color: var(--muted); margin-bottom: 6px; }
    .photo-pane img { width: 100%; max-height: 300px; object-fit: contain; border-radius: 8px; background: #1e1611; display: block; }
    .mini-thumb { width: 148px; height: 90px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border); display: block; }
    .meta-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 12px; }
    .meta-box, .brief-box { background: #faf3e6; border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; font-size: 13px; }
    .meta-box ul { margin: 0; padding-left: 18px; }
    .brief-box { margin-bottom: 12px; }
    .alts-strip { background: #f8efe0; border-radius: 10px; padding: 12px; margin-bottom: 12px; }
    .alts-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
    .alt-card { background: #fffdf9; border: 1px solid var(--border); border-radius: 8px; padding: 8px; font-size: 12px; }
    .alt-card img { width: 100%; height: 125px; object-fit: cover; border-radius: 6px; margin-bottom: 6px; }
    .review-bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; padding-top: 10px; border-top: 1px dashed var(--border); }
    .review-bar select, .review-bar input { padding: 7px 10px; border-radius: 8px; border: 1.5px solid var(--border); font-size: 13px; }
    .review-bar input { flex: 1; min-width: 240px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; background: #fffdf8; border: 1.5px solid var(--border); }
    th, td { padding: 8px 10px; border-bottom: 1px solid var(--border); text-align: left; vertical-align: top; }
    th { background: var(--tan); }
    .req-card, .req-callout { background: #fff7e8; border: 1.5px solid #e7c08a; border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; }
    .btn { background: var(--crimson); color: white; border: 0; border-radius: 999px; padding: 10px 18px; font-weight: 700; cursor: pointer; font-size: 14px; }
    .small, .muted { font-size: 12px; color: var(--muted); }
    .swatch { display: inline-block; width: 16px; height: 16px; border-radius: 4px; border: 1px solid rgba(0,0,0,0.25); vertical-align: middle; margin-right: 3px; }
  </style>
</head>
<body>
  <div class="airmail"></div>
  <div class="wrap">
    <header>
      <div class="small">POSTCARDS FROM THE MIDWEST · STAGE G1.5 PHOTOGRAPHY RECOVERY &amp; SUBJECT INTELLIGENCE REVIEW ${isPortable ? '(PORTABLE SELF-CONTAINED HTML — ELIGIBLE THUMBNAILS EMBEDDED)' : '(STAGED — NOT LIVE)'}</div>
      <h1>${esc(countyRecord.label)}, ${esc(countyRecord.state)} (FIPS ${esc(countyRecord.fips)}) — G1.5 County Review</h1>
      <p style="margin:4px 0 0;color:var(--muted);">County Seat: <strong>${esc(countyRecord.seat)}</strong> · Communities Researched: ${esc((research.communities || []).join(', '))}</p>
      <div class="stats-grid">
        <div class="stat-card"><div class="stat-num">${research.subjects.length}</div><div class="stat-lbl">Subjects Researched</div></div>
        <div class="stat-card"><div class="stat-num">${totalDiscovered}</div><div class="stat-lbl">Candidates Discovered</div></div>
        <div class="stat-card"><div class="stat-num">${verifiedEntries.length}</div><div class="stat-lbl">Verified Eligible</div></div>
        <div class="stat-card"><div class="stat-num">${recoveredEntries.length}</div><div class="stat-lbl">Recovery Evaluated</div></div>
        <div class="stat-card"><div class="stat-num">${readiness.photoReadyCount ?? collectionResult.selectedCount}/10</div><div class="stat-lbl">PHOTO_READY</div></div>
        <div class="stat-card"><div class="stat-num">${readiness.communityWantedCount ?? 0}</div><div class="stat-lbl">COMMUNITY_WANTED</div></div>
        <div class="stat-card"><div class="stat-num">${readiness.blockedCount ?? 0}</div><div class="stat-lbl">BLOCKED</div></div>
        <div class="stat-card"><div class="stat-num">${readiness.photoCoveragePct ?? 0}%</div><div class="stat-lbl">Photo Coverage</div></div>
      </div>
      <div class="readiness-bar">
        <strong>Production Readiness:</strong> <code>${esc(readiness.readinessStatus || 'INCOMPLETE_NEEDS_PHOTOS')}</code> ·
        <strong>Target:</strong> ${esc(readiness.targetDistribution || '8 PHOTO_READY / max 2 COMMUNITY_WANTED / 0 BLOCKED')} ·
        <strong>Developer Approval:</strong> Separate required step before G2 or production promotion.
        ${(readiness.ruleViolations || []).length ? `<br/><span class="small"><strong>Remaining Readiness Requirements:</strong> ${esc(readiness.ruleViolations.join(' | '))}</span>` : ''}
      </div>
    </header>

    ${g1ComparisonHtml}

    <section id="section-providers">
      <h2>B. Multi-Source Discovery &amp; Non-Destructive Photography Recovery</h2>
      <p class="small">Vision Model: <strong>${esc(visionSummary.availability.model || 'Direct Visual Review / Offline')}</strong> (${esc(visionSummary.availability.reason)}) · Paid Live Calls: <strong>${visionSummary.ledger.liveRequestsConsumed}/${visionSummary.ledger.maxLiveRequests}</strong> · Cache Hits: <strong>${visionSummary.ledger.cacheHits}</strong> · Direct Review: <strong>${visionSummary.ledger.directReviewCount || 0}</strong></p>
      <table>
        <thead>
          <tr><th>Provider</th><th>Status</th><th>Found</th><th>Eligible</th><th>Rejected</th><th>Pending / Permission</th><th>Selected</th></tr>
        </thead>
        <tbody>
          ${providerTable
            .map(
              (r) =>
                `<tr><td><strong>${esc(r.label)}</strong></td><td><code>${esc(r.status)}</code></td><td>${r.found}</td><td>${r.eligible}</td><td>${r.rejected}</td><td>${r.pendingReview}</td><td><strong>${r.selected}</strong></td></tr>`,
            )
            .join('')}
        </tbody>
      </table>
      ${
        recoveredEntries.length > 0
          ? `<h3 style="margin-top:20px;">Non-Destructive Crop &amp; Tonal Recovery Comparisons (${recoveredEntries.length})</h3>
            <table>
              <thead><tr><th>Subject &amp; Candidate</th><th>Original Crop</th><th>Improved Crop</th><th>Conservative Enhanced</th><th>Original → Updated Score</th><th>Adjustments Performed</th></tr></thead>
              <tbody>${recoveryRowsHtml}</tbody>
            </table>`
          : ''
      }
    </section>

    <section id="section-lineup">
      <h2>C. Visual Review — Proposed Ten-Level Clay County Lineup (Three-Peak Rolling Wave)</h2>
      <p class="small">Every level pairs independent <strong>Subject Potential Score</strong> with honest <strong>Photography Score</strong>, granular geographic verification, and dual G2 creative briefs (<code>PHOTO_REFERENCE</code> vs. <code>ORIGINAL_RESEARCHED</code>).</p>
      ${lineupCardsHtml}
    </section>

    <section id="section-inventory">
      <h2>Independent Subject Potential Inventory (${(collectionResult.subjectInventory || []).length} Subjects)</h2>
      <table>
        <thead><tr><th>Subject &amp; Community</th><th>Subject Score</th><th>Best Photo Score</th><th>Geo Level</th><th>Content Status</th><th>Approval</th></tr></thead>
        <tbody>${subjectInvRowsHtml}</tbody>
      </table>
    </section>

    <section id="section-acquisition">
      <h2>D. Ranked Developer Photography Acquisition List</h2>
      ${requestsHtml || '<p>No outstanding photography requests.</p>'}
    </section>

    <section id="section-collection">
      <h2>Collection Spread &amp; Palette Diagnostics</h2>
      <div class="meta-cols">
        <div class="meta-box">
          <h4>Distribution Summary</h4>
          <ul>
            <li><strong>PHOTO_READY Categories (${diag.distinctCategories}):</strong> ${esc(JSON.stringify(diag.categoryDistribution))}</li>
            <li><strong>Geographic Spread:</strong> ${esc(JSON.stringify(diag.geographicDistribution))}</li>
            <li><strong>Proposed County Finale:</strong> ${esc(JSON.stringify(diag.proposedCountyFinale))}</li>
          </ul>
          ${diag.showcaseGuidelineExceptions.length ? `<p class="small"><strong>Notes:</strong> ${esc(diag.showcaseGuidelineExceptions.join(' | '))}</p>` : ''}
        </div>
        <div class="meta-box">
          <h4>Dominant Color Variety Across PHOTO_READY Stops</h4>
          <ul>
            ${diag.dominantColorVariety
              .map(
                (row) =>
                  `<li>Lv ${row.position} (${esc(row.subject)}): ${(row.colors || [])
                    .map((hex) => `<span class="swatch" style="background:${esc(hex)}" title="${esc(hex)}"></span>`)
                    .join('')}</li>`,
              )
              .join('')}
          </ul>
        </div>
      </div>
    </section>

    <section id="section-rejected">
      <h2>Rejected Photographs (${rejectedEntries.length})</h2>
      <table>
        <thead><tr><th>Candidate ID</th><th>Provider</th><th>Source Title</th><th>Stage</th><th>Rejection Reason</th></tr></thead>
        <tbody>${rejectedRowsHtml}</tbody>
      </table>
    </section>

    <section id="section-export">
      <h2>Developer Review &amp; Calibration Export</h2>
      <p>Choose decisions on any proposed card above and click <strong>Download review-decisions.json</strong>. Import via <code>npm run county:review -- --state ${esc(countyRecord.state)} --county ${esc(countyRecord.name)} --import path/to/review-decisions.json</code>.</p>
      <button type="button" class="btn" id="export-btn">Download review-decisions.json</button>
    </section>
  </div>
  <div class="airmail"></div>

  <script>
    const initialDecisions = ${savedDecisionsJson};
    document.getElementById('export-btn').addEventListener('click', () => {
      const decisions = Object.assign({}, initialDecisions);
      document.querySelectorAll('.dec-select').forEach((sel) => {
        const id = sel.getAttribute('data-id');
        const val = sel.value;
        const noteInput = document.querySelector('.dec-note[data-id="' + id + '"]');
        const note = noteInput ? noteInput.value.trim() : '';
        if (!val && !note) return;
        decisions[id] = {
          candidateId: id,
          subjectId: sel.getAttribute('data-subject'),
          decision: val || 'PENDING',
          note,
          lockedPhotoSha256: sel.getAttribute('data-sha'),
          lockedCropFingerprint: sel.getAttribute('data-crop'),
          lockedAttribution: sel.getAttribute('data-attr'),
          decidedAt: new Date().toISOString()
        };
      });
      const payload = { schemaVersion: '1.5.0', updatedAt: new Date().toISOString(), decisions };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'review-decisions.json';
      a.click();
    });
  </script>
</body>
</html>`;
}
