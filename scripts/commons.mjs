// Real postcard photos from Wikimedia Commons, with license checks and automatic credits.
//
//   node scripts/commons.mjs search "Roseman Covered Bridge" [--sheet out.png]
//   node scripts/commons.mjs search "Category:Arnolds Park, Iowa" [--sheet out.png]
//       Lists photos whose license allows use in a commercial app. --sheet saves a numbered contact sheet.
//
//   node scripts/commons.mjs fetch <slug> "File:Some photo.jpg"
//       Downloads the photo to public/postcards/<slug>.jpg and records its credit in src/photo-credits.json.
//
// Allowed licenses: public domain, CC0, CC BY, CC BY-SA. Rejected: NonCommercial (NC), NoDerivatives (ND),
// fair use, and anything unrecognized. CC BY / BY-SA photos must show their credit; the game does that
// on the postcard automatically.
import sharp from 'sharp';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const API = 'https://commons.wikimedia.org/w/api.php';
const HEADERS = { 'User-Agent': 'PostcardsFromIowa/0.1 (indie puzzle game; postcard photo credits)' };
const CREDITS = 'src/photo-credits.json';

const stripHtml = (value = '') =>
  value
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

export function licenseStatus(meta) {
  const name = stripHtml(meta.LicenseShortName?.value ?? '');
  const lower = name.toLowerCase();
  if (!name) return { ok: false, name: 'unknown' };
  if (/\bnc\b|non-?commercial|\bnd\b|no-?deriv|fair use/.test(lower)) return { ok: false, name };
  if (/public domain|^pd\b|cc0|cc[- ]by(-sa)?( |$|-)|attribution/.test(lower)) {
    const needsCredit = !/public domain|^pd\b|cc0/.test(lower);
    return { ok: true, name, needsCredit };
  }
  return { ok: false, name };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function politeFetch(url) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await sleep(400 + attempt * 2500);
    const response = await fetch(url, { headers: HEADERS });
    if (response.status !== 429 && response.status !== 503) {
      if (!response.ok) throw new Error(`Wikimedia ${response.status} for ${url}`);
      return response;
    }
  }
  throw new Error('Wikimedia is rate-limiting requests. Wait a minute and try again.');
}

async function api(params) {
  const url = `${API}?${new URLSearchParams({ format: 'json', origin: '*', ...params })}`;
  return (await politeFetch(url)).json();
}

async function findUsable(query) {
  // "Category:Name" browses a Commons category (usually far more precise than keyword search).
  const source = query.startsWith('Category:')
    ? { generator: 'categorymembers', gcmtitle: query, gcmtype: 'file', gcmlimit: '200' }
    : { generator: 'search', gsrnamespace: '6', gsrlimit: '40', gsrsearch: `${query} filetype:bitmap` };
  const data = await api({
    action: 'query',
    ...source,
    prop: 'imageinfo',
    iiprop: 'extmetadata|size|url|mime',
    iiurlwidth: '400',
  });
  const pages = Object.values(data.query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const usable = pages
    .map((page) => ({ page, info: page.imageinfo?.[0] }))
    .filter(({ info }) => info && /jpeg|png|webp/.test(info.mime) && info.width >= 1000 && info.width >= info.height)
    .map(({ page, info }) => ({ title: page.title, info, license: licenseStatus(info.extmetadata ?? {}) }))
    .filter(({ license }) => license.ok);
  return usable;
}

async function search(query, sheetPath) {
  const usable = await findUsable(query);
  usable.forEach(({ title, info, license }, index) => {
    const artist = stripHtml(info.extmetadata?.Artist?.value).slice(0, 40);
    console.log(`${String(index + 1).padStart(2)}. ${title}\n    ${info.width}x${info.height} | ${license.name} | ${artist}`);
  });
  if (usable.length === 0) console.log('No landscape photos with a commercial-use license found. Try a different search.');

  if (sheetPath && usable.length > 0) {
    const shown = usable.slice(0, 12);
    // Fetch thumbnails one at a time with a pause, to respect Wikimedia's rate limits.
    const thumbs = [];
    for (const { info } of shown) {
      const response = await politeFetch(info.thumburl);
      thumbs.push(await sharp(Buffer.from(await response.arrayBuffer())).resize(300, 200, { fit: 'cover' }).toBuffer());
    }
    const labels = shown.map(
      (_, index) =>
        `<svg width="300" height="200"><rect x="0" y="0" width="38" height="30" fill="black" opacity="0.7"/><text x="8" y="22" font-size="20" font-family="Arial" fill="white">${index + 1}</text></svg>`,
    );
    const columns = 3;
    await sharp({
      create: { width: columns * 306, height: Math.ceil(shown.length / columns) * 206, channels: 3, background: '#ffffff' },
    })
      .composite(
        thumbs.flatMap((input, index) => {
          const left = (index % columns) * 306;
          const top = Math.floor(index / columns) * 206;
          return [
            { input, left, top },
            { input: Buffer.from(labels[index]), left, top },
          ];
        }),
      )
      .png()
      .toFile(sheetPath);
    console.log(`\nContact sheet: ${sheetPath}`);
  }
}

async function fetchPhoto(slug, title) {
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('Slug must be lowercase letters, numbers and dashes.');
  const fileTitle = title.startsWith('File:') ? title : `File:${title}`;
  const data = await api({ action: 'query', titles: fileTitle, prop: 'imageinfo', iiprop: 'extmetadata|url|size', iiurlwidth: '1600' });
  const page = Object.values(data.query?.pages ?? {})[0];
  const info = page?.imageinfo?.[0];
  if (!info) throw new Error(`Not found on Commons: ${fileTitle}`);
  const meta = info.extmetadata ?? {};
  const license = licenseStatus(meta);
  if (!license.ok) throw new Error(`License "${license.name}" is not allowed in a commercial app. Pick another photo.`);

  const buffer = Buffer.from(await (await politeFetch(info.thumburl ?? info.url)).arrayBuffer());
  await mkdir('public/postcards', { recursive: true });
  await sharp(buffer)
    .rotate()
    .resize({ width: 1280, height: 780, fit: 'cover', position: 'attention' })
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(`public/postcards/${slug}.jpg`);

  let credits = {};
  try {
    credits = JSON.parse(await readFile(CREDITS, 'utf8'));
  } catch {
    // First photo: start a new credits file.
  }
  const artist = stripHtml(meta.Artist?.value) || 'Unknown author';
  credits[slug] = {
    title: fileTitle,
    author: artist,
    license: license.name,
    licenseUrl: meta.LicenseUrl?.value ?? null,
    source: info.descriptionurl,
    credit: license.needsCredit ? `Photo: ${artist} / ${license.name}, via Wikimedia Commons` : `Photo: ${artist} (${license.name})`,
  };
  const sorted = Object.fromEntries(Object.entries(credits).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(CREDITS, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`${slug}: ${fileTitle}\n  ${credits[slug].credit}\n  -> public/postcards/${slug}.jpg`);
}

// Batch mode: each line of a text file is `slug | query | pick` (pick = 1-based result number, default 1).
async function auto(listPath) {
  const lines = (await readFile(listPath, 'utf8')).split(/\r?\n/).filter((line) => line.trim() && !line.startsWith('#'));
  for (const line of lines) {
    await sleep(2500); // stay well under Wikimedia's rate limit
    const [slug, query, pick = '1'] = line.split('|').map((part) => part.trim());
    try {
      const usable = (await findUsable(query)).filter(({ info }) => info.width >= 1200);
      const choice = usable[Number(pick) - 1];
      if (!choice) {
        console.log(`${slug}: NO RESULT for "${query}"`);
        continue;
      }
      await fetchPhoto(slug, choice.title);
    } catch (error) {
      console.log(`${slug}: ERROR ${error.message}`);
    }
  }
}

const [command, ...rest] = process.argv.slice(2);
const sheetIndex = rest.indexOf('--sheet');
const sheet = sheetIndex >= 0 ? rest.splice(sheetIndex, 2)[1] : null;
if (command === 'search' && rest[0]) await search(rest.join(' '), sheet);
else if (command === 'fetch' && rest.length === 2) await fetchPhoto(rest[0], rest[1]);
else if (command === 'auto' && rest[0]) await auto(rest[0]);
else {
  console.log('Usage:\n  node scripts/commons.mjs search "<landmark>" [--sheet out.png]\n  node scripts/commons.mjs fetch <slug> "File:<name>"\n  node scripts/commons.mjs auto <list.txt>   (lines: slug | query | pick)');
  process.exitCode = 1;
}
