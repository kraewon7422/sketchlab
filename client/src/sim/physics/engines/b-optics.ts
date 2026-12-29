import { wavelengthRGB } from "./b-kit";

/**
 * 광학 샌드박스 엔진 — 화면 없는 광선 추적.
 *   요소: 광원(광선·평행광·점광원·물체), 얇은 렌즈, 평면·구면 거울, 유리(직사각형·반원), 프리즘, 광섬유
 *   유리는 모두 공기(n = 1) 속에 있다고 본다. 백색광은 유리에 처음 꺾일 때 파장별 광선으로 갈라진다(분산).
 *   좌표는 화면 px (10 px = 1 cm로 읽어 준다).
 */

export type Glass = "silica" | "bk7" | "flint" | "water" | "diamond";
export type Kind = "source" | "lens" | "mirror" | "block" | "prism" | "fibre";
export type Src = "ray" | "beam" | "point" | "object";

/**
 * 코시 식 n(λ) = A + B/λ² (λ: μm).
 *   용융 석영·BK7·SF10 계수는 Wikipedia "Cauchy's equation" 표 (Jenkins & White, Fundamentals of Optics).
 *   물·다이아몬드는 n_D(589 nm)와 분산(n_F − n_C)에 맞춘 근사값.
 */
export const GLASS: Record<Glass, { A: number; B: number; ko: string; en: string }> = {
  silica: { A: 1.458, B: 0.00354, ko: "석영", en: "Fused silica" },
  bk7: { A: 1.5046, B: 0.0042, ko: "크라운 BK7", en: "Crown BK7" },
  flint: { A: 1.728, B: 0.01342, ko: "플린트 SF10", en: "Flint SF10" },
  water: { A: 1.324, B: 0.00309, ko: "물", en: "Water" },
  diamond: { A: 2.379, B: 0.0131, ko: "다이아몬드", en: "Diamond" },
};
export const GLASSES = Object.keys(GLASS) as Glass[];

/** 굴절률 n(λ) — λ는 nm */
export function cauchy(g: Glass, nm: number): number {
  const um = nm / 1000;
  const c = GLASS[g];
  return c.A + c.B / (um * um);
}

/** 백색광을 나눌 파장 (nm) */
export const WHITE_NM = [405, 435, 465, 490, 515, 545, 575, 600, 630, 665] as const;
/** 백색광의 대표 파장 (나트륨 D선) */
export const NM_D = 589;

/** 한 요소 — 모든 칸을 늘 갖는다(저장·슬라이더가 단순해진다). 종류마다 쓰는 칸만 쓴다 */
export interface El {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  /** 라디안 — 광원: 나가는 방향, 렌즈: 광축, 거울: 앞면 법선, 유리: 회전 */
  ang: number;
  /** 광원 종류 */
  src: Src;
  /** 파장 nm (0 = 백색광) */
  nm: number;
  /** 광선 수 */
  count: number;
  /** 평행광 폭(px) 또는 부채꼴 각(도) */
  spread: number;
  /** 렌즈 초점 거리 px (+ 볼록, − 오목) */
  f: number;
  /** 렌즈·거울 높이, 물체 높이, 유리 높이, 광섬유 굵기 (px) */
  h: number;
  /** 거울 곡률 반지름 px (0 평면, + 오목, − 볼록) */
  R: number;
  /** 유리 폭, 프리즘 변 길이, 반원 지름 (px) */
  w: number;
  glass: Glass;
  /** 프리즘 꼭지각 (도) */
  apex: number;
  /** 광섬유 굽힘 (도) */
  bend: number;
  /** 광섬유 길이 (px) */
  len: number;
  /** 유리 모양: 0 직사각형, 1 반원 */
  shape: number;
}

export function makeEl(kind: Kind, id: number, x: number, y: number, over: Partial<El> = {}): El {
  const base: El = { id, kind, x, y, ang: 0, src: "ray", nm: 0, count: 7, spread: 60, f: 120, h: 140, R: 0, w: 140, glass: "bk7", apex: 60, bend: 70, len: 300, shape: 0 };
  if (kind === "source") Object.assign(base, { nm: 650, h: 60, spread: 60 });
  if (kind === "block") Object.assign(base, { w: 150, h: 90 });
  if (kind === "prism") Object.assign(base, { w: 140, glass: "flint" as Glass });
  if (kind === "fibre") Object.assign(base, { h: 28, len: 300 });
  return { ...base, ...over };
}

// ── 순수 공식

/** 스넬의 법칙 굴절: 단위 방향 d, 들어오는 쪽을 향한 단위 법선 n (d·n < 0). 전반사면 null */
export function refractDir(dx: number, dy: number, nx: number, ny: number, n1: number, n2: number): [number, number] | null {
  const cosi = -(dx * nx + dy * ny);
  const eta = n1 / n2;
  const k = 1 - eta * eta * (1 - cosi * cosi);
  if (k < 0) return null;
  const a = eta * cosi - Math.sqrt(k);
  return [eta * dx + a * nx, eta * dy + a * ny];
}

/** 임계각 (라디안) — n1 > n2일 때만 */
export function criticalAngle(n1: number, n2: number): number {
  return n1 > n2 ? Math.asin(n2 / n1) : NaN;
}

/** 얇은 렌즈·거울 공식 1/f = 1/a + 1/b → b (상 거리; 음수면 허상) */
export function imageDistance(f: number, a: number): number {
  return Math.abs(a - f) < 1e-9 ? Infinity : (f * a) / (a - f);
}

/** 프레넬 반사율 (편광 안 된 빛) */
export function fresnel(cosi: number, cost: number, n1: number, n2: number): number {
  const rs = (n1 * cosi - n2 * cost) / (n1 * cosi + n2 * cost);
  const rp = (n2 * cosi - n1 * cost) / (n2 * cosi + n1 * cost);
  return 0.5 * (rs * rs + rp * rp);
}

// ── 모양

const cs = (e: El) => [Math.cos(e.ang), Math.sin(e.ang)] as const;

/** 유리 요소의 다각형 (세계 좌표, x0,y0,x1,y1,…) — 유리가 아니면 null */
export function polygonOf(e: El): Float64Array | null {
  let loc: number[];
  if (e.kind === "block") {
    if (e.shape === 1) {
      // 반원: 평평한 면이 +x 쪽 (원점 = 평면의 가운데), 둥근 면은 −x 쪽
      const r = e.w / 2;
      loc = [0, -r];
      for (let i = 1; i < 64; i++) {
        const p = -Math.PI / 2 - (Math.PI * i) / 64;
        loc.push(r * Math.cos(p), r * Math.sin(p));
      }
      loc.push(0, r);
    } else {
      const a = e.w / 2;
      const b = e.h / 2;
      loc = [-a, -b, a, -b, a, b, -a, b];
    }
  } else if (e.kind === "prism") {
    const al = (e.apex * Math.PI) / 180;
    const base = 2 * e.w * Math.sin(al / 2);
    const ht = e.w * Math.cos(al / 2);
    loc = [0, (-2 * ht) / 3, base / 2, ht / 3, -base / 2, ht / 3];
  } else if (e.kind === "fibre") {
    // 가운데 줄: 앞 1/3 곧게 → 가운데 1/3 굽힘 → 뒤 1/3 곧게. 원점 = 들어가는 면 가운데
    const N = 60;
    const L = e.len;
    const B = (e.bend * Math.PI) / 180;
    const cx: number[] = [0];
    const cy: number[] = [0];
    const hd: number[] = [0];
    let x = 0;
    let y = 0;
    for (let i = 1; i <= N; i++) {
      const s0 = ((i - 0.5) / N) * L;
      const th = s0 < L / 3 ? 0 : s0 > (2 * L) / 3 ? B : (B * (s0 - L / 3)) / (L / 3);
      x += (L / N) * Math.cos(th);
      y += (L / N) * Math.sin(th);
      cx.push(x);
      cy.push(y);
      const sN = (i / N) * L;
      hd.push(sN < L / 3 ? 0 : sN > (2 * L) / 3 ? B : (B * (sN - L / 3)) / (L / 3));
    }
    const t = e.h / 2;
    const left: number[] = [];
    const right: number[] = [];
    for (let i = 0; i <= N; i++) {
      const th = hd[i]!;
      const nx = -Math.sin(th);
      const ny = Math.cos(th);
      left.push(cx[i]! - nx * t, cy[i]! - ny * t);
      right.push(cx[i]! + nx * t, cy[i]! + ny * t);
    }
    loc = [...left];
    for (let i = N; i >= 0; i--) loc.push(right[2 * i]!, right[2 * i + 1]!);
  } else return null;
  const [c, s] = cs(e);
  const out = new Float64Array(loc.length);
  for (let i = 0; i < loc.length; i += 2) {
    const lx = loc[i]!;
    const ly = loc[i + 1]!;
    out[i] = e.x + lx * c - ly * s;
    out[i + 1] = e.y + lx * s + ly * c;
  }
  return out;
}

/** 점이 다각형 안에 있는가 */
export function inPoly(p: Float64Array, x: number, y: number): boolean {
  let inside = false;
  const n = p.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = p[2 * i]!;
    const yi = p[2 * i + 1]!;
    const xj = p[2 * j]!;
    const yj = p[2 * j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 표면 하나: t 0 유리 모서리 · 1 렌즈 · 2 평면 거울 · 3 구면 거울 */
export interface Surf {
  t: 0 | 1 | 2 | 3;
  el: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** 유리: 바깥 법선 · 렌즈: 광축 · 거울: 중심 → 꼭짓점 방향(구면) 또는 앞면 법선(평면) */
  nx: number;
  ny: number;
  cx: number;
  cy: number;
  r: number;
  f: number;
  /** 반 높이 */
  hh: number;
  glass: Glass;
}

export interface Scene {
  surfs: Surf[];
  polys: (Float64Array | null)[];
}

function surf(t: Surf["t"], el: number, glass: Glass): Surf {
  return { t, el, ax: 0, ay: 0, bx: 0, by: 0, nx: 0, ny: 0, cx: 0, cy: 0, r: 0, f: 0, hh: 0, glass };
}

/** 거울의 실제 곡률 반지름 (너무 작으면 거울 높이에 맞게 키운다) */
export const mirrorR = (e: El) => (e.R === 0 ? 0 : Math.sign(e.R) * Math.max(Math.abs(e.R), e.h / 2 + 4));

/** 요소 목록 → 표면 목록 (바뀔 때만 만든다) */
export function buildScene(els: readonly El[]): Scene {
  const surfs: Surf[] = [];
  const polys: (Float64Array | null)[] = [];
  els.forEach((e, i) => {
    const p = polygonOf(e);
    polys.push(p);
    const [c, s] = cs(e);
    if (p) {
      const n = p.length / 2;
      let area = 0;
      for (let k = 0; k < n; k++) {
        const k2 = (k + 1) % n;
        area += p[2 * k]! * p[2 * k2 + 1]! - p[2 * k2]! * p[2 * k + 1]!;
      }
      const sg = area > 0 ? 1 : -1;
      for (let k = 0; k < n; k++) {
        const k2 = (k + 1) % n;
        const S = surf(0, i, e.glass);
        S.ax = p[2 * k]!;
        S.ay = p[2 * k + 1]!;
        S.bx = p[2 * k2]!;
        S.by = p[2 * k2 + 1]!;
        const dx = S.bx - S.ax;
        const dy = S.by - S.ay;
        const L = Math.hypot(dx, dy) || 1;
        S.nx = (sg * dy) / L;
        S.ny = (-sg * dx) / L;
        surfs.push(S);
      }
    } else if (e.kind === "lens" || (e.kind === "mirror" && e.R === 0)) {
      const S = surf(e.kind === "lens" ? 1 : 2, i, e.glass);
      const hh = e.h / 2;
      // 렌즈·거울 선은 광축(법선)에 수직
      S.ax = e.x + s * hh;
      S.ay = e.y - c * hh;
      S.bx = e.x - s * hh;
      S.by = e.y + c * hh;
      S.nx = c;
      S.ny = s;
      S.cx = e.x;
      S.cy = e.y;
      S.f = e.f;
      S.hh = hh;
      surfs.push(S);
    } else if (e.kind === "mirror") {
      const S = surf(3, i, e.glass);
      const R = mirrorR(e);
      S.r = Math.abs(R);
      S.cx = e.x + R * c;
      S.cy = e.y + R * s;
      // 중심 → 꼭짓점 단위 벡터
      S.nx = -Math.sign(R) * c;
      S.ny = -Math.sign(R) * s;
      S.ax = e.x;
      S.ay = e.y;
      S.hh = e.h / 2;
      surfs.push(S);
    }
  });
  return { surfs, polys };
}

/** 고른 요소의 굴절 기록 (스넬 읽기) */
export interface Snell {
  ok: boolean;
  n1: number;
  n2: number;
  /** 라디안 */
  th1: number;
  th2: number;
  tir: boolean;
  px: number;
  py: number;
  /** 들어오는 쪽을 향한 법선 */
  nx: number;
  ny: number;
  /** 들어온 방향 */
  dx: number;
  dy: number;
  nm: number;
}

const MAX_SEG = 12000;
const MAX_STACK = 4000;
const MAX_DEPTH = 80;
const FAR = 6000;
const EPS = 1e-4;

/**
 * 광선 추적기 — 버퍼를 한 번 만들어 계속 다시 쓴다(매번 새로 만들지 않음).
 *   seg: [x1, y1, x2, y2, 세기, 파장(0 = 백색)] × count
 */
export class Tracer {
  readonly seg = new Float32Array(MAX_SEG * 6);
  count = 0;
  readonly snell: Snell = { ok: false, n1: 1, n2: 1, th1: 0, th2: 0, tir: false, px: 0, py: 0, nx: 0, ny: 0, dx: 0, dy: 0, nm: 0 };
  private sx = new Float64Array(MAX_STACK);
  private sy = new Float64Array(MAX_STACK);
  private sdx = new Float64Array(MAX_STACK);
  private sdy = new Float64Array(MAX_STACK);
  private sI = new Float64Array(MAX_STACK);
  private snm = new Float64Array(MAX_STACK);
  private sd = new Int32Array(MAX_STACK);
  /** 백색광에서 갈라져 나온 광선 (약한 반사를 또 만들지 않는다 — 열 겹 유령이 생긴다) */
  private ss = new Uint8Array(MAX_STACK);
  private top = 0;

  private push(x: number, y: number, dx: number, dy: number, I: number, nm: number, depth: number, split = 0) {
    if (this.top >= MAX_STACK) return;
    const L = Math.hypot(dx, dy) || 1;
    const k = this.top++;
    this.sx[k] = x;
    this.sy[k] = y;
    this.sdx[k] = dx / L;
    this.sdy[k] = dy / L;
    this.sI[k] = I;
    this.snm[k] = nm;
    this.sd[k] = depth;
    this.ss[k] = split;
  }

  private emit(x1: number, y1: number, x2: number, y2: number, I: number, nm: number) {
    if (this.count >= MAX_SEG) return;
    const o = this.count++ * 6;
    const s = this.seg;
    s[o] = x1;
    s[o + 1] = y1;
    s[o + 2] = x2;
    s[o + 3] = y2;
    s[o + 4] = I;
    s[o + 5] = nm;
  }

  /** 광원에서 나가는 광선 쌓기 */
  private launch(e: El) {
    const c = Math.cos(e.ang);
    const s = Math.sin(e.ang);
    const n = Math.max(1, Math.round(e.count));
    if (e.src === "ray") this.push(e.x + c * 2, e.y + s * 2, c, s, 1, e.nm, 0);
    else if (e.src === "beam") {
      for (let i = 0; i < n; i++) {
        const o = n === 1 ? 0 : (i / (n - 1) - 0.5) * e.spread;
        this.push(e.x - s * o + c * 2, e.y + c * o + s * 2, c, s, 1, e.nm, 0);
      }
    } else {
      // 점광원·물체 끝: 부채꼴 (360°면 사방)
      let ox = e.x;
      let oy = e.y;
      if (e.src === "object") {
        ox = e.x + s * e.h;
        oy = e.y - c * e.h;
      }
      const span = (Math.min(360, e.spread) * Math.PI) / 180;
      const full = e.spread >= 359.5;
      for (let i = 0; i < n; i++) {
        const a = e.ang + (full ? (2 * Math.PI * i) / n : n === 1 ? 0 : (i / (n - 1) - 0.5) * span);
        this.push(ox, oy, Math.cos(a), Math.sin(a), 1, e.nm, 0);
      }
    }
  }

  /** 전부 다시 추적 — sel: 스넬 기록을 남길 요소 번호, partial: 약한 부분 반사도 따라간다 */
  trace(sc: Scene, els: readonly El[], sel: number, partial: boolean): void {
    this.count = 0;
    this.top = 0;
    const sn = this.snell;
    sn.ok = false;
    for (const e of els) if (e.kind === "source") this.launch(e);
    const surfs = sc.surfs;
    while (this.top > 0) {
      const k = --this.top;
      let ox = this.sx[k]!;
      let oy = this.sy[k]!;
      let dx = this.sdx[k]!;
      let dy = this.sdy[k]!;
      let I = this.sI[k]!;
      const nm = this.snm[k]!;
      let depth = this.sd[k]!;
      const split = this.ss[k]!;
      while (depth++ < MAX_DEPTH && I > 0.012) {
        // 가장 가까운 표면
        let best = Infinity;
        let bi = -1;
        for (let j = 0; j < surfs.length; j++) {
          const S = surfs[j]!;
          if (S.t === 3) {
            const fx = ox - S.cx;
            const fy = oy - S.cy;
            const b = fx * dx + fy * dy;
            const cc = fx * fx + fy * fy - S.r * S.r;
            const disc = b * b - cc;
            if (disc < 0) continue;
            const sq = Math.sqrt(disc);
            for (let r = 0; r < 2; r++) {
              const t = r === 0 ? -b - sq : -b + sq;
              if (t <= EPS || t >= best) continue;
              const px = ox + t * dx - S.cx;
              const py = oy + t * dy - S.cy;
              if (px * S.nx + py * S.ny <= 0) continue;
              if (Math.abs(-px * S.ny + py * S.nx) > S.hh) continue;
              best = t;
              bi = j;
              break;
            }
            continue;
          }
          const ex = S.bx - S.ax;
          const ey = S.by - S.ay;
          const den = dx * ey - dy * ex;
          if (den > -1e-12 && den < 1e-12) continue;
          const wx = S.ax - ox;
          const wy = S.ay - oy;
          const t = (wx * ey - wy * ex) / den;
          if (t <= EPS || t >= best) continue;
          const u = (wx * dy - wy * dx) / den;
          if (u < 0 || u > 1) continue;
          best = t;
          bi = j;
        }
        if (bi < 0) {
          this.emit(ox, oy, ox + dx * FAR, oy + dy * FAR, I, nm);
          break;
        }
        const S = surfs[bi]!;
        const px = ox + dx * best;
        const py = oy + dy * best;
        this.emit(ox, oy, px, py, I, nm);
        ox = px;
        oy = py;
        if (S.t === 1) {
          // 얇은 렌즈: 기울기 m' = m − y/f (광축 기준)
          const a = dx * S.nx + dy * S.ny;
          const sgn = a >= 0 ? 1 : -1;
          const vx = -S.ny;
          const vy = S.nx;
          const b = dx * vx + dy * vy;
          const yh = (px - S.cx) * vx + (py - S.cy) * vy;
          const m = b / Math.max(1e-9, Math.abs(a)) - yh / S.f;
          dx = sgn * S.nx + m * vx;
          dy = sgn * S.ny + m * vy;
          const L = Math.hypot(dx, dy);
          dx /= L;
          dy /= L;
          continue;
        }
        if (S.t === 2 || S.t === 3) {
          let nx = S.nx;
          let ny = S.ny;
          if (S.t === 3) {
            nx = (px - S.cx) / S.r;
            ny = (py - S.cy) / S.r;
          }
          const dn = dx * nx + dy * ny;
          dx -= 2 * dn * nx;
          dy -= 2 * dn * ny;
          I *= 0.95;
          continue;
        }
        // 유리 모서리
        const dn = dx * S.nx + dy * S.ny;
        const entering = dn < 0;
        const nx = entering ? S.nx : -S.nx;
        const ny = entering ? S.ny : -S.ny;
        const cosi = Math.min(1, Math.abs(dn));
        const nIn = cauchy(S.glass, nm === 0 ? NM_D : nm);
        const n1 = entering ? 1 : nIn;
        const n2 = entering ? nIn : 1;
        const eta = n1 / n2;
        const kk = 1 - eta * eta * (1 - cosi * cosi);
        const rx = dx + 2 * cosi * nx;
        const ry = dy + 2 * cosi * ny;
        const th1 = Math.acos(cosi);
        // 스넬 기록: 고른 요소에서 처음 꺾인 곳 (거의 수직이었으면 다음에 비스듬히 꺾인 곳)
        if (S.el === sel && (!sn.ok || (sn.th1 < 0.08 && th1 > sn.th1))) {
          sn.ok = true;
          sn.n1 = n1;
          sn.n2 = n2;
          sn.th1 = th1;
          sn.tir = kk < 0;
          sn.th2 = kk < 0 ? NaN : Math.asin(Math.min(1, eta * Math.sin(th1)));
          sn.px = px;
          sn.py = py;
          sn.nx = nx;
          sn.ny = ny;
          sn.dx = dx;
          sn.dy = dy;
          sn.nm = nm;
        }
        if (kk < 0) {
          // 전반사
          dx = rx;
          dy = ry;
          continue;
        }
        const cost = Math.sqrt(kk);
        const R = fresnel(cosi, cost, n1, n2);
        if (partial && !split && I * R > 0.025) this.push(px, py, rx, ry, I * R, nm, depth);
        if (nm === 0) {
          // 백색광 → 파장별로 나눈다
          for (const w of WHITE_NM) {
            const nw = cauchy(S.glass, w);
            const e1 = entering ? 1 / nw : nw;
            const k2 = 1 - e1 * e1 * (1 - cosi * cosi);
            if (k2 < 0) this.push(px, py, rx, ry, I, w, depth, 1);
            else {
              const a = e1 * cosi - Math.sqrt(k2);
              this.push(px, py, e1 * dx + a * nx, e1 * dy + a * ny, I * (1 - R), w, depth, 1);
            }
          }
          break;
        }
        const a = eta * cosi - cost;
        dx = eta * dx + a * nx;
        dy = eta * dy + a * ny;
        const L = Math.hypot(dx, dy);
        dx /= L;
        dy /= L;
        I *= 1 - R;
      }
    }
  }
}

/** 렌즈·거울이 만드는 상 — 물체(광원 "object")가 광축 가까이 있을 때만. 없으면 null */
export interface Img {
  /** 물체 거리 a, 상 거리 b (px), 배율 m */
  a: number;
  b: number;
  m: number;
  real: boolean;
  /** 상의 밑·끝 (세계 좌표) */
  bx: number;
  by: number;
  tx: number;
  ty: number;
}

export function imageOf(o: El, e: El): Img | null {
  if (o.kind !== "source" || o.src !== "object") return null;
  if (e.kind !== "lens" && e.kind !== "mirror") return null;
  let ux = Math.cos(e.ang);
  let uy = Math.sin(e.ang);
  const oc = Math.cos(o.ang);
  const os = Math.sin(o.ang);
  const tipX = o.x + os * o.h;
  const tipY = o.y - oc * o.h;
  if (e.kind === "lens" && ux * (e.x - o.x) + uy * (e.y - o.y) < 0) {
    ux = -ux;
    uy = -uy;
  }
  const vx = -uy;
  const vy = ux;
  const qx = o.x - e.x;
  const qy = o.y - e.y;
  // 렌즈: 물체는 광축 뒤쪽(−u), 거울: 앞쪽(+u)
  const a = e.kind === "lens" ? -(qx * ux + qy * uy) : qx * ux + qy * uy;
  const yb = qx * vx + qy * vy;
  if (a < 4 || Math.abs(yb) > Math.max(20, e.h * 0.25)) return null;
  const f = e.kind === "lens" ? e.f : mirrorR(e) === 0 ? Infinity : mirrorR(e) / 2;
  const b = f === Infinity ? -a : imageDistance(f, a);
  if (!Number.isFinite(b) || Math.abs(b) > 20000) return null;
  const m = -b / a;
  const yt = (tipX - e.x) * vx + (tipY - e.y) * vy;
  // 상의 자리: 렌즈는 +u 쪽으로 b, 거울은 앞쪽(+u)으로 b
  const sx = ux * b;
  const sy = uy * b;
  return { a, b, m, real: b > 0, bx: e.x + sx + vx * yb * m, by: e.y + sy + vy * yb * m, tx: e.x + sx + vx * yt * m, ty: e.y + sy + vy * yt * m };
}

// ─────────────────────────────── 얇은 막 간섭 · 편광 (파동 광학)

/**
 * 얇은 막 한 겹의 반사율 (정확한 에어리 식, s·p 평균): 공기 n0 → 막 nf (두께 t nm) → 바닥 ns.
 *   r = (r₀₁ + r₁₂ e^{2iδ}) / (1 + r₀₁ r₁₂ e^{2iδ}),  δ = 2π nf t cos θf / λ
 *   두 반사파의 길 차이 2 nf t cos θf 와 (굴절률이 큰 쪽에서 반사될 때의) 반 파장 뒤집힘이 색을 정한다.
 */
export function thinFilmR(nm: number, t: number, nf: number, ns: number, n0 = 1, theta0 = 0): number {
  const s0 = n0 * Math.sin(theta0);
  const cf2 = 1 - (s0 / nf) ** 2;
  const cs2 = 1 - (s0 / ns) ** 2;
  if (cf2 <= 0) return 1; // 막 안으로 못 들어감
  const c0 = Math.cos(theta0);
  const cf = Math.sqrt(cf2);
  const cs = Math.sqrt(Math.max(0, cs2));
  const d = (2 * Math.PI * nf * t * cf) / nm;
  const one = (r01: number, r12: number) => {
    // |(r01 + r12 e^{2iδ}) / (1 + r01 r12 e^{2iδ})|²
    const c = Math.cos(2 * d);
    const s = Math.sin(2 * d);
    const nr = r01 + r12 * c;
    const ni = r12 * s;
    const dr = 1 + r01 * r12 * c;
    const di = r01 * r12 * s;
    return (nr * nr + ni * ni) / (dr * dr + di * di);
  };
  const rs = one((n0 * c0 - nf * cf) / (n0 * c0 + nf * cf), (nf * cf - ns * cs) / (nf * cf + ns * cs));
  const rp = one((nf * c0 - n0 * cf) / (nf * c0 + n0 * cf), (ns * cf - nf * cs) / (ns * cf + nf * cs));
  return (rs + rp) / 2;
}

/** 반사광의 색 (흰빛 아래): 가시광 파장마다 R × 그 색을 더해 sRGB 0~255 */
export function filmColor(t: number, nf: number, ns: number, theta0 = 0, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  let wr = 0;
  let wg = 0;
  let wb = 0;
  const c: [number, number, number] = [0, 0, 0];
  for (let nm = 400; nm <= 700; nm += 10) {
    wavelengthRGB(nm, c);
    const R = thinFilmR(nm, t, nf, ns, 1, theta0);
    r += R * c[0];
    g += R * c[1];
    b += R * c[2];
    wr += c[0];
    wg += c[1];
    wb += c[2];
  }
  // 반사율이 작아 어두우므로 밝기를 키워 보인다 (비누막 R ≈ 수 %) — 비율만 의미 있음
  const k = 255 * 4.5;
  out[0] = Math.min(255, Math.round((k * r) / wr));
  out[1] = Math.min(255, Math.round((k * g) / wg));
  out[2] = Math.min(255, Math.round((k * b) / wb));
  return out;
}

/** 말뤼스 법칙: 편광판 각도들(도)을 차례로 지난 세기 (처음 = 편광 안 된 빛 1) */
export function malusChain(angles: readonly number[]): number {
  if (angles.length === 0) return 1;
  let I = 0.5; // 첫 편광판이 절반을 거른다
  for (let i = 1; i < angles.length; i++) {
    const d = ((angles[i]! - angles[i - 1]!) * Math.PI) / 180;
    I *= Math.cos(d) ** 2;
  }
  return I;
}

/** 브루스터 각 tan θ_B = n₂/n₁ (라디안) */
export const brewster = (n1: number, n2: number) => Math.atan(n2 / n1);
