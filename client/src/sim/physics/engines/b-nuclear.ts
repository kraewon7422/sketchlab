/**
 * 원자핵 모드(+ 천문학 초신성)의 계산 (화면 없음) — 핵분열 · 핵융합 · 핵전지 · 초신성.
 *   단위: 에너지 MeV(핵)·keV(플라스마), 시간 s·년·일, 질량 u·M☉.
 *   값의 출처는 각 줄 주석에 적었다.
 */

// ── 기본 상수
/** 1 u = 931.494 MeV/c² (CODATA 2018) */
export const U_MEV = 931.494_102_42;
/** 전자 질량 0.511 MeV/c² */
export const ME_MEV = 0.510_998_95;
/** 미세 구조 상수 α (CODATA 2018) */
export const ALPHA = 1 / 137.035_999_084;
/** e²/(4πε₀) = 1.439965 MeV·fm */
export const E2_MEVFM = 1.439_964_5;
export const MEV_J = 1.602_176_634e-13;
export const KEV_J = 1.602_176_634e-16;
export const NA = 6.022_140_76e23;
/** 율리우스 년 (s) */
export const YEAR_S = 365.25 * 86400;
export const DAY_S = 86400;
export const LN2 = Math.LN2;

// ══════════════════════════════════════════════════════════════
// 1. 결합 에너지 — 바이츠제커 준경험 질량 공식 (SEMF)
//    계수: Rohlf, "Modern Physics from α to Z⁰" (1994) — aV 15.75, aS 17.8, aC 0.711, aA 23.7, aP 11.18 MeV
// ══════════════════════════════════════════════════════════════
export const SEMF = { aV: 15.75, aS: 17.8, aC: 0.711, aA: 23.7, aP: 11.18 } as const;

/** 핵 (A, Z)의 결합 에너지 B (MeV) */
export function bindingEnergy(A: number, Z: number): number {
  if (A < 1 || Z < 0 || Z > A) return 0;
  if (A === 1) return 0;
  const N = A - Z;
  const { aV, aS, aC, aA, aP } = SEMF;
  let d = 0;
  if (A % 2 === 0) d = Z % 2 === 0 && N % 2 === 0 ? aP / Math.sqrt(A) : -aP / Math.sqrt(A);
  return aV * A - aS * A ** (2 / 3) - (aC * Z * (Z - 1)) / A ** (1 / 3) - (aA * (A - 2 * Z) ** 2) / A + d;
}

/** 질량수 A에서 가장 단단한 Z (SEMF로 고른 정수) */
export function stableZ(A: number): number {
  let best = 1;
  let bb = -Infinity;
  for (let Z = 1; Z <= A; Z++) {
    const b = bindingEnergy(A, Z);
    if (b > bb) {
      bb = b;
      best = Z;
    }
  }
  return best;
}

/** 핵자당 결합 에너지 곡선 (A마다 가장 안정한 Z) */
export const bPerA = (A: number) => (A < 2 ? 0 : bindingEnergy(A, stableZ(A)) / A);

/** 핵분열 Q값 (MeV): 부모 (A,Z) + n → 조각 (A1,Z1) + (A2,Z2) + k n — 결합 에너지 차이 */
export function fissionQ(A: number, Z: number, A1: number, Z1: number, A2: number, Z2: number): number {
  // 들어온 중성자까지 합친 복합핵 (A+1)의 핵자 수 = A1 + A2 + k
  return bindingEnergy(A1, Z1) + bindingEnergy(A2, Z2) - bindingEnergy(A, Z);
}

// ══════════════════════════════════════════════════════════════
// 2. 연쇄 반응 — 4인자 공식 k = η f p ε · P_NL 과 같은 확률을 한 중성자씩 뽑는다
//    단면적 (barn): ENDF/B-VIII.0, 0.0253 eV (열중성자) · 핵분열 스펙트럼 평균 (빠른 중성자, ~1–2 MeV)
// ══════════════════════════════════════════════════════════════
export const XS = {
  thermal: {
    f235: 585.1, // U-235 핵분열
    c235: 98.7, // U-235 포획 (→ U-236)
    c238: 2.68, // U-238 포획 (→ U-239 → Pu-239)
    nu: 2.43, // 열중성자 핵분열당 평균 중성자 수
  },
  fast: {
    f235: 1.24,
    c235: 0.09,
    f238: 0.04, // U-238 문턱 핵분열 — 1 MeV 위에서만, 비탄성 산란으로 금방 문턱 아래로 떨어져 실제 기여는 작다
    c238: 0.3, // 빠른 스펙트럼에서 공명 영역까지 내려가 잡히는 것까지 묶은 유효값
    nu: 2.6,
  },
  /** 물(H₂O) 감속재: 우라늄 원자 하나당 H 4개 꼴 × H 흡수 0.332 b */
  water: 4 * 0.332,
} as const;

export interface ChainP {
  /** U-235 농축도 (0.0072 = 천연 우라늄 ~ 0.93 = 무기급) */
  enrich: number;
  /** 감속재(물) — 켜면 열중성자, 끄면 빠른 중성자 */
  moderator: boolean;
  /** 제어봉 삽입 0~1 */
  rods: number;
}

/** 제어봉(붕소-10, σa(열) = 3840 b) 완전 삽입 시 우라늄 원자당 흡수 단면적 (barn, 보기용 크기) */
export const ROD_SIGMA = 60;

/** 한 중성자의 운명 확률 */
export interface Fates {
  leak: number;
  fission: number;
  /** U-235 포획 */
  c235: number;
  /** U-238 포획 */
  c238: number;
  /** 제어봉 흡수 */
  rod: number;
  /** 감속재·공명 포획 등 그 밖의 흡수 */
  other: number;
  /** 핵분열당 중성자 수 */
  nu: number;
}

/**
 * 중성자 하나가 맞는 운명의 확률 (합 = 1).
 *   열(감속재 있음): 공명 탈출 p = exp(−0.15·(1−e)) (경수로 근사), 빠른 누설 5%, 열 누설 3%, ε(빠른 핵분열) ≈ 1.03은 ν에 묶는다.
 *   빠른(감속재 없음): 작은 노심에서 누설 45% — 고농축이어야 임계를 넘는다.
 */
export function fates(p: ChainP): Fates {
  const e = Math.max(0, Math.min(1, p.enrich));
  const rods = Math.max(0, Math.min(1, p.rods));
  if (p.moderator) {
    const t = XS.thermal;
    const leak = 1 - 0.95 * 0.97;
    const res = 1 - Math.exp(-0.15 * (1 - e)); // 감속 중 U-238 공명 포획
    const left = 1 - leak;
    const resCap = left * res;
    const th = left - resCap; // 열중성자가 되어 흡수될 몫
    const s235f = e * t.f235;
    const s235c = e * t.c235;
    const s238 = (1 - e) * t.c238;
    const sRod = rods * ROD_SIGMA;
    const tot = s235f + s235c + s238 + XS.water + sRod;
    return {
      leak,
      fission: (th * s235f) / tot,
      c235: (th * s235c) / tot,
      c238: resCap + (th * s238) / tot,
      rod: (th * sRod) / tot,
      other: (th * XS.water) / tot,
      nu: t.nu * 1.03,
    };
  }
  const f = XS.fast;
  const leak = 0.45;
  const left = 1 - leak;
  const sf = e * f.f235 + (1 - e) * f.f238;
  const s235c = e * f.c235;
  const s238 = (1 - e) * f.c238;
  const sRod = rods * ROD_SIGMA * 0.004; // 빠른 중성자에게 붕소는 거의 투명
  const tot = sf + s235c + s238 + sRod;
  return { leak, fission: (left * sf) / tot, c235: (left * s235c) / tot, c238: (left * s238) / tot, rod: (left * sRod) / tot, other: 0, nu: f.nu };
}

/** 유효 증배 계수 k = (핵분열 확률) × ν */
export const kEff = (p: ChainP) => {
  const F = fates(p);
  return F.fission * F.nu;
};

export type FateKind = "leak" | "fission" | "c235" | "c238" | "rod" | "other";

/** 확률대로 운명 하나 뽑기 (rnd ∈ [0,1)) */
export function sampleFate(F: Fates, rnd: number): FateKind {
  const order: Array<[FateKind, number]> = [
    ["fission", F.fission],
    ["leak", F.leak],
    ["c238", F.c238],
    ["c235", F.c235],
    ["rod", F.rod],
  ];
  let a = 0;
  for (const [k, pr] of order) {
    a += pr;
    if (rnd < a) return k;
  }
  return "other";
}

/** 핵분열 하나에서 나오는 중성자 수 (정수, 평균 ν) — ν = 2.43이면 2개 57% · 3개 43% */
export function sampleNu(nu: number, rnd: number): number {
  const lo = Math.floor(nu);
  return rnd < nu - lo ? lo + 1 : lo;
}

/**
 * 세대별 평균 중성자 수 — 몬테카를로 (러시안 룰렛으로 개수를 묶어 둔다: 넘치면 반을 버리고 무게를 두 배로).
 * 시험용: 세대 g의 실제 수 = 남은 수 × 무게.
 */
export function simulateGenerations(p: ChainP, n0: number, gens: number, rand: () => number = Math.random, cap = 4000): number[] {
  const F = fates(p);
  let alive = n0;
  let w = 1;
  const out = [n0];
  for (let g = 0; g < gens; g++) {
    let next = 0;
    for (let i = 0; i < alive; i++) if (sampleFate(F, rand()) === "fission") next += sampleNu(F.nu, rand());
    while (next > cap) {
      let kept = 0;
      for (let i = 0; i < next; i++) if (rand() < 0.5) kept++;
      next = kept;
      w *= 2;
    }
    alive = next;
    out.push(alive * w);
  }
  return out;
}

/** U-235 핵분열 한 번의 에너지 분배 (MeV) — Krane, "Introductory Nuclear Physics" 표 13.4 (총 ≈ 200 MeV) */
export const FISSION_SPLIT = { fragments: 168, neutrons: 5, promptGamma: 7, beta: 8, delayedGamma: 7, neutrinos: 12 } as const;
export const FISSION_TOTAL = Object.values(FISSION_SPLIT).reduce((a, b) => a + b, 0);

// ══════════════════════════════════════════════════════════════
// 3. 핵융합 — 질량 초과량(Δ, MeV)으로 Q값: AME2020 (Wang et al., Chinese Phys. C 45, 030003)
//    원자 질량 기준이라 양전자 소멸 에너지가 저절로 들어간다.
// ══════════════════════════════════════════════════════════════
export const MASS_EXCESS = {
  n: 8.071_318,
  H1: 7.288_971,
  H2: 13.135_722,
  H3: 14.949_811,
  He3: 14.931_218,
  He4: 2.424_916,
  Li6: 14.086_88,
} as const;
type Nuc = keyof typeof MASS_EXCESS;

/** Q = Σ Δ(반응 전) − Σ Δ(반응 후) (원자 질량, MeV) */
export function qValue(before: Nuc[], after: Nuc[]): number {
  const s = (xs: Nuc[]) => xs.reduce((a, k) => a + MASS_EXCESS[k], 0);
  return s(before) - s(after);
}

/** D + T → ⁴He + n : 17.59 MeV */
export const Q_DT = qValue(["H2", "H3"], ["He4", "n"]);
/** 운동량 보존으로 나눠 갖기 — 가벼운 쪽이 더 많이: E_n = Q·m_α/(m_α+m_n) */
export function splitTwoBody(Q: number, m1: number, m2: number): [number, number] {
  return [(Q * m2) / (m1 + m2), (Q * m1) / (m1 + m2)];
}
/** ⁴He 3.5 MeV · n 14.1 MeV */
export const DT_SPLIT = splitTwoBody(Q_DT, 4.0026, 1.0087);

/**
 * 양성자–양성자 연쇄 (pp I 가지) — 단계마다 Q (MeV).
 *   p + p → d + e⁺ + ν : 2Δ(¹H) − Δ(²H) − 2mₑ = 0.420 (+ 양전자 소멸 1.022)
 *   d + p → ³He + γ : 5.494
 *   ³He + ³He → ⁴He + 2p : 12.860
 *   합: 4 ¹H → ⁴He  = 4Δ(¹H) − Δ(⁴He) = 26.73 MeV (중성미자 2개가 평균 0.53 MeV를 가져감)
 */
export const PP_STEPS = {
  pp: 2 * MASS_EXCESS.H1 - MASS_EXCESS.H2 - 2 * ME_MEV,
  annihilation: 2 * ME_MEV,
  dp: qValue(["H2", "H1"], ["He3"]),
  he3: qValue(["He3", "He3"], ["He4", "H1", "H1"]),
} as const;
export const Q_PP_TOTAL = 4 * MASS_EXCESS.H1 - MASS_EXCESS.He4;
/** pp 반응 중성미자 평균 에너지 0.265 MeV (Bahcall, "Neutrino Astrophysics" 1989) */
export const PP_NU_MEAN = 0.265;

/** 감마 에너지 E_G = 2 m_r c² (π α Z₁Z₂)² (keV) — 터널링 확률 P ≈ exp(−√(E_G/E)) */
export function gamowEnergyKeV(Z1: number, Z2: number, A1u: number, A2u: number): number {
  const mr = ((A1u * A2u) / (A1u + A2u)) * U_MEV * 1000; // keV
  return 2 * mr * (Math.PI * ALPHA * Z1 * Z2) ** 2;
}
/** 감마 터널링 확률 (E, E_G 같은 단위) */
export const tunnelP = (E: number, EG: number) => (E <= 0 ? 0 : Math.exp(-Math.sqrt(EG / E)));
/** 감마 봉우리 E₀ = (E_G (kT)²/4)^{1/3} — 맥스웰 꼬리 e^{−E/kT} × 터널링 e^{−√(E_G/E)}가 가장 큰 곳 */
export const gamowPeak = (EG: number, kT: number) => Math.cbrt((EG * kT * kT) / 4);
/** 봉우리 모양 (최대 1로 맞춤) */
export function gamowIntegrand(E: number, EG: number, kT: number): number {
  if (E <= 0) return 0;
  const E0 = gamowPeak(EG, kT);
  const f = (x: number) => -x / kT - Math.sqrt(EG / x);
  return Math.exp(f(E) - f(E0));
}
/** 쿨롱 장벽 V(r) = Z₁Z₂e²/(4πε₀r) (MeV, r fm) */
export const coulombV = (Z1: number, Z2: number, rFm: number) => (E2_MEVFM * Z1 * Z2) / rFm;
/** 핵 반지름 합 R = 1.2 (A₁^{1/3} + A₂^{1/3}) fm */
export const touchR = (A1: number, A2: number) => 1.2 * (Math.cbrt(A1) + Math.cbrt(A2));

/** 볼츠만 상수 keV/K */
export const KB_KEV = 8.617_333_262e-8;

/**
 * D–T 반응률 ⟨σv⟩ (m³/s), T (keV) 0.2–100 — Bosch & Hale, Nucl. Fusion 32, 611 (1992) 표 IV
 */
export function sigmaVDT(TkeV: number): number {
  const T = Math.max(0.2, Math.min(100, TkeV));
  const BG = 34.3827;
  const mrc2 = 1_124_656;
  const C1 = 1.17302e-9;
  const C2 = 1.51361e-2;
  const C3 = 7.51886e-2;
  const C4 = 4.60643e-3;
  const C5 = 1.35e-2;
  const C6 = -1.0675e-4;
  const C7 = 1.366e-5;
  const theta = T / (1 - (T * (C2 + T * (C4 + T * C6))) / (1 + T * (C3 + T * (C5 + T * C7))));
  const xi = Math.cbrt((BG * BG) / (4 * theta));
  const cm3 = C1 * theta * Math.sqrt(xi / (mrc2 * T ** 3)) * Math.exp(-3 * xi);
  return cm3 * 1e-6;
}

/** 알파 입자 에너지 3.52 MeV (keV) */
export const E_ALPHA_KEV = DT_SPLIT[0] * 1000;

/**
 * 50:50 D–T 플라스마의 에너지 수지 — 밀도 n (m⁻³, 이온 = 전자), 온도 T (keV), 에너지 가둠 시간 τ (s).
 *   핵융합 출력 P_f = (n/2)² ⟨σv⟩ Q,  알파 가열 P_α = P_f · 3.5/17.6
 *   손실 P_L = 3nT/τ (이온+전자 열에너지)  + 제동 복사 P_br = 5.35×10⁻³⁷ n² √T  W/m³ (Wesson, "Tokamaks" 1.9)
 *   Q = P_f / P_heat, P_heat = P_L + P_br − P_α  (≤ 0이면 점화 — 스스로 탄다)
 */
export function plasma(n: number, TkeV: number, tau: number) {
  const sv = sigmaVDT(TkeV);
  const Pf = (n / 2) ** 2 * sv * Q_DT * MEV_J;
  const Pa = Pf * (DT_SPLIT[0] / Q_DT);
  const Pl = (3 * n * TkeV * KEV_J) / Math.max(1e-9, tau);
  const Pbr = 5.35e-37 * n * n * Math.sqrt(TkeV);
  const heat = Pl + Pbr - Pa;
  const ignited = heat <= 0;
  const Q = ignited ? Infinity : Pf / heat;
  return { sv, Pf, Pa, Pl, Pbr, Q, ignited, triple: n * TkeV * tau };
}

/** 점화에 필요한 n·T·τ (keV·s/m³) — P_α = P_L + P_br 에서 풀기 (제동 복사가 더 크면 Infinity) */
export function ignitionTriple(TkeV: number): number {
  const sv = sigmaVDT(TkeV);
  const a = (sv / 4) * E_ALPHA_KEV * KEV_J - 5.35e-37 * Math.sqrt(TkeV); // n²(…) ≥ 3nT/τ
  if (a <= 0) return Infinity;
  return (3 * TkeV * KEV_J * TkeV) / a;
}
/** 주어진 Q를 얻는 n·T·τ (keV·s/m³) */
export function tripleForQ(TkeV: number, Q: number): number {
  const sv = sigmaVDT(TkeV);
  // P_f/Q = 3nT/τ + P_br − P_α  →  n²[sv Q_f/4 (1/Q + α) − c√T] = 3nT/τ
  const fus = (sv / 4) * Q_DT * 1000 * KEV_J;
  const a = fus * (1 / Q + DT_SPLIT[0] / Q_DT) - 5.35e-37 * Math.sqrt(TkeV);
  if (a <= 0) return Infinity;
  return (3 * TkeV * KEV_J * TkeV) / a;
}

// ══════════════════════════════════════════════════════════════
// 4. 방사성 붕괴 · 핵전지
// ══════════════════════════════════════════════════════════════
export interface Isotope {
  id: string;
  ko: string;
  en: string;
  /** 반감기 (년) */
  half: number;
  /** 붕괴 한 번에 열이 되는 평균 에너지 (MeV) */
  E: number;
  /** α 또는 β */
  kind: "alpha" | "beta";
  /** 몰 질량 (g/mol) */
  M: number;
  /** 쓰는 곳 */
  use: "rtg" | "beta";
}

/**
 * 반감기·붕괴 에너지 — NNDC NuDat 3 (ENSDF). β는 평균 에너지(중성미자 몫 제외).
 *   Sr-90은 딸핵 Y-90(64 h)과 평형 → 두 β 평균 합 0.196 + 0.934 MeV.
 */
export const ISOTOPES: Isotope[] = [
  { id: "Pu-238", ko: "플루토늄-238", en: "Plutonium-238", half: 87.7, E: 5.593, kind: "alpha", M: 238.0496, use: "rtg" },
  { id: "Sr-90", ko: "스트론튬-90", en: "Strontium-90", half: 28.79, E: 1.13, kind: "beta", M: 89.9077, use: "rtg" },
  { id: "Am-241", ko: "아메리슘-241", en: "Americium-241", half: 432.6, E: 5.637, kind: "alpha", M: 241.0568, use: "rtg" },
  { id: "Po-210", ko: "폴로늄-210", en: "Polonium-210", half: 138.376 / 365.25, E: 5.407, kind: "alpha", M: 209.9829, use: "rtg" },
  { id: "Ni-63", ko: "니켈-63", en: "Nickel-63", half: 101.2, E: 0.017_43, kind: "beta", M: 62.9297, use: "beta" },
  { id: "H-3", ko: "삼중수소", en: "Tritium", half: 12.32, E: 0.005_69, kind: "beta", M: 3.016_05, use: "beta" },
  { id: "Pm-147", ko: "프로메튬-147", en: "Promethium-147", half: 2.6234, E: 0.0620, kind: "beta", M: 146.9151, use: "beta" },
];

/** 남은 비율 N/N₀ = 2^(−t/T½) */
export const remaining = (t: number, half: number) => Math.pow(2, -t / half);
/** 붕괴 상수 λ (1/s) */
export const lambdaPerS = (halfYears: number) => LN2 / (halfYears * YEAR_S);
/** 1 g의 방사능 (Bq) */
export const specificActivity = (iso: Isotope) => lambdaPerS(iso.half) * (NA / iso.M);
/** 1 g의 붕괴열 (W/g) — Pu-238 ≈ 0.57 W/g */
export const specificPower = (iso: Isotope) => specificActivity(iso) * iso.E * MEV_J;

/** 보이저 1·2호: MHW-RTG 3대, 발사(1977) 때 전력 ≈ 470 W(전기) — NASA JPL Voyager 임무 자료 */
export const VOYAGER = { launch: 1977.7, Pe0: 470, eff: 0.066 } as const;

// ══════════════════════════════════════════════════════════════
// 5. 초신성
// ══════════════════════════════════════════════════════════════

/** 찬드라세카르 질량 M_Ch = 5.83/μe² M☉ (상대론적 축퇴 전자, Chandrasekhar 1931) — μe = 2이면 1.457 */
export const chandrasekhar = (mue = 2) => 5.83 / (mue * mue);

/** ⁵⁶Ni → ⁵⁶Co → ⁵⁶Fe 반감기 (일) — NuDat: 6.075 d, 77.236 d */
export const NI56_HALF = 6.075;
export const CO56_HALF = 77.236;

/**
 * 베이트먼 해 (두 단계 사슬, 처음엔 Ni만 N0): [N_Ni, N_Co, N_Fe]
 */
export function bateman(tDays: number, N0 = 1, h1 = NI56_HALF, h2 = CO56_HALF): [number, number, number] {
  const l1 = LN2 / h1;
  const l2 = LN2 / h2;
  const ni = N0 * Math.exp(-l1 * tDays);
  const co = ((N0 * l1) / (l2 - l1)) * (Math.exp(-l1 * tDays) - Math.exp(-l2 * tDays));
  return [ni, co, N0 - ni - co];
}

/**
 * 방사성 가열 (erg/s) — Nadyozhin, ApJS 92, 527 (1994):
 *   L = M_Ni [6.45×10⁴³ e^{−t/8.8 d} + 1.45×10⁴³ e^{−t/111.3 d}] erg/s (M_Ni in M☉) — 감마선이 모두 갇힌다고 볼 때
 */
export const radioactiveL = (tDays: number, mNi: number) => mNi * (6.45e43 * Math.exp(-tDays / 8.8) + 1.45e43 * Math.exp(-tDays / 111.3));

/**
 * 관측 광도곡선 — Ia형: Arnett(1982) 확산 규칙  L(t) = (2/τm²) e^{−t²/τm²} ∫₀ᵗ t′ e^{t′²/τm²} ε(t′) dt′
 *   (τm ≈ 15 d — 봉우리 ≈ 17–20일, 봉우리 광도 ≈ 그때의 방사성 가열 = "아넷 규칙")
 *   II-P형: 수소 재결합으로 ≈100일 평평(플래토) 뒤 ⁵⁶Co 꼬리 (SN 1987A: M_Ni ≈ 0.07 M☉)
 */
export function lightCurve(kind: "Ia" | "II", tDays: number, mNi: number): number {
  if (tDays <= 0) return 0;
  if (kind === "Ia") {
    const tm = 15;
    // 무게 e^{(t′² − t²)/τm²} ≈ e^{−2t(t − t′)/τm²} — 늦은 때는 끝 쪽 좁은 구간만 남으므로 그 창만 촘촘히 적분
    const win = Math.min(tDays, (14 * tm * tm) / (2 * tDays));
    const steps = 240;
    const t0 = tDays - win;
    const dt = win / steps;
    let acc = 0;
    for (let i = 0; i < steps; i++) {
      const t = t0 + (i + 0.5) * dt;
      acc += t * Math.exp((t * t - tDays * tDays) / (tm * tm)) * radioactiveL(t, mNi) * dt;
    }
    return (2 / (tm * tm)) * acc;
  }
  // II-P: 플래토 ≈ 10^42.2 erg/s, ≈ 100일 뒤 2주쯤에 걸쳐 꼬리로 떨어진다 (Popov 1993 규모의 보기용 모양)
  const plateau = 1.6e42;
  const rise = 1 - Math.exp(-tDays / 2);
  const drop = 1 / (1 + Math.exp((tDays - 105) / 5));
  return Math.max(plateau * rise * drop, tDays > 20 ? radioactiveL(tDays, mNi) : 0);
}

/**
 * 거대 별 단계별 지속 시간·중심 온도 — 25 M☉ 별, Woosley, Heger & Weaver, Rev. Mod. Phys. 74, 1015 (2002) 표 I
 */
export const BURN_STAGES = [
  { fuel: "H", ash: "He", T: 0.038, years: 6.7e6 },
  { fuel: "He", ash: "C, O", T: 0.196, years: 8.39e5 },
  { fuel: "C", ash: "Ne, Mg", T: 0.812, years: 522 },
  { fuel: "Ne", ash: "O, Mg", T: 1.57, years: 0.891 },
  { fuel: "O", ash: "Si, S", T: 2.09, years: 0.402 },
  { fuel: "Si", ash: "Fe, Ni", T: 3.65, years: 2.01e-3 },
] as const;

/**
 * 처음 질량 → 남는 것 (단일 별, 태양 금속도 · 아주 거칠게 — Heger et al., ApJ 591, 288 (2003) 그림 1)
 *   < 8 M☉ 백색 왜성 (핵붕괴 없음) · 8–~22 M☉ 중성자별 · 그 위 블랙홀 (실제로는 폭발 여부가 섬처럼 섞인다)
 */
export function remnantOf(mass: number): "wd" | "ns" | "bh" {
  if (mass < 8) return "wd";
  if (mass < 22) return "ns";
  return "bh";
}
/** 중성자별 질량 (M☉, 보기용: 1.25–1.9) · 블랙홀은 대략 헬륨 핵 질량 ≈ 0.3–0.45 M */
export function remnantMass(mass: number): number {
  const r = remnantOf(mass);
  if (r === "wd") return Math.min(1.3, 0.5 + 0.08 * mass);
  if (r === "ns") return 1.25 + ((mass - 8) / 14) * 0.6;
  return 0.35 * mass;
}
/** 슈바르츠실트 반지름 r_s = 2GM/c² = 2.953 km × (M/M☉) */
export const schwarzschildKm = (mSun: number) => 2.953 * mSun;
