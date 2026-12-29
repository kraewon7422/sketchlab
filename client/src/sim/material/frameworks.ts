import { add, cross, dist, mul, norm, sub, type V3 } from "./lattice";

/**
 * 골격 물질 모식도 — 위상(어떻게 이어지는가)과 연결 화학(어떤 고리·결합인가)은 실제와 같게,
 * 원자 자리는 결합 길이로 쌓아 올린 근삿값. 화면에 "모식도"라고 밝힌다.
 *   MOF-5: Zn₄O 덩이 + 테레프탈산(BDC), 단순 입방(pcu) 그물, 덩이 간격 a/2 = 12.92 Å (a = 25.83 Å)
 *          — Li, Eddaoudi, O'Keeffe & Yaghi, Nature 402, 276 (1999)
 *   ZIF-8: Zn(2-메틸이미다졸)₂, 소달라이트(sod) 위상, Zn···Zn ≈ 6.0 Å, 케이지 11.6 Å · 창 3.4 Å
 *          — Park et al., PNAS 103, 10186 (2006)
 *   COF-1: 보록신(B₃O₃) 고리 + 페닐렌, 벌집 층, a = 15.42 Å (엇갈림 적층)
 *   COF-5: HHTP(트라이페닐렌) + BDBA, 보론산 에스터(C₂O₂B) 고리, a = 29.7 Å, 기공 27 Å (겹침 적층)
 *          — Côté et al., Science 310, 1166 (2005)
 */

export interface FAtom {
  el: string;
  p: V3;
}
export interface Frame {
  atoms: FAtom[];
  bonds: Array<[number, number, number]>;
  /** 기공 (가운데·반지름 Å) */
  pore?: { c: V3; r: number };
  /** 반투명 면 (정이십면체 껍질 등) */
  faces?: Array<{ pts: V3[]; el: string }>;
}

class Builder {
  atoms: FAtom[] = [];
  bonds: Array<[number, number, number]> = [];
  at(el: string, p: V3): number {
    this.atoms.push({ el, p });
    return this.atoms.length - 1;
  }
  bond(a: number, b: number, o = 1) {
    this.bonds.push([a, b, o]);
  }
}

/** 고리 가운데 c, 축 e·n 평면에 육각형 (첫 꼭짓점은 −e 쪽) */
function hexRing(B: Builder, c: V3, e: V3, n: V3, r = 1.39, hydro: number[] = [1, 2, 4, 5]): number[] {
  const ids: number[] = [];
  for (let k = 0; k < 6; k++) {
    const a = Math.PI + (k * Math.PI) / 3;
    ids.push(B.at("C", add(c, add(mul(e, r * Math.cos(a)), mul(n, r * Math.sin(a))))));
  }
  for (let k = 0; k < 6; k++) B.bond(ids[k]!, ids[(k + 1) % 6]!, k % 2 ? 1 : 2);
  for (const k of hydro) {
    const p = B.atoms[ids[k]!]!.p;
    B.bond(ids[k]!, B.at("H", add(p, mul(norm(sub(p, c)), 1.08))));
  }
  return ids;
}

// ─────────────────────────────────────────── MOF-5

export function mof5(): Frame {
  const B = new Builder();
  const L = 12.92;
  const T: V3[] = [
    [1, 1, 1],
    [1, -1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
  ].map((v) => norm(v as V3));
  const nodes = new Map<string, { o: number; zn: number[]; c: V3 }>();
  for (const i of [0, 1])
    for (const j of [0, 1])
      for (const k of [0, 1]) {
        const c: V3 = [i * L, j * L, k * L];
        const s = (i + j + k) % 2 ? -1 : 1; // 이웃 덩이는 뒤집혀 있다 (Fm3̄m)
        const o = B.at("O", c);
        const zn = T.map((t) => {
          const z = B.at("Zn", add(c, mul(t, 1.94 * s)));
          B.bond(o, z);
          return z;
        });
        nodes.set(`${i}${j}${k}`, { o, zn, c });
      }
  // 모서리마다 BDC 하나
  for (const [a, b] of [
    ["000", "100"], ["010", "110"], ["001", "101"], ["011", "111"],
    ["000", "010"], ["100", "110"], ["001", "011"], ["101", "111"],
    ["000", "001"], ["100", "101"], ["010", "011"], ["110", "111"],
  ] as const) {
    const A = nodes.get(a)!;
    const Bn = nodes.get(b)!;
    const e = norm(sub(Bn.c, A.c));
    // A 쪽에서 이 모서리를 향한 Zn 두 개 → 카복실산 면 방향 q
    const pair = A.zn.filter((z) => {
      const d = sub(B.atoms[z]!.p, A.c);
      return d[0] * e[0] + d[1] * e[1] + d[2] * e[2] > 0;
    });
    const dz = sub(B.atoms[pair[0]!]!.p, B.atoms[pair[1]!]!.p);
    const q = norm(sub(dz, mul(e, dz[0] * e[0] + dz[1] * e[1] + dz[2] * e[2])));
    const mid = mul(add(A.c, Bn.c), 0.5);
    const ring = hexRing(B, mid, e, q);
    for (const [end, node, ipso] of [
      [-1, A, ring[0]!],
      [1, Bn, ring[3]!],
    ] as const) {
      const cC = add(mid, mul(e, end * (1.39 + 1.49)));
      const ci = B.at("C", cC);
      B.bond(ci, ipso);
      // 카복실산 O 두 개가 Zn 두 개에 하나씩
      const zs = node.zn.filter((z) => {
        const d = sub(B.atoms[z]!.p, node.c);
        return (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) * -end > 0;
      });
      for (const sgn of [1, -1]) {
        const op = add(cC, add(mul(e, -end * 0.6), mul(q, sgn * 1.11)));
        const oi = B.at("O", op);
        B.bond(ci, oi, sgn > 0 ? 2 : 1);
        // 가까운 Zn에
        const z = zs.reduce((best, zz) => (dist(B.atoms[zz]!.p, op) < dist(B.atoms[best]!.p, op) ? zz : best), zs[0]!);
        B.bond(oi, z);
      }
    }
  }
  return { atoms: B.atoms, bonds: B.bonds, pore: { c: [L / 2, L / 2, L / 2], r: 6.0 } };
}

// ─────────────────────────────────────────── ZIF-8 (소달라이트 케이지 하나)

export function zif8(): Frame {
  const B = new Builder();
  const s = 6.0 / Math.SQRT2;
  const verts: V3[] = [];
  const perms = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
  ];
  for (const pm of perms)
    for (const s1 of [1, -1])
      for (const s2 of [1, -1]) {
        const v = [0, s1 * 1, s2 * 2];
        const p: V3 = [v[pm[0]!]! * s, v[pm[1]!]! * s, v[pm[2]!]! * s];
        if (!verts.some((q) => dist(q, p) < 1e-6)) verts.push(p);
      }
  const zn = verts.map((p) => B.at("Zn", p));
  for (let i = 0; i < verts.length; i++)
    for (let j = i + 1; j < verts.length; j++) {
      if (Math.abs(dist(verts[i]!, verts[j]!) - 6.0) > 0.01) continue;
      const P = verts[i]!;
      const Q = verts[j]!;
      const e = norm(sub(Q, P));
      const M = mul(add(P, Q), 0.5);
      const o = norm(sub(M, mul(e, M[0] * e[0] + M[1] * e[1] + M[2] * e[2]))); // 가운데에서 바깥쪽
      // Zn–N 1.99 Å, N···N 2.2 Å → Zn–Im–Zn ≈ 145°
      const n1 = B.at("N", add(M, add(mul(e, -1.1), mul(o, 0.59))));
      const n3 = B.at("N", add(M, add(mul(e, 1.1), mul(o, 0.59))));
      const c2 = B.at("C", add(M, mul(o, 0.59 - 0.77)));
      const c4 = B.at("C", add(M, add(mul(e, 0.69), mul(o, 1.64))));
      const c5 = B.at("C", add(M, add(mul(e, -0.69), mul(o, 1.64))));
      const me = B.at("C", add(M, mul(o, 0.59 - 0.77 - 1.49)));
      B.bond(zn[i]!, n1);
      B.bond(zn[j]!, n3);
      B.bond(n1, c2, 2);
      B.bond(c2, n3);
      B.bond(n3, c4);
      B.bond(c4, c5, 2);
      B.bond(c5, n1);
      B.bond(c2, me);
    }
  return { atoms: B.atoms, bonds: B.bonds, pore: { c: [0, 0, 0], r: 5.8 } };
}

// ─────────────────────────────────────────── COF-1 · COF-5 (벌집 층)

interface Port {
  /** 이 자리에 붙을 원자들 */
  to: number[];
  pos: V3;
  d: V3;
}

const ang = (t: number): V3 => [Math.cos(t), Math.sin(t), 0];

/** COF-1 마디: 보록신 B₃O₃ (B–O 1.38 Å) — B가 곧 붙는 자리 */
function boroxine(B: Builder, c: V3, t0: number): Port[] {
  const ids: number[] = [];
  for (let k = 0; k < 6; k++) ids.push(B.at(k % 2 ? "O" : "B", add(c, mul(ang(t0 + (k * Math.PI) / 3), 1.38))));
  for (let k = 0; k < 6; k++) B.bond(ids[k]!, ids[(k + 1) % 6]!);
  return [0, 2, 4].map((k) => ({ to: [ids[k]!], pos: B.atoms[ids[k]!]!.p, d: ang(t0 + (k * Math.PI) / 3) }));
}

/** COF-5 마디: HHTP 트라이페닐렌 + 카테콜 O 여섯 개 — 붙는 자리는 B가 올 곳 (다이옥사보롤 오각 고리의 꼭짓점) */
function hhtp(B: Builder, c: V3, t0: number): Port[] {
  const s = 1.4;
  const center: number[] = [];
  for (let k = 0; k < 6; k++) center.push(B.at("C", add(c, mul(ang(t0 + Math.PI / 6 + (k * Math.PI) / 3), s))));
  for (let k = 0; k < 6; k++) B.bond(center[k]!, center[(k + 1) % 6]!, k % 2 ? 2 : 1);
  const ports: Port[] = [];
  for (let k = 0; k < 3; k++) {
    const t = t0 + (k * 2 * Math.PI) / 3;
    const d = ang(t);
    const ck = add(c, mul(d, s * Math.sqrt(3)));
    // 바깥 고리 꼭짓점: 중심 고리와 나누는 두 개(t±150°)는 이미 있다
    const shareA = center[(2 * k) % 6]!;
    const shareB = center[(2 * k + 5) % 6]!;
    const v = (a: number) => add(ck, mul(ang(t + a), s));
    const h1 = B.at("C", v(Math.PI / 2));
    const o1c = B.at("C", v(Math.PI / 6));
    const o2c = B.at("C", v(-Math.PI / 6));
    const h2 = B.at("C", v(-Math.PI / 2));
    // shareA는 t+30°, shareB는 t−30° 쪽 중심 꼭짓점 → 바깥 고리 t+150°, t−150°
    const near = (p: V3) => (dist(B.atoms[shareA]!.p, p) < dist(B.atoms[shareB]!.p, p) ? shareA : shareB);
    B.bond(near(B.atoms[h1]!.p), h1);
    B.bond(h1, o1c, 2);
    B.bond(o1c, o2c);
    B.bond(o2c, h2, 2);
    B.bond(h2, near(B.atoms[h2]!.p));
    for (const hc of [h1, h2]) {
      const p = B.atoms[hc]!.p;
      B.bond(hc, B.at("H", add(p, mul(norm(sub(p, ck)), 1.08))));
    }
    // 다이옥사보롤 정오각형 (변 1.40): 가운데 = 변 중점 + d·0.9635, 반지름 1.191
    const m = mul(add(B.atoms[o1c]!.p, B.atoms[o2c]!.p), 0.5);
    const pc = add(m, mul(d, 0.9635));
    const O1 = B.at("O", add(pc, mul(ang(t + (72 * Math.PI) / 180), 1.191)));
    const O2 = B.at("O", add(pc, mul(ang(t - (72 * Math.PI) / 180), 1.191)));
    B.bond(o1c, O1);
    B.bond(o2c, O2);
    ports.push({ to: [O1, O2], pos: add(pc, mul(d, 1.191)), d });
  }
  return ports;
}

/** 두 자리 사이 링커: (COF-5면 B 두 개) + 파라-페닐렌 */
function linker(B: Builder, a: Port, b: Port, withBoron: boolean) {
  const e = norm(sub(b.pos, a.pos));
  const n = cross([0, 0, 1], e);
  const ends = [a, b].map((p) => {
    if (!withBoron) return p.to[0]!;
    const bi = B.at("B", p.pos);
    for (const t of p.to) B.bond(t, bi);
    return bi;
  });
  const mid = mul(add(a.pos, b.pos), 0.5);
  const ring = hexRing(B, mid, e, n);
  B.bond(ends[0]!, ring[0]!);
  B.bond(ends[1]!, ring[3]!);
}

/**
 * 벌집 층 조각 — 기공 하나를 가운데 두고 둘레 마디를 reach(마디 간격의 배수) 안에서.
 * layers > 1이면 층을 쌓는다 (COF-5 겹침 3.46 Å, COF-1 엇갈림 3.33 Å).
 */
export function cof(kind: "cof1" | "cof5", reach = 2.7, layers = 1): Frame & { D: number; a: number } {
  const B = new Builder();
  const portR = kind === "cof1" ? 1.38 : 3.64 + 0.9635 + 1.191;
  const D = 2 * portR + 2 * 1.55 + 2.78; // 마디 사이 거리
  const a = D * Math.sqrt(3);
  const a1: V3 = [1.5 * D, (Math.sqrt(3) / 2) * D, 0];
  const a2: V3 = [1.5 * D, (-Math.sqrt(3) / 2) * D, 0];
  // 기공 가운데 (원점에 두려고 마디를 옮긴다): A 마디 하나와 이웃 B로 만든 육각형의 중심
  const shift: V3 = [D, 0, 0];
  const gap = kind === "cof1" ? 3.33 : 3.46;
  for (let L = 0; L < layers; L++) {
    // COF-1은 엇갈림(AB) 적층 — 둘째 층을 마디 간격만큼 옮긴다
    const off: V3 = kind === "cof1" && L % 2 ? [D, 0, L * gap] : [0, 0, L * gap];
    const nodes: Array<{ p: V3; ports: Port[]; type: 0 | 1 }> = [];
    for (let i = -5; i <= 5; i++)
      for (let j = -5; j <= 5; j++)
        for (const type of [0, 1] as const) {
          const base = add(add(mul(a1, i), mul(a2, j)), type ? ([D, 0, 0] as V3) : [0, 0, 0]);
          const p = add(add(base, shift), off);
          const rel = sub(p, off);
          if (Math.hypot(rel[0], rel[1]) > reach * D + 1e-6) continue;
          const t0 = type ? Math.PI : 0;
          const ports = kind === "cof1" ? boroxine(B, p, t0) : hhtp(B, p, t0);
          nodes.push({ p, ports, type });
        }
    for (const A of nodes) {
      if (A.type !== 0) continue;
      for (const pa of A.ports) {
        const target = add(A.p, mul(pa.d, D));
        const Bn = nodes.find((n) => n.type === 1 && dist(n.p, target) < 0.01);
        if (!Bn) continue;
        const pb = Bn.ports.find((q) => q.d[0] * pa.d[0] + q.d[1] * pa.d[1] < -0.99);
        if (pb) linker(B, pa, pb, kind === "cof5");
      }
    }
  }
  // 겹침 적층 기공 지름: COF-5 27 Å, COF-1 은 엇갈려 막혀서 ≈ 7 Å (Côté 2005)
  return { atoms: B.atoms, bonds: B.bonds, pore: { c: [0, 0, 0], r: kind === "cof5" ? 13.5 : 3.5 }, D, a };
}

// ─────────────────────────────────────────── 정이십면체 클러스터

const PHI = (1 + Math.sqrt(5)) / 2;

export function icosaVerts(r: number): V3[] {
  const out: V3[] = [];
  for (const a of [1, -1])
    for (const b of [1, -1]) {
      out.push([0, a, b * PHI], [a, b * PHI, 0], [b * PHI, 0, a]);
    }
  return out.map((v) => mul(norm(v), r));
}

/** 정이십면체 면 20개 (꼭짓점 번호) */
export function icosaFaces(v: V3[]): Array<[number, number, number]> {
  const e = Math.min(...v.slice(1).map((p) => dist(p, v[0]!)));
  const f: Array<[number, number, number]> = [];
  for (let i = 0; i < 12; i++)
    for (let j = i + 1; j < 12; j++)
      for (let k = j + 1; k < 12; k++)
        if ([dist(v[i]!, v[j]!), dist(v[j]!, v[k]!), dist(v[i]!, v[k]!)].every((d) => Math.abs(d - e) < 1e-6)) f.push([i, j, k]);
  return f;
}

/**
 * 매케이 정이십면체 클러스터 (α-AlMnSi 근사 결정의 54원자 덩이) 모식도 —
 * 안쪽 Al 12개(정이십면체, r ≈ 2.6 Å) · Mn 12개(정이십면체, r ≈ 4.7 Å) · Al 30개(정십이·이십면체 꼭짓점, r ≈ 4.9 Å)
 * (Elser & Henley, PRL 55, 2883 (1985); Cooper & Robinson, Acta Cryst. 20, 614 (1966))
 */
export function mackay(): Frame {
  const B = new Builder();
  const inner = icosaVerts(2.6);
  const mid = icosaVerts(4.7);
  const ii = inner.map((p) => B.at("Al", p));
  const mi = mid.map((p) => B.at("Mn", p));
  // 바깥 30개 = 정이십면체 모서리 중점 방향
  const e0 = Math.min(...inner.slice(1).map((p) => dist(p, inner[0]!)));
  const outer: V3[] = [];
  for (let i = 0; i < 12; i++)
    for (let j = i + 1; j < 12; j++) if (Math.abs(dist(inner[i]!, inner[j]!) - e0) < 1e-6) outer.push(mul(norm(add(inner[i]!, inner[j]!)), 4.9));
  const oi = outer.map((p) => B.at("Al", p));
  const fIn = icosaFaces(inner);
  const fMid = icosaFaces(mid);
  for (const [a, b, c] of fIn) {
    for (const [x, y] of [
      [a, b],
      [b, c],
      [a, c],
    ] as const)
      if (x < y) B.bond(ii[x]!, ii[y]!);
  }
  for (let k = 0; k < 12; k++) B.bond(ii[k]!, mi[k]!);
  // 바깥 Al은 가까운 Mn 둘과
  oi.forEach((o, k) => {
    const p = outer[k]!;
    mid
      .map((q, j) => ({ j, d: dist(p, q) }))
      .sort((x, y) => x.d - y.d)
      .slice(0, 2)
      .forEach(({ j }) => B.bond(o, mi[j]!));
  });
  // 겹치는 결합 지우기
  const seen = new Set<string>();
  B.bonds = B.bonds.filter(([a, b]) => {
    const k = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const faces = [...fIn.map((f) => ({ pts: f.map((i) => inner[i]!), el: "Al" })), ...fMid.map((f) => ({ pts: f.map((i) => mid[i]!), el: "Mn" }))];
  return { atoms: B.atoms, bonds: B.bonds, faces };
}
