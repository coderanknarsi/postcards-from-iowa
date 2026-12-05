# County Showcase: choosing each county's 10 stops

Every county chapter is a 10-stop road trip. The goal is to show off the **whole** county: its people, food, festivals, nature, history, and quirks, not ten bridges. Some counties have less to work with, and that's fine. Spread out what's there.

The system lives in [`src/countyShowcase.ts`](src/countyShowcase.ts): every stop is tagged with one category, and `npm run levels:verify` prints each county's spread and flags imbalance.

## The 10 categories

| Category | What to look for | How it becomes a board |
|---|---|---|
| **Signature landmark** (`landmark`) | The county's postcard icon: bridge, tower, courthouse dome, monument | The structure itself; usually the finale |
| **Famous Iowan** (`person`) | Someone born, raised, or made famous here | Their house, tool, or symbol (never a portrait) |
| **Food & farm** (`food-farm`) | A dish, crop, orchard, market, or farm first | The food or crop as a bold icon |
| **Festival & event** (`festival`) | Annual festivals, fairs, races, regattas, game days | The event's symbol: balloon, tulip, race car |
| **Nature & wildlife** (`nature`) | Parks, lakes, rivers, prairies, trails, animals | The animal or one clear scenic subject |
| **Historic moment** (`history`) | Pioneer sites, heritage places, events that happened here | The site or an object from the story |
| **Arts & traditions** (`culture`) | Museums, music, crafts, heritage customs, public art | The craft or artwork (quilt block, carousel horse) |
| **Town square & main street** (`main-street`) | Downtown, courthouse square, local hangout | The storefronts or square |
| **Only here** (`only-here`) | "World's largest", "capital of", one-of-a-kind claims | The quirky thing itself |
| **Work & invention** (`industry`) | Railroads, mills, mines, wind, factories, inventions | The machine or the product |

## Rules of thumb

- **Spread:** aim for **6+ different categories** per county and **no more than 3** stops in any one category (the checker warns past these).
- **Finale:** stop 10 is the county's signature landmark or its biggest event.
- **Ordering:** early stops are simple, cheerful subjects (food, festival symbols, an animal). Detailed landmarks come later, when boards are larger.
- **Every stop must pass four checks:**
  1. **Drawable:** it can become a bold icon scene with one clear subject.
  2. **Distinctive:** it belongs to *this* county, not a generic farm.
  3. **True and sourced:** the fact is checked against a reliable source (county historical society, Travel Iowa, National Park Service, the attraction's own site).
  4. **Photo you can use:** a freely licensed photo that actually shows the place (credit goes in `src/photo-credits.json`).

## Where to find ideas

- The county's tourism bureau and historical society
- Travel Iowa (traveliowa.com) county pages and festival calendars
- "Famous people from …" lists, cross-checked with a real source
- The National Register of Historic Places listings for the county
- Player photo submissions tagged with that county in the admin Photos queue

## Adding or changing a stop

1. Update the stop in `CHAPTER_DEFS` in `src/levels.ts` (name, town, two-sentence fact, photo).
2. Tag it in `STOP_CATEGORIES` in `src/countyShowcase.ts`.
3. Draw its board (see [ART_GUIDE.md](ART_GUIDE.md), "Illustrated campaign boards").
4. If the stop is a place people would know, add it to the county intro map (see below).
5. Run `npm run levels:verify` and read the **County showcase spread** and **County intro map labels** at the end.

## County intro map (every new county)

Before each campaign level, the "Greetings from" postcard zooms from the whole state into the county. Once zoomed in, it labels the county, its seat, its landmarks and towns, and its neighbors, so players can see where they are in Iowa. The map is generated from `scripts/iowa-places.json`:

- **County seats** for all 99 counties are already there (Lee County has two). Don't edit them.
- **Landmarks:** add at least one or two per county, chosen from its stops (a park, lake, bridge, or attraction). Use `{ "name", "lat", "lon", "county" }`. Keep names short: labels longer than about 20 characters often get crowded out (for example, "Iowa State" instead of "Iowa State University"). For a big lake or park, use its center, not one end.
- **Towns:** add a non-seat town only if a stop is there or most Iowans would know it (Pella, Dyersville, Ames).

Then run:

```powershell
node scripts/build-iowa-map.mjs
npm run levels:verify
```

The map build fails if a coordinate falls outside Iowa or in a different county than `county` says. Verification fails if a campaign county's name, its seat, or at least one of its own landmarks is crowded out once zoomed in. Labels are placed most important first (the county's own seat, landmarks, name, and towns, then its neighbors'); anything that would overlap tries the other sides of its marker and is otherwise dropped. If one of your landmarks is dropped, shorten its name or move its point to the middle of the place.

## Current audit (December 2026)

| County | Spread | Status |
|---|---|---|
| Madison | landmark ×3, food-farm, main-street, person, culture, festival, industry, history | ✓ rebuilt December 2026 |
| Warren | nature ×2, history ×2, only-here, food-farm, person, main-street, culture, festival | ✓ rebuilt December 2026 |
| Marion | nature ×2, festival ×2, main-street, industry, food-farm, culture, person, history | ✓ rebuilt December 2026 |
| Wapello | history ×2, landmark, industry, only-here, culture, festival, food-farm, main-street, nature | ✓ rebuilt December 2026 |
| Polk | nature ×2, food-farm ×2, history ×2, culture, person, landmark, festival | ✓ rebuilt December 2026 |
| Story | industry ×2, nature ×2, landmark, history, festival, person, culture, main-street | ✓ rebuilt December 2026 |
| Boone | landmark ×2, nature ×2, festival, culture, history, person, main-street, industry | ✓ rebuilt December 2026 |
| Dickinson | nature ×2, landmark ×2, festival, only-here, food-farm, history, culture, main-street | ✓ rebuilt December 2026 |
| Allamakee | nature ×3, history ×2, landmark, industry, festival, main-street, food-farm | ✓ rebuilt December 2026 (nature ×3 suits the Driftless) |
| Dubuque | culture ×2, only-here ×2, nature ×2, industry, landmark, person, food-farm | ✓ rebuilt December 2026 |

### Suggested swaps

Apply these when each county's boards are redrawn. Facts marked ✓ were checked against the source listed; the others still need a source before use.

| County | Replace | With | Category | Source |
|---|---|---|---|---|
| ~~Madison~~ | ~~Holliwell Covered Bridge (7)~~ | **Covered Bridge Festival**, every October since 1970. Done | festival | ✓ exploremadisoncounty.com festival history |
| ~~Madison~~ | ~~Stone Arch Bridge (8)~~ | **Winterset limestone builders**: courthouse, Clark Tower, North River Stone Schoolhouse (1874–1945). Done | industry | ✓ exploremadisoncounty.com courthouse page; Commons schoolhouse record |
| ~~Warren~~ | ~~Buxton Park Arboretum (3)~~ | **George Washington Carver at Simpson College**, plus National Balloon Museum, Courthouse, and Carnegie Library. Done; Owens Bridge (now in Polk) and St. Patrick's (in Madison) were removed | person | ✓ simpson.edu Carver Collection |
| ~~Marion~~ | ~~Cordova Park Tower (5)~~ | **Wyatt Earp Boyhood Home**, Pella. Done | person | ✓ |
| ~~Marion~~ | ~~Horn's Ferry Bridge (8)~~ | **Vermeer Windmill** (industry) plus Dutch Letters, Scholte House, and Knoxville Nationals. Done | industry | ✓ |
| ~~Story~~ | ~~South Skunk River Greenbelt (5)~~ | **Atanasoff–Berry Computer**, plus Ada Hayden, Jack Trice, and wind energy. Done | industry | ✓ |
| ~~Allamakee~~ | ~~French Creek Trout (2)~~ | **Lansing Fish Days**. Done | festival | ✓ festivalsinamerica.com |

All ten launch counties are rebuilt. New counties follow the same steps in "Adding or changing a stop".

Bonus thread: George Washington Carver's Iowa story runs through **Madison** (he lived in Winterset around 1888; ✓ National Park Service), **Warren** (Simpson College), and **Story** (Iowa State). It could become a "Famous Iowan" collectible across the road trip.
