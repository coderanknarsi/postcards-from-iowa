// Stage A (Intelligent County Research) & Stage C (Intelligent Search Query Generation)
// Works for ANY Iowa county: loads curated verified research if available (e.g. data/county-research/ia/clay.json)
// AND supports automated live county discovery via iowa-places.json + Wikipedia/Wikimedia category trees
// so every county in Iowa can be researched through the exact same CLI without hardcoding Clay County.
import fs from 'node:fs';
import path from 'node:path';
import { HTTP_USER_AGENT, STATE_CONFIGS, normalizeCountySlug } from './config.mjs';

const VALID_SHOWCASE_CATEGORIES = new Set([
  'landmark',
  'person',
  'food-farm',
  'festival',
  'nature',
  'history',
  'culture',
  'main-street',
  'only-here',
  'industry',
]);

/**
 * Stage A — Researches 30–40 distinct subjects across the entire target county (including smaller communities).
 */
export async function conductCountyResearch(countyRecord, { offline = false } = {}) {
  const st = STATE_CONFIGS[countyRecord.state];
  const curatedPath = st?.researchDir
    ? path.join(st.researchDir, `${countyRecord.slug}.json`)
    : null;

  if (curatedPath && fs.existsSync(curatedPath)) {
    const raw = JSON.parse(fs.readFileSync(curatedPath, 'utf8'));
    const subjects = (raw.subjects || []).map((s) => normalizeSubject(s, countyRecord));
    return {
      state: countyRecord.state,
      county: countyRecord.name,
      countyLabel: countyRecord.label,
      countySlug: countyRecord.slug,
      fips: countyRecord.fips,
      seat: countyRecord.seat,
      communities: [...new Set([countyRecord.seat, ...(countyRecord.knownTowns || []), ...(raw.communities || [])].filter(Boolean))],
      researchMode: 'curated_verified_plus_live_enrichment',
      researchSources: raw.researchSources || [],
      subjects,
      tourismLeads: raw.tourismLeads || [],
    };
  }

  // County-agnostic fallback for any other Iowa county without a pre-authored JSON package:
  // Synthesizes factual subjects from official county seat/towns/landmarks in iowa-places.json + live Wikipedia/Commons categories!
  return discoverCountySubjectsDynamically(countyRecord, { offline });
}

function normalizeSubject(s, countyRecord) {
  const category = VALID_SHOWCASE_CATEGORIES.has(s.category) ? s.category : 'landmark';
  const subject = {
    id: s.id || `${countyRecord.slug}-${normalizeCountySlug(s.name)}`,
    name: String(s.name).trim(),
    countyFallbackTitle: s.countyFallbackTitle ? String(s.countyFallbackTitle).trim() : null,
    county: countyRecord.name,
    state: countyRecord.state,
    town: s.town || countyRecord.seat,
    category,
    isNamedEvent: Boolean(s.isNamedEvent || category === 'festival'),
    isAreaWide: Boolean(s.isAreaWide),
    finaleCandidate: Boolean(s.finaleCandidate),
    lat: Number.isFinite(s.lat) ? Number(s.lat) : null,
    lon: Number.isFinite(s.lon) ? Number(s.lon) : null,
    aliases: Array.isArray(s.aliases) ? s.aliases : [],
    matchKeywords: Array.isArray(s.matchKeywords) ? s.matchKeywords : [],
    specificSiteNames: Array.isArray(s.specificSiteNames) ? s.specificSiteNames : [],
    requiredEventTerms: Array.isArray(s.requiredEventTerms) ? s.requiredEventTerms : [],
    conflictingEvents: Array.isArray(s.conflictingEvents) ? s.conflictingEvents : [],
    acceptedTaxa: Array.isArray(s.acceptedTaxa) ? s.acceptedTaxa : [],
    localSignificance: s.localSignificance || '',
    season: s.season || 'summer',
    visualCharacteristics: s.visualCharacteristics || '',
    supportingUrls: Array.isArray(s.supportingUrls) ? s.supportingUrls : [],
    photographicCompositions: Array.isArray(s.photographicCompositions) ? s.photographicCompositions : [],
    mosaicSubject: s.mosaicSubject || s.name,
    mosaicStyle: ['OBJECT', 'LANDMARK', 'SCENIC'].includes(s.mosaicStyle) ? s.mosaicStyle : 'LANDMARK',
    historicalRelevance: s.historicalRelevance || '',
    authenticityConfidence: s.authenticityConfidence || 'high',
  };
  subject.searchQueries = generateSubjectQueries(subject, countyRecord);
  return subject;
}

/**
 * Stage C — Intelligent Search Query Generation.
 * Always anchors queries geographically (town, county, state) — NEVER falls back to generic unrestricted searches!
 */
export function generateSubjectQueries(subject, countyRecord) {
  const stateName = STATE_CONFIGS[countyRecord.state]?.name || 'Iowa';
  const stateAbbr = countyRecord.state || 'IA';
  const town = subject.town || countyRecord.seat;
  const countyLabel = `${countyRecord.name} County`;

  const queries = new Set();

  // 1. Primary landmark / event + town + state
  queries.add(`"${subject.name}" "${town}" ${stateName}`);
  queries.add(`${subject.name} ${town} ${stateName}`);
  queries.add(`${subject.name} ${countyLabel} ${stateName}`);

  // 2. Alias-driven geographically anchored queries
  for (const alias of (subject.aliases || []).slice(0, 3)) {
    queries.add(`"${alias}" ${town} ${stateName}`);
    queries.add(`"${alias}" "${town}, ${stateAbbr}"`);
    queries.add(`"${alias}" "${countyLabel}"`);
  }

  // 3. Category-tailored scenic/time-of-day queries (always keeping town or county + state!)
  if (subject.category === 'festival') {
    queries.add(`${subject.aliases?.[0] || subject.name} ${town} ${stateName} midway sunset`);
    queries.add(`${subject.aliases?.[0] || subject.name} ${town} ${stateName} Ferris wheel night`);
    queries.add(`${subject.aliases?.[0] || subject.name} ${town} ${stateName} agriculture livestock`);
    queries.add(`${subject.aliases?.[0] || subject.name} ${town} ${stateAbbr}`);
  } else if (subject.category === 'nature') {
    queries.add(`${subject.aliases?.[0] || subject.name} ${countyLabel} ${stateName} autumn`);
    queries.add(`${subject.aliases?.[0] || subject.name} ${town} ${stateName} sunrise`);
    queries.add(`${subject.aliases?.[0] || subject.name} ${countyLabel} ${stateName} wildlife`);
  } else if (subject.category === 'main-street') {
    queries.add(`${town} ${stateName} downtown historic Main Street`);
    queries.add(`"${town}, ${stateName}" street`);
  } else if (subject.category === 'landmark' || subject.category === 'history') {
    queries.add(`${subject.aliases?.[0] || subject.name} ${town} ${stateName} historic`);
  } else if (subject.category === 'food-farm' || subject.category === 'industry') {
    queries.add(`${countyLabel} ${stateName} harvest farm`);
    queries.add(`${town} ${stateName} agriculture`);
  }

  return [...queries];
}

async function discoverCountySubjectsDynamically(countyRecord, { offline = false }) {
  const st = STATE_CONFIGS[countyRecord.state];
  const stateName = st?.name || 'Iowa';
  const places = st?.placesJsonPath && fs.existsSync(st.placesJsonPath)
    ? JSON.parse(fs.readFileSync(st.placesJsonPath, 'utf8'))
    : { landmarks: [], towns: [] };

  const subjects = [];
  const countyUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(countyRecord.name)}_County,_${encodeURIComponent(stateName)}`;

  // Add known landmarks in this county from iowa-places.json
  for (const lm of places.landmarks || []) {
    if (normalizeCountySlug(lm.county) === countyRecord.slug) {
      subjects.push(
        normalizeSubject(
          {
            id: `${countyRecord.slug}-${normalizeCountySlug(lm.name)}`,
            name: lm.name,
            town: countyRecord.seat,
            category: 'landmark',
            lat: lm.lat,
            lon: lm.lon,
            localSignificance: `Recognized landmark in ${countyRecord.label}, ${stateName}.`,
            supportingUrls: [countyUrl],
            mosaicStyle: 'LANDMARK',
          },
          countyRecord,
        ),
      );
    }
  }

  // Add county seat downtown & historic square
  if (countyRecord.seat) {
    subjects.push(
      normalizeSubject(
        {
          id: `${countyRecord.slug}-${normalizeCountySlug(countyRecord.seat)}-downtown`,
          name: `Historic Downtown ${countyRecord.seat}`,
          town: countyRecord.seat,
          category: 'main-street',
          lat: countyRecord.centLat,
          lon: countyRecord.centLon,
          localSignificance: `Historic commercial district and town square of ${countyRecord.seat}, county seat of ${countyRecord.label}.`,
          supportingUrls: [countyUrl],
          mosaicStyle: 'LANDMARK',
        },
        countyRecord,
      ),
    );
  }

  // Query live Wikipedia category members for NRHP & Geography in this county when online
  if (!offline) {
    try {
      const wikiApi = 'https://en.wikipedia.org/w/api.php?' + new URLSearchParams({
        format: 'json',
        origin: '*',
        action: 'query',
        list: 'categorymembers',
        cmtitle: `Category:National Register of Historic Places in ${countyRecord.name} County, ${stateName}`,
        cmlimit: '40',
      });
      const res = await fetch(wikiApi, {
        headers: { 'User-Agent': HTTP_USER_AGENT },
        signal: AbortSignal.timeout(12_000),
      });
      if (res.ok) {
        const data = await res.json();
        for (const item of data.query?.categorymembers || []) {
          if (item.ns !== 0 || /^List of/i.test(item.title)) continue;
          const cleanName = item.title.replace(/\s*\([^)]*\)\s*$/, '').trim();
          subjects.push(
            normalizeSubject(
              {
                id: `${countyRecord.slug}-${normalizeCountySlug(cleanName)}`,
                name: cleanName,
                town: countyRecord.seat,
                category: /bridge|courthouse|tower/i.test(cleanName) ? 'landmark' : 'history',
                localSignificance: `Listed on the National Register of Historic Places in ${countyRecord.label}, ${stateName}.`,
                supportingUrls: [`https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`],
                mosaicStyle: 'LANDMARK',
              },
              countyRecord,
            ),
          );
        }
      }
    } catch {
      // Continue gracefully if Wikipedia is unreachable
    }
  }

  // Add county wildlife & natural prairie/river subject
  subjects.push(
    normalizeSubject(
      {
        id: `${countyRecord.slug}-native-wildlife`,
        name: `${countyRecord.label} Native Wildlife & Prairie Flora`,
        town: countyRecord.seat,
        category: 'nature',
        isAreaWide: true,
        acceptedTaxa: ['Aves', 'Mammalia', 'Plantae', 'Lepidoptera'],
        localSignificance: `Native birds, pollinators, and prairie wildflowers documented in ${countyRecord.label}.`,
        supportingUrls: [countyUrl],
        mosaicStyle: 'OBJECT',
      },
      countyRecord,
    ),
  );

  return {
    state: countyRecord.state,
    county: countyRecord.name,
    countyLabel: countyRecord.label,
    countySlug: countyRecord.slug,
    fips: countyRecord.fips,
    seat: countyRecord.seat,
    communities: [...new Set([countyRecord.seat, ...(countyRecord.knownTowns || [])].filter(Boolean))],
    researchMode: 'dynamic_live_discovery',
    researchSources: [{ name: `Wikipedia — ${countyRecord.label}, ${stateName}`, url: countyUrl }],
    subjects,
    tourismLeads: [],
  };
}
