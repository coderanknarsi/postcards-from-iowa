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
  'warren-1': 'nature', // Buxton Park gazebo
  'warren-2': 'only-here', // National Balloon Museum
  'warren-3': 'food-farm', // Summerset Winery
  'warren-4': 'nature', // Summerset Trail
  'warren-5': 'person', // George Washington Carver at Simpson
  'warren-6': 'history', // Lake Ahquabi CCC lodge
  'warren-7': 'main-street', // Warren County Courthouse
  'warren-8': 'history', // Indianola Carnegie Library
  'warren-9': 'culture', // Des Moines Metro Opera
  'warren-10': 'festival', // National Balloon Classic
  // Marion County
  'marion-1': 'food-farm', // Dutch letters
  'marion-2': 'nature', // White pelicans at Lake Red Rock
  'marion-3': 'culture', // Molengracht canal
  'marion-4': 'person', // Wyatt Earp boyhood home
  'marion-5': 'nature', // Lake Red Rock
  'marion-6': 'history', // Scholte House, Pella's founding
  'marion-7': 'main-street', // Marion County Courthouse
  'marion-8': 'industry', // Vermeer Windmill (working grain mill)
  'marion-9': 'festival', // Knoxville Nationals
  'marion-10': 'festival', // Tulip Time
  // Wapello County
  'wapello-1': 'food-farm', // Canteen Lunch in the Alley
  'wapello-2': 'festival', // Antique Airfield fly-in
  'wapello-3': 'history', // Mars Hill log church
  'wapello-4': 'nature', // Des Moines River
  'wapello-5': 'main-street', // Courthouse
  'wapello-6': 'industry', // Burlington depot
  'wapello-7': 'landmark', // Jefferson Street Viaduct
  'wapello-8': 'history', // Eldon Carnegie Library
  'wapello-9': 'only-here', // Video Game Capital of the World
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
  'story-1': 'person', // Ada Hayden
  'story-2': 'culture', // Story City carousel
  'story-3': 'nature', // Reiman Gardens butterflies
  'story-4': 'main-street', // Ames Main Street
  'story-5': 'industry', // Atanasoff-Berry Computer
  'story-6': 'history', // Lincoln Highway
  'story-7': 'festival', // Jack Trice Stadium game day
  'story-8': 'industry', // Wind energy
  'story-9': 'nature', // Doolittle Prairie & goldfinch
  'story-10': 'landmark', // ISU Campanile
  // Boone County
  'boone-1': 'nature', // Ledges State Park
  'boone-2': 'nature', // Iowa Arboretum
  'boone-3': 'person', // Mamie Doud Eisenhower
  'boone-4': 'main-street', // Courthouse
  'boone-5': 'industry', // Madrid coal
  'boone-6': 'history', // Kate Shelley's rescue
  'boone-7': 'festival', // Pufferbilly Days
  'boone-8': 'landmark', // Kate Shelley High Bridge
  'boone-9': 'culture', // Boone & Scenic Valley Railroad
  'boone-10': 'landmark', // High Trestle Trail Bridge
  // Dickinson County
  'dickinson-1': 'food-farm', // Walleye fishing
  'dickinson-2': 'nature', // Sailing West Okoboji
  'dickinson-3': 'nature', // Big Spirit Lake
  'dickinson-4': 'history', // Abbie Gardner Cabin
  'dickinson-5': 'culture', // Queen II excursion boat
  'dickinson-6': 'main-street', // Courthouse
  'dickinson-7': 'festival', // Winter Games
  'dickinson-8': 'only-here', // The Legend coaster
  'dickinson-9': 'landmark', // Gull Point State Park
  'dickinson-10': 'landmark', // Arnolds Park & West Okoboji
  // Allamakee County
  'allamakee-1': 'nature', // Trout streams
  'allamakee-2': 'nature', // Bald eagles at Lock & Dam 9
  'allamakee-3': 'food-farm', // Waukon dairy
  'allamakee-4': 'nature', // Yellow River State Forest
  'allamakee-5': 'main-street', // Old courthouse in Lansing
  'allamakee-6': 'history', // Fish Farm Mounds
  'allamakee-7': 'festival', // Lansing Fish Days
  'allamakee-8': 'landmark', // Mount Hosmer
  'allamakee-9': 'industry', // Black Hawk Bridge
  'allamakee-10': 'history', // Effigy Mounds
  // Dubuque County
  'dubuque-1': 'nature', // River otters
  'dubuque-2': 'only-here', // Farm Toy Capital
  'dubuque-3': 'person', // Julien Dubuque
  'dubuque-4': 'nature', // Crystal Lake Cave
  'dubuque-5': 'culture', // Eagle Point Park pavilions
  'dubuque-6': 'food-farm', // Breitbach's
  'dubuque-7': 'industry', // Shot Tower
  'dubuque-8': 'only-here', // Fenelon Place Elevator
  'dubuque-9': 'landmark', // Basilica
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
