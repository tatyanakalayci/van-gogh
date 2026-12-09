"use client";

import { useEffect, useRef, useState } from "react";
import type { ImageAsset, Period } from "@/content/types";
import { buildStrip, initialOffset, placeItems, DESIGN_WIDTH, type Placed } from "./layout";
import { WorksRenderer } from "./renderer";
import styles from "./WorksMode.module.css";

type Props = {
  periods: Period[];
  portrait?: ImageAsset | null;
  onSwitchMode?: () => void;
  onOpenPeriod?: (periodId: string, workId?: string) => void;
};

const WHEEL_SPEED = 1.0;
const DRAG_SPEED = 1.4;
const EASE = 0.075;
/** how far (design px) the snake may stretch between head and tail */
const SPREAD_MAX = 420;

export default function WorksMode({ periods, portrait, onSwitchMode, onOpenPeriod }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [toast, setToast] = useState<string | null>(null);
  const callbacks = useRef({ onSwitchMode, onOpenPeriod });
  useEffect(() => {
    callbacks.current = { onSwitchMode, onOpenPeriod };
  }, [onSwitchMode, onOpenPeriod]);

  useEffect(() => {
    const root = rootRef.current!;
    const overlay = overlayRef.current!;
    const strip = buildStrip(periods);
    const periodIndex = new Map(periods.map((p, i) => [p.id, i]));
    const renderer = new WorksRenderer(root);
    root.insertBefore(renderer.canvas, overlay);

    let viewW = root.clientWidth;
    let viewH = root.clientHeight;
    let current = initialOffset(strip);
    let target = current;
    let pointer: { x: number; y: number } | null = null;
    let placed: Placed[] = [];
    let raf = 0;
    let dirty = true;

    const resize = () => {
      viewW = root.clientWidth;
      viewH = root.clientHeight;
      renderer.resize(viewW, viewH);
      dirty = true;
    };
    resize();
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
      if (portrait?.url) {
        const b = el.querySelector("button")!;
        b.style.backgroundImage = `url("${portrait.url}?w=200&fm=webp")`;
      }
      return el;
    };

    const updateOverlay = () => {
      const s = viewW / DESIGN_WIDTH;
      overlay.style.setProperty("--s", String(s));
      let li = 0;
      let pi = 0;
      for (const p of placed) {
        if (p.item.kind === "label") {
          const el = getEl(labelPool, li++, makeLabel);
          el.style.display = "";
          el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`;
          el.style.width = `${p.w}px`;
          el.style.height = `${p.h}px`;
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
        }
      }
      for (let i = li; i < labelPool.length; i++) labelPool[i].style.display = "none";
      for (let i = pi; i < platePool.length; i++) platePool[i].style.display = "none";
    };

    const hitTest = (x: number, y: number) =>
      placed.find((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h) ?? null;

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const delta = target - current;
      if (Math.abs(delta) > 0.05) {
        current += delta * EASE;
        dirty = true;
      } else if (delta !== 0) {
        current = target;
        dirty = true;
      }
      if (!dirty) return;
      dirty = false;
      const spread = SPREAD_MAX * Math.tanh((target - current) / SPREAD_MAX);
      placed = placeItems(strip, target, viewW, viewH, { current, spread });
      if (pointer) {
        const h = hitTest(pointer.x, pointer.y);
        root.style.cursor = h && h.item.kind !== "plate" ? "pointer" : "";
      }
      renderer.render(placed, (id) => periodIndex.get(id) ?? 0, {
        gray: () => 0,
        alpha: () => 1,
      });
      updateOverlay();
    };
    raf = requestAnimationFrame(frame);

    // ---- input: wheel / trackpad, touch & mouse drag, keyboard
    const toDesign = (px: number) => px / (viewW / DESIGN_WIDTH);
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? viewH : 1;
      target += toDesign(d * unit * WHEEL_SPEED);
    };
    let drag: { x: number; y: number; start: number; moved: boolean; id: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("a")) return;
      drag = { x: e.clientX, y: e.clientY, start: target, moved: false, id: e.pointerId };
    };
    const onMove = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
      dirty = true;
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 6) {
        drag.moved = true;
        root.setPointerCapture(e.pointerId);
      }
      if (drag.moved) {
        const d = Math.abs(dx) > Math.abs(dy) ? -dx : -dy;
        target = drag.start + toDesign(d * DRAG_SPEED);
      }
    };
    const onUp = (e: PointerEvent) => {
      const wasDrag = drag?.moved;
      drag = null;
      if (wasDrag) return;
      const r = root.getBoundingClientRect();
      const hit = hitTest(e.clientX - r.left, e.clientY - r.top);
      if (!hit) return;
      const el = e.target as HTMLElement;
      if (el.closest("a")) return;
      if (hit.item.kind === "plate") {
        if (el.closest("button")) {
          if (callbacks.current.onSwitchMode) callbacks.current.onSwitchMode();
          else setToast("Biography mode is the next step");
        }
      } else if (hit.item.kind === "work") {
        if (callbacks.current.onOpenPeriod) callbacks.current.onOpenPeriod(hit.item.period.id, hit.item.work.id);
        else setToast(`${hit.item.work.title} · period ${hit.item.period.numeral}`);
      } else if (hit.item.kind === "label") {
        if (callbacks.current.onOpenPeriod) callbacks.current.onOpenPeriod(hit.item.period.id);
        else setToast(`Period ${hit.item.period.numeral} · ${hit.item.period.years}`);
      }
    };
    const onLeave = () => {
      pointer = null;
      root.style.cursor = "";
      dirty = true;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "ArrowDown") target += DESIGN_WIDTH / 4;
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") target -= DESIGN_WIDTH / 4;
      if (e.key === "PageDown" || e.key === " ") target += DESIGN_WIDTH;
      if (e.key === "PageUp") target -= DESIGN_WIDTH;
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
      ro.disconnect();
      root.removeEventListener("wheel", onWheel);
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerup", onUp);
      root.removeEventListener("pointercancel", onUp);
      root.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("keydown", onKey);
      overlay.replaceChildren();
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
      {toast && <div className={styles.toast}>{toast}</div>}
    </div>
  );
}
