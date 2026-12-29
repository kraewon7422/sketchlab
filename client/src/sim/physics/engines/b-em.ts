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

/** 길이가 저절로 늘어나는 점 버퍼 [x0,y0,x1,y1,…] — 장선이 길어도 중간에 끊기지 않게 */
class Pts {
  a = new Float64Array(256);
  n = 0;
  push(x: number, y: number): void {
    if (2 * this.n + 2 > this.a.length) {
      const b = new Float64Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[2 * this.n] = x;
    this.a[2 * this.n + 1] = y;
    this.n++;
  }
}

/**
 * 장선 하나를 RK4로 따라간다 (방향만). sign = +1 장 방향 / −1 반대.
 * 걸음 hOf(x, y): 화면 안은 잘게, 화면 밖 먼 곳은 거리에 비례해 크게 — 멀리 돌아오는 선도 끝까지 (점 수는 거리의 로그만큼만 는다).
 * stop(x, y, step) 이 true면 멈춘다. fix가 있으면 걸음마다 점을 바로잡는다 (같은 값 선 위로 되돌리기).
 */
export function traceLine(f: FieldFn, x0: number, y0: number, sign: number, hOf: (x: number, y: number) => number, maxSteps: number, stop: (x: number, y: number, step: number) => boolean, fix?: (p: Float64Array) => void): { pts: Float64Array; n: number } {
  const out = new Pts();
  let x = x0;
  let y = y0;
  out.push(x, y);
  const p = new Float64Array(2);
  for (let s = 0; s < maxSteps; s++) {
    const hs = hOf(x, y) * sign;
    if (!dirAt(f, x, y, k1)) break;
    if (!dirAt(f, x + 0.5 * hs * k1[0]!, y + 0.5 * hs * k1[1]!, k2)) break;
    if (!dirAt(f, x + 0.5 * hs * k2[0]!, y + 0.5 * hs * k2[1]!, k3)) break;
    if (!dirAt(f, x + hs * k3[0]!, y + hs * k3[1]!, k4)) break;
    x += (hs / 6) * (k1[0]! + 2 * k2[0]! + 2 * k3[0]! + k4[0]!);
    y += (hs / 6) * (k1[1]! + 2 * k2[1]! + 2 * k3[1]! + k4[1]!);
    if (fix) {
      p[0] = x;
      p[1] = y;
      fix(p);
      x = p[0]!;
      y = p[1]!;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) break;
    out.push(x, y);
    if (stop(x, y, s)) break;
  }
  return { pts: out.a, n: out.n };
}

export interface Line {
  pts: Float64Array;
  n: number;
  /** +1: 점 순서가 장 방향 / −1: 반대 (거꾸로 따라간 선) */
  dir: number;
  /** 닫힌 고리 (끝점 = 첫 점) */
  closed?: boolean;
}

/** 화면(bounds) 밖으로 멀어질수록 걸음을 키우는 함수 — 화면 안은 h, 가까운 전하·도선(src)이 있으면 그 거리의 ¼보다 작게 */
function stepFn(bounds: [number, number, number, number], h: number, src: Float64Array, ns: number): (x: number, y: number) => number {
  const [x0, y0, x1, y1] = bounds;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const W = (x1 - x0) / 2;
  const H = (y1 - y0) / 2;
  return (x, y) => {
    const out = Math.max(Math.abs(x - cx) - W, Math.abs(y - cy) - H, 0);
    let s = h * (1 + out / 40);
    if (out > 0)
      for (let i = 0; i < ns; i++) {
        const d = Math.hypot(x - src[3 * i]!, y - src[3 * i + 1]!);
        s = Math.min(s, Math.max(h, 0.25 * d));
      }
    return s;
  };
}

/** 닫힌 고리: 처음 점을 끝에 하나 더 붙여 빈틈 없이 잇는다 */
function closeAt(t: { pts: Float64Array; n: number }, sx: number, sy: number): Line {
  const n = t.n;
  const pts = new Float64Array(2 * (n + 1));
  pts.set(t.pts.subarray(0, 2 * n));
  pts[2 * n] = sx;
  pts[2 * n + 1] = sy;
  return { pts, n: n + 1, dir: 1, closed: true };
}

/** 두 각 사이 (0..2π) */
const wrap = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

/**
 * 점전하 전기력선. 양전하에서 |q|에 비례한 개수로 출발 → 음전하에 닿거나 아주 멀리(화면 크기의 30배) 가면 끝.
 *   화면 밖으로 나간 선도 큰 걸음으로 계속 따라가 음전하로 돌아오면 끝까지 잇는다 (중간에 끊긴 선이 없다).
 *   출발 각은 다른 전하들이 만드는 장 방향을 축으로 대칭 → 쌍극자 그림이 위아래로 고르다.
 *   음전하는 도착한 선 사이의 가장 큰 빈틈부터 채워(거꾸로 따라가) |q|에 맞는 개수를 만든다 — 같은 선을 두 번 그리지 않는다.
 * 단위: 화면 px 좌표를 그대로 써도 된다(모양만 필요). perUnit = |q| 1당 선 수, rc = 전하 반지름, h = 화면 안 걸음.
 */
export function electricLines(ch: Charges, n: number, perUnit: number, rc: number, bounds: [number, number, number, number], h: number): Line[] {
  const lines: Line[] = [];
  const tmp = new Float64Array(2);
  const soft = rc * 0.2;
  const f: FieldFn = (x, y, out) => {
    eField(ch, n, x, y, tmp, soft);
    out[0] = tmp[0]!;
    out[1] = tmp[1]!;
  };
  const [x0, y0, x1, y1] = bounds;
  const cxm = (x0 + x1) / 2;
  const cym = (y0 + y1) / 2;
  const far = 30 * Math.max(x1 - x0, y1 - y0);
  const hOf = stepFn(bounds, h, ch, n);
  const maxSteps = Math.ceil((3 * (x1 - x0 + y1 - y0)) / h) + 3000;
  /** 도착 각 (음전하마다) */
  const arrive: number[][] = Array.from({ length: n }, () => []);
  const hit = (x: number, y: number, want: number): number => {
    for (let i = 0; i < n; i++) {
      const q = ch[3 * i + 2]!;
      if (Math.sign(q) !== want || q === 0) continue;
      if (Math.hypot(x - ch[3 * i]!, y - ch[3 * i + 1]!) < rc * 0.9) return i;
    }
    return -1;
  };
  /** 전하 i 자리에서 다른 전하들의 장 방향 (대칭축) */
  const axis = (i: number): number => {
    let ex = 0;
    let ey = 0;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const dx = ch[3 * i]! - ch[3 * j]!;
      const dy = ch[3 * i + 1]! - ch[3 * j + 1]!;
      const r2 = Math.max(dx * dx + dy * dy, 1e-9);
      const k = ch[3 * j + 2]! / (r2 * Math.sqrt(r2));
      ex += k * dx;
      ey += k * dy;
    }
    return ex === 0 && ey === 0 ? 0 : Math.atan2(ey, ex);
  };
  const shoot = (i: number, sign: number, a: number) => {
    const cx = ch[3 * i]!;
    const cy = ch[3 * i + 1]!;
    let end = -1;
    const t = traceLine(f, cx + Math.cos(a) * rc, cy + Math.sin(a) * rc, sign, hOf, maxSteps, (x, y) => {
      if (Math.abs(x - cxm) > far || Math.abs(y - cym) > far) return true;
      end = hit(x, y, -sign);
      return end >= 0;
    });
    if (end >= 0) arrive[end]!.push(Math.atan2(t.pts[2 * t.n - 1]! - ch[3 * end + 1]!, t.pts[2 * t.n - 2]! - ch[3 * end]!));
    lines.push({ pts: t.pts, n: t.n, dir: sign });
  };
  const count = (q: number) => Math.max(4, Math.round(Math.abs(q) * perUnit));
  for (let i = 0; i < n; i++) {
    const q = ch[3 * i + 2]!;
    if (q <= 0) continue;
    const k = count(q);
    // 장 방향(바깥쪽) 축에서 대칭으로 — 축 위 선 하나는 맞은편 전하로 곧게 간다
    const a0 = axis(i) + Math.PI;
    for (let j = 0; j < k; j++) shoot(i, 1, a0 + (2 * Math.PI * j) / k);
  }
  for (let i = 0; i < n; i++) {
    const q = ch[3 * i + 2]!;
    if (q >= 0) continue;
    const want = count(q);
    const got = arrive[i]!.map(wrap).sort((a, b) => a - b);
    const seeds: number[] = [];
    if (got.length === 0) {
      const a0 = axis(i);
      for (let j = 0; j < want; j++) seeds.push(a0 + (2 * Math.PI * j) / want);
    } else {
      // 가장 큰 빈틈 가운데에 하나씩 (빈틈이 평균 간격의 0.6배보다 작으면 그만)
      const all = [...got];
      for (let m = got.length; m < want; m++) {
        let best = -1;
        let gap = 0;
        for (let j = 0; j < all.length; j++) {
          const a = all[j]!;
          const b = j + 1 < all.length ? all[j + 1]! : all[0]! + 2 * Math.PI;
          if (b - a > gap) {
            gap = b - a;
            best = j;
          }
        }
        if (best < 0 || gap < (0.6 * 2 * Math.PI) / want) break;
        const mid = wrap(all[best]! + gap / 2);
        seeds.push(mid);
        all.push(mid);
        all.sort((a, b) => a - b);
      }
    }
    for (const a of seeds) shoot(i, -1, a);
  }
  return lines;
}

/**
 * 직선 도선(종이에 수직)만 있을 때의 자기력선 = 흐름 함수 ψ = Σ I ln r 의 등고선 (B = (−∂ψ/∂y, ∂ψ/∂x) · μ0/2π).
 *   ψ 간격 dPsi 마다 한 줄 (ψ = (k+½)·dPsi) → 선 사이 간격이 1/|B| (센 곳일수록 촘촘), 모든 선이 저절로 닫힌 고리.
 *   씨앗: 도선마다 위로 뻗은 반직선에서 ψ가 눈금을 지나는 점. 같은 눈금의 같은 고리는 한 번만.
 *   따라갈 때 걸음마다 점을 같은 ψ 위로 되돌려(뉴턴 한 번) 한 바퀴 돌아 처음 점에 정확히 닫힌다.
 * ws = [x, y, I] (bField에 넣는 것과 같은 부호, px 좌표), rMin = 도선 그림 반지름 (그 안은 씨앗 없음)
 */
export function wireLines(ws: Float64Array, nw: number, bounds: [number, number, number, number], h: number, dPsi: number, rMin: number, maxLines = 160): Line[] {
  const lines: Line[] = [];
  if (nw === 0 || !(dPsi > 0)) return lines;
  const psi = (x: number, y: number) => {
    let s = 0;
    for (let i = 0; i < nw; i++) s += ws[3 * i + 2]! * 0.5 * Math.log(Math.max(1e-6, (x - ws[3 * i]!) ** 2 + (y - ws[3 * i + 1]!) ** 2));
    return s;
  };
  /** ∇ψ → g */
  const grad = (x: number, y: number, g: Float64Array) => {
    let gx = 0;
    let gy = 0;
    for (let i = 0; i < nw; i++) {
      const dx = x - ws[3 * i]!;
      const dy = y - ws[3 * i + 1]!;
      const r2 = Math.max(1e-6, dx * dx + dy * dy);
      gx += (ws[3 * i + 2]! * dx) / r2;
      gy += (ws[3 * i + 2]! * dy) / r2;
    }
    g[0] = gx;
    g[1] = gy;
  };
  const gtmp = new Float64Array(2);
  const f: FieldFn = (x, y, out) => {
    grad(x, y, gtmp);
    out[0] = -gtmp[1]!;
    out[1] = gtmp[0]!;
  };
  const [x0, y0, x1, y1] = bounds;
  const W = x1 - x0;
  const H = y1 - y0;
  const cxm = (x0 + x1) / 2;
  const cym = (y0 + y1) / 2;
  const far = 30 * Math.max(W, H);
  const hOf = stepFn(bounds, h, ws, nw);
  // 도선 둘레 작은 고리도 25걸음 넘게: 가장 가까운 도선 거리의 ¼보다 작게
  const hNear = (x: number, y: number) => {
    let s = hOf(x, y);
    for (let i = 0; i < nw; i++) s = Math.min(s, Math.max(0.4, 0.25 * Math.hypot(x - ws[3 * i]!, y - ws[3 * i + 1]!)));
    return s;
  };
  const maxSteps = Math.ceil((6 * (W + H)) / h) + 4000;
  const done = new Map<number, Array<{ pts: Float64Array; n: number }>>();
  const onCurve = (k: number, x: number, y: number) => {
    for (const c of done.get(k) ?? []) for (let i = 0; i < c.n; i++) if (Math.abs(c.pts[2 * i]! - x) < 3 && Math.abs(c.pts[2 * i + 1]! - y) < 3) return true;
    return false;
  };
  /** (sx, sy)에서 눈금 L의 선 하나 — 앞으로 돌아 닫히면 끝, 멀리 나가면 뒤로도 따라가 잇는다 */
  const follow = (sx: number, sy: number, L: number): Line => {
    const fix = (p: Float64Array) => {
      grad(p[0]!, p[1]!, gtmp);
      const g2 = gtmp[0]! ** 2 + gtmp[1]! ** 2;
      if (!(g2 > 0)) return;
      const e = (psi(p[0]!, p[1]!) - L) / g2;
      p[0] = p[0]! - e * gtmp[0]!;
      p[1] = p[1]! - e * gtmp[1]!;
    };
    let travel = 0;
    let px = sx;
    let py = sy;
    let closed = false;
    const outside = (x: number, y: number) => Math.abs(x - cxm) > far || Math.abs(y - cym) > far;
    const fwd = traceLine(f, sx, sy, 1, hNear, maxSteps, (x, y) => {
      // 처음 점을 지나치는 순간 (선분과 점 사이 거리로) 닫는다
      const sl = Math.hypot(x - px, y - py);
      travel += sl;
      if (travel > 6 * h) {
        const t = Math.max(0, Math.min(1, ((sx - px) * (x - px) + (sy - py) * (y - py)) / Math.max(1e-12, sl * sl)));
        if (Math.hypot(px + t * (x - px) - sx, py + t * (y - py) - sy) < Math.max(1.2 * h, 0.6 * sl)) closed = true;
      }
      px = x;
      py = y;
      return closed || outside(x, y);
    }, fix);
    if (closed) return closeAt(fwd, sx, sy);
    const back = traceLine(f, sx, sy, -1, hNear, maxSteps, outside, fix);
    const pts = new Float64Array(2 * (back.n + fwd.n - 1));
    for (let i = 0; i < back.n; i++) {
      pts[2 * i] = back.pts[2 * (back.n - 1 - i)]!;
      pts[2 * i + 1] = back.pts[2 * (back.n - 1 - i) + 1]!;
    }
    pts.set(fwd.pts.subarray(2, 2 * fwd.n), 2 * back.n);
    return { pts, n: back.n + fwd.n - 1, dir: 1 };
  };
  // 씨앗: 도선마다 위쪽 반직선 (r = rMin … 화면 위 한 화면 더) 위에서 ψ가 눈금을 지나는 곳
  for (let i = 0; i < nw && lines.length < maxLines; i++) {
    const wx = ws[3 * i]!;
    const wy = ws[3 * i + 1]!;
    if (ws[3 * i + 2] === 0) continue;
    const rEnd = Math.max(rMin * 2, wy - (y0 - H));
    let r = rMin;
    let prev = psi(wx, wy - r);
    while (r < rEnd && lines.length < maxLines) {
      const r2 = Math.min(rEnd, r * 1.012 + 0.4);
      const cur = psi(wx, wy - r2);
      // 눈금은 (k + ½)·dPsi — 맞선 두 전류에서도 ψ = 0 둘레 큰 고리가 보이게
      const ka = Math.floor(prev / dPsi - 0.5);
      const kb = Math.floor(cur / dPsi - 0.5);
      if (ka !== kb) {
        const lo = Math.min(ka, kb) + 1;
        const hi = Math.max(ka, kb);
        for (let k = lo; k <= hi && lines.length < maxLines; k++) {
          const L = (k + 0.5) * dPsi;
          // 이분법으로 ψ = L 인 반지름
          let a = r;
          let b = r2;
          let fa = prev - L;
          for (let it = 0; it < 30; it++) {
            const m = 0.5 * (a + b);
            const fm = psi(wx, wy - m) - L;
            if (fm * fa > 0) {
              a = m;
              fa = fm;
            } else b = m;
          }
          const sx = wx;
          const sy = wy - 0.5 * (a + b);
          if (onCurve(k, sx, sy)) continue;
          const l = follow(sx, sy, L);
          if (!done.has(k)) done.set(k, []);
          done.get(k)!.push(l);
          lines.push(l);
        }
      }
      prev = cur;
      r = r2;
    }
  }
  return lines;
}

/**
 * 자기력선 (자석이 있을 때): 자석 N극 둘레에서 출발 → S극 안으로 들어가면 끝. 화면 밖으로 크게 돌아 나가도 큰 걸음으로 끝까지 따라가
 * S극으로 돌아오게 한다. 도선 씨앗은 고리가 닫히면 끝, 다른 고리가 이미 지나간 칸(cell px 격자)이면 건너뛴다.
 * 도선만 있으면 wireLines가 더 정확하다 (고른 간격 · 닫힌 고리).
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
  const far = 30 * Math.max(W, Hh);
  const cxm = (x0 + x1) / 2;
  const cym = (y0 + y1) / 2;
  const maxSteps = Math.ceil((6 * (W + Hh)) / h) + 4000;
  const hOf = stepFn(bounds, h, new Float64Array(0), 0);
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
  const outside = (x: number, y: number) => Math.abs(x - cxm) > far || Math.abs(y - cym) > far;
  /** 닫힘 판정: 처음 점을 선분이 스치면 */
  const closer = (sx: number, sy: number) => {
    let px = sx;
    let py = sy;
    let travel = 0;
    return (x: number, y: number) => {
      const sl = Math.hypot(x - px, y - py);
      travel += sl;
      let hitStart = false;
      if (travel > 8 * h) {
        const t = Math.max(0, Math.min(1, ((sx - px) * (x - px) + (sy - py) * (y - py)) / Math.max(1e-12, sl * sl)));
        hitStart = Math.hypot(px + t * (x - px) - sx, py + t * (y - py) - sy) < Math.max(1.2 * h, 0.6 * sl);
      }
      px = x;
      py = y;
      return hitStart;
    };
  };
  for (const s of nSeeds) {
    const t = traceLine(f, s.x, s.y, 1, hOf, maxSteps, (x, y, st) => outside(x, y) || (st > 3 && inS(x, y)));
    lines.push({ pts: t.pts, n: t.n, dir: 1 });
  }
  const loopFrom = (sx: number, sy: number, stopS: boolean): Line => {
    const close = closer(sx, sy);
    let closed = false;
    const fwd = traceLine(f, sx, sy, 1, hOf, maxSteps, (x, y) => {
      if (close(x, y)) closed = true;
      return closed || outside(x, y) || (stopS && inS(x, y));
    });
    if (closed) return closeAt(fwd, sx, sy);
    const back = traceLine(f, sx, sy, -1, hOf, maxSteps, (x, y) => outside(x, y));
    const pts = new Float64Array(2 * (back.n + fwd.n - 1));
    for (let i = 0; i < back.n; i++) {
      pts[2 * i] = back.pts[2 * (back.n - 1 - i)]!;
      pts[2 * i + 1] = back.pts[2 * (back.n - 1 - i) + 1]!;
    }
    pts.set(fwd.pts.subarray(2, 2 * fwd.n), 2 * back.n);
    return { pts, n: back.n + fwd.n - 1, dir: 1 };
  };
  // 자유 씨앗 (솔레노이드 속처럼 도선 둘레 씨앗으로 안 잡히는 곳)
  for (const s of free) {
    if (taken(s.x, s.y)) continue;
    const l = loopFrom(s.x, s.y, true);
    mark(l.pts, l.n);
    lines.push(l);
  }
  for (const s of wireSeeds) {
    if (taken(s.x, s.y)) continue;
    const l = loopFrom(s.x, s.y, true);
    mark(l.pts, l.n);
    lines.push(l);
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
