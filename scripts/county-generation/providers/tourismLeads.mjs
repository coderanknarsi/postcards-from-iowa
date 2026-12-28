// Stage B — Source 7: Tourism and Local Photography Permission Leads Adapter
// Records exceptional photography leads where commercial/derivative permission is missing as PERMISSION_NEEDED.
// NEVER downloads or publishes restricted photographs and NEVER sends emails or outreach.
import { stableCandidateId } from './utils.mjs';

export async function discoverTourismLeads({ countyRecord, research }) {
  const leads = research.tourismLeads || [];
  const candidates = leads.map((lead) => ({
    id: stableCandidateId('tourism_lead', `${countyRecord.slug}:${lead.id || lead.sourcePage}:${lead.subjectId || ''}`),
    provider: 'tourism_lead',
    providerPriority: 7,
    priorityFlag: false,
    filename: null,
    localFilePath: null,
    imageUrl: null,
    originalUrl: null,
    title: `${lead.organization} — ${lead.desiredPhotograph.slice(0, 72)}`,
    description: lead.desiredPhotograph,
    whyExceptional: lead.whyExceptional || '',
    photographer: lead.organization,
    author: lead.organization,
    contactInfo: lead.contactInfo || '',
    license: 'All Rights Reserved — Written Permission Required',
    permissionStatus: 'permission_needed',
    sourceUrl: lead.sourcePage,
    preferredSubjectId: lead.subjectId || null,
    county: countyRecord.name,
    state: countyRecord.state,
    town: countyRecord.seat,
    placeText: `${countyRecord.label}, ${countyRecord.state}`,
    documentedProvenance: true,
    lat: null,
    lon: null,
    categories: ['Tourism & Local Photography Lead'],
  }));

  return {
    provider: 'tourism_lead',
    status: candidates.length > 0 ? 'IMPLEMENTED_ACTIVE' : 'IMPLEMENTED_EMPTY',
    tested: true,
    note: `Recorded ${candidates.length} PERMISSION_NEEDED local tourism/organization lead(s) (no restricted images downloaded)`,
    candidates,
  };
}
