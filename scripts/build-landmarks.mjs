// Builds native high-resolution 28x28 (784-piece) and 32x32 (1,024-piece) pixel-art boards
// for all showcase Iowa landmarks and county finales.
//
// Every scene is drawn directly in continuous vector/sub-pixel space at its target resolution
// (28x28 for mid-chapter Hard landmarks, 32x32 for all 10 Super Hard county finales) with fine
// architectural, natural, and scenic details—never nearest-neighbor upscaled from 24x24.
import { writeFile, mkdir } from 'node:fs/promises';

// Continuous coordinate space [0..32, 0..32]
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
const line = (x0, y0, x1, y1, w = 1.2) => (u, v) => {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((u - x0) * dx + (v - y0) * dy) / len2));
  return Math.hypot(u - (x0 + t * dx), v - (y0 + t * dy)) <= w / 2;
};
const any = (...shapes) => (u, v) => shapes.some((s) => s(u, v));
const both = (a, b) => (u, v) => a(u, v) && b(u, v);
const not = (a) => (u, v) => !a(u, v);
const wave = (yBase, amp = 1.1, freq = 0.35, phase = 0) => (u, v) =>
  v >= yBase + Math.sin(u * freq + phase) * amp;

function rasterize(size, defaultChar, legend, layers, subject = '', background = '') {
  const scale = 32 / size;
  const rows = [];
  for (let r = 0; r < size; r += 1) {
    let row = '';
    for (let c = 0; c < size; c += 1) {
      const u = (c + 0.5) * scale;
      const v = (r + 0.5) * scale;
      let ch = defaultChar;
      for (const [shape, colorChar] of layers) {
        if (shape(u, v)) ch = colorChar;
      }
      row += ch;
    }
    rows.push(row);
  }
  const used = new Set([...rows.join('')]);
  const cleanLegend = Object.fromEntries(Object.entries(legend).filter(([k]) => used.has(k)));
  const out = { rows, legend: cleanLegend };
  if (subject) {
    const cleanSubject = [...subject].filter((k) => used.has(k)).join('');
    const cleanBg = background
      ? [...background].filter((k) => used.has(k)).join('')
      : Object.keys(cleanLegend).filter((k) => !cleanSubject.includes(k)).join('');
    out.subject = cleanSubject;
    out.background = cleanBg;
  }
  return out;
}

const SCENES = {
  // 1. Roseman Covered Bridge — Madison County Finale (32x32 = 1,024 pieces)
  'roseman-bridge': () => {
    const legend = {
      s: '#8ad6f7',
      c: '#ffffff',
      y: '#ffd23f',
      K: '#5d6d85',
      r: '#dc3f35',
      d: '#2c2233',
      t: '#8c6239',
      g: '#6ec746',
      G: '#2d8546',
      a: '#e87d28',
      b: '#347cd9',
      B: '#1d4c9c',
    };
    const layers = [
      // Sun & drifting cumulus clouds
      [ellipse(25.5, 5.2, 3.1, 3.1), 'y'],
      [any(ellipse(6.5, 4.8, 3.6, 1.7), ellipse(9.2, 5.2, 2.5, 1.4)), 'c'],
      [any(ellipse(17.2, 6.2, 3.2, 1.4), ellipse(19.6, 6.5, 2.2, 1.1)), 'c'],
      // Autumn sycamores & wooded Middle River banks
      [any(ellipse(3.5, 13.5, 4.2, 4.8), ellipse(28.5, 13.5, 4.2, 4.8)), 'G'],
      [any(ellipse(5.6, 14.2, 2.9, 3.4), ellipse(26.4, 14.2, 2.9, 3.4)), 'a'],
      [wave(16.8, 1.1, 0.28, 0.5), 'g'],
      [poly([[0, 20.5], [9.5, 20.5], [6.5, 32], [0, 32]]), 'G'],
      [poly([[22.5, 20.5], [32, 20.5], [32, 32], [25.5, 32]]), 'G'],
      // Middle River channel & shimmering water ripples
      [poly([[7.2, 20.2], [24.8, 20.2], [28.2, 32], [3.8, 32]]), 'b'],
      [any(
        rect(10.5, 22.2, 15.2, 23.2),
        rect(17.5, 23.6, 22.5, 24.6),
        rect(8.5, 25.6, 14.0, 26.6),
        rect(15.8, 27.4, 23.0, 28.5),
        rect(9.5, 29.4, 16.5, 30.4),
      ), 'B'],
      // Limestone bridge piers / abutments
      [poly([[5.8, 19.6], [9.4, 19.6], [8.8, 25.0], [5.2, 25.0]]), 't'],
      [poly([[22.6, 19.6], [26.2, 19.6], [26.8, 25.0], [23.2, 25.0]]), 't'],
      // Pitched cedar-shingle covered roof + overhang
      [poly([[3.2, 13.2], [6.6, 8.8], [25.4, 8.8], [28.8, 13.2]]), 'K'],
      [rect(3.0, 12.6, 29.0, 13.5), 'd'],
      // Crimson board-and-batten bridge truss span + white portal gables
      [rect(4.2, 13.4, 27.8, 19.5), 'r'],
      [poly([[4.2, 13.4], [6.6, 10.2], [9.0, 13.4]]), 'c'],
      [rect(4.2, 13.4, 7.6, 19.5), 'c'],
      [rect(25.8, 13.4, 27.8, 19.5), 'c'],
      // Dark wagon portal opening + four scenic truss windows + white sill deck
      [rect(5.1, 14.8, 7.0, 19.5), 'd'],
      [rect(9.6, 14.8, 12.2, 17.2), 'd'],
      [rect(13.6, 14.8, 16.2, 17.2), 'd'],
      [rect(17.6, 14.8, 20.2, 17.2), 'd'],
      [rect(21.6, 14.8, 24.2, 17.2), 'd'],
      // Exposed white Burr-arch timber chords & deck beam
      [rect(4.0, 19.2, 28.0, 20.3), 'c'],
      [any(
        line(8.8, 19.2, 10.8, 17.4, 0.95),
        line(14.8, 19.2, 16.8, 17.4, 0.95),
        line(20.8, 19.2, 22.8, 17.4, 0.95),
      ), 't'],
    ];
    return rasterize(32, 's', legend, layers, 'Krdtc', 'sgGabB');
  },

  // 2. National Balloon Classic — Warren County Finale (32x32 = 1,024 pieces)
  'balloon-classic': () => {
    const legend = {
      a: '#ffbe7d',
      p: '#ff8e72',
      y: '#ffd51e',
      e: '#f22429',
      c: '#1864f2',
      w: '#fff8ec',
      g: '#7c451e',
      b: '#35a646',
      d: '#1b7332',
    };
    const heroEnvelope = any(
      ellipse(15.5, 11.2, 7.8, 8.4),
      poly([[9.8, 15.2], [21.2, 15.2], [17.8, 21.6], [13.2, 21.6]]),
    );
    const leftBalloon = any(
      ellipse(5.6, 14.6, 3.2, 3.6),
      poly([[3.4, 16.4], [7.8, 16.4], [6.5, 19.2], [4.7, 19.2]]),
    );
    const rightBalloon = any(
      ellipse(26.6, 9.4, 3.4, 3.8),
      poly([[24.2, 11.4], [29.0, 11.4], [27.6, 14.4], [25.6, 14.4]]),
    );
    const layers = [
      // Dusk sunset horizon band + glowing evening clouds
      [rect(0, 14.5, 32, 24.5), 'p'],
      [any(ellipse(6.5, 5.2, 4.2, 1.5), ellipse(25.0, 17.2, 4.8, 1.4)), 'w'],
      // Companion left balloon (gold/crimson/blue)
      [leftBalloon, 'e'],
      [both(leftBalloon, (u) => Math.abs(u - 5.6) < 1.3), 'y'],
      [both(leftBalloon, (_, v) => v >= 14.0 && v < 15.4), 'c'],
      [rect(4.8, 20.0, 6.4, 21.5), 'g'],
      // Companion right balloon (cobalt/white/gold)
      [rightBalloon, 'c'],
      [both(rightBalloon, (u) => Math.abs(u - 26.6) < 1.4), 'w'],
      [both(rightBalloon, (_, v) => v >= 8.6 && v < 10.2), 'y'],
      [rect(25.8, 15.2, 27.4, 16.8), 'g'],
      // Hero Indianola balloon: multi-gore crimson, cobalt, gold, and white chevron band!
      [heroEnvelope, 'e'],
      [both(heroEnvelope, (u) => Math.abs(u - 15.5) < 5.1), 'c'],
      [both(heroEnvelope, (u) => Math.abs(u - 15.5) < 2.4), 'y'],
      // Festive white zig-zag equator chevron across the hero balloon
      [both(heroEnvelope, (u, v) => Math.abs(v - (10.8 + Math.sin(u * 1.35) * 1.05)) < 1.05), 'w'],
      // Burner throat glow + rigging cables + woven wicker gondola
      [rect(14.3, 21.6, 16.7, 23.0), 'y'],
      [any(line(13.6, 21.6, 14.0, 24.2, 0.7), line(17.4, 21.6, 17.0, 24.2, 0.7)), 'g'],
      [rect(13.4, 24.0, 17.6, 26.8), 'g'],
      // Rolling Warren County summer hills
      [wave(24.6, 1.5, 0.25, 0.4), 'b'],
      [wave(27.8, 1.1, 0.38, 2.2), 'd'],
    ];
    return rasterize(32, 'a', legend, layers);
  },

  // 3. Tulip Time in Pella — Marion County Finale (32x32 = 1,024 pieces)
  'pella-tulips': () => {
    const legend = {
      a: '#4ec4ff',
      c: '#ffffff',
      b: '#9c5825',
      f: '#59301e',
      k: '#3d4859',
      d: '#1f9638',
      G: '#116926',
      e: '#ef1d26',
      y: '#ffd41f',
      p: '#ff63a5',
    };
    const layers = [
      // Crisp Dutch spring sky & fluffy clouds
      [any(ellipse(6.5, 5.2, 3.8, 1.7), ellipse(9.4, 5.6, 2.4, 1.3)), 'c'],
      [any(ellipse(25.5, 6.0, 3.6, 1.6), ellipse(23.0, 6.4, 2.2, 1.2)), 'c'],
      // Distant green park & tulip stems lawn
      [rect(0, 21.5, 32, 32), 'd'],
      [rect(0, 27.5, 32, 32), 'G'],
      // Tall Vermeer Dutch smock windmill tower + stage gallery + thatched cap
      [poly([[11.2, 22.0], [13.0, 9.6], [19.0, 9.6], [20.8, 22.0]]), 'b'],
      [poly([[12.4, 9.8], [14.2, 6.6], [17.8, 6.6], [19.6, 9.8]]), 'k'],
      // Wooden balcony stage around mid-tower
      [rect(9.4, 15.2, 22.6, 16.4), 'c'],
      [rect(10.2, 16.4, 21.8, 17.2), 'f'],
      // Arched mill doorway & tower windows
      [rect(14.7, 18.2, 17.3, 22.0), 'f'],
      [rect(15.0, 11.4, 17.0, 13.6), 'f'],
      // Iconic 4 diagonal Dutch lattice sails + central hub
      [any(
        line(4.8, 2.6, 27.2, 18.8, 1.35),
        line(27.2, 2.6, 4.8, 18.8, 1.35),
      ), 'f'],
      [any(
        poly([[5.6, 2.2], [14.4, 8.6], [13.2, 10.3], [4.4, 3.9]]),
        poly([[17.6, 12.8], [26.4, 19.2], [25.2, 20.9], [16.4, 14.5]]),
        poly([[26.4, 2.2], [17.6, 8.6], [18.8, 10.3], [27.6, 3.9]]),
        poly([[14.4, 12.8], [5.6, 19.2], [6.8, 20.9], [15.6, 14.5]]),
      ), 'c'],
      [ellipse(16.0, 10.7, 1.5, 1.5), 'y'],
      // Parade-bright rows of red, gold, and pink Pella tulips in foreground beds!
      ...[3.0, 6.2, 9.4, 12.6, 15.8, 19.0, 22.2, 25.4, 28.6].flatMap((tx, idx) => {
        const col1 = idx % 3 === 0 ? 'e' : idx % 3 === 1 ? 'y' : 'p';
        const col2 = idx % 3 === 0 ? 'y' : idx % 3 === 1 ? 'p' : 'e';
        return [
          [rect(tx - 0.5, 24.4, tx + 0.5, 27.2), 'G'],
          [ellipse(tx, 23.6, 1.25, 1.45), col1],
          [rect(tx + 1.1, 28.2, tx + 2.1, 30.8), 'd'],
          [ellipse(tx + 1.6, 27.6, 1.25, 1.45), col2],
        ];
      }),
    ];
    return rasterize(32, 'a', legend, layers);
  },

  // 4. American Gothic House — Wapello County Finale (32x32 = 1,024 pieces)
  'american-gothic': () => {
    const legend = {
      a: '#7ed0fa',
      c: '#ffffff',
      g: '#2f8a42',
      l: '#6cc948',
      r: '#4a5568',
      w: '#f7f3e8',
      s: '#dfd6c3',
      d: '#2c3748',
      b: '#c93b2e',
      t: '#8f5d34',
    };
    const layers = [
      // Soft Wapello summer clouds & background shade trees + red barn peak on right
      [any(ellipse(6.5, 4.6, 3.6, 1.5), ellipse(25.2, 4.8, 3.8, 1.6)), 'c'],
      [any(ellipse(5.2, 16.5, 5.2, 6.5), ellipse(26.8, 15.8, 5.4, 6.8)), 'g'],
      // Red Eldon barn peeking behind right side of cottage
      [poly([[23.5, 17.5], [27.2, 13.8], [30.2, 17.5]]), 'b'],
      [rect(24.0, 17.5, 29.8, 24.5), 'b'],
      // Green lawn
      [rect(0, 24.2, 32, 32), 'l'],
      [rect(0, 28.5, 32, 32), 'g'],
      // Steep carpenter-Gothic pitched roof + side wing roof
      [poly([[6.2, 14.8], [15.0, 3.2], [23.8, 14.8]]), 'r'],
      [poly([[7.4, 14.8], [15.0, 4.8], [22.6, 14.8]]), 'w'],
      // White board-and-batten main gable wall & subtle vertical siding shadow
      [rect(7.8, 14.6, 22.2, 25.2), 'w'],
      [any(
        rect(9.6, 15.0, 10.3, 24.8),
        rect(19.7, 15.0, 20.4, 24.8),
      ), 's'],
      // Brick chimney at peak
      [rect(17.2, 4.2, 18.8, 8.2), 'b'],
      // Iconic pointed Carpenter-Gothic arched upper window + white lancet mullions!
      [poly([[12.4, 15.8], [12.4, 10.8], [15.0, 7.8], [17.6, 10.8], [17.6, 15.8]]), 'd'],
      [any(
        rect(14.65, 8.6, 15.35, 15.8),
        line(13.0, 11.4, 15.0, 9.2, 0.65),
        line(17.0, 11.4, 15.0, 9.2, 0.65),
        rect(12.4, 12.8, 17.6, 13.45),
      ), 't'],
      // Front porch roof, posts, parlor windows & timber steps
      [poly([[6.6, 19.2], [8.2, 17.6], [21.8, 17.6], [23.4, 19.2]]), 'r'],
      [rect(7.2, 24.4, 22.8, 25.6), 't'],
      [any(
        rect(8.2, 19.2, 9.1, 24.6),
        rect(14.55, 19.2, 15.45, 24.6),
        rect(20.9, 19.2, 21.8, 24.6),
      ), 'c'],
      // Lower parlor windows & front door
      [rect(10.4, 19.8, 13.0, 23.2), 'd'],
      [rect(16.8, 19.8, 19.6, 24.4), 't'],
      [rect(12.8, 25.6, 17.2, 30.8), 's'],
    ];
    return rasterize(32, 'a', legend, layers);
  },

  // 5. Iowa State Capitol — Polk County Mid-Chapter Landmark (28x28 = 784 pieces)
  'state-capitol': () => {
    const legend = {
      a: '#2b95f5',
      f: '#ffffff',
      d: '#f5be0b',
      k: '#2f8c78',
      b: '#efe2bd',
      s: '#cbb98f',
      e: '#3e5573',
      c: '#28a745',
      G: '#1b7530',
    };
    const layers = [
      // Des Moines sky & bright clouds
      [any(ellipse(6.0, 4.5, 3.4, 1.5), ellipse(26.2, 5.0, 3.6, 1.6)), 'f'],
      // Capitol bluff terraced green lawn & grand central staircase
      [rect(0, 24.2, 32, 32), 'c'],
      [rect(0, 28.0, 32, 32), 'G'],
      [poly([[12.2, 24.2], [19.8, 24.2], [22.2, 30.8], [9.8, 30.8]]), 's'],
      // Grand central 23-karat gold dome + drum colonnade + golden lantern cupola!
      [rect(15.2, 2.6, 16.8, 5.2), 'd'],
      [ellipse(16.0, 9.2, 4.8, 4.6), 'd'],
      [rect(11.4, 9.2, 20.6, 13.4), 'b'],
      [any(
        rect(12.4, 10.0, 13.4, 12.8),
        rect(14.6, 10.0, 15.6, 12.8),
        rect(16.6, 10.0, 17.6, 12.8),
        rect(18.6, 10.0, 19.6, 12.8),
      ), 'e'],
      // Four iconic copper-green flanking corner domes (America's only 5-domed capitol!)
      [ellipse(6.2, 13.6, 2.5, 2.2), 'k'],
      [ellipse(10.2, 14.2, 1.9, 1.7), 'k'],
      [ellipse(21.8, 14.2, 1.9, 1.7), 'k'],
      [ellipse(25.8, 13.6, 2.5, 2.2), 'k'],
      [any(
        rect(5.7, 10.8, 6.7, 12.0),
        rect(25.3, 10.8, 26.3, 12.0),
      ), 'd'],
      // Limestone Neoclassical wings, central triangular pediment & columns
      [rect(3.4, 14.8, 28.6, 24.4), 'b'],
      [poly([[11.0, 15.0], [16.0, 11.8], [21.0, 15.0]]), 'f'],
      // Tall arched Capitol windows & portico colonnade
      ...[5.0, 7.6, 10.2, 20.6, 23.2, 25.8].flatMap((wx) => [
        [rect(wx, 16.4, wx + 1.4, 19.0), 'e'],
        [rect(wx, 20.4, wx + 1.4, 23.0), 'e'],
      ]),
      ...[12.4, 14.2, 16.0, 17.8, 19.6].map((cx) => [rect(cx - 0.45, 15.4, cx + 0.45, 23.6), 'f']),
      [rect(14.6, 20.2, 17.4, 24.4), 'e'],
    ];
    return rasterize(28, 'a', legend, layers);
  },

  // 6. Blue Ribbon Swine Barn — Polk County Mid-Chapter Landmark (28x28 = 784 pieces)
  'blue-ribbon-pig': () => {
    const legend = {
      b: '#c91d24',
      d: '#8c1117',
      w: '#fff7eb',
      c: '#f5b82e',
      g: '#754624',
      a: '#ffa3be',
      e: '#ff6392',
      h: '#231f24',
      f: '#1756f0',
      y: '#ffd83d',
    };
    const layers = [
      // Red State Fair Swine Barn board-and-batten backdrop + white timber stall rafters
      ...[3.2, 8.0, 12.8, 17.6, 22.4, 27.2].map((x) => [rect(x, 0, x + 1.2, 22.5), 'd']),
      [rect(0, 3.2, 32, 4.6), 'w'],
      // Golden clean straw bedding floor + wooden stall rail
      [rect(0, 21.0, 32, 22.4), 'g'],
      [rect(0, 22.4, 32, 32), 'c'],
      [any(
        rect(3.0, 25.2, 8.0, 26.3),
        rect(13.0, 27.5, 19.5, 28.6),
        rect(22.5, 24.8, 28.5, 25.9),
      ), 'w'],
      // Prized rosy State Fair hog: plump body, legs, trotters, floppy ears, cheerful eyes & snout!
      [ellipse(15.6, 17.2, 9.4, 6.6), 'a'],
      // Four sturdy legs + dark hooves
      [any(
        rect(8.8, 21.5, 11.2, 27.2),
        rect(12.6, 22.0, 15.0, 27.6),
        rect(17.4, 22.0, 19.8, 27.6),
        rect(20.8, 21.5, 23.2, 27.2),
      ), 'a'],
      [any(
        rect(8.8, 26.2, 11.2, 27.8),
        rect(12.6, 26.6, 15.0, 28.2),
        rect(17.4, 26.6, 19.8, 28.2),
        rect(20.8, 26.2, 23.2, 27.8),
      ), 'g'],
      // Curly pink tail on right
      [ring(25.8, 14.8, 1.1, 2.3), 'e'],
      // Head, floppy ears, rosy cheeks & oval snout with nostrils
      [ellipse(12.4, 13.4, 5.8, 5.2), 'a'],
      [poly([[6.4, 10.6], [9.8, 7.6], [10.8, 11.6]]), 'e'],
      [poly([[18.4, 10.6], [15.0, 7.6], [14.0, 11.6]]), 'e'],
      [any(ellipse(10.2, 12.2, 1.0, 1.15), ellipse(14.6, 12.2, 1.0, 1.15)), 'h'],
      [ellipse(12.4, 15.4, 3.0, 2.1), 'e'],
      [any(ellipse(11.4, 15.4, 0.65, 0.85), ellipse(13.4, 15.4, 0.65, 0.85)), 'h'],
      // Coveted 1st-Place Iowa State Fair Blue Ribbon rosette pinned on shoulder!
      [poly([[18.4, 18.2], [17.0, 23.8], [19.4, 22.4], [20.0, 18.2]]), 'f'],
      [poly([[20.4, 18.2], [21.0, 22.4], [23.4, 23.8], [22.0, 18.2]]), 'f'],
      [ellipse(20.2, 16.8, 2.8, 2.8), 'f'],
      [ellipse(20.2, 16.8, 1.45, 1.45), 'y'],
    ];
    return rasterize(28, 'b', legend, layers);
  },

  // 7. Iowa State Fair Grandstand — Polk County Finale (32x32 = 1,024 pieces)
  'state-fair': () => {
    const legend = {
      n: '#232d6b',
      p: '#ff6b8b',
      o: '#ff9e44',
      y: '#ffd43b',
      w: '#fff8ec',
      b: '#2d7bf0',
      r: '#e63946',
      k: '#6e3b23',
      g: '#3ca84a',
    };
    const wheelCx = 12.2;
    const wheelCy = 15.0;
    const gondolas = Array.from({ length: 8 }, (_, i) => {
      const ang = (i * Math.PI) / 4;
      const gx = wheelCx + Math.cos(ang) * 8.2;
      const gy = wheelCy + Math.sin(ang) * 8.2;
      const col = i % 3 === 0 ? 'r' : i % 3 === 1 ? 'y' : 'b';
      return [ellipse(gx, gy, 1.45, 1.35), col];
    });
    const spokes = Array.from({ length: 4 }, (_, i) => {
      const ang = (i * Math.PI) / 4;
      return line(
        wheelCx - Math.cos(ang) * 7.8,
        wheelCy - Math.sin(ang) * 7.8,
        wheelCx + Math.cos(ang) * 7.8,
        wheelCy + Math.sin(ang) * 7.8,
        0.75,
      );
    });
    const layers = [
      // Warm August sunset-to-twilight bands over the Des Moines Fairgrounds
      [rect(0, 11.0, 32, 20.0), 'p'],
      [rect(0, 20.0, 32, 27.5), 'o'],
      // Grandstand fireworks burst in upper-right night sky!
      [ellipse(25.2, 6.2, 1.2, 1.2), 'w'],
      [any(
        line(25.2, 2.2, 25.2, 10.2, 0.8),
        line(21.2, 6.2, 29.2, 6.2, 0.8),
        line(22.4, 3.4, 28.0, 9.0, 0.75),
        line(28.0, 3.4, 22.4, 9.0, 0.75),
      ), 'y'],
      // Midway striped carnival pavilion & historic Grandstand arches on right
      [poly([[20.2, 21.0], [25.6, 16.2], [31.0, 21.0]]), 'r'],
      [poly([[22.2, 21.0], [25.6, 16.2], [29.0, 21.0]]), 'w'],
      [poly([[24.2, 21.0], [25.6, 16.2], [27.0, 21.0]]), 'r'],
      [rect(20.6, 21.0, 30.6, 27.8), 'w'],
      [any(
        rect(22.0, 22.6, 24.2, 27.8),
        rect(25.0, 22.6, 27.2, 27.8),
        rect(28.0, 22.6, 29.6, 27.8),
      ), 'k'],
      // Giant glowing SkyGlider / Midway Ferris wheel!
      [any(...spokes), 'w'],
      [ring(wheelCx, wheelCy, 7.2, 8.6), 'w'],
      [ring(wheelCx, wheelCy, 3.8, 4.7), 'y'],
      ...gondolas,
      // Steel A-frame support legs + glowing center star hub
      [any(
        line(wheelCx, wheelCy, wheelCx - 4.4, 27.8, 1.25),
        line(wheelCx, wheelCy, wheelCx + 4.4, 27.8, 1.25),
      ), 'b'],
      [ellipse(wheelCx, wheelCy, 1.8, 1.8), 'r'],
      // Fairgrounds concourse lawn
      [rect(0, 27.5, 32, 32), 'g'],
    ];
    return rasterize(32, 'n', legend, layers);
  },

  // 8. Doolittle Prairie & Goldfinch — Story County Mid-Chapter Landmark (28x28 = 784 pieces)
  'goldfinch-prairie': () => {
    const legend = {
      s: '#96dfff',
      C: '#ffffff',
      k: '#222530',
      y: '#ffe01b',
      o: '#ff6f1f',
      b: '#9c5f32',
      p: '#c94be0',
      c: '#f09218',
      g: '#6ccf47',
      G: '#288f43',
    };
    const layers = [
      // Summer clouds over Doolittle Prairie
      [any(ellipse(6.8, 4.8, 3.8, 1.7), ellipse(9.8, 5.3, 2.5, 1.3)), 'C'],
      [any(ellipse(25.8, 5.8, 3.2, 1.4)), 'C'],
      // Tallgrass prairie meadow & coneflower stems
      [wave(22.8, 1.0, 0.32, 0.5), 'g'],
      [rect(0, 26.8, 32, 32), 'G'],
      // Prairie perch branch
      [line(3.5, 20.8, 27.5, 19.4, 1.5), 'b'],
      [any(ellipse(25.2, 18.0, 1.8, 0.9), ellipse(27.5, 20.6, 1.8, 0.9)), 'g'],
      // Four blooming purple prairie coneflowers with amber spiky centers!
      ...[5.2, 11.8, 18.6, 25.4].flatMap((fx, idx) => {
        const fy = idx % 2 === 0 ? 24.4 : 25.4;
        return [
          [rect(fx - 0.45, fy + 1.0, fx + 0.45, 31.0), 'G'],
          [ellipse(fx - 1.5, fy + 0.5, 1.2, 0.8), 'p'],
          [ellipse(fx + 1.5, fy + 0.5, 1.2, 0.8), 'p'],
          [ellipse(fx, fy + 1.1, 1.5, 0.9), 'p'],
          [ellipse(fx, fy - 0.4, 1.35, 1.15), 'c'],
        ];
      }),
      // Perched Iowa State Bird — American Goldfinch!
      // Forked black-and-white tail feathers
      [poly([[4.2, 16.2], [10.4, 14.2], [10.6, 17.6], [5.0, 18.8]]), 'k'],
      [line(5.4, 17.0, 9.2, 15.8, 0.85), 'C'],
      // Plump bright lemon-yellow body & head
      [ellipse(15.4, 14.2, 5.6, 4.5), 'y'],
      [ellipse(18.6, 9.4, 3.6, 3.4), 'y'],
      // Jet-black forehead breeding cap + crisp eye + conical orange seed-eating beak
      [both(ellipse(18.8, 8.2, 3.5, 2.4), (u, v) => u >= 16.6 && v <= 9.2), 'k'],
      [ellipse(19.4, 9.5, 0.72, 0.72), 'k'],
      [poly([[21.6, 8.8], [25.0, 9.8], [21.6, 10.9]]), 'o'],
      // Folded black wing with two bright white wingbars!
      [ellipse(13.6, 14.2, 4.4, 2.8), 'k'],
      [any(
        line(10.8, 13.2, 16.2, 12.4, 0.9),
        line(10.4, 15.1, 15.8, 14.3, 0.9),
      ), 'C'],
      // Perching legs gripping the branch
      [any(
        line(14.4, 18.2, 14.0, 20.4, 0.85),
        line(17.2, 18.2, 17.4, 20.2, 0.85),
      ), 'o'],
    ];
    return rasterize(28, 's', legend, layers, 'kyoCpb', 'sgGc');
  },

  // 9. High Trestle Trail Bridge — Boone County Finale (32x32 = 1,024 pieces)
  'high-trestle': () => {
    const legend = {
      n: '#131f4c',
      s: '#dbe4ff',
      m: '#ffe26a',
      c: '#3be0ff',
      e: '#1888d9',
      d: '#2c3342',
      G: '#1c5c39',
      T: '#2e8a4f',
      b: '#2668db',
    };
    // Rotating glowing cyan steel cribs creating the famous coal-mine shaft perspective tunnel!
    const cribs = [4.0, 8.4, 12.8, 17.2, 21.6, 26.0].flatMap((cx, idx) => [
      [rect(cx - 1.45, 7.6, cx + 1.45, 14.2), idx % 2 === 0 ? 'c' : 'e'],
      [rect(cx - 0.65, 8.6, cx + 0.65, 13.8), 'n'],
      [line(cx - 1.4, 7.8, cx + 1.4, 9.6, 0.85), 'c'],
    ]);
    const piers = [6.2, 12.6, 19.0, 25.4].map((px) => [rect(px - 0.9, 15.6, px + 0.9, 25.5), 'd']);
    const layers = [
      // Starry Boone County night sky & crescent moon
      [ellipse(25.8, 4.5, 2.4, 2.4), 'm'],
      [ellipse(24.9, 4.0, 1.9, 1.9), 'n'],
      [any(
        ellipse(4.5, 3.2, 0.65),
        ellipse(10.5, 2.5, 0.65),
        ellipse(16.8, 3.8, 0.65),
        ellipse(7.2, 5.4, 0.55),
        ellipse(20.5, 2.6, 0.55),
      ), 's'],
      // Wooded Des Moines River bluffs & winding silver-blue river far below
      [poly([[0, 18.5], [10.5, 22.5], [21.5, 22.5], [32, 18.0], [32, 32], [0, 32]]), 'G'],
      [any(
        ellipse(4.2, 22.0, 3.6, 2.8),
        ellipse(27.8, 21.5, 3.8, 2.8),
        ellipse(8.8, 26.2, 4.0, 3.0),
        ellipse(23.8, 26.0, 4.2, 3.0),
      ), 'T'],
      [poly([[13.2, 22.4], [18.8, 22.4], [22.2, 32], [9.6, 32]]), 'b'],
      // Cyan bridge glow reflecting on the Des Moines River!
      [any(
        rect(14.4, 24.2, 17.6, 25.2),
        rect(13.4, 27.0, 18.4, 28.0),
        rect(12.2, 29.6, 19.2, 30.6),
      ), 'c'],
      // Tall concrete high-bridge piers
      ...piers,
      // Glowing cyan/cobalt steel cribs & dark trail deck girder
      ...cribs,
      [rect(0, 13.8, 32, 15.8), 'd'],
      [rect(0, 13.4, 32, 14.2), 'c'],
    ];
    return rasterize(32, 'n', legend, layers);
  },

  // 10. Arnolds Park & West Okoboji — Dickinson County Finale (32x32 = 1,024 pieces)
  'lake-okoboji': () => {
    const legend = {
      s: '#8ad8fb',
      y: '#ffd038',
      c: '#ffffff',
      p: '#ff598c',
      k: '#c77b3c',
      m: '#3a2d2d',
      h: '#e84538',
      t: '#f5d798',
      b: '#2982de',
      B: '#1db5c9',
      n: '#194d9c',
      g: '#64c247',
    };
    const layers = [
      // Bright Iowa Great Lakes sun & summer clouds
      [ellipse(26.2, 5.2, 3.2, 3.2), 'y'],
      [any(ellipse(8.2, 4.4, 4.0, 1.6), ellipse(11.4, 4.9, 2.6, 1.2)), 'c'],
      // Historic white/timber Legend roller coaster trestle & red coaster car on left shore!
      [poly([[1.5, 19.5], [1.5, 11.2], [5.8, 7.6], [10.6, 12.2], [13.2, 10.2], [15.0, 19.5]]), 'k'],
      ...[2.8, 4.8, 6.8, 8.8, 10.8, 12.8].map((x) => [rect(x, 12.4, x + 0.75, 19.5), 'c']),
      [any(
        line(1.5, 11.2, 5.8, 7.6, 1.15),
        line(5.8, 7.6, 10.6, 12.2, 1.15),
        line(10.6, 12.2, 14.5, 9.8, 1.15),
      ), 'h'],
      // Coaster car cresting the hill + Arnolds Park pennant flag
      [rect(4.4, 6.2, 7.4, 7.7), 'y'],
      [poly([[5.8, 4.0], [8.5, 4.8], [5.8, 5.6]]), 'p'],
      // Sandy Arnolds Park beach & green lakeshore park
      [poly([[0, 19.2], [15.8, 19.2], [9.2, 30.0], [0, 30.0]]), 't'],
      // Deep spring-fed glacier-blue West Lake Okoboji + turquoise wave crests!
      [poly([[13.5, 19.2], [32, 19.2], [32, 30.2], [6.5, 30.2]]), 'b'],
      [any(
        rect(16.0, 22.0, 22.0, 23.1),
        rect(24.0, 23.4, 29.5, 24.5),
        rect(12.5, 25.4, 19.5, 26.5),
        rect(21.5, 26.8, 28.5, 27.9),
      ), 'B'],
      [any(
        rect(18.5, 24.0, 23.5, 25.0),
        rect(14.0, 28.2, 26.0, 29.3),
      ), 'n'],
      [rect(0, 29.8, 32, 32), 'g'],
      // Classic Okoboji twin-sailed regatta sloop skimming the blue water!
      [rect(21.2, 7.2, 22.1, 19.4), 'm'],
      [poly([[15.4, 18.2], [21.0, 7.8], [21.0, 18.2]]), 'c'],
      [poly([[22.3, 9.4], [27.8, 18.2], [22.3, 18.2]]), 'c'],
      [poly([[21.2, 6.2], [24.2, 6.9], [21.2, 7.6]]), 'p'],
      [poly([[14.6, 18.6], [28.6, 18.6], [26.4, 21.2], [16.8, 21.2]]), 'h'],
    ];
    return rasterize(32, 's', legend, layers, 'chmkp', 'sbBntyg');
  },

  // 11. Effigy Mounds National Monument — Allamakee County Finale (32x32 = 1,024 pieces)
  'effigy-mounds': () => {
    const legend = {
      a: '#68ccfb',
      f: '#ffffff',
      g: '#3ca646',
      G: '#1f6e34',
      c: '#e85225',
      d: '#f5a618',
      s: '#d9ccb2',
      b: '#5c341d',
      e: '#196de0',
      n: '#124699',
    };
    const layers = [
      // Bright Driftless sky & clouds
      [any(ellipse(7.5, 4.6, 3.8, 1.5), ellipse(24.8, 5.2, 4.2, 1.6)), 'f'],
      // Distant Wisconsin bluff across the Mississippi channel
      [poly([[14.0, 16.5], [32, 13.5], [32, 21.0], [14.0, 21.0]]), 'G'],
      // Winding Upper Mississippi River & wooded channel islands below!
      [rect(0, 19.5, 32, 32), 'e'],
      [any(
        ellipse(23.5, 23.2, 4.5, 1.5),
        ellipse(27.5, 27.2, 3.6, 1.3),
      ), 'g'],
      [any(
        rect(16.5, 25.0, 23.5, 26.0),
        rect(12.5, 28.8, 25.0, 29.8),
      ), 'n'],
      // Towering Allamakee Driftless bluff headland: autumn maples, golden oaks & sheer limestone!
      [poly([[0, 11.5], [14.5, 11.8], [21.5, 17.5], [17.5, 32], [0, 32]]), 'd'],
      [poly([[0, 16.8], [17.8, 17.5], [20.2, 22.0], [0, 22.0]]), 's'],
      [any(
        ellipse(4.5, 24.5, 4.2, 3.4),
        ellipse(11.5, 26.8, 4.5, 3.6),
        ellipse(5.5, 29.5, 5.2, 2.8),
      ), 'c'],
      // Sacred emerald Marching Bear effigy mound atop the bluff!
      [poly([[1.5, 12.2], [16.5, 12.5], [19.0, 17.2], [0, 17.2]]), 'G'],
      [ellipse(8.8, 14.2, 4.2, 2.1), 'g'],
      [ellipse(13.2, 13.8, 1.8, 1.5), 'g'],
      [any(
        rect(5.6, 15.2, 7.0, 17.2),
        rect(10.6, 15.2, 12.0, 17.2),
      ), 'g'],
      // Soaring Bald Eagle / Great Bird silhouette wheeling high over the Mississippi!
      [poly([[15.0, 8.2], [22.0, 5.8], [29.0, 8.2], [22.0, 9.8]]), 'b'],
      [poly([[12.8, 6.4], [18.5, 7.8], [15.5, 9.4]]), 'b'],
      [poly([[31.2, 6.4], [25.5, 7.8], [28.5, 9.4]]), 'b'],
      [ellipse(22.2, 7.4, 1.6, 1.2), 'f'],
      [poly([[23.5, 7.1], [25.2, 7.6], [23.5, 8.1]]), 'd'],
    ];
    return rasterize(32, 'a', legend, layers);
  },

  // 12. Field of Dreams Diamond — Dubuque County Grand Finale (32x32 = 1,024 pieces!)
  'field-of-dreams': () => {
    const legend = {
      b: '#2292f7',
      e: '#f7f4ee',
      f: '#df2929',
      k: '#3d4c63',
      a: '#e6c229',
      d: '#2f7d1c',
      c: '#25ab38',
      G: '#19872b',
      g: '#c9933b',
    };
    const diamond = poly([[17.5, 15.0], [26.8, 21.4], [17.5, 28.4], [8.2, 21.4]]);
    const infieldGrass = poly([[17.5, 17.4], [23.6, 21.4], [17.5, 25.8], [11.4, 21.4]]);
    const layers = [
      // Clear Dyersville summer sky & soft cloud
      [any(ellipse(18.5, 3.8, 4.2, 1.4), ellipse(22.0, 4.2, 2.8, 1.1)), 'e'],
      // Tall green Dyersville cornfield rows + golden corn tassels!
      [rect(0, 8.8, 32, 32), 'd'],
      ...[1.8, 4.4, 7.0, 9.6, 12.2, 14.8, 17.4, 20.0, 22.6, 25.2, 27.8, 30.2].map((cx) => [
        rect(cx - 0.55, 8.6, cx + 0.55, 14.2),
        'a',
      ]),
      // Iconic white Lansing family farmhouse with red gable roof on upper-left!
      [poly([[2.2, 9.2], [6.8, 4.8], [11.4, 9.2]]), 'f'],
      [rect(3.0, 9.2, 10.6, 15.2), 'e'],
      [rect(2.4, 12.0, 11.2, 12.8), 'g'],
      [any(
        rect(4.2, 10.0, 5.6, 11.6),
        rect(8.0, 10.0, 9.4, 11.6),
        rect(6.1, 12.8, 7.5, 15.2),
      ), 'k'],
      // Glowing ballpark light standards along outfield edge
      ...[12.8, 22.4, 28.4].flatMap((lx) => [
        [rect(lx - 0.4, 6.2, lx + 0.4, 13.0), 'k'],
        [rect(lx - 1.2, 5.2, lx + 1.2, 6.6), 'e'],
      ]),
      // Carved emerald outfield grass sweeping out of the tall corn!
      [ellipse(17.5, 21.8, 12.6, 9.2), 'c'],
      // Mowed checkerboard outfield stripes
      [both(ellipse(17.5, 21.8, 12.2, 8.8), (u, v) => (Math.floor(u / 2.6) + Math.floor(v / 2.6)) % 2 === 0), 'G'],
      // Crisp golden-clay baseball diamond basepaths, pitcher's mound & white bases!
      [diamond, 'g'],
      [infieldGrass, 'c'],
      [ellipse(17.5, 21.5, 1.55, 1.35), 'g'],
      // White home plate, 1st, 2nd, 3rd bases, pitcher's rubber & chalk foul lines!
      [any(
        line(17.5, 28.0, 6.8, 19.8, 0.72),
        line(17.5, 28.0, 28.2, 19.8, 0.72),
        ellipse(17.5, 27.6, 1.05, 1.05),
        ellipse(17.5, 15.8, 0.95, 0.95),
        ellipse(9.2, 21.4, 0.95, 0.95),
        ellipse(25.8, 21.4, 0.95, 0.95),
        ellipse(17.5, 21.5, 0.65, 0.55),
      ), 'e'],
    ];
    return rasterize(32, 'b', legend, layers);
  },
};

await mkdir('src/art', { recursive: true });
for (const [slug, builder] of Object.entries(SCENES)) {
  const art = builder();
  await writeFile(`src/art/${slug}.json`, `${JSON.stringify(art, null, 2)}\n`);
  console.log(`Built ${slug}.json (${art.rows.length}x${art.rows.length} = ${art.rows.length ** 2} pieces, ${Object.keys(art.legend).length} colors)`);
}
