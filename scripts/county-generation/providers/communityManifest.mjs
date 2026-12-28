// Stage B — Source 2: Approved Community Photography Manifest Adapter
// Read-only local export adapter. NEVER connects to or modifies production Supabase during G1.
// Enforces privacy (never leaks private submitter emails/IDs into public attribution) and never assumes
// Neighbors' Postcards gallery approval automatically grants campaign + derivative + share rights.
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT, normalizeCountySlug } from '../config.mjs';
import { stableCandidateId } from './utils.mjs';

export async function discoverCommunityPhotos({ countyRecord, customManifestPath = null }) {
  const candidatesPaths = customManifestPath
    ? [path.resolve(customManifestPath)]
    : [
        path.join(REPO_ROOT, 'data', 'community-photos', `${countyRecord.state.toLowerCase()}-${countyRecord.slug}.json`),
        path.join(REPO_ROOT, 'data', 'community-photos', 'approved-manifest.json'),
      ];

  const existingPath = candidatesPaths.find((p) => fs.existsSync(p));
  if (!existingPath) {
    return {
      provider: 'community_manifest',
      status: 'IMPLEMENTED_EMPTY',
      tested: true,
      note: 'No local approved community photography export manifest present (production Supabase untouched)',
      candidates: [],
    };
  }

  const raw = JSON.parse(fs.readFileSync(existingPath, 'utf8'));
  const items = Array.isArray(raw) ? raw : raw.photos || [];
  const candidates = [];

  for (const item of items) {
    if (normalizeCountySlug(item.county) !== countyRecord.slug) continue;
    const publicName = String(item.publicDisplayName || item.neighborName || 'Iowa Neighbor').trim();
    // Explicitly strip any private fields (email, author_key, user_id, raw EXIF GPS)
    const idKey = item.id || item.filename || item.imageUrl;
    if (!idKey) continue;

    candidates.push({
      id: stableCandidateId('community_manifest', `${countyRecord.slug}:${idKey}`),
      provider: 'community_manifest',
      providerPriority: 2,
      priorityFlag: false,
      filename: item.filename || path.basename(String(item.localFilePath || item.imageUrl || idKey)),
      localFilePath: item.localFilePath ? path.resolve(path.dirname(existingPath), item.localFilePath) : null,
      imageUrl: item.imageUrl || null,
      title: item.title || item.caption || 'Neighbor Postcard',
      actualSubject: item.subject || item.title || '',
      description: item.story || item.caption || '',
      photographer: publicName,
      author: publicName,
      publicCredit: `Photo by ${publicName}`,
      county: countyRecord.name,
      state: item.state || countyRecord.state,
      town: item.town || countyRecord.seat,
      placeText: `${item.town || countyRecord.seat}, ${countyRecord.label}, ${countyRecord.state}`,
      captureDate: item.capturedSeason || null,
      season: item.capturedSeason || null,
      campaignRightsGranted: item.campaignRightsGranted === true,
      derivativeMosaicRightsGranted: item.derivativeMosaicRightsGranted === true,
      externalShareRightsGranted: item.externalShareRightsGranted === true,
      permissionEvidenceRef: item.consentVersion || item.permissionEvidenceRef || null,
      license:
        item.campaignRightsGranted && item.derivativeMosaicRightsGranted && item.externalShareRightsGranted
          ? 'Community Campaign & Derivative License'
          : "Neighbors' Postcards Gallery Approval Only",
      sourceUrl: item.publicPostcardUrl || `community://${idKey}`,
      preferredSubjectId: item.preferredSubjectId || null,
      documentedProvenance: true,
      // Respect GPS-stripping privacy: never read or store private EXIF GPS on community photos
      lat: null,
      lon: null,
      categories: ['Approved Community Photography'],
    });
  }

  return {
    provider: 'community_manifest',
    status: candidates.length > 0 ? 'IMPLEMENTED_ACTIVE' : 'IMPLEMENTED_EMPTY',
    tested: true,
    note: `Inspected local community manifest (${candidates.length} matching ${countyRecord.label} item(s))`,
    candidates,
  };
}
