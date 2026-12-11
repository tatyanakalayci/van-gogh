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

/** Row sizes for a viewport, in CSS px. Row 0 sits in the middle of the screen when vy = 0. */
export function rowRange(viewW: number, viewH: number) {
  const s = viewW / DESIGN_WIDTH;
  const rowH = ROW_HEIGHT * s;
  const pitch = ROW_PITCH * s;
  const centerY = viewH / 2 - rowH / 2;
  return { s, rowH, pitch, centerY };
}

/** Screen y (CSS px) of row r for a vertical scroll position vy (design units). */
export function rowY(r: number, viewW: number, viewH: number, vy: number) {
  const { s, pitch, centerY } = rowRange(viewW, viewH);
  return centerY + r * pitch - vy * s;
}

/** First and last row on screen (or within `margin` CSS px of it). */
export function visibleRows(viewW: number, viewH: number, vy: number, margin = 0): [number, number] {
  const { s, rowH, pitch, centerY } = rowRange(viewW, viewH);
  const first = Math.ceil((-margin - rowH - centerY + vy * s) / pitch);
  const last = Math.floor((viewH + margin - centerY + vy * s) / pitch);
  return [first, last];
}

/**
 * Rows are copies of the same strip, endless up and down. Each row below is
 * shifted forward by one screen width, so whatever leaves the left edge of a
 * row re-enters at the right edge of the row above it.
 *
 * Every row has its own horizontal offset (`offsetOf(row)`), so rows can trail
 * one another while moving and line up again when they stop. `vy` is the
 * vertical scroll position in design units.
 */
export function placeItems(
  strip: Strip,
  viewW: number,
  viewH: number,
  offsetOf: (row: number) => number,
  vy: number,
  /** also include items this many CSS px beyond the screen edges (for preloading) */
  margin = 0,
): Placed[] {
  const { s, rowH } = rowRange(viewW, viewH);
  const L = strip.length;
  const out: Placed[] = [];
  const [first, last] = visibleRows(viewW, viewH, vy, margin);
  for (let row = first; row <= last; row++) {
    const y = rowY(row, viewW, viewH, vy);
    const offset = offsetOf(row);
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
