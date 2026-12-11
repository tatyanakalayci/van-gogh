import type { Period, Work } from "@/content/types";

/**
 * All sizes are in "design units": pixels of the 1920px-wide Figma frame.
 * At runtime they are multiplied by scale = viewportWidth / 1920.
 */
export const DESIGN_WIDTH = 1920;
export const ROW_HEIGHT = 96;
export const ROW_PITCH = 156;
export const LABEL_WIDTH = 240;
export const PLATE_WIDTH = 960;
/** x of the portrait's centre inside the plate; the plate is drawn around it */
export const PLATE_PIVOT = 600;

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
  /** 0 = colour, 1 = black and white */
  gray?: number;
  alpha?: number;
  /** only the part between these y (CSS px) is shown: reveal through a mask */
  clip?: [number, number];
  /** ask for a sharp copy this many pixels tall (big ribbon) */
  hiRes?: number;
};

/**
 * Rows are copies of the same strip. Each row below is shifted forward by one
 * screen width, so whatever leaves the left edge of a row re-enters at the
 * right edge of the row above it.
 */
/** Rows shown for a viewport: ranks 0..count-1, rank `centre` is the row with the plate. */
export function rowRange(viewW: number, viewH: number) {
  const s = viewW / DESIGN_WIDTH;
  const rowH = ROW_HEIGHT * s;
  const pitch = ROW_PITCH * s;
  const centerY = viewH / 2 - rowH / 2;
  const above = Math.ceil(centerY / pitch) + 1;
  const below = Math.ceil((viewH - centerY) / pitch) + 1;
  return { s, rowH, pitch, centerY, above, count: above + below + 1 };
}

/**
 * Rows are copies of the same strip. Each row below is shifted forward by one
 * screen width, so whatever leaves the left edge of a row re-enters at the
 * right edge of the row above it.
 *
 * Every row has its own scroll offset (`offsetOf(rank)`), so rows can trail
 * one another while moving and line up again when scrolling stops.
 */
export function placeItems(
  strip: Strip,
  viewW: number,
  viewH: number,
  offsetOf: (rank: number) => number,
  /** also include items this many CSS px beyond the screen edges (for preloading) */
  margin = 0,
): Placed[] {
  const { s, rowH, pitch, centerY, above, count } = rowRange(viewW, viewH);
  const L = strip.length;
  const out: Placed[] = [];
  for (let rank = 0; rank < count; rank++) {
    const row = rank - above;
    const y = centerY + row * pitch;
    if (y > viewH + margin || y + rowH < -margin) continue;
    const offset = offsetOf(rank);
    for (const item of strip.items) {
      let rel = (item.x - (offset + row * DESIGN_WIDTH)) % L;
      if (rel < 0) rel += L;
      for (const r of [rel, rel - L]) {
        const sx = r * s;
        const sw = item.w * s;
        if (sx < viewW + margin && sx + sw > -margin) {
          out.push({ item, x: sx, y, w: sw, h: rowH, row });
        }
      }
    }
  }
  return out;
}

/** Offset that puts the portrait of the middle row in the centre of the screen. */
export function initialOffset(strip: Strip): number {
  return strip.plateX + PLATE_PIVOT - DESIGN_WIDTH / 2;
}
