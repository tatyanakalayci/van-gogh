import type { Period, Work } from "@/content/types";
import { DESIGN_WIDTH, PLATE_WIDTH, ROW_HEIGHT, type Strip, type StripItem } from "./layout";

/**
 * Zoomed Works: the clicked row becomes a thin black-and-white strip at the
 * top, and a big ribbon of works runs through the middle of the screen.
 * Sizes are design units (1920-wide Figma frame).
 */
export const STRIP_HEIGHT = 60;
export const STRIP_K = STRIP_HEIGHT / ROW_HEIGHT;
/** how far the neighbouring works reach in from the screen edges */
export const PEEK = 126;
export const STAGE_TOP = 200;
export const STAGE_MAX = 680;
/** room kept under the big works for the caption and the biography line */
export const STAGE_BOTTOM_ROOM = 200;
/** width of the period title card in the big ribbon */
export const TITLE_CARD_W = 1100;

export type BigItem = {
  kind: "title" | "work";
  /** the matching item of the small strip */
  src: StripItem;
  period: Period;
  work?: Work;
  /** width in design units */
  w: number;
  /** centre along the ribbon, in design units */
  c: number;
};

export type Carousel = { items: BigItem[]; length: number; indexOf: Map<StripItem, number> };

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

/**
 * The big ribbon: [title card][works…] per period, looping. Neighbours are
 * spaced so that, whatever their size, they peek in by about PEEK from the edges.
 */
export function buildCarousel(strip: Strip, stageH: number): Carousel {
  const items: BigItem[] = [];
  for (const it of strip.items) {
    if (it.kind === "label") items.push({ kind: "title", src: it, period: it.period, w: TITLE_CARD_W, c: 0 });
    else if (it.kind === "work")
      items.push({ kind: "work", src: it, period: it.period, work: it.work, w: it.work.aspect * stageH, c: 0 });
  }
  const half = DESIGN_WIDTH / 2 - PEEK;
  let c = 0;
  for (let i = 0; i < items.length; i++) {
    items[i].c = c;
    const next = items[(i + 1) % items.length];
    c += half + (items[i].w + next.w) / 4;
  }
  return { items, length: c, indexOf: new Map(items.map((b, i) => [b.src, i])) };
}

export const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Which two items a ribbon position falls between: index i and fraction f towards i+1. */
export function locate(car: Carousel, pos: number) {
  const p = mod(pos, car.length);
  const { items } = car;
  let lo = 0;
  let hi = items.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (items[mid].c <= p) lo = mid;
    else hi = mid - 1;
  }
  const next = lo + 1 < items.length ? items[lo + 1].c : car.length;
  return { i: lo, f: (p - items[lo].c) / (next - items[lo].c) };
}

/** Ribbon position of item `i` nearest to `near` (the ribbon loops). */
export function centreNear(car: Carousel, i: number, near: number) {
  const c = car.items[i].c;
  return c + Math.round((near - c) / car.length) * car.length;
}

/** Index of the item closest to a ribbon position. */
export function nearestIndex(car: Carousel, pos: number) {
  const { i, f } = locate(car, pos);
  return f < 0.5 ? i : (i + 1) % car.items.length;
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
