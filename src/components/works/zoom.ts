import type { Period, Work } from "@/content/types";
import { DESIGN_WIDTH, PLATE_WIDTH, ROW_HEIGHT, type Strip, type StripItem } from "./layout";

/**
 * Zoomed Works: the clicked row becomes a thin black-and-white strip at the
 * top, and a big ribbon of works runs through the middle of the screen.
 * Sizes are design units (1920-wide Figma frame).
 */
export const STRIP_HEIGHT = 60;
export const STRIP_K = STRIP_HEIGHT / ROW_HEIGHT;
/** the neighbouring works always peek in from the screen edges by this much */
export const PEEK = 120;
/** gap between a peeking neighbour and the next work beyond it (off screen) */
export const OFF_GAP = 120;
/** widest a big work may be: the screen less the peeks and the same again as air */
export const MAX_W = DESIGN_WIDTH - 4 * PEEK;
export const STAGE_TOP = 200;
export const STAGE_MAX = 680;
/** room kept under the big works for the caption and the biography line */
export const STAGE_BOTTOM_ROOM = 200;
/** width of the period title card (its own module between the peeking works) */
export const TITLE_CARD_W = MAX_W;

export type BigItem = {
  kind: "title" | "work";
  /** the matching item of the small strip */
  src: StripItem;
  period: Period;
  work?: Work;
  /** size in design units */
  w: number;
  h: number;
};

/** The big works turn like pages: position = index of the work in the centre (fractional while turning). */
export type Carousel = { items: BigItem[]; indexOf: Map<StripItem, number> };

/** Height of the big works, in design units, for a viewport. */
export function stageHeight(viewW: number, viewH: number) {
  const s = viewW / DESIGN_WIDTH;
  return Math.max(200, Math.min(STAGE_MAX, viewH / s - STAGE_TOP - STAGE_BOTTOM_ROOM));
}

/** Top of the big works in CSS px: the ribbon sits in the vertical middle of the screen. */
export function stageTopPx(viewW: number, viewH: number) {
  const s = viewW / DESIGN_WIDTH;
  return (viewH - stageHeight(viewW, viewH) * s) / 2;
}

/** [title card][works…] per period, looping. */
export function buildCarousel(strip: Strip, stageH: number): Carousel {
  const items: BigItem[] = [];
  for (const it of strip.items) {
    if (it.kind === "label") items.push({ kind: "title", src: it, period: it.period, w: TITLE_CARD_W, h: stageH });
    else if (it.kind === "work") {
      const w = Math.min(it.work.aspect * stageH, MAX_W);
      items.push({ kind: "work", src: it, period: it.period, work: it.work, w, h: w / it.work.aspect });
    }
  }
  return { items, indexOf: new Map(items.map((b, i) => [b.src, i])) };
}

export const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Which two items a position falls between: index i and fraction f towards i+1. */
export function locate(car: Carousel, pos: number) {
  const n = car.items.length;
  const fl = Math.floor(pos);
  return { i: mod(fl, n), f: pos - fl };
}

/** Position of item `i` nearest to `near` (the works loop). */
export function centreNear(car: Carousel, i: number, near: number) {
  const n = car.items.length;
  return i + Math.round((near - i) / n) * n;
}

/** Index of the item closest to a position. */
export function nearestIndex(car: Carousel, pos: number) {
  return mod(Math.round(pos), car.items.length);
}

/**
 * Left edge (design units) of the item k places from item c, while c is in the centre:
 * c centred, its neighbours peeking in by PEEK, the rest beyond them off screen.
 */
export function pageLeft(car: Carousel, c: number, k: number) {
  const n = car.items.length;
  const w = (j: number) => car.items[mod(j, n)].w;
  if (k === 0) return DESIGN_WIDTH / 2 - w(c) / 2;
  if (k > 0) {
    let x = DESIGN_WIDTH - PEEK;
    for (let m = 2; m <= k; m++) x += w(c + m - 1) + OFF_GAP;
    return x;
  }
  let x = PEEK - w(c - 1);
  for (let m = -2; m >= k; m--) x -= OFF_GAP + w(c + m);
  return x;
}

/** Point of the small strip (design units) that sits under the screen centre for a ribbon position. */
export function stripAnchor(car: Carousel, strip: Strip, pos: number) {
  const { i, f } = locate(car, pos);
  const a = car.items[i].src;
  const j = (i + 1) % car.items.length;
  const b = car.items[j].src;
  const ca = a.x + a.w / 2;
  let cb = b.x + b.w / 2;
  if (j === 0) cb += stripLength(strip, 1);
  return { anchor: ca + (cb - ca) * f, i, f };
}

/** Length of the looping strip while the plate shrinks away (e = 0 full plate, 1 none). */
export function stripLength(strip: Strip, e: number) {
  return strip.plateX + PLATE_WIDTH * (1 - e);
}

export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
