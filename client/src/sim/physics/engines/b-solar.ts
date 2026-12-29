/**
 * 태양 전지 — 상세 균형(Shockley–Queisser, J. Appl. Phys. 32, 510 (1961)) + 이상 다이오드.
 *
 *   햇빛: 5778 K 흑체를 태양 원반의 입체각 f = (R☉/AU)² = 2.16×10⁻⁵ 로 줄인 뒤, 전체 세기가
 *   1000 W/m² (표준 "1 sun") 가 되도록 맞춘 근사. 실제 기준 스펙트럼(AM1.5G)과 달리 대기 흡수 골이 없어서
 *   한계 효율은 AM1.5G 값(1.34 eV에서 33.7%)보다 조금 낮게(≈30%, 1.3 eV 근처) 나온다 — 봉우리 자리는 거의 같다.
 *
 *   전지(300 K)는 띠틈 위 광자를 모두 흡수해 하나당 전자 하나를 내고, 재결합은 복사 재결합뿐(이상적 한계).
 *   J = J_L − J₀ (e^{qV/kT} − 1),  J₀ = q·(2π/h³c²)∫_{Eg}^∞ E²/(e^{E/kT}−1) dE
 */

const Q = 1.602_176_634e-19;
const H = 6.626_070_15e-34;
const C = 299_792_458;
const KB = 1.380_649e-23;
/** 2π/(h³c²) · q³ : eV 단위 적분 → 광자 수 (1/m²·s) */
const PREF = ((2 * Math.PI) / (H ** 3 * C * C)) * Q ** 3;
export const T_SUN = 5778;
export const T_CELL = 300;
/** 태양 원반 입체각 비 (R☉/AU)² */
const F_OMEGA = (6.957e8 / 1.495_978_707e11) ** 2;
export const ONE_SUN = 1000; // W/m²
export const kT = (T: number) => (KB * T) / Q; // eV

/** 흑체 광자 흐름 밀도 (1/m²·s·eV) at 에너지 E (eV) */
function bbPhotons(E: number, T: number): number {
  const x = E / kT(T);
  if (x > 700) return 0;
  return (PREF * E * E) / Math.expm1(x);
}

/** 심프슨 적분 */
function simpson(f: (x: number) => number, a: number, b: number, n = 600): number {
  if (b <= a) return 0;
  const m = n % 2 ? n + 1 : n;
  const h = (b - a) / m;
  let s = f(a) + f(b);
  for (let i = 1; i < m; i++) s += (i % 2 ? 4 : 2) * f(a + i * h);
  return (s * h) / 3;
}

/** 햇빛 크기 맞춤: f_ω × (1000 / 1361) 꼴 — 전체 세기가 정확히 1000 W/m² 가 되게 */
const SUN_SCALE = (() => {
  const P = F_OMEGA * simpson((E) => E * Q * bbPhotons(E, T_SUN), 0.01, 12, 4000);
  return (F_OMEGA * ONE_SUN) / P;
})();

/** 햇빛 광자 흐름 (1/m²·s·eV), 1 sun */
export const sunPhotons = (E: number) => SUN_SCALE * bbPhotons(E, T_SUN);

/** 띠틈 위 광자가 모두 전자가 되면 나오는 단락 전류 밀도 (A/m²), 1 sun */
export function jscSQ(Eg: number): number {
  return Q * simpson(sunPhotons, Eg, 12, 1200);
}
/** 복사 재결합 포화 전류 밀도 (A/m²), 전지 300 K */
export function j0Rad(Eg: number, T = T_CELL): number {
  const top = Eg + 40 * kT(T);
  return Q * simpson((E) => bbPhotons(E, T), Eg, top, 400);
}

export interface Diode {
  /** 빛 전류 (A) */
  IL: number;
  /** 포화 전류 (A) */
  I0: number;
  /** 열 전압 nkT/q (V) */
  Vt: number;
}

/** I(V) = I_L − I₀(e^{V/Vt} − 1) */
export const diodeI = (d: Diode, V: number) => d.IL - d.I0 * Math.expm1(V / d.Vt);
/** 개방 전압 V_oc = Vt ln(I_L/I₀ + 1) */
export const vocOf = (d: Diode) => (d.IL <= 0 ? 0 : d.Vt * Math.log1p(d.IL / d.I0));

/** 최대 전력점 — 황금 분할 탐색 (P(V)는 0~Voc에서 봉우리 하나) */
export function mpp(d: Diode): { V: number; I: number; P: number } {
  const voc = vocOf(d);
  if (voc <= 0) return { V: 0, I: 0, P: 0 };
  let a = 0;
  let b = voc;
  const g = (Math.sqrt(5) - 1) / 2;
  const P = (v: number) => v * diodeI(d, v);
  let c = b - g * (b - a);
  let e = a + g * (b - a);
  for (let i = 0; i < 80; i++) {
    if (P(c) > P(e)) b = e;
    else a = c;
    c = b - g * (b - a);
    e = a + g * (b - a);
  }
  const V = (a + b) / 2;
  return { V, I: diodeI(d, V), P: P(V) };
}

/** 부하 저항 R(Ω)과 만나는 점: I(V) = V/R (이분법) */
export function operating(d: Diode, R: number): { V: number; I: number; P: number } {
  const voc = vocOf(d);
  if (voc <= 0) return { V: 0, I: 0, P: 0 };
  let lo = 0;
  let hi = voc;
  for (let i = 0; i < 80; i++) {
    const m = (lo + hi) / 2;
    if (diodeI(d, m) - m / R > 0) lo = m;
    else hi = m;
  }
  const V = (lo + hi) / 2;
  const I = V / R;
  return { V, I, P: V * I };
}

/** 쇼클리–퀘이서 한계 효율 (0~1) — 띠틈 Eg (eV), 1 sun */
export function sqEfficiency(Eg: number): number {
  const d: Diode = { IL: jscSQ(Eg), I0: j0Rad(Eg), Vt: kT(T_CELL) };
  return mpp(d).P / ONE_SUN;
}

/**
 * 재료 — 띠틈(300 K): Si 1.12 · GaAs 1.42 (Sze & Ng 3판) · CdTe 1.5 · 할라이드 페로브스카이트(MAPbI₃) ≈ 1.55 eV.
 *   record = 단일 접합 실험실 최고 효율 (%), NREL "Best Research-Cell Efficiencies" 표 (2024 무렵, ±0.5%p 정도로 보기)
 */
export const SOLAR_MATS = [
  { key: "si", ko: "실리콘", en: "Silicon", label: "Si", eg: 1.12, record: 26.8 },
  { key: "gaas", ko: "갈륨비소", en: "Gallium arsenide", label: "GaAs", eg: 1.42, record: 29.1 },
  { key: "cdte", ko: "텔루르화 카드뮴", en: "Cadmium telluride", label: "CdTe", eg: 1.5, record: 23.1 },
  { key: "pero", ko: "페로브스카이트", en: "Perovskite", label: "MAPbI₃", eg: 1.55, record: 26.1 },
] as const;
export type SolarMat = (typeof SOLAR_MATS)[number]["key"];

/** 광자 에너지 (eV) → 파장 (nm) */
export const nmOf = (E: number) => 1239.841_984 / E;

/** 햇빛 광자 에너지 뽑기 (누적 분포 표, 0.3–4.4 eV) */
export function photonSampler(): (u: number) => number {
  const N = 400;
  const E0 = 0.3;
  const E1 = 4.4;
  const cdf = new Float64Array(N + 1);
  for (let i = 1; i <= N; i++) {
    const E = E0 + ((i - 0.5) / N) * (E1 - E0);
    cdf[i] = cdf[i - 1]! + sunPhotons(E);
  }
  const tot = cdf[N]!;
  return (u: number) => {
    const t = u * tot;
    let lo = 0;
    let hi = N;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (cdf[m]! < t) lo = m;
      else hi = m;
    }
    const f = (t - cdf[lo]!) / Math.max(1e-30, cdf[hi]! - cdf[lo]!);
    return E0 + ((lo + f) / N) * (E1 - E0);
  };
}
