import { Renderer, Program, Geometry, Texture } from "ogl";
import type { Work } from "@/content/types";
import type { Placed } from "./layout";

const vertex = /* glsl */ `
  attribute vec2 position;
  uniform vec4 uRect;      // x, y, w, h in CSS px (y from top)
  uniform vec2 uViewport;  // CSS px
  varying vec2 vUv;
  void main() {
    vUv = position;
    vec2 px = uRect.xy + position * uRect.zw;
    vec2 clip = px / uViewport * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  }
`;

const fragment = /* glsl */ `
  precision highp float;
  uniform sampler2D tMap;
  uniform float uGray;
  uniform float uAlpha;
  varying vec2 vUv;
  void main() {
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

export type DrawState = {
  /** 0 = full colour, 1 = black and white */
  gray: (p: Placed) => number;
  alpha: (p: Placed) => number;
};

export class WorksRenderer {
  private renderer: Renderer;
  private gl: Renderer["gl"];
  private program: Program;
  private geometry: Geometry;
  private textures = new Map<string, Texture>();
  readonly canvas: HTMLCanvasElement;

  constructor(container: HTMLElement) {
    this.renderer = new Renderer({
      dpr: Math.min(window.devicePixelRatio, 2),
      alpha: true,
      premultipliedAlpha: false,
      antialias: true,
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
      },
    });
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h);
    this.program.uniforms.uViewport.value = [w, h];
  }

  private textureFor(work: Work, periodIndex: number, seed: number) {
    let t = this.textures.get(work.id);
    if (t) return t;
    t = new Texture(this.gl, {
      image: placeholderCanvas(work, periodIndex, seed),
      generateMipmaps: false,
      minFilter: this.gl.LINEAR,
    });
    this.textures.set(work.id, t);
    if (work.image?.url) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => {
        t!.image = img;
      };
      img.src = work.image.url;
    }
    return t;
  }

  render(placed: Placed[], periodIndexOf: (id: string) => number, state: DrawState) {
    const gl = this.gl;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const u = this.program.uniforms;
    for (const p of placed) {
      if (p.item.kind !== "work") continue;
      const { work, period, index } = p.item;
      u.tMap.value = this.textureFor(work, periodIndexOf(period.id), index);
      // snap to whole pixels so neighbouring works meet without hairline gaps
      const x0 = Math.round(p.x);
      const x1 = Math.round(p.x + p.w);
      u.uRect.value = [x0, Math.round(p.y), x1 - x0, Math.round(p.h)];
      u.uGray.value = state.gray(p);
      u.uAlpha.value = state.alpha(p);
      this.program.use();
      this.geometry.draw({ program: this.program, mode: gl.TRIANGLES });
    }
  }

  destroy() {
    this.canvas.remove();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
