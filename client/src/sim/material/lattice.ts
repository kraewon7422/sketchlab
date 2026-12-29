/**
 * 결정 격자 계산 — 단위 세포 벡터, 분수 → 직교 좌표, 이웃 거리·배위수, 초세포, 밀러 면.
 * 길이는 모두 Å. 화면과 상관없는 순수 계산이라 테스트로 지킨다.
 */

export type V3 = [number, number, number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
export const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** 격자 상수 (Å, 도) */
export interface Cell {
  a: number;
  b: number;
  c: number;
  alpha: number;
  beta: number;
  gamma: number;
}

/** 한 자리: 원소 + 분수 좌표. alt/occ = 섞인 자리 (PZT의 Zr/Ti), dz = 강유전 변위 (분극을 뒤집으면 부호가 바뀐다) */
export interface Site {
  el: string;
  f: V3;
  alt?: string;
  occ?: number;
  dz?: number;
}

/** 결합으로 이을 원소 쌍과 최대 거리 */
export type BondRule = [string, string, number];

export interface Structure {
  cell: Cell;
  sites: Site[];
  bonds: BondRule[];
  /** 공간 채움 반지름 (이온·금속·공유 반지름, Å) */
  radius: Record<string, number>;
  /** 배위 다면체: 가운데 원소 → 꼭짓점 원소, 최대 거리 */
  poly?: Array<[string, string, number]>;
  /** 이 원소의 결합 상대는 상자 밖이어도 그린다 (석영 사면체가 끊기지 않게) */
  complete?: string[];
  /** 한 층(그래핀)이면 c 방향은 늘리지 않는다 */
  sheet?: boolean;
}

export function cellVectors(c: Cell): [V3, V3, V3] {
  const r = Math.PI / 180;
  const ca = Math.cos(c.alpha * r);
  const cb = Math.cos(c.beta * r);
  const cg = Math.cos(c.gamma * r);
  const sg = Math.sin(c.gamma * r);
  const cy = (ca - cb * cg) / sg;
  const cz = Math.sqrt(Math.max(0, 1 - cb * cb - cy * cy));
  return [
    [c.a, 0, 0],
    [c.b * cg, c.b * sg, 0],
    [c.c * cb, c.c * cy, c.c * cz],
  ];
}

export function toCart(f: V3, m: [V3, V3, V3]): V3 {
  return [f[0] * m[0][0] + f[1] * m[1][0] + f[2] * m[2][0], f[0] * m[0][1] + f[1] * m[1][1] + f[2] * m[2][1], f[0] * m[0][2] + f[1] * m[1][2] + f[2] * m[2][2]];
}

const wrap = (t: number) => {
  const w = t - Math.floor(t);
  return w > 1 - 1e-7 ? 0 : w;
};

/** 강유전 변위(dz × pol)를 더한 분수 좌표, [0,1)로 */
export function siteFrac(s: Site, pol = 1): V3 {
  return [wrap(s.f[0]), wrap(s.f[1]), wrap(s.f[2] + (s.dz ?? 0) * pol)];
}

/** 대칭 연산 목록으로 자리를 펼친다 (같은 자리는 한 번) */
export function expand(el: string, f: V3, ops: Array<(p: V3) => V3>, extra: Partial<Site> = {}): Site[] {
  const out: Site[] = [];
  for (const op of ops) {
    const q = op(f).map(wrap) as V3;
    const same = out.some((s) => s.f.every((t, i) => {
      const d = Math.abs(t - q[i]!);
      return Math.min(d, 1 - d) < 1e-5;
    }));
    if (!same) out.push({ el, f: q, ...extra });
  }
  return out;
}

/** 면심 입방 병진 4개 */
export const FCC: V3[] = [
  [0, 0, 0],
  [0, 0.5, 0.5],
  [0.5, 0, 0.5],
  [0.5, 0.5, 0],
];
export const fcc = (el: string, o: V3): Site[] => FCC.map((t) => ({ el, f: [wrap(t[0] + o[0]), wrap(t[1] + o[1]), wrap(t[2] + o[2])] as V3 }));

// ─────────────────────────────────────────── 이웃 · 배위수

export interface Neighbor {
  el: string;
  d: number;
}

/** 단위 세포의 자리 i 둘레 이웃 (주기 이미지 포함, 가까운 순) */
export function neighbors(st: Structure, i: number, pol = 1, reach = 6): Neighbor[] {
  const m = cellVectors(st.cell);
  const p = toCart(siteFrac(st.sites[i]!, pol), m);
  const nx = Math.ceil(reach / st.cell.a) + 1;
  const ny = Math.ceil(reach / st.cell.b) + 1;
  const nz = Math.ceil(reach / st.cell.c) + 1;
  const out: Neighbor[] = [];
  st.sites.forEach((s) => {
    const f = siteFrac(s, pol);
    for (let a = -nx; a <= nx; a++)
      for (let b = -ny; b <= ny; b++)
        for (let c = -nz; c <= nz; c++) {
          const d = dist(p, toCart([f[0] + a, f[1] + b, f[2] + c], m));
          if (d > 1e-4 && d <= reach) out.push({ el: s.el, d });
        }
  });
  return out.sort((x, y) => x.d - y.d);
}

/**
 * 배위수: 가장 가까운 이웃부터 세다가 거리가 15% 넘게 껑충 뛰는 곳에서 멈춘다.
 * (BaTiO₃의 Ti–O 1.85·2.00·2.17 Å처럼 조금씩 다른 거리도 한 껍질로 센다)
 */
export function coordination(list: Neighbor[]): { cn: number; nn: number; shell: Neighbor[] } {
  if (!list.length) return { cn: 0, nn: 0, shell: [] };
  const nn = list[0]!.d;
  let k = 1;
  while (k < list.length && list[k]!.d / list[k - 1]!.d < 1.15 && list[k]!.d < nn * 1.4) k++;
  return { cn: k, nn, shell: list.slice(0, k) };
}

/** 단위 세포 속 원소 수 (섞인 자리는 비율대로) */
export function cellCounts(st: Structure): Record<string, number> {
  const n: Record<string, number> = {};
  for (const s of st.sites) {
    const occ = s.occ ?? 1;
    n[s.el] = (n[s.el] ?? 0) + occ;
    if (s.alt) n[s.alt] = (n[s.alt] ?? 0) + (1 - occ);
  }
  return n;
}

// ─────────────────────────────────────────── 초세포 (그릴 원자)

export interface Atom {
  el: string;
  /** 섞인 자리 (PZT) — 반은 다른 색으로 */
  alt?: string;
  p: V3;
  /** 단위 세포 안 자리 번호 (이웃 정보용) */
  site: number;
}

export interface Built {
  atoms: Atom[];
  bonds: Array<[number, number]>;
  /** 초세포 상자 모서리 12개 + 단위 세포 안쪽 선 */
  box: Array<[V3, V3]>;
  inner: Array<[V3, V3]>;
  m: [V3, V3, V3];
  n: V3;
}

const key = (p: V3) => `${Math.round(p[0] * 200)},${Math.round(p[1] * 200)},${Math.round(p[2] * 200)}`;

/** n×n×n 초세포 — 경계 위 원자(꼭짓점·면)도 교과서 그림처럼 모두 그린다 */
export function buildSupercell(st: Structure, n: number, pol = 1): Built {
  const m = cellVectors(st.cell);
  const N: V3 = [n, n, st.sheet ? 1 : n];
  const atoms: Atom[] = [];
  const seen = new Set<string>();
  const eps = 1e-6;
  const push = (a: Atom) => {
    const k = key(a.p);
    if (seen.has(k)) return false;
    seen.add(k);
    atoms.push(a);
    return true;
  };
  st.sites.forEach((s, si) => {
    const f = siteFrac(s, pol);
    for (let i = 0; i <= N[0]; i++)
      for (let j = 0; j <= N[1]; j++)
        for (let k = 0; k <= N[2]; k++) {
          const g: V3 = [f[0] + i, f[1] + j, f[2] + k];
          if (g[0] > N[0] + eps || g[1] > N[1] + eps || g[2] > N[2] + eps) continue;
          if (st.sheet && k > 0) continue;
          push({ el: s.el, alt: s.alt, p: toCart(g, m), site: si });
        }
  });
  // 결합 상대를 상자 밖에서 데려오기 (석영·루틸·우르차이트)
  if (st.complete?.length) {
    const base = atoms.length;
    for (let ai = 0; ai < base; ai++) {
      const A = atoms[ai]!;
      if (!st.complete.includes(A.el)) continue;
      for (const [e1, e2, dmax] of st.bonds) {
        const other = e1 === A.el ? e2 : e2 === A.el ? e1 : null;
        if (!other) continue;
        st.sites.forEach((s, si) => {
          if (s.el !== other) return;
          const f = siteFrac(s, pol);
          for (let i = -1; i <= N[0]; i++)
            for (let j = -1; j <= N[1]; j++)
              for (let k = -1; k <= N[2]; k++) {
                if (st.sheet && k !== 0) continue;
                const p = toCart([f[0] + i, f[1] + j, f[2] + k], m);
                if (dist(p, A.p) <= dmax) push({ el: s.el, alt: s.alt, p, site: si });
              }
        });
      }
    }
  }
  // 결합
  const bonds: Array<[number, number]> = [];
  if (st.bonds.length) {
    const maxD = Math.max(...st.bonds.map((b) => b[2]));
    const grid = new Map<string, number[]>();
    const gk = (p: V3) => `${Math.floor(p[0] / maxD)},${Math.floor(p[1] / maxD)},${Math.floor(p[2] / maxD)}`;
    atoms.forEach((a, i) => {
      const k = gk(a.p);
      const arr = grid.get(k);
      if (arr) arr.push(i);
      else grid.set(k, [i]);
    });
    atoms.forEach((a, i) => {
      const cx = Math.floor(a.p[0] / maxD);
      const cy = Math.floor(a.p[1] / maxD);
      const cz = Math.floor(a.p[2] / maxD);
      for (let x = cx - 1; x <= cx + 1; x++)
        for (let y = cy - 1; y <= cy + 1; y++)
          for (let z = cz - 1; z <= cz + 1; z++)
            for (const j of grid.get(`${x},${y},${z}`) ?? []) {
              if (j <= i) continue;
              const b = atoms[j]!;
              const d = dist(a.p, b.p);
              if (st.bonds.some(([e1, e2, dm]) => ((e1 === a.el && e2 === b.el) || (e1 === b.el && e2 === a.el)) && d <= dm)) bonds.push([i, j]);
            }
    });
  }
  // 상자 모서리
  const corner = (i: number, j: number, k: number) => toCart([i, j, k], m);
  const box: Array<[V3, V3]> = [];
  const Z = N[2];
  for (const [i, j] of [
    [0, 0],
    [N[0], 0],
    [0, N[1]],
    [N[0], N[1]],
  ] as const)
    box.push([corner(i, j, 0), corner(i, j, Z)]);
  for (const k of [0, Z]) {
    box.push([corner(0, 0, k), corner(N[0], 0, k)]);
    box.push([corner(0, N[1], k), corner(N[0], N[1], k)]);
    box.push([corner(0, 0, k), corner(0, N[1], k)]);
    box.push([corner(N[0], 0, k), corner(N[0], N[1], k)]);
  }
  // 초세포 안의 단위 세포 경계 (얇게)
  const inner: Array<[V3, V3]> = [];
  for (let i = 0; i <= N[0]; i++)
    for (let j = 0; j <= N[1]; j++) {
      const edgeIJ = (i === 0 || i === N[0]) && (j === 0 || j === N[1]);
      if (!edgeIJ) inner.push([corner(i, j, 0), corner(i, j, Z)]);
    }
  for (let k = 0; k <= Z; k++) {
    for (let j = 0; j <= N[1]; j++) {
      const edge = (k === 0 || k === Z) && (j === 0 || j === N[1]);
      if (!edge) inner.push([corner(0, j, k), corner(N[0], j, k)]);
    }
    for (let i = 0; i <= N[0]; i++) {
      const edge = (k === 0 || k === Z) && (i === 0 || i === N[0]);
      if (!edge) inner.push([corner(i, 0, k), corner(i, N[1], k)]);
    }
  }
  return { atoms, bonds, box, inner, m, n: N };
}

// ─────────────────────────────────────────── 배위 다면체

/** 점 몇 개(≤ 12)의 볼록 껍질 면 (삼각형) — 다면체 면 그리기용 */
export function hullFaces(pts: V3[]): Array<[number, number, number]> {
  const faces: Array<[number, number, number]> = [];
  const n = pts.length;
  const c = mul(pts.reduce((s, p) => add(s, p), [0, 0, 0] as V3), 1 / n);
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      for (let k = j + 1; k < n; k++) {
        const A = pts[i]!;
        let nrm = cross(sub(pts[j]!, A), sub(pts[k]!, A));
        if (len(nrm) < 1e-8) continue;
        nrm = norm(nrm);
        let pos = 0;
        let neg = 0;
        for (let q = 0; q < n; q++) {
          if (q === i || q === j || q === k) continue;
          const s = dot(sub(pts[q]!, A), nrm);
          if (s > 1e-4) pos++;
          else if (s < -1e-4) neg++;
        }
        if (pos && neg) continue;
        // 바깥을 향하게 (가운데 쪽이 아니게)
        const out = dot(sub(c, A), nrm) < 0;
        faces.push(out ? [i, j, k] : [i, k, j]);
      }
  return faces;
}

// ─────────────────────────────────────────── 밀러 면

/** 역격자 벡터 G = h a* + k b* + l c* (2π 없이), 면 간격 d = 1/|G| */
export function dSpacing(cell: Cell, hkl: V3): number {
  const [a, b, c] = cellVectors(cell);
  const V = dot(a, cross(b, c));
  const as = mul(cross(b, c), 1 / V);
  const bs = mul(cross(c, a), 1 / V);
  const cs = mul(cross(a, b), 1 / V);
  const G = add(add(mul(as, hkl[0]), mul(bs, hkl[1])), mul(cs, hkl[2]));
  return 1 / len(G);
}

/** (hkl) 면 가족을 초세포 상자 안에서 자른 다각형들 (직교 좌표) */
export function millerPlanes(m: [V3, V3, V3], N: V3, hkl: V3, max = 10): V3[][] {
  const [h, k, l] = hkl;
  if (!h && !k && !l) return [];
  const corners: V3[] = [];
  for (const i of [0, N[0]]) for (const j of [0, N[1]]) for (const q of [0, N[2]]) corners.push([i, j, q]);
  const vals = corners.map((p) => h * p[0] + k * p[1] + l * p[2]);
  const lo = Math.ceil(Math.min(...vals) + 1e-6);
  const hi = Math.floor(Math.max(...vals) - 1e-6);
  const edges: Array<[V3, V3]> = [];
  for (let a = 0; a < 8; a++)
    for (let b = a + 1; b < 8; b++) {
      const P = corners[a]!;
      const Q = corners[b]!;
      const diff = (P[0] !== Q[0] ? 1 : 0) + (P[1] !== Q[1] ? 1 : 0) + (P[2] !== Q[2] ? 1 : 0);
      if (diff === 1) edges.push([P, Q]);
    }
  const out: V3[][] = [];
  const all: number[] = [];
  for (let v = lo; v <= hi; v++) all.push(v);
  // 너무 많으면 가운데 쪽 몇 장만
  const pick = all.length > max ? all.filter((_, i) => i % Math.ceil(all.length / max) === 0) : all;
  for (const v of pick) {
    const pts: V3[] = [];
    for (const [P, Q] of edges) {
      const fp = h * P[0] + k * P[1] + l * P[2] - v;
      const fq = h * Q[0] + k * Q[1] + l * Q[2] - v;
      if ((fp <= 0 && fq >= 0) || (fp >= 0 && fq <= 0)) {
        if (Math.abs(fp - fq) < 1e-9) continue;
        const t = fp / (fp - fq);
        const f: V3 = [P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t, P[2] + (Q[2] - P[2]) * t];
        const c = toCart(f, m);
        if (!pts.some((p) => dist(p, c) < 1e-4)) pts.push(c);
      }
    }
    if (pts.length < 3) continue;
    // 면 위에서 각도 순으로
    const cen = mul(pts.reduce((s, p) => add(s, p), [0, 0, 0] as V3), 1 / pts.length);
    const nrm = norm(cross(sub(pts[1]!, pts[0]!), sub(pts[2]!, pts[0]!)));
    const u = norm(sub(pts[0]!, cen));
    const w = cross(nrm, u);
    pts.sort((p, q) => Math.atan2(dot(sub(p, cen), w), dot(sub(p, cen), u)) - Math.atan2(dot(sub(q, cen), w), dot(sub(q, cen), u)));
    out.push(pts);
  }
  return out;
}

/** 화학식 줄이기: {Na:4, Cl:4} → {Na:1, Cl:1} — 정수비가 안 나오면 (섞인 자리) 가장 적은 원소 기준 비 */
export function reduceCounts(n: Record<string, number>): Record<string, number> {
  const vals = Object.values(n);
  const min = Math.min(...vals);
  for (let k = 1; k <= 12; k++) {
    if (vals.every((v) => Math.abs((v / min) * k - Math.round((v / min) * k)) < 0.02)) {
      const out: Record<string, number> = {};
      for (const [e, v] of Object.entries(n)) out[e] = Math.round((v / min) * k);
      return out;
    }
  }
  return n;
}
