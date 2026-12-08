import type { Period, Work } from "@/content/types";

/**
 * All sizes are in "design units": pixels of the 1920px-wide Figma frame.
 * At runtime they are multiplied by scale = viewportWidth / 1920.
 */
export const DESIGN_WIDTH = 1920;
export const ROW_HEIGHT = 96;
export const ROW_PITCH = 156;
export const LABEL_WIDTH = 240;
export const PLATE_WIDTH = 720;

export type StripItem =
  | { kind: "label"; x: number; w: number; period: Period }
  | { kind: "work"; x: number; w: number; period: Period; work: Work; index: number }
  | { kind: "plate"; x: number; w: number };

export type Strip = {
  items: StripItem[];
  length: number;
  plateX: number;
};

/** One endless row: [I. works…][II. works…]…[VII. works…][plate], repeated forever. */
export function buildStrip(periods: Period[]): Strip {
  const items: StripItem[] = [];
  let x = 0;
  let index = 0;
  for (const period of periods) {
    items.push({ kind: "label", x, w: LABEL_WIDTH, period });
    x += LABEL_WIDTH;
    for (const work of period.works) {
      const w = work.aspect * ROW_HEIGHT;
      items.push({ kind: "work", x, w, period, work, index: index++ });
      x += w;
    }
  }
  const plateX = x;
  items.push({ kind: "plate", x, w: PLATE_WIDTH });
  x += PLATE_WIDTH;
  return { items, length: x, plateX };
}

export type Placed = {
  item: StripItem;
  /** screen position in CSS pixels */
  x: number;
  y: number;
  w: number;
  h: number;
  row: number;
};

/**
 * Rows are copies of the same strip. Each row below is shifted forward by one
 * screen width, so whatever leaves the left edge of a row re-enters at the
 * right edge of the row above it.
 */
export function placeItems(
  strip: Strip,
  offset: number,
  viewW: number,
  viewH: number,
): Placed[] {
  const s = viewW / DESIGN_WIDTH;
  const rowH = ROW_HEIGHT * s;
  const pitch = ROW_PITCH * s;
  const centerY = viewH / 2 - rowH / 2;
  const above = Math.ceil(centerY / pitch) + 1;
  const below = Math.ceil((viewH - centerY) / pitch) + 1;
  const L = strip.length;
  const out: Placed[] = [];

  for (let row = -above; row <= below; row++) {
    const y = centerY + row * pitch;
    if (y > viewH || y + rowH < 0) continue;
    const base = offset + row * DESIGN_WIDTH;
    for (const item of strip.items) {
      let rel = (item.x - base) % L;
      if (rel < 0) rel += L;
      // an item may straddle the loop seam: try both copies
      for (const r of [rel, rel - L]) {
        const sx = r * s;
        const sw = item.w * s;
        if (sx < viewW && sx + sw > 0) {
          out.push({ item, x: sx, y, w: sw, h: rowH, row });
        }
      }
    }
  }
  return out;
}

/** Offset that puts the plate of the middle row in the centre of the screen. */
export function initialOffset(strip: Strip): number {
  return strip.plateX - (DESIGN_WIDTH - PLATE_WIDTH) / 2;
}
