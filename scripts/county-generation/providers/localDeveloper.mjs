// Stage B — Source 1: Local Developer Photography Adapter
// Supports assets/local-photos/<STATE>/<county>/ with JSON or CSV manifest.
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../config.mjs';
import { parseSimpleCsv, stableCandidateId } from './utils.mjs';

export async function discoverLocalDeveloperPhotos({ countyRecord, customLocalDir = null }) {
  const folder = customLocalDir
    ? path.resolve(customLocalDir)
    : path.join(REPO_ROOT, 'assets', 'local-photos', countyRecord.state, countyRecord.slug);

  if (!fs.existsSync(folder)) {
    return {
      provider: 'local_developer',
      status: 'IMPLEMENTED_EMPTY',
      tested: true,
      note: `No local developer folder present yet at ${path.relative(REPO_ROOT, folder)}`,
      candidates: [],
    };
  }

  let entries = [];
  const jsonManifest = path.join(folder, 'manifest.json');
  const csvManifest = path.join(folder, 'manifest.csv');
  let manifestPathUsed = null;

  if (fs.existsSync(jsonManifest)) {
    const parsed = JSON.parse(fs.readFileSync(jsonManifest, 'utf8'));
    entries = Array.isArray(parsed) ? parsed : parsed.photos || [];
    manifestPathUsed = jsonManifest;
  } else if (fs.existsSync(csvManifest)) {
    entries = parseSimpleCsv(fs.readFileSync(csvManifest, 'utf8')).map((row) => ({
      ...row,
      priority: /^(true|1|yes)$/i.test(String(row.priority || '')),
      focalPoint:
        row.focalX && row.focalY ? { x: Number(row.focalX), y: Number(row.focalY) } : null,
    }));
    manifestPathUsed = csvManifest;
  }

  const candidates = [];
  for (const item of entries) {
    const filename = String(item.filename || '').trim();
    if (!filename) continue;
    const filePath = path.join(folder, filename);
    if (!fs.existsSync(filePath)) continue;

    candidates.push({
      id: stableCandidateId('local_developer', `${countyRecord.state}:${countyRecord.slug}:${filename}`),
      provider: 'local_developer',
      providerPriority: 1,
      priorityFlag: Boolean(item.priority),
      filename,
      localFilePath: filePath,
      manifestPath: manifestPathUsed,
      title: item.actualSubject || filename,
      actualSubject: item.actualSubject || '',
      description: item.description || item.sourceInfo || item.actualSubject || '',
      photographer: item.photographer || 'Local Developer',
      author: item.photographer || 'Local Developer',
      publicCredit: item.publicCredit || `Photo: ${item.photographer || 'Postcards from the Midwest'}`,
      county: item.county || countyRecord.name,
      state: item.state || countyRecord.state,
      town: item.town || countyRecord.seat,
      placeText: `${item.town || countyRecord.seat}, ${item.county || countyRecord.name} County, ${item.state || countyRecord.state}`,
      captureDate: item.captureDate || null,
      season: item.season || null,
      permissionStatus: item.permissionStatus || 'approved',
      license: item.license || 'Developer Owned / Licensed',
      sourceUrl: item.sourceInfo || `local://${countyRecord.state}/${countyRecord.slug}/${filename}`,
      focalPoint: item.focalPoint || null,
      preferredSubjectId: item.preferredSubjectId || null,
      preferredCrop: item.preferredCrop || null,
      allowVisionUpload: item.allowVisionUpload !== false,
      documentedProvenance: Boolean(item.actualSubject && (item.county || item.town)),
      lat: Number.isFinite(Number(item.lat)) ? Number(item.lat) : null,
      lon: Number.isFinite(Number(item.lon)) ? Number(item.lon) : null,
      categories: ['Local Developer Photography'],
    });
  }

  return {
    provider: 'local_developer',
    status: candidates.length > 0 ? 'IMPLEMENTED_ACTIVE' : 'IMPLEMENTED_EMPTY',
    tested: true,
    note:
      candidates.length > 0
        ? `Loaded ${candidates.length} developer photograph(s) from ${path.relative(REPO_ROOT, folder)}`
        : `Folder ${path.relative(REPO_ROOT, folder)} exists with 0 manifest photo entries`,
    candidates,
  };
}
