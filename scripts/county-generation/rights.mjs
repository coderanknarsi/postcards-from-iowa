// Stage E — Photograph Authenticity and Rights Verification Engine
// Enforces genuine photography for Victory reveals (rejecting AI art, illustrations, maps, orthophotos,
// ISS orbital shots, halftone vintage postcards, watermarks) and strict commercial + derivative rights.

export const RIGHTS_STATUS = {
  ELIGIBLE: 'ELIGIBLE',
  PERMISSION_NEEDED: 'PERMISSION_NEEDED',
  RIGHTS_REVIEW: 'RIGHTS_REVIEW',
  INCOMPATIBLE_LICENSE: 'INCOMPATIBLE_LICENSE',
};

export const AUTHENTICITY_STATUS = {
  AUTHENTIC_PHOTO: 'AUTHENTIC_PHOTO',
  REJECTED_NON_PHOTO: 'REJECTED_NON_PHOTO',
  NEEDS_REVIEW: 'NEEDS_REVIEW',
};

const NON_PHOTO_PATTERNS = [
  { pattern: /\boriginal illustration\b|\boriginal artwork\b|\billustration:\s*postcards/i, reason: 'Illustrated artwork substitute rather than genuine photograph' },
  { pattern: /\bai[- ]generated\b|\bmidjourney\b|\bdall[-·]?e\b|\bstable diffusion\b|\bnano banana\b|\bsynthetic image\b/i, reason: 'AI-generated image' },
  { pattern: /\bsanborn fire insurance map\b|\bcensus enumeration district map\b|\bincorporated and unincorporated areas\b|\biamap-doton\b|\blocator map\b|\bage pyramid\b|\bpopplot\b|\bpop2020\b/i, reason: 'Map, chart, or statistical diagram' },
  { pattern: /^file:m\s+\d{7}\s+(?:ne|nw|se|sw)\b|\borthophoto\b|\busgs\s+quad/i, reason: 'USGS aerial orthophoto quadrangle tile rather than ground/scenic photograph' },
  { pattern: /^file:iss\d{3}-e-\d+|\bview of earth\b|\binternational space station\b/i, reason: 'Orbital satellite / ISS nadir photograph rather than local landmark photograph' },
  { pattern: /\blarge letter postcard\b|\blinen postcard\b|\bvintage postcard\b|\bchromolithograph\b/i, reason: 'Printed vintage/illustrated postcard graphic rather than original photograph' },
  { pattern: /\boil painting\b|\bwatercolor\b|\bacrylic painting\b|\btravel poster\b|\bpixel[- ]?art\b|\bscreenshot\b|\bcoat of arms\b|\bflag of\b|\bseal of\b/i, reason: 'Painting, poster, screenshot, or emblem graphic' },
  { pattern: /\bwatermark(?:ed)?\b|\bgetty images\b|\bshutterstock\b|\balamy\b|\badobe stock preview\b/i, reason: 'Watermarked stock preview' },
];

const UNCERTAIN_AUTHENTICITY_PATTERNS = [
  { pattern: /\bcomposite\b|\bphotomontage\b|\bhdr panorama composite\b|\bcolorized\b|\bretouched illustration\b/i, reason: 'Potential composite or colorized historical image requiring human authenticity review' },
];

/**
 * Evaluates whether a candidate represents a genuine photograph suitable for a Victory postcard reveal.
 */
export function verifyPhotographAuthenticity(candidate) {
  const mime = String(candidate.mime ?? '').toLowerCase();
  const filename = String(candidate.filename ?? candidate.title ?? '');
  const title = String(candidate.title ?? '');
  const description = String(candidate.description ?? '');
  const credit = String(candidate.credit ?? '');
  const categories = (candidate.categories ?? []).join(' | ');
  const combined = `${filename} ${title} ${description} ${credit} ${categories}`;

  if (/svg|pdf|gif|djvu|ogg|webm|mp4/.test(mime) || /\.(svg|pdf|gif|djvu)$/i.test(filename)) {
    return {
      status: AUTHENTICITY_STATUS.REJECTED_NON_PHOTO,
      isGenuinePhotograph: false,
      reasons: [`Unsupported non-photographic file format (${mime || path.extname(filename)})`],
    };
  }

  if (candidate.isIllustration || candidate.isAiGenerated) {
    return {
      status: AUTHENTICITY_STATUS.REJECTED_NON_PHOTO,
      isGenuinePhotograph: false,
      reasons: ['Explicitly flagged as illustration or AI-generated imagery'],
    };
  }

  for (const rule of NON_PHOTO_PATTERNS) {
    if (rule.pattern.test(combined)) {
      return {
        status: AUTHENTICITY_STATUS.REJECTED_NON_PHOTO,
        isGenuinePhotograph: false,
        reasons: [rule.reason],
      };
    }
  }

  for (const rule of UNCERTAIN_AUTHENTICITY_PATTERNS) {
    if (rule.pattern.test(combined)) {
      return {
        status: AUTHENTICITY_STATUS.NEEDS_REVIEW,
        isGenuinePhotograph: null,
        reasons: [rule.reason],
      };
    }
  }

  return {
    status: AUTHENTICITY_STATUS.AUTHENTIC_PHOTO,
    isGenuinePhotograph: true,
    reasons: [],
  };
}

const path = {
  extname(s) {
    const m = String(s).match(/\.[a-z0-9]+$/i);
    return m ? m[0] : '';
  },
};

/**
 * Normalizes and validates commercial, cropping, puzzle-adaptation, and exported postcard sharing rights.
 */
export function verifyPhotographRights(candidate) {
  const provider = String(candidate.provider ?? '');
  const rawLicense = String(candidate.license ?? '').trim();
  const lowerLic = rawLicense.toLowerCase();
  const licenseUrl = candidate.licenseUrl || null;
  const photographer = String(candidate.photographer || candidate.author || '').trim() || 'Unknown photographer';
  const sourceUrl = String(candidate.sourceUrl || candidate.source || '').trim();
  const filename = String(candidate.filename || candidate.title || '').trim();

  const baseRecord = {
    originalPhotographer: photographer,
    originalSourceUrl: sourceUrl,
    originalFilename: filename,
    license: rawLicense || 'Unknown',
    licenseVersion: extractLicenseVersion(rawLicense),
    licenseUrl,
    requiredAttribution: '',
    commercialUsageEligible: false,
    croppingAndModificationEligible: false,
    puzzleAdaptationEligible: false,
    exportedSharingEligible: false,
    additionalObligations: [],
    permissionEvidenceRef: candidate.permissionEvidenceRef || null,
  };

  // 1. Tourism / permission leads (Stage B Source 7)
  if (provider === 'tourism_lead' || candidate.permissionStatus === 'permission_needed') {
    return {
      status: RIGHTS_STATUS.PERMISSION_NEEDED,
      reasons: ['Written commercial & derivative permission required from photographer or organization before download/use'],
      record: {
        ...baseRecord,
        license: rawLicense || 'All Rights Reserved / Permission Required',
      },
    };
  }

  // 2. Local developer photography (Stage B Source 1)
  if (provider === 'local_developer') {
    const perm = String(candidate.permissionStatus ?? '').toLowerCase();
    if (perm === 'approved' || perm === 'owned' || perm === 'licensed') {
      const publicCredit = candidate.publicCredit || `Photo: ${photographer}`;
      return {
        status: RIGHTS_STATUS.ELIGIBLE,
        reasons: ['Verified developer-supplied photography with documented campaign & derivative permission'],
        record: {
          ...baseRecord,
          license: rawLicense || 'Developer Owned / Licensed',
          requiredAttribution: publicCredit,
          commercialUsageEligible: true,
          croppingAndModificationEligible: true,
          puzzleAdaptationEligible: true,
          exportedSharingEligible: true,
          permissionEvidenceRef: candidate.permissionEvidenceRef || candidate.manifestPath || 'local-developer-manifest',
        },
      };
    }
    return {
      status: RIGHTS_STATUS.PERMISSION_NEEDED,
      reasons: [`Local photo manifest permissionStatus="${candidate.permissionStatus || 'missing'}" is not approved`],
      record: baseRecord,
    };
  }

  // 3. Approved community photography (Stage B Source 2)
  // Approval for Neighbors' Postcards does NOT automatically grant campaign, derivative mosaic, or external sharing rights!
  if (provider === 'community_manifest') {
    const hasFullCampaignScope =
      candidate.campaignRightsGranted === true &&
      candidate.derivativeMosaicRightsGranted === true &&
      candidate.externalShareRightsGranted === true;
    if (!hasFullCampaignScope) {
      return {
        status: RIGHTS_STATUS.PERMISSION_NEEDED,
        reasons: [
          'Community submission lacks explicit campaign, derivative mosaic, and external share authorization beyond Neighbors\' Postcards gallery display',
        ],
        record: {
          ...baseRecord,
          license: rawLicense || 'Neighbors\' Postcards Gallery Only',
        },
      };
    }
    const publicCredit = candidate.publicCredit || `Photo by ${photographer}`;
    return {
      status: RIGHTS_STATUS.ELIGIBLE,
      reasons: ['Community photograph carries documented campaign, derivative mosaic, and external share permission'],
      record: {
        ...baseRecord,
        license: rawLicense || 'Community Campaign License',
        requiredAttribution: publicCredit,
        commercialUsageEligible: true,
        croppingAndModificationEligible: true,
        puzzleAdaptationEligible: true,
        exportedSharingEligible: true,
        permissionEvidenceRef: candidate.permissionEvidenceRef || 'community-campaign-consent',
      },
    };
  }

  // 4. Explicit incompatible licenses: NonCommercial (NC), NoDerivatives (ND), Fair Use, All Rights Reserved
  if (
    /\bnc\b|non-?commercial|\bnd\b|no-?deriv|fair\s*use|all\s*rights\s*reserved|copyrighted,\s*non-?free/i.test(lowerLic)
  ) {
    return {
      status: RIGHTS_STATUS.INCOMPATIBLE_LICENSE,
      reasons: [`License "${rawLicense}" prohibits commercial app usage or derivative cropping/adaptation`],
      record: baseRecord,
    };
  }

  // 5. Government & public collections (Stage B Source 5) — must verify per-item rights statement, never assume .gov === PD
  if (provider === 'gov_collection') {
    const rightsText = `${rawLicense} ${candidate.rightsAdvisory ?? ''} ${candidate.rightsStatement ?? ''}`.toLowerCase();
    if (/restricted|copyright|permission required|privacy|publicity|uncertain|may be protected/i.test(rightsText) &&
        !/no known restrictions|public domain|work of the u\.?s\.? federal government|cc0/i.test(rightsText)) {
      return {
        status: RIGHTS_STATUS.RIGHTS_REVIEW,
        reasons: [`Government collection item carries non-clear rights advisory: "${candidate.rightsAdvisory || rawLicense}"`],
        record: baseRecord,
      };
    }
    if (/no known restrictions|public domain|u\.?s\.? federal government|united states government work|\bcc0\b/i.test(rightsText)) {
      return {
        status: RIGHTS_STATUS.ELIGIBLE,
        reasons: ['Verified unambiguous public-domain / no-known-restrictions rights statement on public collection record'],
        record: {
          ...baseRecord,
          license: rawLicense || 'Public domain (No known restrictions)',
          requiredAttribution: `Photo: ${photographer} (${candidate.collectionName || 'Public Collection'})`,
          commercialUsageEligible: true,
          croppingAndModificationEligible: true,
          puzzleAdaptationEligible: true,
          exportedSharingEligible: true,
          permissionEvidenceRef: sourceUrl || 'public-collection-rights-statement',
        },
      };
    }
    return {
      status: RIGHTS_STATUS.RIGHTS_REVIEW,
      reasons: [`Government/public collection item lacks explicit public-domain or open license confirmation ("${rawLicense || 'unspecified'}")`],
      record: baseRecord,
    };
  }

  // 6. Public Domain & CC0 (Wikimedia Commons, iNaturalist, Flickr Commons)
  if (/^pd\b|public\s*domain|\bcc0\b|zero\s*1\.0/i.test(lowerLic)) {
    return {
      status: RIGHTS_STATUS.ELIGIBLE,
      reasons: [`Open public-domain / CC0 dedication (${rawLicense})`],
      record: {
        ...baseRecord,
        requiredAttribution: `Photo: ${photographer} (${rawLicense})`,
        commercialUsageEligible: true,
        croppingAndModificationEligible: true,
        puzzleAdaptationEligible: true,
        exportedSharingEligible: true,
        permissionEvidenceRef: licenseUrl || sourceUrl,
      },
    };
  }

  // 7. CC BY and CC BY-SA (commercial + derivatives allowed with attribution; SA requires share-alike notice on modified photo)
  const isCcBySa = /\bcc[-_\s]?by[-_\s]?sa\b/i.test(lowerLic);
  const isCcBy = !isCcBySa && /\bcc[-_\s]?by\b/i.test(lowerLic);
  if (isCcBy || isCcBySa) {
    if (!photographer || /^unknown\b/i.test(photographer) || !sourceUrl) {
      return {
        status: RIGHTS_STATUS.RIGHTS_REVIEW,
        reasons: ['Attribution license requires verifiable author and source URL, which are incomplete'],
        record: baseRecord,
      };
    }
    const viaLabel =
      provider === 'wikimedia_commons'
        ? ', via Wikimedia Commons'
        : provider === 'inaturalist'
          ? ', via iNaturalist'
          : provider === 'flickr_cc'
            ? ', via Flickr'
            : '';
    const normLabel = normalizeCcLabel(rawLicense, isCcBySa);
    const obligations = ['Display photographer credit and license link on postcard reveal and exported card'];
    if (isCcBySa) {
      obligations.push('Share-Alike applies to cropped/adjusted derivatives of the photograph itself (playable pixel mosaic is separate independent artwork)');
    }
    return {
      status: RIGHTS_STATUS.ELIGIBLE,
      reasons: [`Verified commercial + derivative Creative Commons license (${normLabel})`],
      record: {
        ...baseRecord,
        license: normLabel,
        requiredAttribution: `Photo: ${photographer} / ${normLabel}${viaLabel}`,
        commercialUsageEligible: true,
        croppingAndModificationEligible: true,
        puzzleAdaptationEligible: true,
        exportedSharingEligible: true,
        additionalObligations: obligations,
        permissionEvidenceRef: licenseUrl || sourceUrl,
      },
    };
  }

  // 8. Unknown / unrecognized license -> NEVER auto-accept!
  return {
    status: RIGHTS_STATUS.RIGHTS_REVIEW,
    reasons: [`Unrecognized or missing license ("${rawLicense || 'unknown'}") held for manual rights review`],
    record: baseRecord,
  };
}

function extractLicenseVersion(raw) {
  const m = String(raw ?? '').match(/(\d+\.\d+)/);
  return m ? m[1] : null;
}

function normalizeCcLabel(raw, isSa) {
  const ver = extractLicenseVersion(raw) || '4.0';
  return isSa ? `CC BY-SA ${ver}` : `CC BY ${ver}`;
}
