// Builds Postcards from the Midwest's brand art: app/web icons and the Google Play feature graphic.
//
// Usage: npm run build:brand
//
// Writes:
//   public/favicon.svg, public/favicon-32.png, public/apple-touch-icon.png, public/icon-192.png, public/icon-512.png
//   branding/icon.svg, branding/play-icon-512.png               (Play Console "App icon", 512x512 full-bleed)
//   branding/android/ic_launcher_foreground.png / _background.png (432x432 adaptive-icon layers for Capacitor)
//   branding/feature-graphic.svg, branding/feature-graphic.png  (Play Console feature graphic, 1024x500)
//
// All text is converted to Fredoka outlines (opentype.js), so the art renders identically everywhere.
// Photos in the feature graphic must be public domain, CC0 or CC BY (never BY-SA/NC/ND); credits: branding/README.md.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import opentype from 'opentype.js';
import sharp from 'sharp';

const FONT_DIR = 'node_modules/@fontsource/fredoka/files';
const loadFont = async (weight) => {
  const buffer = await readFile(`${FONT_DIR}/fredoka-latin-${weight}-normal.woff`);
  return opentype.parse(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
};
const bold = await loadFont(700);
const semi = await loadFont(600);

/** SVG path for `text`, anchored at (x, baseline y). Squeezes horizontally to fit `maxWidth` if given. */
function textPath(font, text, { x, y, size, anchor = 'middle', maxWidth, letterSpacing = 0 }) {
  const glyphs = [...text];
  let width = font.getAdvanceWidth(text, size) + letterSpacing * (glyphs.length - 1);
  const squeeze = maxWidth && width > maxWidth ? maxWidth / width : 1;
  width *= squeeze;
  let cursor = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
  let d = '';
  for (const char of glyphs) {
    const glyphPath = font.getPath(char, 0, 0, size);
    // Apply horizontal squeeze per glyph by scaling its commands.
    for (const cmd of glyphPath.commands) {
      const sx = (v) => (cursor + v * squeeze).toFixed(2);
      const sy = (v) => (y + v).toFixed(2);
      if (cmd.type === 'M') d += `M${sx(cmd.x)} ${sy(cmd.y)}`;
      else if (cmd.type === 'L') d += `L${sx(cmd.x)} ${sy(cmd.y)}`;
      else if (cmd.type === 'Q') d += `Q${sx(cmd.x1)} ${sy(cmd.y1)} ${sx(cmd.x)} ${sy(cmd.y)}`;
      else if (cmd.type === 'C') d += `C${sx(cmd.x1)} ${sy(cmd.y1)} ${sx(cmd.x2)} ${sy(cmd.y2)} ${sx(cmd.x)} ${sy(cmd.y)}`;
      else if (cmd.type === 'Z') d += 'Z';
    }
    cursor += (font.getAdvanceWidth(char, size) + letterSpacing) * squeeze;
  }
  return d;
}

/* ---------- shared pieces ---------- */

// Tilly the Tractor, same drawing as MascotTractor in src/Home.tsx (viewBox 0 0 220 170).
const TILLY = `
  <ellipse cx="110" cy="160" rx="92" ry="9" fill="rgba(60,30,10,.25)"/>
  <rect x="128" y="34" width="9" height="40" rx="3" fill="#3d3d3d"/>
  <rect x="125" y="28" width="15" height="8" rx="3" fill="#2a2a2a"/>
  <rect x="40" y="70" width="140" height="50" rx="14" fill="#2e8b3e"/>
  <rect x="96" y="76" width="92" height="40" rx="12" fill="#43a94f"/>
  <rect x="100" y="98" width="84" height="6" rx="3" fill="#ffd23f"/>
  <rect x="36" y="18" width="62" height="64" rx="10" fill="#2e8b3e"/>
  <rect x="30" y="10" width="74" height="13" rx="6" fill="#ffd23f"/>
  <rect x="46" y="28" width="42" height="34" rx="6" fill="#bfe8ff"/>
  <path d="M50 32h12l-14 22v-14z" fill="#fff" opacity=".6"/>
  <circle cx="160" cy="87" r="8" fill="#fff"/><circle cx="184" cy="87" r="8" fill="#fff"/>
  <circle cx="162" cy="88" r="4" fill="#26323a"/><circle cx="185" cy="88" r="4" fill="#26323a"/>
  <circle cx="163.5" cy="86.5" r="1.4" fill="#fff"/><circle cx="186.5" cy="86.5" r="1.4" fill="#fff"/>
  <path d="M163 108q10 8 20 0" stroke="#1e5e28" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  <circle cx="154" cy="102" r="4" fill="#ff8aa0" opacity=".6"/><circle cx="191" cy="102" r="4" fill="#ff8aa0" opacity=".6"/>
  <circle cx="70" cy="125" r="36" fill="#26282c"/>
  <circle cx="70" cy="125" r="31" fill="none" stroke="#3c3f45" stroke-width="5" stroke-dasharray="6 5"/>
  <circle cx="70" cy="125" r="17" fill="#ffd23f"/><circle cx="70" cy="125" r="6" fill="#d99c12"/>
  <circle cx="170" cy="138" r="21" fill="#26282c"/>
  <circle cx="170" cy="138" r="10" fill="#ffd23f"/><circle cx="170" cy="138" r="4" fill="#d99c12"/>`;

// The game's warm orange stage with its faint diamond pattern.
function stageBackground(w, h, id = 'bg') {
  return `
  <defs>
    <linearGradient id="${id}-fill" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#ffbe78"/><stop offset=".55" stop-color="#f79a55"/><stop offset="1" stop-color="#f08443"/>
    </linearGradient>
    <radialGradient id="${id}-glow" cx=".5" cy="0" r=".9">
      <stop offset="0" stop-color="#ffecc8" stop-opacity=".8"/><stop offset=".7" stop-color="#ffecc8" stop-opacity="0"/>
    </radialGradient>
    <pattern id="${id}-diamond" width="${w / 8}" height="${w / 8}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="${w / 8}" height="${w / 8}" fill="none" stroke="#fff" stroke-opacity=".13" stroke-width="${w / 170}"/>
    </pattern>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#${id}-fill)"/>
  <rect width="${w}" height="${h}" fill="url(#${id}-diamond)"/>
  <rect width="${w}" height="${h}" fill="url(#${id}-glow)"/>`;
}

/**
 * A cream postage stamp with scalloped edges, holding a little sky-and-field scene with Tilly.
 * Drawn in a 300x300 box centered on (150, 150); scale/translate it with a wrapping <g>.
 */
function stamp(id = 'stamp') {
  const holes = [];
  const r = 11;
  for (let i = 0; i <= 10; i += 1) {
    const p = 20 + i * 26;
    holes.push(`<circle cx="${p}" cy="20" r="${r}"/>`, `<circle cx="${p}" cy="280" r="${r}"/>`);
    holes.push(`<circle cx="20" cy="${p}" r="${r}"/>`, `<circle cx="280" cy="${p}" r="${r}"/>`);
  }
  return `
  <defs>
    <mask id="${id}-edge"><rect width="300" height="300" fill="#fff"/><g fill="#000">${holes.join('')}</g></mask>
    <linearGradient id="${id}-sky" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#6fb8ff"/><stop offset=".7" stop-color="#bfe3ff"/><stop offset="1" stop-color="#ffe7b8"/>
    </linearGradient>
    <linearGradient id="${id}-field" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#8fd14f"/><stop offset="1" stop-color="#4fa83a"/>
    </linearGradient>
    <clipPath id="${id}-window"><rect x="38" y="38" width="224" height="224" rx="10"/></clipPath>
  </defs>
  <g transform="translate(0 9)" opacity=".28"><rect x="20" y="20" width="260" height="260" fill="#6b2a05" mask="url(#${id}-edge)"/></g>
  <rect x="20" y="20" width="260" height="260" fill="#fffaf0" mask="url(#${id}-edge)"/>
  <g clip-path="url(#${id}-window)">
    <rect x="38" y="38" width="224" height="224" fill="url(#${id}-sky)"/>
    <circle cx="222" cy="78" r="24" fill="#fff3b0"/>
    <ellipse cx="88" cy="80" rx="30" ry="11" fill="#fff"/><ellipse cx="108" cy="72" rx="18" ry="12" fill="#fff"/>
    <path d="M38 190 Q110 160 170 182 T262 176 V262 H38Z" fill="#7cbf5a"/>
    <path d="M38 212 Q130 186 200 208 T262 204 V262 H38Z" fill="url(#${id}-field)"/>
    <g transform="translate(46 110) scale(0.95)">${TILLY}</g>
  </g>
  <rect x="38" y="38" width="224" height="224" rx="10" fill="none" stroke="#e5483d" stroke-width="5"/>`;
}

const svgDoc = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>\n`;

/* ---------- icons ---------- */

// Full-bleed square (Play Console icon and iOS touch icon; the store/OS applies its own rounding).
const iconFull = svgDoc(512, 512, `${stageBackground(512, 512)}
  <g transform="translate(256 262) rotate(-4) scale(1.42) translate(-150 -150)">${stamp()}</g>`);

// Browser icons get their own rounded corners.
const iconRounded = svgDoc(512, 512, `
  <clipPath id="round"><rect width="512" height="512" rx="112"/></clipPath>
  <g clip-path="url(#round)">${stageBackground(512, 512)}
    <g transform="translate(256 262) rotate(-4) scale(1.42) translate(-150 -150)">${stamp()}</g>
  </g>`);

// Circular legacy launcher icon for Android ic_launcher_round.png.
const iconCircle = svgDoc(512, 512, `
  <clipPath id="circle"><circle cx="256" cy="256" r="256"/></clipPath>
  <g clip-path="url(#circle)">${stageBackground(512, 512)}
    <g transform="translate(256 262) rotate(-4) scale(1.26) translate(-150 -150)">${stamp()}</g>
  </g>`);

// Android adaptive icon (432x432 at xxxhdpi). Only a centered 288px circle is guaranteed visible, so the
// stamp (260px body) is scaled until its rotated corners stay inside that circle.
const adaptiveForeground = svgDoc(432, 432, `
  <g transform="translate(216 218) rotate(-4) scale(0.72) translate(-150 -150)">${stamp()}</g>`);
const adaptiveBackground = svgDoc(432, 432, stageBackground(432, 432));

function splashSvg(w, h) {
  const minDim = Math.min(w, h);
  const portrait = h >= w;
  const stampScale = (minDim * (portrait ? 0.42 : 0.36)) / 300;
  const logoScale = (minDim * (portrait ? 0.62 : 0.50)) / 420;
  const stampCenterY = portrait ? h * 0.39 : h * 0.37;
  const logoTopY = portrait ? h * 0.56 : h * 0.56;
  return svgDoc(w, h, `${stageBackground(w, h, 'sp')}
    <g transform="translate(${w / 2} ${stampCenterY}) rotate(-4) scale(${stampScale.toFixed(4)}) translate(-150 -150)">${stamp('sp-stamp')}</g>
    ${logoArt(w / 2, logoTopY, logoScale, w, h)}`);
}

/* ---------- feature graphic ---------- */

async function photoData(file, w, h, pixelate = false) {
  let image = sharp(`public/postcards/${file}`).resize(w, h, { fit: 'cover', position: 'attention' });
  if (pixelate) {
    // Chunky, saturated tiles like the game's pixel boards.
    const small = await image.clone().modulate({ saturation: 1.6, brightness: 1.05 }).resize(TILE_COLS, Math.round((TILE_COLS * h) / w), { fit: 'fill', kernel: 'cubic' }).toBuffer();
    image = sharp(small).resize(w, h, { kernel: 'nearest', fit: 'fill' });
  }
  const buffer = await image.jpeg({ quality: 88 }).toBuffer();
  return `data:image/jpeg;base64,${buffer.toString('base64')}`;
}

// Public domain / CC0 / CC BY only (see branding/README.md for credits).
const TILE_COLS = 16;
const CARD_W = 256;
const CARD_H = 186;
const cards = [
  { file: 'lake-okoboji.jpg', x: 642, y: 172, angle: -9 },
  { file: 'state-fair.jpg', x: 862, y: 166, angle: 8 },
  { file: 'field-of-dreams.jpg', x: 752, y: 244, angle: -2, reveal: true },
];

async function postcardCard({ file, x, y, angle, reveal }) {
  const photo = await photoData(file, CARD_W, CARD_H);
  const pixels = reveal ? await photoData(file, CARD_W, CARD_H, true) : null;
  const pad = 12;
  const id = file.replace(/\W/g, '');
  const split = CARD_W * 0.42;
  return `
  <g transform="translate(${x} ${y}) rotate(${angle})">
    <rect x="${-CARD_W / 2 - pad + 4}" y="${-CARD_H / 2 - pad + 9}" width="${CARD_W + pad * 2}" height="${CARD_H + pad * 2 + 18}" rx="8" fill="#5a2a08" opacity=".28"/>
    <rect x="${-CARD_W / 2 - pad}" y="${-CARD_H / 2 - pad}" width="${CARD_W + pad * 2}" height="${CARD_H + pad * 2 + 18}" rx="8" fill="#fffaf0"/>
    <image x="${-CARD_W / 2}" y="${-CARD_H / 2}" width="${CARD_W}" height="${CARD_H}" href="${photo}"/>
    ${
      pixels
        ? `<clipPath id="half-${id}"><rect x="${-CARD_W / 2}" y="${-CARD_H / 2}" width="${split}" height="${CARD_H}"/></clipPath>
    <g clip-path="url(#half-${id})">
      <image x="${-CARD_W / 2}" y="${-CARD_H / 2}" width="${CARD_W}" height="${CARD_H}" href="${pixels}" preserveAspectRatio="none"/>
      <g stroke="#3b243e" stroke-opacity=".22" stroke-width="1">
        ${Array.from({ length: TILE_COLS }, (_, i) => `<path d="M${-CARD_W / 2 + (i * CARD_W) / TILE_COLS} ${-CARD_H / 2}V${CARD_H / 2}"/>`).join('')}
        ${Array.from({ length: Math.ceil((TILE_COLS * CARD_H) / CARD_W) }, (_, i) => `<path d="M${-CARD_W / 2} ${-CARD_H / 2 + (i * CARD_W) / TILE_COLS}H${CARD_W / 2}"/>`).join('')}
      </g>
    </g>
    <path d="M${-CARD_W / 2 + split} ${-CARD_H / 2}V${CARD_H / 2}" stroke="#fffaf0" stroke-width="4" stroke-dasharray="10 7"/>`
        : ''
    }
  </g>`;
}

function logoArt(cx, top, scale, canvasW = 1024, canvasH = 500) {
  const word = textPath(bold, 'Postcards', { x: cx, y: top + 92 * scale, size: 104 * scale, maxWidth: 410 * scale });
  // "from the MIDWEST" laid out as one centered line inside the wider postage ribbon.
  const fromSize = 27 * scale;
  const regionSize = 39 * scale;
  const fromText = 'from the';
  const regionText = 'MIDWEST';
  const fromW = semi.getAdvanceWidth(fromText, fromSize) + 1.5 * scale * (fromText.length - 1);
  const gap = 11 * scale;
  const regionW = bold.getAdvanceWidth(regionText, regionSize) + 2.5 * scale * (regionText.length - 1);
  const start = cx - (fromW + gap + regionW) / 2;
  const from = textPath(semi, fromText, { x: start, y: top + 160 * scale, size: fromSize, anchor: 'start', letterSpacing: 1.5 * scale });
  const region = textPath(bold, regionText, { x: start + fromW + gap, y: top + 162 * scale, size: regionSize, anchor: 'start', letterSpacing: 2.5 * scale });
  const rw = 392 * scale;
  const rh = 78 * scale;
  const rx = cx - rw / 2;
  const ry = top + 112 * scale;
  const holes = Array.from({ length: 18 }, (_, i) => {
    const hx = rx + 12 * scale + i * ((rw - 24 * scale) / 17);
    return `<circle cx="${hx}" cy="${ry}" r="${6 * scale}"/><circle cx="${hx}" cy="${ry + rh}" r="${6 * scale}"/>`;
  }).join('');
  return `
  <defs>
    <linearGradient id="gold" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#fff3a6"/><stop offset=".45" stop-color="#ffd23f"/><stop offset="1" stop-color="#f6962d"/>
    </linearGradient>
    <mask id="ribbon-perf"><rect width="${canvasW}" height="${canvasH}" fill="#fff"/><g fill="#000">${holes}</g></mask>
  </defs>
  <g transform="rotate(-3 ${cx} ${ry + rh / 2})">
    <g mask="url(#ribbon-perf)">
      <rect x="${rx}" y="${ry + 8 * scale}" width="${rw}" height="${rh}" rx="6" fill="#a72a22"/>
      <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="6" fill="#e5483d"/>
    </g>
    <rect x="${rx + 10 * scale}" y="${ry + 10 * scale}" width="${rw - 20 * scale}" height="${rh - 20 * scale}" rx="4" fill="none" stroke="#fffaf0" stroke-width="${3 * scale}" stroke-dasharray="${7 * scale} ${5 * scale}" opacity=".75"/>
    <path d="${from}${region}" fill="#fffaf0"/>
  </g>
  <path d="${word}" transform="translate(0 ${10 * scale})" fill="#7a3510" stroke="#7a3510" stroke-width="${22 * scale}" stroke-linejoin="round"/>
  <path d="${word}" fill="#fffaf0" stroke="#fffaf0" stroke-width="${22 * scale}" stroke-linejoin="round"/>
  <path d="${word}" fill="url(#gold)" stroke="#b65215" stroke-width="${5 * scale}" stroke-linejoin="round" paint-order="stroke"/>`;
}

async function featureGraphic() {
  const cardArt = (await Promise.all(cards.map(postcardCard))).join('');
  const tagline = textPath(semi, 'A cozy tractor puzzle road trip', { x: 262, y: 394, size: 32, maxWidth: 400 });
  const tagline2 = textPath(bold, 'Starting in Iowa — Chapter 1!', { x: 262, y: 434, size: 30, maxWidth: 400 });
  return svgDoc(1024, 500, `
  <defs>
    <linearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#5aa8f5"/><stop offset=".6" stop-color="#bfe3ff"/><stop offset="1" stop-color="#ffe7b8"/>
    </linearGradient>
    <linearGradient id="field" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#8fd14f"/><stop offset="1" stop-color="#4fa83a"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="500" fill="url(#sky)"/>
  <circle cx="560" cy="70" r="46" fill="#fff3b0" opacity=".9"/>
  <g fill="#fff" opacity=".95">
    <ellipse cx="110" cy="64" rx="60" ry="20"/><ellipse cx="150" cy="52" rx="36" ry="22"/>
    <ellipse cx="470" cy="150" rx="46" ry="15"/><ellipse cx="498" cy="140" rx="26" ry="16"/>
  </g>
  <path d="M0 330 Q160 280 330 318 T680 300 T1024 310 V500 H0Z" fill="#7cbf5a"/>
  <path d="M0 360 Q200 320 420 352 T1024 346 V500 H0Z" fill="url(#field)"/>
  <g stroke="#3e8f2e" stroke-width="5" stroke-linecap="round" opacity=".45">
    ${Array.from({ length: 14 }, (_, i) => `<path d="M${-80 + i * 90} 500 L${380 + i * 22} 360"/>`).join('')}
  </g>
  <rect x="44" y="362" width="436" height="94" rx="22" fill="#5a2a08" opacity=".38"/>
  <path d="${tagline}${tagline2}" fill="#fffaf0"/>
  ${logoArt(262, 48, 1)}
  ${cardArt}
  <g transform="translate(548 318) scale(0.8)">${TILLY}</g>`);
}

/* ---------- write everything ---------- */

await mkdir('branding/android', { recursive: true });
const png = (svg, size, out) => sharp(Buffer.from(svg)).resize(size, size).png().toFile(out);

await writeFile('branding/icon.svg', iconFull);
await writeFile('public/favicon.svg', iconRounded);
await png(iconFull, 512, 'branding/play-icon-512.png');
await png(iconFull, 180, 'public/apple-touch-icon.png');
await png(iconRounded, 32, 'public/favicon-32.png');
await png(iconRounded, 192, 'public/icon-192.png');
await png(iconRounded, 512, 'public/icon-512.png');
await png(adaptiveForeground, 432, 'branding/android/ic_launcher_foreground.png');
await png(adaptiveBackground, 432, 'branding/android/ic_launcher_background.png');

const feature = await featureGraphic();
await writeFile('branding/feature-graphic.svg', feature);
await sharp(Buffer.from(feature)).resize(1024, 500).flatten({ background: '#ffffff' }).png().toFile('branding/feature-graphic.png');

// Populate Capacitor Android launcher icons (adaptive + legacy + round) and splash screens across all densities.
const ANDROID_RES = 'android/app/src/main/res';
const MIPMAP_DENSITIES = [
  { dir: 'mipmap-mdpi', legacy: 48, adaptive: 108 },
  { dir: 'mipmap-hdpi', legacy: 72, adaptive: 162 },
  { dir: 'mipmap-xhdpi', legacy: 96, adaptive: 216 },
  { dir: 'mipmap-xxhdpi', legacy: 144, adaptive: 324 },
  { dir: 'mipmap-xxxhdpi', legacy: 192, adaptive: 432 },
];
for (const { dir, legacy, adaptive } of MIPMAP_DENSITIES) {
  const target = `${ANDROID_RES}/${dir}`;
  await mkdir(target, { recursive: true });
  await png(iconRounded, legacy, `${target}/ic_launcher.png`);
  await png(iconCircle, legacy, `${target}/ic_launcher_round.png`);
  await png(adaptiveForeground, adaptive, `${target}/ic_launcher_foreground.png`);
  await png(adaptiveBackground, adaptive, `${target}/ic_launcher_background.png`);
}

const SPLASH_TARGETS = [
  { dir: 'drawable', w: 480, h: 320 },
  { dir: 'drawable-port-mdpi', w: 320, h: 480 },
  { dir: 'drawable-port-hdpi', w: 480, h: 800 },
  { dir: 'drawable-port-xhdpi', w: 720, h: 1280 },
  { dir: 'drawable-port-xxhdpi', w: 960, h: 1600 },
  { dir: 'drawable-port-xxxhdpi', w: 1280, h: 1920 },
  { dir: 'drawable-land-mdpi', w: 480, h: 320 },
  { dir: 'drawable-land-hdpi', w: 800, h: 480 },
  { dir: 'drawable-land-xhdpi', w: 1280, h: 720 },
  { dir: 'drawable-land-xxhdpi', w: 1600, h: 960 },
  { dir: 'drawable-land-xxxhdpi', w: 1920, h: 1280 },
];
for (const { dir, w, h } of SPLASH_TARGETS) {
  const target = `${ANDROID_RES}/${dir}`;
  await mkdir(target, { recursive: true });
  await sharp(Buffer.from(splashSvg(w, h))).resize(w, h).flatten({ background: '#f79a55' }).png().toFile(`${target}/splash.png`);
}

// Populate Capacitor iOS AppIcon (1024x1024 opaque RGB — Apple rejects alpha channels) and Splash imageset.
await sharp(Buffer.from(iconFull)).resize(1024, 1024).flatten({ background: '#f79a55' }).png().toFile('branding/ios-icon-1024.png');
const IOS_APPICON = 'ios/App/App/Assets.xcassets/AppIcon.appiconset';
const IOS_SPLASH = 'ios/App/App/Assets.xcassets/Splash.imageset';
await mkdir(IOS_APPICON, { recursive: true });
await mkdir(IOS_SPLASH, { recursive: true });
await sharp(Buffer.from(iconFull)).resize(1024, 1024).flatten({ background: '#f79a55' }).png().toFile(`${IOS_APPICON}/AppIcon-512@2x.png`);
const iosSplashBuf = await sharp(Buffer.from(splashSvg(2732, 2732)))
  .resize(2732, 2732)
  .flatten({ background: '#f79a55' })
  .png()
  .toBuffer();
await writeFile(`${IOS_SPLASH}/splash-2732x2732.png`, iosSplashBuf);
await writeFile(`${IOS_SPLASH}/splash-2732x2732-1.png`, iosSplashBuf);
await writeFile(`${IOS_SPLASH}/splash-2732x2732-2.png`, iosSplashBuf);

console.log('Brand art written to public/, branding/, android/app/src/main/res/, and ios/App/App/Assets.xcassets/.');
