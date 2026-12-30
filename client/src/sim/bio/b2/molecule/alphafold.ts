import { rng } from "../kit";
import type { V3 } from "../three";
import { hydropathy, superpose } from "./protein";

/**
 * AlphaFold 설명 상자의 순수 계산 (React 없음).
 *   거리 지도 · Cα만으로 2차 구조 어림 · 예시 MSA 만들기(공진화를 일부러 넣는다) · 상호 정보량(APC) ·
 *   거리 맞추기 접기(SGD 응력 최소화 + 손대칭 항) · 서열 정렬(니들먼–분쉬).
 * 좌표 단위는 Å.
 */

export const AA = "ACDEFGHIKLMNPQRSTVWY";
const AA3: Record<string, string> = { A: "Ala", C: "Cys", D: "Asp", E: "Glu", F: "Phe", G: "Gly", H: "His", I: "Ile", K: "Lys", L: "Leu", M: "Met", N: "Asn", P: "Pro", Q: "Gln", R: "Arg", S: "Ser", T: "Thr", V: "Val", W: "Trp", Y: "Tyr" };
export const aa3 = (c: string) => AA3[c] ?? c;

/** 아미노산 성질 (hydroColor와 같은 나눔): 0 소수성 · 1 중간 · 2 극성 · 3 음전하 · 4 양전하 */
export function aaClass(c: string): 0 | 1 | 2 | 3 | 4 {
  if ("DE".includes(c)) return 3;
  if ("KRH".includes(c)) return 4;
  const v = hydropathy(c);
  if (v >= 1.5) return 0;
  if (v > -1) return 1;
  return 2;
}

// ─────────────────────────────── 거리 지도

/** N×N Cα–Cα 거리 (대칭, 대각 0) */
export function distMatrix(p: readonly V3[]): Float64Array {
  const n = p.length;
  const D = new Float64Array(n * n);
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const d = Math.hypot(p[i]![0] - p[j]![0], p[i]![1] - p[j]![1], p[i]![2] - p[j]![2]);
      D[i * n + j] = d;
      D[j * n + i] = d;
    }
  return D;
}

/** 접촉 = Cα < cut Å, 서열로 minSep 이상 떨어진 쌍 */
export function contacts(D: Float64Array, n: number, cut = 8, minSep = 6): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) for (let j = i + minSep; j < n; j++) if (D[i * n + j]! < cut) out.push([i, j]);
  return out;
}

/** 서열 거리 minSep 이상 쌍 가운데 접촉 비율 (아무렇게나 골랐을 때 맞을 확률) */
export function contactFraction(D: Float64Array, n: number, cut = 8, minSep = 6): number {
  let c = 0;
  let t = 0;
  for (let i = 0; i < n; i++)
    for (let j = i + minSep; j < n; j++) {
      t++;
      if (D[i * n + j]! < cut) c++;
    }
  return t ? c / t : 0;
}

const signedVolume = (p: readonly V3[], i: number) => {
  const a = p[i]!;
  const b = p[i + 1]!;
  const c = p[i + 2]!;
  const d = p[i + 3]!;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  return u[0]! * (v[1]! * w[2]! - v[2]! * w[1]!) + u[1]! * (v[2]! * w[0]! - v[0]! * w[2]!) + u[2]! * (v[0]! * w[1]! - v[1]! * w[0]!);
};

/**
 * Cα 좌표만으로 2차 구조 어림 (H 나선 · E 병풍 · - 나머지).
 * 나선: i→i+3 ≈ 5 Å, i→i+4 ≈ 6.2 Å, 오른손 감김. 병풍: 펴진 사슬(i−1↔i+1 ≥ 6.2 Å) + 옆 가닥 Cα가 5.5 Å 안.
 */
export function assignSS(p: readonly V3[]): string {
  const n = p.length;
  const s: string[] = new Array<string>(n).fill("-");
  const d = (i: number, j: number) => Math.hypot(p[i]![0] - p[j]![0], p[i]![1] - p[j]![1], p[i]![2] - p[j]![2]);
  const hx = (i: number) => {
    if (i < 0 || i + 4 >= n) return false;
    const d3 = d(i, i + 3);
    const d4 = d(i, i + 4);
    return d3 > 4.2 && d3 < 5.9 && d4 > 5.2 && d4 < 7.0 && signedVolume(p, i) > 0;
  };
  // 연달아 세 번 맞아야 나선 (병풍 사이 머리핀 고리 하나는 나선이 아니다)
  for (let i = 0; i + 6 < n; i++) if (hx(i) && hx(i + 1) && hx(i + 2)) for (let k = i; k <= i + 6; k++) s[k] = "H";
  const ext = (i: number) => i > 0 && i < n - 1 && d(i - 1, i + 1) >= 6.2;
  for (let i = 1; i < n - 1; i++) {
    if (s[i] === "H" || !ext(i)) continue;
    for (let j = 1; j < n - 1; j++) {
      if (Math.abs(i - j) < 3 || s[j] === "H" || !ext(j)) continue;
      if (d(i, j) < 5.5) {
        s[i] = "E";
        break;
      }
    }
  }
  // 외톨이 E 지우기
  for (let i = 0; i < n; i++) if (s[i] === "E" && s[i - 1] !== "E" && s[i + 1] !== "E") s[i] = "-";
  return s.join("");
}

// ─────────────────────────────── 예시 MSA (실제 자료 아님)

export interface Msa {
  /** 0번 = 원래 서열 (사람 단백질) */
  seqs: string[];
  /** 일부러 함께 바뀌게 묶은 쌍 (실제 접촉에서 골랐다) */
  coupled: Array<[number, number]>;
}

/**
 * "친척 서열" rows개를 지어낸다 — 진짜 정렬이 아니라 원리 설명용.
 *   자리마다 보존 정도가 다르게 홀로 돌연변이하고, 3D에서 맞닿은 쌍(Cα < 8 Å, |i−j| ≥ 6) 일부는
 *   보상 돌연변이처럼 두 자리가 함께 바뀐다 (한쪽이 바뀌면 짝도 바뀌어야 접촉이 유지된다).
 */
export function simulateMsa(seq: string, D: Float64Array, rows: number, seed: number): Msa {
  const n = seq.length;
  const r = rng(seed * 2654435761 + 17);
  const pick = () => AA[Math.floor(r() * 20)]!;
  // 맞닿은 쌍 중 일부를 묶는다 — 한 잔기는 최대 2쌍
  const cs = contacts(D, n);
  for (let k = cs.length - 1; k > 0; k--) {
    const m = Math.floor(r() * (k + 1));
    [cs[k], cs[m]] = [cs[m]!, cs[k]!];
  }
  const used = new Uint8Array(n);
  const coupled: Array<[number, number]> = [];
  for (const [i, j] of cs) {
    if (used[i]! >= 2 || used[j]! >= 2) continue;
    if (r() < 0.45) continue;
    used[i]!++;
    used[j]!++;
    coupled.push([i, j]);
  }
  // 쌍마다 다른 상태 2개: 서로 자리 바꾸기 + 아무 쌍 하나
  const alt = coupled.map(([i, j]) => {
    const a = seq[i]!;
    const b = seq[j]!;
    const swap: [string, string] = a !== b ? [b, a] : [pick(), pick()];
    return [swap, [pick(), pick()] as [string, string]];
  });
  const flipP = coupled.map(() => 0.18 + 0.27 * r());
  const rate = Array.from({ length: n }, (_, i) => (used[i] ? 0.03 : 0.02 + 0.3 * r() * r()));
  const seqs = [seq];
  for (let k = 1; k < rows; k++) {
    const s = seq.split("");
    for (let i = 0; i < n; i++) if (r() < rate[i]!) s[i] = pick();
    for (let c = 0; c < coupled.length; c++) {
      if (r() >= flipP[c]!) continue;
      const [i, j] = coupled[c]!;
      const st = alt[c]![r() < 0.6 ? 0 : 1]!;
      s[i] = st[0];
      s[j] = st[1];
    }
    seqs.push(s.join(""));
  }
  return { seqs, coupled };
}

/**
 * 공진화 점수 — 열 쌍의 상호 정보량(MI)에서 APC(평균 곱 보정, Dunn 2008)를 뺀 값. 대칭 N×N, 대각 0.
 */
export function covariation(seqs: readonly string[]): Float64Array {
  const m = seqs.length;
  const n = seqs[0]?.length ?? 0;
  const col: Uint8Array[] = [];
  for (let i = 0; i < n; i++) {
    const c = new Uint8Array(m);
    for (let k = 0; k < m; k++) {
      const x = AA.indexOf(seqs[k]![i]!);
      c[k] = x < 0 ? 20 : x;
    }
    col.push(c);
  }
  const P = new Float64Array(n * 21);
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) P[i * 21 + col[i]![k]!]! += 1 / m;
  const MI = new Float64Array(n * n);
  const joint = new Float64Array(21 * 21);
  const touched: number[] = [];
  for (let i = 0; i < n; i++) {
    const ci = col[i]!;
    for (let j = i + 1; j < n; j++) {
      const cj = col[j]!;
      touched.length = 0;
      for (let k = 0; k < m; k++) {
        const t = ci[k]! * 21 + cj[k]!;
        if (joint[t] === 0) touched.push(t);
        joint[t]! += 1 / m;
      }
      let s = 0;
      for (const t of touched) {
        const pab = joint[t]!;
        const a = (t / 21) | 0;
        const b = t % 21;
        s += pab * Math.log(pab / (P[i * 21 + a]! * P[j * 21 + b]!));
        joint[t] = 0;
      }
      MI[i * n + j] = s;
      MI[j * n + i] = s;
    }
  }
  // APC
  const mean = new Float64Array(n);
  let all = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < n; j++) if (j !== i) s += MI[i * n + j]!;
    mean[i] = s / Math.max(1, n - 1);
    all += s;
  }
  all /= Math.max(1, n * (n - 1));
  const C = new Float64Array(n * n);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) if (i !== j) C[i * n + j] = MI[i * n + j]! - (all > 0 ? (mean[i]! * mean[j]!) / all : 0);
  return C;
}

export interface Pair {
  i: number;
  j: number;
  s: number;
}

/** 점수 높은 쌍 k개 (|i−j| ≥ minSep) */
export function topPairs(C: Float64Array, n: number, k: number, minSep = 6): Pair[] {
  const all: Pair[] = [];
  for (let i = 0; i < n; i++) for (let j = i + minSep; j < n; j++) all.push({ i, j, s: C[i * n + j]! });
  all.sort((a, b) => b.s - a.s);
  return all.slice(0, k);
}

/** 예측 쌍 중 실제 접촉(Cα < cut) 비율 */
export function precision(pairs: readonly Pair[], D: Float64Array, n: number, cut = 8): number {
  if (!pairs.length) return 0;
  return pairs.filter((p) => D[p.i * n + p.j]! < cut).length / pairs.length;
}

/** 열 i와 가장 크게 함께 변하는 열 (|i−j| ≥ minSep) */
export function bestPartner(C: Float64Array, n: number, i: number, minSep = 6): Pair {
  let best = { i, j: i, s: -Infinity };
  for (let j = 0; j < n; j++) {
    if (Math.abs(i - j) < minSep) continue;
    const s = C[i * n + j]!;
    if (s > best.s) best = { i, j, s };
  }
  return best;
}

/** 그림용 눈금: 상위 q 분위 값 (양수만) */
export function quantile(C: Float64Array, q: number): number {
  const v: number[] = [];
  for (let k = 0; k < C.length; k++) if (C[k]! > 0) v.push(C[k]!);
  if (!v.length) return 1;
  v.sort((a, b) => a - b);
  return v[Math.min(v.length - 1, Math.floor(q * v.length))]!;
}

// ─────────────────────────────── 거리 맞추기 접기

/** 재활용 회차별 목표 거리 잡음 (Å) — 회차가 갈수록 거리 지도가 또렷해진다 */
export const RECYCLE_NOISE = [5.0, 2.0, 0.5] as const;
export const SWEEPS_PER_PASS = 70;

export interface Fold {
  n: number;
  /** 지금 좌표 [x0,y0,z0, x1,…] */
  x: Float64Array;
  pi: Int32Array;
  pj: Int32Array;
  /** 참 목표 거리 (AF 모델) */
  D0: Float64Array;
  /** 이번 회차 목표 (잡음 섞임) */
  Dn: Float64Array;
  /** 연속 Cα 4개의 부호 있는 부피 (AF 모델) — 손대칭 */
  V0: Float64Array;
  /** 0,1,2 = 재활용 1·2·3 회차, 3 = 끝 */
  pass: number;
  sweep: number;
  seed: number;
}

/** 무작위로 늘어진 사슬에서 시작 (이웃 3.8 Å) */
export function makeFold(target: readonly V3[], seed: number): Fold {
  const n = target.length;
  const r = rng(seed * 7919 + 3);
  const x = new Float64Array(n * 3);
  let dir = [1, 0, 0];
  for (let i = 1; i < n; i++) {
    const g = [r() - 0.5, r() - 0.5, r() - 0.5];
    const d = [dir[0]! * 0.8 + g[0]!, dir[1]! * 0.8 + g[1]!, dir[2]! * 0.8 + g[2]!];
    const l = Math.hypot(d[0]!, d[1]!, d[2]!) || 1;
    dir = d.map((v) => v / l);
    for (let k = 0; k < 3; k++) x[i * 3 + k] = x[(i - 1) * 3 + k]! + dir[k]! * 3.8;
  }
  center(x);
  const np = (n * (n - 1)) / 2;
  const pi = new Int32Array(np);
  const pj = new Int32Array(np);
  let c = 0;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      pi[c] = i;
      pj[c] = j;
      c++;
    }
  // 섞은 순서 (SGD — 한 번 섞어 두고 앞뒤로 번갈아 돈다)
  for (let k = np - 1; k > 0; k--) {
    const m = Math.floor(r() * (k + 1));
    const a = pi[k]!;
    const b = pj[k]!;
    pi[k] = pi[m]!;
    pj[k] = pj[m]!;
    pi[m] = a;
    pj[m] = b;
  }
  const D0 = new Float64Array(np);
  for (let k = 0; k < np; k++) {
    const a = target[pi[k]!]!;
    const b = target[pj[k]!]!;
    D0[k] = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  }
  const V0 = new Float64Array(Math.max(0, n - 3));
  for (let i = 0; i + 3 < n; i++) V0[i] = signedVolume(target, i);
  const f: Fold = { n, x, pi, pj, D0, Dn: new Float64Array(np), V0, pass: 0, sweep: 0, seed };
  noisyTargets(f);
  return f;
}

function center(x: Float64Array): void {
  const n = x.length / 3;
  const c = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k]! += x[i * 3 + k]! / n;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) x[i * 3 + k]! -= c[k]!;
}

/** 정규 난수 (박스–뮬러) */
function gauss(r: () => number): number {
  return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
}

function noisyTargets(f: Fold): void {
  const r = rng(f.seed * 104729 + f.pass * 31 + 5);
  const s = RECYCLE_NOISE[Math.min(f.pass, 2)]!;
  for (let k = 0; k < f.D0.length; k++) {
    const sep = Math.abs(f.pi[k]! - f.pj[k]!);
    const d = f.D0[k]!;
    f.Dn[k] = sep <= 2 ? d : Math.max(3.8, d + s * gauss(r));
  }
}

/** 이 회차의 학습률 (SGD 응력, Zheng et al. 2018 — 지수적으로 줄인다). 1회차는 크게, 재활용 회차는 다듬기만 */
function eta(f: Fold): number {
  const hi = f.pass === 0 ? 2500 : 40;
  const lo = 0.15;
  const t = f.sweep / Math.max(1, SWEEPS_PER_PASS - 1);
  return hi * Math.pow(lo / hi, t);
}

function sweepOnce(f: Fold): void {
  const { x, pi, pj, Dn } = f;
  const e = eta(f);
  const np = pi.length;
  const fwd = f.sweep % 2 === 0;
  for (let q = 0; q < np; q++) {
    const k = fwd ? q : np - 1 - q;
    const i = pi[k]! * 3;
    const j = pj[k]! * 3;
    const D = Dn[k]!;
    const dx = x[i]! - x[j]!;
    const dy = x[i + 1]! - x[j + 1]!;
    const dz = x[i + 2]! - x[j + 2]!;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    let mu = e / (D * D);
    if (mu > 1) mu = 1;
    const m = (mu * (d - D)) / (2 * d);
    x[i]! -= m * dx;
    x[i + 1]! -= m * dy;
    x[i + 2]! -= m * dz;
    x[j]! += m * dx;
    x[j + 1]! += m * dy;
    x[j + 2]! += m * dz;
  }
}

/** 손대칭 항: 연속 Cα 4개 부호 있는 부피를 목표 쪽으로 (뉴턴 투영 반 걸음) */
function chirality(f: Fold, k: number): void {
  const { x, V0 } = f;
  for (let i = 0; i < V0.length; i++) {
    const a = i * 3;
    const u = [x[a + 3]! - x[a]!, x[a + 4]! - x[a + 1]!, x[a + 5]! - x[a + 2]!];
    const v = [x[a + 6]! - x[a]!, x[a + 7]! - x[a + 1]!, x[a + 8]! - x[a + 2]!];
    const w = [x[a + 9]! - x[a]!, x[a + 10]! - x[a + 1]!, x[a + 11]! - x[a + 2]!];
    const g1 = [v[1]! * w[2]! - v[2]! * w[1]!, v[2]! * w[0]! - v[0]! * w[2]!, v[0]! * w[1]! - v[1]! * w[0]!];
    const g2 = [w[1]! * u[2]! - w[2]! * u[1]!, w[2]! * u[0]! - w[0]! * u[2]!, w[0]! * u[1]! - w[1]! * u[0]!];
    const g3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const V = u[0]! * g1[0]! + u[1]! * g1[1]! + u[2]! * g1[2]!;
    const g0 = [-(g1[0]! + g2[0]! + g3[0]!), -(g1[1]! + g2[1]! + g3[1]!), -(g1[2]! + g2[2]! + g3[2]!)];
    const gg = [g0, g1, g2, g3];
    let n2 = 0;
    for (const g of gg) n2 += g[0]! * g[0]! + g[1]! * g[1]! + g[2]! * g[2]!;
    if (n2 < 1e-9) continue;
    const s = (k * (V - V0[i]!)) / n2;
    for (let q = 0; q < 4; q++) for (let c = 0; c < 3; c++) x[a + q * 3 + c]! -= s * gg[q]![c]!;
  }
}

/** 손대칭이 목표와 맞는 4잔기 묶음의 비율 (0.5 아래면 거울상 쪽) */
export function handedness(f: Fold): number {
  const p = foldCoords(f);
  let ok = 0;
  let t = 0;
  for (let i = 0; i < f.V0.length; i++) {
    if (Math.abs(f.V0[i]!) < 2) continue;
    t++;
    if (Math.sign(signedVolume(p, i)) === Math.sign(f.V0[i]!)) ok++;
  }
  return t ? ok / t : 1;
}

/** 거울에 비추기 (x → −x) — 거리는 그대로라 거리 항은 변하지 않는다 */
function mirror(f: Fold): void {
  for (let i = 0; i < f.n; i++) f.x[i * 3] = -f.x[i * 3]!;
}

/** sweeps번 다듬는다. 회차가 끝나면 다음 재활용 회차로 (잡음이 준 목표) */
export function foldStep(f: Fold, sweeps: number): void {
  for (let s = 0; s < sweeps && f.pass < 3; s++) {
    sweepOnce(f);
    // 거리만으로는 왼손·오른손을 못 가른다. 1회차 앞 절반은 거리만 맞추고, 절반에서 4잔기 손대칭
    // 다수결로 거울상인지 보고 뒤집은 다음, 그때부터 손대칭 항을 켠다 (일찍 켜면 나선만 오른손인 거울상 전체에 갇힌다)
    const half = Math.floor(SWEEPS_PER_PASS / 2);
    if (f.pass === 0 && f.sweep === half && handedness(f) < 0.5) mirror(f);
    if (f.pass > 0 || f.sweep >= half) chirality(f, 0.5);
    f.sweep++;
    if (f.sweep >= SWEEPS_PER_PASS) {
      f.pass++;
      f.sweep = 0;
      if (f.pass < 3) noisyTargets(f);
    }
  }
  center(f.x);
}

export function foldCoords(f: Fold): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < f.n; i++) out.push([f.x[i * 3]!, f.x[i * 3 + 1]!, f.x[i * 3 + 2]!]);
  return out;
}

/** 목표에 겹친 좌표와 RMSD */
export function foldFit(f: Fold, target: readonly V3[]): { p: V3[]; rmsd: number } {
  const { B, rmsd } = superpose(target, foldCoords(f));
  return { p: B, rmsd };
}

// ─────────────────────────────── 서열 정렬 (실험 구조 ↔ AF 모델 번호 맞추기)

/** 전역 정렬 (니들먼–분쉬): 같은 글자 +2, 다른 글자 −1, 빈칸 −2. 짝지어진 [a 칸, b 칸] */
export function alignSeq(a: string, b: string): Array<[number, number]> {
  const n = a.length;
  const m = b.length;
  const S = new Float64Array((n + 1) * (m + 1));
  const W = m + 1;
  for (let i = 1; i <= n; i++) S[i * W] = -2 * i;
  for (let j = 1; j <= m; j++) S[j] = -2 * j;
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) {
      const d = S[(i - 1) * W + j - 1]! + (a[i - 1] === b[j - 1] ? 2 : -1);
      S[i * W + j] = Math.max(d, S[(i - 1) * W + j]! - 2, S[i * W + j - 1]! - 2);
    }
  const out: Array<[number, number]> = [];
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const s = S[i * W + j]!;
    if (s === S[(i - 1) * W + j - 1]! + (a[i - 1] === b[j - 1] ? 2 : -1)) {
      out.push([i - 1, j - 1]);
      i--;
      j--;
    } else if (s === S[(i - 1) * W + j]! - 2) i--;
    else j--;
  }
  return out.reverse();
}

/** pLDDT 띠: 0 매우 높음(≥90) · 1 높음 · 2 낮음 · 3 매우 낮음(<50) */
export const plddtBand = (v: number): 0 | 1 | 2 | 3 => (v >= 90 ? 0 : v >= 70 ? 1 : v >= 50 ? 2 : 3);
