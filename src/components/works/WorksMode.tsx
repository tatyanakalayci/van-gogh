"use client";

import { useEffect, useRef, useState } from "react";
import type { ImageAsset, Period } from "@/content/types";
import {
  buildStrip,
  initialOffset,
  placeItems,
  rowRange,
  rowY,
  visibleRows,
  ROW_PITCH,
  DESIGN_WIDTH,
  PLATE_WIDTH,
  ROW_HEIGHT,
  type Placed,
  type StripItem,
} from "./layout";
import { WorksRenderer } from "./renderer";
import {
  buildCarousel,
  centreNear,
  easeInOut,
  locate,
  mod,
  nearestIndex,
  pageLeft,
  smoothstep,
  stageHeight,
  stripAnchor,
  stripLength,
  stageTopPx,
  STRIP_K,
  type BigItem,
  type Carousel,
} from "./zoom";
import styles from "./WorksMode.module.css";

type Props = {
  periods: Period[];
  portrait?: ImageAsset | null;
  onSwitchMode?: () => void;
  /** "Read chapter" under the zoomed works */
  onOpenBiography?: (periodId: string) => void;
};

/** Default portrait (Self-Portrait with Straw Hat) used until one is set in the admin. */
const portraitFallback = "/portrait.jpg";

const WHEEL_SPEED = 1.0;
/** after a throw, the grid keeps going as far as it would move in this time */
const GLIDE_MS = 220;
/** vertical movement glides at this rate (share of the distance per frame at 60 fps) */
const EASE_VERTICAL = 0.12;
/**
 * Each row glides towards the scroll position on its own. The top row is the
 * quickest, each row below a little slower, so the rows trail one another
 * while moving and line up again when scrolling stops. Values are "share of
 * the remaining distance covered per frame at 60 fps".
 */
const EASE_HEAD = 0.085;
const EASE_TAIL = 0.04;
/** zoomed ribbon: how quickly it glides to the scroll position */
const EASE_BIG = 0.1;
const OPEN_MS = 1100;
const CLOSE_MS = 900;

type Mode = "works" | "opening" | "zoom" | "closing";
/** row number given to the items of the small strip in zoomed works */
const STRIP_ROW = -1000;
const RIBBON_ROW = -2000;
/** strip: share of its time by which the pictures at the edges start later than those in the middle */
const WAVE_SPREAD = 0.35;
const STRIP_DELAY_MS = 550;
/** how far (share of the strip height) the strip pictures float up while appearing */
const STRIP_FLOAT = 0.7;
/** rows leaving for the zoomed works: extra delay of the row next to the clicked one */
const ROW_LAG = 0.12;
const STRIP_IN_MS = 750;
const STRIP_OUT_MS = 450;

/** Sizes of the big copies, in steps so the CDN can cache them. */
const BIG_SIZES = [600, 800, 1000, 1200, 1600, 2000];

/** Caption of a big work: the title, and the year on the line below. */
const captionOf = (b: BigItem) => {
  if (!b.work) return { title: "", year: "" };
  const { title, year } = b.work;
  if (!year) return { title, year: "" };
  // a year already written at the end of the title moves to the line below
  const end = title.trim().match(new RegExp(`^(.*?)[,\\s]+${year.replace(/[^\\w]/g, "\\$&")}$`));
  if (end) return { title: end[1], year };
  return { title, year: title.includes(year) ? "" : year };
};
/** short words that stay lower case inside a title */
const SMALL_WORDS = new Set(["a", "an", "and", "as", "at", "but", "by", "for", "in", "nor", "of", "on", "or", "the", "to", "with", "van"]);
/** Title Case for the chapter cards: "Childhood and the search for vocation" → "Childhood and the Search for Vocation". */
const titleCase = (t: string) =>
  t.replace(/[\p{L}'’]+/gu, (w, at: number) => {
    // small words stay lower case, also at the start of a second line ("the Search…")
    if (at > 0 && SMALL_WORDS.has(w.toLowerCase())) return w.toLowerCase();
    return w[0].toUpperCase() + w.slice(1);
  });
/** turning one page takes this long; jumps further away a little longer */
const PAGE_MS = 750;
/** wheel: this much scrolling turns a page; then it waits for the wheel to stop */
const WHEEL_PAGE = 40;
const WHEEL_QUIET_MS = 220;

export default function WorksMode({ periods, portrait, onSwitchMode, onOpenBiography }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<HTMLDivElement>(null);
  const [toast, setToast] = useState<string | null>(null);
  const callbacks = useRef({ onSwitchMode, onOpenBiography });
  useEffect(() => {
    callbacks.current = { onSwitchMode, onOpenBiography };
  }, [onSwitchMode, onOpenBiography]);

  useEffect(() => {
    const root = rootRef.current!;
    const overlay = overlayRef.current!;
    const zoom = zoomRef.current!;
    const strip = buildStrip(periods);
    const periodIndex = new Map(periods.map((p, i) => [p.id, i]));
    const periodOf = (id: string) => periodIndex.get(id) ?? 0;
    const renderer = new WorksRenderer(root);
    root.insertBefore(renderer.canvas, overlay);

    let viewW = root.clientWidth;
    let viewH = root.clientHeight;
    let target = initialOffset(strip);
    // vertical position (design units): the grid is endless up and down too
    let vy = 0;
    let vyTarget = 0;
    // one smoothed horizontal offset per row (by row number); a row coming into view starts where its neighbour is
    const rowOffsets = new Map<number, number>([[0, target]]);
    const offsetOf = (row: number) => rowOffsets.get(row) ?? rowOffsets.get(row - 1) ?? rowOffsets.get(row + 1) ?? target;
    let pointer: { x: number; y: number } | null = null;
    let placed: Placed[] = [];
    let raf = 0;
    let dirty = true;

    // ---- zoomed works state
    let mode: Mode = "works";
    let modeStart = 0;
    let e = 0; // 0 = rows, 1 = zoomed
    let zoomRow = 0; // row (relative to the middle one) that becomes the strip
    let startX = 0; // where the anchor of that row sat on screen when the zoom began
    let startY = 0;
    let car: Carousel = buildCarousel(strip, stageHeight(viewW, viewH));
    let pos = 0; // index of the big work in the centre (fractional while a page turns)
    let posTarget = 0;
    let snapTimer = 0;
    let tween: { from: number; to: number; start: number; dur: number } | null = null;
    let stripP = 0; // progress of the strip wave, 0..1
    // strip pictures turn to colour under the pointer (0 = black and white, 1 = colour)
    const hoverAmount = new Map<StripItem, number>();

    const resize = () => {
      viewW = root.clientWidth;
      viewH = root.clientHeight;
      renderer.resize(viewW, viewH);
      renderer.setRowHeight(rowRange(viewW, viewH).rowH);
      // sizes of the big works depend on the screen; the position (an index) stays
      car = buildCarousel(strip, stageHeight(viewW, viewH));
      dirty = true;
    };
    resize();
    renderer.onImageLoad = () => {
      dirty = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(root);

    // ---- text overlay: period numerals and the portrait plate, kept in a pool
    const labelPool: HTMLElement[] = [];
    const platePool: HTMLElement[] = [];
    const getEl = (pool: HTMLElement[], i: number, make: () => HTMLElement) => {
      if (!pool[i]) {
        pool[i] = make();
        overlay.appendChild(pool[i]);
      }
      return pool[i];
    };
    const makeLabel = () => {
      const el = document.createElement("button");
      el.className = styles.label;
      return el;
    };
    const makePlate = () => {
      const el = document.createElement("div");
      el.className = styles.plate;
      const half = `
        <span class="${styles.title}">Vincent<br/>van Gogh</span>
        <a class="${styles.info}" href="#info">Info</a>
        <span class="${styles.arrow}" aria-hidden="true"></span>`;
      el.innerHTML = `
        <div class="${styles.half}">${half}</div>
        <div class="${styles.half} ${styles.mirrored}" aria-hidden="true">${half}</div>
        <button class="${styles.portrait}" aria-label="Switch to biography"></button>`;
      // portrait from the admin, or the default one shipped with the site
      const b = el.querySelector("button")!;
      b.style.backgroundImage = `url("${portrait?.url ? `${portrait.url}?w=240&fm=webp` : portraitFallback}")`;
      return el;
    };

    const updateOverlay = () => {
      const s = viewW / DESIGN_WIDTH;
      overlay.style.setProperty("--s", String(s));
      zoom.style.setProperty("--s", String(s));
      let li = 0;
      let pi = 0;
      for (const p of placed) {
        if (p.item.kind === "label") {
          const el = getEl(labelPool, li++, makeLabel);
          el.style.display = "";
          el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`;
          el.style.width = `${p.w}px`;
          el.style.height = `${p.h}px`;
          el.style.opacity = String(p.alpha ?? 1);
          el.style.clipPath = p.clip ? `inset(${Math.max(0, p.clip[0] - p.y)}px 0 ${Math.max(0, p.y + p.h - p.clip[1])}px 0)` : "";
          if (el.dataset.period !== p.item.period.id) {
            el.dataset.period = p.item.period.id;
            el.textContent = `${p.item.period.numeral}.`;
          }
        } else if (p.item.kind === "plate") {
          const el = getEl(platePool, pi++, makePlate);
          el.style.display = "";
          el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`;
          el.style.width = `${p.w}px`;
          el.style.height = `${p.h}px`;
          el.style.opacity = String(p.alpha ?? 1);
          el.style.pointerEvents = mode === "works" ? "" : "none";
        }
      }
      for (let i = li; i < labelPool.length; i++) labelPool[i].style.display = "none";
      for (let i = pi; i < platePool.length; i++) platePool[i].style.display = "none";
    };

    // ---- the zoomed layer: big works, captions, collapse (HTML, pooled)
    zoom.innerHTML = `
      <button class="${styles.collapse}" data-action="collapse">Collapse</button>
      <div class="${styles.ribbon}"></div>
      <div class="${styles.caption}"></div>
      <div class="${styles.bottom}">
        <button class="${styles.read}" data-action="read"></button>
        <div class="${styles.chapter}"><div class="${styles.dates}"></div><div class="${styles.chapterTitle}"></div></div>
        <div class="${styles.minutes}"></div>
      </div>`;
    const ribbon = zoom.querySelector<HTMLElement>(`.${styles.ribbon}`)!;
    const caption = zoom.querySelector<HTMLElement>(`.${styles.caption}`)!;
    const readEl = zoom.querySelector<HTMLElement>(`.${styles.read}`)!;
    const datesEl = zoom.querySelector<HTMLElement>(`.${styles.dates}`)!;
    const chapterTitleEl = zoom.querySelector<HTMLElement>(`.${styles.chapterTitle}`)!;
    const minutesEl = zoom.querySelector<HTMLElement>(`.${styles.minutes}`)!;
    const bigEls = new Map<number, HTMLElement>();
    let bigSize = 0;
    let shownCaption = -1;
    let shownPeriod = "";
    let captionFade = 1;
    /**
     * Replace the caption (title, and the year below it). Each line slides through its own
     * mask, the year a moment after the title: dir 1 = the new one rises from below,
     * -1 = comes down from above, 0 = at once. `top` = where it sits (under its picture).
     */
    const swapCaption = (text: { title: string; year: string }, top: number, dir: number) => {
      const group = document.createElement("div");
      group.className = styles.captionGroup;
      group.style.top = `${top}px`;
      const lines = [text.title, text.year].map((t, n) => {
        const mask = document.createElement("div");
        mask.className = styles.captionMask;
        const line = document.createElement("span");
        line.className = styles.captionLine;
        line.textContent = t;
        line.style.transitionDelay = `${0.12 + n * 0.1}s`;
        mask.appendChild(line);
        group.appendChild(mask);
        return line;
      });
      const old = [...caption.children] as HTMLElement[];
      if (!dir) {
        caption.replaceChildren(group);
        return;
      }
      for (const l of lines) l.style.transform = `translateY(${dir * 100}%)`;
      caption.appendChild(group);
      void group.offsetWidth; // start the move from below/above
      for (const l of lines) l.style.transform = "translateY(0)";
      for (const o of old) {
        o.querySelectorAll<HTMLElement>(`.${styles.captionLine}`).forEach((l, n) => {
          l.style.transitionDelay = `${n * 0.06}s`;
          l.style.transform = `translateY(${-dir * 100}%)`;
        });
        setTimeout(() => o.remove(), 900);
      }
    };
    /** Caption top for item j: 30px (design) under its picture. */
    const captionTop = (j: number) => {
      const s = viewW / DESIGN_WIDTH;
      const H = stageHeight(viewW, viewH) * s;
      return stageTopPx(viewW, viewH) + (H + car.items[j].h * s) / 2 + 30 * s;
    };
    const collapseEl = zoom.querySelector<HTMLElement>(`.${styles.collapse}`)!;
    const bottomEl = zoom.querySelector<HTMLElement>(`.${styles.bottom}`)!;

    // Title cards of the big ribbon are text, so they live in HTML; the works are drawn in WebGL.
    const makeCard = (b: BigItem, index: number) => {
      const el = document.createElement("div");
      el.dataset.index = String(index);
      el.className = `${styles.big} ${styles.titleCard}`;
      el.innerHTML = `<div class="${styles.cardSmall}"></div><div class="${styles.cardBody}"><div class="${styles.cardNumeral}"></div><div class="${styles.cardTitle}"></div><div class="${styles.cardYears}"></div></div>`;
      el.children[0].textContent = `${b.period.numeral}.`;
      const body = el.children[1];
      body.children[0].textContent = `${b.period.numeral}.`;
      body.children[1].textContent = titleCase(b.period.title);
      body.children[2].textContent = b.period.years;
      ribbon.appendChild(el);
      return el;
    };

    type RibbonItem = { j: number; k: number; x: number; y: number; w: number; h: number };
    let ribbonItems: RibbonItem[] = [];
    /**
     * The clicked row itself grows into the big ribbon: every item moves and scales from its
     * place in the row (e = 0) to its place in the ribbon (e = 1), and the gaps open up.
     */
    const computeRibbon = (): RibbonItem[] => {
      const out: RibbonItem[] = [];
      if (e <= 0) return out;
      const s = viewW / DESIGN_WIDTH;
      const n = car.items.length;
      const stageH = stageHeight(viewW, viewH);
      bigSize = BIG_SIZES.find((h) => h >= stageH * s * Math.min(window.devicePixelRatio || 1, 2)) ?? 2000;
      const { rowH } = rowRange(viewW, viewH);
      const H = stageH * s;
      const T = stageTopPx(viewW, viewH);
      const { anchor, i: cIdx } = stripAnchor(car, strip, pos);
      const cItem = car.items[cIdx];
      // the big works turn like pages: interpolate between the layout with item c in the
      // centre and the one with c + 1 in the centre
      const c = Math.floor(pos);
      const f = pos - c;
      const ribX = (k: number) => (pageLeft(car, c, k) * (1 - f) + pageLeft(car, c + 1, k - 1) * f) * s;
      const rowX0 = startX + (cItem.src.x - anchor) * s;
      const place = (k: number, j: number, rowX: number) => {
        const b = car.items[j];
        const rx = ribX(k);
        const x = rowX + (rx - rowX) * e;
        const w = b.src.w * s + (b.w * s - b.src.w * s) * e;
        // each big work sits in the vertical middle of the stage
        const ry = T + ((H - b.h * s) / 2);
        const y = startY + (ry - startY) * e;
        const h = rowH + (b.h * s - rowH) * e;
        const gone = rowX > viewW + 40 || rowX + b.src.w * s < -40;
        const ribGone = rx > viewW + 40 || rx + b.w * s < -40;
        if (x <= viewW + 40 && x + w >= -40) out.push({ j, k, x, y, w, h });
        return !(gone && ribGone);
      };
      place(0, cIdx, rowX0);
      {
        let j = cIdx;
        let rowX = rowX0;
        for (let k = 1; k < n; k++) {
          const nj = (j + 1) % n;
          rowX += car.items[j].src.w * s + (nj === 0 ? PLATE_WIDTH * s : 0);
          j = nj;
          if (!place(k, j, rowX) && k > 2) break;
        }
      }
      {
        let j = cIdx;
        let rowX = rowX0;
        for (let k = -1; k > -n; k--) {
          const pj = mod(j - 1, n);
          rowX -= car.items[pj].src.w * s + (j === 0 ? PLATE_WIDTH * s : 0);
          j = pj;
          if (!place(k, j, rowX) && k < -2) break;
        }
      }
      return out;
    };

    const updateZoom = () => {
      const s = viewW / DESIGN_WIDTH;
      // texts appear at the very end, once the rows have left
      const op = smoothstep(0.9, 1, e);
      collapseEl.style.opacity = bottomEl.style.opacity = String(op);
      zoom.style.visibility = e > 0 ? "visible" : "hidden";
      zoom.style.pointerEvents = mode === "zoom" ? "auto" : "none";
      if (e <= 0) {
        for (const el of bigEls.values()) el.remove();
        bigEls.clear();
        return;
      }
      const stageH = stageHeight(viewW, viewH);
      zoom.style.setProperty("--stage-top", `${stageTopPx(viewW, viewH)}px`);
      zoom.style.setProperty("--stage-h", `${stageH * s}px`);
      const n = car.items.length;
      const keep = new Set<number>();
      for (const r of ribbonItems) {
        const b = car.items[r.j];
        if (b.kind !== "title") continue;
        keep.add(r.j);
        const el = bigEls.get(r.j) ?? makeCard(b, r.j);
        bigEls.set(r.j, el);
        el.style.width = `${r.w}px`;
        el.style.height = `${r.h}px`;
        el.style.transform = `translate3d(${r.x}px, ${r.y}px, 0)`;
        el.style.setProperty("--card", String(e));
      }
      captionFade = op;
      for (const [j, el] of bigEls) {
        if (!keep.has(j)) {
          el.remove();
          bigEls.delete(j);
        }
      }
      // caption of the work in the centre: changes through a mask, the next one comes up
      // from below, the previous one down from above
      const { i, f } = locate(car, pos);
      const near = f < 0.5 ? i : (i + 1) % n;
      if (near !== shownCaption) {
        const forward = shownCaption < 0 || mod(near - shownCaption, n) <= n / 2;
        swapCaption(captionOf(car.items[near]), captionTop(near), shownCaption < 0 || e < 1 ? 0 : forward ? 1 : -1);
        shownCaption = near;
      }
      const current = caption.lastElementChild as HTMLElement | null;
      if (current) current.style.top = `${captionTop(shownCaption)}px`;
      caption.style.opacity = String(captionFade);
      // biography line for the period in the centre
      const period = car.items[near].period;
      if (period.id !== shownPeriod) {
        shownPeriod = period.id;
        readEl.innerHTML = `Read chapter ${period.numeral}. <span aria-hidden="true">↓</span>`;
        datesEl.textContent = `[ ${period.chapter?.dates || period.years} ]`;
        chapterTitleEl.textContent = period.chapter?.title || period.title;
        minutesEl.textContent = period.readMinutes ? `${period.readMinutes} min` : "";
      }
    };

    /** Rows for the current state: plain rows, or rows parting while one turns into the strip. */
    const layout = (margin = 0): Placed[] => {
      if (e <= 0) return placeItems(strip, viewW, viewH, offsetOf, vy, margin);
      const s = viewW / DESIGN_WIDTH;
      const out: Placed[] = [];
      const { pitch, rowH } = rowRange(viewW, viewH);
      // The other rows open up: those above leave upwards, those below downwards, always
      // staying clear of the clicked row while it grows into the big ribbon (drawn in HTML).
      if (e < 1) {
        const aboveBottom = startY - pitch + rowH;
        // the growing row, so the rows next to it are pushed along and never overlap it
        const T = stageTopPx(viewW, viewH);
        const yr = startY + (T - startY) * e;
        const hr = rowH + (stageHeight(viewW, viewH) * s - rowH) * e;
        for (const p of placeItems(strip, viewW, viewH, offsetOf, vy, margin)) {
          if (p.row === zoomRow) {
            // the portrait plate on the clicked row just fades where it is
            if (p.item.kind === "plate") out.push({ ...p, alpha: 1 - smoothstep(0, 0.25, e) });
            continue;
          }
          // rows trail one another: the further from the clicked row, the sooner a row sets off;
          // the nearest ones are pushed away by the growing ribbon
          const n = Math.abs(p.row - zoomRow);
          const lag = ROW_LAG / n;
          const en = Math.min(1, Math.max(0, (e - lag) / (1 - lag)));
          let y: number;
          if (p.row < zoomRow) {
            const ea = Math.min(1, en / 0.55); // rows above leave a little sooner, making room for the strip
            y = Math.min(p.y - aboveBottom * ea, yr - n * pitch);
          } else {
            y = Math.max(p.y + (viewH - startY - pitch) * en, yr + hr - rowH + n * pitch);
          }
          if (y > viewH + margin || y + p.h < -margin) continue;
          out.push({ ...p, y });
        }
      }
      // the small black-and-white copy: every picture grows from a point to its size,
      // starting from the middle of the screen and spreading outwards a little later
      if (stripP > 0) {
        const { anchor, i, f } = stripAnchor(car, strip, pos);
        const L = stripLength(strip, 1);
        const h = ROW_HEIGHT * s * STRIP_K;
        const n = car.items.length;
        for (const item of strip.items) {
          if (item.kind === "plate") continue;
          const rel = mod(item.x - anchor, L);
          for (const r of [rel, rel - L]) {
            const sx = viewW / 2 + r * s * STRIP_K;
            const sw = item.w * s * STRIP_K;
            if (sx > viewW + margin || sx + sw < -margin) continue;
            const fromMiddle = Math.min(1, Math.abs(sx + sw / 2 - viewW / 2) / (viewW / 2));
            const delay = fromMiddle * WAVE_SPREAD;
            const t = Math.min(1, Math.max(0, (stripP - delay) / (1 - WAVE_SPREAD)));
            if (t <= 0) continue;
            const k = 1 - Math.pow(1 - t, 3);
            if (item.kind === "label") {
              // the numeral rises into place from below, through a mask
              out.push({ item, x: sx, y: h * (1 - k), w: sw, h, row: STRIP_ROW, clip: [0, h] });
              continue;
            }
            // pictures grow from their centre while floating up into place (and sink back on closing)
            const lift = h * STRIP_FLOAT * (1 - k);
            let gray = 0;
            if (item.kind === "work") {
              const idx = car.indexOf.get(item);
              const colour = idx === i ? 1 - f : idx === (i + 1) % n ? f : 0;
              gray = (1 - colour) * (1 - (hoverAmount.get(item) ?? 0));
            }
            out.push({
              item,
              x: sx + (sw * (1 - k)) / 2,
              y: (h * (1 - k)) / 2 + lift,
              w: sw * k,
              h: h * k,
              row: STRIP_ROW,
              gray,
            });
          }
        }
      }
      // the clicked row growing into the big ribbon (the works; title cards are HTML)
      for (const r of ribbonItems) {
        const b = car.items[r.j];
        if (b.kind !== "work") continue;
        out.push({
          item: b.src,
          x: r.x,
          y: r.y,
          w: r.w,
          h: r.h,
          row: RIBBON_ROW,
          hiRes: Math.abs(r.k) <= 2 ? bigSize : undefined,
        });
      }
      return out;
    };

    const hitTest = (x: number, y: number) =>
      placed.find((p) => (p.alpha ?? 1) > 0.5 && x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h) ?? null;

    // ---- opening and closing the zoomed works
    const open = (hit: Placed) => {
      if (mode !== "works" || (hit.item.kind !== "work" && hit.item.kind !== "label")) return;
      const idx = car.indexOf.get(hit.item);
      if (idx === undefined) return;
      zoomRow = hit.row;
      startX = hit.x + hit.w / 2;
      startY = hit.y;
      pos = posTarget = idx;
      mode = "opening";
      modeStart = performance.now();
      dirty = true;
    };
    const collapse = () => {
      if (mode !== "zoom") return;
      // bring the rows back so the work now in the centre sits in the middle of the screen
      const { anchor } = stripAnchor(car, strip, pos);
      const want = anchor - DESIGN_WIDTH / 2;
      // settle the grid on whole rows: the row in the middle of the screen gets the work
      const middle = Math.round(vy / ROW_PITCH);
      vy = vyTarget = middle * ROW_PITCH;
      const wantRow = want - middle * DESIGN_WIDTH;
      target = wantRow + Math.round((target - wantRow) / strip.length) * strip.length;
      rowOffsets.clear();
      rowOffsets.set(middle, target);
      zoomRow = middle;
      startX = viewW / 2;
      startY = rowY(middle, viewW, viewH, vy);
      mode = "closing";
      modeStart = performance.now();
      dirty = true;
    };
    /** Turn the pages to item i: one page in PAGE_MS, jumps further away a little longer. */
    const goTo = (i: number) => {
      posTarget = centreNear(car, i, posTarget);
      const dist = Math.abs(posTarget - pos);
      if (dist < 1e-4) return;
      tween = { from: pos, to: posTarget, start: performance.now(), dur: Math.min(1800, PAGE_MS * Math.min(1, dist) + Math.max(0, dist - 1) * 90) };
      dirty = true;
    };

    let last = performance.now();
    let lastPreload = -Infinity;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(64, now - last) / (1000 / 60);
      last = now;
      if (mode === "works" && vy !== vyTarget) {
        const d = vyTarget - vy;
        vy = Math.abs(d) < 0.02 ? vyTarget : vy + d * (1 - Math.pow(1 - EASE_VERTICAL, dt));
        dirty = true;
      }
      // every row on screen (and one beyond each edge) glides to the target on its own:
      // the higher on the screen, the quicker, so the rows trail one another like a snake
      const [firstRow, lastRow] = visibleRows(viewW, viewH, vy, rowRange(viewW, viewH).pitch);
      for (const r of [...rowOffsets.keys()]) if (r < firstRow - 2 || r > lastRow + 2) rowOffsets.delete(r);
      for (let r = firstRow; r <= lastRow; r++) {
        if (!rowOffsets.has(r)) rowOffsets.set(r, offsetOf(r));
        const cur = rowOffsets.get(r)!;
        const d = target - cur;
        if (d === 0) continue;
        if (Math.abs(d) < 0.02) {
          rowOffsets.set(r, target);
        } else {
          const frac = Math.min(1, Math.max(0, rowY(r, viewW, viewH, vy) / viewH));
          const ease = EASE_HEAD + (EASE_TAIL - EASE_HEAD) * frac;
          rowOffsets.set(r, cur + d * (1 - Math.pow(1 - ease, dt)));
        }
        dirty = true;
      }
      if (mode === "opening" || mode === "closing") {
        const t = Math.min(1, (now - modeStart) / (mode === "opening" ? OPEN_MS : CLOSE_MS));
        e = mode === "opening" ? easeInOut(t) : 1 - easeInOut(t);
        if (t >= 1) mode = mode === "opening" ? "zoom" : "works";
        dirty = true;
      }
      if (tween) {
        const t = Math.min(1, (now - tween.start) / tween.dur);
        pos = tween.from + (tween.to - tween.from) * easeInOut(t);
        if (t >= 1) tween = null;
        dirty = true;
      } else if (pos !== posTarget) {
        const d = posTarget - pos;
        pos = Math.abs(d) < 0.0005 ? posTarget : pos + d * (1 - Math.pow(1 - EASE_BIG, dt));
        dirty = true;
      }
      // the strip wave runs on its own clock, partly after the main opening has finished
      const sp =
        mode === "works"
          ? 0
          : mode === "closing"
            ? 1 - Math.min(1, (now - modeStart) / STRIP_OUT_MS)
            : Math.min(1, Math.max(0, (now - modeStart - STRIP_DELAY_MS) / STRIP_IN_MS));
      if (sp !== stripP) {
        stripP = sp;
        dirty = true;
      }
      // colour under the pointer in the strip
      {
        let hovered: StripItem | null = null;
        if (pointer && mode === "zoom") {
          const h = placed.find(
            (p) => p.row === STRIP_ROW && pointer!.x >= p.x && pointer!.x < p.x + p.w && pointer!.y >= p.y && pointer!.y < p.y + p.h,
          );
          if (h && h.item.kind === "work") hovered = h.item;
        }
        if (hovered && !hoverAmount.has(hovered)) hoverAmount.set(hovered, 0);
        for (const [item, v] of hoverAmount) {
          const goal = item === hovered ? 1 : 0;
          const nv = v + (goal - v) * (1 - Math.pow(1 - 0.25, dt));
          if (Math.abs(nv - goal) < 0.01) {
            if (goal === 0) hoverAmount.delete(item);
            else hoverAmount.set(item, 1);
          } else hoverAmount.set(item, nv);
          if (nv !== v) dirty = true;
        }
      }
      if (!dirty) return;
      dirty = false;
      ribbonItems = computeRibbon();
      placed = layout();
      if (pointer) {
        const h = hitTest(pointer.x, pointer.y);
        root.style.cursor = h && h.item.kind !== "plate" ? "pointer" : "";
      }
      if (renderer.render(placed, periodOf)) dirty = true;
      // start loading what is about to scroll in: half a screen beyond each edge
      if (now - lastPreload > 200) {
        lastPreload = now;
        renderer.preload(layout(viewW / 2), periodOf);
      }
      updateOverlay();
      updateZoom();
    };
    raf = requestAnimationFrame(frame);

    // ---- input: wheel / trackpad, touch & mouse drag, keyboard
    const toDesign = (px: number) => px / (viewW / DESIGN_WIDTH);
    let wheelAcc = 0;
    let wheelLocked = false;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const d = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
      const unit = ev.deltaMode === 1 ? 40 : ev.deltaMode === 2 ? viewH : 1;
      if (mode === "works") target += toDesign(d * unit * WHEEL_SPEED);
      else if (mode === "zoom") {
        // one page per wheel gesture: turn once enough has scrolled, then wait for the wheel to rest
        clearTimeout(snapTimer);
        snapTimer = window.setTimeout(() => {
          wheelAcc = 0;
          wheelLocked = false;
        }, WHEEL_QUIET_MS);
        if (wheelLocked) return;
        wheelAcc += d * unit;
        if (Math.abs(wheelAcc) >= WHEEL_PAGE) {
          goTo(mod(nearestIndex(car, posTarget) + Math.sign(wheelAcc), car.items.length));
          wheelLocked = true;
          wheelAcc = 0;
        }
      }
    };
    type Drag = {
      x: number;
      y: number;
      start: number;
      startY: number;
      moved: boolean;
      id: number;
      index: number;
      /** recent pointer positions, for the glide after letting go */
      trail: { x: number; y: number; t: number }[];
    };
    let drag: Drag | null = null;
    const onDown = (ev: PointerEvent) => {
      if ((ev.target as HTMLElement).closest("a")) return;
      const start = mode === "zoom" ? posTarget : target;
      drag = {
        x: ev.clientX,
        y: ev.clientY,
        start,
        startY: vyTarget,
        moved: false,
        id: ev.pointerId,
        index: nearestIndex(car, posTarget),
        trail: [{ x: ev.clientX, y: ev.clientY, t: performance.now() }],
      };
    };
    const onMove = (ev: PointerEvent) => {
      const r = root.getBoundingClientRect();
      pointer = { x: ev.clientX - r.left, y: ev.clientY - r.top };
      dirty = true;
      if (!drag || drag.id !== ev.pointerId) return;
      const dx = ev.clientX - drag.x;
      const dy = ev.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 6) {
        drag.moved = true;
        root.setPointerCapture(ev.pointerId);
      }
      if (!drag.moved) return;
      if (mode === "works") {
        // drag walks the endless grid in any direction
        target = drag.start - toDesign(dx);
        vyTarget = drag.startY - toDesign(dy);
        const now = performance.now();
        drag.trail.push({ x: ev.clientX, y: ev.clientY, t: now });
        while (drag.trail.length > 2 && now - drag.trail[0].t > 100) drag.trail.shift();
      } else if (mode === "zoom") {
        tween = null;
        // dragging half a screen turns a page
        posTarget = drag.start - dx / (viewW / 2);
      }
    };
    const onUp = (ev: PointerEvent) => {
      const d = drag;
      drag = null;
      if (d?.moved) {
        if (mode === "works") {
          // keep gliding in the direction of the throw
          const a = d.trail[0];
          const dtMs = performance.now() - a.t;
          if (dtMs > 0 && dtMs < 150) {
            target -= toDesign(((ev.clientX - a.x) / dtMs) * GLIDE_MS);
            vyTarget -= toDesign(((ev.clientY - a.y) / dtMs) * GLIDE_MS);
          }
        }
        if (mode === "zoom") {
          // a short flick still moves on to the next work
          const i = nearestIndex(car, posTarget);
          const dx = ev.clientX - d.x;
          if (i === d.index && Math.abs(dx) > 40) goTo(mod(i + (dx < 0 ? 1 : -1), car.items.length));
          else goTo(i);
        }
        return;
      }
      const el = ev.target as HTMLElement;
      if (el.closest("a")) return;
      const r = root.getBoundingClientRect();
      const x = ev.clientX - r.left;
      const y = ev.clientY - r.top;
      if (mode === "zoom") {
        const action = el.closest<HTMLElement>("[data-action]")?.dataset.action;
        if (action === "collapse") return collapse();
        if (action === "read") {
          const period = car.items[nearestIndex(car, posTarget)].period;
          if (callbacks.current.onOpenBiography) callbacks.current.onOpenBiography(period.id);
          else setToast("Biography mode is the next step");
          return;
        }
        const big = el.closest<HTMLElement>("[data-index]");
        if (big) return goTo(Number(big.dataset.index));
        const hit = hitTest(x, y);
        const idx = hit ? car.indexOf.get(hit.item) : undefined;
        if (idx !== undefined) goTo(idx);
        return;
      }
      if (mode !== "works") return;
      const hit = hitTest(x, y);
      if (!hit) return;
      if (hit.item.kind === "plate") {
        if (el.closest("button")) {
          if (callbacks.current.onSwitchMode) callbacks.current.onSwitchMode();
          else setToast("Biography mode is the next step");
        }
      } else open(hit);
    };
    const onLeave = () => {
      pointer = null;
      root.style.cursor = "";
      dirty = true;
    };
    const onKey = (ev: KeyboardEvent) => {
      if (mode === "zoom") {
        const i = nearestIndex(car, posTarget);
        const n = car.items.length;
        if (ev.key === "ArrowRight" || ev.key === "ArrowDown") goTo(mod(i + 1, n));
        if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") goTo(mod(i - 1, n));
        if (ev.key === "Escape") collapse();
        return;
      }
      if (mode !== "works") return;
      if (ev.key === "ArrowRight") target += DESIGN_WIDTH / 4;
      if (ev.key === "ArrowLeft") target -= DESIGN_WIDTH / 4;
      if (ev.key === "ArrowDown") vyTarget += ROW_PITCH;
      if (ev.key === "ArrowUp") vyTarget -= ROW_PITCH;
      if (ev.key === "PageDown" || ev.key === " ") target += DESIGN_WIDTH;
      if (ev.key === "PageUp") target -= DESIGN_WIDTH;
    };

    root.addEventListener("wheel", onWheel, { passive: false });
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerup", onUp);
    root.addEventListener("pointercancel", onUp);
    root.addEventListener("pointerleave", onLeave);
    window.addEventListener("keydown", onKey);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(snapTimer);
      ro.disconnect();
      root.removeEventListener("wheel", onWheel);
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerup", onUp);
      root.removeEventListener("pointercancel", onUp);
      root.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("keydown", onKey);
      overlay.replaceChildren();
      zoom.replaceChildren();
      renderer.destroy();
    };
  }, [periods, portrait]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1800);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <div ref={rootRef} className={styles.root}>
      <div ref={overlayRef} className={styles.overlay} />
      <div ref={zoomRef} className={styles.zoom} />
      {toast && <div className={styles.toast}>{toast}</div>}
    </div>
  );
}
