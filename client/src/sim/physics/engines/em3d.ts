import { KE, MU0 } from "./b-kit";

/**
 * 3차원 전자기 엔진 (화면 없음, SI 단위: m · C · A · T · V/m).
 *   점전하 쿨롱 장 · 무한 직선 도선 · 원형 전류 고리(타원 적분으로 정확히) · 막대자석(짧은 솔레노이드) · 균일 E·B
 *   3D 장선 추적(RK4, 걸음 크기 적응) · 하전 입자 보리스 적분 (F = q(E + v×B))
 * 좌표: x 오른쪽, y 위, z 화면 밖. 상자는 가운데 원점, 반 너비 HALF.
 */

export const HALF = 0.1; // 상자 반 너비 10 cm
export const NC = 1e-9; // 전하 nC
export const PG = 1e-15; // 입자 질량 pg

export type Axis = "x" | "y" | "z";
export type Obj3 =
  | { t: "q"; id: number; x: number; y: number; z: number; q: number }
  | { t: "wire"; id: number; x: number; y: number; z: number; ax: Axis; I: number }
  | { t: "loop"; id: number; x: number; y: number; z: number; ax: Axis; R: number; I: number }
  | { t: "sol"; id: number; x: number; y: number; z: number; ax: Axis; R: number; L: number; n: number; I: number }
  | { t: "mag"; id: number; x: number; y: number; z: number; ax: Axis; s: number }
  | { t: "p"; id: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; q: number; m: number };

export interface World3 {
  items: Obj3[];
  /** 균일한 장 */
  E0: [number, number, number];
  B0: [number, number, number];
}

type V3 = [number, number, number];
const AX: Record<Axis, V3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
export const axisVec = (a: Axis): V3 => AX[a];

// ───────────────────────── 타원 적분 (AGM)

/** 완전 타원 적분 K(m), E(m) (m = k²) — 산술·기하 평균으로 몇 번이면 기계 정밀도 */
export function ellipKE(m: number): [number, number] {
  let a = 1;
  let b = Math.sqrt(Math.max(0, 1 - m));
  let c = Math.sqrt(Math.max(0, m));
  let sum = 0.5 * c * c;
  let p = 0.5;
  for (let i = 0; i < 30 && Math.abs(c) > 1e-15; i++) {
    const an = (a + b) / 2;
    const bn = Math.sqrt(a * b);
    c = (a - b) / 2;
    p *= 2;
    sum += p * c * c;
    a = an;
    b = bn;
  }
  const K = Math.PI / (2 * a);
  return [K, K * (1 - sum)];
}

/**
 * 원형 고리(반지름 a, 전류 I, 축 = 국소 z) 의 B — 고리 중심 기준 (ρ, z)에서 [Bρ, Bz].
 * 정확한 식 (Simpson 외, 타원 적분). 도선에 아주 가까운 곳은 soft로 막는다.
 */
export function loopBrz(a: number, I: number, rho: number, z: number, soft = 1e-3): [number, number] {
  const r2 = a * a + rho * rho + z * z;
  const al2 = Math.max(r2 - 2 * a * rho, soft * soft);
  const be2 = r2 + 2 * a * rho;
  const be = Math.sqrt(be2);
  const m = Math.min(1 - 1e-12, 1 - al2 / be2);
  const [K, E] = ellipKE(m);
  const C = (MU0 * I) / Math.PI;
  const bz = (C / (2 * al2 * be)) * ((a * a - rho * rho - z * z) * E + al2 * K);
  const br = rho < 1e-9 ? 0 : ((C * z) / (2 * al2 * be * rho)) * ((a * a + rho * rho + z * z) * E - al2 * K);
  return [br, bz];
}

/** 비오–사바르 수치 적분 (N 토막) — 시험에서 타원 적분 식을 확인하는 데 쓴다 */
export function loopBiotSavart(a: number, I: number, x: number, y: number, z: number, N = 720): V3 {
  let bx = 0;
  let by = 0;
  let bz = 0;
  const k = (MU0 * I) / (4 * Math.PI);
  for (let i = 0; i < N; i++) {
    const t0 = (2 * Math.PI * i) / N;
    const t1 = (2 * Math.PI * (i + 1)) / N;
    const tm = (t0 + t1) / 2;
    const dlx = a * (Math.cos(t1) - Math.cos(t0));
    const dly = a * (Math.sin(t1) - Math.sin(t0));
    const rx = x - a * Math.cos(tm);
    const ry = y - a * Math.sin(tm);
    const rz = z;
    const r3 = Math.pow(rx * rx + ry * ry + rz * rz, 1.5);
    bx += (k * (dly * rz - 0 * ry)) / r3;
    by += (k * (0 * rx - dlx * rz)) / r3;
    bz += (k * (dlx * ry - dly * rx)) / r3;
  }
  return [bx, by, bz];
}

/** 국소 축 a 기준 고리 장을 세계 좌표 B에 더한다 */
function addLoop(out: Float64Array, cx: number, cy: number, cz: number, ax: Axis, R: number, I: number, x: number, y: number, z: number): void {
  // 축 성분과 반지름 성분으로 나눈다
  const d = AX[ax];
  const dx = x - cx;
  const dy = y - cy;
  const dz = z - cz;
  const along = dx * d[0] + dy * d[1] + dz * d[2];
  const px = dx - along * d[0];
  const py = dy - along * d[1];
  const pz = dz - along * d[2];
  const rho = Math.hypot(px, py, pz);
  const [br, bz] = loopBrz(R, I, rho, along, R * 0.04);
  out[0] = out[0]! + bz * d[0] + (rho > 1e-12 ? (br * px) / rho : 0);
  out[1] = out[1]! + bz * d[1] + (rho > 1e-12 ? (br * py) / rho : 0);
  out[2] = out[2]! + bz * d[2] + (rho > 1e-12 ? (br * pz) / rho : 0);
}

/** 막대자석 = 길이 4 cm, 반지름 0.8 cm 짧은 솔레노이드 (고리 5개) — 세기 s배 */
export const MAG_LEN = 0.04;
export const MAG_R = 0.008;
const MAG_I = 60;

/** 솔레노이드의 고리 중심들 (n개) */
export function solRings(o: { x: number; y: number; z: number; ax: Axis; L: number; n: number }): V3[] {
  const d = AX[o.ax];
  const out: V3[] = [];
  for (let i = 0; i < o.n; i++) {
    const s = o.n === 1 ? 0 : -o.L / 2 + (o.L * i) / (o.n - 1);
    out.push([o.x + d[0] * s, o.y + d[1] * s, o.z + d[2] * s]);
  }
  return out;
}

/** 전기장 E (V/m) → out, 전위 V 반환. 점전하는 soft(m) 거리에서 막는다 */
export function e3(w: World3, x: number, y: number, z: number, out: Float64Array, soft = 4e-3): number {
  let ex = w.E0[0];
  let ey = w.E0[1];
  let ez = w.E0[2];
  let v = 0;
  for (const it of w.items) {
    if (it.t !== "q") continue;
    const dx = x - it.x;
    const dy = y - it.y;
    const dz = z - it.z;
    const r2 = dx * dx + dy * dy + dz * dz + soft * soft;
    const r = Math.sqrt(r2);
    const k = (KE * it.q * NC) / (r2 * r);
    ex += k * dx;
    ey += k * dy;
    ez += k * dz;
    v += (KE * it.q * NC) / r;
  }
  out[0] = ex;
  out[1] = ey;
  out[2] = ez;
  return v;
}

/** 자기장 B (T) → out */
export function b3(w: World3, x: number, y: number, z: number, out: Float64Array): void {
  out[0] = w.B0[0];
  out[1] = w.B0[1];
  out[2] = w.B0[2];
  for (const it of w.items) {
    if (it.t === "wire") {
      // 무한 직선: B = μ0 I / (2π r) · (d × r̂)
      const d = AX[it.ax];
      const dx = x - it.x;
      const dy = y - it.y;
      const dz = z - it.z;
      const along = dx * d[0] + dy * d[1] + dz * d[2];
      const px = dx - along * d[0];
      const py = dy - along * d[1];
      const pz = dz - along * d[2];
      const r2 = Math.max(px * px + py * py + pz * pz, 1e-6);
      const k = (MU0 * it.I) / (2 * Math.PI * r2);
      out[0] = out[0]! + k * (d[1] * pz - d[2] * py);
      out[1] = out[1]! + k * (d[2] * px - d[0] * pz);
      out[2] = out[2]! + k * (d[0] * py - d[1] * px);
    } else if (it.t === "loop") addLoop(out, it.x, it.y, it.z, it.ax, it.R, it.I, x, y, z);
    else if (it.t === "sol") for (const c of solRings(it)) addLoop(out, c[0], c[1], c[2], it.ax, it.R, it.I, x, y, z);
    else if (it.t === "mag") for (const c of solRings({ ...it, L: MAG_LEN, n: 5 })) addLoop(out, c[0], c[1], c[2], it.ax, MAG_R, MAG_I * it.s, x, y, z);
  }
}

// ───────────────────────── 3D 장선

export interface Line3 {
  /** [x0,y0,z0, x1,y1,z1, …] */
  pts: Float64Array;
  n: number;
  kind: "e" | "b";
  closed?: boolean;
}

class Pts3 {
  a = new Float64Array(384);
  n = 0;
  push(x: number, y: number, z: number): void {
    if (3 * this.n + 3 > this.a.length) {
      const b = new Float64Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[3 * this.n] = x;
    this.a[3 * this.n + 1] = y;
    this.a[3 * this.n + 2] = z;
    this.n++;
  }
}

type F3 = (x: number, y: number, z: number, out: Float64Array) => void;
const q1 = new Float64Array(3);
const q2 = new Float64Array(3);
const q3 = new Float64Array(3);
const q4 = new Float64Array(3);
function dir3(f: F3, x: number, y: number, z: number, o: Float64Array): boolean {
  f(x, y, z, o);
  const m = Math.hypot(o[0]!, o[1]!, o[2]!);
  if (!(m > 0) || !Number.isFinite(m)) return false;
  o[0] = o[0]! / m;
  o[1] = o[1]! / m;
  o[2] = o[2]! / m;
  return true;
}

/**
 * RK4 장선 (방향만). 걸음은 상자 안 h, 상자 밖에서는 거리에 비례해 커진다 — 멀리 돌아오는 선도 끝까지.
 * stop(x,y,z, 지난 점 x,y,z)이 true면 멈춘다. 멈춘 이유를 모르니 부른 쪽이 stop 안에서 기록한다.
 */
export function trace3(f: F3, x0: number, y0: number, z0: number, sign: number, h: number, maxSteps: number, stop: (x: number, y: number, z: number, px: number, py: number, pz: number) => boolean): { pts: Float64Array; n: number } {
  const P = new Pts3();
  let x = x0;
  let y = y0;
  let z = z0;
  P.push(x, y, z);
  for (let s = 0; s < maxSteps; s++) {
    const out = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) - HALF;
    const hs = sign * h * (1 + Math.max(0, out) / (0.25 * HALF));
    if (!dir3(f, x, y, z, q1)) break;
    if (!dir3(f, x + 0.5 * hs * q1[0]!, y + 0.5 * hs * q1[1]!, z + 0.5 * hs * q1[2]!, q2)) break;
    if (!dir3(f, x + 0.5 * hs * q2[0]!, y + 0.5 * hs * q2[1]!, z + 0.5 * hs * q2[2]!, q3)) break;
    if (!dir3(f, x + hs * q3[0]!, y + hs * q3[1]!, z + hs * q3[2]!, q4)) break;
    const px = x;
    const py = y;
    const pz = z;
    x += (hs / 6) * (q1[0]! + 2 * q2[0]! + 2 * q3[0]! + q4[0]!);
    y += (hs / 6) * (q1[1]! + 2 * q2[1]! + 2 * q3[1]! + q4[1]!);
    z += (hs / 6) * (q1[2]! + 2 * q2[2]! + 2 * q3[2]! + q4[2]!);
    P.push(x, y, z);
    if (stop(x, y, z, px, py, pz)) break;
  }
  return { pts: P.a, n: P.n };
}

/** 구 위에 고르게 n점 (피보나치 나선) */
export function sphereDirs(n: number): V3[] {
  const out: V3[] = [];
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    out.push([Math.cos(g * i) * r, y, Math.sin(g * i) * r]);
  }
  return out;
}

const FAR = 6 * HALF;
const outside = (x: number, y: number, z: number) => Math.abs(x) > FAR || Math.abs(y) > FAR || Math.abs(z) > FAR;
/** 점 (sx,sy,sz)과 선분 p→q 사이 거리 */
function segDist(sx: number, sy: number, sz: number, px: number, py: number, pz: number, qx: number, qy: number, qz: number): number {
  const dx = qx - px;
  const dy = qy - py;
  const dz = qz - pz;
  const L2 = dx * dx + dy * dy + dz * dz || 1e-18;
  const t = Math.max(0, Math.min(1, ((sx - px) * dx + (sy - py) * dy + (sz - pz) * dz) / L2));
  return Math.hypot(px + t * dx - sx, py + t * dy - sy, pz + t * dz - sz);
}

/**
 * 전기력선: 양전하에서 |q|에 비례한 수(구 위 고른 방향)로 출발 → 음전하에 닿거나 멀리 가면 끝.
 * 음전하는 도착한 선이 없는 방향(가장 가까운 도착 방향과 각이 먼 쪽)만 거꾸로 채운다. 균일 E만 있으면 나란한 선.
 */
export function eLines3(w: World3, perNC = 8, h = 0.003): Line3[] {
  const qs = w.items.filter((i): i is Extract<Obj3, { t: "q" }> => i.t === "q" && i.q !== 0);
  const tmp = new Float64Array(3);
  const f: F3 = (x, y, z, o) => void e3(w, x, y, z, o);
  const lines: Line3[] = [];
  const rc = 0.008;
  const arrive = new Map<number, V3[]>();
  const maxSteps = 2500;
  const shoot = (src: Extract<Obj3, { t: "q" }>, d: V3, sign: number) => {
    let end: Extract<Obj3, { t: "q" }> | null = null;
    const t = trace3(f, src.x + d[0] * rc, src.y + d[1] * rc, src.z + d[2] * rc, sign, h, maxSteps, (x, y, z) => {
      if (outside(x, y, z)) return true;
      for (const o of qs) if (Math.sign(o.q) === -sign && Math.hypot(x - o.x, y - o.y, z - o.z) < rc * 0.9) end = o;
      return end !== null;
    });
    const e = end as Extract<Obj3, { t: "q" }> | null;
    if (e) {
      const ex = t.pts[3 * t.n - 3]! - e.x;
      const ey = t.pts[3 * t.n - 2]! - e.y;
      const ez = t.pts[3 * t.n - 1]! - e.z;
      const m = Math.hypot(ex, ey, ez) || 1;
      if (!arrive.has(e.id)) arrive.set(e.id, []);
      arrive.get(e.id)!.push([ex / m, ey / m, ez / m]);
    }
    lines.push({ pts: t.pts, n: t.n, kind: "e" });
  };
  const count = (q: number) => Math.max(6, Math.round(Math.abs(q) * perNC));
  for (const s of qs) if (s.q > 0) for (const d of sphereDirs(count(s.q))) shoot(s, d, 1);
  for (const s of qs) {
    if (s.q >= 0) continue;
    const n = count(s.q);
    const got = arrive.get(s.id) ?? [];
    if (got.length >= n * 0.8) continue;
    // 고른 방향 중 도착한 선과 평균 간격의 절반 넘게 떨어진 방향만
    const sep = Math.sqrt((4 * Math.PI) / n) * 0.6;
    for (const d of sphereDirs(n)) if (got.every((g) => Math.acos(Math.max(-1, Math.min(1, g[0] * d[0] + g[1] * d[1] + g[2] * d[2]))) > sep)) shoot(s, d, -1);
  }
  if (!qs.length && Math.hypot(...w.E0) > 0) lines.push(...uniformLines(w.E0, "e"));
  void tmp;
  return lines;
}

/** 균일한 장: 상자를 가로지르는 나란한 선 3×3 */
function uniformLines(F: V3, kind: "e" | "b"): Line3[] {
  const m = Math.hypot(...F);
  const d: V3 = [F[0] / m, F[1] / m, F[2] / m];
  // d에 수직인 두 방향
  const a: V3 = Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u: V3 = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
  const um = Math.hypot(...u);
  u[0] /= um;
  u[1] /= um;
  u[2] /= um;
  const v: V3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  const out: Line3[] = [];
  for (const i of [-1, 0, 1])
    for (const j of [-1, 0, 1]) {
      const o: V3 = [(u[0] * i + v[0] * j) * HALF * 0.6, (u[1] * i + v[1] * j) * HALF * 0.6, (u[2] * i + v[2] * j) * HALF * 0.6];
      out.push({ pts: new Float64Array([o[0] - d[0] * HALF, o[1] - d[1] * HALF, o[2] - d[2] * HALF, o[0] + d[0] * HALF, o[1] + d[1] * HALF, o[2] + d[2] * HALF]), n: 2, kind });
    }
  return out;
}

/**
 * 자기력선: 도선은 둘레 원(세 높이 × 세 반지름), 고리·솔레노이드·자석은 고리 면 안의 씨앗에서 앞뒤로 따라가
 * 한 바퀴 돌아 처음 점으로 돌아오면 닫는다. 균일 B만 있으면 나란한 선.
 */
export function bLines3(w: World3, h = 0.003): Line3[] {
  const f: F3 = (x, y, z, o) => b3(w, x, y, z, o);
  const lines: Line3[] = [];
  const maxSteps = 3000;
  const loopFrom = (sx: number, sy: number, sz: number) => {
    let travel = 0;
    let closed = false;
    const fwd = trace3(f, sx, sy, sz, 1, h, maxSteps, (x, y, z, px, py, pz) => {
      travel += Math.hypot(x - px, y - py, z - pz);
      if (travel > 8 * h && segDist(sx, sy, sz, px, py, pz, x, y, z) < 1.5 * h) closed = true;
      return closed || outside(x, y, z);
    });
    if (closed) {
      const pts = new Float64Array(3 * (fwd.n + 1));
      pts.set(fwd.pts.subarray(0, 3 * fwd.n));
      pts.set([sx, sy, sz], 3 * fwd.n);
      lines.push({ pts, n: fwd.n + 1, kind: "b", closed: true });
      return;
    }
    const back = trace3(f, sx, sy, sz, -1, h, maxSteps, (x, y, z) => outside(x, y, z));
    const pts = new Float64Array(3 * (back.n + fwd.n - 1));
    for (let i = 0; i < back.n; i++) pts.set(back.pts.subarray(3 * (back.n - 1 - i), 3 * (back.n - i)), 3 * i);
    pts.set(fwd.pts.subarray(3, 3 * fwd.n), 3 * back.n);
    lines.push({ pts, n: back.n + fwd.n - 1, kind: "b" });
  };
  let any = false;
  for (const it of w.items) {
    if (it.t === "wire") {
      any = true;
      const d = AX[it.ax];
      const u: V3 = it.ax === "x" ? [0, 1, 0] : [1, 0, 0];
      for (const s of [-0.6, 0, 0.6])
        for (const r of [0.018, 0.04, 0.07]) loopFrom(it.x + d[0] * s * HALF + u[0] * r, it.y + d[1] * s * HALF + u[1] * r, it.z + d[2] * s * HALF + u[2] * r);
    } else if (it.t === "loop" || it.t === "sol" || it.t === "mag") {
      any = true;
      const R = it.t === "mag" ? MAG_R : it.R;
      const d = AX[it.ax];
      const u: V3 = it.ax === "x" ? [0, 1, 0] : [1, 0, 0];
      const v: V3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
      // 고리 면 안 씨앗: 반지름 0, ½R·¾R 에 네 방향씩 → 관 모양으로 퍼진 선
      const seeds: Array<[number, number]> = [[0, 0]];
      for (const r of [0.45, 0.8]) for (let k = 0; k < 4; k++) seeds.push([r * Math.cos((k * Math.PI) / 2 + r), r * Math.sin((k * Math.PI) / 2 + r)]);
      for (const [a, b] of seeds) loopFrom(it.x + (u[0] * a + v[0] * b) * R, it.y + (u[1] * a + v[1] * b) * R, it.z + (u[2] * a + v[2] * b) * R);
    }
  }
  if (!any && Math.hypot(...w.B0) > 0) lines.push(...uniformLines(w.B0, "b"));
  return lines;
}

// ───────────────────────── 하전 입자 (보리스)

/**
 * 보리스 한 걸음: s = [x,y,z,vx,vy,vz] (제자리), qm = q/m (C/kg), E·B는 그 자리 장.
 * 자기장만 있으면 속력이 정확히 보존되고, 원운동 반지름이 mv/(qB)가 된다.
 */
export function boris3(s: Float64Array, qm: number, E: ArrayLike<number>, B: ArrayLike<number>, dt: number): void {
  const h = 0.5 * qm * dt;
  let vx = s[3]! + h * E[0]!;
  let vy = s[4]! + h * E[1]!;
  let vz = s[5]! + h * E[2]!;
  const tx = h * B[0]!;
  const ty = h * B[1]!;
  const tz = h * B[2]!;
  const t2 = tx * tx + ty * ty + tz * tz;
  // v' = v⁻ + v⁻ × t
  const px = vx + (vy * tz - vz * ty);
  const py = vy + (vz * tx - vx * tz);
  const pz = vz + (vx * ty - vy * tx);
  const k = 2 / (1 + t2);
  // v⁺ = v⁻ + v' × s,  s = 2t/(1+t²)
  vx += k * (py * tz - pz * ty);
  vy += k * (pz * tx - px * tz);
  vz += k * (px * ty - py * tx);
  vx += h * E[0]!;
  vy += h * E[1]!;
  vz += h * E[2]!;
  s[3] = vx;
  s[4] = vy;
  s[5] = vz;
  s[0] = s[0]! + vx * dt;
  s[1] = s[1]! + vy * dt;
  s[2] = s[2]! + vz * dt;
}

/** 움직이는 입자 (저장 안 함) */
export interface Live3 {
  t: number;
  ps: Map<number, { s: Float64Array; trail: number[] }>;
}

export function newLive3(w: World3): Live3 {
  const ps = new Map<number, { s: Float64Array; trail: number[] }>();
  for (const it of w.items) if (it.t === "p") ps.set(it.id, { s: new Float64Array([it.x, it.y, it.z, it.vx, it.vy, it.vz]), trail: [it.x, it.y, it.z] });
  return { t: 0, ps };
}

const EE = new Float64Array(3);
const BB = new Float64Array(3);

/**
 * dt초(시뮬레이션 시간) 진행 — 한 걸음에 회전 0.1 rad, 이동 0.5 mm를 넘지 않게 잘게 나눈다. 상자 벽에서는 튕긴다.
 */
export function step3(w: World3, live: Live3, dt: number): void {
  for (const it of w.items) {
    if (it.t !== "p") continue;
    const P = live.ps.get(it.id);
    if (!P) continue;
    const qm = (it.q * NC) / (it.m * PG);
    const s = P.s;
    let left = dt;
    let guard = 0;
    while (left > 0 && guard++ < 4000) {
      e3(w, s[0]!, s[1]!, s[2]!, EE);
      b3(w, s[0]!, s[1]!, s[2]!, BB);
      const sp = Math.hypot(s[3]!, s[4]!, s[5]!);
      const om = Math.abs(qm) * Math.hypot(BB[0]!, BB[1]!, BB[2]!);
      const acc = Math.abs(qm) * Math.hypot(EE[0]!, EE[1]!, EE[2]!);
      let h = left;
      if (om > 0) h = Math.min(h, 0.1 / om);
      if (sp > 0) h = Math.min(h, 5e-4 / sp);
      if (acc > 0) h = Math.min(h, Math.sqrt(1e-3 / acc));
      boris3(s, qm, EE, BB, h);
      left -= h;
      for (let k = 0; k < 3; k++)
        if (Math.abs(s[k]!) > HALF) {
          s[k] = Math.sign(s[k]!) * HALF;
          s[3 + k] = -s[3 + k]!;
        }
    }
    const tr = P.trail;
    const n = tr.length;
    if (Math.hypot(s[0]! - tr[n - 3]!, s[1]! - tr[n - 2]!, s[2]! - tr[n - 1]!) > 0.0015) {
      tr.push(s[0]!, s[1]!, s[2]!);
      if (tr.length > 4500) tr.splice(0, tr.length - 4500);
    }
  }
  live.t += dt;
}

// ───────────────────────── 예시

export type Preset3 = "dipole" | "like" | "wire" | "loop" | "solenoid" | "magnet" | "helix" | "exb";
export const PRESETS3: Preset3[] = ["dipole", "like", "wire", "loop", "solenoid", "magnet", "helix", "exb"];

/** 예시 장면 — id는 1부터 */
export function preset3(k: Preset3): World3 {
  const z: [number, number, number] = [0, 0, 0];
  switch (k) {
    case "dipole":
      return { E0: z, B0: z, items: [{ t: "q", id: 1, x: -0.04, y: 0, z: 0, q: 2 }, { t: "q", id: 2, x: 0.04, y: 0, z: 0, q: -2 }] };
    case "like":
      return { E0: z, B0: z, items: [{ t: "q", id: 1, x: -0.035, y: 0, z: 0, q: 2 }, { t: "q", id: 2, x: 0.035, y: 0, z: 0, q: 2 }] };
    case "wire":
      return { E0: z, B0: z, items: [{ t: "wire", id: 1, x: 0, y: 0, z: 0, ax: "y", I: 20 }] };
    case "loop":
      return { E0: z, B0: z, items: [{ t: "loop", id: 1, x: 0, y: 0, z: 0, ax: "y", R: 0.035, I: 30 }] };
    case "solenoid":
      return { E0: z, B0: z, items: [{ t: "sol", id: 1, x: 0, y: 0, z: 0, ax: "x", R: 0.025, L: 0.1, n: 10, I: 8 }] };
    case "magnet":
      return { E0: z, B0: z, items: [{ t: "mag", id: 1, x: 0, y: 0, z: 0, ax: "x", s: 1 }] };
    case "helix":
      // 균일 B(위쪽 1 mT) 속 + 입자: 반지름 mv⊥/(qB) = 3 cm, 한 바퀴에 5 cm씩 올라간다
      return { E0: z, B0: [0, 1e-3, 0], items: [{ t: "p", id: 1, x: 0, y: -0.085, z: -0.03, vx: 30, vy: 8, vz: 0, q: 1, m: 1 }] };
    case "exb":
      // E(앞쪽) × B(위쪽): 멈춰 있던 +·− 입자가 둘 다 같은 쪽(왼쪽)으로 E/B = 10 m/s 표류
      return {
        E0: [0, 0, 0.01],
        B0: [0, 1e-3, 0],
        items: [
          { t: "p", id: 1, x: 0.085, y: 0.03, z: 0, vx: 0, vy: 0, vz: 0, q: 1, m: 1 },
          { t: "p", id: 2, x: 0.085, y: -0.03, z: 0, vx: 0, vy: 0, vz: 0, q: -1, m: 1 },
        ],
      };
  }
}
