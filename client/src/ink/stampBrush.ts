import { brushOutlineOptions } from "./brushes";
import { grainValues } from "./grain";
import { tuning } from "./penTuning";
import { outlineSamples } from "./smoothOutline";
import type { Point } from "./types";

/**
 * 도장(dab) 브러시 엔진 — 연필 · 수채화 브러시 · 가져온 브러시.
 *
 * 그림 앱(Procreate, Painter, Krita)처럼 획을 따라 촘촘히 붓 모양(shape)을 찍고, 종이 결(grain)로 거른다.
 *   1. 경로를 Catmull-Rom으로 이어 간격(spacing × 크기)마다 도장 자리를 고른다
 *   2. 자리마다 필압 → 크기·진하기 (연필: 살살 = 종이 결이 비치고, 꾹 = 흑연이 뭉쳐 진하게)
 *   3. 도장은 색을 입힌 붓 모양 그림 — 돌리기: 획 방향을 따라 / 무작위 / 안 돌림
 *   4. 종이 결은 월드 좌표에 고정 (겹쳐 그어도 같은 결, 확대해도 지글거리지 않음)
 * 연필은 쓰는 동안에도 같은 도장 엔진으로 그린다 (createLiveStamp) — 떼는 순간 모양이 바뀌지 않는다.
 *
 * 수채화 (v2, 2026-12-29) — 도장 대신 물감 한 덩어리 + 물:
 *   가운데 물감(core) → 가장자리를 흔든 옅은 막 여러 겹(bleed, Tyler Hobbs 방식) → 펜이 머문 곳에
 *   물감 고임(pool) → 마르며 진해지는 테두리(wet edge) → 종이 결. 다 그으면 막이 번지듯 나타난다.
 * 손맛 숫자는 penTuning.json의 pencil · brush.
 */

export interface StampBrush {
  id: string;
  name: string;
  /** 붓 모양 — 알파(흰 = 물감)가 든 정사각 그림 (data URL). 없으면 둥근 모양 */
  shape?: string | undefined;
  /** 둥근 모양일 때 가장자리 단단함 0(부드러움)~1(단단함) */
  hardness: number;
  /** 종이 결 — 그림(data URL) 또는 기본 결 이름 */
  grain?: string | undefined;
  /** 결이 묻는 정도 0~1 (0 = 결 없음) */
  grainDepth: number;
  /** 결 칸 크기 (월드 px) */
  grainScale: number;
  /** 도장 간격 (크기 대비) */
  spacing: number;
  /** 도장 하나의 진하기 */
  flow: number;
  /** 필압 → 크기, 필압 → 진하기 (0 = 영향 없음, 1 = 전부) */
  sizePressure: number;
  opacityPressure: number;
  /** 필압 → 진하기 곡선 (1 = 곧게, 크면 살살 쓸 때 더 옅게) */
  opacityGamma?: number | undefined;
  /** 도장 돌리기 */
  rotation: "follow" | "random" | "none";
  /** 크기 떨림 0~1 */
  jitter: number;
  /** 수채화: 젖은 가장자리 · 곱하기 합성 */
  wet: boolean;
}

/** 연필 (가중치 = penTuning.pencil) */
export function pencilBrush(): StampBrush {
  const t = tuning().pencil;
  return {
    id: "pencil",
    name: "연필",
    hardness: t.hardness,
    grain: "pencil",
    grainDepth: t.grainDepth,
    grainScale: t.grainScale,
    spacing: t.spacing,
    flow: t.flow,
    sizePressure: t.sizePressure,
    opacityPressure: t.opacityPressure,
    opacityGamma: t.opacityGamma,
    rotation: "random",
    jitter: t.jitter,
    wet: false,
  };
}

/** 수채화 브러시 (가중치 = penTuning.brush) */
export function watercolorBrush(): StampBrush {
  const t = tuning().brush;
  return {
    id: "brush",
    name: "수채화 브러시",
    hardness: 0.8,
    grain: "paper",
    grainDepth: t.grainDepth,
    grainScale: t.grainScale,
    spacing: 0.06,
    flow: 0.09,
    sizePressure: 0.9,
    opacityPressure: 0.5,
    rotation: "random",
    jitter: 0.15,
    wet: true,
  };
}

// ─────────────────────────────────────────────────────────── 그림 재료 (한 번만)

const shapeCache = new Map<string, HTMLCanvasElement>();
const imageCache = new Map<string, HTMLImageElement>();

/** data URL 그림 — 다 읽히면 다시 그리라고 알린다 */
function loadImage(url: string, onReady: () => void): HTMLImageElement | null {
  let img = imageCache.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    imageCache.set(url, img);
  }
  if (img.complete && img.naturalWidth > 0) return img;
  img.addEventListener("load", onReady, { once: true });
  return null;
}

/** 붓 모양에 색을 입힌 도장 (128×128) */
function tintedStamp(brush: StampBrush, color: string, onReady: () => void): HTMLCanvasElement | null {
  const key = `${brush.id}|${color}|${brush.hardness}|${brush.shape ? brush.shape.length : 0}`;
  const hit = shapeCache.get(key);
  if (hit) return hit;
  const S = 128;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  if (brush.shape) {
    const img = loadImage(brush.shape, onReady);
    if (!img) return null;
    ctx.drawImage(img, 0, 0, S, S);
  } else {
    // 둥근 모양: 단단함만큼 가운데는 꽉, 가장자리로 갈수록 옅게
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(Math.max(0.01, Math.min(0.98, brush.hardness)), "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }
  // 색 입히기: 모양의 알파는 그대로, 색만 바꾼다
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, S, S);
  shapeCache.set(key, c);
  return c;
}

const grainCache = new Map<string, HTMLCanvasElement>();
/** 결 그림 (알파 = 묻는 정도) */
function grainTile(brush: StampBrush, onReady: () => void): HTMLCanvasElement | null {
  const name = brush.grain;
  if (!name) return null;
  const hit = grainCache.get(name);
  if (hit) return hit;
  const S = 128;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(S, S);
  if (name === "pencil" || name === "paper") {
    const v = name === "pencil" ? grainValues(11, 0.62, 0.55) : grainValues(41, 0.75, 1.4, 1);
    for (let i = 0; i < v.length; i++) {
      img.data[i * 4 + 3] = Math.round((v[i] as number) * 255);
    }
    ctx.putImageData(img, 0, 0);
  } else {
    // 가져온 결 그림: 밝은 곳 = 묻는 곳
    const src = loadImage(name, onReady);
    if (!src) return null;
    ctx.drawImage(src, 0, 0, S, S);
    const d = ctx.getImageData(0, 0, S, S);
    for (let i = 0; i < S * S; i++) {
      const lum = ((d.data[i * 4] as number) + (d.data[i * 4 + 1] as number) + (d.data[i * 4 + 2] as number)) / 3;
      d.data[i * 4 + 3] = Math.round(lum * ((d.data[i * 4 + 3] as number) / 255));
    }
    ctx.putImageData(d, 0, 0);
  }
  grainCache.set(name, c);
  return c;
}

// ─────────────────────────────────────────────────────────── 도장 자리

export interface Dab {
  x: number;
  y: number;
  p: number;
  /** 획 방향 (라디안) */
  dir: number;
  /** 이 도장이 놓인 구간 (점 i → i+1) — 그리는 중에 굳혀도 되는지 판단 */
  seg: number;
}

/** 경로를 따라 간격마다 도장 자리 (필압은 사이를 이어 준다) */
export function placeDabs(points: readonly Point[], step: (p: number) => number): Dab[] {
  const n = points.length;
  if (n === 0) return [];
  const P = (i: number) => points[Math.max(0, Math.min(n - 1, i))] as Point;
  // 촘촘한 중심선 (Catmull-Rom)
  const line: Array<{ x: number; y: number; p: number; seg: number }> = [{ x: P(0).x, y: P(0).y, p: P(0).p, seg: 0 }];
  for (let i = 0; i < n - 1; i++) {
    const p0 = P(i - 1);
    const p1 = P(i);
    const p2 = P(i + 1);
    const p3 = P(i + 2);
    const k = Math.max(1, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / 0.5));
    for (let j = 1; j <= k; j++) {
      const t = j / k;
      const t2 = t * t;
      const t3 = t2 * t;
      line.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        p: p1.p + (p2.p - p1.p) * t,
        seg: i,
      });
    }
  }
  const out: Dab[] = [];
  let carry = 0;
  let dir = 0;
  const l0 = line[0] as { x: number; y: number; p: number };
  out.push({ x: l0.x, y: l0.y, p: l0.p, dir, seg: 0 });
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1] as { x: number; y: number; p: number };
    const b = line[i] as { x: number; y: number; p: number; seg: number };
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg === 0) continue;
    dir = Math.atan2(b.y - a.y, b.x - a.x);
    let d = step(a.p) - carry;
    while (d <= seg) {
      const t = d / seg;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, p: a.p + (b.p - a.p) * t, dir, seg: b.seg });
      d += step(a.p);
    }
    carry = seg - (d - step(a.p));
  }
  return out;
}

/** 같은 획은 늘 같은 떨림 (다시 그려도 모양이 그대로) — 상태를 복사할 수 있는 xorshift */
class Rng {
  constructor(public s: number) {
    this.s = s >>> 0 || 1;
  }
  next(): number {
    let s = this.s;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.s = s >>> 0;
    return (this.s % 10000) / 10000;
  }
  clone(): Rng {
    return new Rng(this.s);
  }
}

// ─────────────────────────────────────────────────────────── 그리기

export interface RasterStroke {
  url: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 필압이 꺼진 획은 가운데 필압(0.5)으로 */
const flatten = (points: readonly Point[], pressure: boolean): readonly Point[] => (pressure ? points : points.map((p) => ({ ...p, p: 0.5 })));

const sizeOf = (brush: StampBrush, width: number) => (p: number) => width * (1 - brush.sizePressure + brush.sizePressure * Math.min(2, p * 2));
const alphaOf = (brush: StampBrush, p: number) => {
  const q = Math.min(1, p * 2) ** (brush.opacityGamma ?? 1);
  return Math.max(0, Math.min(1, brush.flow * (1 - brush.opacityPressure + brush.opacityPressure * q)));
};

function dabsOf(points: readonly Point[], brush: StampBrush, width: number): Dab[] {
  const size = sizeOf(brush, width);
  // 간격 하한 0.25 px(도장 수 제한)는 도장이 그보다 작으면 틈이 생겨 점선이 된다 → 도장 크기의 35 %를 넘지 않게
  return placeDabs(points, (p) => {
    const sz = size(p);
    return Math.max(Math.min(0.25, sz * 0.35), sz * brush.spacing, 0.01);
  });
}

interface Canvas2 {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  minX: number;
  minY: number;
  w: number;
  h: number;
  s: number;
}

/** 월드 상자(minX…maxY)를 배율 s로 담는 캔버스 — 너무 크면 해상도를 낮춘다 (한 변 4096 화소까지) */
function canvasFor(minX: number, minY: number, maxX: number, maxY: number, scale: number): Canvas2 | null {
  const w = maxX - minX;
  const h = maxY - minY;
  const s = Math.min(scale, 4096 / Math.max(w, h, 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(w * s));
  canvas.height = Math.max(1, Math.ceil(h * s));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(s, 0, 0, s, -minX * s, -minY * s);
  return { canvas, ctx, minX, minY, w, h, s };
}

/** 도장 찍기 (rng를 도장 차례대로 쓴다) */
function paintDabs(ctx: CanvasRenderingContext2D, dabs: readonly Dab[], brush: StampBrush, stamp: HTMLCanvasElement, width: number, rng: Rng): void {
  const size = sizeOf(brush, width);
  for (const d of dabs) {
    const jit = rng.next();
    const rot = brush.rotation === "follow" ? d.dir : brush.rotation === "random" ? rng.next() * Math.PI * 2 : 0;
    const sz = size(d.p) * (1 - brush.jitter / 2 + brush.jitter * jit);
    if (sz <= 0.05) continue;
    ctx.globalAlpha = alphaOf(brush, d.p);
    ctx.save();
    ctx.translate(d.x, d.y);
    if (rot) ctx.rotate(rot);
    ctx.drawImage(stamp, -sz / 2, -sz / 2, sz, sz);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

/** 종이 결: 결의 알파만큼만 남긴다 (결 깊이만큼 섞어서) — 결은 월드 좌표에 고정 */
function applyGrain(c: Canvas2, brush: StampBrush, grain: HTMLCanvasElement): void {
  const { ctx, minX, minY, w, h, s } = c;
  const pat = ctx.createPattern(grain, "repeat");
  if (!pat) return;
  const k = brush.grainScale / 128;
  pat.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
  const layer = document.createElement("canvas");
  layer.width = c.canvas.width;
  layer.height = c.canvas.height;
  const lctx = layer.getContext("2d");
  if (!lctx) return;
  lctx.setTransform(s, 0, 0, s, -minX * s, -minY * s);
  lctx.fillStyle = `rgba(0,0,0,${1 - brush.grainDepth})`;
  lctx.fillRect(minX, minY, w, h);
  lctx.fillStyle = pat;
  lctx.globalAlpha = brush.grainDepth;
  lctx.fillRect(minX, minY, w, h);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

function bounds(pts: ReadonlyArray<{ x: number; y: number }>, pad: number): [number, number, number, number] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const d of pts) {
    if (d.x < minX) minX = d.x;
    if (d.y < minY) minY = d.y;
    if (d.x > maxX) maxX = d.x;
    if (d.y > maxY) maxY = d.y;
  }
  return [minX - pad, minY - pad, maxX + pad, maxY + pad];
}

/** 도장 몇 개를 그림 한 장으로 (연필 — 다 그은 획과 그리는 중 조각이 같이 쓴다) */
function rasterDabs(dabs: readonly Dab[], brush: StampBrush, stamp: HTMLCanvasElement, grain: HTMLCanvasElement | null, width: number, scale: number, rng: Rng): RasterStroke | null {
  if (dabs.length === 0) return null;
  const pad = width * (1 + brush.sizePressure) * 0.6 + 1;
  const [x0, y0, x1, y1] = bounds(dabs, pad);
  const c = canvasFor(x0, y0, x1, y1, scale);
  if (!c) return null;
  paintDabs(c.ctx, dabs, brush, stamp, width, rng);
  if (grain) applyGrain(c, brush, grain);
  return { url: c.canvas.toDataURL("image/png"), x: c.minX, y: c.minY, w: c.w, h: c.h };
}

// ─────────────────────────────────────────────────────────── 수채화

/** 획을 따라 천천히 바뀌는 잡음 (-1~1) — 씨앗마다 다른 물결 */
function smoothNoise(rng: Rng, length: number, wavelength: number): (s: number) => number {
  const n = Math.max(2, Math.ceil(length / Math.max(1, wavelength)) + 2);
  const knots = Array.from({ length: n }, () => rng.next() * 2 - 1);
  return (s: number) => {
    const u = Math.max(0, s / Math.max(1, wavelength));
    const i = Math.floor(u);
    const f = u - i;
    const a = knots[Math.min(n - 1, i)] as number;
    const b = knots[Math.min(n - 1, i + 1)] as number;
    const e = f * f * (3 - 2 * f);
    return a + (b - a) * e;
  };
}

/** 굵기가 바뀌는 리본 (중심선 + 반지름) 하나를 칠한다 — 양 끝은 둥글게 */
function fillRibbon(ctx: CanvasRenderingContext2D, sm: ReadonlyArray<{ x: number; y: number; r: number }>): void {
  const n = sm.length;
  if (n === 0) return;
  ctx.beginPath();
  if (n === 1) {
    const a = sm[0] as { x: number; y: number; r: number };
    ctx.arc(a.x, a.y, Math.max(0.05, a.r), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const L: Array<[number, number]> = [];
  const R: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const a = sm[Math.max(0, i - 1)] as { x: number; y: number };
    const b = sm[Math.min(n - 1, i + 1)] as { x: number; y: number };
    const c = sm[i] as { x: number; y: number; r: number };
    let tx = b.x - a.x;
    let ty = b.y - a.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    L.push([c.x - ty * c.r, c.y + tx * c.r]);
    R.push([c.x + ty * c.r, c.y - tx * c.r]);
  }
  ctx.moveTo((L[0] as [number, number])[0], (L[0] as [number, number])[1]);
  for (const [x, y] of L) ctx.lineTo(x, y);
  for (let i = R.length - 1; i >= 0; i--) ctx.lineTo((R[i] as [number, number])[0], (R[i] as [number, number])[1]);
  ctx.closePath();
  // 둥근 끝도 같은 경로에 — 한 번에 칠해야 겹친 곳이 두 번 진해지지 않는다 (끝 구슬 방지).
  // 원은 리본과 같은 방향으로 감아야 nonzero에서 겹친 곳이 구멍이 되지 않는다
  let area = 0;
  const ring = [...L, ...[...R].reverse()];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i] as [number, number];
    const b = ring[(i + 1) % ring.length] as [number, number];
    area += a[0] * b[1] - b[0] * a[1];
  }
  for (const k of [0, n - 1]) {
    const c = sm[k] as { x: number; y: number; r: number };
    ctx.moveTo(c.x + c.r, c.y);
    ctx.arc(c.x, c.y, Math.max(0.05, c.r), 0, Math.PI * 2, area < 0);
  }
  ctx.fill("nonzero");
}

/** 펜이 머문 곳 (물감이 고이는 자리) — [x, y, 머문 시간 ms] */
export function dwellSpots(points: readonly Point[], radius: number): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  let ax = 0;
  let ay = 0;
  let acc = 0;
  let cnt = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const dt = Math.max(0, b.t - a.t);
    // 느린 구간 (반지름의 1/4을 지나는 데 20ms보다 오래) = 머무는 중
    if (d < radius * 0.25 && dt > 0 && d / dt < (radius * 0.25) / 20) {
      ax += b.x;
      ay += b.y;
      acc += dt;
      cnt += 1;
    } else if (cnt > 0) {
      out.push([ax / cnt, ay / cnt, acc]);
      ax = ay = acc = cnt = 0;
    }
  }
  if (cnt > 0) out.push([ax / cnt, ay / cnt, acc]);
  return out.filter((s) => s[2] > 40);
}

/** #RRGGBB → rgba (그라데이션 끝을 같은 색의 투명으로 — 검게 번지지 않게) */
function colorAlpha(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1] as string, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** 수채화 획 한 장 */
function renderWatercolor(points: readonly Point[], brush: StampBrush, color: string, width: number, scale: number, seed: number, onReady: () => void): RasterStroke | null {
  const t = tuning().brush;
  const grain = brush.grainDepth > 0 ? grainTile(brush, onReady) : null;
  const opt = brushOutlineOptions({ tool: "pen", brush: "brush" }, width);
  const core = outlineSamples(points, opt);
  if (core.length === 0) return null;
  const rMax = core.reduce((m, s) => Math.max(m, s.r), 0);
  const spread = 1 + t.bleedAmount * 1.6 + t.poolAmount * 0.6;
  const pad = rMax * spread + width * t.bleedSoft * 3 + 3;
  const [x0, y0, x1, y1] = bounds(core, pad);
  const c = canvasFor(x0, y0, x1, y1, scale);
  if (!c) return null;
  const { ctx } = c;
  ctx.fillStyle = color;
  const rng = new Rng(seed);

  // 1. 번지는 막: 가장자리를 천천히 흔든 옅은 리본 여러 겹 (흐리게)
  const acc = [0];
  for (let i = 1; i < core.length; i++) acc.push((acc[i - 1] as number) + Math.hypot((core[i] as { x: number }).x - (core[i - 1] as { x: number }).x, (core[i] as { y: number }).y - (core[i - 1] as { y: number }).y));
  const total = acc[acc.length - 1] as number;
  const layers = Math.max(0, Math.round(t.bleedLayers));
  ctx.filter = t.bleedSoft > 0 ? `blur(${Math.max(0.5, width * t.bleedSoft * c.s)}px)` : "none";
  for (let k = 0; k < layers; k++) {
    const wob = smoothNoise(rng, total, Math.max(4, rMax * (2 + rng.next() * 3)));
    const shift = smoothNoise(rng, total, Math.max(6, rMax * 4));
    ctx.globalAlpha = t.bleedAlpha;
    fillRibbon(
      ctx,
      core.map((s, i) => {
        const a = acc[i] as number;
        const grow = 1 + t.bleedAmount * (0.55 + 0.45 * wob(a)) * (0.6 + 0.4 * (k / Math.max(1, layers - 1)));
        const off = shift(a) * t.bleedAmount * s.r * 0.35;
        return { x: s.x + off, y: s.y - off, r: s.r * grow };
      }),
    );
  }
  ctx.filter = "none";
  // 2. 가운데 물감
  ctx.globalAlpha = t.coreAlpha;
  fillRibbon(ctx, core);
  // 3. 머문 곳에 물감 고임 (가장자리가 더 진한 동그라미)
  if (t.poolAmount > 0) {
    for (const [x, y, ms] of dwellSpots(points, Math.max(1, width / 2))) {
      const f = Math.min(1, ms / Math.max(1, t.poolMs));
      const r = (width / 2) * (1 + t.poolAmount * f) * 1.1;
      // 마른 물감 자국처럼 가운데보다 가장자리 고리가 진하다
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, colorAlpha(color, 0.55));
      g.addColorStop(0.78, colorAlpha(color, 1));
      g.addColorStop(1, colorAlpha(color, 0));
      ctx.globalAlpha = Math.min(0.9, t.poolAmount * f * 0.6);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = color;
  }
  ctx.globalAlpha = 1;

  // 4. 젖은 가장자리 — 물감이 테두리로 밀려 마르며 진해진다 (흐린 사본과의 차이만큼 더한다)
  if (t.edgeDarken > 0) {
    const cw = c.canvas.width;
    const ch = c.canvas.height;
    const blur = document.createElement("canvas");
    blur.width = cw;
    blur.height = ch;
    const bctx = blur.getContext("2d");
    if (bctx) {
      bctx.filter = `blur(${Math.max(1.5, width * t.edgeBlur * c.s)}px)`;
      bctx.drawImage(c.canvas, 0, 0);
      const A = ctx.getImageData(0, 0, cw, ch);
      const B = bctx.getImageData(0, 0, cw, ch);
      for (let i = 3; i < A.data.length; i += 4) {
        const a = A.data[i] as number;
        const edge = Math.max(0, a - (B.data[i] as number));
        A.data[i] = Math.min(255, a * 0.85 + edge * t.edgeDarken);
      }
      ctx.putImageData(A, 0, 0);
    }
  }
  // 5. 종이 결
  if (grain) applyGrain(c, brush, grain);
  return { url: c.canvas.toDataURL("image/png"), x: c.minX, y: c.minY, w: c.w, h: c.h };
}

/**
 * 획 하나를 그림으로. width = 기본 굵기(월드 px), scale = 월드 1px당 화소 수.
 * 재료(가져온 그림)가 아직 안 읽혔으면 null — onReady가 불리면 다시 부른다.
 */
export function renderStampStroke(points: readonly Point[], brush: StampBrush, color: string, width: number, opacity: number, scale: number, seed: number, onReady: () => void, pressure = true): RasterStroke | null {
  if (typeof document === "undefined" || points.length === 0) return null;
  const pts = flatten(points, pressure);
  if (brush.wet && !brush.shape) return renderWatercolor(pts, brush, color, width, scale, seed, onReady);
  const stamp = tintedStamp(brush, color, onReady);
  if (!stamp) return null;
  const grain = brush.grainDepth > 0 ? grainTile(brush, onReady) : null;
  if (brush.grain && brush.grainDepth > 0 && !grain) return null;
  // 투명도(opacity)는 여기서 칠하지 않는다 — 그리는 쪽이 <image opacity>로 그림 전체에 한 번 (그리는 중 조각과 같게)
  void opacity;
  return rasterDabs(dabsOf(pts, brush, width), brush, stamp, grain, width, scale, new Rng(seed));
}

/**
 * 그리는 중인 연필·가져온 브러시 — 다 그은 획과 같은 도장 엔진으로 조각조각 그린다.
 * 굳은 도장(뒤에 올 점이 더 이상 바꾸지 못하는 구간)은 그림 조각으로 붙여 두고,
 * 펜촉 근처만 매 프레임 다시 그린다. 투명도는 묶음(<g opacity>)에 한 번 — 다 그은 획과 같다.
 * 재료가 아직 없으면 null (그때는 벡터 미리보기로).
 */
/** 획의 무늬 씨앗 — 첫 점에서 정한다: 그리는 중과 다 그은 그림이 같은 무작위 무늬를 쓰게 */
export function strokeSeed(points: readonly Point[]): number {
  const p = points[0];
  if (!p) return 0x9e3779b1;
  let h = 2166136261;
  for (const v of [Math.round(p.x * 100), Math.round(p.y * 100)]) h = Math.imul(h ^ (v | 0), 16777619);
  return h >>> 0;
}

export function createLiveStamp(
  brush: StampBrush,
  color: string,
  width: number,
  scale: number,
  layer: SVGGElement,
  pressure: boolean,
): { update(points: readonly Point[], final?: boolean): void; clear(): void } | null {
  if (typeof document === "undefined") return null;
  const stamp = tintedStamp(brush, color, () => undefined);
  if (!stamp) return null;
  const grain = brush.grainDepth > 0 ? grainTile(brush, () => undefined) : null;
  if (brush.grain && brush.grainDepth > 0 && !grain) return null;
  const NS = "http://www.w3.org/2000/svg";
  let rng: Rng | null = null;
  let painted = 0;
  const tail = document.createElementNS(NS, "image");
  tail.setAttribute("preserveAspectRatio", "none");
  layer.appendChild(tail);
  const place = (el: SVGImageElement, r: RasterStroke) => {
    el.setAttribute("href", r.url);
    el.setAttribute("x", String(r.x));
    el.setAttribute("y", String(r.y));
    el.setAttribute("width", String(r.w));
    el.setAttribute("height", String(r.h));
  };
  return {
    update(points, final = false) {
      rng ??= new Rng(strokeSeed(points));
      const dabs = dabsOf(flatten(points, pressure), brush, width);
      // 마지막 두 구간은 다음 점이 오면 모양이 바뀐다 (Catmull-Rom) — 그 앞까지만 굳힌다
      const stableSeg = final ? Infinity : points.length - 3;
      let stable = painted;
      while (stable < dabs.length && (dabs[stable] as Dab).seg < stableSeg) stable++;
      if (stable - painted >= 6 || (final && stable > painted)) {
        const r = rasterDabs(dabs.slice(painted, stable), brush, stamp, grain, width, scale, rng);
        if (r) {
          const el = document.createElementNS(NS, "image");
          el.setAttribute("preserveAspectRatio", "none");
          place(el, r);
          layer.insertBefore(el, tail);
        }
        painted = stable;
      }
      const rest = dabs.slice(painted);
      const r = rest.length > 0 ? rasterDabs(rest, brush, stamp, grain, width, scale, rng.clone()) : null;
      if (r) place(tail, r);
      else tail.removeAttribute("href");
    },
    clear() {
      while (layer.firstChild) layer.removeChild(layer.firstChild);
    },
  };
}
