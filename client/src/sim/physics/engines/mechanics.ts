/**
 * 2D 강체 역학 엔진 (순수 함수 · DOM 없음) — 단위 SI, y는 위쪽, 바닥 y=0.
 *   물체: 공(원) · 상자(회전하는 직사각형) · 깃털(가볍고 공기 저항 큼) · 고정 물체(태양 등)
 *   고정 지형: 경사면·벽(볼록 다각형), 상자 테두리(바닥·양옆·천장 반평면)
 *   연결: 막대(길이 고정) · 줄(당기기만) · 용수철(훅의 법칙 + 감쇠)
 *   힘: 균일 중력 · 중심 중력(궤도) · 공기 저항(1차 + 2차) · 마우스 끌기 용수철
 *   충돌: 순차 충격량(법선 + 마찰, 반발 계수) + 위치 보정. 고정 시간 간격(1/240 s)이라 결과가 늘 같다.
 *   되감기: History가 1/60 s마다 상태를 링 버퍼에 남기고, 그대로 되돌려 놓는다.
 */

export const DT = 1 / 240;
export const SUB = 4; // 기록 1칸 = 4걸음 = 1/60 s

export type BodyKind = "ball" | "feather" | "box" | "heavy" | "sun";

export interface Body {
  id: number;
  kind: BodyKind;
  shape: "circle" | "box";
  x: number;
  y: number;
  /** 회전각 (rad) */
  a: number;
  vx: number;
  vy: number;
  /** 각속도 (rad/s) */
  w: number;
  r: number;
  hw: number;
  hh: number;
  m: number;
  /** 반발 계수 0~1 */
  e: number;
  /** 마찰 계수 */
  mu: number;
  /** 항력 계수 × 단면적 (m²) */
  cdA: number;
  fixed?: boolean;
  /** 밖에서 계속 주는 가속도 (m/s²) — 일정한 힘 F = m·a_ext (로켓·손으로 미는 힘) */
  ax?: number;
  ay?: number;
}

export interface Solid {
  id: number;
  kind: "ramp" | "wall";
  /** 볼록 다각형 꼭짓점 [x0,y0,x1,y1,…] 반시계 방향 */
  pts: number[];
  mu: number;
  e: number;
}

export interface Anchor {
  id: number;
  x: number;
  y: number;
}

export interface Link {
  id: number;
  kind: "rod" | "rope" | "spring";
  /** 물체 또는 고정점 id */
  a: number;
  b: number;
  len: number;
  /** 용수철 상수 N/m */
  k: number;
  /** 감쇠 N·s/m */
  c: number;
}

export interface Params {
  g: number;
  air: boolean;
  /** 공기 밀도 kg/m³ */
  rho: number;
  floor: boolean;
  walls: boolean;
  ceiling: boolean;
  /** 중심 중력 (궤도) */
  central: { x: number; y: number; GM: number } | null;
}

export interface World {
  /** 세상 크기 (m) */
  W: number;
  H: number;
  t: number;
  bodies: Body[];
  solids: Solid[];
  anchors: Anchor[];
  links: Link[];
  params: Params;
  nextId: number;
}

/** 마우스로 잡고 끄는 중 — 그 점으로 당기는 부드러운 용수철 */
export interface Grab {
  id: number;
  x: number;
  y: number;
}

export const defaultParams = (): Params => ({ g: 9.8, air: true, rho: 1.2, floor: true, walls: true, ceiling: true, central: null });

export function emptyWorld(W: number, H: number): World {
  return { W, H, t: 0, bodies: [], solids: [], anchors: [], links: [], params: defaultParams(), nextId: 1 };
}

// ─────────────────────────────────────────────────────────── 물체 만들기

export const KIND_SPEC: Record<BodyKind, { shape: "circle" | "box"; r: number; hw: number; hh: number; m: number; e: number; mu: number; cd: number }> = {
  ball: { shape: "circle", r: 0.22, hw: 0, hh: 0, m: 0.6, e: 0.7, mu: 0.4, cd: 0.47 },
  heavy: { shape: "circle", r: 0.3, hw: 0, hh: 0, m: 7, e: 0.35, mu: 0.5, cd: 0.47 },
  feather: { shape: "circle", r: 0.16, hw: 0, hh: 0, m: 0.004, e: 0.05, mu: 0.8, cd: 1.6 },
  box: { shape: "box", r: 0, hw: 0.3, hh: 0.3, m: 2, e: 0.2, mu: 0.45, cd: 1.05 },
  sun: { shape: "circle", r: 0.45, hw: 0, hh: 0, m: 1000, e: 0.5, mu: 0.3, cd: 0 },
};

export function addBody(w: World, kind: BodyKind, x: number, y: number, over: Partial<Body> = {}): Body {
  const s = KIND_SPEC[kind];
  const area = s.shape === "circle" ? 2 * s.r : 2 * s.hw; // 2D 단면 "폭" × 깊이 1 m 대신 공 단면적으로
  const cross = s.shape === "circle" ? Math.PI * s.r * s.r : area * 2 * s.hh;
  const b: Body = { id: w.nextId++, kind, shape: s.shape, x, y, a: 0, vx: 0, vy: 0, w: 0, r: s.r, hw: s.hw, hh: s.hh, m: s.m, e: s.e, mu: s.mu, cdA: s.cd * cross, ...over };
  if (kind === "sun") b.fixed = true;
  w.bodies.push(b);
  return b;
}

export function addAnchor(w: World, x: number, y: number): Anchor {
  const a = { id: w.nextId++, x, y };
  w.anchors.push(a);
  return a;
}

export function addLink(w: World, kind: Link["kind"], a: number, b: number, over: Partial<Link> = {}): Link | null {
  const pa = nodePos(w, a);
  const pb = nodePos(w, b);
  if (!pa || !pb || a === b) return null;
  const l: Link = { id: w.nextId++, kind, a, b, len: Math.max(0.05, Math.hypot(pb[0] - pa[0], pb[1] - pa[1])), k: 40, c: 0, ...over };
  w.links.push(l);
  return l;
}

/** 경사면 — 위 끝 (x1,y1) 과 아래 끝 (x2,y2), 직각은 높은 쪽 아래 */
export function addRamp(w: World, x1: number, y1: number, x2: number, y2: number, mu = 0.4): Solid | null {
  const [hx, hy, lx, ly] = y1 >= y2 ? [x1, y1, x2, y2] : [x2, y2, x1, y1];
  if (Math.abs(hx - lx) < 0.1 || hy - ly < 0.05) return null;
  const pts = [lx, ly, hx, ly, hx, hy];
  if (signedArea(pts) < 0) pts.splice(0, 6, lx, ly, hx, hy, hx, ly);
  const s: Solid = { id: w.nextId++, kind: "ramp", pts, mu, e: 0.2 };
  w.solids.push(s);
  return s;
}

/** 벽 — 두 점을 잇는 두께 t 의 판 */
export function addWall(w: World, x1: number, y1: number, x2: number, y2: number, t = 0.14): Solid | null {
  const L = Math.hypot(x2 - x1, y2 - y1);
  if (L < 0.1) return null;
  const nx = (-(y2 - y1) / L) * (t / 2);
  const ny = ((x2 - x1) / L) * (t / 2);
  let pts = [x1 - nx, y1 - ny, x2 - nx, y2 - ny, x2 + nx, y2 + ny, x1 + nx, y1 + ny];
  if (signedArea(pts) < 0) pts = [x1 + nx, y1 + ny, x2 + nx, y2 + ny, x2 - nx, y2 - ny, x1 - nx, y1 - ny];
  const s: Solid = { id: w.nextId++, kind: "wall", pts, mu: 0.4, e: 0.4 };
  w.solids.push(s);
  return s;
}

export function removeNode(w: World, id: number): void {
  w.bodies = w.bodies.filter((b) => b.id !== id);
  w.anchors = w.anchors.filter((a) => a.id !== id);
  w.solids = w.solids.filter((s) => s.id !== id);
  w.links = w.links.filter((l) => l.id !== id && l.a !== id && l.b !== id);
}

function signedArea(p: number[]): number {
  let s = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    s += (p[2 * i] as number) * (p[2 * j + 1] as number) - (p[2 * j] as number) * (p[2 * i + 1] as number);
  }
  return s / 2;
}

export function inertia(b: Body): number {
  if (b.shape === "circle") return 0.5 * b.m * b.r * b.r;
  return (b.m * (4 * b.hw * b.hw + 4 * b.hh * b.hh)) / 12;
}

const invM = (b: Body) => (b.fixed || b.m <= 0 ? 0 : 1 / b.m);
const invI = (b: Body) => (b.fixed || b.m <= 0 ? 0 : 1 / inertia(b));

export function nodePos(w: World, id: number): [number, number] | null {
  const b = w.bodies.find((x) => x.id === id);
  if (b) return [b.x, b.y];
  const a = w.anchors.find((x) => x.id === id);
  return a ? [a.x, a.y] : null;
}

/** 상자 네 꼭짓점 (반시계) */
export function boxVerts(b: Body): number[] {
  const c = Math.cos(b.a);
  const s = Math.sin(b.a);
  const out: number[] = [];
  for (const [lx, ly] of [
    [-b.hw, -b.hh],
    [b.hw, -b.hh],
    [b.hw, b.hh],
    [-b.hw, b.hh],
  ] as const) {
    out.push(b.x + lx * c - ly * s, b.y + lx * s + ly * c);
  }
  return out;
}

// ─────────────────────────────────────────────────────────── 충돌

/** 접촉 — 법선 n은 B에서 A쪽 (A를 밀어낼 방향) */
interface Contact {
  A: Body;
  B: Body | null;
  nx: number;
  ny: number;
  px: number;
  py: number;
  depth: number;
  e: number;
  mu: number;
  // 풀이용
  rax: number;
  ray: number;
  rbx: number;
  rby: number;
  mN: number;
  mT: number;
  bounce: number;
  jn: number;
  jb: number;
  jt: number;
}

function mk(A: Body, B: Body | null, nx: number, ny: number, px: number, py: number, depth: number, e: number, mu: number): Contact {
  return { A, B, nx, ny, px, py, depth, e, mu, rax: 0, ray: 0, rbx: 0, rby: 0, mN: 0, mT: 0, bounce: 0, jn: 0, jb: 0, jt: 0 };
}

/** 원 vs 볼록 다각형 → [nx,ny,px,py,depth] (n: 다각형 → 원) */
function circlePoly(cx: number, cy: number, r: number, p: number[]): [number, number, number, number, number] | null {
  const n = p.length / 2;
  let best = -Infinity;
  let bi = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x1 = p[2 * i] as number;
    const y1 = p[2 * i + 1] as number;
    const ex = (p[2 * j] as number) - x1;
    const ey = (p[2 * j + 1] as number) - y1;
    const L = Math.hypot(ex, ey) || 1;
    const nx = ey / L;
    const ny = -ex / L;
    const s = nx * (cx - x1) + ny * (cy - y1);
    if (s > r) return null;
    if (s > best) {
      best = s;
      bi = i;
    }
  }
  const j = (bi + 1) % n;
  const x1 = p[2 * bi] as number;
  const y1 = p[2 * bi + 1] as number;
  const x2 = p[2 * j] as number;
  const y2 = p[2 * j + 1] as number;
  const ex = x2 - x1;
  const ey = y2 - y1;
  const L = Math.hypot(ex, ey) || 1;
  const fnx = ey / L;
  const fny = -ex / L;
  if (best < 1e-9) return [fnx, fny, cx - fnx * r, cy - fny * r, r - best];
  const u = ((cx - x1) * ex + (cy - y1) * ey) / (L * L);
  let qx: number;
  let qy: number;
  if (u <= 0) {
    qx = x1;
    qy = y1;
  } else if (u >= 1) {
    qx = x2;
    qy = y2;
  } else return [fnx, fny, cx - fnx * r, cy - fny * r, r - best];
  const dx = cx - qx;
  const dy = cy - qy;
  const d = Math.hypot(dx, dy);
  if (d > r || d < 1e-12) return null;
  return [dx / d, dy / d, qx, qy, r - d];
}

/** 다각형 A의 변 법선 중 B와 가장 멀리 떨어진 것 */
function maxSep(A: number[], B: number[]): [number, number] {
  const n = A.length / 2;
  const m = B.length / 2;
  let best = -Infinity;
  let bi = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const x1 = A[2 * i] as number;
    const y1 = A[2 * i + 1] as number;
    const ex = (A[2 * j] as number) - x1;
    const ey = (A[2 * j + 1] as number) - y1;
    const L = Math.hypot(ex, ey) || 1;
    const nx = ey / L;
    const ny = -ex / L;
    let mn = Infinity;
    for (let k = 0; k < m; k++) mn = Math.min(mn, nx * ((B[2 * k] as number) - x1) + ny * ((B[2 * k + 1] as number) - y1));
    if (mn > best) {
      best = mn;
      bi = i;
    }
  }
  return [best, bi];
}

/** 다각형 vs 다각형 → 접점들 (n: B → A), 최대 2개 */
function polyPoly(A: number[], B: number[]): Array<[number, number, number, number, number]> {
  const [sa, ea] = maxSep(A, B);
  if (sa > 0) return [];
  const [sb, eb] = maxSep(B, A);
  if (sb > 0) return [];
  // 기준 면: 덜 파고든 쪽
  const flip = sb > sa + 1e-6;
  const R = flip ? B : A;
  const I = flip ? A : B;
  const ri = flip ? eb : ea;
  const n = R.length / 2;
  const rj = (ri + 1) % n;
  const x1 = R[2 * ri] as number;
  const y1 = R[2 * ri + 1] as number;
  const x2 = R[2 * rj] as number;
  const y2 = R[2 * rj + 1] as number;
  const ex = x2 - x1;
  const ey = y2 - y1;
  const L = Math.hypot(ex, ey) || 1;
  const tx = ex / L;
  const ty = ey / L;
  const nx = ty;
  const ny = -tx;
  // 들이받는 면: 법선이 가장 반대인 변
  const m = I.length / 2;
  let ii = 0;
  let mn = Infinity;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    const fx = (I[2 * j] as number) - (I[2 * i] as number);
    const fy = (I[2 * j + 1] as number) - (I[2 * i + 1] as number);
    const FL = Math.hypot(fx, fy) || 1;
    const d = (nx * fy) / FL + (ny * -fx) / FL;
    if (d < mn) {
      mn = d;
      ii = i;
    }
  }
  const ij = (ii + 1) % m;
  let pts: Array<[number, number]> = [
    [I[2 * ii] as number, I[2 * ii + 1] as number],
    [I[2 * ij] as number, I[2 * ij + 1] as number],
  ];
  // 옆 두 평면으로 자르기
  const clip = (ps: Array<[number, number]>, ox: number, oy: number, off: number): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    const [p0, p1] = ps as [[number, number], [number, number]];
    const d0 = ox * p0[0] + oy * p0[1] - off;
    const d1 = ox * p1[0] + oy * p1[1] - off;
    if (d0 <= 0) out.push(p0);
    if (d1 <= 0) out.push(p1);
    if (d0 * d1 < 0) {
      const k = d0 / (d0 - d1);
      out.push([p0[0] + k * (p1[0] - p0[0]), p0[1] + k * (p1[1] - p0[1])]);
    }
    return out;
  };
  pts = clip(pts, -tx, -ty, -(tx * x1 + ty * y1));
  if (pts.length < 2) return [];
  pts = clip(pts, tx, ty, tx * x2 + ty * y2);
  if (pts.length < 2) return [];
  const out: Array<[number, number, number, number, number]> = [];
  for (const [px, py] of pts) {
    const s = nx * (px - x1) + ny * (py - y1);
    if (s <= 0) out.push(flip ? [nx, ny, px, py, -s] : [-nx, -ny, px, py, -s]);
  }
  return out;
}

function linked(w: World, a: number, b: number): boolean {
  for (const l of w.links) if ((l.a === a && l.b === b) || (l.a === b && l.b === a)) return true;
  return false;
}

export function collide(w: World): Contact[] {
  const out: Contact[] = [];
  const P = w.params;
  const bs = w.bodies;
  const planes: Array<[number, number, number]> = [];
  if (P.floor) planes.push([0, 1, 0]);
  if (P.walls) planes.push([1, 0, 0], [-1, 0, -w.W]);
  if (P.ceiling) planes.push([0, -1, -w.H]);
  for (const A of bs) {
    if (A.fixed) continue;
    // 테두리
    for (const [nx, ny, c] of planes) {
      if (A.shape === "circle") {
        const d = nx * A.x + ny * A.y - c - A.r;
        if (d < 0) out.push(mk(A, null, nx, ny, A.x - nx * A.r, A.y - ny * A.r, -d, A.e * 0.9, A.mu));
      } else {
        const v = boxVerts(A);
        for (let k = 0; k < 4; k++) {
          const px = v[2 * k] as number;
          const py = v[2 * k + 1] as number;
          const d = nx * px + ny * py - c;
          if (d < 0) out.push(mk(A, null, nx, ny, px, py, -d, A.e * 0.9, A.mu));
        }
      }
    }
    // 지형
    for (const S of w.solids) {
      const e = Math.max(A.e, S.e) * 0.9;
      const mu = Math.sqrt(A.mu * S.mu);
      if (A.shape === "circle") {
        const c = circlePoly(A.x, A.y, A.r, S.pts);
        if (c) out.push(mk(A, null, c[0], c[1], c[2], c[3], c[4], e, mu));
      } else for (const c of polyPoly(boxVerts(A), S.pts)) out.push(mk(A, null, c[0], c[1], c[2], c[3], c[4], e, mu));
    }
  }
  // 물체끼리
  for (let i = 0; i < bs.length; i++) {
    const A = bs[i] as Body;
    for (let j = i + 1; j < bs.length; j++) {
      const B = bs[j] as Body;
      if (A.fixed && B.fixed) continue;
      const reach = (A.shape === "circle" ? A.r : Math.hypot(A.hw, A.hh)) + (B.shape === "circle" ? B.r : Math.hypot(B.hw, B.hh));
      if (Math.abs(A.x - B.x) > reach || Math.abs(A.y - B.y) > reach) continue;
      if (linked(w, A.id, B.id)) continue;
      const e = Math.max(A.e, B.e);
      const mu = Math.sqrt(A.mu * B.mu);
      if (A.shape === "circle" && B.shape === "circle") {
        const dx = A.x - B.x;
        const dy = A.y - B.y;
        const d = Math.hypot(dx, dy);
        if (d < A.r + B.r && d > 1e-12) {
          const nx = dx / d;
          const ny = dy / d;
          out.push(mk(A, B, nx, ny, B.x + nx * B.r, B.y + ny * B.r, A.r + B.r - d, e, mu));
        }
      } else if (A.shape === "circle") {
        const c = circlePoly(A.x, A.y, A.r, boxVerts(B));
        if (c) out.push(mk(A, B, c[0], c[1], c[2], c[3], c[4], e, mu));
      } else if (B.shape === "circle") {
        const c = circlePoly(B.x, B.y, B.r, boxVerts(A));
        if (c) out.push(mk(B, A, c[0], c[1], c[2], c[3], c[4], e, mu));
      } else for (const c of polyPoly(boxVerts(A), boxVerts(B))) out.push(mk(A, B, c[0], c[1], c[2], c[3], c[4], e, mu));
    }
  }
  return out;
}

// ─────────────────────────────────────────────────────────── 한 걸음

/** 물체 하나가 받는 바깥 힘 (중력·중심 중력·공기) — 가속도 표시에도 쓴다 */
export function externalForce(w: World, b: Body): [number, number] {
  const P = w.params;
  let fx = b.m * (b.ax ?? 0);
  let fy = b.m * ((b.ay ?? 0) - P.g);
  if (P.central) {
    const dx = P.central.x - b.x;
    const dy = P.central.y - b.y;
    const r2 = Math.max(0.04, dx * dx + dy * dy);
    const r = Math.sqrt(r2);
    const f = (P.central.GM * b.m) / r2;
    fx += (f * dx) / r;
    fy += (f * dy) / r;
  }
  if (P.air && P.rho > 0 && b.cdA > 0) {
    const v = Math.hypot(b.vx, b.vy);
    // 2차(압력 항력) + 1차(점성 항력, 작은 속도에서)
    const k = 0.5 * P.rho * b.cdA * v + 0.08 * P.rho * b.cdA;
    fx -= k * b.vx;
    fy -= k * b.vy;
    if (b.kind === "feather") {
      // 깃털의 흔들림 — 떨어지는 속도에 비례하는 옆 힘 (결정적이라 되감기와 맞는다)
      fx += 0.9 * k * Math.abs(b.vy) * Math.sin(2.6 * w.t + b.id * 1.7);
    }
  }
  return [fx, fy];
}

function springForce(w: World, l: Link, out: Map<number, [number, number]>): void {
  const pa = nodePos(w, l.a);
  const pb = nodePos(w, l.b);
  if (!pa || !pb) return;
  const dx = pb[0] - pa[0];
  const dy = pb[1] - pa[1];
  const d = Math.hypot(dx, dy) || 1e-9;
  const nx = dx / d;
  const ny = dy / d;
  const A = w.bodies.find((b) => b.id === l.a);
  const B = w.bodies.find((b) => b.id === l.b);
  const vrel = ((B?.vx ?? 0) - (A?.vx ?? 0)) * nx + ((B?.vy ?? 0) - (A?.vy ?? 0)) * ny;
  const f = -l.k * (d - l.len) - l.c * vrel; // B가 받는 힘 (n 방향)
  const add = (id: number, s: number) => {
    const cur = out.get(id) ?? [0, 0];
    cur[0] += s * f * nx;
    cur[1] += s * f * ny;
    out.set(id, cur);
  };
  if (B) add(B.id, 1);
  if (A) add(A.id, -1);
}

interface Joint {
  l: Link;
  A: Body | null;
  B: Body | null;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  acc: number;
}

function jointsOf(w: World): Joint[] {
  const js: Joint[] = [];
  for (const l of w.links) {
    if (l.kind === "spring") continue;
    const A = w.bodies.find((b) => b.id === l.a) ?? null;
    const B = w.bodies.find((b) => b.id === l.b) ?? null;
    const pa = nodePos(w, l.a);
    const pb = nodePos(w, l.b);
    if (!pa || !pb) continue;
    js.push({ l, A, B, ax: pa[0], ay: pa[1], bx: pb[0], by: pb[1], acc: 0 });
  }
  return js;
}

function solveJointVel(j: Joint): void {
  const ax = j.A ? j.A.x : j.ax;
  const ay = j.A ? j.A.y : j.ay;
  const bx = j.B ? j.B.x : j.bx;
  const by = j.B ? j.B.y : j.by;
  const dx = bx - ax;
  const dy = by - ay;
  const d = Math.hypot(dx, dy) || 1e-9;
  if (j.l.kind === "rope" && d < j.l.len - 1e-6) return;
  const nx = dx / d;
  const ny = dy / d;
  const ia = j.A ? invM(j.A) : 0;
  const ib = j.B ? invM(j.B) : 0;
  if (ia + ib === 0) return;
  const vrel = ((j.B?.vx ?? 0) - (j.A?.vx ?? 0)) * nx + ((j.B?.vy ?? 0) - (j.A?.vy ?? 0)) * ny;
  let lam = -vrel / (ia + ib);
  if (j.l.kind === "rope") {
    const old = j.acc;
    j.acc = Math.min(0, old + lam);
    lam = j.acc - old;
  }
  if (j.A) {
    j.A.vx -= lam * nx * ia;
    j.A.vy -= lam * ny * ia;
  }
  if (j.B) {
    j.B.vx += lam * nx * ib;
    j.B.vy += lam * ny * ib;
  }
}

function solveJointPos(j: Joint): void {
  const ax = j.A ? j.A.x : j.ax;
  const ay = j.A ? j.A.y : j.ay;
  const bx = j.B ? j.B.x : j.bx;
  const by = j.B ? j.B.y : j.by;
  const dx = bx - ax;
  const dy = by - ay;
  const d = Math.hypot(dx, dy) || 1e-9;
  let C = d - j.l.len;
  if (j.l.kind === "rope" && C < 0) return;
  const ia = j.A ? invM(j.A) : 0;
  const ib = j.B ? invM(j.B) : 0;
  if (ia + ib === 0) return;
  C /= ia + ib;
  const nx = dx / d;
  const ny = dy / d;
  if (j.A) {
    j.A.x += C * nx * ia;
    j.A.y += C * ny * ia;
  }
  if (j.B) {
    j.B.x -= C * nx * ib;
    j.B.y -= C * ny * ib;
  }
}

const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;

function prestep(c: Contact): void {
  const A = c.A;
  const B = c.B;
  c.rax = c.px - A.x;
  c.ray = c.py - A.y;
  c.rbx = B ? c.px - B.x : 0;
  c.rby = B ? c.py - B.y : 0;
  const iA = invM(A);
  const iB = B ? invM(B) : 0;
  const IA = invI(A);
  const IB = B ? invI(B) : 0;
  const rnA = cross(c.rax, c.ray, c.nx, c.ny);
  const rnB = cross(c.rbx, c.rby, c.nx, c.ny);
  c.mN = 1 / (iA + iB + IA * rnA * rnA + IB * rnB * rnB || 1);
  const tx = -c.ny;
  const ty = c.nx;
  const rtA = cross(c.rax, c.ray, tx, ty);
  const rtB = cross(c.rbx, c.rby, tx, ty);
  c.mT = 1 / (iA + iB + IA * rtA * rtA + IB * rtB * rtB || 1);
  c.bounce = 0;
}

function relVel(c: Contact): [number, number] {
  const A = c.A;
  const B = c.B;
  let vx = A.vx - A.w * c.ray;
  let vy = A.vy + A.w * c.rax;
  if (B) {
    vx -= B.vx - B.w * c.rby;
    vy -= B.vy + B.w * c.rbx;
  }
  return [vx, vy];
}

function applyImpulse(c: Contact, px: number, py: number): void {
  const A = c.A;
  const B = c.B;
  const iA = invM(A);
  const IA = invI(A);
  A.vx += px * iA;
  A.vy += py * iA;
  A.w += IA * cross(c.rax, c.ray, px, py);
  if (B) {
    const iB = invM(B);
    const IB = invI(B);
    B.vx -= px * iB;
    B.vy -= py * iB;
    B.w -= IB * cross(c.rbx, c.rby, px, py);
  }
}

/**
 * 첫 바퀴(first)에서만 튕김(반발 계수)을 한 번 준다 — 그 순간 속도로 목표를 정해 줄지어 닿은 공에도 차례로 전해진다.
 * 다음 바퀴부터는 파고들지만 않게 (vn ≥ 0) 고친다. 튕김을 매 바퀴 다시 맞추면 에너지가 늘어난다.
 */
function solveContact(c: Contact, first: boolean): void {
  let [vx, vy] = relVel(c);
  const vn = vx * c.nx + vy * c.ny;
  let dj: number;
  if (first) {
    // 아직 안 튕긴 접촉만, 다가오는 중일 때 한 번
    if (c.bounce !== 0 || vn >= -0.4) return;
    c.bounce = -c.e * vn;
    dj = Math.max(0, c.mN * (c.bounce - vn));
    c.jb = dj;
  } else {
    dj = c.mN * -vn;
    const old = c.jn;
    c.jn = Math.max(0, old + dj);
    dj = c.jn - old;
  }
  applyImpulse(c, dj * c.nx, dj * c.ny);
  // 마찰
  [vx, vy] = relVel(c);
  const tx = -c.ny;
  const ty = c.nx;
  const vt = vx * tx + vy * ty;
  let dt = -c.mT * vt;
  const lim = c.mu * (c.jn + c.jb);
  const oldT = c.jt;
  c.jt = Math.max(-lim, Math.min(lim, oldT + dt));
  dt = c.jt - oldT;
  applyImpulse(c, dt * tx, dt * ty);
}

function correct(c: Contact): void {
  const slop = 0.003;
  const k = 0.7;
  const iA = invM(c.A);
  const iB = c.B ? invM(c.B) : 0;
  if (iA + iB === 0) return;
  const m = (Math.max(0, c.depth - slop) * k) / (iA + iB);
  c.A.x += c.nx * m * iA;
  c.A.y += c.ny * m * iA;
  if (c.B) {
    c.B.x -= c.nx * m * iB;
    c.B.y -= c.ny * m * iB;
  }
}

/** 한 걸음 (dt초) */
export function step(w: World, dt = DT, grab: Grab | null = null): void {
  // 1) 힘 → 속도
  const springs = new Map<number, [number, number]>();
  for (const l of w.links) if (l.kind === "spring") springForce(w, l, springs);
  for (const b of w.bodies) {
    if (b.fixed) continue;
    let [fx, fy] = externalForce(w, b);
    const s = springs.get(b.id);
    if (s) {
      fx += s[0];
      fy += s[1];
    }
    if (grab && grab.id === b.id) {
      // 잡은 점으로 당기는 임계 감쇠 용수철 (ω ≈ 12 rad/s)
      const om = 12;
      fx += b.m * (om * om * (grab.x - b.x) - 2 * om * b.vx);
      fy += b.m * (om * om * (grab.y - b.y) - 2 * om * b.vy) + b.m * w.params.g;
    }
    b.vx += (fx / b.m) * dt;
    b.vy += (fy / b.m) * dt;
    if (w.params.air && b.cdA > 0) b.w *= 1 - Math.min(0.5, 0.4 * dt * w.params.rho);
  }
  // 2) 제약 · 접촉 (속도)
  const joints = jointsOf(w);
  const contacts = collide(w);
  for (const c of contacts) prestep(c);
  // 튕김: 줄지어 닿은 경우(요람) 어느 순서로 와도 차례로 전해지도록 몇 바퀴 훑는다
  for (let sweep = 0; sweep < 6; sweep++) for (const c of contacts) solveContact(c, true);
  for (let it = 0; it < 12; it++) {
    for (const j of joints) solveJointVel(j);
    for (const c of contacts) solveContact(c, false);
  }
  // 3) 위치
  for (const b of w.bodies) {
    if (b.fixed) continue;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.a += b.w * dt;
  }
  // 4) 위치 보정 (겹침·막대 길이)
  for (let it = 0; it < 3; it++) {
    for (const j of joints) solveJointPos(j);
    if (it < 2) for (const c of collide(w)) correct(c);
  }
  w.t += dt;
}

// ─────────────────────────────────────────────────────────── 에너지 · 읽기

export interface Energy {
  ke: number;
  pe: number;
  spring: number;
  total: number;
}

export function energy(w: World): Energy {
  let ke = 0;
  let pe = 0;
  let sp = 0;
  const P = w.params;
  for (const b of w.bodies) {
    if (b.fixed) continue;
    ke += 0.5 * b.m * (b.vx * b.vx + b.vy * b.vy) + 0.5 * inertia(b) * b.w * b.w;
    pe += b.m * P.g * b.y;
    // 일정한 힘도 보존력 → 위치 에너지 −F·r
    pe -= b.m * ((b.ax ?? 0) * b.x + (b.ay ?? 0) * b.y);
    if (P.central) pe -= (P.central.GM * b.m) / Math.max(0.2, Math.hypot(b.x - P.central.x, b.y - P.central.y));
  }
  for (const l of w.links) {
    if (l.kind !== "spring") continue;
    const pa = nodePos(w, l.a);
    const pb = nodePos(w, l.b);
    if (!pa || !pb) continue;
    const d = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) - l.len;
    sp += 0.5 * l.k * d * d;
  }
  return { ke, pe, spring: sp, total: ke + pe + sp };
}

/** 지금 가속도 (힘 / 질량 — 접촉력은 빼고 바깥 힘 + 용수철로 근사, 표시용) */
export function accelOf(w: World, b: Body, prev: { vx: number; vy: number } | undefined, dt: number): [number, number] {
  if (prev && dt > 0) return [(b.vx - prev.vx) / dt, (b.vy - prev.vy) / dt];
  const [fx, fy] = externalForce(w, b);
  return [fx / b.m, fy / b.m];
}

export function cloneWorld(w: World): World {
  return structuredClone(w);
}

/** 점 (x,y) 아래의 물체·고정점·지형 */
export function hitTest(w: World, x: number, y: number, pad = 0.08): { kind: "body" | "anchor" | "solid"; id: number } | null {
  for (let i = w.anchors.length - 1; i >= 0; i--) {
    const a = w.anchors[i] as Anchor;
    if (Math.hypot(a.x - x, a.y - y) < 0.14 + pad) return { kind: "anchor", id: a.id };
  }
  for (let i = w.bodies.length - 1; i >= 0; i--) {
    const b = w.bodies[i] as Body;
    if (b.shape === "circle") {
      if (Math.hypot(b.x - x, b.y - y) < b.r + pad) return { kind: "body", id: b.id };
    } else {
      const c = Math.cos(-b.a);
      const s = Math.sin(-b.a);
      const lx = (x - b.x) * c - (y - b.y) * s;
      const ly = (x - b.x) * s + (y - b.y) * c;
      if (Math.abs(lx) < b.hw + pad && Math.abs(ly) < b.hh + pad) return { kind: "body", id: b.id };
    }
  }
  for (let i = w.solids.length - 1; i >= 0; i--) {
    const S = w.solids[i] as Solid;
    if (circlePoly(x, y, pad, S.pts)) return { kind: "solid", id: S.id };
  }
  return null;
}

// ─────────────────────────────────────────────────────────── 되감기 기록

/**
 * 링 버퍼 — 1/60 s마다 [t, (x,y,a,vx,vy,w)×물체] 를 남긴다.
 * 물체 수가 바뀌면(넣기·지우기) reset으로 새로 시작한다.
 */
export class History {
  readonly cap: number;
  private stride = 1;
  private buf = new Float64Array(0);
  private head = 0; // 가장 오래된 칸
  count = 0;

  constructor(cap = 1800) {
    this.cap = cap;
  }

  reset(w: World): void {
    this.stride = 1 + 6 * w.bodies.length;
    if (this.buf.length !== this.stride * this.cap) this.buf = new Float64Array(this.stride * this.cap);
    this.head = 0;
    this.count = 0;
    this.push(w);
  }

  push(w: World): void {
    if (1 + 6 * w.bodies.length !== this.stride) {
      this.reset(w);
      return;
    }
    const slot = (this.head + this.count) % this.cap;
    if (this.count === this.cap) this.head = (this.head + 1) % this.cap;
    else this.count++;
    const o = slot * this.stride;
    const B = this.buf;
    B[o] = w.t;
    let k = o + 1;
    for (const b of w.bodies) {
      B[k++] = b.x;
      B[k++] = b.y;
      B[k++] = b.a;
      B[k++] = b.vx;
      B[k++] = b.vy;
      B[k++] = b.w;
    }
  }

  time(i: number): number {
    if (this.count === 0) return 0;
    const ii = Math.max(0, Math.min(this.count - 1, i));
    return this.buf[((this.head + ii) % this.cap) * this.stride] as number;
  }

  /** i번째(소수면 둘 사이를 섞어) 상태로 되돌린다 */
  restore(w: World, f: number): void {
    if (this.count === 0 || 1 + 6 * w.bodies.length !== this.stride) return;
    const fi = Math.max(0, Math.min(this.count - 1, f));
    const i0 = Math.floor(fi);
    const i1 = Math.min(this.count - 1, i0 + 1);
    const k = fi - i0;
    const o0 = ((this.head + i0) % this.cap) * this.stride;
    const o1 = ((this.head + i1) % this.cap) * this.stride;
    const B = this.buf;
    const mix = (j: number) => (k === 0 ? (B[o0 + j] as number) : (B[o0 + j] as number) * (1 - k) + (B[o1 + j] as number) * k);
    w.t = mix(0);
    let j = 1;
    for (const b of w.bodies) {
      b.x = mix(j++);
      b.y = mix(j++);
      b.a = mix(j++);
      b.vx = mix(j++);
      b.vy = mix(j++);
      b.w = mix(j++);
    }
  }

  /** i번째 칸의 bi번째 물체 → [x, y, vx, vy] (자취·가속도 표시용) */
  sample(bi: number, i: number): [number, number, number, number] {
    const ii = Math.max(0, Math.min(this.count - 1, Math.round(i)));
    const o = ((this.head + ii) % this.cap) * this.stride + 1 + 6 * bi;
    const B = this.buf;
    return [B[o] as number, B[o + 1] as number, B[o + 3] as number, B[o + 4] as number];
  }

  /** 지금 기록의 물체 수 */
  get bodies(): number {
    return (this.stride - 1) / 6;
  }

  /** i번째 뒤를 버린다 (되감은 자리에서 다시 재생할 때) */
  truncate(i: number): void {
    this.count = Math.max(1, Math.min(this.count, Math.floor(i) + 1));
  }
}

// ─────────────────────────────────────────────────────────── 장면 (프리셋)

export type PresetKey = "freefall" | "projectile" | "pendulum" | "double" | "spring" | "incline" | "force" | "circle" | "vcircle" | "collide" | "cradle" | "orbit" | "empty";

export interface PresetInfo {
  key: PresetKey;
  ko: string;
  en: string;
  trails?: boolean;
}

export const PRESETS: PresetInfo[] = [
  { key: "freefall", ko: "자유 낙하 (공 vs 깃털)", en: "Free fall (ball vs feather)" },
  { key: "projectile", ko: "포물선 운동", en: "Projectile motion", trails: true },
  { key: "pendulum", ko: "단진자", en: "Simple pendulum", trails: true },
  { key: "double", ko: "이중 진자 (혼돈)", en: "Double pendulum (chaos)", trails: true },
  { key: "spring", ko: "용수철 진동", en: "Mass on a spring" },
  { key: "incline", ko: "빗면과 마찰", en: "Inclined plane with friction" },
  { key: "force", ko: "일정한 힘 (F = ma)", en: "Constant force (F = ma)", trails: true },
  { key: "circle", ko: "등속 원운동 (줄)", en: "Uniform circular motion (string)", trails: true },
  { key: "vcircle", ko: "연직 원운동 (막대)", en: "Vertical circle (rod)", trails: true },
  { key: "collide", ko: "탄성 vs 비탄성 충돌", en: "Elastic vs inelastic collision" },
  { key: "cradle", ko: "뉴턴의 요람", en: "Newton's cradle" },
  { key: "orbit", ko: "궤도 운동 (중심 중력)", en: "Orbits (central gravity)", trails: true },
  { key: "empty", ko: "빈 샌드박스", en: "Empty sandbox" },
];

/** 바닥 위 선반 (마찰 없는 얇은 판) — 위 면 높이 y */
function addSolidShelf(w: World, y: number): void {
  w.solids.push({ id: w.nextId++, kind: "wall", pts: [0, y - 0.08, w.W, y - 0.08, w.W, y, 0, y], mu: 0, e: 0 });
}

export function preset(key: PresetKey, W: number, H: number): World {
  const w = emptyWorld(W, H);
  const cx = W / 2;
  switch (key) {
    case "freefall": {
      addBody(w, "ball", cx - 1.2, H - 0.6);
      addBody(w, "feather", cx + 1.2, H - 0.6);
      addBody(w, "heavy", cx - 2.6, H - 0.6);
      break;
    }
    case "projectile": {
      w.params.air = false;
      addBody(w, "ball", 0.6, 0.6, { vx: 6.5, vy: 6.5, e: 0.6 });
      addBody(w, "heavy", 0.6, 1.4, { vx: 5, vy: 3 });
      break;
    }
    case "pendulum": {
      w.params.air = false;
      const a = addAnchor(w, cx, H - 0.4);
      const L = Math.min(2.6, H - 1.2);
      const th = (40 * Math.PI) / 180;
      const b = addBody(w, "ball", a.x + L * Math.sin(th), a.y - L * Math.cos(th));
      addLink(w, "rod", a.id, b.id);
      break;
    }
    case "double": {
      w.params.air = false;
      const a = addAnchor(w, cx, H - Math.min(H * 0.38, 2.2));
      const L = Math.min(1.35, (a.y - 0.4) / 2.1);
      const b1 = addBody(w, "ball", a.x + L, a.y, { r: 0.16, m: 1 });
      const b2 = addBody(w, "ball", a.x + 2 * L, a.y + 0.05, { r: 0.16, m: 1 });
      addLink(w, "rod", a.id, b1.id);
      addLink(w, "rod", b1.id, b2.id);
      break;
    }
    case "spring": {
      w.params.air = false;
      const a = addAnchor(w, cx - 1.5, H - 0.4);
      const b = addBody(w, "box", cx - 1.5, H - 2.4, { hw: 0.25, hh: 0.25, m: 1 });
      addLink(w, "spring", a.id, b.id, { len: 1.2, k: 30, c: 0 });
      // 가로 용수철 (바닥, 마찰 없음)
      const a2 = addAnchor(w, 0.3, 0.3);
      const b2 = addBody(w, "ball", 2.6, 0.22, { mu: 0, e: 0 });
      addLink(w, "spring", a2.id, b2.id, { len: 1.6, k: 20, c: 0 });
      break;
    }
    case "incline": {
      const h = Math.min(H * 0.6, 3);
      const x2 = Math.min(W * 0.6, 6);
      addRamp(w, 0.2, h, x2, 0, 0.35);
      const th = Math.atan2(h, x2 - 0.2);
      const nx = Math.sin(th);
      const ny = Math.cos(th);
      const on = (x: number, lift: number): [number, number] => [x + nx * lift, h - (x - 0.2) * Math.tan(th) + ny * lift];
      const [bx, by] = on(0.9, 0.22);
      addBody(w, "box", bx, by, { a: -th, hw: 0.25, hh: 0.2, mu: 0.35 });
      const [qx, qy] = on(2, 0.24);
      addBody(w, "ball", qx, qy, { mu: 0.6 });
      break;
    }
    case "force": {
      // 마찰 없는 바닥, 같은 힘 4 N — 1 kg은 4 m/s², 4 kg은 1 m/s²
      w.params.air = false;
      addBody(w, "box", 0.6, H * 0.62, { hw: 0.25, hh: 0.25, m: 1, mu: 0, e: 0, ax: 4 });
      addBody(w, "box", 0.6, 0.3, { hw: 0.3, hh: 0.3, m: 4, mu: 0, e: 0, ax: 1 });
      addSolidShelf(w, H * 0.62 - 0.25);
      break;
    }
    case "circle": {
      // 무중력에서 줄에 묶인 공 — 구심력 = 줄의 장력 = mv²/r
      w.params.g = 0;
      w.params.air = false;
      const cy = H / 2;
      const a = addAnchor(w, cx, cy);
      const r = Math.min(2, H * 0.36);
      const b = addBody(w, "ball", cx + r, cy, { vy: 3, e: 0.5, m: 0.5, r: 0.18 });
      addLink(w, "rope", a.id, b.id);
      break;
    }
    case "vcircle": {
      // 막대 끝의 공 — 바닥에서 v₀² > 4gL 이면 한 바퀴 돈다 (막대라 늘어지지 않음)
      w.params.air = false;
      const L = Math.min(1.6, (H - 0.6) / 2.3);
      const a = addAnchor(w, cx, 0.5 + L + 0.2);
      const b = addBody(w, "ball", cx, a.y - L, { vx: Math.sqrt(4.4 * w.params.g * L), r: 0.18, m: 0.5 });
      addLink(w, "rod", a.id, b.id);
      break;
    }
    case "collide": {
      w.params.g = 0;
      w.params.air = false;
      const y1 = H * 0.7;
      const y2 = H * 0.3;
      addBody(w, "ball", cx - 2.4, y1, { vx: 3, e: 1, mu: 0, m: 1 });
      addBody(w, "ball", cx + 0.6, y1, { vx: -1, e: 1, mu: 0, m: 1 });
      addBody(w, "ball", cx - 2.4, y2, { vx: 3, e: 0, mu: 0, m: 1 });
      addBody(w, "ball", cx + 0.6, y2, { vx: -1, e: 0, mu: 0, m: 1 });
      break;
    }
    case "cradle": {
      w.params.air = false;
      const r = 0.22;
      const L = Math.min(2.2, H - 1);
      const top = H - 0.3;
      for (let i = 0; i < 5; i++) {
        const x = cx + (i - 2) * (2 * r + 0.004);
        const a = addAnchor(w, x, top);
        const th = i === 0 ? (-50 * Math.PI) / 180 : 0;
        const b = addBody(w, "ball", x + L * Math.sin(th), top - L * Math.cos(th), { r, e: 1, mu: 0, m: 1 });
        addLink(w, "rod", a.id, b.id);
      }
      break;
    }
    case "orbit": {
      w.params.g = 0;
      w.params.air = false;
      const cy = H / 2;
      const GM = 25;
      w.params.central = { x: cx, y: cy, GM };
      addBody(w, "sun", cx, cy);
      const r1 = Math.min(1.5, H * 0.25);
      addBody(w, "ball", cx + r1, cy, { r: 0.12, m: 0.3, vy: Math.sqrt(GM / r1), e: 0.5 });
      const r2 = Math.min(2.4, H * 0.42);
      addBody(w, "ball", cx - r2, cy, { r: 0.1, m: 0.2, vy: -0.8 * Math.sqrt(GM / r2), e: 0.5 });
      break;
    }
    case "empty":
      break;
  }
  return w;
}
