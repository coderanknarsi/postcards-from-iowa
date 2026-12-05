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
  const halfW = MAP_W / INTRO_ZOOM / 2 + 4;
  const halfH = MAP_H / INTRO_ZOOM / 2 + 4;
  const visible = (x: number, y: number) => Math.abs(x - target.cx) < halfW && Math.abs(y - target.cy) < halfH;

  const boxes: Array<[number, number, number, number]> = [];
  const fits = (x: number, baseline: number, text: string, charW: number, h: number, anchor: PlacedLabel['anchor'] = 'middle') => {
    const w = text.length * charW + 1;
    const left = anchor === 'middle' ? x - w / 2 : anchor === 'start' ? x : x - w;
    const box: [number, number, number, number] = [left, baseline - h, left + w, baseline + 1];
    if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return false;
    boxes.push(box);
    return true;
  };
  const placeLabel = (item: MapPlace, charW: number): PlacedLabel | null => {
    const spots: Array<[number, number, PlacedLabel['anchor']]> = [
      [item.x, item.y + 4.6, 'middle'],
      [item.x, item.y - 2.4, 'middle'],
      [item.x + 2.2, item.y + 1.3, 'start'],
      [item.x - 2.2, item.y + 1.3, 'end'],
    ];
    for (const [x, y, anchor] of spots) if (fits(x, y, item.name, charW, 3.6, anchor)) return { place: item, x, y, anchor };
    return null;
  };

  const counties = iowaMap.counties.filter((item) => visible(item.cx, item.cy));
  const candidates = iowaMap.places
    .filter((item) => visible(item.x, item.y))
    .sort((a, b) => RANK[a.kind as keyof typeof RANK] - RANK[b.kind as keyof typeof RANK]);
  // County seat markers are never covered by other labels.
  for (const item of candidates) {
    if (item.kind === 'capital' || item.kind === 'seat') boxes.push([item.x - 1, item.y - 1, item.x + 1, item.y + 1]);
  }

  const places: PlacedLabel[] = [];
  const add = (kinds: string[], charW: number, own: boolean) => {
    for (const item of candidates) {
      if (!kinds.includes(item.kind) || (item.county === target.name) !== own) continue;
      const label = placeLabel(item, charW);
      if (label) places.push(label);
    }
  };
  const shownCounties: PlacedCountyLabel[] = [];
  add(['capital', 'seat'], 2.2, true);
  add(['landmark'], 1.8, true);
  // The county's own name may shift up or down to make room.
  for (const dy of [0, 7, -7, 12, -12]) {
    if (fits(target.cx, target.labelY + dy, target.name, 3.6, 4.4)) {
      shownCounties.push({ county: target, y: target.labelY + dy });
      break;
    }
  }
  add(['town'], 1.8, true);
  add(['capital', 'seat'], 2.2, false);
  for (const item of counties) {
    if (item !== target && fits(item.cx, item.labelY, item.name, 3, 3.6)) shownCounties.push({ county: item, y: item.labelY });
  }
  add(['landmark'], 1.8, false);
  add(['town'], 1.8, false);
  return { counties: shownCounties, places };
}
