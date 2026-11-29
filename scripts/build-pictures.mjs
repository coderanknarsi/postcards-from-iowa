// Builds src/art/pictures.json: the reusable picture library for everyday (non-landmark) levels.
// Each picture is drawn from simple shapes in a 16x16 design space, then rasterized at several board
// sizes, so one design can be a small Easy board early on and a bigger, harder board later.
//
// Usage: node scripts/build-pictures.mjs [--preview out.png]
import { writeFile, mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const SIZES = [12, 14, 16, 20, 24, 28, 32];

/* ---------- shapes (all in 16-unit design space) ---------- */
const rect = (x0, y0, x1, y1) => (u, v) => u >= x0 && u < x1 && v >= y0 && v < y1;
const ellipse = (cx, cy, rx, ry = rx) => (u, v) => ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 <= 1;
const ring = (cx, cy, r0, r1) => (u, v) => {
  const d = Math.hypot(u - cx, v - cy);
  return d >= r0 && d <= r1;
};
const poly = (points) => (u, v) => {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const line = (x0, y0, x1, y1, width = 1.2) => (u, v) => {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const t = Math.max(0, Math.min(1, ((u - x0) * dx + (v - y0) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(u - (x0 + t * dx), v - (y0 + t * dy)) <= width / 2;
};
const any = (...shapes) => (u, v) => shapes.some((shape) => shape(u, v));
const both = (a, b) => (u, v) => a(u, v) && b(u, v);
const fn = (test) => test;

/* ---------- the library ---------- */
// Each layer: [shape, colorChar]. Later layers paint over earlier ones. `bg` fills everything first.
const SKY = '#8fd9fb';
const PICTURES = [
  {
    id: 'corn', name: 'Sweet Corn',
    fact: 'Iowa grows more corn than any other state in most years.',
    bg: 's', legend: { s: SKY, y: '#ffd23f', Y: '#ffe98a', g: '#5cb85c', G: '#2e7d32', b: '#b5651d' },
    layers: () => {
      const cob = ellipse(8, 7.2, 3, 6.2);
      return [
        [cob, 'y'],
        [both(cob, (u, v) => (Math.floor(u) + Math.floor(v)) % 2 === 0), 'Y'],
        [ellipse(8, 0.9, 1.3, 1), 'b'],
        [poly([[3, 16], [4.5, 8], [8, 12.5], [8, 16]]), 'g'],
        [poly([[13, 16], [11.5, 8], [8, 12.5], [8, 16]]), 'G'],
      ];
    },
  },
  {
    id: 'barn', name: 'Red Barn',
    fact: 'Iowa still has thousands of historic barns, and the Iowa Barn Foundation works to save them.',
    bg: 's', legend: { s: SKY, g: '#6cc24a', r: '#d6453b', R: '#a82f28', k: '#5b5f66', w: '#ffffff', m: '#cfd6dd', M: '#8a9099' },
    layers: () => [
      [rect(0, 13, 16, 16), 'g'],
      [rect(13.4, 5, 15.4, 13.5), 'm'],
      [ellipse(14.4, 5, 1, 1), 'M'],
      [rect(3, 6.5, 13, 13.5), 'r'],
      [poly([[1.6, 7.5], [3.6, 4.2], [8, 2], [12.4, 4.2], [14.4, 7.5]]), 'k'],
      [rect(5.6, 9, 10.4, 13.5), 'w'],
      [rect(6.8, 10.2, 9.2, 13.5), 'R'],
      [rect(7, 4.6, 9, 6.6), 'w'],
    ],
  },
  {
    id: 'pig', name: 'Pig',
    fact: 'Iowa raises about one-third of all the hogs in the United States.',
    bg: 'b', legend: { b: '#a8e06a', p: '#ffb6c1', P: '#e8798f', k: '#3a2a2a' },
    layers: () => [
      [poly([[2.6, 2.2], [6.4, 4.4], [3.4, 6.8]]), 'P'],
      [poly([[13.4, 2.2], [9.6, 4.4], [12.6, 6.8]]), 'P'],
      [ellipse(8, 8.8, 6, 5.6), 'p'],
      [ellipse(8, 10.8, 2.7, 1.8), 'P'],
      [ellipse(7, 10.8, 0.7, 0.8), 'k'],
      [ellipse(9, 10.8, 0.7, 0.8), 'k'],
      [ellipse(5.4, 7.4, 0.8, 1), 'k'],
      [ellipse(10.6, 7.4, 0.8, 1), 'k'],
    ],
  },
  {
    id: 'cow', name: 'Dairy Cow',
    fact: 'The Iowa State Fair Butter Cow, carved from about 600 pounds of butter, has been a tradition since 1911.',
    bg: 'b', legend: { b: SKY, w: '#ffffff', k: '#2b2b2b', h: '#f5e6c8', p: '#ffb6c1', P: '#d46a7e' },
    layers: () => {
      const head = ellipse(8, 8, 5, 6.3);
      return [
        [ellipse(3.4, 3.4, 1.3, 0.9), 'h'],
        [ellipse(12.6, 3.4, 1.3, 0.9), 'h'],
        [ellipse(2.4, 6.2, 1.7, 1), 'k'],
        [ellipse(13.6, 6.2, 1.7, 1), 'k'],
        [head, 'w'],
        [both(head, ellipse(5.4, 5, 2.2, 2)), 'k'],
        [both(head, ellipse(11.2, 9, 1.7, 2.4)), 'k'],
        [ellipse(8, 12.6, 3.6, 2.3), 'p'],
        [ellipse(6.7, 12.8, 0.7, 0.7), 'P'],
        [ellipse(9.3, 12.8, 0.7, 0.7), 'P'],
        [ellipse(5.8, 8.6, 0.8, 0.9), 'k'],
        [ellipse(10.2, 8.6, 0.8, 0.9), 'k'],
      ];
    },
  },
  {
    id: 'tractor', name: 'Farm Tractor',
    fact: 'John Froelich built one of the first gasoline tractors near Froelich, Iowa, in 1892.',
    bg: 's', legend: { s: SKY, d: '#a5714a', g: '#3fa34a', G: '#2e8b3e', y: '#ffd23f', c: '#c9ecff', k: '#26282c' },
    layers: () => [
      [rect(0, 13.5, 16, 16), 'd'],
      [rect(10.8, 3.6, 12, 7.6), 'k'],
      [rect(5, 7.5, 14.2, 11.6), 'g'],
      [rect(5, 9.2, 14.2, 10.1), 'y'],
      [rect(2.6, 3, 8, 8.2), 'G'],
      [rect(3.6, 4, 7, 6.6), 'c'],
      [rect(2.2, 2.1, 8.4, 3.2), 'y'],
      [ellipse(5, 11.6, 3.5), 'k'],
      [ellipse(5, 11.6, 1.5), 'y'],
      [ellipse(12.6, 12.6, 2.1), 'k'],
      [ellipse(12.6, 12.6, 0.9), 'y'],
    ],
  },
  {
    id: 'pickup', name: 'Pickup Truck',
    fact: 'Iowa has about 114,000 miles of public roads, enough to circle the Earth more than four times.',
    bg: 's', legend: { s: SKY, a: '#6b6f76', r: '#e5383b', c: '#c9ecff', m: '#c0c4c8', k: '#26282c' },
    layers: () => [
      [rect(0, 13, 16, 16), 'a'],
      [rect(0.8, 7.4, 9.2, 11.2), 'r'],
      [poly([[9, 11.2], [9, 4.8], [12.6, 4.8], [14.6, 7.8], [15.4, 8], [15.4, 11.2]]), 'r'],
      [poly([[9.9, 5.8], [12.1, 5.8], [13.7, 8.2], [9.9, 8.2]]), 'c'],
      [rect(14.6, 9.8, 16, 11.4), 'm'],
      [ellipse(4, 11.4, 2), 'k'],
      [ellipse(12.2, 11.4, 2), 'k'],
      [ellipse(4, 11.4, 0.8), 'm'],
      [ellipse(12.2, 11.4, 0.8), 'm'],
    ],
  },
  {
    id: 'pie', name: 'Fair Pie',
    fact: 'Pie contests are a favorite tradition at Iowa county fairs and the Iowa State Fair.',
    bg: 'w', legend: { w: '#ffffff', r: '#e85d5d', m: '#e8eef2', c: '#e0a458', f: '#b5333a' },
    layers: () => {
      const filling = ellipse(8, 8.6, 5.4, 3.6);
      return [
        [ellipse(8, 9.2, 7.6, 5.4), 'm'],
        [ellipse(8, 8.6, 6.6, 4.6), 'c'],
        [filling, 'f'],
        [both(filling, (u, v) => Math.floor(u) % 3 === 0 || Math.floor(v) % 3 === 0), 'c'],
      ];
    },
  },
  {
    id: 'goldfinch', name: 'Goldfinch',
    fact: "The American goldfinch has been Iowa's state bird since 1933.",
    bg: 's', legend: { s: SKY, b: '#8d5a34', g: '#4caf50', y: '#ffe11f', k: '#23262f', w: '#ffffff', o: '#ff8a1f' },
    layers: () => [
      [line(0, 13.2, 16, 11.4, 1.6), 'b'],
      [ellipse(13.4, 10.2, 1.6, 0.9), 'g'],
      [poly([[3.8, 9.2], [0.6, 7.6], [1, 11.2], [4, 10.8]]), 'k'],
      [ellipse(8, 9, 4.6, 3.2), 'y'],
      [ellipse(7.2, 8.7, 2.9, 1.7), 'k'],
      [rect(5.8, 9.4, 8.8, 10.2), 'w'],
      [ellipse(11.4, 6, 2.5, 2.4), 'y'],
      [ellipse(11.6, 4.6, 1.9, 1.1), 'k'],
      [ellipse(12.2, 6, 0.7, 0.75), 'k'],
      [poly([[13.4, 5.4], [15.6, 6.4], [13.4, 7.4]]), 'o'],
    ],
  },
  {
    id: 'rose', name: 'Wild Prairie Rose',
    fact: "The wild prairie rose has been Iowa's state flower since 1897.",
    bg: 'b', legend: { b: '#c8f0a0', G: '#2e7d32', p: '#ff7eb6', P: '#e0569a', y: '#ffd23f' },
    layers: () => {
      const petals = Array.from({ length: 5 }, (_, k) => {
        const a = ((k * 72 - 90) * Math.PI) / 180;
        return ellipse(8 + Math.cos(a) * 2.9, 7 + Math.sin(a) * 2.9, 2.5);
      });
      return [
        [line(8, 16, 8, 10, 1.3), 'G'],
        [ellipse(5.2, 13, 2.2, 1.1), 'G'],
        [ellipse(10.8, 12, 2.2, 1.1), 'G'],
        [any(...petals), 'p'],
        [ring(8, 7, 4.2, 5.6), 'P'],
        [any(...petals.map((petal, k) => both(petal, ring(8, 7, 4.6, 9 + k * 0)))), 'P'],
        [ellipse(8, 7, 1.7), 'y'],
      ];
    },
  },
  {
    id: 'eagle', name: 'Bald Eagle',
    fact: "Hundreds of bald eagles spend the winter along Iowa's rivers, especially the Mississippi.",
    bg: 's', legend: { s: SKY, b: '#5a3a22', w: '#ffffff', y: '#ffc23a', k: '#1e1e1e', m: '#c9c9c9' },
    layers: () => [
      [any(rect(0, 12.4, 16, 16), ellipse(7.5, 14, 8, 4.4)), 'b'],
      [ellipse(7.4, 7.6, 5.2, 4.8), 'w'],
      [poly([[10.8, 5.8], [15, 6.8], [14.8, 9.8], [11.2, 9.6]]), 'y'],
      [ellipse(14.2, 9.2, 0.9, 1), 'y'],
      [ellipse(9.8, 6.4, 0.8), 'k'],
      [line(8.4, 5.2, 11, 5.4, 1), 'm'],
    ],
  },
  {
    id: 'water-tower', name: 'Water Tower',
    fact: 'Many Iowa towns paint their name on the water tower so travelers know where they are.',
    bg: 's', legend: { s: SKY, g: '#6cc24a', k: '#55595f', m: '#b7d3e8', n: '#2f6fe0', M: '#7f9ab0' },
    layers: () => {
      const tank = ellipse(8, 6, 5.6, 3.7);
      return [
        [rect(0, 14, 16, 16), 'g'],
        [line(5, 8.5, 3.4, 14.4, 1.2), 'k'],
        [line(11, 8.5, 12.6, 14.4, 1.2), 'k'],
        [line(7, 8.5, 6.6, 14.4, 1.2), 'k'],
        [line(9, 8.5, 9.4, 14.4, 1.2), 'k'],
        [line(4, 12, 12, 12, 1), 'k'],
        [tank, 'm'],
        [both(tank, rect(0, 5.2, 16, 7)), 'n'],
        [poly([[3.6, 3.6], [8, 0.6], [12.4, 3.6]]), 'M'],
      ];
    },
  },
  {
    id: 'windmill', name: 'Dutch Windmill',
    fact: "Pella's Vermeer Mill is a working Dutch windmill that was built in the Netherlands and shipped to Iowa.",
    bg: 's', legend: { s: SKY, r: '#e5383b', y: '#ffd23f', p: '#ff7eb6', b: '#8d5a34', k: '#4a3326', w: '#ffffff' },
    layers: () => [
      [both(rect(0, 13, 16, 16), (u) => Math.floor(u / 2) % 3 === 0), 'r'],
      [both(rect(0, 13, 16, 16), (u) => Math.floor(u / 2) % 3 === 1), 'y'],
      [both(rect(0, 13, 16, 16), (u) => Math.floor(u / 2) % 3 === 2), 'p'],
      [poly([[5.2, 13], [6.6, 6], [9.4, 6], [10.8, 13]]), 'b'],
      [poly([[6, 6.2], [8, 3.8], [10, 6.2]]), 'k'],
      [rect(7.2, 10.4, 8.8, 13), 'k'],
      [line(8, 5.2, 1.8, 0, 1.5), 'w'],
      [line(8, 5.2, 14.2, 0, 1.5), 'w'],
      [line(8, 5.2, 2.2, 10.8, 1.5), 'w'],
      [line(8, 5.2, 13.8, 10.8, 1.5), 'w'],
      [ellipse(8, 5.2, 0.9), 'k'],
    ],
  },
  {
    id: 'balloon', name: 'Hot Air Balloon',
    fact: 'Hot air balloon pilots have gathered in Indianola for the National Balloon Classic since 1970.',
    bg: 's', legend: { s: SKY, w: '#ffffff', r: '#e5383b', y: '#ffd23f', n: '#2f6fe0', k: '#3a3a3a', b: '#a8693a' },
    layers: () => {
      const stripe = (k) => (u) => ((Math.floor((u - 2.4) / 1.85) % 3) + 3) % 3 === k;
      const envelope = any(ellipse(8, 6, 5.6, 5.8), poly([[3.4, 8.6], [12.6, 8.6], [9.8, 12.6], [6.2, 12.6]]));
      return [
        [ellipse(2.6, 13.2, 2.6, 1.2), 'w'],
        [ellipse(14, 2.4, 2, 1), 'w'],
        [both(envelope, stripe(0)), 'r'],
        [both(envelope, stripe(1)), 'y'],
        [both(envelope, stripe(2)), 'n'],
        [line(6.6, 12.4, 7, 14, 0.9), 'k'],
        [line(9.4, 12.4, 9, 14, 0.9), 'k'],
        [rect(6.4, 13.6, 9.6, 15.8), 'b'],
      ];
    },
  },
  {
    id: 'ice-cream', name: 'Ice Cream Cone',
    fact: 'Le Mars, Iowa, calls itself the Ice Cream Capital of the World.',
    bg: 's', legend: { s: SKY, c: '#e0a458', C: '#b9783a', v: '#fff3d6', p: '#ff8fb1', r: '#d7263d' },
    layers: () => {
      const cone = poly([[4.2, 8.6], [11.8, 8.6], [8, 15.8]]);
      return [
        [cone, 'c'],
        [both(cone, (u, v) => (((Math.floor(u + v) % 3) + 3) % 3 === 0) || (((Math.floor(u - v + 32) % 3) + 3) % 3 === 0)), 'C'],
        [ellipse(8, 8, 4, 2.7), 'v'],
        [ellipse(5, 9.8, 0.8, 1.3), 'v'],
        [ellipse(10.6, 9.6, 0.8, 1.1), 'v'],
        [ellipse(8, 4.8, 3.4, 2.7), 'p'],
        [ellipse(8, 1.6, 1.2), 'r'],
      ];
    },
  },
  {
    id: 'tenderloin', name: 'Pork Tenderloin',
    fact: 'The breaded pork tenderloin sandwich, usually much bigger than its bun, is an Iowa classic.',
    bg: 's', legend: { s: SKY, m: '#eef2f5', u: '#e8b46a', o: '#d9963c', O: '#b8742a', g: '#6aa84f', w: '#fff6dc' },
    layers: () => {
      const patty = ellipse(8, 9.4, 7.9, 2.7);
      return [
        [ellipse(8, 12.6, 7.9, 2.3), 'm'],
        [ellipse(8, 10.9, 3.8, 1.4), 'u'],
        [patty, 'o'],
        [both(patty, (u, v) => (Math.floor(u * 0.8) + Math.floor(v * 0.8)) % 3 === 0), 'O'],
        [ellipse(8, 8.5, 2.6, 0.6), 'g'],
        [both(ellipse(8, 7.8, 4, 3), (u, v) => v < 8.3), 'u'],
        [ellipse(6.6, 6.2, 0.45, 0.35), 'w'],
        [ellipse(9.2, 5.8, 0.45, 0.35), 'w'],
      ];
    },
  },
  {
    id: 'strawberry', name: 'Strawberry',
    fact: 'Strawberry Point, Iowa, is home to a giant 15-foot strawberry statue.',
    bg: 'b', legend: { b: '#c8f0a0', r: '#e5383b', y: '#ffe36e', g: '#3fa34a', G: '#2e7d32' },
    layers: () => {
      const berry = any(ellipse(8, 8.4, 5.2, 4.2), poly([[3, 8.4], [13, 8.4], [8, 15.4]]));
      return [
        [berry, 'r'],
        [both(berry, (u, v) => (Math.floor(u) + 2 * Math.floor(v)) % 4 === 0 && v > 6), 'y'],
        [poly([[3.8, 4.6], [6, 2.6], [8, 3.8], [10, 2.6], [12.2, 4.6], [10, 5.6], [8, 4.8], [6, 5.6]]), 'g'],
        [rect(7.3, 0.8, 8.7, 3.6), 'G'],
      ];
    },
  },
  {
    id: 'hen', name: 'Hen',
    fact: 'Iowa produces more eggs than any other state.',
    bg: 's', legend: { s: SKY, g: '#6cc24a', w: '#ffffff', m: '#dcdcdc', r: '#e5383b', y: '#ffc23a', k: '#222222' },
    layers: () => [
      [rect(0, 14, 16, 16), 'g'],
      [poly([[3.4, 9], [1.4, 4.6], [5, 6.6]]), 'w'],
      [ellipse(8, 9.4, 5, 3.9), 'w'],
      [ellipse(7.4, 9.6, 2.7, 1.7), 'm'],
      [ellipse(11.4, 5.6, 2.3), 'w'],
      [ellipse(11.2, 3.2, 1.5, 1), 'r'],
      [ellipse(12.6, 7.9, 0.7, 1), 'r'],
      [poly([[13.4, 4.8], [15.4, 5.8], [13.4, 6.8]]), 'y'],
      [ellipse(12, 5.2, 0.6), 'k'],
      [line(7, 13, 7, 14.6, 1), 'y'],
      [line(9, 13, 9, 14.6, 1), 'y'],
    ],
  },
  {
    id: 'sheep', name: 'Sheep',
    fact: 'Sheep shows are a summer highlight at county fairgrounds across all 99 Iowa counties.',
    bg: 's', legend: { s: SKY, g: '#6cc24a', w: '#f4f1ea', k: '#3a3a3a' },
    layers: () => [
      [rect(0, 12, 16, 16), 'g'],
      [rect(4.6, 11.4, 6.2, 14.6), 'k'],
      [rect(9.6, 11.4, 11.2, 14.6), 'k'],
      [any(ellipse(5, 8, 2.8), ellipse(8, 6.8, 3.1), ellipse(10.6, 8, 2.8), ellipse(7.8, 10, 4.8, 2.7)), 'w'],
      [ellipse(12.8, 7.6, 1.9, 2.3), 'k'],
      [ellipse(14.4, 6.4, 1, 0.6), 'k'],
      [ellipse(13.3, 7.2, 0.5), 'w'],
    ],
  },
  {
    id: 'covered-bridge', name: 'Covered Bridge',
    fact: 'Madison County once had 19 covered bridges. Six of them still stand today.',
    bg: 's', legend: { s: SKY, n: '#2f86de', g: '#6cc24a', r: '#d6453b', R: '#a82f28', k: '#5b5f66', d: '#3a2420' },
    layers: () => [
      [rect(0, 12.4, 16, 16), 'n'],
      [poly([[0, 11.6], [3.2, 11.6], [4.4, 16], [0, 16]]), 'g'],
      [poly([[16, 11.6], [12.8, 11.6], [11.6, 16], [16, 16]]), 'g'],
      [rect(4.2, 11.4, 5.4, 13.8), 'k'],
      [rect(10.6, 11.4, 11.8, 13.8), 'k'],
      [rect(1.4, 6, 14.6, 11.6), 'r'],
      [rect(1.4, 10.4, 14.6, 11.6), 'R'],
      [rect(0.8, 4.4, 15.2, 6.2), 'k'],
      [rect(2.6, 7.2, 4.4, 10.4), 'd'],
      [rect(6, 7.4, 10.4, 8.6), 'd'],
    ],
  },
  {
    id: 'riverboat', name: 'Riverboat',
    fact: "The Mississippi River forms Iowa's entire eastern border.",
    bg: 's', legend: { s: SKY, n: '#2f86de', w: '#ffffff', r: '#e5383b', d: '#1f4c9e', k: '#2b2b2b' },
    layers: () => [
      [rect(0, 11.6, 16, 16), 'n'],
      [rect(3.6, 1.4, 4.8, 7), 'k'],
      [rect(9.2, 1.4, 10.4, 7), 'k'],
      [rect(1.2, 9.2, 13, 11.8), 'w'],
      [rect(1.2, 10.8, 13, 11.8), 'r'],
      [rect(2.6, 6.8, 11.8, 9.2), 'w'],
      [rect(3.4, 7.4, 11, 8.4), 'd'],
      [rect(5.6, 4.6, 8.8, 6.8), 'w'],
      [rect(5.2, 4.2, 9.2, 4.9), 'r'],
      [ellipse(14.2, 10, 2.1), 'r'],
    ],
  },
  {
    id: 'bicycle', name: 'Bicycle',
    fact: 'Thousands of cyclists pedal from the Missouri River to the Mississippi across Iowa every July.',
    bg: 's', legend: { s: SKY, a: '#8a8f96', k: '#26282c', r: '#e5383b' },
    layers: () => [
      [rect(0, 13.4, 16, 16), 'a'],
      [ring(4, 10.2, 1.9, 3.1), 'k'],
      [ring(12, 10.2, 1.9, 3.1), 'k'],
      [line(4, 10.2, 7, 6.6), 'r'],
      [line(7, 6.6, 11.2, 6.6), 'r'],
      [line(11.2, 6.6, 12, 10.2), 'r'],
      [line(7, 6.6, 8, 10.2), 'r'],
      [line(8, 10.2, 4, 10.2), 'r'],
      [line(8, 10.2, 11.2, 6.6), 'r'],
      [rect(5.8, 5.2, 8.2, 6.2), 'k'],
      [line(11.2, 6.6, 11, 4.6, 1.2), 'k'],
      [rect(10, 3.8, 12.6, 4.8), 'k'],
    ],
  },
  {
    id: 'ribbon', name: 'Blue Ribbon',
    fact: 'Blue ribbons have honored the best pies, quilts, produce, and livestock at Iowa county fairs since the 1850s.',
    bg: 'b', legend: { b: '#f5d7a6', n: '#2f6fe0', N: '#1f4c9e', y: '#ffd23f', Y: '#f2a516' },
    layers: () => {
      const rosette = ellipse(8, 6.6, 5.2);
      const ruffle = (u, v) => {
        const angle = Math.atan2(v - 6.6, u - 8) + Math.PI;
        return Math.floor(angle / (Math.PI / 6)) % 2 === 0;
      };
      return [
        [poly([[6.4, 9], [8.2, 9.6], [6, 15.8], [4.2, 14.4]]), 'n'],
        [poly([[9.6, 9], [7.8, 9.6], [10, 15.8], [11.8, 14.4]]), 'N'],
        [rosette, 'n'],
        [both(rosette, ruffle), 'N'],
        [ellipse(8, 6.6, 2.9), 'y'],
        [ellipse(8, 6.6, 1.5), 'Y'],
      ];
    },
  },
  {
    id: 'pumpkin', name: 'Pumpkin',
    fact: 'Every October, pumpkin patches and corn mazes pop up across Iowa.',
    bg: 's', legend: { s: SKY, h: '#e9c46a', o: '#e9781f', O: '#ff9f3d', g: '#4a7a2a', G: '#6cc24a' },
    layers: () => [
      [rect(0, 14, 16, 16), 'h'],
      [ellipse(5.2, 10, 3.6, 4.3), 'o'],
      [ellipse(10.8, 10, 3.6, 4.3), 'o'],
      [ellipse(8, 10, 3.2, 4.7), 'O'],
      [rect(7.3, 3.8, 8.7, 6.2), 'g'],
      [ellipse(10.2, 4.8, 1.8, 0.9), 'G'],
    ],
  },
  {
    id: 'snowman', name: 'Snowman',
    fact: 'Northern Iowa often gets 30 inches of snow or more in a winter.',
    bg: 'n', legend: { n: '#3f5fa8', m: '#cfe3f5', w: '#ffffff', k: '#1e1e1e', r: '#e5383b', o: '#ff8a1f' },
    layers: () => [
      [rect(1.5, 13.6, 14.5, 15.8), 'm'],
      [ellipse(8, 12, 4.3, 3.5), 'w'],
      [ellipse(8, 7.6, 3.3, 2.9), 'w'],
      [ellipse(8, 3.9, 2.5, 2.3), 'w'],
      [rect(6.2, 0.4, 9.8, 2.2), 'k'],
      [rect(5.2, 1.9, 10.8, 2.8), 'k'],
      [rect(5.4, 5.4, 10.6, 6.5), 'r'],
      [poly([[8, 3.6], [11, 4.2], [8, 4.8]]), 'o'],
      [ellipse(7.1, 3.2, 0.55), 'k'],
      [ellipse(8.9, 3.2, 0.55), 'k'],
      [ellipse(8, 7.6, 0.6), 'k'],
      [ellipse(8, 9.4, 0.6), 'k'],
    ],
  },
  {
    id: 'walleye', name: 'Walleye',
    fact: "Walleye are a favorite catch in the Iowa Great Lakes and along the Mississippi River.",
    bg: 'n', legend: { n: '#2f86de', c: '#9fe3ff', y: '#c9a83a', Y: '#8a7a2a', w: '#f2eac2', k: '#1e1e1e' },
    layers: () => {
      const body = ellipse(7.6, 8.4, 6.2, 3.1);
      return [
        [ellipse(2.6, 2.6, 0.8), 'c'],
        [ellipse(4.4, 1.2, 0.6), 'c'],
        [poly([[13, 8.4], [15.9, 5.4], [15.9, 11.4]]), 'y'],
        [poly([[5, 6], [7.2, 3.6], [10.4, 6]]), 'Y'],
        [body, 'y'],
        [both(body, (u, v) => Math.floor(u) % 3 === 0 && v < 8.4), 'Y'],
        [both(body, ellipse(7.6, 10, 5.2, 1.5)), 'w'],
        [ellipse(3.6, 7.6, 1.1), 'w'],
        [ellipse(3.4, 7.6, 0.55), 'k'],
      ];
    },
  },
  {
    id: 'popcorn', name: 'Popcorn',
    fact: 'Sac City, Iowa, once made one of the largest popcorn balls in the world.',
    bg: 's', legend: { s: SKY, r: '#e5383b', w: '#ffffff', c: '#fff3c4', y: '#ffd23f' },
    layers: () => {
      const box = poly([[3.4, 7], [12.6, 7], [11.2, 15.8], [4.8, 15.8]]);
      return [
        [any(ellipse(5, 6, 1.7), ellipse(7.4, 4.8, 1.9), ellipse(10.2, 5.8, 1.8), ellipse(8.4, 2.6, 1.6), ellipse(5.6, 3.4, 1.4), ellipse(11.2, 3.4, 1.4)), 'c'],
        [any(ellipse(7, 5.2, 0.6), ellipse(10.4, 6.2, 0.6), ellipse(8.6, 2.6, 0.6)), 'y'],
        [both(box, (u) => Math.floor(u / 1.6) % 2 === 0), 'r'],
        [both(box, (u) => Math.floor(u / 1.6) % 2 === 1), 'w'],
      ];
    },
  },
  {
    id: 'baseball', name: 'Baseball',
    fact: 'The Field of Dreams baseball diamond in Dyersville was built for the 1989 movie.',
    bg: 'g', legend: { g: '#4caf50', w: '#ffffff', m: '#d8d8d8', r: '#e5383b' },
    layers: () => {
      const ball = ellipse(8, 8, 6.6);
      return [
        [ball, 'w'],
        [ring(8, 8, 5.9, 6.6), 'm'],
        [both(ball, ring(0.6, 8, 4.4, 5.4)), 'r'],
        [both(ball, ring(15.4, 8, 4.4, 5.4)), 'r'],
      ];
    },
  },
  {
    id: 'tulip', name: 'Tulip',
    fact: "Pella's Tulip Time festival has celebrated the town's Dutch heritage since 1935.",
    bg: 's', legend: { s: SKY, G: '#2e7d32', g: '#4caf50', r: '#e5383b', R: '#b8222b' },
    layers: () => {
      const flower = any(both(ellipse(8, 6, 3.7), (u, v) => v >= 5), poly([[4.3, 6], [4.5, 1.4], [6.6, 3.8], [8, 0.8], [9.4, 3.8], [11.5, 1.4], [11.7, 6]]));
      return [
        [rect(7.3, 8.6, 8.7, 16), 'G'],
        [poly([[7.6, 15], [3.2, 9.4], [5, 9.2], [7.8, 12.8]]), 'g'],
        [poly([[8.4, 15], [12.8, 9.4], [11, 9.2], [8.2, 12.8]]), 'g'],
        [flower, 'r'],
        [both(flower, (u, v) => Math.abs(u - 8) < 0.9 && v < 6), 'R'],
      ];
    },
  },
  {
    id: 'monarch', name: 'Monarch Butterfly',
    fact: 'Monarch butterflies pass through Iowa every fall on their way to Mexico.',
    bg: 'b', legend: { b: '#c8f0a0', k: '#1e1e1e', o: '#f28c28', w: '#ffffff' },
    layers: () => {
      const wings = [ellipse(4.6, 5.6, 3.7, 3.3), ellipse(11.4, 5.6, 3.7, 3.3), ellipse(5.4, 10.6, 2.9, 2.7), ellipse(10.6, 10.6, 2.9, 2.7)];
      const outer = any(...wings);
      const inner = any(ellipse(4.6, 5.6, 2.7, 2.3), ellipse(11.4, 5.6, 2.7, 2.3), ellipse(5.4, 10.6, 1.9, 1.7), ellipse(10.6, 10.6, 1.9, 1.7));
      return [
        [outer, 'k'],
        [inner, 'o'],
        [both(outer, (u, v) => !inner(u, v) && (Math.floor(u) + Math.floor(v)) % 3 === 0), 'w'],
        [ellipse(8, 8, 0.9, 5), 'k'],
        [line(8, 3.4, 6.2, 0.6, 0.8), 'k'],
        [line(8, 3.4, 9.8, 0.6, 0.8), 'k'],
      ];
    },
  },
  {
    id: 'apple', name: 'Delicious Apple',
    fact: 'The Delicious apple was discovered on a farm near Peru, Iowa, in the 1870s.',
    bg: 's', legend: { s: SKY, r: '#c8102e', R: '#ff6b6b', k: '#6b3a1e', g: '#4caf50' },
    layers: () => [
      [any(ellipse(6, 9.4, 4.1, 4.7), ellipse(10, 9.4, 4.1, 4.7)), 'r'],
      [ellipse(5.2, 7.6, 1, 1.7), 'R'],
      [line(8, 5.4, 8.8, 2.2, 1.1), 'k'],
      [ellipse(10.6, 3.2, 2.1, 1.1), 'g'],
    ],
  },
  {
    id: 'wind-turbine', name: 'Wind Turbine',
    fact: 'Iowa gets more than half of its electricity from wind power.',
    bg: 's', legend: { s: SKY, g: '#6cc24a', G: '#4f9a3a', w: '#ffffff', m: '#c8d2dc' },
    layers: () => [
      [rect(0, 13.4, 16, 16), 'g'],
      [both(rect(0, 13.4, 16, 16), (u) => Math.floor(u / 2) % 2 === 0), 'G'],
      [line(13, 13.4, 13, 8.6, 0.9), 'm'],
      [line(13, 8.6, 13, 5.6, 0.8), 'm'],
      [line(13, 8.6, 10.6, 10, 0.8), 'm'],
      [line(13, 8.6, 15.4, 10, 0.8), 'm'],
      [poly([[7, 15], [9, 15], [8.5, 6], [7.5, 6]]), 'w'],
      [line(8, 5.6, 8, 0.2, 1.3), 'w'],
      [line(8, 5.6, 3.3, 8.3, 1.3), 'w'],
      [line(8, 5.6, 12.7, 8.3, 1.3), 'w'],
      [ellipse(8, 5.6, 1), 'w'],
    ],
  },
  {
    id: 'hay-bales', name: 'Hay Bales',
    fact: 'Iowa farmers bale hay through the summer to feed their cattle all winter.',
    bg: 's', legend: { s: SKY, h: '#d9b45a', H: '#efcf7a', b: '#b98b2f' },
    layers: () => [
      [rect(0, 10.6, 16, 16), 'h'],
      [ellipse(12.6, 11, 3.1), 'H'],
      [ring(12.6, 11, 1.4, 2), 'b'],
      [ellipse(6.2, 10.4, 4.7, 4.5), 'H'],
      [ring(6.2, 10.4, 2.1, 2.9), 'b'],
      [ellipse(6.2, 10.4, 0.9), 'b'],
    ],
  },
  {
    id: 'wagon', name: 'Covered Wagon',
    fact: 'Pioneers traveling the Mormon Trail crossed southern Iowa in 1846.',
    bg: 's', legend: { s: SKY, g: '#6cc24a', w: '#f4ecd8', m: '#cdbf9e', b: '#8d5a34', k: '#3a2a1a' },
    layers: () => {
      const bonnet = both(ellipse(8, 6.8, 6.2, 4.8), (u, v) => v <= 9);
      return [
        [rect(0, 13, 16, 16), 'g'],
        [bonnet, 'w'],
        [both(bonnet, (u) => Math.floor(u) % 3 === 0), 'm'],
        [rect(1.8, 8.8, 14.2, 11.2), 'b'],
        [ring(4.4, 12, 1.2, 2.5), 'k'],
        [ring(11.6, 12, 1.2, 2.5), 'k'],
        [ellipse(4.4, 12, 0.7), 'b'],
        [ellipse(11.6, 12, 0.7), 'b'],
      ];
    },
  },
  {
    id: 'train', name: 'Steam Train',
    fact: 'In 1881, 15-year-old Kate Shelley of Boone County braved a storm to warn a train of a washed-out bridge.',
    bg: 's', legend: { s: SKY, a: '#8a8f96', k: '#2b2f3a', r: '#c8102e', R: '#e5383b', c: '#c9ecff', y: '#ffd23f', w: '#ffffff' },
    layers: () => [
      [rect(0, 14.4, 16, 16), 'a'],
      [both(rect(0, 14.4, 16, 16), (u) => Math.floor(u) % 2 === 0), 'k'],
      [ellipse(11.4, 1.8, 1.7, 1.2), 'w'],
      [ellipse(14, 1, 1.3, 0.9), 'w'],
      [rect(4, 7, 12.6, 11), 'k'],
      [ellipse(12.6, 9, 1.1, 2), 'k'],
      [rect(10, 3.4, 11.6, 7), 'k'],
      [rect(4, 8.6, 12.6, 9.3), 'y'],
      [rect(1.4, 4.8, 5.4, 11.4), 'r'],
      [rect(2.2, 5.6, 4.6, 7.6), 'c'],
      [rect(0.8, 3.9, 6, 4.9), 'k'],
      [poly([[12.6, 11], [15.6, 13.8], [12.6, 13.8]]), 'r'],
      [ellipse(4, 12.6, 1.9), 'R'],
      [ellipse(8, 12.6, 1.9), 'R'],
      [ellipse(11.2, 13, 1.3), 'R'],
    ],
  },
  {
    id: 'morel', name: 'Morel Mushroom',
    fact: 'Every May, Iowans guard their secret timber spots while hunting prized spring morel mushrooms.',
    bg: '.', legend: { s: '#f5ead2', S: '#dfd0b0', c: '#d8a15a', p: '#6e431f', g: '#5cb85c' },
    layers: () => {
      const cap = any(ellipse(8, 6.6, 4.3, 4.4), poly([[4.6, 7.4], [8, 0.8], [11.4, 7.4]]));
      return [
        [ellipse(5.2, 14.6, 2.2, 1), 'g'],
        [ellipse(10.8, 14.6, 2.2, 1), 'g'],
        [poly([[5.8, 9.8], [10.2, 9.8], [10.8, 14.8], [5.2, 14.8]]), 's'],
        [rect(8.4, 10, 10.2, 14.6), 'S'],
        [cap, 'c'],
        [both(cap, (u, v) => (Math.floor(u * 0.95) + Math.floor(v * 0.95)) % 2 === 0 && v > 1.8 && v < 9.8), 'p'],
      ];
    },
  },
  {
    id: 'breakfast-pizza', name: 'Breakfast Pizza',
    fact: 'Warm slices of bacon-and-egg breakfast pizza from the local gas station are an Iowa morning staple.',
    bg: '.', legend: { c: '#d9963c', C: '#b8742a', y: '#ffe14d', w: '#fff4c2', r: '#b5333a' },
    layers: () => {
      const slice = poly([[2.2, 3.2], [13.8, 3.2], [8, 15.2]]);
      const crust = both(poly([[1.6, 1.4], [14.4, 1.4], [13.8, 3.8], [2.2, 3.8]]), (u, v) => v <= 3.8);
      return [
        [crust, 'c'],
        [both(crust, (u, v) => v < 2.3), 'C'],
        [slice, 'y'],
        [both(slice, any(ellipse(6.2, 6, 1.5, 1.1), ellipse(9.8, 6.4, 1.4, 1.1), ellipse(8, 9.8, 1.5, 1.2))), 'w'],
        [both(slice, any(rect(4.6, 4.6, 6.2, 5.8), rect(9.4, 4.8, 11, 6), rect(7.2, 7.4, 8.8, 8.6), rect(6.8, 11.2, 8.4, 12.4))), 'r'],
      ];
    },
  },
  {
    id: 'barn-quilt', name: 'Barn Quilt',
    fact: 'Sac and Grundy Counties helped launch the American barn-quilt trail movement across rural barns.',
    bg: '.', legend: { w: '#fff6e6', r: '#d6453b', y: '#ffd23f', n: '#2f6fe0' },
    layers: () => [
      [rect(1.5, 1.5, 14.5, 14.5), 'w'],
      [poly([[8, 2.2], [10.4, 5.6], [8, 8], [5.6, 5.6]]), 'r'],
      [poly([[8, 13.8], [10.4, 10.4], [8, 8], [5.6, 10.4]]), 'r'],
      [poly([[2.2, 8], [5.6, 5.6], [8, 8], [5.6, 10.4]]), 'n'],
      [poly([[13.8, 8], [10.4, 5.6], [8, 8], [10.4, 10.4]]), 'n'],
      [poly([[3.2, 3.2], [6.8, 4.4], [8, 8], [4.4, 6.8]]), 'y'],
      [poly([[12.8, 3.2], [9.2, 4.4], [8, 8], [11.6, 6.8]]), 'y'],
      [poly([[3.2, 12.8], [6.8, 11.6], [8, 8], [4.4, 9.2]]), 'y'],
      [poly([[12.8, 12.8], [9.2, 11.6], [8, 8], [11.6, 9.2]]), 'y'],
    ],
  },
  {
    id: 'corn-dog', name: 'State Fair Corn Dog',
    fact: "Golden hand-dipped corn dogs are classic 'food on a stick' along the Grand Concourse at the Iowa State Fair.",
    bg: '.', legend: { s: '#dfc39a', c: '#e0912d', C: '#b96d1b', y: '#ffe11f' },
    layers: () => {
      const batter = any(line(5.4, 10.6, 12.2, 3.8, 5.2), ellipse(12.2, 3.8, 2.5), ellipse(5.4, 10.6, 2.5));
      return [
        [line(1.6, 14.4, 6.2, 9.8, 2.1), 's'],
        [batter, 'c'],
        [both(batter, (u, v) => u + v - 16 > 1.8 || u - v > 7.6), 'C'],
        [
          both(
            batter,
            (u, v) => {
              const along = (u - 5.4) * 0.707 - (v - 10.6) * 0.707;
              const across = (u - 5.4) * 0.707 + (v - 10.6) * 0.707;
              return along > 0.6 && along < 9.2 && Math.abs(across - Math.sin(along * 1.5) * 1.1) < 0.7;
            },
          ),
          'y',
        ],
      ];
    },
  },
  {
    id: 'maid-rite', name: 'Loose-Meat Sandwich',
    fact: 'The loose-meat sandwich — seasoned crumbled beef on a warm steamed bun — was invented in Muscatine, Iowa, in 1926.',
    bg: '.', legend: { u: '#e8b46a', U: '#c98f42', b: '#7a4928', B: '#522f18', y: '#ffd23f', g: '#5cb85c' },
    layers: () => {
      const topBun = both(ellipse(8, 6.8, 6, 4.4), (u, v) => v <= 7.4);
      const filling = ellipse(8, 9.2, 6.2, 2.1);
      return [
        [ellipse(8, 11.4, 5.8, 2), 'U'],
        [filling, 'b'],
        [both(filling, (u, v) => (Math.floor(u) + Math.floor(v)) % 2 === 0), 'B'],
        [ellipse(5.8, 8.2, 1.8, 0.7), 'g'],
        [ellipse(10.2, 8.2, 1.8, 0.7), 'g'],
        [ellipse(8, 8.3, 2.2, 0.6), 'y'],
        [topBun, 'u'],
      ];
    },
  },
  {
    id: 'butter-cow', name: 'Butter Cow',
    fact: "Carved inside a 40-degree cooler, the Iowa State Fair's life-size Butter Cow uses 600 pounds of Iowa butter.",
    bg: '.', legend: { y: '#ffe066', Y: '#ecc032', d: '#c99412', b: '#8d5a34' },
    layers: () => [
      [rect(2, 13.6, 14, 15.2), 'b'],
      [rect(4.2, 10.4, 5.8, 13.8), 'Y'],
      [rect(10.2, 10.4, 11.8, 13.8), 'Y'],
      [ellipse(7.8, 8.6, 4.8, 2.9), 'y'],
      [ellipse(12.2, 5.8, 2.3, 2), 'y'],
      [ellipse(13.8, 6.4, 1.3, 1.1), 'Y'],
      [ellipse(11.6, 3.8, 1, 0.6), 'd'],
      [line(3.2, 7.8, 2, 11.4, 0.9), 'd'],
      [ellipse(8.2, 10.8, 1.6, 1), 'Y'],
    ],
  },
];

/* ---------- rasterize (cut-out silhouette on open ground '.', with 1-cell margin for contours) ---------- */
function rasterize(picture, size) {
  const layers = picture.layers();
  const inner = size - 2;
  const scale = 16 / inner;
  const rows = [];
  for (let y = 0; y < size; y += 1) {
    let row = '';
    for (let x = 0; x < size; x += 1) {
      if (x === 0 || y === 0 || x === size - 1 || y === size - 1) {
        row += '.';
        continue;
      }
      const u = (x - 1 + 0.5) * scale;
      const v = (y - 1 + 0.5) * scale;
      let char = '.';
      for (const [shape, color] of layers) if (shape(u, v)) char = color;
      row += char;
    }
    rows.push(row);
  }
  const used = new Set([...rows.join('')].filter((char) => char !== '.'));
  const legend = Object.fromEntries(Object.entries(picture.legend).filter(([char]) => used.has(char)));
  return { rows, legend };
}

const library = {};
for (const picture of PICTURES) {
  for (const char of Object.keys(picture.legend)) {
    if (char.length !== 1) throw new Error(`${picture.id}: legend keys must be one character`);
  }
  library[picture.id] = {
    name: picture.name,
    fact: picture.fact,
    sizes: Object.fromEntries(SIZES.map((size) => [size, rasterize(picture, size)])),
  };
}
await mkdir('src/art', { recursive: true });
await writeFile('src/art/pictures.json', `${JSON.stringify(library)}\n`);
console.log(`Wrote ${PICTURES.length} pictures x ${SIZES.length} sizes to src/art/pictures.json`);

/* ---------- optional contact sheet ---------- */
const previewIndex = process.argv.indexOf('--preview');
if (previewIndex > 0) {
  const out = process.argv[previewIndex + 1];
  const previewSize = Number(process.argv[process.argv.indexOf('--size') + 1]) || 16;
  const cell = 120;
  const columns = 6;
  const tiles = await Promise.all(
    PICTURES.map(async (picture) => {
      const { rows, legend } = library[picture.id].sizes[previewSize];
      const pixels = Buffer.alloc(previewSize * previewSize * 3);
      rows.forEach((row, r) =>
        [...row].forEach((char, c) => {
          const hex = char === '.' ? '#ecd2a4' : legend[char];
          [1, 3, 5].forEach((offset, k) => (pixels[(r * previewSize + c) * 3 + k] = parseInt(hex.slice(offset, offset + 2), 16)));
        }),
      );
      return sharp(pixels, { raw: { width: previewSize, height: previewSize, channels: 3 } })
        .resize(cell - 8, cell - 8, { kernel: 'nearest' })
        .png()
        .toBuffer();
    }),
  );
  await sharp({ create: { width: columns * cell, height: Math.ceil(tiles.length / columns) * cell, channels: 3, background: '#333333' } })
    .composite(tiles.map((input, i) => ({ input, left: (i % columns) * cell + 4, top: Math.floor(i / columns) * cell + 4 })))
    .png()
    .toFile(out);
  console.log(`Preview: ${out}`);
}
