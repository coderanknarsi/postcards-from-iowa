/*
 * AUTO-GENERATED from src/iowa-map.json polygon geometry by scripts/build-county-regions.mjs.
 * Do NOT hand-edit adjacency lists — run `npm run build:county-regions` after any map geometry change.
 *
 * Adjacency rule: Two counties border iff their SVG polygons in src/iowa-map.json share a collinear
 * boundary edge of length >= 0.5 viewBox units (strictly excluding corner-only diagonal touches).
 */

export const DEFAULT_REGION_STATE = 'IA';

export interface CountyRegionRecord {
  /** Canonical state-qualified county identifier (e.g. 'IA:clay', 'IA:obrien'). */
  readonly id: string;
  /** Two-letter US state code ('IA'; extensible to future Midwest states). */
  readonly state: string;
  /** Official 5-digit Census FIPS code matching src/iowa-map.json (e.g. '19041'). */
  readonly fips: string;
  /** Normalized slug (e.g. 'clay', 'obrien', 'buena-vista'). */
  readonly slug: string;
  /** Short county name matching src/iowa-map.json (e.g. 'Clay', "O'Brien"). */
  readonly name: string;
  /** Full display county label (e.g. 'Clay County', "O'Brien County"). */
  readonly label: string;
  /** County seat name from src/iowa-map.json (e.g. 'Spencer'). */
  readonly seat: string;
  /** Canonical IDs of shared-edge bordering counties in the same state (no corner-only touches). */
  readonly borderingIds: readonly string[];
  /** Full display labels of shared-edge bordering counties in the same state. */
  readonly borderingCounties: readonly string[];
}

export const IOWA_COUNTY_REGIONS: readonly CountyRegionRecord[] = [
  {
    "id": "IA:adair",
    "state": "IA",
    "fips": "19001",
    "slug": "adair",
    "name": "Adair",
    "label": "Adair County",
    "seat": "Greenfield",
    "borderingIds": [
      "IA:adams",
      "IA:cass",
      "IA:guthrie",
      "IA:madison",
      "IA:union"
    ],
    "borderingCounties": [
      "Adams County",
      "Cass County",
      "Guthrie County",
      "Madison County",
      "Union County"
    ]
  },
  {
    "id": "IA:adams",
    "state": "IA",
    "fips": "19003",
    "slug": "adams",
    "name": "Adams",
    "label": "Adams County",
    "seat": "Corning",
    "borderingIds": [
      "IA:adair",
      "IA:cass",
      "IA:montgomery",
      "IA:taylor",
      "IA:union"
    ],
    "borderingCounties": [
      "Adair County",
      "Cass County",
      "Montgomery County",
      "Taylor County",
      "Union County"
    ]
  },
  {
    "id": "IA:allamakee",
    "state": "IA",
    "fips": "19005",
    "slug": "allamakee",
    "name": "Allamakee",
    "label": "Allamakee County",
    "seat": "Waukon",
    "borderingIds": [
      "IA:clayton",
      "IA:winneshiek"
    ],
    "borderingCounties": [
      "Clayton County",
      "Winneshiek County"
    ]
  },
  {
    "id": "IA:appanoose",
    "state": "IA",
    "fips": "19007",
    "slug": "appanoose",
    "name": "Appanoose",
    "label": "Appanoose County",
    "seat": "Centerville",
    "borderingIds": [
      "IA:davis",
      "IA:monroe",
      "IA:wayne"
    ],
    "borderingCounties": [
      "Davis County",
      "Monroe County",
      "Wayne County"
    ]
  },
  {
    "id": "IA:audubon",
    "state": "IA",
    "fips": "19009",
    "slug": "audubon",
    "name": "Audubon",
    "label": "Audubon County",
    "seat": "Audubon",
    "borderingIds": [
      "IA:carroll",
      "IA:cass",
      "IA:guthrie",
      "IA:shelby"
    ],
    "borderingCounties": [
      "Carroll County",
      "Cass County",
      "Guthrie County",
      "Shelby County"
    ]
  },
  {
    "id": "IA:benton",
    "state": "IA",
    "fips": "19011",
    "slug": "benton",
    "name": "Benton",
    "label": "Benton County",
    "seat": "Vinton",
    "borderingIds": [
      "IA:black-hawk",
      "IA:buchanan",
      "IA:iowa",
      "IA:linn",
      "IA:tama"
    ],
    "borderingCounties": [
      "Black Hawk County",
      "Buchanan County",
      "Iowa County",
      "Linn County",
      "Tama County"
    ]
  },
  {
    "id": "IA:black-hawk",
    "state": "IA",
    "fips": "19013",
    "slug": "black-hawk",
    "name": "Black Hawk",
    "label": "Black Hawk County",
    "seat": "Waterloo",
    "borderingIds": [
      "IA:benton",
      "IA:bremer",
      "IA:buchanan",
      "IA:butler",
      "IA:grundy",
      "IA:tama"
    ],
    "borderingCounties": [
      "Benton County",
      "Bremer County",
      "Buchanan County",
      "Butler County",
      "Grundy County",
      "Tama County"
    ]
  },
  {
    "id": "IA:boone",
    "state": "IA",
    "fips": "19015",
    "slug": "boone",
    "name": "Boone",
    "label": "Boone County",
    "seat": "Boone",
    "borderingIds": [
      "IA:dallas",
      "IA:greene",
      "IA:hamilton",
      "IA:polk",
      "IA:story",
      "IA:webster"
    ],
    "borderingCounties": [
      "Dallas County",
      "Greene County",
      "Hamilton County",
      "Polk County",
      "Story County",
      "Webster County"
    ]
  },
  {
    "id": "IA:bremer",
    "state": "IA",
    "fips": "19017",
    "slug": "bremer",
    "name": "Bremer",
    "label": "Bremer County",
    "seat": "Waverly",
    "borderingIds": [
      "IA:black-hawk",
      "IA:butler",
      "IA:chickasaw",
      "IA:fayette"
    ],
    "borderingCounties": [
      "Black Hawk County",
      "Butler County",
      "Chickasaw County",
      "Fayette County"
    ]
  },
  {
    "id": "IA:buchanan",
    "state": "IA",
    "fips": "19019",
    "slug": "buchanan",
    "name": "Buchanan",
    "label": "Buchanan County",
    "seat": "Independence",
    "borderingIds": [
      "IA:benton",
      "IA:black-hawk",
      "IA:delaware",
      "IA:fayette",
      "IA:linn"
    ],
    "borderingCounties": [
      "Benton County",
      "Black Hawk County",
      "Delaware County",
      "Fayette County",
      "Linn County"
    ]
  },
  {
    "id": "IA:buena-vista",
    "state": "IA",
    "fips": "19021",
    "slug": "buena-vista",
    "name": "Buena Vista",
    "label": "Buena Vista County",
    "seat": "Storm Lake",
    "borderingIds": [
      "IA:cherokee",
      "IA:clay",
      "IA:pocahontas",
      "IA:sac"
    ],
    "borderingCounties": [
      "Cherokee County",
      "Clay County",
      "Pocahontas County",
      "Sac County"
    ]
  },
  {
    "id": "IA:butler",
    "state": "IA",
    "fips": "19023",
    "slug": "butler",
    "name": "Butler",
    "label": "Butler County",
    "seat": "Allison",
    "borderingIds": [
      "IA:black-hawk",
      "IA:bremer",
      "IA:floyd",
      "IA:franklin",
      "IA:grundy"
    ],
    "borderingCounties": [
      "Black Hawk County",
      "Bremer County",
      "Floyd County",
      "Franklin County",
      "Grundy County"
    ]
  },
  {
    "id": "IA:calhoun",
    "state": "IA",
    "fips": "19025",
    "slug": "calhoun",
    "name": "Calhoun",
    "label": "Calhoun County",
    "seat": "Rockwell City",
    "borderingIds": [
      "IA:carroll",
      "IA:greene",
      "IA:pocahontas",
      "IA:sac",
      "IA:webster"
    ],
    "borderingCounties": [
      "Carroll County",
      "Greene County",
      "Pocahontas County",
      "Sac County",
      "Webster County"
    ]
  },
  {
    "id": "IA:carroll",
    "state": "IA",
    "fips": "19027",
    "slug": "carroll",
    "name": "Carroll",
    "label": "Carroll County",
    "seat": "Carroll",
    "borderingIds": [
      "IA:audubon",
      "IA:calhoun",
      "IA:crawford",
      "IA:greene",
      "IA:guthrie",
      "IA:sac"
    ],
    "borderingCounties": [
      "Audubon County",
      "Calhoun County",
      "Crawford County",
      "Greene County",
      "Guthrie County",
      "Sac County"
    ]
  },
  {
    "id": "IA:cass",
    "state": "IA",
    "fips": "19029",
    "slug": "cass",
    "name": "Cass",
    "label": "Cass County",
    "seat": "Atlantic",
    "borderingIds": [
      "IA:adair",
      "IA:adams",
      "IA:audubon",
      "IA:montgomery",
      "IA:pottawattamie",
      "IA:shelby"
    ],
    "borderingCounties": [
      "Adair County",
      "Adams County",
      "Audubon County",
      "Montgomery County",
      "Pottawattamie County",
      "Shelby County"
    ]
  },
  {
    "id": "IA:cedar",
    "state": "IA",
    "fips": "19031",
    "slug": "cedar",
    "name": "Cedar",
    "label": "Cedar County",
    "seat": "Tipton",
    "borderingIds": [
      "IA:clinton",
      "IA:johnson",
      "IA:jones",
      "IA:linn",
      "IA:muscatine",
      "IA:scott"
    ],
    "borderingCounties": [
      "Clinton County",
      "Johnson County",
      "Jones County",
      "Linn County",
      "Muscatine County",
      "Scott County"
    ]
  },
  {
    "id": "IA:cerro-gordo",
    "state": "IA",
    "fips": "19033",
    "slug": "cerro-gordo",
    "name": "Cerro Gordo",
    "label": "Cerro Gordo County",
    "seat": "Mason City",
    "borderingIds": [
      "IA:floyd",
      "IA:franklin",
      "IA:hancock",
      "IA:mitchell",
      "IA:worth"
    ],
    "borderingCounties": [
      "Floyd County",
      "Franklin County",
      "Hancock County",
      "Mitchell County",
      "Worth County"
    ]
  },
  {
    "id": "IA:cherokee",
    "state": "IA",
    "fips": "19035",
    "slug": "cherokee",
    "name": "Cherokee",
    "label": "Cherokee County",
    "seat": "Cherokee",
    "borderingIds": [
      "IA:buena-vista",
      "IA:ida",
      "IA:obrien",
      "IA:plymouth",
      "IA:woodbury"
    ],
    "borderingCounties": [
      "Buena Vista County",
      "Ida County",
      "O'Brien County",
      "Plymouth County",
      "Woodbury County"
    ]
  },
  {
    "id": "IA:chickasaw",
    "state": "IA",
    "fips": "19037",
    "slug": "chickasaw",
    "name": "Chickasaw",
    "label": "Chickasaw County",
    "seat": "New Hampton",
    "borderingIds": [
      "IA:bremer",
      "IA:fayette",
      "IA:floyd",
      "IA:howard",
      "IA:winneshiek"
    ],
    "borderingCounties": [
      "Bremer County",
      "Fayette County",
      "Floyd County",
      "Howard County",
      "Winneshiek County"
    ]
  },
  {
    "id": "IA:clarke",
    "state": "IA",
    "fips": "19039",
    "slug": "clarke",
    "name": "Clarke",
    "label": "Clarke County",
    "seat": "Osceola",
    "borderingIds": [
      "IA:decatur",
      "IA:lucas",
      "IA:madison",
      "IA:union",
      "IA:warren"
    ],
    "borderingCounties": [
      "Decatur County",
      "Lucas County",
      "Madison County",
      "Union County",
      "Warren County"
    ]
  },
  {
    "id": "IA:clay",
    "state": "IA",
    "fips": "19041",
    "slug": "clay",
    "name": "Clay",
    "label": "Clay County",
    "seat": "Spencer",
    "borderingIds": [
      "IA:buena-vista",
      "IA:dickinson",
      "IA:obrien",
      "IA:palo-alto"
    ],
    "borderingCounties": [
      "Buena Vista County",
      "Dickinson County",
      "O'Brien County",
      "Palo Alto County"
    ]
  },
  {
    "id": "IA:clayton",
    "state": "IA",
    "fips": "19043",
    "slug": "clayton",
    "name": "Clayton",
    "label": "Clayton County",
    "seat": "Elkader",
    "borderingIds": [
      "IA:allamakee",
      "IA:delaware",
      "IA:dubuque",
      "IA:fayette"
    ],
    "borderingCounties": [
      "Allamakee County",
      "Delaware County",
      "Dubuque County",
      "Fayette County"
    ]
  },
  {
    "id": "IA:clinton",
    "state": "IA",
    "fips": "19045",
    "slug": "clinton",
    "name": "Clinton",
    "label": "Clinton County",
    "seat": "Clinton",
    "borderingIds": [
      "IA:cedar",
      "IA:jackson",
      "IA:jones",
      "IA:scott"
    ],
    "borderingCounties": [
      "Cedar County",
      "Jackson County",
      "Jones County",
      "Scott County"
    ]
  },
  {
    "id": "IA:crawford",
    "state": "IA",
    "fips": "19047",
    "slug": "crawford",
    "name": "Crawford",
    "label": "Crawford County",
    "seat": "Denison",
    "borderingIds": [
      "IA:carroll",
      "IA:harrison",
      "IA:ida",
      "IA:monona",
      "IA:sac",
      "IA:shelby"
    ],
    "borderingCounties": [
      "Carroll County",
      "Harrison County",
      "Ida County",
      "Monona County",
      "Sac County",
      "Shelby County"
    ]
  },
  {
    "id": "IA:dallas",
    "state": "IA",
    "fips": "19049",
    "slug": "dallas",
    "name": "Dallas",
    "label": "Dallas County",
    "seat": "Adel",
    "borderingIds": [
      "IA:boone",
      "IA:greene",
      "IA:guthrie",
      "IA:madison",
      "IA:polk"
    ],
    "borderingCounties": [
      "Boone County",
      "Greene County",
      "Guthrie County",
      "Madison County",
      "Polk County"
    ]
  },
  {
    "id": "IA:davis",
    "state": "IA",
    "fips": "19051",
    "slug": "davis",
    "name": "Davis",
    "label": "Davis County",
    "seat": "Bloomfield",
    "borderingIds": [
      "IA:appanoose",
      "IA:van-buren",
      "IA:wapello"
    ],
    "borderingCounties": [
      "Appanoose County",
      "Van Buren County",
      "Wapello County"
    ]
  },
  {
    "id": "IA:decatur",
    "state": "IA",
    "fips": "19053",
    "slug": "decatur",
    "name": "Decatur",
    "label": "Decatur County",
    "seat": "Leon",
    "borderingIds": [
      "IA:clarke",
      "IA:ringgold",
      "IA:wayne"
    ],
    "borderingCounties": [
      "Clarke County",
      "Ringgold County",
      "Wayne County"
    ]
  },
  {
    "id": "IA:delaware",
    "state": "IA",
    "fips": "19055",
    "slug": "delaware",
    "name": "Delaware",
    "label": "Delaware County",
    "seat": "Manchester",
    "borderingIds": [
      "IA:buchanan",
      "IA:clayton",
      "IA:dubuque",
      "IA:jones",
      "IA:linn"
    ],
    "borderingCounties": [
      "Buchanan County",
      "Clayton County",
      "Dubuque County",
      "Jones County",
      "Linn County"
    ]
  },
  {
    "id": "IA:des-moines",
    "state": "IA",
    "fips": "19057",
    "slug": "des-moines",
    "name": "Des Moines",
    "label": "Des Moines County",
    "seat": "Burlington",
    "borderingIds": [
      "IA:henry",
      "IA:lee",
      "IA:louisa"
    ],
    "borderingCounties": [
      "Henry County",
      "Lee County",
      "Louisa County"
    ]
  },
  {
    "id": "IA:dickinson",
    "state": "IA",
    "fips": "19059",
    "slug": "dickinson",
    "name": "Dickinson",
    "label": "Dickinson County",
    "seat": "Spirit Lake",
    "borderingIds": [
      "IA:clay",
      "IA:emmet",
      "IA:osceola"
    ],
    "borderingCounties": [
      "Clay County",
      "Emmet County",
      "Osceola County"
    ]
  },
  {
    "id": "IA:dubuque",
    "state": "IA",
    "fips": "19061",
    "slug": "dubuque",
    "name": "Dubuque",
    "label": "Dubuque County",
    "seat": "Dubuque",
    "borderingIds": [
      "IA:clayton",
      "IA:delaware",
      "IA:jackson",
      "IA:jones"
    ],
    "borderingCounties": [
      "Clayton County",
      "Delaware County",
      "Jackson County",
      "Jones County"
    ]
  },
  {
    "id": "IA:emmet",
    "state": "IA",
    "fips": "19063",
    "slug": "emmet",
    "name": "Emmet",
    "label": "Emmet County",
    "seat": "Estherville",
    "borderingIds": [
      "IA:dickinson",
      "IA:kossuth",
      "IA:palo-alto"
    ],
    "borderingCounties": [
      "Dickinson County",
      "Kossuth County",
      "Palo Alto County"
    ]
  },
  {
    "id": "IA:fayette",
    "state": "IA",
    "fips": "19065",
    "slug": "fayette",
    "name": "Fayette",
    "label": "Fayette County",
    "seat": "West Union",
    "borderingIds": [
      "IA:bremer",
      "IA:buchanan",
      "IA:chickasaw",
      "IA:clayton",
      "IA:winneshiek"
    ],
    "borderingCounties": [
      "Bremer County",
      "Buchanan County",
      "Chickasaw County",
      "Clayton County",
      "Winneshiek County"
    ]
  },
  {
    "id": "IA:floyd",
    "state": "IA",
    "fips": "19067",
    "slug": "floyd",
    "name": "Floyd",
    "label": "Floyd County",
    "seat": "Charles City",
    "borderingIds": [
      "IA:butler",
      "IA:cerro-gordo",
      "IA:chickasaw",
      "IA:mitchell"
    ],
    "borderingCounties": [
      "Butler County",
      "Cerro Gordo County",
      "Chickasaw County",
      "Mitchell County"
    ]
  },
  {
    "id": "IA:franklin",
    "state": "IA",
    "fips": "19069",
    "slug": "franklin",
    "name": "Franklin",
    "label": "Franklin County",
    "seat": "Hampton",
    "borderingIds": [
      "IA:butler",
      "IA:cerro-gordo",
      "IA:hardin",
      "IA:wright"
    ],
    "borderingCounties": [
      "Butler County",
      "Cerro Gordo County",
      "Hardin County",
      "Wright County"
    ]
  },
  {
    "id": "IA:fremont",
    "state": "IA",
    "fips": "19071",
    "slug": "fremont",
    "name": "Fremont",
    "label": "Fremont County",
    "seat": "Sidney",
    "borderingIds": [
      "IA:mills",
      "IA:page"
    ],
    "borderingCounties": [
      "Mills County",
      "Page County"
    ]
  },
  {
    "id": "IA:greene",
    "state": "IA",
    "fips": "19073",
    "slug": "greene",
    "name": "Greene",
    "label": "Greene County",
    "seat": "Jefferson",
    "borderingIds": [
      "IA:boone",
      "IA:calhoun",
      "IA:carroll",
      "IA:dallas",
      "IA:guthrie",
      "IA:webster"
    ],
    "borderingCounties": [
      "Boone County",
      "Calhoun County",
      "Carroll County",
      "Dallas County",
      "Guthrie County",
      "Webster County"
    ]
  },
  {
    "id": "IA:grundy",
    "state": "IA",
    "fips": "19075",
    "slug": "grundy",
    "name": "Grundy",
    "label": "Grundy County",
    "seat": "Grundy Center",
    "borderingIds": [
      "IA:black-hawk",
      "IA:butler",
      "IA:hardin",
      "IA:marshall",
      "IA:tama"
    ],
    "borderingCounties": [
      "Black Hawk County",
      "Butler County",
      "Hardin County",
      "Marshall County",
      "Tama County"
    ]
  },
  {
    "id": "IA:guthrie",
    "state": "IA",
    "fips": "19077",
    "slug": "guthrie",
    "name": "Guthrie",
    "label": "Guthrie County",
    "seat": "Guthrie Center",
    "borderingIds": [
      "IA:adair",
      "IA:audubon",
      "IA:carroll",
      "IA:dallas",
      "IA:greene"
    ],
    "borderingCounties": [
      "Adair County",
      "Audubon County",
      "Carroll County",
      "Dallas County",
      "Greene County"
    ]
  },
  {
    "id": "IA:hamilton",
    "state": "IA",
    "fips": "19079",
    "slug": "hamilton",
    "name": "Hamilton",
    "label": "Hamilton County",
    "seat": "Webster City",
    "borderingIds": [
      "IA:boone",
      "IA:hardin",
      "IA:story",
      "IA:webster",
      "IA:wright"
    ],
    "borderingCounties": [
      "Boone County",
      "Hardin County",
      "Story County",
      "Webster County",
      "Wright County"
    ]
  },
  {
    "id": "IA:hancock",
    "state": "IA",
    "fips": "19081",
    "slug": "hancock",
    "name": "Hancock",
    "label": "Hancock County",
    "seat": "Garner",
    "borderingIds": [
      "IA:cerro-gordo",
      "IA:kossuth",
      "IA:winnebago",
      "IA:wright"
    ],
    "borderingCounties": [
      "Cerro Gordo County",
      "Kossuth County",
      "Winnebago County",
      "Wright County"
    ]
  },
  {
    "id": "IA:hardin",
    "state": "IA",
    "fips": "19083",
    "slug": "hardin",
    "name": "Hardin",
    "label": "Hardin County",
    "seat": "Eldora",
    "borderingIds": [
      "IA:franklin",
      "IA:grundy",
      "IA:hamilton",
      "IA:marshall",
      "IA:story"
    ],
    "borderingCounties": [
      "Franklin County",
      "Grundy County",
      "Hamilton County",
      "Marshall County",
      "Story County"
    ]
  },
  {
    "id": "IA:harrison",
    "state": "IA",
    "fips": "19085",
    "slug": "harrison",
    "name": "Harrison",
    "label": "Harrison County",
    "seat": "Logan",
    "borderingIds": [
      "IA:crawford",
      "IA:monona",
      "IA:pottawattamie",
      "IA:shelby"
    ],
    "borderingCounties": [
      "Crawford County",
      "Monona County",
      "Pottawattamie County",
      "Shelby County"
    ]
  },
  {
    "id": "IA:henry",
    "state": "IA",
    "fips": "19087",
    "slug": "henry",
    "name": "Henry",
    "label": "Henry County",
    "seat": "Mount Pleasant",
    "borderingIds": [
      "IA:des-moines",
      "IA:jefferson",
      "IA:lee",
      "IA:louisa",
      "IA:van-buren",
      "IA:washington"
    ],
    "borderingCounties": [
      "Des Moines County",
      "Jefferson County",
      "Lee County",
      "Louisa County",
      "Van Buren County",
      "Washington County"
    ]
  },
  {
    "id": "IA:howard",
    "state": "IA",
    "fips": "19089",
    "slug": "howard",
    "name": "Howard",
    "label": "Howard County",
    "seat": "Cresco",
    "borderingIds": [
      "IA:chickasaw",
      "IA:mitchell",
      "IA:winneshiek"
    ],
    "borderingCounties": [
      "Chickasaw County",
      "Mitchell County",
      "Winneshiek County"
    ]
  },
  {
    "id": "IA:humboldt",
    "state": "IA",
    "fips": "19091",
    "slug": "humboldt",
    "name": "Humboldt",
    "label": "Humboldt County",
    "seat": "Dakota City",
    "borderingIds": [
      "IA:kossuth",
      "IA:pocahontas",
      "IA:webster",
      "IA:wright"
    ],
    "borderingCounties": [
      "Kossuth County",
      "Pocahontas County",
      "Webster County",
      "Wright County"
    ]
  },
  {
    "id": "IA:ida",
    "state": "IA",
    "fips": "19093",
    "slug": "ida",
    "name": "Ida",
    "label": "Ida County",
    "seat": "Ida Grove",
    "borderingIds": [
      "IA:cherokee",
      "IA:crawford",
      "IA:sac",
      "IA:woodbury"
    ],
    "borderingCounties": [
      "Cherokee County",
      "Crawford County",
      "Sac County",
      "Woodbury County"
    ]
  },
  {
    "id": "IA:iowa",
    "state": "IA",
    "fips": "19095",
    "slug": "iowa",
    "name": "Iowa",
    "label": "Iowa County",
    "seat": "Marengo",
    "borderingIds": [
      "IA:benton",
      "IA:johnson",
      "IA:keokuk",
      "IA:poweshiek",
      "IA:washington"
    ],
    "borderingCounties": [
      "Benton County",
      "Johnson County",
      "Keokuk County",
      "Poweshiek County",
      "Washington County"
    ]
  },
  {
    "id": "IA:jackson",
    "state": "IA",
    "fips": "19097",
    "slug": "jackson",
    "name": "Jackson",
    "label": "Jackson County",
    "seat": "Maquoketa",
    "borderingIds": [
      "IA:clinton",
      "IA:dubuque",
      "IA:jones"
    ],
    "borderingCounties": [
      "Clinton County",
      "Dubuque County",
      "Jones County"
    ]
  },
  {
    "id": "IA:jasper",
    "state": "IA",
    "fips": "19099",
    "slug": "jasper",
    "name": "Jasper",
    "label": "Jasper County",
    "seat": "Newton",
    "borderingIds": [
      "IA:mahaska",
      "IA:marion",
      "IA:marshall",
      "IA:polk",
      "IA:poweshiek",
      "IA:story"
    ],
    "borderingCounties": [
      "Mahaska County",
      "Marion County",
      "Marshall County",
      "Polk County",
      "Poweshiek County",
      "Story County"
    ]
  },
  {
    "id": "IA:jefferson",
    "state": "IA",
    "fips": "19101",
    "slug": "jefferson",
    "name": "Jefferson",
    "label": "Jefferson County",
    "seat": "Fairfield",
    "borderingIds": [
      "IA:henry",
      "IA:keokuk",
      "IA:van-buren",
      "IA:wapello",
      "IA:washington"
    ],
    "borderingCounties": [
      "Henry County",
      "Keokuk County",
      "Van Buren County",
      "Wapello County",
      "Washington County"
    ]
  },
  {
    "id": "IA:johnson",
    "state": "IA",
    "fips": "19103",
    "slug": "johnson",
    "name": "Johnson",
    "label": "Johnson County",
    "seat": "Iowa City",
    "borderingIds": [
      "IA:cedar",
      "IA:iowa",
      "IA:linn",
      "IA:louisa",
      "IA:muscatine",
      "IA:washington"
    ],
    "borderingCounties": [
      "Cedar County",
      "Iowa County",
      "Linn County",
      "Louisa County",
      "Muscatine County",
      "Washington County"
    ]
  },
  {
    "id": "IA:jones",
    "state": "IA",
    "fips": "19105",
    "slug": "jones",
    "name": "Jones",
    "label": "Jones County",
    "seat": "Anamosa",
    "borderingIds": [
      "IA:cedar",
      "IA:clinton",
      "IA:delaware",
      "IA:dubuque",
      "IA:jackson",
      "IA:linn"
    ],
    "borderingCounties": [
      "Cedar County",
      "Clinton County",
      "Delaware County",
      "Dubuque County",
      "Jackson County",
      "Linn County"
    ]
  },
  {
    "id": "IA:keokuk",
    "state": "IA",
    "fips": "19107",
    "slug": "keokuk",
    "name": "Keokuk",
    "label": "Keokuk County",
    "seat": "Sigourney",
    "borderingIds": [
      "IA:iowa",
      "IA:jefferson",
      "IA:mahaska",
      "IA:poweshiek",
      "IA:wapello",
      "IA:washington"
    ],
    "borderingCounties": [
      "Iowa County",
      "Jefferson County",
      "Mahaska County",
      "Poweshiek County",
      "Wapello County",
      "Washington County"
    ]
  },
  {
    "id": "IA:kossuth",
    "state": "IA",
    "fips": "19109",
    "slug": "kossuth",
    "name": "Kossuth",
    "label": "Kossuth County",
    "seat": "Algona",
    "borderingIds": [
      "IA:emmet",
      "IA:hancock",
      "IA:humboldt",
      "IA:palo-alto",
      "IA:winnebago"
    ],
    "borderingCounties": [
      "Emmet County",
      "Hancock County",
      "Humboldt County",
      "Palo Alto County",
      "Winnebago County"
    ]
  },
  {
    "id": "IA:lee",
    "state": "IA",
    "fips": "19111",
    "slug": "lee",
    "name": "Lee",
    "label": "Lee County",
    "seat": "Fort Madison",
    "borderingIds": [
      "IA:des-moines",
      "IA:henry",
      "IA:van-buren"
    ],
    "borderingCounties": [
      "Des Moines County",
      "Henry County",
      "Van Buren County"
    ]
  },
  {
    "id": "IA:linn",
    "state": "IA",
    "fips": "19113",
    "slug": "linn",
    "name": "Linn",
    "label": "Linn County",
    "seat": "Cedar Rapids",
    "borderingIds": [
      "IA:benton",
      "IA:buchanan",
      "IA:cedar",
      "IA:delaware",
      "IA:johnson",
      "IA:jones"
    ],
    "borderingCounties": [
      "Benton County",
      "Buchanan County",
      "Cedar County",
      "Delaware County",
      "Johnson County",
      "Jones County"
    ]
  },
  {
    "id": "IA:louisa",
    "state": "IA",
    "fips": "19115",
    "slug": "louisa",
    "name": "Louisa",
    "label": "Louisa County",
    "seat": "Wapello",
    "borderingIds": [
      "IA:des-moines",
      "IA:henry",
      "IA:johnson",
      "IA:muscatine",
      "IA:washington"
    ],
    "borderingCounties": [
      "Des Moines County",
      "Henry County",
      "Johnson County",
      "Muscatine County",
      "Washington County"
    ]
  },
  {
    "id": "IA:lucas",
    "state": "IA",
    "fips": "19117",
    "slug": "lucas",
    "name": "Lucas",
    "label": "Lucas County",
    "seat": "Chariton",
    "borderingIds": [
      "IA:clarke",
      "IA:marion",
      "IA:monroe",
      "IA:warren",
      "IA:wayne"
    ],
    "borderingCounties": [
      "Clarke County",
      "Marion County",
      "Monroe County",
      "Warren County",
      "Wayne County"
    ]
  },
  {
    "id": "IA:lyon",
    "state": "IA",
    "fips": "19119",
    "slug": "lyon",
    "name": "Lyon",
    "label": "Lyon County",
    "seat": "Rock Rapids",
    "borderingIds": [
      "IA:osceola",
      "IA:sioux"
    ],
    "borderingCounties": [
      "Osceola County",
      "Sioux County"
    ]
  },
  {
    "id": "IA:madison",
    "state": "IA",
    "fips": "19121",
    "slug": "madison",
    "name": "Madison",
    "label": "Madison County",
    "seat": "Winterset",
    "borderingIds": [
      "IA:adair",
      "IA:clarke",
      "IA:dallas",
      "IA:union",
      "IA:warren"
    ],
    "borderingCounties": [
      "Adair County",
      "Clarke County",
      "Dallas County",
      "Union County",
      "Warren County"
    ]
  },
  {
    "id": "IA:mahaska",
    "state": "IA",
    "fips": "19123",
    "slug": "mahaska",
    "name": "Mahaska",
    "label": "Mahaska County",
    "seat": "Oskaloosa",
    "borderingIds": [
      "IA:jasper",
      "IA:keokuk",
      "IA:marion",
      "IA:monroe",
      "IA:poweshiek",
      "IA:wapello"
    ],
    "borderingCounties": [
      "Jasper County",
      "Keokuk County",
      "Marion County",
      "Monroe County",
      "Poweshiek County",
      "Wapello County"
    ]
  },
  {
    "id": "IA:marion",
    "state": "IA",
    "fips": "19125",
    "slug": "marion",
    "name": "Marion",
    "label": "Marion County",
    "seat": "Knoxville",
    "borderingIds": [
      "IA:jasper",
      "IA:lucas",
      "IA:mahaska",
      "IA:monroe",
      "IA:polk",
      "IA:warren"
    ],
    "borderingCounties": [
      "Jasper County",
      "Lucas County",
      "Mahaska County",
      "Monroe County",
      "Polk County",
      "Warren County"
    ]
  },
  {
    "id": "IA:marshall",
    "state": "IA",
    "fips": "19127",
    "slug": "marshall",
    "name": "Marshall",
    "label": "Marshall County",
    "seat": "Marshalltown",
    "borderingIds": [
      "IA:grundy",
      "IA:hardin",
      "IA:jasper",
      "IA:story",
      "IA:tama"
    ],
    "borderingCounties": [
      "Grundy County",
      "Hardin County",
      "Jasper County",
      "Story County",
      "Tama County"
    ]
  },
  {
    "id": "IA:mills",
    "state": "IA",
    "fips": "19129",
    "slug": "mills",
    "name": "Mills",
    "label": "Mills County",
    "seat": "Glenwood",
    "borderingIds": [
      "IA:fremont",
      "IA:montgomery",
      "IA:pottawattamie"
    ],
    "borderingCounties": [
      "Fremont County",
      "Montgomery County",
      "Pottawattamie County"
    ]
  },
  {
    "id": "IA:mitchell",
    "state": "IA",
    "fips": "19131",
    "slug": "mitchell",
    "name": "Mitchell",
    "label": "Mitchell County",
    "seat": "Osage",
    "borderingIds": [
      "IA:cerro-gordo",
      "IA:floyd",
      "IA:howard",
      "IA:worth"
    ],
    "borderingCounties": [
      "Cerro Gordo County",
      "Floyd County",
      "Howard County",
      "Worth County"
    ]
  },
  {
    "id": "IA:monona",
    "state": "IA",
    "fips": "19133",
    "slug": "monona",
    "name": "Monona",
    "label": "Monona County",
    "seat": "Onawa",
    "borderingIds": [
      "IA:crawford",
      "IA:harrison",
      "IA:woodbury"
    ],
    "borderingCounties": [
      "Crawford County",
      "Harrison County",
      "Woodbury County"
    ]
  },
  {
    "id": "IA:monroe",
    "state": "IA",
    "fips": "19135",
    "slug": "monroe",
    "name": "Monroe",
    "label": "Monroe County",
    "seat": "Albia",
    "borderingIds": [
      "IA:appanoose",
      "IA:lucas",
      "IA:mahaska",
      "IA:marion",
      "IA:wapello"
    ],
    "borderingCounties": [
      "Appanoose County",
      "Lucas County",
      "Mahaska County",
      "Marion County",
      "Wapello County"
    ]
  },
  {
    "id": "IA:montgomery",
    "state": "IA",
    "fips": "19137",
    "slug": "montgomery",
    "name": "Montgomery",
    "label": "Montgomery County",
    "seat": "Red Oak",
    "borderingIds": [
      "IA:adams",
      "IA:cass",
      "IA:mills",
      "IA:page",
      "IA:pottawattamie"
    ],
    "borderingCounties": [
      "Adams County",
      "Cass County",
      "Mills County",
      "Page County",
      "Pottawattamie County"
    ]
  },
  {
    "id": "IA:muscatine",
    "state": "IA",
    "fips": "19139",
    "slug": "muscatine",
    "name": "Muscatine",
    "label": "Muscatine County",
    "seat": "Muscatine",
    "borderingIds": [
      "IA:cedar",
      "IA:johnson",
      "IA:louisa",
      "IA:scott"
    ],
    "borderingCounties": [
      "Cedar County",
      "Johnson County",
      "Louisa County",
      "Scott County"
    ]
  },
  {
    "id": "IA:obrien",
    "state": "IA",
    "fips": "19141",
    "slug": "obrien",
    "name": "O'Brien",
    "label": "O'Brien County",
    "seat": "Primghar",
    "borderingIds": [
      "IA:cherokee",
      "IA:clay",
      "IA:osceola",
      "IA:sioux"
    ],
    "borderingCounties": [
      "Cherokee County",
      "Clay County",
      "Osceola County",
      "Sioux County"
    ]
  },
  {
    "id": "IA:osceola",
    "state": "IA",
    "fips": "19143",
    "slug": "osceola",
    "name": "Osceola",
    "label": "Osceola County",
    "seat": "Sibley",
    "borderingIds": [
      "IA:dickinson",
      "IA:lyon",
      "IA:obrien"
    ],
    "borderingCounties": [
      "Dickinson County",
      "Lyon County",
      "O'Brien County"
    ]
  },
  {
    "id": "IA:page",
    "state": "IA",
    "fips": "19145",
    "slug": "page",
    "name": "Page",
    "label": "Page County",
    "seat": "Clarinda",
    "borderingIds": [
      "IA:fremont",
      "IA:montgomery",
      "IA:taylor"
    ],
    "borderingCounties": [
      "Fremont County",
      "Montgomery County",
      "Taylor County"
    ]
  },
  {
    "id": "IA:palo-alto",
    "state": "IA",
    "fips": "19147",
    "slug": "palo-alto",
    "name": "Palo Alto",
    "label": "Palo Alto County",
    "seat": "Emmetsburg",
    "borderingIds": [
      "IA:clay",
      "IA:emmet",
      "IA:kossuth",
      "IA:pocahontas"
    ],
    "borderingCounties": [
      "Clay County",
      "Emmet County",
      "Kossuth County",
      "Pocahontas County"
    ]
  },
  {
    "id": "IA:plymouth",
    "state": "IA",
    "fips": "19149",
    "slug": "plymouth",
    "name": "Plymouth",
    "label": "Plymouth County",
    "seat": "Le Mars",
    "borderingIds": [
      "IA:cherokee",
      "IA:sioux",
      "IA:woodbury"
    ],
    "borderingCounties": [
      "Cherokee County",
      "Sioux County",
      "Woodbury County"
    ]
  },
  {
    "id": "IA:pocahontas",
    "state": "IA",
    "fips": "19151",
    "slug": "pocahontas",
    "name": "Pocahontas",
    "label": "Pocahontas County",
    "seat": "Pocahontas",
    "borderingIds": [
      "IA:buena-vista",
      "IA:calhoun",
      "IA:humboldt",
      "IA:palo-alto",
      "IA:webster"
    ],
    "borderingCounties": [
      "Buena Vista County",
      "Calhoun County",
      "Humboldt County",
      "Palo Alto County",
      "Webster County"
    ]
  },
  {
    "id": "IA:polk",
    "state": "IA",
    "fips": "19153",
    "slug": "polk",
    "name": "Polk",
    "label": "Polk County",
    "seat": "Des Moines",
    "borderingIds": [
      "IA:boone",
      "IA:dallas",
      "IA:jasper",
      "IA:marion",
      "IA:story",
      "IA:warren"
    ],
    "borderingCounties": [
      "Boone County",
      "Dallas County",
      "Jasper County",
      "Marion County",
      "Story County",
      "Warren County"
    ]
  },
  {
    "id": "IA:pottawattamie",
    "state": "IA",
    "fips": "19155",
    "slug": "pottawattamie",
    "name": "Pottawattamie",
    "label": "Pottawattamie County",
    "seat": "Council Bluffs",
    "borderingIds": [
      "IA:cass",
      "IA:harrison",
      "IA:mills",
      "IA:montgomery",
      "IA:shelby"
    ],
    "borderingCounties": [
      "Cass County",
      "Harrison County",
      "Mills County",
      "Montgomery County",
      "Shelby County"
    ]
  },
  {
    "id": "IA:poweshiek",
    "state": "IA",
    "fips": "19157",
    "slug": "poweshiek",
    "name": "Poweshiek",
    "label": "Poweshiek County",
    "seat": "Montezuma",
    "borderingIds": [
      "IA:iowa",
      "IA:jasper",
      "IA:keokuk",
      "IA:mahaska",
      "IA:tama"
    ],
    "borderingCounties": [
      "Iowa County",
      "Jasper County",
      "Keokuk County",
      "Mahaska County",
      "Tama County"
    ]
  },
  {
    "id": "IA:ringgold",
    "state": "IA",
    "fips": "19159",
    "slug": "ringgold",
    "name": "Ringgold",
    "label": "Ringgold County",
    "seat": "Mount Ayr",
    "borderingIds": [
      "IA:decatur",
      "IA:taylor",
      "IA:union"
    ],
    "borderingCounties": [
      "Decatur County",
      "Taylor County",
      "Union County"
    ]
  },
  {
    "id": "IA:sac",
    "state": "IA",
    "fips": "19161",
    "slug": "sac",
    "name": "Sac",
    "label": "Sac County",
    "seat": "Sac City",
    "borderingIds": [
      "IA:buena-vista",
      "IA:calhoun",
      "IA:carroll",
      "IA:crawford",
      "IA:ida"
    ],
    "borderingCounties": [
      "Buena Vista County",
      "Calhoun County",
      "Carroll County",
      "Crawford County",
      "Ida County"
    ]
  },
  {
    "id": "IA:scott",
    "state": "IA",
    "fips": "19163",
    "slug": "scott",
    "name": "Scott",
    "label": "Scott County",
    "seat": "Davenport",
    "borderingIds": [
      "IA:cedar",
      "IA:clinton",
      "IA:muscatine"
    ],
    "borderingCounties": [
      "Cedar County",
      "Clinton County",
      "Muscatine County"
    ]
  },
  {
    "id": "IA:shelby",
    "state": "IA",
    "fips": "19165",
    "slug": "shelby",
    "name": "Shelby",
    "label": "Shelby County",
    "seat": "Harlan",
    "borderingIds": [
      "IA:audubon",
      "IA:cass",
      "IA:crawford",
      "IA:harrison",
      "IA:pottawattamie"
    ],
    "borderingCounties": [
      "Audubon County",
      "Cass County",
      "Crawford County",
      "Harrison County",
      "Pottawattamie County"
    ]
  },
  {
    "id": "IA:sioux",
    "state": "IA",
    "fips": "19167",
    "slug": "sioux",
    "name": "Sioux",
    "label": "Sioux County",
    "seat": "Orange City",
    "borderingIds": [
      "IA:lyon",
      "IA:obrien",
      "IA:plymouth"
    ],
    "borderingCounties": [
      "Lyon County",
      "O'Brien County",
      "Plymouth County"
    ]
  },
  {
    "id": "IA:story",
    "state": "IA",
    "fips": "19169",
    "slug": "story",
    "name": "Story",
    "label": "Story County",
    "seat": "Nevada",
    "borderingIds": [
      "IA:boone",
      "IA:hamilton",
      "IA:hardin",
      "IA:jasper",
      "IA:marshall",
      "IA:polk"
    ],
    "borderingCounties": [
      "Boone County",
      "Hamilton County",
      "Hardin County",
      "Jasper County",
      "Marshall County",
      "Polk County"
    ]
  },
  {
    "id": "IA:tama",
    "state": "IA",
    "fips": "19171",
    "slug": "tama",
    "name": "Tama",
    "label": "Tama County",
    "seat": "Toledo",
    "borderingIds": [
      "IA:benton",
      "IA:black-hawk",
      "IA:grundy",
      "IA:marshall",
      "IA:poweshiek"
    ],
    "borderingCounties": [
      "Benton County",
      "Black Hawk County",
      "Grundy County",
      "Marshall County",
      "Poweshiek County"
    ]
  },
  {
    "id": "IA:taylor",
    "state": "IA",
    "fips": "19173",
    "slug": "taylor",
    "name": "Taylor",
    "label": "Taylor County",
    "seat": "Bedford",
    "borderingIds": [
      "IA:adams",
      "IA:page",
      "IA:ringgold"
    ],
    "borderingCounties": [
      "Adams County",
      "Page County",
      "Ringgold County"
    ]
  },
  {
    "id": "IA:union",
    "state": "IA",
    "fips": "19175",
    "slug": "union",
    "name": "Union",
    "label": "Union County",
    "seat": "Creston",
    "borderingIds": [
      "IA:adair",
      "IA:adams",
      "IA:clarke",
      "IA:madison",
      "IA:ringgold"
    ],
    "borderingCounties": [
      "Adair County",
      "Adams County",
      "Clarke County",
      "Madison County",
      "Ringgold County"
    ]
  },
  {
    "id": "IA:van-buren",
    "state": "IA",
    "fips": "19177",
    "slug": "van-buren",
    "name": "Van Buren",
    "label": "Van Buren County",
    "seat": "Keosauqua",
    "borderingIds": [
      "IA:davis",
      "IA:henry",
      "IA:jefferson",
      "IA:lee"
    ],
    "borderingCounties": [
      "Davis County",
      "Henry County",
      "Jefferson County",
      "Lee County"
    ]
  },
  {
    "id": "IA:wapello",
    "state": "IA",
    "fips": "19179",
    "slug": "wapello",
    "name": "Wapello",
    "label": "Wapello County",
    "seat": "Ottumwa",
    "borderingIds": [
      "IA:davis",
      "IA:jefferson",
      "IA:keokuk",
      "IA:mahaska",
      "IA:monroe"
    ],
    "borderingCounties": [
      "Davis County",
      "Jefferson County",
      "Keokuk County",
      "Mahaska County",
      "Monroe County"
    ]
  },
  {
    "id": "IA:warren",
    "state": "IA",
    "fips": "19181",
    "slug": "warren",
    "name": "Warren",
    "label": "Warren County",
    "seat": "Indianola",
    "borderingIds": [
      "IA:clarke",
      "IA:lucas",
      "IA:madison",
      "IA:marion",
      "IA:polk"
    ],
    "borderingCounties": [
      "Clarke County",
      "Lucas County",
      "Madison County",
      "Marion County",
      "Polk County"
    ]
  },
  {
    "id": "IA:washington",
    "state": "IA",
    "fips": "19183",
    "slug": "washington",
    "name": "Washington",
    "label": "Washington County",
    "seat": "Washington",
    "borderingIds": [
      "IA:henry",
      "IA:iowa",
      "IA:jefferson",
      "IA:johnson",
      "IA:keokuk",
      "IA:louisa"
    ],
    "borderingCounties": [
      "Henry County",
      "Iowa County",
      "Jefferson County",
      "Johnson County",
      "Keokuk County",
      "Louisa County"
    ]
  },
  {
    "id": "IA:wayne",
    "state": "IA",
    "fips": "19185",
    "slug": "wayne",
    "name": "Wayne",
    "label": "Wayne County",
    "seat": "Corydon",
    "borderingIds": [
      "IA:appanoose",
      "IA:decatur",
      "IA:lucas"
    ],
    "borderingCounties": [
      "Appanoose County",
      "Decatur County",
      "Lucas County"
    ]
  },
  {
    "id": "IA:webster",
    "state": "IA",
    "fips": "19187",
    "slug": "webster",
    "name": "Webster",
    "label": "Webster County",
    "seat": "Fort Dodge",
    "borderingIds": [
      "IA:boone",
      "IA:calhoun",
      "IA:greene",
      "IA:hamilton",
      "IA:humboldt",
      "IA:pocahontas",
      "IA:wright"
    ],
    "borderingCounties": [
      "Boone County",
      "Calhoun County",
      "Greene County",
      "Hamilton County",
      "Humboldt County",
      "Pocahontas County",
      "Wright County"
    ]
  },
  {
    "id": "IA:winnebago",
    "state": "IA",
    "fips": "19189",
    "slug": "winnebago",
    "name": "Winnebago",
    "label": "Winnebago County",
    "seat": "Forest City",
    "borderingIds": [
      "IA:hancock",
      "IA:kossuth",
      "IA:worth"
    ],
    "borderingCounties": [
      "Hancock County",
      "Kossuth County",
      "Worth County"
    ]
  },
  {
    "id": "IA:winneshiek",
    "state": "IA",
    "fips": "19191",
    "slug": "winneshiek",
    "name": "Winneshiek",
    "label": "Winneshiek County",
    "seat": "Decorah",
    "borderingIds": [
      "IA:allamakee",
      "IA:chickasaw",
      "IA:fayette",
      "IA:howard"
    ],
    "borderingCounties": [
      "Allamakee County",
      "Chickasaw County",
      "Fayette County",
      "Howard County"
    ]
  },
  {
    "id": "IA:woodbury",
    "state": "IA",
    "fips": "19193",
    "slug": "woodbury",
    "name": "Woodbury",
    "label": "Woodbury County",
    "seat": "Sioux City",
    "borderingIds": [
      "IA:cherokee",
      "IA:ida",
      "IA:monona",
      "IA:plymouth"
    ],
    "borderingCounties": [
      "Cherokee County",
      "Ida County",
      "Monona County",
      "Plymouth County"
    ]
  },
  {
    "id": "IA:worth",
    "state": "IA",
    "fips": "19195",
    "slug": "worth",
    "name": "Worth",
    "label": "Worth County",
    "seat": "Northwood",
    "borderingIds": [
      "IA:cerro-gordo",
      "IA:mitchell",
      "IA:winnebago"
    ],
    "borderingCounties": [
      "Cerro Gordo County",
      "Mitchell County",
      "Winnebago County"
    ]
  },
  {
    "id": "IA:wright",
    "state": "IA",
    "fips": "19197",
    "slug": "wright",
    "name": "Wright",
    "label": "Wright County",
    "seat": "Clarion",
    "borderingIds": [
      "IA:franklin",
      "IA:hamilton",
      "IA:hancock",
      "IA:humboldt",
      "IA:webster"
    ],
    "borderingCounties": [
      "Franklin County",
      "Hamilton County",
      "Hancock County",
      "Humboldt County",
      "Webster County"
    ]
  }
] as const;

export const IOWA_COUNTY_BY_ID: Readonly<Record<string, CountyRegionRecord>> = Object.fromEntries(
  IOWA_COUNTY_REGIONS.map((c) => [c.id, c]),
);

export const IOWA_COUNTY_BY_FIPS: Readonly<Record<string, CountyRegionRecord>> = Object.fromEntries(
  IOWA_COUNTY_REGIONS.map((c) => [c.fips, c]),
);

export const IOWA_COUNTY_BY_SLUG: Readonly<Record<string, CountyRegionRecord>> = Object.fromEntries(
  IOWA_COUNTY_REGIONS.map((c) => [c.slug, c]),
);

/** Normalizes any county name, label, or state-qualified ID into a canonical slug (e.g. "O'Brien County" -> 'obrien'). */
export function canonicalCountySlug(raw: string | null | undefined): string {
  const clean = (raw ?? '')
    .trim()
    .replace(/^[A-Za-z]{2}:/, '')
    .toLowerCase()
    .replace(/\s+county$/i, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean;
}

/** Resolves an Iowa CountyRegionRecord by canonical ID ('IA:clay'), FIPS ('19041'), slug ('clay'), name ('Clay'), or label ('Clay County'). */
export function findIowaCounty(
  input: string | null | undefined,
  state = DEFAULT_REGION_STATE,
): CountyRegionRecord | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const upperState = (state || DEFAULT_REGION_STATE).trim().toUpperCase();
  if (upperState !== 'IA') return null;

  if (IOWA_COUNTY_BY_FIPS[trimmed]) return IOWA_COUNTY_BY_FIPS[trimmed];
  const upperIdPrefix = trimmed.replace(/^([a-z]{2}):/i, (_, st: string) => `${st.toUpperCase()}:`);
  if (IOWA_COUNTY_BY_ID[upperIdPrefix]) return IOWA_COUNTY_BY_ID[upperIdPrefix];

  const slug = canonicalCountySlug(trimmed);
  if (!slug || slug === 'iowa' || slug === 'outside-iowa') return null;
  return IOWA_COUNTY_BY_SLUG[slug] ?? null;
}

/** Returns all shared-edge bordering CountyRegionRecords for the given Iowa county. */
export function getBorderingCounties(
  county: string | null | undefined,
  state = DEFAULT_REGION_STATE,
): readonly CountyRegionRecord[] {
  const rec = findIowaCounty(county, state);
  if (!rec) return [];
  return rec.borderingIds
    .map((id) => IOWA_COUNTY_BY_ID[id])
    .filter((entry): entry is CountyRegionRecord => Boolean(entry));
}

/** Returns full display labels (e.g. ['Buena Vista County', 'Dickinson County', ...]) for all bordering counties. */
export function getBorderingCountyNames(
  county: string | null | undefined,
  state = DEFAULT_REGION_STATE,
): readonly string[] {
  const rec = findIowaCounty(county, state);
  return rec ? rec.borderingCounties : [];
}

/** Classifies a candidate county relative to a Home County ('home', 'bordering', or null). */
export function classifyCountyProximity(
  candidateCounty: string | null | undefined,
  homeCounty: string | null | undefined,
  state = DEFAULT_REGION_STATE,
): 'home' | 'bordering' | null {
  const home = findIowaCounty(homeCounty, state);
  const cand = findIowaCounty(candidateCounty, state);
  if (!home || !cand) return null;
  if (home.id === cand.id) return 'home';
  return home.borderingIds.includes(cand.id) ? 'bordering' : null;
}
