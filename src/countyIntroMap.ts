import iowaMap from './iowa-map.json';

export type MapCounty = (typeof iowaMap.counties)[number];
export type MapPlace = (typeof iowaMap.places)[number];
export interface PlacedLabel {
  place: MapPlace;
  /** Label anchor: below the marker by default; above, right, or left of it when crowded. */
  x: number;
  y: number;
  anchor: 'middle' | 'start' | 'end';
}
export interface PlacedCountyLabel {
  county: MapCounty;
  y: number;
}

export const MAP_W = iowaMap.width;
export const MAP_H = iowaMap.height;
/** The county intro zooms this far, so the county fills roughly a third of the map's width. */
export const INTRO_ZOOM = 3.4;

const RANK = { capital: 0, seat: 1, landmark: 2, town: 3 } as const;

export function findMapCounty(county: string): MapCounty | null {
  const name = county.replace(/\s+County$/i, '').trim().toLowerCase();
  return iowaMap.counties.find((item) => item.name.toLowerCase() === name) ?? null;
}

/**
 * Labels for the zoomed-in county intro. Placed greedily, most important first: this county's seat and landmarks,
 * its name, its towns, then neighboring seats, county names, landmarks, and towns. A label that would overlap an
 * earlier one tries other spots around its marker, then is dropped.
 */
export function introLabels(target: MapCounty): { counties: PlacedCountyLabel[]; places: PlacedLabel[] } {
  const halfW = MAP_W / INTRO_ZOOM / 2;
  const halfH = MAP_H / INTRO_ZOOM / 2;
  // Safe viewport bounds inside the zoomed `.county-intro-stage` (keep labels inside the visible zoomed frame without clipping).
  const safeMinX = Math.max(1, target.cx - halfW + 2);
  const safeMaxX = Math.min(MAP_W - 1, target.cx + halfW - 2);
  const safeMinY = Math.max(1, target.cy - halfH + 2);
  const safeMaxY = Math.min(MAP_H - 1, target.cy + halfH - 2);
  const visible = (x: number, y: number) =>
    x >= safeMinX && x <= safeMaxX && y >= safeMinY && y <= safeMaxY;

  const boxes: Array<[number, number, number, number]> = [];
  const fits = (x: number, baseline: number, text: string, charW: number, h: number, anchor: PlacedLabel['anchor'] = 'middle') => {
    const w = text.length * charW + 1.2;
    const left = anchor === 'middle' ? x - w / 2 : anchor === 'start' ? x : x - w;
    const right = left + w;
    const top = baseline - h;
    const bottom = baseline + 1.1;
    if (left < safeMinX || right > safeMaxX || top < safeMinY || bottom > safeMaxY) return false;
    const box: [number, number, number, number] = [left, top, right, bottom];
    if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return false;
    boxes.push(box);
    return true;
  };
  const placeLabel = (item: MapPlace, charW: number, h: number): PlacedLabel | null => {
    const spots: Array<[number, number, PlacedLabel['anchor']]> = [
      [item.x, item.y + 4.6, 'middle'],
      [item.x, item.y - 2.4, 'middle'],
      [item.x + 2.2, item.y + 1.3, 'start'],
      [item.x - 2.2, item.y + 1.3, 'end'],
      [item.x, item.y + 7.4, 'middle'],
      [item.x, item.y - 5.2, 'middle'],
    ];
    for (const [x, y, anchor] of spots) if (fits(x, y, item.name, charW, h, anchor)) return { place: item, x, y, anchor };
    return null;
  };

  const counties = iowaMap.counties.filter((item) => visible(item.cx, item.cy));
  const candidates = iowaMap.places
    .filter((item) => visible(item.x, item.y))
    .sort((a, b) => RANK[a.kind as keyof typeof RANK] - RANK[b.kind as keyof typeof RANK]);
  // Protect county seat & capital markers (and target landmarks) from being covered by text labels.
  for (const item of candidates) {
    if (item.kind === 'capital' || item.kind === 'seat' || (item.kind === 'landmark' && item.county === target.name)) {
      boxes.push([item.x - 1.1, item.y - 1.1, item.x + 1.1, item.y + 1.1]);
    }
  }

  const places: PlacedLabel[] = [];
  const add = (kinds: string[], charW: number, h: number, own: boolean) => {
    for (const item of candidates) {
      if (!kinds.includes(item.kind) || (item.county === target.name) !== own) continue;
      const label = placeLabel(item, charW, h);
      if (label) places.push(label);
    }
  };
  const shownCounties: PlacedCountyLabel[] = [];
  add(['capital', 'seat'], 2.1, 3.8, true);
  add(['landmark'], 1.75, 3.5, true);
  // The county's own name may shift up or down to make room within safe viewport bounds.
  for (const dy of [0, 7, -7, 12, -12, 16, -16]) {
    if (fits(target.cx, target.labelY + dy, target.name, 3.5, 4.6)) {
      shownCounties.push({ county: target, y: target.labelY + dy });
      break;
    }
  }
  add(['town'], 1.75, 3.5, true);
  add(['capital', 'seat'], 2.1, 3.8, false);
  for (const item of counties) {
    if (item !== target && fits(item.cx, item.labelY, item.name, 3.0, 4.0)) shownCounties.push({ county: item, y: item.labelY });
  }
  add(['landmark'], 1.75, 3.5, false);
  add(['town'], 1.75, 3.5, false);
  return { counties: shownCounties, places };
}
