import { add, cross, dist, mul, norm, sub, type V3 } from "./lattice";

/**
 * 고분자 사슬 3D — 주사슬을 결합 길이·결합각·비틀림각(NeRF 방법)으로 한 원자씩 이어 붙이고,
 * 곁원자(H·F·Cl·=O·페닐)는 사면체(109.5°)·평면(120°) 방향에 단다.
 *   전부 트랜스(지그재그) = 비틀림 180°, PTFE 13₆ 나선 ≈ 163.5° (Clark, Polymer 40, 4329 (1999)),
 *   PVDF α상 = TGTG̅ (180°, +60°, 180°, −60°), β상 = 전부 트랜스 (Lovinger, Science 220, 1115 (1983)).
 */

export interface ChainAtom {
  el: string;
  p: V3;
}
export interface Chain {
  atoms: ChainAtom[];
  bonds: Array<[number, number, number]>;
  /** 사슬 축 (처음 → 끝) */
  axis: V3;
}

/** 곁원자: 방향 "+"/"−" = 사면체 두 자리, "u" = 평면 바깥 (이중결합 O·N–H), "ph" = 페닐 고리 */
interface Sub {
  el: string;
  dir: "+" | "-" | "u" | "ph";
  l: number;
  order?: number;
}
interface Bb {
  el: string;
  /** 앞 원자와의 결합 길이, 앞 원자에서의 결합각, 비틀림각 (도) */
  l: number;
  ang: number;
  tor: number;
  subs?: Sub[];
  order?: number;
  /** 파라-페닐렌 고리의 시작/끝 (PET) — 고리 나머지 두 C는 대칭으로 채운다 */
  ring?: "start" | "end" | "mid";
}

const DEG = Math.PI / 180;

/** NeRF: A,B,C 다음 D (|CD| = l, ∠BCD = ang, 비틀림 ABCD = tor) */
function place(A: V3, B: V3, C: V3, l: number, ang: number, tor: number): V3 {
  const bc = norm(sub(C, B));
  const n = norm(cross(sub(B, A), bc));
  const m = cross(n, bc);
  const t = (180 - ang) * DEG;
  const d2: V3 = [l * Math.cos(t), l * Math.sin(t) * Math.cos(tor * DEG), l * Math.sin(t) * Math.sin(tor * DEG)];
  return add(C, add(add(mul(bc, d2[0]), mul(m, d2[1])), mul(n, d2[2])));
}

const CH2: Sub[] = [
  { el: "H", dir: "+", l: 1.09 },
  { el: "H", dir: "-", l: 1.09 },
];
const CF2: Sub[] = [
  { el: "F", dir: "+", l: 1.35 },
  { el: "F", dir: "-", l: 1.35 },
];
const cc = (subs: Sub[], tor = 180): Bb => ({ el: "C", l: 1.54, ang: 112, tor, subs });

export type PolymerId = "pe" | "pvc" | "ptfe" | "nylon66" | "pet" | "ps" | "pvdf";

/** 한 반복 단위의 주사슬 */
function unit(id: PolymerId, phase: "alpha" | "beta", k: number): Bb[] {
  switch (id) {
    case "pe":
      return [cc(CH2), cc(CH2)];
    case "ptfe":
      return [
        { ...cc(CF2, 163.5), ang: 116 },
        { ...cc(CF2, 163.5), ang: 116 },
      ];
    case "pvc":
      // 신디오택틱 모식도: Cl이 한 칸 걸러 번갈아 반대쪽
      return [cc(CH2), cc([{ el: k % 2 ? "Cl" : "H", dir: "+", l: k % 2 ? 1.78 : 1.09 }, { el: k % 2 ? "H" : "Cl", dir: "-", l: k % 2 ? 1.09 : 1.78 }])];
    case "ps": {
      // 어택틱: 페닐이 어느 쪽에 붙을지 정해진 의사 난수로
      const side = [1, 0, 0, 1, 0, 1, 1, 0, 1, 0][k % 10]!;
      return [cc(CH2), cc([{ el: "H", dir: side ? "-" : "+", l: 1.09 }, { el: "C", dir: "ph", l: 1.51 }])];
    }
    case "pvdf":
      if (phase === "beta") return [cc(CH2), cc(CF2)];
      return [cc(CH2, 180), cc(CF2, 60), cc(CH2, 180), cc(CF2, -60)];
    case "nylon66": {
      // –NH–(CH₂)₆–NH–CO–(CH₂)₄–CO–  (전부 트랜스, 아마이드 평면)
      const NH: Bb = { el: "N", l: 1.33, ang: 122, tor: 180, subs: [{ el: "H", dir: "u", l: 1.01 }] };
      const CO = (): Bb => ({ el: "C", l: 1.33, ang: 122, tor: 180, subs: [{ el: "O", dir: "u", l: 1.23, order: 2 }] });
      const c = (n: number, first = 1.47): Bb[] => Array.from({ length: n }, (_, i) => ({ ...cc(CH2), l: i === 0 ? first : 1.53 }));
      return [{ ...NH, l: 1.47 }, ...c(6), { ...NH }, { ...CO(), l: 1.33 }, ...c(4, 1.51), { ...CO(), l: 1.51 }];
    }
    case "pet": {
      // –O–CO–C₆H₄–CO–O–CH₂–CH₂–
      const O = (l: number): Bb => ({ el: "O", l, ang: 117, tor: 180 });
      const CO = (l: number, tor = 180, ang = 112): Bb => ({ el: "C", l, ang, tor, subs: [{ el: "O", dir: "u", l: 1.21, order: 2 }] });
      const ar = (ring: Bb["ring"], tor: number, l = 1.39, ang = 120): Bb => ({ el: "C", l, ang, tor, ring, subs: ring === "mid" ? [{ el: "H", dir: "u", l: 1.08 }] : undefined });
      return [O(1.45), CO(1.34), ar("start", 180, 1.49), ar("mid", 180), ar("mid", 180), ar("end", 0), CO(1.49, 180, 120), O(1.34), { ...cc(CH2), l: 1.45, ang: 109 }, { ...cc(CH2, 180), ang: 109 }];
    }
  }
}

/** 사슬 만들기 — units개 반복 단위 */
export function buildChain(id: PolymerId, units: number, phase: "alpha" | "beta" = "beta"): Chain {
  const bb: Bb[] = [];
  for (let k = 0; k < units; k++) bb.push(...unit(id, phase, k));
  // 처음 세 원자는 평면 지그재그로 놓는다
  const P: V3[] = [];
  P.push([0, 0, 0]);
  if (bb.length > 1) P.push([bb[1]!.l, 0, 0]);
  if (bb.length > 2) {
    const b2 = bb[2]!;
    P.push(add(P[1]!, [-b2.l * Math.cos(b2.ang * DEG), b2.l * Math.sin(b2.ang * DEG), 0]));
  }
  for (let i = 3; i < bb.length; i++) {
    const b = bb[i]!;
    P.push(place(P[i - 3]!, P[i - 2]!, P[i - 1]!, b.l, b.ang, b.tor));
  }
  const atoms: ChainAtom[] = bb.map((b, i) => ({ el: b.el, p: P[i]! }));
  const bonds: Array<[number, number, number]> = [];
  for (let i = 1; i < bb.length; i++) bonds.push([i - 1, i, 1]);
  // 곁원자
  const add1 = (el: string, p: V3, to: number, order = 1) => {
    atoms.push({ el, p });
    bonds.push([to, atoms.length - 1, order]);
    return atoms.length - 1;
  };
  const dirs = (i: number): { u: V3; w: V3 } => {
    const C = P[i]!;
    // 끝 원자는 없는 이웃을 두 칸 주기로 늘려 잡는다 (P[k+2] ≈ P[k] + 주기)
    const prev = P[i - 1] ?? sub(P[i + 1]!, sub(P[i + 2]!, P[i]!));
    const next = P[i + 1] ?? add(P[i - 1]!, sub(P[i]!, P[i - 2]!));
    const u = norm(add(norm(sub(C, prev)), norm(sub(C, next))));
    const w = norm(cross(sub(prev, C), sub(next, C)));
    return { u, w };
  };
  const ringStart: number[] = [];
  bb.forEach((b, i) => {
    const C = P[i]!;
    if (b.ring === "start") ringStart.push(i);
    if (b.ring === "end") {
      // 고리 중심에 대해 C2·C3을 뒤집으면 C6·C5
      const s = ringStart.pop();
      if (s !== undefined) {
        const cen = mul(add(P[s]!, C), 0.5);
        const c6 = add(cen, sub(cen, P[s + 2]!));
        const c5 = add(cen, sub(cen, P[s + 1]!));
        const i6 = add1("C", c6, s, 1);
        const i5 = add1("C", c5, i, 1);
        bonds.push([i6, i5, 2]);
        // 방향족 표시: 고리 안 결합 일부를 이중으로
        const pair = bonds.find((q) => q[0] === s && q[1] === s + 1);
        if (pair) pair[2] = 2;
        const mid = bonds.find((q) => q[0] === s + 2 && q[1] === s + 3);
        if (mid) mid[2] = 2;
        for (const [ci, from] of [
          [i6, c6],
          [i5, c5],
        ] as const)
          add1("H", add(from, mul(norm(sub(from, cen)), 1.08)), ci);
      }
    }
    if (!b.subs) return;
    const { u, w } = dirs(i);
    const t = 54.75 * DEG;
    for (const s of b.subs) {
      if (s.dir === "ph") {
        // 페닐: 붙는 방향 d, 고리 면은 d와 사슬 축에 수직인 방향으로 (이웃 고리와 덜 겹친다)
        const sgn = b.subs.some((q) => q.el === "H" && q.dir === "-") ? 1 : -1;
        const d = norm(add(mul(u, Math.cos(t)), mul(w, sgn * Math.sin(t))));
        const axis = norm(sub(P[Math.min(P.length - 1, i + 1)]!, P[Math.max(0, i - 1)]!));
        const side = norm(cross(d, axis));
        const ipso = add(C, mul(d, s.l));
        const cen = add(ipso, mul(d, 1.39));
        const ring: number[] = [];
        for (let r = 0; r < 6; r++) {
          const a = Math.PI + (r * Math.PI) / 3;
          const p = add(cen, add(mul(d, 1.39 * Math.cos(a)), mul(side, 1.39 * Math.sin(a))));
          atoms.push({ el: "C", p });
          ring.push(atoms.length - 1);
        }
        bonds.push([i, ring[0]!, 1]);
        for (let r = 0; r < 6; r++) bonds.push([ring[r]!, ring[(r + 1) % 6]!, r % 2 ? 1 : 2]);
        for (let r = 1; r < 6; r++) add1("H", add(atoms[ring[r]!]!.p, mul(norm(sub(atoms[ring[r]!]!.p, cen)), 1.08)), ring[r]!);
        continue;
      }
      const v = s.dir === "u" ? u : norm(add(mul(u, Math.cos(t)), mul(w, (s.dir === "+" ? 1 : -1) * Math.sin(t))));
      add1(s.el, add(C, mul(v, s.l)), i, s.order ?? 1);
    }
  });
  const axis = norm(sub(P[P.length - 1]!, P[0]!));
  return { atoms, bonds, axis };
}

/** 반복 단위 길이 (사슬 축 방향, Å) — 처음 단위와 다음 단위의 같은 원자 사이 */
export function repeatLength(id: PolymerId, phase: "alpha" | "beta" = "beta"): number {
  const n = unit(id, phase, 0).length;
  const ch = buildChain(id, 4, phase);
  return dist(ch.atoms[n]!.p, ch.atoms[2 * n]!.p);
}

/** 사슬의 C–F 쌍극자 합 (F에서 C로가 아닌, 물리 관례대로 −→+ : F(δ−) → C(δ+) 반대, 여기선 C→F 합의 크기만 쓴다) */
export function dipoleSum(ch: Chain): V3 {
  let s: V3 = [0, 0, 0];
  for (const [a, b] of ch.bonds) {
    const A = ch.atoms[a]!;
    const B = ch.atoms[b]!;
    if (A.el === "C" && B.el === "F") s = add(s, sub(B.p, A.p));
    if (A.el === "C" && B.el === "H") s = sub(s, mul(sub(B.p, A.p), 0.4));
  }
  return s;
}
