/*
 * County Showcase system: every county's 10 road-trip stops should show off the whole county, not just one kind of
 * place. Each stop is tagged with one showcase category; `showcaseCoverage` reports how a county is spread out and
 * flags imbalance (scripts/verify-levels.mjs prints it). Small counties may not fill every category. That's fine,
 * the goal is variety, not quotas. See COUNTY_SHOWCASE.md for how stops are chosen.
 */

export type ShowcaseCategory =
  | 'landmark'
  | 'person'
  | 'food-farm'
  | 'festival'
  | 'nature'
  | 'history'
  | 'culture'
  | 'main-street'
  | 'only-here'
  | 'industry';

export const SHOWCASE_CATEGORIES: Record<ShowcaseCategory, { label: string; looksFor: string }> = {
  landmark: { label: 'Signature landmark', looksFor: 'Bridges, towers, courthouses, monuments: the postcard icon (usually the finale).' },
  person: { label: 'Famous Iowan', looksFor: 'Someone born, raised, or made famous here; drawn as their house, tool, or symbol.' },
  'food-farm': { label: 'Food & farm', looksFor: 'A dish, crop, orchard, market, or farm first the county is known for.' },
  festival: { label: 'Festival & event', looksFor: 'Annual festivals, fairs, races, regattas, game days.' },
  nature: { label: 'Nature & wildlife', looksFor: 'Parks, lakes, rivers, prairies, trails, and the animals that live there.' },
  history: { label: 'Historic moment', looksFor: 'A pioneer site, heritage place, or event that happened here.' },
  culture: { label: 'Arts & traditions', looksFor: 'Museums, music, crafts, heritage customs, public art.' },
  'main-street': { label: 'Town square & main street', looksFor: 'The downtown, courthouse square, or local hangout.' },
  'only-here': { label: 'Only here', looksFor: 'Quirky claims to fame: "world\'s largest", "capital of", one-of-a-kind.' },
  industry: { label: 'Work & invention', looksFor: 'Railroads, mills, mines, wind, factories, inventions.' },
};

/** Showcase category of every campaign stop, keyed by level key (`<county slug>-<step>`). */
export const STOP_CATEGORIES: Record<string, ShowcaseCategory> = {
  // Madison County
  'madison-1': 'landmark', // Cutler-Donahoe Covered Bridge
  'madison-2': 'food-farm', // Birthplace of the Red Delicious
  'madison-3': 'main-street', // Limestone courthouse on Winterset Square
  'madison-4': 'landmark', // Hogback Covered Bridge
  'madison-5': 'person', // John Wayne Birthplace
  'madison-6': 'culture', // Iowa Quilt Museum
  'madison-7': 'festival', // Covered Bridge Festival
  'madison-8': 'industry', // Winterset limestone builders
  'madison-9': 'history', // Clark Tower, honoring pioneer settlers
  'madison-10': 'landmark', // Roseman Covered Bridge
  // Warren County
  'warren-1': 'history', // Lake Ahquabi CCC Stone Lodge
  'warren-2': 'nature', // Simpson College red maples
  'warren-3': 'nature', // Buxton Park Arboretum
  'warren-4': 'nature', // Summerset Rail-Trail
  'warren-5': 'nature', // Annett Nature Center
  'warren-6': 'food-farm', // Summerset Hills Vineyard
  'warren-7': 'landmark', // Owens Covered Bridge
  'warren-8': 'history', // Cumming Trailhead & St. Patrick's
  'warren-9': 'culture', // Des Moines Metro Opera
  'warren-10': 'festival', // National Balloon Classic
  // Marion County
  'marion-1': 'culture', // Molengracht Dutch Canal
  'marion-2': 'food-farm', // Dutch bakery
  'marion-3': 'landmark', // Vermeer Windmill
  'marion-4': 'landmark', // Mile-Long Bridge, Lake Red Rock
  'marion-5': 'landmark', // Cordova Park Observation Tower
  'marion-6': 'culture', // Klokkenspel
  'marion-7': 'nature', // White pelicans below Red Rock Dam
  'marion-8': 'landmark', // Horn's Ferry Truss Bridge
  'marion-9': 'festival', // Knoxville Raceway sprint cars
  'marion-10': 'festival', // Tulip Time
  // Wapello County
  'wapello-1': 'food-farm', // Canteen Lunch in the Alley
  'wapello-2': 'main-street', // Courthouse & oaks
  'wapello-3': 'landmark', // Jefferson Street Viaduct
  'wapello-4': 'nature', // Ottumwa Park lagoons
  'wapello-5': 'history', // Mars Hill Log Church
  'wapello-6': 'festival', // Antique Airfield Fly-In
  'wapello-7': 'industry', // Burlington Union Depot
  'wapello-8': 'only-here', // Video Game Capital of the World
  'wapello-9': 'industry', // Eldon Rock Island Depot
  'wapello-10': 'culture', // American Gothic House
  // Polk County
  'polk-1': 'culture', // Pappajohn Sculpture Park
  'polk-2': 'nature', // Gray's Lake
  'polk-3': 'person', // Iowa Women of Achievement Bridge
  'polk-4': 'nature', // Botanical Garden dome
  'polk-5': 'food-farm', // Downtown Farmers' Market
  'polk-6': 'history', // Salisbury House
  'polk-7': 'history', // Living History Farms
  'polk-8': 'landmark', // State Capitol
  'polk-9': 'food-farm', // Blue Ribbon Swine Barn
  'polk-10': 'festival', // Iowa State Fair
  // Story County
  'story-1': 'nature', // Ada Hayden Heritage Park
  'story-2': 'culture', // Story City Antique Carousel
  'story-3': 'nature', // Reiman Gardens butterflies
  'story-4': 'main-street', // Octagon Center & Main Street
  'story-5': 'nature', // South Skunk River Greenbelt
  'story-6': 'history', // Lincoln Highway pillars
  'story-7': 'festival', // Jack Trice Stadium kickoff
  'story-8': 'industry', // Wind harvest
  'story-9': 'nature', // Doolittle Prairie & goldfinch
  'story-10': 'landmark', // ISU Campanile
  // Boone County
  'boone-1': 'nature', // Ledges State Park
  'boone-2': 'nature', // Iowa Arboretum
  'boone-3': 'person', // Mamie Doud Eisenhower Birthplace
  'boone-4': 'nature', // Seven Oaks bluffs
  'boone-5': 'industry', // Madrid coal mining
  'boone-6': 'food-farm', // Cider & apple bluffs
  'boone-7': 'industry', // Boone & Scenic Valley steam train
  'boone-8': 'landmark', // Wagon Wheel Bridge
  'boone-9': 'history', // Kate Shelley High Bridge
  'boone-10': 'landmark', // High Trestle Trail Bridge
  // Dickinson County
  'dickinson-1': 'landmark', // Gull Point lighthouse
  'dickinson-2': 'festival', // Saturday regatta
  'dickinson-3': 'nature', // Spirit Lake Fish Hatchery
  'dickinson-4': 'nature', // Silver Lake Fen
  'dickinson-5': 'history', // Pioneer log cabin
  'dickinson-6': 'culture', // Excursion steamer
  'dickinson-7': 'nature', // Spine Trail
  'dickinson-8': 'festival', // University of Okoboji Winter Games
  'dickinson-9': 'only-here', // The Legend wooden coaster
  'dickinson-10': 'landmark', // Arnolds Park
  // Allamakee County
  'allamakee-1': 'nature', // Yellow River State Forest
  'allamakee-2': 'nature', // French Creek trout
  'allamakee-3': 'history', // Driftless country church
  'allamakee-4': 'food-farm', // Waukon barn quilt & dairy
  'allamakee-5': 'nature', // Bald eagles at Lock & Dam 9
  'allamakee-6': 'main-street', // Lansing riverfront
  'allamakee-7': 'industry', // Sternwheeler
  'allamakee-8': 'nature', // Mount Hosmer overlook
  'allamakee-9': 'landmark', // Black Hawk Bridge
  'allamakee-10': 'history', // Effigy Mounds
  // Dubuque County
  'dubuque-1': 'person', // Julien Dubuque Monument
  'dubuque-2': 'nature', // Eagle Point Park
  'dubuque-3': 'industry', // Shot Tower
  'dubuque-4': 'nature', // Crystal Lake Cave
  'dubuque-5': 'main-street', // Balltown
  'dubuque-6': 'only-here', // Farm Toy Capital
  'dubuque-7': 'landmark', // Gold-domed courthouse
  'dubuque-8': 'landmark', // Basilica
  'dubuque-9': 'only-here', // Fenelon Place Elevator
  'dubuque-10': 'culture', // Field of Dreams
};

/** A county should cover at least this many categories... */
export const MIN_DISTINCT_CATEGORIES = 6;
/** ...and give no single category more than this many of its 10 stops. */
export const MAX_PER_CATEGORY = 3;

export interface ShowcaseCoverage {
  county: string;
  counts: Partial<Record<ShowcaseCategory, number>>;
  missing: ShowcaseCategory[];
  warnings: string[];
}

/** Category spread for one county's level keys (e.g. madison-1..madison-10). */
export function showcaseCoverage(county: string, keys: string[]): ShowcaseCoverage {
  const counts: Partial<Record<ShowcaseCategory, number>> = {};
  const warnings: string[] = [];
  for (const key of keys) {
    const category = STOP_CATEGORIES[key];
    if (!category) {
      warnings.push(`${key} has no showcase category`);
      continue;
    }
    counts[category] = (counts[category] ?? 0) + 1;
  }
  const missing = (Object.keys(SHOWCASE_CATEGORIES) as ShowcaseCategory[]).filter((category) => !counts[category]);
  const distinct = Object.keys(counts).length;
  if (distinct < MIN_DISTINCT_CATEGORIES) warnings.push(`only ${distinct} categories (aim for ${MIN_DISTINCT_CATEGORIES}+)`);
  for (const [category, count] of Object.entries(counts)) {
    if (count > MAX_PER_CATEGORY) {
      warnings.push(`${count} "${SHOWCASE_CATEGORIES[category as ShowcaseCategory].label}" stops (max ${MAX_PER_CATEGORY})`);
    }
  }
  return { county, counts, missing, warnings };
}
