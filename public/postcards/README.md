# Postcard photos

Every level's Victory reveal uses an **authentic, geographically verified, human-approved real photograph of the actual Iowa subject**, saved here as `<slug>.jpg` only **after** Stage G1 developer approval. Each photo's author and license are recorded in `src/photo-credits.json`, and the game shows the credit on the postcard automatically.

## Mandatory Stage G1 County Photography Pipeline (For All New Counties)

Do **not** use `scripts/commons.mjs auto` (unverified first-result keyword picking), AI-generated imagery, or illustrated paintings for campaign reveals. Discover, verify, and stage county photographs first:

```powershell
npm run county:discover -- --state IA --county <CountyName>
npm run county:review -- --state IA --county <CountyName>
npm run county:verify -- --state IA --county <CountyName>
npm run county:test
```

Stage G1 checks local developer photos (`assets/local-photos/IA/<county>/`), approved community manifests, Wikimedia Commons, iNaturalist, Library of Congress / public collections, Flickr CC (when configured), and tourism permission leads; verifies official US Census TIGERweb `EPSG:4326` county boundaries (`data/geo/ia-counties.geojson`); enforces commercial + derivative rights; scores candidates with Gemini Vision; and stages `reports/county-generation/ia/<county>/county-review.html` for developer approval before any file is written to `public/postcards/` or before Stage G2 mosaic generation begins.

## Manual Single-Photo Lookup on Wikimedia Commons (Ad-Hoc Inspection Only)

```powershell
# 1. Find candidates. Browsing a category is usually the most precise.
#    Writes a numbered preview sheet so you can see the options.
node scripts/commons.mjs search "Category:Arnolds Park, Iowa" --sheet picks.png
node scripts/commons.mjs search "Roseman Covered Bridge" --sheet picks.png

# 2. Download the one you like as the postcard for a level.
node scripts/commons.mjs fetch lake-okoboji "File:Arnolds-Park-From-Lake.jpg"
```

`fetch` resizes the photo to 1280×780 (about 200 KB), saves it here, and records the credit. It **refuses** licenses that aren't safe in an app with ads: NonCommercial (NC), NoDerivatives (ND) and fair use. Allowed: public domain, CC0, CC BY and CC BY-SA.

Tip: to find a category name, search "<place> Iowa" at https://commons.wikimedia.org and look under "Categories" at the bottom of any photo.

## Other good sources

| Source | Cost | Notes |
|---|---|---|
| **Your own photos** | Free | Best option. Make a road trip to these places part of the game's story. |
| **Travel Iowa / county tourism offices** | Usually free | Ask for permission in writing. They often love free promotion. |
| **Local photographers** | ~$25–100 per photo | License for "mobile app use". Credit them in the game. |
| **Unsplash / Pexels** | Free | Commercial use OK, but they have few Iowa-specific photos. |
| **Adobe Stock / Shutterstock** | ~$10 per photo | A standard license covers in-app use. |

To use a photo from one of these, save it here as `<slug>.jpg` (landscape, 1280 px wide) and add a `photoCredit: '...'` line to the level in `src/levels.ts`.

**Never** use photos from Google Images, Facebook or other websites without permission.
