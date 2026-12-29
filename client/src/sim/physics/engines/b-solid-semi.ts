import { EPS0, KB_EV, QE } from "./b-kit";

/**
 * 반도체 엔진 (에너지 단위 eV, 농도 cm⁻³)
 *   페르미–디랙 분포, 유효 상태 밀도, 전하 중성 조건으로 페르미 준위 찾기(도너·억셉터 이온화 포함 → 낮은 온도의 동결도 나온다),
 *   p–n 접합 (내부 전위·공핍층 폭·띠 굽음·쇼클리 다이오드 식)
 */

/** 페르미–디랙: f(E) = 1 / (1 + e^{(E−E_F)/kT}) (kT = 0이면 계단) */
export function fermiDirac(E: number, Ef: number, kT: number): number {
  if (kT <= 0) return E < Ef ? 1 : E > Ef ? 0 : 0.5;
  const x = (E - Ef) / kT;
  if (x > 700) return 0;
  if (x < -700) return 1;
  return 1 / (1 + Math.exp(x));
}

export interface Material {
  key: string;
  /** 띠틈 (eV, 300 K) */
  eg: number;
  /** 300 K 유효 상태 밀도 (cm⁻³) */
  nc: number;
  nv: number;
  /** 비유전율 */
  er: number;
}

/**
 * 띠틈·유효 상태 밀도·유전율 (300 K) — Sze & Ng, "Physics of Semiconductor Devices" 3판 부록 G /
 * Ioffe 연구소 NSM 자료: Si 1.12 eV, Ge 0.66 eV, GaAs 1.42 eV, 다이아몬드 5.47 eV.
 */
export const MATERIALS: Record<"si" | "ge" | "gaas" | "diamond", Material> = {
  si: { key: "si", eg: 1.12, nc: 2.8e19, nv: 1.04e19, er: 11.7 },
  ge: { key: "ge", eg: 0.66, nc: 1.04e19, nv: 6.0e18, er: 16.0 },
  gaas: { key: "gaas", eg: 1.42, nc: 4.7e17, nv: 7.0e18, er: 12.9 },
  diamond: { key: "diamond", eg: 5.47, nc: 1.0e20, nv: 1.0e19, er: 5.7 },
};

export const kTeV = (T: number) => KB_EV * Math.max(1e-3, T);

/** 유효 상태 밀도 ∝ T^{3/2} */
export function effDOS(m: Material, T: number): { nc: number; nv: number } {
  const s = Math.pow(Math.max(1e-3, T) / 300, 1.5);
  return { nc: m.nc * s, nv: m.nv * s };
}

/** 진성 운반자 농도 n_i = √(Nc Nv) e^{−Eg/2kT} (cm⁻³) */
export function intrinsicN(m: Material, T: number, eg = m.eg): number {
  const { nc, nv } = effDOS(m, T);
  return Math.sqrt(nc * nv) * Math.exp(-eg / (2 * kTeV(T)));
}

export interface Carriers {
  /** 페르미 준위 (eV, 가전자대 위 끝 Ev = 0 기준) */
  ef: number;
  /** 진성 준위 */
  ei: number;
  n: number;
  p: number;
  ni: number;
  /** 이온화된 도너·억셉터 */
  ndIon: number;
  naIon: number;
}

/** 도너(인 P)·억셉터(붕소 B) 이온화 에너지 (Si, eV) */
export const ED = 0.045;
export const EA = 0.045;

/**
 * 전하 중성 n + Nₐ⁻ = p + N_d⁺ 를 이분법으로 풀어 페르미 준위를 찾는다 (볼츠만 근사, Ev = 0, Ec = Eg)
 *   N_d⁺ = N_d / (1 + 2e^{(E_F−E_d)/kT}),  Nₐ⁻ = Nₐ / (1 + 4e^{(Eₐ−E_F)/kT})
 */
export function solveCarriers(m: Material, T: number, eg: number, nd: number, na: number): Carriers {
  const kT = kTeV(T);
  const { nc, nv } = effDOS(m, T);
  const ec = eg;
  const ed = ec - Math.min(ED, eg / 3);
  const ea = Math.min(EA, eg / 3);
  const parts = (ef: number) => {
    const n = nc * Math.exp(Math.min(700, (ef - ec) / kT));
    const p = nv * Math.exp(Math.min(700, -ef / kT));
    const ndIon = nd / (1 + 2 * Math.exp(Math.min(700, (ef - ed) / kT)));
    const naIon = na / (1 + 4 * Math.exp(Math.min(700, (ea - ef) / kT)));
    return { n, p, ndIon, naIon };
  };
  let lo = -1;
  let hi = eg + 1;
  for (let it = 0; it < 200; it++) {
    const mid = (lo + hi) / 2;
    const q = parts(mid);
    // 양전하 − 음전하: E_F가 올라가면 줄어든다
    if (q.p + q.ndIon - q.n - q.naIon > 0) lo = mid;
    else hi = mid;
  }
  const ef = (lo + hi) / 2;
  const q = parts(ef);
  return { ef, ei: eg / 2 + (kT / 2) * Math.log(nv / nc), ...q, ni: intrinsicN(m, T, eg) };
}

// ── p–n 접합 (Si, 계단 접합)

export interface Junction {
  /** 내부 전위 (V) */
  vbi: number;
  /** 공핍층 폭 (m), p쪽 xp, n쪽 xn */
  w: number;
  xp: number;
  xn: number;
  /** 전압 강하 비율 p쪽 / 전체 */
  fp: number;
}

/** V_bi = (kT/q) ln(NₐN_d/n_i²),  W = √(2ε(V_bi − V)/q · (Nₐ+N_d)/(NₐN_d)) */
export function junction(m: Material, T: number, na: number, nd: number, bias: number): Junction {
  const kT = kTeV(T);
  const ni = intrinsicN(m, T);
  const vbi = kT * Math.log((na * nd) / (ni * ni));
  const drop = Math.max(0.02, vbi - bias);
  const eps = m.er * EPS0;
  const NA = na * 1e6;
  const ND = nd * 1e6; // cm⁻³ → m⁻³
  const w = Math.sqrt(((2 * eps * drop) / QE) * ((NA + ND) / (NA * ND)));
  const xn = (w * NA) / (NA + ND);
  const xp = (w * ND) / (NA + ND);
  return { vbi, w, xp, xn, fp: xp / w };
}

/**
 * 띠 굽음 모양 s(x) ∈ [0, 1] — 전자 에너지가 p쪽(1)에서 n쪽(0)으로 (x는 금속학적 접합 0 기준, m)
 *   공핍층 안에서는 두 토막의 포물선 (균일한 공간 전하)
 */
export function bandShape(x: number, J: Junction): number {
  if (x <= -J.xp) return 1;
  if (x >= J.xn) return 0;
  if (x < 0) return 1 - J.fp * ((x + J.xp) / J.xp) ** 2;
  return (1 - J.fp) * ((J.xn - x) / J.xn) ** 2;
}

/** 쇼클리 다이오드 식 I = I₀(e^{qV/kT} − 1) */
export function shockley(V: number, I0: number, T: number): number {
  return I0 * (Math.exp(Math.min(80, V / kTeV(T))) - 1);
}
