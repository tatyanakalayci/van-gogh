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
};

/**
 * Rows are copies of the same strip. Each row below is shifted forward by one
 * screen width, so whatever leaves the left edge of a row re-enters at the
 * right edge of the row above it.
 */
export type Lag = {
  /** smoothed scroll offset */
  current: number;
  /** how far the smoothed offset trails the target, already clamped (design units) */
  spread: number;
};

/**
 * Rows are copies of the same strip. Each row below is shifted forward by one
 * screen width, so whatever leaves the left edge of a row re-enters at the
 * right edge of the row above it.
 *
 * "Snake" motion: every item has its own offset. Items near the head of the
 * snake (where the motion leads) run ahead, items near the tail trail behind,
 * proportionally to `spread`. When scrolling stops, spread goes to 0 and
 * everything settles back into a tight row. The snake coordinate is continuous
 * across the row wrap, so an item moving from one row to the next keeps its lag.
 */
export function placeItems(
  strip: Strip,
  target: number,
  viewW: number,
  viewH: number,
  lag: Lag = { current: target, spread: 0 },
): Placed[] {
  const s = viewW / DESIGN_WIDTH;
  const rowH = ROW_HEIGHT * s;
  const pitch = ROW_PITCH * s;
  const centerY = viewH / 2 - rowH / 2;
  const above = Math.ceil(centerY / pitch) + 1;
  const below = Math.ceil((viewH - centerY) / pitch) + 1;
  const L = strip.length;
  const out: Placed[] = [];
  const snakeLen = (above + below + 1) * DESIGN_WIDTH;
  const forward = lag.spread >= 0;

  for (let row = -above; row <= below; row++) {
    const y = centerY + row * pitch;
    if (y > viewH || y + rowH < 0) continue;
    for (const item of strip.items) {
      // where the item sits with no lag, to know its place along the snake
      let rel0 = (item.x - (target + row * DESIGN_WIDTH)) % L;
      if (rel0 < 0) rel0 += L;
      if (rel0 > L / 2) rel0 -= L;
      let t = ((row + above) * DESIGN_WIDTH + rel0 + item.w / 2) / snakeLen;
      t = Math.min(1, Math.max(0, t));
      // head = where motion leads: top-left when moving forward, bottom-right when moving back
      const k = forward ? t : 1 - t;
      const weight = 0.45 - 1.25 * k * k; // head runs ahead (+), tail trails (−)
      const offset = lag.current + lag.spread * weight;
      let rel = (item.x - (offset + row * DESIGN_WIDTH)) % L;
      if (rel < 0) rel += L;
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

/** Offset that puts the portrait of the middle row in the centre of the screen. */
export function initialOffset(strip: Strip): number {
  return strip.plateX + PLATE_PIVOT - DESIGN_WIDTH / 2;
}
