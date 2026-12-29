import { KE, MU0 } from "./b-kit";

/**
 * 전자기 엔진 (화면 없음, SI 단위).
 *   점전하 전기장·전위 · 직선 도선/막대자석 자기장 · 장선(力線) 추적 · 등전위선(마칭 스퀘어)
 *   · 균일 E·B 속 하전 입자(보리스 적분) · 코일 자속과 유도 기전력
 * 좌표는 수학 좌표(y 위쪽), z = 종이에서 나오는 쪽.
 */

// ───────────────────────── 전기장

/** 전하 목록: [x, y, q] 를 이어 붙인 배열 (m, m, C) */
export type Charges = Float64Array;

/** 점전하들의 전기장 E(x,y) → out[0..1] (V/m), 전위 V 반환 (V). r이 soft보다 작으면 soft로 막는다 */
export function eField(ch: Charges, n: number, x: number, y: number, out: Float64Array, soft = 1e-4): number {
  let ex = 0;
  let ey = 0;
  let v = 0;
  for (let i = 0; i < n; i++) {
    const dx = x - ch[3 * i]!;
    const dy = y - ch[3 * i + 1]!;
    const q = ch[3 * i + 2]!;
    const r2 = Math.max(dx * dx + dy * dy, soft * soft);
    const r = Math.sqrt(r2);
    const k = (KE * q) / (r2 * r);
    ex += k * dx;
    ey += k * dy;
    v += (KE * q) / r;
  }
  out[0] = ex;
  out[1] = ey;
  return v;
}

// ───────────────────────── 자기장

/** 직선 도선 [x, y, I] (I > 0: 종이에서 나오는 쪽 ⊙). 막대자석은 자극 [x, y, p] (p > 0: N극)로 나눠 넣는다 */
export type Sources = Float64Array;

/** 무한 직선 도선 하나가 만드는 B (T): |B| = μ0 I / (2π r), 방향 = ẑ × r̂ (반시계, ⊙일 때) */
export function wireB(I: number, dx: number, dy: number, out: Float64Array, soft = 1e-4): void {
  const r2 = Math.max(dx * dx + dy * dy, soft * soft);
  const k = (MU0 * I) / (2 * Math.PI * r2);
  out[0] = -k * dy;
  out[1] = k * dx;
}

/**
 * 합 자기장: 도선(nw개) + 자극(np개, 3차원 쌍극자를 그림 평면에 놓은 모습 — 1/r² 자극 모형, p 단위 A·m).
 * 반환: |B|
 */
export function bField(wires: Sources, nw: number, poles: Sources, np: number, x: number, y: number, out: Float64Array, soft = 1e-4): number {
  let bx = 0;
  let by = 0;
  for (let i = 0; i < nw; i++) {
    const dx = x - wires[3 * i]!;
    const dy = y - wires[3 * i + 1]!;
    const r2 = Math.max(dx * dx + dy * dy, soft * soft);
    const k = (MU0 * wires[3 * i + 2]!) / (2 * Math.PI * r2);
    bx -= k * dy;
    by += k * dx;
  }
  for (let i = 0; i < np; i++) {
    const dx = x - poles[3 * i]!;
    const dy = y - poles[3 * i + 1]!;
    const r2 = Math.max(dx * dx + dy * dy, soft * soft);
    const r = Math.sqrt(r2);
    const k = (MU0 / (4 * Math.PI)) * (poles[3 * i + 2]! / (r2 * r));
    bx += k * dx;
    by += k * dy;
  }
  out[0] = bx;
  out[1] = by;
  return Math.hypot(bx, by);
}

/** 막대자석 → 자극 점들 (양 끝면에 k개씩 퍼뜨려 모양이 더 자석답다). 길이 len, 폭 wid, 각 ang(rad, N극 방향), 세기 p */
export function magnetPoles(cx: number, cy: number, len: number, wid: number, ang: number, p: number, k: number, out: Float64Array, at: number): number {
  const ux = Math.cos(ang);
  const uy = Math.sin(ang);
  for (let s = 0; s < 2; s++) {
    const sign = s === 0 ? 1 : -1;
    const ex = cx + sign * ux * len * 0.46;
    const ey = cy + sign * uy * len * 0.46;
    for (let j = 0; j < k; j++) {
      const t = k === 1 ? 0 : (j / (k - 1) - 0.5) * wid * 0.7;
      out[at] = ex - uy * t;
      out[at + 1] = ey + ux * t;
      out[at + 2] = (sign * p) / k;
      at += 3;
    }
  }
  return at;
}

// ───────────────────────── 장선 추적

/** 장 함수: (x, y, out) → out에 장 벡터 */
export type FieldFn = (x: number, y: number, out: Float64Array) => void;

const k1 = new Float64Array(2);
const k2 = new Float64Array(2);
const k3 = new Float64Array(2);
const k4 = new Float64Array(2);

/** 단위 방향 (장이 0이면 false) */
function dirAt(f: FieldFn, x: number, y: number, out: Float64Array): boolean {
  f(x, y, out);
  const m = Math.hypot(out[0]!, out[1]!);
  if (!(m > 0) || !Number.isFinite(m)) return false;
  out[0] = out[0]! / m;
  out[1] = out[1]! / m;
  return true;
}

/**
 * 장선 하나를 RK4로 따라간다 (방향만, 걸음 h는 일정). sign = +1 장 방향 / −1 반대.
 * stop(x, y, step) 이 true면 멈춘다. 점들을 [x0,y0,x1,y1…] 로 채우고 점 개수를 돌려준다.
 */
export function traceLine(f: FieldFn, x0: number, y0: number, sign: number, h: number, maxSteps: number, stop: (x: number, y: number, step: number) => boolean, out: Float64Array, hOf?: (x: number, y: number) => number): number {
  let x = x0;
  let y = y0;
  out[0] = x;
  out[1] = y;
  let n = 1;
  let hs = h * sign;
  for (let s = 0; s < maxSteps && 2 * n + 1 < out.length; s++) {
    if (hOf) hs = hOf(x, y) * sign;
    if (!dirAt(f, x, y, k1)) break;
    if (!dirAt(f, x + 0.5 * hs * k1[0]!, y + 0.5 * hs * k1[1]!, k2)) break;
    if (!dirAt(f, x + 0.5 * hs * k2[0]!, y + 0.5 * hs * k2[1]!, k3)) break;
    if (!dirAt(f, x + hs * k3[0]!, y + hs * k3[1]!, k4)) break;
    x += (hs / 6) * (k1[0]! + 2 * k2[0]! + 2 * k3[0]! + k4[0]!);
    y += (hs / 6) * (k1[1]! + 2 * k2[1]! + 2 * k3[1]! + k4[1]!);
    out[2 * n] = x;
    out[2 * n + 1] = y;
    n++;
    if (stop(x, y, s)) break;
  }
  return n;
}

export interface Line {
  pts: Float64Array;
  n: number;
  /** +1: 점 순서가 장 방향 / −1: 반대 (거꾸로 따라간 선) */
  dir: number;
}

/**
 * 점전하 전기력선. 양전하에서 |q|에 비례한 개수로 출발 → 음전하에 닿거나 밖으로 나가면 끝.
 * 음전하에 덜 도착한 만큼은 음전하에서 거꾸로 출발해 채운다 (전체가 음전하일 때도 선이 생긴다).
 * 단위: 화면 px 좌표를 그대로 써도 된다(모양만 필요). perUnit = |q| 1당 선 수, rc = 전하 반지름.
 */
export function electricLines(ch: Charges, n: number, perUnit: number, rc: number, bounds: [number, number, number, number], h: number): Line[] {
  const lines: Line[] = [];
  const tmp = new Float64Array(2);
  const f: FieldFn = (x, y, out) => {
    eField(ch, n, x, y, tmp, rc * 0.2);
    out[0] = tmp[0]!;
    out[1] = tmp[1]!;
  };
  const [x0, y0, x1, y1] = bounds;
  const pad = Math.max(x1 - x0, y1 - y0) * 0.6;
  const arrive = new Int32Array(n);
  const hit = (x: number, y: number, want: number): number => {
    for (let i = 0; i < n; i++) {
      const q = ch[3 * i + 2]!;
      if (Math.sign(q) !== want || q === 0) continue;
      if (Math.hypot(x - ch[3 * i]!, y - ch[3 * i + 1]!) < rc * 0.9) return i;
    }
    return -1;
  };
  const maxSteps = Math.ceil((4 * (x1 - x0 + y1 - y0)) / h);
  const run = (i: number, sign: number, count: number, phase: number) => {
    const cx = ch[3 * i]!;
    const cy = ch[3 * i + 1]!;
    for (let j = 0; j < count; j++) {
      const a = phase + (2 * Math.PI * j) / count;
      const buf = new Float64Array(2 * (maxSteps + 2));
      let end = -1;
      const m = traceLine(f, cx + Math.cos(a) * rc, cy + Math.sin(a) * rc, sign, h, maxSteps, (x, y) => {
        if (x < x0 - pad || x > x1 + pad || y < y0 - pad || y > y1 + pad) return true;
        end = hit(x, y, -sign);
        return end >= 0;
      }, buf);
      if (end >= 0) arrive[end]!++;
      lines.push({ pts: buf, n: m, dir: sign });
    }
  };
  for (let i = 0; i < n; i++) {
    const q = ch[3 * i + 2]!;
    if (q > 0) run(i, 1, Math.max(4, Math.round(Math.abs(q) * perUnit)), 0.3);
  }
  for (let i = 0; i < n; i++) {
    const q = ch[3 * i + 2]!;
    if (q >= 0) continue;
    const want = Math.max(4, Math.round(Math.abs(q) * perUnit));
    const left = want - arrive[i]!;
    // 도착한 선이 거의 다 채웠으면 생략 (닫힌 쌍극자 그림이 겹치지 않게)
    if (left >= 2 || (arrive[i] === 0 && left > 0)) run(i, -1, left, 0.3 + Math.PI / left);
  }
  return lines;
}

/**
 * 자기력선: 자석 N극 둘레에서 출발 → S극 안으로 들어가면 끝, 도선 둘레는 고리가 닫히면 끝.
 * 도선 씨앗은 다른 도선 고리가 이미 지나간 칸(cell px 격자)이면 건너뛰어 고리 간격을 고르게 한다.
 */
export function magneticLines(
  f: FieldFn,
  nSeeds: { x: number; y: number; ax: number; ay: number }[],
  wireSeeds: { x: number; y: number; r: number }[],
  inS: (x: number, y: number) => boolean,
  bounds: [number, number, number, number],
  h: number,
  cell: number,
  free: { x: number; y: number }[] = [],
): Line[] {
  const [x0, y0, x1, y1] = bounds;
  const W = x1 - x0;
  const Hh = y1 - y0;
  const gw = Math.max(1, Math.ceil(W / cell));
  const gh = Math.max(1, Math.ceil(Hh / cell));
  const occ = new Uint8Array(gw * gh);
  const pad = Math.max(W, Hh) * 4;
  const maxSteps = Math.ceil((8 * (W + Hh)) / h);
  // 화면 밖에서는 걸음을 키워 멀리 돌아오는 선도 끝까지 따라간다
  const cxm = (x0 + x1) / 2;
  const cym = (y0 + y1) / 2;
  const hOf = (x: number, y: number) => h * Math.max(1, Math.max(Math.abs(x - cxm) - W / 2, Math.abs(y - cym) - Hh / 2, 0) / 40);
  const lines: Line[] = [];
  const mark = (buf: Float64Array, m: number) => {
    for (let i = 0; i < m; i++) {
      const gx = Math.floor((buf[2 * i]! - x0) / cell);
      const gy = Math.floor((buf[2 * i + 1]! - y0) / cell);
      if (gx >= 0 && gy >= 0 && gx < gw && gy < gh) occ[gy * gw + gx] = 1;
    }
  };
  const taken = (x: number, y: number) => {
    const gx = Math.floor((x - x0) / cell);
    const gy = Math.floor((y - y0) / cell);
    return gx >= 0 && gy >= 0 && gx < gw && gy < gh && occ[gy * gw + gx] === 1;
  };
  const outside = (x: number, y: number) => x < x0 - pad || x > x1 + pad || y < y0 - pad || y > y1 + pad;
  for (const s of nSeeds) {
    const buf = new Float64Array(2 * (maxSteps + 2));
    const m = traceLine(f, s.x, s.y, 1, h, maxSteps, (x, y, st) => outside(x, y) || (st > 3 && inS(x, y)), buf, hOf);
    lines.push({ pts: buf, n: m, dir: 1 });
  }
  // 자유 씨앗 (솔레노이드 속처럼 도선 둘레 씨앗으로 안 잡히는 곳): 앞으로 따라가 닫히지 않으면 뒤로도 따라가 잇는다
  for (const s of free) {
    if (taken(s.x, s.y)) continue;
    const fwd = new Float64Array(2 * (maxSteps + 2));
    let closed = false;
    const m = traceLine(f, s.x, s.y, 1, h, maxSteps, (x, y, st) => {
      if (st > 12 && Math.hypot(x - s.x, y - s.y) < h * 0.8) closed = true;
      return closed || outside(x, y) || inS(x, y);
    }, fwd, hOf);
    let pts = fwd;
    let n = m;
    if (!closed) {
      const back = new Float64Array(2 * (maxSteps + 2));
      const k = traceLine(f, s.x, s.y, -1, h, maxSteps, (x, y) => outside(x, y), back, hOf);
      pts = new Float64Array(2 * (k + m));
      for (let i = 0; i < k; i++) {
        pts[2 * i] = back[2 * (k - 1 - i)]!;
        pts[2 * i + 1] = back[2 * (k - 1 - i) + 1]!;
      }
      pts.set(fwd.subarray(2, 2 * m), 2 * k);
      n = k + m - 1;
    }
    mark(pts, n);
    lines.push({ pts, n, dir: 1 });
  }
  for (const s of wireSeeds) {
    if (taken(s.x, s.y)) continue;
    const buf = new Float64Array(2 * (maxSteps + 2));
    const m = traceLine(f, s.x, s.y, 1, h, maxSteps, (x, y, st) => outside(x, y) || inS(x, y) || (st > 12 && Math.hypot(x - s.x, y - s.y) < h * 0.8), buf, hOf);
    // 닫힌 고리면 끝점을 처음 점에 맞춘다
    if (m > 12 && Math.hypot(buf[2 * m - 2]! - s.x, buf[2 * m - 1]! - s.y) < h) {
      buf[2 * m - 2] = s.x;
      buf[2 * m - 1] = s.y;
    }
    mark(buf, m);
    lines.push({ pts: buf, n: m, dir: 1 });
  }
  return lines;
}

// ───────────────────────── 등전위선

/**
 * 마칭 스퀘어: nx×ny 격자 값 g(행 우선, 칸 간격 1)에서 level 등고선 조각 → [x0,y0,x1,y1, …] (격자 좌표).
 * 반환: 조각 수
 */
export function contour(g: Float32Array, nx: number, ny: number, level: number, out: Float32Array, at = 0): number {
  let m = at;
  const lerp = (a: number, b: number) => (level - a) / (b - a);
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = g[j * nx + i]!;
      const b = g[j * nx + i + 1]!;
      const c = g[(j + 1) * nx + i + 1]!;
      const d = g[(j + 1) * nx + i]!;
      let idx = 0;
      if (a > level) idx |= 1;
      if (b > level) idx |= 2;
      if (c > level) idx |= 4;
      if (d > level) idx |= 8;
      if (idx === 0 || idx === 15) continue;
      // 변 위 교점: 0 위(a-b), 1 오른쪽(b-c), 2 아래(d-c), 3 왼쪽(a-d)
      const ex = (e: number) => (e === 0 ? i + lerp(a, b) : e === 1 ? i + 1 : e === 2 ? i + lerp(d, c) : i);
      const ey = (e: number) => (e === 0 ? j : e === 1 ? j + lerp(b, c) : e === 2 ? j + 1 : j + lerp(a, d));
      const seg = (e1: number, e2: number) => {
        if (4 * m + 3 >= out.length) return;
        out[4 * m] = ex(e1);
        out[4 * m + 1] = ey(e1);
        out[4 * m + 2] = ex(e2);
        out[4 * m + 3] = ey(e2);
        m++;
      };
      switch (idx) {
        case 1:
        case 14:
          seg(3, 0);
          break;
        case 2:
        case 13:
          seg(0, 1);
          break;
        case 3:
        case 12:
          seg(3, 1);
          break;
        case 4:
        case 11:
          seg(1, 2);
          break;
        case 6:
        case 9:
          seg(0, 2);
          break;
        case 7:
        case 8:
          seg(3, 2);
          break;
        case 5:
          seg(3, 0);
          seg(1, 2);
          break;
        case 10:
          seg(0, 1);
          seg(3, 2);
          break;
      }
    }
  }
  return m - at;
}

// ───────────────────────── 하전 입자 (보리스 적분)

/**
 * 균일 E(Ex, Ey), Bz 속에서 입자 한 걸음 — 보리스 방법 (자기장만 있으면 속력이 정확히 보존된다).
 * s = [x, y, vx, vy] (m, m/s), 제자리에서 바꾼다.
 */
export function borisStep(s: Float64Array, q: number, m: number, Ex: number, Ey: number, Bz: number, dt: number): void {
  const qm = (q / m) * dt * 0.5;
  // 반 전기 가속
  let vx = s[2]! + qm * Ex;
  let vy = s[3]! + qm * Ey;
  // 자기 회전
  const t = qm * Bz;
  const sf = (2 * t) / (1 + t * t);
  const px = vx + vy * t;
  const py = vy - vx * t;
  vx += py * sf;
  vy -= px * sf;
  // 반 전기 가속
  vx += qm * Ex;
  vy += qm * Ey;
  s[2] = vx;
  s[3] = vy;
  s[0] = s[0]! + vx * dt;
  s[1] = s[1]! + vy * dt;
}

/** 사이클로트론 반지름 r = mv / (|q|B) */
export const cyclotronRadius = (m: number, v: number, q: number, B: number) => (m * v) / Math.abs(q * B);
/** 사이클로트론 주기 T = 2πm / (|q|B) */
export const cyclotronPeriod = (m: number, q: number, B: number) => (2 * Math.PI * m) / Math.abs(q * B);

// ───────────────────────── 패러데이 유도

/** 축 위 거리 z에 있는 자기 쌍극자(모멘트 m, A·m²)가 반지름 a 고리를 지나는 자속 (Wb): Φ = μ0 m a² / (2 (a²+z²)^{3/2}) */
export function loopFlux(m: number, a: number, z: number): number {
  return (MU0 * m * a * a) / (2 * Math.pow(a * a + z * z, 1.5));
}

/** dΦ/dz */
export function loopFluxDz(m: number, a: number, z: number): number {
  return (-3 * MU0 * m * a * a * z) / (2 * Math.pow(a * a + z * z, 2.5));
}

/**
 * 길이 len, 감은 수 N 코일(가운데 xc)을 지나는 전체 자속 Λ = Σ Φ 와 dΛ/dx (자석 위치 x로 미분).
 * 계산은 감은 수와 상관없이 최대 64개 고리로 나눠 적분하고 N배 한다. out = [Λ, dΛ/dx]
 */
export function coilLinkage(m: number, a: number, xm: number, xc: number, len: number, N: number, out: Float64Array): void {
  const K = Math.min(64, Math.max(1, N));
  let L = 0;
  let D = 0;
  for (let i = 0; i < K; i++) {
    const xi = xc - len / 2 + (len * (i + 0.5)) / K;
    const z = xm - xi;
    L += loopFlux(m, a, z);
    D += loopFluxDz(m, a, z);
  }
  out[0] = (L * N) / K;
  out[1] = (D * N) / K;
}
