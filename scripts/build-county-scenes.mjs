// Builds src/art/county-scenes.json: full-canvas 20x20, 22x22, 24x24, 28x28, and 32x32 pixel-art scenes
// for Iowa's 100 county-specific campaign stops.
//
// Design rule:
// - ZERO sparse cut-outs: every board is 100% filled with rich Midwest sky, horizon, terrain/water,
//   and the county landmark (400 tiles on 20x20 up to 784 on 28x28 and 1,024 on 32x32).
// - Difficulty & detail scale progressively across the road trip:
//   20x20 Easy/early-Normal -> 22x22/24x24 mid-campaign -> 28x28 Hard architectural showpieces -> 32x32 County Finales.
import { writeFile, mkdir } from 'node:fs/promises';

// 24x24 coordinate space [0..24, 0..24]
const rect = (x0, y0, x1, y1) => (u, v) => u >= x0 && u < x1 && v >= y0 && v < y1;
const ellipse = (cx, cy, rx, ry = rx) => (u, v) => ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 <= 1;
const ring = (cx, cy, r0, r1) => (u, v) => {
  const d = Math.hypot(u - cx, v - cy);
  return d >= r0 && d <= r1;
};
const poly = (pts) => (u, v) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const line = (x0, y0, x1, y1, w = 1.6) => (u, v) => {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((u - x0) * dx + (v - y0) * dy) / len2));
  return Math.hypot(u - (x0 + t * dx), v - (y0 + t * dy)) <= w / 2;
};
const any = (...shapes) => (u, v) => shapes.some((s) => s(u, v));
const both = (a, b) => (u, v) => a(u, v) && b(u, v);
const wave = (yBase, amp = 1.1, freq = 0.45, phase = 0) => (u, v) =>
  v >= yBase + Math.sin(u * freq + phase) * amp;

/* ---------- Reusable Backdrop & Landmark Archetypes (parameterized per county stop) ---------- */

const SKY_PALETTES = {
  morning: { s: '#89d4fa', c: '#fff9eb', g: '#66c24a', G: '#2f8a44' },
  sunset: { s: '#ffb36b', c: '#ffe66d', g: '#4da34b', G: '#256b37' },
  autumn: { s: '#92dafc', c: '#fff7e2', g: '#7bc043', G: '#d96b27' },
  twilight: { s: '#355c9c', c: '#ffd15c', g: '#3b8c52', G: '#1e5238' },
  prairie: { s: '#7ecdf7', c: '#ffe047', g: '#82cc45', G: '#3b9442' },
  river: { s: '#8fd9fb', c: '#ffffff', g: '#65bf49', G: '#2e7abf' },
  glacial: { s: '#7bcaf7', c: '#ffffff', g: '#3185d6', G: '#1b5699' },
  winter: { s: '#5c84c4', c: '#ffffff', g: '#dcebfa', G: '#9dbce0' },
  harvest: { s: '#95dbfa', c: '#ffd54a', g: '#e0b44c', G: '#9c6c28' },
};

function skyBackdrop(pal, style = 'hills') {
  const layers = [];
  // Sun or clouds touching upper corners/edges so Easy boards have multiple perimeter colors
  if (style === 'sunset') {
    layers.push([ellipse(18, 6, 4.4, 4.4), 'c']);
    layers.push([wave(15.2, 1.3, 0.35, 0.5), 'g']);
    layers.push([wave(19.2, 1.0, 0.5, 2.1), 'G']);
  } else if (style === 'river' || style === 'lake') {
    layers.push([ellipse(5, 4.2, 3.6, 1.8), 'c']);
    layers.push([ellipse(19.5, 3.5, 3.2, 2.2), 'c']);
    layers.push([wave(13.8, 1.1, 0.32, 0.4), 'g']);
    layers.push([rect(0, 16.5, 24, 24), 'G']);
  } else if (style === 'bluffs') {
    layers.push([ellipse(19.5, 4.5, 3.2, 3.2), 'c']);
    layers.push([poly([[0, 16], [0, 9.5], [7.5, 12.5], [15, 10], [24, 8.5], [24, 17]]), 'G']);
    layers.push([rect(0, 16.5, 24, 24), 'g']);
  } else {
    layers.push([ellipse(4.5, 4.2, 3.5, 1.9), 'c']);
    layers.push([ellipse(20, 4.2, 2.8, 2.8), 'c']);
    layers.push([wave(14.8, 1.4, 0.3, 0.8), 'g']);
    layers.push([wave(19.0, 1.1, 0.45, 2.4), 'G']);
  }
  return layers;
}

// 25 Rich Distinct Landmark Motif Builders (in 24x24 space)
const MOTIFS = {
  coveredBridge: ({ wall = '#d64238', roof = '#5c6472', trim = '#ffffff', water = '#337fd6' }) => ({
    extraLegend: { r: wall, k: roof, w: trim, b: water },
    subject: 'rkw',
    backdrop: 'river',
    layers: [
      [rect(0, 17, 24, 24), 'b'],
      [poly([[2, 10.5], [4.5, 7], [19.5, 7], [22, 10.5]]), 'k'],
      [rect(3, 10.5, 21, 16.2), 'r'],
      [rect(3, 10.5, 4.3, 16.2), 'w'],
      [rect(19.7, 10.5, 21, 16.2), 'w'],
      [rect(6.5, 12, 9.2, 14.2), 'k'],
      [rect(10.6, 12, 13.4, 14.2), 'k'],
      [rect(14.8, 12, 17.5, 14.2), 'k'],
      [rect(4.8, 15.8, 7, 18.8), 'k'],
      [rect(17, 15.8, 19.2, 18.8), 'k'],
    ],
  }),

  orchardTree: ({ fruit = '#d92632', trunk = '#7a4b28', basket = '#d99b43' }) => ({
    extraLegend: { r: fruit, b: trunk, y: basket },
    subject: 'rby',
    backdrop: 'hills',
    layers: [
      [rect(10.2, 12, 13.8, 20), 'b'],
      [any(ellipse(12, 8.2, 6.8, 5.4), ellipse(7.5, 10, 4.2, 3.6), ellipse(16.5, 10, 4.2, 3.6)), 'G'],
      [any(ellipse(8.2, 7.6, 1.3), ellipse(12.2, 6.2, 1.3), ellipse(15.6, 8.2, 1.3), ellipse(10, 10.8, 1.3), ellipse(14.5, 11.2, 1.3)), 'r'],
      [poly([[15.2, 17.2], [21.2, 17.2], [20.2, 21.5], [16.2, 21.5]]), 'y'],
      [any(ellipse(17, 16.8, 1.2), ellipse(19.2, 16.8, 1.2)), 'r'],
    ],
  }),

  courthouseDome: ({ stone = '#e8dcc4', dome = '#6e8299', gold = '#ffd23f', roof = '#b5483a' }, size = 20) => ({
    extraLegend: { m: stone, d: dome, y: gold, r: roof },
    subject: 'mdyr',
    backdrop: 'hills',
    layers: [
      [rect(4, 11.5, 20, 20), 'm'],
      [poly([[3.2, 11.8], [12, 8.6], [20.8, 11.8]]), 'r'],
      [rect(9.2, 5.8, 14.8, 9.6), 'm'],
      [both(ellipse(12, 6, 3.2, 3.2), (u, v) => v <= 6.2), 'd'],
      [ellipse(12, 2.4, 0.9, 1.1), 'y'],
      [rect(5.6, 13.2, 8.0, 17.6), 'd'],
      [rect(10.8, 14.2, 13.2, 20), 'r'],
      [rect(16.0, 13.2, 18.4, 17.6), 'd'],
      ...(size >= 24
        ? [
            [any(rect(10.2, 6.4, 11.0, 8.8), rect(13.0, 6.4, 13.8, 8.8)), 'd'],
            [any(rect(8.8, 12.6, 9.6, 19.6), rect(14.4, 12.6, 15.2, 19.6)), 'y'],
            [ellipse(12, 10.4, 0.9, 0.9), 'y'],
          ]
        : []),
    ],
  }),

  gabledHouse: ({ wall = '#f7f3e8', roof = '#4f5663', accent = '#c93b32', porch = '#d4b483' }) => ({
    extraLegend: { w: wall, k: roof, r: accent, p: porch },
    subject: 'wkrp',
    backdrop: 'hills',
    layers: [
      [rect(4.5, 11, 19.5, 19.8), 'w'],
      [poly([[3.5, 11.5], [12, 4.5], [20.5, 11.5]]), 'k'],
      [rect(4.2, 14.8, 19.8, 15.8), 'p'],
      [rect(10.4, 15.6, 13.6, 19.8), 'r'],
      [poly([[10.5, 8.2], [12, 6.4], [13.5, 8.2], [13.5, 10.6], [10.5, 10.6]]), 'r'],
      [rect(6.2, 12, 8.4, 14.4), 'k'],
      [rect(15.6, 12, 17.8, 14.4), 'k'],
    ],
  }),

  quiltStar: ({ cream = '#fff7e6', crimson = '#d93b3b', navy = '#2b59b5', gold = '#ffca3a' }) => ({
    extraLegend: { w: cream, r: crimson, n: navy, y: gold },
    subject: 'wrny',
    backdrop: 'hills',
    layers: [
      [rect(4.2, 4.2, 19.8, 19.8), 'w'],
      [poly([[12, 5], [15, 9.5], [12, 12], [9, 9.5]]), 'r'],
      [poly([[12, 19], [15, 14.5], [12, 12], [9, 14.5]]), 'r'],
      [poly([[5, 12], [9.5, 9], [12, 12], [9.5, 15]]), 'n'],
      [poly([[19, 12], [14.5, 9], [12, 12], [14.5, 15]]), 'n'],
      [poly([[6.5, 6.5], [10.5, 7.8], [12, 12], [7.8, 10.5]]), 'y'],
      [poly([[17.5, 6.5], [13.5, 7.8], [12, 12], [16.2, 10.5]]), 'y'],
      [poly([[6.5, 17.5], [10.5, 16.2], [12, 12], [7.8, 13.5]]), 'y'],
      [poly([[17.5, 17.5], [13.5, 16.2], [12, 12], [16.2, 13.5]]), 'y'],
    ],
  }),

  castleTower: ({ stone = '#d8ccb4', shade = '#9e8f73', banner = '#d63e34' }) => ({
    extraLegend: { m: stone, k: shade, r: banner },
    subject: 'mkr',
    backdrop: 'bluffs',
    layers: [
      [poly([[7.2, 20.5], [8.4, 6.8], [15.6, 6.8], [16.8, 20.5]]), 'm'],
      [rect(13.2, 6.8, 15.8, 20.5), 'k'],
      [rect(7.2, 4.8, 9.2, 7.2), 'm'],
      [rect(11, 4.8, 13, 7.2), 'm'],
      [rect(14.8, 4.8, 16.8, 7.2), 'k'],
      [rect(10.6, 15.2, 13.4, 20.5), 'k'],
      [rect(10.8, 9.6, 13.2, 12.2), 'k'],
      [poly([[12, 1.8], [16.8, 3.2], [12, 4.6]]), 'r'],
    ],
  }),

  stoneArchTunnel: ({ cliff = '#d9b982', arch = '#7d6b52', road = '#545b66', splash = '#4fa8f5' }) => ({
    extraLegend: { m: cliff, k: arch, a: road, b: splash },
    subject: 'mkab',
    backdrop: 'bluffs',
    layers: [
      [poly([[2, 20], [4.5, 5.5], [19.5, 5.5], [22, 20]]), 'm'],
      [both(ellipse(12, 17.5, 6.2, 7.2), (u, v) => v <= 20), 'k'],
      [both(ellipse(12, 18.2, 4.4, 5.4), (u, v) => v <= 20), 'a'],
      [rect(0, 20, 24, 24), 'b'],
    ],
  }),

  lakeLodgeKayak: ({ stone = '#c99b68', roof = '#6b3e26', boat = '#e8453c', water = '#2d76c4' }) => ({
    extraLegend: { m: stone, k: roof, r: boat, b: water },
    subject: 'mkr',
    backdrop: 'sunset',
    layers: [
      [rect(0, 15.5, 24, 24), 'b'],
      [rect(4, 10.5, 15.5, 15.5), 'm'],
      [poly([[2.8, 11], [9.8, 6.8], [16.8, 11]]), 'k'],
      [poly([[7.5, 19.6], [12.5, 18.2], [19.5, 19.6], [14.5, 21.2]]), 'r'],
    ],
  }),

  mapleChapel: ({ brick = '#b83d32', maple = '#e85d1a', gold = '#ffba26', spire = '#f5efe2' }) => ({
    extraLegend: { r: brick, o: maple, y: gold, w: spire },
    subject: 'royw',
    backdrop: 'hills',
    layers: [
      [ellipse(5.2, 12.2, 4.2, 4.6), 'o'],
      [ellipse(18.8, 12.0, 4.2, 4.6), 'y'],
      [rect(8.2, 11.2, 15.8, 19.5), 'r'],
      [poly([[7.5, 11.5], [12, 7.8], [16.5, 11.5]]), 'w'],
      [poly([[10.8, 8], [12, 2.2], [13.2, 8]]), 'w'],
      [rect(10.8, 14.8, 13.2, 19.5), 'w'],
    ],
  }),

  gardenGazebo: ({ roof = '#3e6b89', white = '#ffffff', bloom1 = '#e84a7f', bloom2 = '#ffca3a' }) => ({
    extraLegend: { d: roof, w: white, p: bloom1, y: bloom2 },
    subject: 'dwpy',
    backdrop: 'hills',
    layers: [
      [poly([[5.5, 9.5], [12, 4.8], [18.5, 9.5]]), 'd'],
      [rect(6.8, 9.5, 8.2, 16.5), 'w'],
      [rect(15.8, 9.5, 17.2, 16.5), 'w'],
      [rect(5.8, 14.2, 18.2, 16.8), 'w'],
      [any(ellipse(5, 19.5, 3.2, 1.8), ellipse(12, 20, 3.5, 1.8), ellipse(19, 19.5, 3.2, 1.8)), 'p'],
      [any(ellipse(8.5, 21.2, 2.6, 1.4), ellipse(15.5, 21.2, 2.6, 1.4)), 'y'],
    ],
  }),

  railTrailBike: ({ deck = '#8c5a32', bike = '#e5383b', wheel = '#242933', water = '#3584d6' }) => ({
    extraLegend: { b: deck, r: bike, k: wheel, w: water },
    subject: 'brk',
    backdrop: 'river',
    layers: [
      [rect(0, 17.5, 24, 24), 'w'],
      [rect(0, 14.2, 24, 16.4), 'b'],
      [rect(3, 16.2, 4.8, 21), 'b'],
      [rect(11, 16.2, 12.8, 21), 'b'],
      [rect(19, 16.2, 20.8, 21), 'b'],
      [ring(8.2, 11.4, 1.4, 2.6), 'k'],
      [ring(15.8, 11.4, 1.4, 2.6), 'k'],
      [line(8.2, 11.4, 11.5, 7.6, 1.4), 'r'],
      [line(11.5, 7.6, 15.2, 7.6, 1.4), 'r'],
      [line(15.2, 7.6, 15.8, 11.4, 1.4), 'r'],
      [line(8.2, 11.4, 12.4, 11.4, 1.4), 'r'],
    ],
  }),

  prairieButterfly: ({ wing = '#f28222', rim = '#22252b', bloom = '#c452b4', pond = '#3c96e0' }) => ({
    extraLegend: { o: wing, k: rim, p: bloom, b: pond },
    subject: 'okp',
    backdrop: 'river',
    layers: [
      [ellipse(12, 20.5, 9.5, 3.2), 'b'],
      [any(ellipse(4.5, 17.5, 1.6, 2.4), ellipse(19.5, 17.5, 1.6, 2.4)), 'p'],
      [any(ellipse(8, 8.2, 4.6, 3.8), ellipse(16, 8.2, 4.6, 3.8), ellipse(9, 13.2, 3.4, 3.1), ellipse(15, 13.2, 3.4, 3.1)), 'k'],
      [any(ellipse(8, 8.2, 3.2, 2.5), ellipse(16, 8.2, 3.2, 2.5), ellipse(9, 13.2, 2.1, 1.9), ellipse(15, 13.2, 2.1, 1.9)), 'o'],
      [rect(11.2, 5.2, 12.8, 15.6), 'k'],
    ],
  }),

  vineyardHills: ({ grape = '#6e2ea8', vine = '#2e7d32', post = '#8d5a34', barn = '#c93b32' }) => ({
    extraLegend: { p: grape, v: vine, b: post, r: barn },
    subject: 'pvbr',
    backdrop: 'sunset',
    layers: [
      [rect(14.5, 8.5, 20.5, 13.5), 'r'],
      [poly([[13.8, 9], [17.5, 6.2], [21.2, 9]]), 'b'],
      [line(2, 15.5, 22, 14.5, 2.2), 'v'],
      [line(2, 19.5, 22, 18.5, 2.4), 'v'],
      [any(ellipse(6, 16.2, 1.5, 1.8), ellipse(12, 15.8, 1.5, 1.8), ellipse(18, 15.4, 1.5, 1.8), ellipse(9, 20.2, 1.6, 1.9), ellipse(15.5, 19.8, 1.6, 1.9)), 'p'],
    ],
  }),

  countryChurch: ({ wall = '#f7f4eb', roof = '#42526b', door = '#b53a32', stained = '#ffbf36' }) => ({
    extraLegend: { w: wall, k: roof, r: door, y: stained },
    subject: 'wkry',
    backdrop: 'hills',
    layers: [
      [rect(6.5, 11.5, 17.5, 20.2), 'w'],
      [poly([[5.5, 12], [12, 7.5], [18.5, 12]]), 'k'],
      [rect(10.2, 5.5, 13.8, 10.5), 'w'],
      [poly([[9.8, 5.8], [12, 1.2], [14.2, 5.8]]), 'k'],
      [rect(10.8, 15.5, 13.2, 20.2), 'r'],
      [ellipse(12, 11.8, 1.6, 1.6), 'y'],
    ],
  }),

  operaStage: ({ curtain = '#b82535', gold = '#ffd23f', stage = '#7a4726', arch = '#f5ead4' }) => ({
    extraLegend: { r: curtain, y: gold, b: stage, w: arch },
    subject: 'rybw',
    backdrop: 'hills',
    layers: [
      [rect(3.5, 5.5, 20.5, 19.5), 'w'],
      [rect(5, 7, 19, 17.5), 'r'],
      [ellipse(12, 13.5, 4.8, 4.8), 'y'],
      [rect(5, 7, 7.6, 17.5), 'r'],
      [rect(16.4, 7, 19, 17.5), 'r'],
      [rect(3.5, 17.2, 20.5, 20.5), 'b'],
    ],
  }),

  dutchCanal: ({ brick = '#c94a38', step = '#f5efe2', canal = '#2f7fd4', tulip = '#ffd23f' }) => ({
    extraLegend: { r: brick, w: step, b: canal, y: tulip },
    subject: 'rwy',
    backdrop: 'river',
    layers: [
      [rect(0, 17.2, 24, 24), 'b'],
      [rect(3.5, 9.5, 11.2, 17.2), 'r'],
      [poly([[3.5, 9.5], [7.3, 5.2], [11.2, 9.5]]), 'r'],
      [rect(12.2, 8.5, 20.5, 17.2), 'w'],
      [poly([[12.2, 8.5], [16.3, 4.2], [20.5, 8.5]]), 'r'],
      [rect(5.8, 11.5, 8.8, 14.5), 'w'],
      [rect(14.8, 11.2, 17.8, 14.5), 'r'],
      [rect(2, 16, 22, 17.4), 'y'],
    ],
  }),

  windmillTulips: ({ mill = '#9c6239', sails = '#ffffff', red = '#e5383b', gold = '#ffd23f' }) => ({
    extraLegend: { b: mill, w: sails, r: red, y: gold },
    subject: 'bwry',
    backdrop: 'hills',
    layers: [
      [rect(0, 18.2, 24, 21), 'r'],
      [rect(0, 21, 24, 24), 'y'],
      [poly([[8.2, 18.2], [9.8, 7.5], [14.2, 7.5], [15.8, 18.2]]), 'b'],
      [poly([[9.2, 7.8], [12, 4.8], [14.8, 7.8]]), 'r'],
      [line(12, 7.5, 4.2, 1.5, 1.8), 'w'],
      [line(12, 7.5, 19.8, 1.5, 1.8), 'w'],
      [line(12, 7.5, 4.5, 14.2, 1.8), 'w'],
      [line(12, 7.5, 19.5, 14.2, 1.8), 'w'],
    ],
  }),

  archSpanBridge: ({ steel = '#d94136', deck = '#f2ede4', water = '#2b73c4', pier = '#6c7582' }, size = 20) => ({
    extraLegend: { r: steel, w: deck, b: water, k: pier },
    subject: 'rwk',
    backdrop: 'river',
    layers: [
      [rect(0, 16.8, 24, 24), 'b'],
      [both(ring(12, 16.5, 7.0, 9.0), (u, v) => v <= 15.2), 'r'],
      ...(size >= 24
        ? [
            [any(
              rect(7.6, 10.6, 8.4, 14.4),
              rect(10.4, 8.8, 11.2, 14.4),
              rect(12.8, 8.8, 13.6, 14.4),
              rect(15.6, 10.6, 16.4, 14.4),
            ), 'w'],
            [any(rect(7.0, 19.2, 12.2, 20.0), rect(13.8, 21.4, 19.2, 22.2)), 'w'],
          ]
        : []),
      [rect(1.8, 14.2, 22.2, 15.8), 'w'],
      [rect(4.2, 14.5, 6.2, 20.5), 'k'],
      [rect(17.8, 14.5, 19.8, 20.5), 'k'],
    ],
  }),

  sprintCar: ({ wing = '#e5383b', body = '#ffd23f', tire = '#232730', dirt = '#7a5230' }) => ({
    extraLegend: { r: wing, y: body, k: tire, d: dirt },
    subject: 'ryk',
    backdrop: 'sunset',
    layers: [
      [rect(0, 16.5, 24, 24), 'd'],
      [poly([[4.5, 5.5], [18.5, 4.2], [19.5, 8.2], [5.5, 9.2]]), 'r'],
      [rect(8.5, 8.5, 10, 12.5), 'k'],
      [rect(15, 8.2, 16.5, 12.5), 'k'],
      [poly([[5, 13.5], [11, 10.8], [19.5, 12.2], [19.5, 15.8], [5, 15.8]]), 'y'],
      [ellipse(7.5, 16, 3.1, 3.1), 'k'],
      [ellipse(17.2, 16.4, 2.4, 2.4), 'k'],
    ],
  }),

  pelicanDam: ({ dam = '#b8c2cc', water = '#2b78c9', bird = '#ffffff', beak = '#ff922b' }) => ({
    extraLegend: { m: dam, b: water, w: bird, o: beak },
    subject: 'mwo',
    backdrop: 'river',
    layers: [
      [rect(0, 14.5, 24, 24), 'b'],
      [rect(1.8, 10.5, 22.2, 14.8), 'm'],
      [ellipse(8.5, 18.2, 3.4, 2.1), 'w'],
      [ellipse(11, 16, 1.6, 1.6), 'w'],
      [poly([[12.2, 15.6], [15.5, 16.4], [12.2, 17.4]]), 'o'],
      [ellipse(17.5, 19.2, 2.8, 1.8), 'w'],
    ],
  }),

  retroDiner: ({ brick = '#b84234', awning = '#2f7a4c', cream = '#fff5dc', sign = '#ffca3a' }) => ({
    extraLegend: { r: brick, v: awning, w: cream, y: sign },
    subject: 'rvwy',
    backdrop: 'hills',
    layers: [
      [rect(3.5, 6.5, 20.5, 20.5), 'r'],
      [poly([[2.8, 12.5], [4.2, 9.8], [19.8, 9.8], [21.2, 12.5]]), 'v'],
      [rect(5.5, 13.2, 14.5, 17.5), 'w'],
      [rect(15.8, 13.2, 18.8, 20.5), 'w'],
      [rect(6.5, 7.2, 17.5, 9.2), 'y'],
    ],
  }),

  biplaneSky: ({ wing = '#ffd23f', fuselage = '#d93832', prop = '#323842' }) => ({
    extraLegend: { y: wing, r: fuselage, k: prop },
    subject: 'yrk',
    backdrop: 'hills',
    layers: [
      [rect(3.5, 7.2, 20.5, 9.2), 'y'],
      [rect(5, 12.2, 19, 14), 'y'],
      [rect(7, 9, 8.2, 12.5), 'k'],
      [rect(15.8, 9, 17, 12.5), 'k'],
      [ellipse(12, 10.8, 4.2, 2.6), 'r'],
      [ellipse(12, 10.8, 1.2, 3.8), 'k'],
    ],
  }),

  arcadeCabinet: ({ cab = '#2b2d42', neon = '#ff3d7f', screen = '#39d2f7', gold = '#ffd23f' }) => ({
    extraLegend: { k: cab, p: neon, b: screen, y: gold },
    subject: 'kpby',
    backdrop: 'hills',
    layers: [
      [poly([[6.5, 3.8], [17.5, 3.8], [18.5, 21.5], [5.5, 21.5]]), 'k'],
      [rect(7.5, 4.8, 16.5, 7.2), 'y'],
      [rect(8, 8, 16, 13.5), 'b'],
      [rect(6.8, 13.8, 17.2, 15.6), 'p'],
      [ellipse(12, 10.8, 1.8, 1.8), 'y'],
    ],
  }),

  sculptureArch: ({ art = '#ffffff', red = '#e5383b', plinth = '#4f5866' }) => ({
    extraLegend: { w: art, r: red, k: plinth },
    subject: 'wrk',
    backdrop: 'hills',
    layers: [
      [ring(12, 11.5, 3.2, 6.4), 'w'],
      [ellipse(16.5, 8.2, 2.2, 2.2), 'r'],
      [rect(6.5, 17.5, 17.5, 20.2), 'k'],
    ],
  }),

  geodesicDome: ({ glass = '#b8ecff', frame = '#ffffff', palm = '#2b8a44', brick = '#c4553a' }) => ({
    extraLegend: { b: glass, w: frame, v: palm, r: brick },
    subject: 'bwvr',
    backdrop: 'river',
    layers: [
      [both(ellipse(12, 16.8, 8.8, 8.8), (u, v) => v <= 17.2), 'b'],
      [both(ring(12, 16.8, 7.6, 8.9), (u, v) => v <= 17.2), 'w'],
      [line(6, 16.8, 12, 8.2, 1.2), 'w'],
      [line(18, 16.8, 12, 8.2, 1.2), 'w'],
      [ellipse(12, 14.2, 3.6, 2.8), 'v'],
      [rect(3, 16.8, 21, 19.2), 'r'],
    ],
  }),

  carouselHorse: ({ canopy = '#e5383b', gold = '#ffd23f', horse = '#ffffff', pole = '#c98a2c' }) => ({
    extraLegend: { r: canopy, y: gold, w: horse, o: pole },
    subject: 'rywo',
    backdrop: 'hills',
    layers: [
      [poly([[3, 7.5], [12, 3.2], [21, 7.5]]), 'r'],
      [rect(3.5, 7.5, 20.5, 9.2), 'y'],
      [rect(11.3, 9, 12.7, 20.2), 'o'],
      [ellipse(12, 14.5, 4.8, 2.6), 'w'],
      [poly([[15, 14], [17.8, 10.2], [19, 12.2], [16.5, 15.5]]), 'w'],
      [rect(4, 19.5, 20, 21.5), 'r'],
    ],
  }),

  stadiumSaturday: ({ cardinal = '#a81e2b', gold = '#f5be2e', turf = '#3ba34a', uprights = '#fff275' }, size = 22) => ({
    extraLegend: { r: cardinal, y: gold, v: turf, w: uprights },
    subject: 'ryvw',
    backdrop: 'hills',
    layers: [
      [poly([[2, 9.6], [22, 9.6], [20.4, 17], [3.6, 17]]), 'r'],
      [rect(2.8, 12.2, 21.2, 13.8), 'y'],
      ...(size >= 26
        ? [[rect(3.4, 15.0, 20.6, 16.0), 'y']]
        : []),
      [rect(2, 17, 22, 22.4), 'v'],
      ...(size >= 26
        ? [
            [any(
              line(6.5, 17.2, 4.5, 22.2, 0.65),
              line(12.0, 17.2, 12.0, 22.2, 0.65),
              line(17.5, 17.2, 19.5, 22.2, 0.65),
            ), 'w'],
          ]
        : []),
      [rect(11.3, 9.5, 12.7, 17.5), 'w'],
      [rect(8.5, 9.2, 15.5, 10.5), 'w'],
      [rect(8.5, 4.0, 9.7, 10.2), 'w'],
      [rect(14.3, 4.0, 15.5, 10.2), 'w'],
    ],
  }),

  windTurbines: ({ tower = '#ffffff', hub = '#d0dae5', soil = '#4a3b32', crop = '#5bb849' }, size = 22) => ({
    extraLegend: { w: tower, m: hub, k: soil, v: crop },
    subject: 'wm',
    backdrop: 'hills',
    layers: [
      [rect(0, 17.5, 24, 24), 'k'],
      [rect(0, 15.5, 24, 18), 'v'],
      ...(size >= 26
        ? [
            [any(
              line(2, 23.5, 9, 18.0, 0.8),
              line(8, 23.5, 13, 18.0, 0.8),
              line(15, 23.5, 17, 18.0, 0.8),
              line(21, 23.5, 20, 18.0, 0.8),
            ), 'v'],
          ]
        : []),
      [rect(7.3, 7.5, 8.7, 18), 'w'],
      [line(8, 7.5, 8, 1.8, 1.25), 'w'],
      [line(8, 7.5, 3.0, 10.6, 1.25), 'w'],
      [line(8, 7.5, 13.0, 10.6, 1.25), 'w'],
      [ellipse(8, 7.5, 1.05, 1.05), 'm'],
      [rect(16.4, 9.5, 17.6, 18), 'm'],
      [line(17, 9.5, 17, 4.8, 1.1), 'w'],
      [line(17, 9.5, 13.2, 11.9, 1.1), 'w'],
      [line(17, 9.5, 20.8, 11.9, 1.1), 'w'],
    ],
  }),

  steamTrestle: ({ steel = '#3a4252', boiler = '#1f242d', cab = '#c81d25', steam = '#ffffff' }, size = 22) => ({
    extraLegend: { k: steel, d: boiler, r: cab, w: steam },
    subject: 'kdrw',
    backdrop: 'bluffs',
    layers: [
      [rect(0, 15.2, 24, 17), 'k'],
      [line(4, 16.5, 2, 24, 1.5), 'k'],
      [line(10, 16.5, 9, 24, 1.5), 'k'],
      [line(15, 16.5, 16, 24, 1.5), 'k'],
      [line(20, 16.5, 22, 24, 1.5), 'k'],
      ...(size >= 26
        ? [
            [any(
              line(3.2, 19.8, 9.5, 19.8, 0.85),
              line(15.4, 19.8, 21.0, 19.8, 0.85),
              line(3.6, 17.2, 9.2, 22.2, 0.7),
              line(15.2, 17.2, 21.2, 22.2, 0.7),
            ), 'k'],
          ]
        : []),
      [rect(4.6, 10.4, 9.4, 15.2), 'r'],
      ...(size >= 26 ? [[rect(5.8, 11.4, 8.2, 13.2), 'w']] : []),
      [rect(9.4, 11.2, 18.0, 15.2), 'd'],
      [rect(15.5, 8.0, 17.3, 11.5), 'd'],
      [any(ellipse(14.5, 5.8, 2.4, 1.6), ellipse(11, 4.5, 2.8, 1.6), ellipse(7.2, 3.8, 2.0, 1.2)), 'w'],
    ],
  }),

  sailboatsLake: ({ sail = '#ffffff', hull = '#d93b32', accent = '#ffd23f', lake = '#216ec4' }) => ({
    extraLegend: { w: sail, r: hull, y: accent, b: lake },
    subject: 'wry',
    backdrop: 'lake',
    layers: [
      [rect(0, 15.5, 24, 24), 'b'],
      [poly([[8.5, 15.2], [8.5, 5.2], [14.8, 15.2]]), 'w'],
      [poly([[7.8, 15.2], [7.8, 7.5], [4.2, 15.2]]), 'y'],
      [poly([[4, 15.8], [15, 15.8], [13.5, 18.2], [5.5, 18.2]]), 'r'],
      [poly([[18.5, 15.5], [18.5, 9.5], [22, 15.5]]), 'w'],
    ],
  }),

  rollerCoaster: ({ wood = '#e8dfd1', track = '#d93832', car = '#ffd23f', lake = '#2673c9' }, size = 22) => ({
    extraLegend: { w: wood, r: track, y: car, b: lake },
    subject: 'wry',
    backdrop: 'lake',
    layers: [
      [rect(0, 18.5, 24, 24), 'b'],
      [wave(11.5, 4.2, 0.35, 4.2), 'w'],
      ...(size >= 26
        ? [
            [any(
              ...[3, 6, 9, 12, 15, 18, 21].map((x) =>
                rect(x - 0.35, 12.2 + Math.sin(x * 0.35 + 4.2) * 4.2, x + 0.35, 18.5),
              ),
            ), 'b'],
          ]
        : []),
      [both(wave(10.5, 4.2, 0.35, 4.2), (u, v) => v < 12.3 + Math.sin(u * 0.35 + 4.2) * 4.2), 'r'],
      [rect(7.2, 5.4, 12.6, 7.7), 'y'],
    ],
  }),

  paddlewheeler: ({ hull = '#ffffff', trim = '#d93832', stack = '#262b33', water = '#2874c7' }) => ({
    extraLegend: { w: hull, r: trim, k: stack, b: water },
    subject: 'wrk',
    backdrop: 'river',
    layers: [
      [rect(0, 16.8, 24, 24), 'b'],
      [rect(3, 13.5, 18.5, 17), 'w'],
      [rect(3, 15.6, 18.5, 17), 'r'],
      [rect(5, 10, 16.5, 13.5), 'w'],
      [rect(6.5, 4.5, 8, 10.2), 'k'],
      [rect(12, 4.5, 13.5, 10.2), 'k'],
      [ellipse(19.5, 15.2, 2.8, 2.8), 'r'],
    ],
  }),

  eagleBluff: ({ cliff = '#d4b475', head = '#ffffff', body = '#543824', beak = '#ffc233' }) => ({
    extraLegend: { m: cliff, w: head, k: body, y: beak },
    subject: 'mwky',
    backdrop: 'river',
    layers: [
      [poly([[0, 24], [0, 9.5], [8.5, 12.5], [10.5, 24]]), 'm'],
      [poly([[6.5, 9.5], [15.5, 6.5], [21.5, 9.5], [15, 12.5]]), 'k'],
      [ellipse(16.8, 8.8, 2.6, 2.2), 'w'],
      [poly([[19, 8.2], [21.8, 9.0], [19, 9.8]]), 'y'],
    ],
  }),

  twinBasilica: ({ stone = '#ebe0c9', spire = '#5c6b7d', rose = '#d93b3b', gold = '#ffd23f' }, size = 22) => ({
    extraLegend: { w: stone, k: spire, r: rose, y: gold },
    subject: 'wkry',
    backdrop: 'hills',
    layers: [
      [rect(6, 10.5, 18, 20.5), 'w'],
      [rect(5.2, 6.5, 9.2, 20.5), 'w'],
      [rect(14.8, 6.5, 18.8, 20.5), 'w'],
      [poly([[4.9, 6.8], [7.2, 1.2], [9.5, 6.8]]), 'k'],
      [poly([[14.5, 6.8], [16.8, 1.2], [19.1, 6.8]]), 'k'],
      [poly([[9.5, 10.8], [12, 7.6], [14.5, 10.8]]), 'k'],
      [ellipse(12, 13.2, 2.1, 2.1), 'r'],
      ...(size >= 26
        ? [
            [ellipse(12, 13.2, 0.85, 0.85), 'y'],
            [any(
              rect(6.6, 8.6, 7.8, 11.4),
              rect(16.2, 8.6, 17.4, 11.4),
              rect(6.6, 13.4, 7.8, 16.4),
              rect(16.2, 13.4, 17.4, 16.4),
            ), 'k'],
          ]
        : []),
      [rect(10.7, 16.8, 13.3, 20.5), 'k'],
      [any(ellipse(7.2, 1.2, 0.7), ellipse(16.8, 1.2, 0.7)), 'y'],
    ],
  }),

  funicularBluff: ({ bluff = '#438a42', track = '#6e7582', car1 = '#e5383b', car2 = '#ffd23f' }, size = 22) => ({
    extraLegend: { v: bluff, k: track, r: car1, y: car2 },
    subject: 'kry',
    backdrop: 'river',
    layers: [
      [poly([[0, 24], [0, 5.2], [18.8, 24]]), 'v'],
      [line(3.2, 7.2, 17.4, 21.4, 2.0), 'k'],
      [rect(4.6, 7.4, 8.8, 11.2), 'r'],
      [rect(11.2, 13.8, 15.5, 17.4), 'y'],
      ...(size >= 26
        ? [
            [any(rect(5.4, 8.1, 7.9, 9.5), rect(12.0, 14.5, 14.6, 15.9)), 'c'],
          ]
        : []),
    ],
  }),

  caveStalactites: ({ rock = '#4a3d54', crystal = '#f2d399', pool = '#35a7e8', glow = '#ffd54f' }) => ({
    extraLegend: { k: rock, m: crystal, b: pool, y: glow },
    subject: 'mby',
    backdrop: 'twilight',
    layers: [
      [rect(0, 0, 24, 6.5), 'k'],
      [rect(0, 18.5, 24, 24), 'b'],
      [poly([[3.5, 5.5], [5.5, 14.5], [7.5, 5.5]]), 'm'],
      [poly([[10, 5.5], [12, 16.5], [14, 5.5]]), 'm'],
      [poly([[16.5, 5.5], [18.5, 13.5], [20.5, 5.5]]), 'm'],
      [poly([[7.2, 19], [9, 13.5], [10.8, 19]]), 'y'],
      [poly([[14.2, 19], [16, 14.2], [17.8, 19]]), 'y'],
    ],
  }),

  campanileTower: ({ brick = '#c98f65', belfry = '#f5ead4', roof = '#42546e', cardinal = '#b8222e', lawn = '#4fb348' }) => ({
    extraLegend: { b: brick, w: belfry, k: roof, r: cardinal, v: lawn },
    subject: 'bwkr',
    backdrop: 'hills',
    layers: [
      [rect(0, 18.2, 24, 24), 'v'],
      // Central campus diagonal walkway toward the Campanile arch
      [poly([[10.4, 20.2], [13.6, 20.2], [16.2, 24], [7.8, 24]]), 'w'],
      // Flanking scarlet/cardinal Iowa State autumn maples
      [any(ellipse(4.4, 15.0, 3.8, 4.2), ellipse(19.6, 15.0, 3.8, 4.2)), 'r'],
      [any(rect(4.0, 18.2, 4.9, 21.0), rect(19.1, 18.2, 20.0, 21.0)), 'k'],
      // 110-foot buff-brick Gothic Campanile shaft + stepped buttresses
      [rect(8.6, 15.5, 15.4, 20.5), 'b'],
      [rect(9.1, 9.2, 14.9, 20.5), 'b'],
      // Arched carillon belfry stage with twin Gothic louver openings
      [rect(9.3, 5.4, 14.7, 9.4), 'w'],
      [any(rect(10.2, 6.2, 11.6, 8.8), rect(12.4, 6.2, 13.8, 8.8)), 'k'],
      // Four-faced white tower clock + hands + Gothic base entry arch
      [ellipse(12, 11.8, 1.85, 1.85), 'w'],
      [any(rect(11.75, 10.6, 12.25, 12.1), rect(11.9, 11.65, 13.1, 12.15)), 'k'],
      [rect(10.8, 17.0, 13.2, 20.4), 'k'],
      // Pyramidal copper-slate spire + finial
      [poly([[8.6, 5.6], [12, 1.1], [15.4, 5.6]]), 'k'],
    ],
  }),
};

// Map each county scene key -> [skyKey, motifKey, customColors, size]
// Progressive board sizing:
//  - 20x20 (400 pieces): Easy & early-chapter Normal stops
//  - 22x22 (484 pieces): Later-chapter Normal stops & early Hard stops
//  - 24x24 (576 pieces): Mid-campaign Hard county stops
//  - 28x28 (784 pieces): Showcase Hard architectural/scenic stops (Chapters 4-10)
//  - 32x32 (1,024 pieces): Story County Campanile Finale (alongside all 10 County Finales!)
const SCENE_SPECS = {
  // 1. Madison County
  'madison-cutler-bridge': ['morning', 'coveredBridge', { wall: '#d94136', roof: '#596370' }, 20],
  'madison-delicious-apple': ['prairie', 'orchardTree', { fruit: '#d9232e', basket: '#dfa043' }, 20],
  'madison-courthouse': ['morning', 'courthouseDome', { stone: '#dfd3bc', dome: '#6c829c' }, 20],
  'madison-hogback-bridge': ['autumn', 'coveredBridge', { wall: '#c9382e', roof: '#4b525e' }, 20],
  'madison-john-wayne': ['prairie', 'gabledHouse', { wall: '#fff8eb', accent: '#2f6cc4' }, 20],
  'madison-quilt-museum': ['harvest', 'quiltStar', { crimson: '#d63a3a', navy: '#2957b8' }, 20],
  'madison-holliwell-bridge': ['sunset', 'coveredBridge', { wall: '#b8322a', roof: '#3d434f' }, 22],
  'madison-pammel-park': ['river', 'stoneArchTunnel', {}, 22],
  'madison-clark-tower': ['autumn', 'castleTower', {}, 24],

  // 2. Warren County
  'warren-ahquabi-lodge': ['sunset', 'lakeLodgeKayak', {}, 20],
  'warren-simpson-maples': ['autumn', 'mapleChapel', {}, 20],
  'warren-buxton-park': ['morning', 'gardenGazebo', {}, 20],
  'warren-summerset-trail': ['prairie', 'railTrailBike', {}, 20],
  'warren-annett-prairie': ['morning', 'prairieButterfly', {}, 20],
  'warren-summerset-winery': ['sunset', 'vineyardHills', {}, 20],
  'warren-coal-creek': ['autumn', 'coveredBridge', { wall: '#b54932', roof: '#594a42' }, 22],
  'warren-cumming-trail': ['prairie', 'countryChurch', { door: '#2e7d47' }, 24],
  'warren-metro-opera': ['twilight', 'operaStage', {}, 24],

  // 3. Marion County
  'marion-molengracht': ['river', 'dutchCanal', {}, 20],
  'marion-dutch-bakery': ['morning', 'retroDiner', { brick: '#c95238', awning: '#2962b8' }, 20],
  'marion-vermeer-mill': ['morning', 'windmillTulips', {}, 20],
  'marion-red-rock-bridge': ['river', 'archSpanBridge', {}, 20],
  'marion-cordova-tower': ['autumn', 'castleTower', { stone: '#e08a4b', shade: '#9e5425' }, 20],
  'marion-klokkenspel': ['prairie', 'courthouseDome', { stone: '#d96248', dome: '#3f5169' }, 22],
  'marion-pelicans': ['river', 'pelicanDam', {}, 22],
  'marion-horns-ferry': ['sunset', 'archSpanBridge', { steel: '#8c96a6', deck: '#b87d4b' }, 24],
  'marion-knoxville-sprint': ['sunset', 'sprintCar', {}, 24],

  // 4. Wapello County
  'wapello-canteen-alley': ['morning', 'retroDiner', {}, 20],
  'wapello-chief-park': ['autumn', 'orchardTree', { fruit: '#e89b25', basket: '#8c5830' }, 20],
  'wapello-jefferson-viaduct': ['river', 'archSpanBridge', { steel: '#dfd7c5', pier: '#7a828f' }, 20],
  'wapello-ottumwa-lagoon': ['morning', 'pelicanDam', { beak: '#ff7b29' }, 20],
  'wapello-mars-hill': ['prairie', 'countryChurch', { wall: '#9e663b', roof: '#4a3525' }, 22],
  'wapello-antique-biplane': ['morning', 'biplaneSky', {}, 22],
  'wapello-burlington-depot': ['sunset', 'courthouseDome', { stone: '#d8cab2', roof: '#8f342b' }, 24],
  'wapello-twin-galaxies': ['twilight', 'arcadeCabinet', {}, 24],
  'wapello-eldon-depot': ['autumn', 'retroDiner', { brick: '#b86c3e', awning: '#8c2d2d' }, 28],

  // 5. Polk County
  'polk-sculpture-park': ['morning', 'sculptureArch', {}, 20],
  'polk-grays-lake': ['sunset', 'archSpanBridge', { steel: '#eb5e28', deck: '#ffd23f' }, 20],
  'polk-women-bridge': ['river', 'archSpanBridge', { steel: '#ffffff', deck: '#9ec5e8' }, 20],
  'polk-botanical-dome': ['morning', 'geodesicDome', {}, 22],
  'polk-farmers-market': ['harvest', 'gardenGazebo', { roof: '#d93b32', bloom1: '#ffd23f', bloom2: '#56b847' }, 22],
  'polk-salisbury-house': ['autumn', 'gabledHouse', { wall: '#b8533c', roof: '#3d424d', accent: '#e8dcc4' }, 24],
  'polk-living-history': ['prairie', 'gabledHouse', { wall: '#d45b42', roof: '#435263', accent: '#ffffff' }, 28],

  // 6. Story County
  'story-ada-hayden': ['glacial', 'sailboatsLake', { hull: '#2f8a4c' }, 20],
  'story-carousel': ['morning', 'carouselHorse', {}, 20],
  'story-reiman-gardens': ['prairie', 'prairieButterfly', { wing: '#38a3f5', bloom: '#e84a7f' }, 20],
  'story-octagon-main': ['morning', 'quiltStar', { crimson: '#c92a35', gold: '#f5be2e' }, 22],
  'story-skunk-greenbelt': ['river', 'railTrailBike', { bike: '#f5be2e' }, 22],
  'story-lincoln-highway': ['sunset', 'stoneArchTunnel', { cliff: '#c44b3b', arch: '#f2e8d5' }, 24],
  'story-jack-trice': ['autumn', 'stadiumSaturday', {}, 28],
  'story-wind-harvest': ['prairie', 'windTurbines', {}, 28],
  'story-campanile': ['autumn', 'campanileTower', {}, 32],

  // 7. Boone County
  'boone-ledges-bridge': ['river', 'stoneArchTunnel', { cliff: '#c99b62', arch: '#826a4b' }, 20],
  'boone-arboretum': ['autumn', 'mapleChapel', { brick: '#8c5a34', spire: '#6bbf4b' }, 20],
  'boone-mamie-birthplace': ['morning', 'gabledHouse', { wall: '#fff5d6', accent: '#d9536f' }, 20],
  'boone-seven-oaks': ['winter', 'funicularBluff', { bluff: '#dcebfa', car1: '#2962b8' }, 22],
  'boone-madrid-coal': ['sunset', 'castleTower', { stone: '#4a525e', shade: '#2c313a', banner: '#ffd23f' }, 22],
  'boone-apple-bluffs': ['harvest', 'orchardTree', { fruit: '#e86f1c', basket: '#c9382e' }, 24],
  'boone-steam-train': ['morning', 'steamTrestle', {}, 24],
  'boone-wagon-wheel': ['river', 'archSpanBridge', { steel: '#b84a32', deck: '#dfd5c2' }, 28],
  'boone-kate-shelley': ['twilight', 'steamTrestle', { cab: '#ffd23f' }, 28],

  // 8. Dickinson County
  'dickinson-gull-point': ['glacial', 'castleTower', { stone: '#ffffff', shade: '#cbd6e2', banner: '#e5383b' }, 20],
  'dickinson-okoboji-sails': ['glacial', 'sailboatsLake', {}, 20],
  'dickinson-fish-hatchery': ['river', 'pelicanDam', { bird: '#e0b23a', beak: '#2f8a4c' }, 20],
  'dickinson-silver-fen': ['prairie', 'prairieButterfly', { wing: '#ffd23f', bloom: '#8c4be0' }, 22],
  'dickinson-gardner-cabin': ['autumn', 'gabledHouse', { wall: '#8c5832', roof: '#4a321f', accent: '#ffd23f' }, 22],
  'dickinson-queen-ii': ['glacial', 'paddlewheeler', { trim: '#2b59b5' }, 24],
  'dickinson-spine-trail': ['sunset', 'railTrailBike', { bike: '#2978d9' }, 24],
  'dickinson-winter-games': ['winter', 'castleTower', { stone: '#ffffff', shade: '#99c5f0', banner: '#ff6b2b' }, 28],
  'dickinson-legend-coaster': ['sunset', 'rollerCoaster', {}, 28],

  // 9. Allamakee County
  'allamakee-painted-rock': ['autumn', 'eagleBluff', {}, 20],
  'allamakee-trout-creek': ['river', 'stoneArchTunnel', { cliff: '#74ba48', arch: '#b8a88a' }, 20],
  'allamakee-stone-church': ['morning', 'countryChurch', { wall: '#d6cfc2', door: '#9e2b2b' }, 20],
  'allamakee-waukon-dairy': ['prairie', 'quiltStar', { crimson: '#d93832', navy: '#2e8544' }, 22],
  'allamakee-lock-dam-9': ['winter', 'eagleBluff', { cliff: '#a8b8cc' }, 22],
  'allamakee-postville': ['morning', 'dutchCanal', { canal: '#6d7582' }, 24],
  'allamakee-paddlewheeler': ['sunset', 'paddlewheeler', {}, 24],
  'allamakee-mount-hosmer': ['river', 'eagleBluff', { cliff: '#5bb347', body: '#2c5e9e' }, 28],
  'allamakee-black-hawk': ['twilight', 'archSpanBridge', { steel: '#5d738a', deck: '#ffd23f' }, 28],

  // 10. Dubuque County
  'dubuque-mines-spain': ['morning', 'castleTower', { stone: '#e6d8bd', shade: '#ab9b7e' }, 20],
  'dubuque-eagle-point': ['sunset', 'lakeLodgeKayak', { boat: '#ffffff' }, 20],
  'dubuque-shot-tower': ['river', 'castleTower', { stone: '#c44d3b', shade: '#8a3226', banner: '#ffffff' }, 22],
  'dubuque-crystal-cave': ['twilight', 'caveStalactites', {}, 22],
  'dubuque-balltown-ridge': ['harvest', 'gabledHouse', { wall: '#ffffff', accent: '#c9382e' }, 24],
  'dubuque-farm-toys': ['prairie', 'sprintCar', { wing: '#2e8b3e', body: '#3fa34a' }, 24],
  'dubuque-courthouse-dome': ['sunset', 'courthouseDome', { dome: '#d9a426', gold: '#fff078' }, 28],
  'dubuque-basilica': ['morning', 'twinBasilica', {}, 28],
  'dubuque-fenelon-elevator': ['autumn', 'funicularBluff', {}, 28],
};

function rasterizeScene([skyKey, motifKey, overrides, size]) {
  const sky = SKY_PALETTES[skyKey];
  const built = MOTIFS[motifKey](overrides, size);
  const legend = { ...sky, ...built.extraLegend };
  const layers = [...skyBackdrop(sky, built.backdrop), ...built.layers];
  const scale = 24 / size;
  const rows = [];
  for (let r = 0; r < size; r += 1) {
    let row = '';
    for (let c = 0; c < size; c += 1) {
      const u = (c + 0.5) * scale;
      const v = (r + 0.5) * scale;
      let ch = 's';
      for (const [shape, colorChar] of layers) {
        if (shape(u, v)) ch = colorChar;
      }
      row += ch;
    }
    rows.push(row);
  }
  const used = new Set([...rows.join('')]);
  const cleanLegend = Object.fromEntries(Object.entries(legend).filter(([k]) => used.has(k)));
  const subject = [...built.subject].filter((k) => used.has(k)).join('');
  const background = Object.keys(cleanLegend).filter((k) => !subject.includes(k)).join('');
  return { rows, legend: cleanLegend, subject, background };
}

const out = {};
for (const [slug, spec] of Object.entries(SCENE_SPECS)) {
  out[slug] = rasterizeScene(spec);
}

await mkdir('src/art', { recursive: true });
await writeFile('src/art/county-scenes.json', `${JSON.stringify(out)}\n`);
console.log(`Built ${Object.keys(out).length} full-canvas county scenes -> src/art/county-scenes.json`);
