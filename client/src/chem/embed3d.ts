import { implicitH, type EMol } from "./editor";

/**
 * 분자 3D 배치 (공-막대 모형용) — RDKit 웹판에는 3D 좌표가 없어서 직접 만든다.
 *   ① 2D 구조식 좌표에서 출발 (쐐기 = 앞(+z), 점선 쐐기 = 뒤(−z)), 수소를 붙인다
 *   ② 에너지를 줄이는 방향으로 원자를 옮긴다 (경사 하강):
 *        결합 길이 (공유 반지름 합, 이중 ×0.87·삼중 ×0.78, 벤젠 고리 1.40 Å)
 *        결합각 = 1-3 거리 (sp³ 109.5° · sp² 120° · sp 180°)
 *        sp² 평면 (이중결합·벤젠이 평평하게)
 *        키랄 중심의 부호 있는 부피 (쐐기로 정한 R/S가 뒤집히지 않게)
 *        떨어진 원자끼리 밀어내기 (고리가 의자형으로 접힌다)
 * 교과서 그림용 근사 — 분자 역학 계산이 아니다.
 */

export interface Atom3 {
  el: string;
  x: number;
  y: number;
  z: number;
  /** 무거운 원자 번호 (수소는 붙은 원자 번호) */
  heavy: number;
  isH: boolean;
}
export interface Bond3 {
  a: number;
  b: number;
  order: number;
}
export interface Mol3 {
  atoms: Atom3[];
  bonds: Bond3[];
}

const RCOV: Record<string, number> = { H: 0.31, C: 0.76, N: 0.71, O: 0.66, F: 0.57, P: 1.07, S: 1.05, Cl: 1.02, Br: 1.2, I: 1.39, B: 0.84, Si: 1.11, Se: 1.2, Na: 1.66, K: 2.03, Mg: 1.41, Ca: 1.76, Fe: 1.32, Cu: 1.32, Zn: 1.22, Pt: 1.36, Co: 1.26, Ni: 1.24, Al: 1.21, Li: 1.28 };
const rcov = (el: string) => RCOV[el] ?? 1.3;

/** 시드 고정 난수 (같은 분자는 늘 같은 모양) */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 10000) / 10000 - 0.5;
  };
}

export function embed3d(m: EMol, iterations = 700): Mol3 {
  // molblock y는 위(+), 3D 좌표는 화면처럼 y 아래(+) · z 앞(+) → y를 뒤집어야 쐐기의 손대칭(R/S)이 거울상이 되지 않는다
  const atoms: Atom3[] = m.atoms.map((a, i) => ({ el: a.el, x: a.x, y: -a.y, z: 0, heavy: i, isH: false }));
  const bonds: Bond3[] = m.bonds.map((b) => ({ a: b.a, b: b.b, order: b.order }));
  const nH = m.atoms.length;
  const rand = rng(m.atoms.length * 7919 + m.bonds.length * 104729);

  // 쐐기: 좁은 끝(a)이 입체 중심, 넓은 끝(b)을 앞·뒤로
  const zPush = new Map<number, number>();
  for (const b of m.bonds) if (b.stereo) zPush.set(b.b, (zPush.get(b.b) ?? 0) + (b.stereo === 1 ? 0.9 : -0.9));
  for (const [i, dz] of zPush) (atoms[i] as Atom3).z += dz;
  // 의자형으로 접히도록 살짝 지그재그
  for (let i = 0; i < nH; i++) (atoms[i] as Atom3).z += (i % 2 ? 0.18 : -0.18) + rand() * 0.05;

  // 수소 붙이기 — 이웃 반대쪽, 위아래로 번갈아 (쐐기가 있는 중심은 쐐기 반대쪽으로)
  const nbr = (i: number) => bonds.flatMap((b) => (b.a === i ? [b.b] : b.b === i ? [b.a] : []));
  for (let i = 0; i < nH; i++) {
    const h = implicitH(m, i);
    if (!h) continue;
    const c = atoms[i] as Atom3;
    const ns = nbr(i);
    let ax = 0;
    let ay = 0;
    for (const j of ns) {
      ax += c.x - (atoms[j] as Atom3).x;
      ay += c.y - (atoms[j] as Atom3).y;
    }
    const L = Math.hypot(ax, ay) || 1;
    if (!ns.length) {
      ax = 1;
      ay = 0;
    }
    const wedgeZ = ns.reduce((s, j) => s + (zPush.get(j) ?? 0), 0);
    const zSide = wedgeZ > 0 ? -1 : wedgeZ < 0 ? 1 : 0;
    for (let k = 0; k < h; k++) {
      const spread = h === 1 ? 0 : ((k / (h - 1)) - 0.5) * 2.2;
      const dx = ax / L;
      const dy = ay / L;
      const ux = dx * Math.cos(spread) - dy * Math.sin(spread);
      const uy = dx * Math.sin(spread) + dy * Math.cos(spread);
      const z = zSide !== 0 && h === 1 ? zSide * 0.8 : (k % 2 ? 0.7 : -0.7) + rand() * 0.1;
      atoms.push({ el: "H", x: c.x + ux * 1.0, y: c.y + uy * 1.0, z: c.z + z, heavy: i, isH: true });
      bonds.push({ a: i, b: atoms.length - 1, order: 1 });
    }
  }
  const n = atoms.length;
  const adj: number[][] = atoms.map(() => []);
  for (const b of bonds) {
    adj[b.a]?.push(b.b);
    adj[b.b]?.push(b.a);
  }

  // 혼성: 삼중결합·이중결합 둘 = sp, 이중결합 하나 = sp², 나머지 sp³ (O·N 옆에 sp²가 있으면 평면 아미드·페놀처럼 sp²)
  const hyb = atoms.map((_, i) => {
    const os = bonds.filter((b) => b.a === i || b.b === i).map((b) => b.order);
    if (os.includes(3) || os.filter((o) => o === 2).length >= 2) return 1;
    if (os.includes(2)) return 2;
    return 3;
  });
  // 벤젠 같은 방향족 6각 고리: 결합 길이 1.40
  const aromaticBond = new Set<number>();
  for (const [k, b] of bonds.entries()) {
    if (hyb[b.a] === 2 && hyb[b.b] === 2 && atoms[b.a]?.el === "C" && atoms[b.b]?.el === "C" && inSixRingOfSp2(b.a, b.b)) aromaticBond.add(k);
  }
  function inSixRingOfSp2(a: number, b: number): boolean {
    // a에서 b로 가는 다른 길이 정확히 5결합 (sp² 원자만)
    const walk = (cur: number, depth: number, seen: Set<number>): boolean => {
      if (depth === 5) return cur === b;
      for (const j of adj[cur] ?? []) {
        if (seen.has(j) || hyb[j] !== 2 || (depth === 0 && j === b)) continue;
        if (depth < 4 && j === b) continue;
        seen.add(j);
        if (walk(j, depth + 1, seen)) return true;
        seen.delete(j);
      }
      return false;
    };
    return walk(a, 0, new Set([a]));
  }

  // 제약 목록
  type Dist = [number, number, number, number]; // i, j, 목표 거리, 세기
  const dists: Dist[] = [];
  const bondLen = new Map<string, number>();
  const key = (i: number, j: number) => (i < j ? `${i},${j}` : `${j},${i}`);
  for (const [k, b] of bonds.entries()) {
    const A = atoms[b.a] as Atom3;
    const B = atoms[b.b] as Atom3;
    let L = rcov(A.el) + rcov(B.el);
    if (aromaticBond.has(k)) L = 1.4;
    else if (b.order === 2) L *= 0.87;
    else if (b.order === 3) L *= 0.78;
    bondLen.set(key(b.a, b.b), L);
    dists.push([b.a, b.b, L, 1]);
  }
  const ANG = [0, Math.PI, (2 * Math.PI) / 3, Math.acos(-1 / 3)];
  for (let c = 0; c < n; c++) {
    const ns = adj[c] ?? [];
    const ideal = ns.length >= 5 ? Math.PI / 2 : (ANG[hyb[c] ?? 3] as number);
    for (let p = 0; p < ns.length; p++) {
      for (let q = p + 1; q < ns.length; q++) {
        const i = ns[p] as number;
        const j = ns[q] as number;
        const a = bondLen.get(key(c, i)) ?? 1.5;
        const b = bondLen.get(key(c, j)) ?? 1.5;
        // 고리 3·4각은 각을 강요하지 않는다 (i–j가 직접 이어져 있으면 건너뜀)
        if (bondLen.has(key(i, j))) continue;
        // 일직선(sp)은 세게 — 약하면 휘어진다
        dists.push([i, j, Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(ideal)), hyb[c] === 1 ? 1 : 0.35]);
      }
    }
  }
  // sp² 평면: 이웃 셋과 중심이 한 평면 / 이중결합 양쪽 원자 4개도 한 평면 (E/Z 유지)
  const planar: Array<[number, number, number, number]> = [];
  for (let c = 0; c < n; c++) {
    const ns = adj[c] ?? [];
    if (hyb[c] === 2 && ns.length === 3) planar.push([c, ns[0] as number, ns[1] as number, ns[2] as number]);
  }
  for (const b of bonds) {
    if (b.order !== 2) continue;
    const xa = (adj[b.a] ?? []).filter((j) => j !== b.b);
    const xb = (adj[b.b] ?? []).filter((j) => j !== b.a);
    for (const p of xa) for (const q of xb) planar.push([b.a, b.b, p, q]);
  }
  // 키랄 중심: 무거운 원자에 이웃 4개 + 쐐기 → 처음 모양의 부피 부호를 지킨다
  const chiral: Array<[number, number, number, number, number]> = [];
  for (let c = 0; c < nH; c++) {
    const ns = adj[c] ?? [];
    if (ns.length !== 4 || !ns.some((j) => zPush.has(j))) continue;
    const s = Math.sign(volume(atoms, c, ns[0] as number, ns[1] as number, ns[2] as number));
    if (s) chiral.push([c, ns[0] as number, ns[1] as number, ns[2] as number, s]);
  }
  // 밀어내기 짝: 3결합 이상 떨어진 원자
  const hops = bfsHops(adj, n);
  const repel: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const h = hops[i]?.[j] ?? 99;
      if (h < 3) continue;
      const Ai = atoms[i] as Atom3;
      const Aj = atoms[j] as Atom3;
      const r = Ai.isH && Aj.isH ? 2.2 : Ai.isH || Aj.isH ? 2.5 : 2.9;
      repel.push([i, j, r]);
    }
  }

  // 경사 하강 (보폭을 점점 줄인다)
  const g = new Float64Array(n * 3);
  const P = new Float64Array(n * 3);
  atoms.forEach((a, i) => {
    P[i * 3] = a.x;
    P[i * 3 + 1] = a.y;
    P[i * 3 + 2] = a.z;
  });
  for (let it = 0; it < iterations; it++) {
    g.fill(0);
    for (const [i, j, d0, w] of dists) addDist(P, g, i, j, d0, w);
    for (const [i, j, r] of repel) {
      const dx = P[i * 3]! - P[j * 3]!;
      const dy = P[i * 3 + 1]! - P[j * 3 + 1]!;
      const dz = P[i * 3 + 2]! - P[j * 3 + 2]!;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      if (d >= r) continue;
      const f = (0.12 * (d - r)) / d;
      g[i * 3]! += f * dx;
      g[i * 3 + 1]! += f * dy;
      g[i * 3 + 2]! += f * dz;
      g[j * 3]! -= f * dx;
      g[j * 3 + 1]! -= f * dy;
      g[j * 3 + 2]! -= f * dz;
    }
    for (const [a, b, c, d] of planar) addVolume(P, g, a, b, c, d, 0, 0.5);
    for (const [c, a, b, d, s] of chiral) {
      const v = volP(P, c, a, b, d);
      // 부호가 맞고 충분히 크면 그대로, 아니면 목표 부피 쪽으로
      if (v * s < 1.2) addVolume(P, g, c, a, b, d, 1.6 * s, 0.6);
    }
    const step = 0.25 * (1 - it / iterations) + 0.02;
    for (let k = 0; k < n * 3; k++) P[k]! -= step * Math.max(-1, Math.min(1, g[k]!));
  }
  // sp 마무리: 거리 제약은 180° 근처에서 힘이 거의 없어서 살짝 휜다 → 끝 원자를 반대쪽 이웃의 연장선에 놓는다
  for (let c = 0; c < n; c++) {
    const ns = adj[c] ?? [];
    if (hyb[c] !== 1 || ns.length !== 2) continue;
    for (const [far, tip] of [[ns[0], ns[1]], [ns[1], ns[0]]] as Array<[number, number]>) {
      if ((adj[tip] ?? []).length !== 1) continue;
      const ux = P[c * 3]! - P[far * 3]!;
      const uy = P[c * 3 + 1]! - P[far * 3 + 1]!;
      const uz = P[c * 3 + 2]! - P[far * 3 + 2]!;
      const L = Math.hypot(ux, uy, uz) || 1;
      const d0 = bondLen.get(key(c, tip)) ?? 1.1;
      P[tip * 3] = P[c * 3]! + (ux / L) * d0;
      P[tip * 3 + 1] = P[c * 3 + 1]! + (uy / L) * d0;
      P[tip * 3 + 2] = P[c * 3 + 2]! + (uz / L) * d0;
    }
  }
  // 가운데로
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < n; i++) {
    cx += P[i * 3]!;
    cy += P[i * 3 + 1]!;
    cz += P[i * 3 + 2]!;
  }
  atoms.forEach((a, i) => {
    a.x = P[i * 3]! - cx / n;
    a.y = P[i * 3 + 1]! - cy / n;
    a.z = P[i * 3 + 2]! - cz / n;
  });
  return { atoms, bonds };
}

function addDist(P: Float64Array, g: Float64Array, i: number, j: number, d0: number, w: number): void {
  const dx = P[i * 3]! - P[j * 3]!;
  const dy = P[i * 3 + 1]! - P[j * 3 + 1]!;
  const dz = P[i * 3 + 2]! - P[j * 3 + 2]!;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
  const f = (w * (d - d0)) / d;
  g[i * 3]! += f * dx;
  g[i * 3 + 1]! += f * dy;
  g[i * 3 + 2]! += f * dz;
  g[j * 3]! -= f * dx;
  g[j * 3 + 1]! -= f * dy;
  g[j * 3 + 2]! -= f * dz;
}

/** (b−a)·((c−a)×(d−a)) */
function volP(P: Float64Array, a: number, b: number, c: number, d: number): number {
  const ax = P[a * 3]!;
  const ay = P[a * 3 + 1]!;
  const az = P[a * 3 + 2]!;
  const bx = P[b * 3]! - ax;
  const by = P[b * 3 + 1]! - ay;
  const bz = P[b * 3 + 2]! - az;
  const cx = P[c * 3]! - ax;
  const cy = P[c * 3 + 1]! - ay;
  const cz = P[c * 3 + 2]! - az;
  const dx = P[d * 3]! - ax;
  const dy = P[d * 3 + 1]! - ay;
  const dz = P[d * 3 + 2]! - az;
  return bx * (cy * dz - cz * dy) + by * (cz * dx - cx * dz) + bz * (cx * dy - cy * dx);
}
function volume(atoms: Atom3[], a: number, b: number, c: number, d: number): number {
  const P = new Float64Array(12);
  [a, b, c, d].forEach((i, k) => {
    const t = atoms[i] as Atom3;
    P[k * 3] = t.x;
    P[k * 3 + 1] = t.y;
    P[k * 3 + 2] = t.z;
  });
  return volP(P, 0, 1, 2, 3);
}
/** 부피를 target 쪽으로 — 기울기 dV/d(점) */
function addVolume(P: Float64Array, g: Float64Array, a: number, b: number, c: number, d: number, target: number, w: number): void {
  const v = volP(P, a, b, c, d);
  const f = w * (v - target);
  const at = (i: number) => [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!] as const;
  const A = at(a);
  const B = at(b);
  const C = at(c);
  const D = at(d);
  const sub = (u: readonly number[], v2: readonly number[]) => [u[0]! - v2[0]!, u[1]! - v2[1]!, u[2]! - v2[2]!];
  const cross = (u: number[], v2: number[]) => [u[1]! * v2[2]! - u[2]! * v2[1]!, u[2]! * v2[0]! - u[0]! * v2[2]!, u[0]! * v2[1]! - u[1]! * v2[0]!];
  const bA = sub(B, A);
  const cA = sub(C, A);
  const dA = sub(D, A);
  const gb = cross(cA, dA);
  const gc = cross(dA, bA);
  const gd = cross(bA, cA);
  const add = (i: number, v2: number[], s: number) => {
    g[i * 3]! += s * f * v2[0]!;
    g[i * 3 + 1]! += s * f * v2[1]!;
    g[i * 3 + 2]! += s * f * v2[2]!;
  };
  add(b, gb, 1);
  add(c, gc, 1);
  add(d, gd, 1);
  add(a, [gb[0]! + gc[0]! + gd[0]!, gb[1]! + gc[1]! + gd[1]!, gb[2]! + gc[2]! + gd[2]!], -1);
}

function bfsHops(adj: number[][], n: number): number[][] {
  return Array.from({ length: n }, (_, s) => {
    const d = new Array<number>(n).fill(99);
    d[s] = 0;
    const q = [s];
    while (q.length) {
      const c = q.shift() as number;
      if ((d[c] as number) >= 3) continue;
      for (const j of adj[c] ?? []) {
        if ((d[j] as number) > (d[c] as number) + 1) {
          d[j] = (d[c] as number) + 1;
          q.push(j);
        }
      }
    }
    return d;
  });
}
