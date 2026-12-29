/**
 * 하디–바인베르크 평형과 유전적 부동 — 라이트–피셔(Wright–Fisher) 집단 모형.
 *   한 세대: 돌연변이 (A→a, 비율 u) → 이주 (비율 m, 이주자의 p = pm) → 자연 선택 → 부동 (2N개 대립유전자를 무작위로 뽑기).
 *   선택: 적응도 w_AA = 1, w_Aa = 1 − hs, w_aa = 1 − s  →  p' = (p²·w_AA + pq·w_Aa) / w̄.
 * 출처: Hardy, Science 28:49 (1908); Weinberg (1908); Wright, Genetics 16:97 (1931); Fisher (1930);
 *   Hartl & Clark, Principles of Population Genetics 4판 (2007) 2–3장 (부동, 이형접합도 H_t = H₀(1 − 1/2N)^t, 고정 확률 = p₀).
 */

export interface HwParams {
  /** 처음 A의 빈도 */
  p0: number;
  /** 집단 크기 (개체 수, 대립유전자 2N개) */
  N: number;
  gens: number;
  reps: number;
  /** 선택 계수 (aa에 불리) · 우성도 h */
  s: number;
  h: number;
  /** 돌연변이율 A→a (세대당) */
  u: number;
  /** 이주율 · 이주자 집단의 p */
  m: number;
  pm: number;
  /** none · bottleneck (세대 gens/3부터 5세대 동안 Nb) · founder (처음에 Nb 개체가 새 집단을 만든다) */
  event: "none" | "bottleneck" | "founder";
  Nb: number;
  seed: number;
}

/** 부동 없는 한 세대 (기대값) */
export function step(p: number, P: Pick<HwParams, "s" | "h" | "u" | "m" | "pm">): number {
  let x = p * (1 - P.u);
  x = (1 - P.m) * x + P.m * P.pm;
  const q = 1 - x;
  const wAa = 1 - P.h * P.s;
  const waa = 1 - P.s;
  const wbar = x * x + 2 * x * q * wAa + q * q * waa;
  if (wbar <= 0) return x;
  return (x * x + x * q * wAa) / wbar;
}

/** 하디–바인베르크 유전자형 빈도 (무작위 교배 한 번 뒤) */
export const hwGenotypes = (p: number): [number, number, number] => [p * p, 2 * p * (1 - p), (1 - p) * (1 - p)];

/** 아무 유전자형 빈도 (AA, Aa, aa) → 대립유전자 빈도 p */
export const alleleFreq = (AA: number, Aa: number) => AA + Aa / 2;

/** 씨앗 있는 난수 (mulberry32) */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 이항 분포 표본 — 작으면 하나씩 던지고, 크면 정규 근사 (np(1−p) > 40) */
function binom(n: number, p: number, r: () => number): number {
  if (p <= 0) return 0;
  if (p >= 1) return n;
  const v = n * p * (1 - p);
  if (v > 40) {
    // Box–Muller
    const z = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
    return Math.max(0, Math.min(n, Math.round(n * p + z * Math.sqrt(v))));
  }
  let k = 0;
  for (let i = 0; i < n; i++) if (r() < p) k++;
  return k;
}

export interface HwRun {
  /** 반복 집단마다 세대별 p (길이 gens+1) */
  lines: Float32Array[];
  /** 부동 없는 기대 곡선 */
  expect: Float32Array;
  /** 세대마다 그때의 집단 크기 */
  sizes: Int32Array;
}

/** 세대 g의 집단 크기 */
export function sizeAt(P: HwParams, g: number): number {
  if (P.event === "bottleneck") {
    const g0 = Math.round(P.gens / 3);
    if (g >= g0 && g < g0 + 5) return P.Nb;
  }
  return P.N;
}

export function simulate(P: HwParams): HwRun {
  const r = rng(P.seed);
  const G = Math.max(1, Math.round(P.gens));
  const sizes = new Int32Array(G + 1);
  for (let g = 0; g <= G; g++) sizes[g] = sizeAt(P, g);
  const expect = new Float32Array(G + 1);
  expect[0] = P.p0;
  for (let g = 1; g <= G; g++) expect[g] = step(expect[g - 1]!, P);
  const lines: Float32Array[] = [];
  for (let k = 0; k < P.reps; k++) {
    const L = new Float32Array(G + 1);
    // 창시자 효과: 원래 집단(p0)에서 Nb 개체(2Nb 대립유전자)만 떠나 새 집단을 만든다
    L[0] = P.event === "founder" ? binom(2 * P.Nb, P.p0, r) / (2 * P.Nb) : P.p0;
    for (let g = 1; g <= G; g++) {
      const n2 = 2 * sizes[g]!;
      L[g] = binom(n2, step(L[g - 1]!, P), r) / n2;
    }
    lines.push(L);
  }
  return { lines, expect, sizes };
}

/** 반복 집단들의 평균 이형접합도 2pq (세대 g) */
export const meanHet = (run: HwRun, g: number) => run.lines.reduce((s, L) => s + 2 * L[g]! * (1 - L[g]!), 0) / Math.max(1, run.lines.length);

/** 세대 g에서 A가 고정(1) · 사라짐(0) · 아직 섞임 개수 */
export function fates(run: HwRun, g: number): { fixed: number; lost: number; poly: number } {
  let fixed = 0;
  let lost = 0;
  for (const L of run.lines) {
    if (L[g]! >= 1) fixed++;
    else if (L[g]! <= 0) lost++;
  }
  return { fixed, lost, poly: run.lines.length - fixed - lost };
}
