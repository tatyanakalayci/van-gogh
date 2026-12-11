import { Renderer, Program, Geometry, Texture } from "ogl";
import type { Work } from "@/content/types";
import type { Placed } from "./layout";

const vertex = /* glsl */ `
  attribute vec2 position;
  uniform vec4 uRect;      // x, y, w, h in CSS px (y from top)
  uniform vec2 uViewport;  // CSS px
  varying vec2 vUv;
  varying float vY;
  void main() {
    vUv = position;
    vec2 px = uRect.xy + position * uRect.zw;
    vY = px.y;
    vec2 clip = px / uViewport * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  }
`;

const fragment = /* glsl */ `
  precision highp float;
  uniform sampler2D tMap;
  uniform float uGray;
  uniform float uAlpha;
  uniform vec2 uClipY;     // only draw between these y (CSS px), for items revealed through a mask
  varying vec2 vUv;
  varying float vY;
  void main() {
    if (vY < uClipY.x || vY > uClipY.y) discard;
    vec4 c = texture2D(tMap, vec2(vUv.x, 1.0 - vUv.y));
    float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
    c.rgb = mix(c.rgb, vec3(l), uGray);
    gl_FragColor = vec4(c.rgb, c.a * uAlpha);
  }
`;

// Muted colours per period, only used until the real images arrive.
const PLACEHOLDER_TINTS = [
  [96, 88, 70],
  [110, 100, 82],
  [72, 78, 60],
  [120, 104, 90],
  [196, 160, 70],
  [70, 98, 130],
  [100, 130, 80],
];

function placeholderCanvas(work: Work, periodIndex: number, seed: number) {
  const h = 192;
  const w = Math.max(32, Math.round(h * work.aspect));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const [r, g, b] = PLACEHOLDER_TINTS[periodIndex % PLACEHOLDER_TINTS.length];
  const j = ((seed * 37) % 30) - 15;
  ctx.fillStyle = `rgb(${r + j}, ${g + j}, ${b + j})`;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = "italic 15px 'EB Garamond', serif";
  const words = (work.year ? work.title.replace(/,?\s*\d{4}.*$/, "") : work.title).split(" ");
  let line = "";
  let y = h - 14 - 18 * 3;
  const lines: string[] = [];
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > w - 16 && line) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  lines.push(line);
  y = h - 12 - 18 * (Math.min(lines.length, 4) - 1);
  for (const l of lines.slice(0, 4)) {
    ctx.fillText(l, 8, y);
    y += 18;
  }
  return c;
}

const FADE_MS = 350;
const NO_CLIP: [number, number] = [-1e6, 1e6];

type TexEntry = {
  /** placeholder or blurred preview, available at once */
  base: Texture;
  /** the real image, once downloaded */
  full: Texture | null;
  loadedAt: number;
  requested: boolean;
};

function solidCanvas(color: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 2;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 2, 2);
  return c;
}

export class WorksRenderer {
  private renderer: Renderer;
  private gl: Renderer["gl"];
  private program: Program;
  private geometry: Geometry;
  private textures = new Map<string, TexEntry>();
  readonly canvas: HTMLCanvasElement;

  constructor(container: HTMLElement) {
    this.renderer = new Renderer({
      dpr: Math.min(window.devicePixelRatio, 2),
      alpha: true,
      premultipliedAlpha: false,
      antialias: false, // only pixel-snapped rectangles: MSAA would cost a lot on big retina screens for nothing
    });
    this.gl = this.renderer.gl;
    this.canvas = this.gl.canvas as HTMLCanvasElement;
    this.canvas.style.position = "absolute";
    this.canvas.style.inset = "0";
    container.appendChild(this.canvas);
    this.gl.clearColor(0, 0, 0, 0);

    this.geometry = new Geometry(this.gl, {
      position: { size: 2, data: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]) },
      index: { data: new Uint16Array([0, 2, 1, 1, 2, 3]) },
    });
    this.program = new Program(this.gl, {
      vertex,
      fragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tMap: { value: null },
        uRect: { value: [0, 0, 0, 0] },
        uViewport: { value: [1, 1] },
        uGray: { value: 0 },
        uAlpha: { value: 1 },
        uClipY: { value: [-1e6, 1e6] },
      },
    });
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h);
    this.program.uniforms.uViewport.value = [w, h];
  }

  /** Height (in device pixels) of the copies requested from the image CDN. */
  private imageHeight = 300;

  /** Pick the image size from the row height on screen, in a few steps so the CDN can cache them. */
  setRowHeight(cssPx: number) {
    const need = cssPx * Math.min(window.devicePixelRatio || 1, 2);
    this.imageHeight = [120, 200, 300, 400, 600].find((h) => h >= need) ?? 600;
  }

  private entry(work: Work, periodIndex: number, seed: number): TexEntry {
    const e = this.textures.get(work.id);
    if (e) return e;
    const gl = this.gl;
    // until the real image arrives: a light grey tile, swapped for its blurred preview once decoded
    const base = work.image ? solidCanvas("#ececec") : placeholderCanvas(work, periodIndex, seed);
    const entry: TexEntry = {
      base: new Texture(gl, { image: base, generateMipmaps: false, minFilter: gl.LINEAR }),
      full: null,
      loadedAt: 0,
      requested: false,
    };
    if (work.image?.lqip) {
      const img = new Image();
      img.src = work.image.lqip;
      img.decode().then(
        () => this.enqueue(() => {
          entry.base.image = img;
          entry.base.update(); // upload now, inside the per-frame budget
        }),
        () => {},
      );
    }
    this.textures.set(work.id, entry);
    return entry;
  }

  /** Start downloading an image (once). Called for works on screen and just outside it. */
  private request(work: Work, e: TexEntry) {
    if (e.requested || !work.image?.url) return;
    e.requested = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = this.thumbUrl(work.image.url);
    // decode off the main thread first, so the GPU upload later doesn't have to
    img.decode().then(
      () =>
        this.enqueue(() => {
          const gl = this.gl;
          e.full = new Texture(gl, { image: img, generateMipmaps: false, minFilter: gl.LINEAR });
          e.full.update(); // upload now, inside the per-frame budget
          e.loadedAt = performance.now();
        }),
      () => {},
    );
  }

  /** Images ready to go to the GPU. A few per frame, so scrolling never stalls on a burst. */
  private ready: (() => void)[] = [];
  private enqueue(fn: () => void) {
    this.ready.push(fn);
    this.onImageLoad?.();
  }
  private static UPLOADS_PER_FRAME = 2;

  /** The copy of an image the rows use: already in the browser cache once a row has shown it. */
  thumbUrl(url: string) {
    return `${url}?h=${this.imageHeight}&auto=format&q=80`;
  }

  /** Called when an image finished loading, so the scene can be redrawn. */
  onImageLoad?: () => void;

  /** Ask for the images of works that will soon scroll into view. */
  preload(placed: Placed[], periodIndexOf: (id: string) => number) {
    for (const p of placed) {
      if (p.item.kind !== "work") continue;
      const { work, period, index } = p.item;
      this.request(work, this.entry(work, periodIndexOf(period.id), index));
    }
  }

  /** Draws only the works that are on screen. Returns true while an image is still fading in. */
  render(placed: Placed[], periodIndexOf: (id: string) => number): boolean {
    const gl = this.gl;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const u = this.program.uniforms;
    const now = performance.now();
    let fading = false;
    const overlap = 0.5 / Math.min(window.devicePixelRatio || 1, 2);
    for (let i = 0; i < WorksRenderer.UPLOADS_PER_FRAME && this.ready.length; i++) this.ready.shift()!();
    if (this.ready.length) fading = true; // keep drawing until the queue is empty
    const draw = (tex: Texture, alpha: number) => {
      u.tMap.value = tex;
      u.uAlpha.value = alpha;
      this.program.use();
      this.geometry.draw({ program: this.program, mode: gl.TRIANGLES });
    };
    for (const p of placed) {
      if (p.item.kind !== "work") continue;
      const { work, period, index } = p.item;
      const e = this.entry(work, periodIndexOf(period.id), index);
      this.request(work, e);
      // sub-pixel positions so slow motion glides instead of stepping pixel by pixel;
      // a hair of overlap (half a device pixel) keeps neighbours from showing a seam
      u.uRect.value = [p.x, p.y, p.w + overlap, p.h];
      u.uGray.value = p.gray ?? 0;
      u.uClipY.value = p.clip ?? NO_CLIP;
      const a = p.alpha ?? 1;
      if (a <= 0.001) continue;
      const t = e.full ? Math.min(1, (now - e.loadedAt) / FADE_MS) : 0;
      if (t < 1) draw(e.base, a);
      if (e.full && t > 0) draw(e.full, a * t * t * (3 - 2 * t));
      if (e.full && t < 1) fading = true;
    }
    return fading;
  }

  destroy() {
    this.canvas.remove();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
