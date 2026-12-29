import { rng } from "../kit";

/**
 * 점균류 (황색망사점균 Physarum polycephalum) 미로 풀기.
 *   실험: Nakagaki, Yamada & Tóth, "Maze-solving by an amoeboid organism", Nature 407:470 (2000) —
 *   미로를 가득 채운 점균의 두 곳에 먹이를 두면, 막다른 길의 관이 사라지고 먹이를 잇는 가장 짧은 관만 남는다.
 *   모형: Tero, Kobayashi & Nakagaki, "A mathematical model for adaptive transport network in path finding by true
 *   slime mold", J Theor Biol 244:553 (2007).
 *     관 (i,j)의 굵기(전도도) D, 길이 L. 먹이 한쪽에서 원형질이 I₀ 만큼 들어와 다른 쪽으로 나간다.
 *     각 마디의 압력 p는 키르히호프 법칙 Σ_j (D_ij/L_ij)(p_i − p_j) = b_i 로 정하고, 흐름 Q_ij = D_ij/L_ij (p_i − p_j).
 *     많이 흐르는 관은 굵어지고 안 흐르는 관은 가늘어진다: dD/dt = |Q| − D.
 *   먹이 두 곳은 번갈아 들어오고 나가는 쪽이 된다 (원형질이 오가는 셔틀 흐름).
 * 같은 만든이의 Slime Mold Lab (C:\dev\projects\slime-mold-lab)과 같은 주제를 미로 그래프 위의 흐름 모형으로 다시 썼다.
 */

export interface Maze {
  /** 미로 칸 수 */
  cw: number;
  ch: number;
  /** 칸 사이 벽: right[y*cw+x] = (x,y)와 (x+1,y) 사이 벽 있음, down[...] = (x,y)와 (x,y+1) 사이 */
  right: Uint8Array;
  down: Uint8Array;
}

/** 재귀 역추적 미로 + 벽 몇 개를 더 허물어 고리(다른 길)를 만든다 */
export function makeMaze(cw: number, ch: number, seed: number, loops = 0.12): Maze {
  const r = rng(seed);
  const right = new Uint8Array(cw * ch).fill(1);
  const down = new Uint8Array(cw * ch).fill(1);
  const seen = new Uint8Array(cw * ch);
  const stack: number[] = [0];
  seen[0] = 1;
  while (stack.length) {
    const c = stack[stack.length - 1]!;
    const x = c % cw;
    const y = Math.floor(c / cw);
    const nb: Array<[number, "r" | "l" | "d" | "u"]> = [];
    if (x + 1 < cw && !seen[c + 1]) nb.push([c + 1, "r"]);
    if (x > 0 && !seen[c - 1]) nb.push([c - 1, "l"]);
    if (y + 1 < ch && !seen[c + cw]) nb.push([c + cw, "d"]);
    if (y > 0 && !seen[c - cw]) nb.push([c - cw, "u"]);
    if (!nb.length) {
      stack.pop();
      continue;
    }
    const [n, d] = nb[Math.floor(r() * nb.length)]!;
    if (d === "r") right[c] = 0;
    else if (d === "l") right[n] = 0;
    else if (d === "d") down[c] = 0;
    else down[n] = 0;
    seen[n] = 1;
    stack.push(n);
  }
  // 고리 만들기
  for (let i = 0; i < cw * ch; i++) {
    const x = i % cw;
    const y = Math.floor(i / cw);
    if (x + 1 < cw && right[i] && r() < loops) right[i] = 0;
    if (y + 1 < ch && down[i] && r() < loops) down[i] = 0;
  }
  return { cw, ch, right, down };
}

/** 칸 a에서 b까지 가장 짧은 칸 경로 (너비 우선) — 없으면 [] */
export function mazePath(m: Maze, a: number, b: number): number[] {
  const prev = new Int32Array(m.cw * m.ch).fill(-1);
  prev[a] = a;
  const q = [a];
  for (let h = 0; h < q.length; h++) {
    const c = q[h]!;
    if (c === b) break;
    const x = c % m.cw;
    const y = Math.floor(c / m.cw);
    const go = (n: number) => {
      if (prev[n] === -1) {
        prev[n] = c;
        q.push(n);
      }
    };
    if (x + 1 < m.cw && !m.right[c]) go(c + 1);
    if (x > 0 && !m.right[c - 1]) go(c - 1);
    if (y + 1 < m.ch && !m.down[c]) go(c + m.cw);
    if (y > 0 && !m.down[c - m.cw]) go(c - m.cw);
  }
  if (prev[b] === -1) return [];
  const path = [b];
  while (path[path.length - 1] !== a) path.push(prev[path[path.length - 1]!]!);
  return path.reverse();
}

export interface Edge {
  a: number;
  b: number;
  /** 관 굵기 (전도도) */
  D: number;
  /** 마지막 흐름 (a→b 가 +) */
  Q: number;
}

/** 미로의 열린 통로 = 관. 처음엔 모두 같은 굵기 (점균이 미로를 가득 채운 상태) */
export function mazeEdges(m: Maze): Edge[] {
  const out: Edge[] = [];
  for (let c = 0; c < m.cw * m.ch; c++) {
    const x = c % m.cw;
    const y = Math.floor(c / m.cw);
    if (x + 1 < m.cw && !m.right[c]) out.push({ a: c, b: c + 1, D: 1, Q: 0 });
    if (y + 1 < m.ch && !m.down[c]) out.push({ a: c, b: c + m.cw, D: 1, Q: 0 });
  }
  return out;
}

/** 압력 풀기 (가우스 소거, 마디 수 ≤ 100) — sink 마디의 압력 0 */
export function pressures(n: number, edges: Edge[], src: number, sink: number, I0: number): Float64Array {
  const A = new Float64Array(n * n);
  const b = new Float64Array(n);
  for (const e of edges) {
    const g = e.D; // L = 1 (칸 하나)
    A[e.a * n + e.a] = A[e.a * n + e.a]! + g;
    A[e.b * n + e.b] = A[e.b * n + e.b]! + g;
    A[e.a * n + e.b] = A[e.a * n + e.b]! - g;
    A[e.b * n + e.a] = A[e.b * n + e.a]! - g;
  }
  b[src] = I0;
  b[sink] = -I0;
  // 바닥 마디 고정: sink 행을 p_sink = 0 으로
  for (let j = 0; j < n; j++) A[sink * n + j] = 0;
  A[sink * n + sink] = 1;
  b[sink] = 0;
  // 끊어진 마디(관이 다 사라짐)는 대각 0 → 1로 두어 압력 0
  for (let i = 0; i < n; i++) if (Math.abs(A[i * n + i]!) < 1e-14) A[i * n + i] = 1;
  // 부분 피벗 가우스 소거
  const p = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let piv = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(A[i * n + k]!) > Math.abs(A[piv * n + k]!)) piv = i;
    if (piv !== k) {
      for (let j = 0; j < n; j++) {
        const t = A[k * n + j]!;
        A[k * n + j] = A[piv * n + j]!;
        A[piv * n + j] = t;
      }
      const t = b[k]!;
      b[k] = b[piv]!;
      b[piv] = t;
    }
    const d = A[k * n + k]!;
    if (Math.abs(d) < 1e-14) continue;
    for (let i = k + 1; i < n; i++) {
      const f = A[i * n + k]! / d;
      if (f === 0) continue;
      for (let j = k; j < n; j++) A[i * n + j] = A[i * n + j]! - f * A[k * n + j]!;
      b[i] = b[i]! - f * b[k]!;
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i]!;
    for (let j = i + 1; j < n; j++) s -= A[i * n + j]! * p[j]!;
    const d = A[i * n + i]!;
    p[i] = Math.abs(d) < 1e-14 ? 0 : s / d;
  }
  return p;
}

/** 한 걸음: 흐름 계산 → 굵기 갱신. flip이면 먹이 역할을 바꾼다 (셔틀 흐름 — |Q|는 같다) */
export function stepTero(n: number, edges: Edge[], src: number, sink: number, dt = 0.1, I0 = 1, flip = false): void {
  const p = pressures(n, edges, flip ? sink : src, flip ? src : sink, I0);
  for (const e of edges) {
    e.Q = e.D * (p[e.a]! - p[e.b]!);
    e.D = Math.max(0, e.D + dt * (Math.abs(e.Q) - e.D));
  }
}
