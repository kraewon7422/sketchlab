/**
 * 광합성 속도 — C3 식물 잎의 Farquhar–von Caemmerer–Berry 모형 (Planta 149:78, 1980).
 *   A = min(Ac, Aj) − Rd
 *   Ac = Vcmax·(Ci − Γ*) / (Ci + Kc(1 + O/Ko))        루비스코(CO₂)가 모자랄 때
 *   Aj = J·(Ci − Γ*) / (4Ci + 8Γ*)                     빛(명반응이 만드는 ATP·NADPH)이 모자랄 때
 *   J: 빛 세기 I에 대한 비직각 쌍곡선 θJ² − (αI + Jmax)J + αI·Jmax = 0 의 작은 근
 * 온도: Kc, Ko, Γ*, Rd는 Bernacchi et al. 2001 (Plant Cell Environ 24:253),
 *       Vcmax, Jmax는 꼭짓점 있는 아레니우스 식 (Medlyn et al. 2002, Plant Cell Environ 25:1167).
 * 잎 안 CO₂ 농도는 바깥의 0.7배로 둔다 (Ci/Ca ≈ 0.7, 보통의 C3 잎).
 * 단위: A, Vcmax, J — µmol m⁻² s⁻¹ · I — µmol 광자 m⁻² s⁻¹ · CO₂ — ppm (µmol/mol) · T — °C
 */

const R = 8.314;
const VCMAX25 = 60;
const JMAX25 = 120;
const RD25 = 1.0;
const ALPHA = 0.3; // 흡수한 광자당 전자 (유효)
const THETA = 0.7;
const O2 = 210; // mmol/mol

const arr = (v25: number, Ea: number, T: number) => v25 * Math.exp((Ea * (T - 25)) / (298.15 * R * (T + 273.15)));
/** 꼭짓점 있는 아레니우스 (높은 온도에서 효소가 망가진다) */
function peaked(v25: number, Ea: number, T: number, Hd = 200000, dS = 650): number {
  const Tk = T + 273.15;
  const T0 = 298.15;
  return (v25 * Math.exp((Ea * (Tk - T0)) / (T0 * R * Tk)) * (1 + Math.exp((T0 * dS - Hd) / (T0 * R)))) / (1 + Math.exp((Tk * dS - Hd) / (Tk * R)));
}

export interface PhotoOut {
  A: number;
  Ac: number;
  Aj: number;
  J: number;
  Jmax: number;
  Rd: number;
  /** 무엇이 속도를 정하나 */
  limit: "light" | "co2" | "temp";
}

export function photoRate(I: number, Ca: number, T: number): PhotoOut {
  const Ci = 0.7 * Ca;
  const Kc = arr(404.9, 79430, T);
  const Ko = arr(278.4, 36380, T);
  const G = arr(42.75, 37830, T);
  const Rd = arr(RD25, 46390, T);
  const Vc = peaked(VCMAX25, 65330, T);
  const Jmax = peaked(JMAX25, 43540, T);
  const aI = ALPHA * Math.max(0, I);
  const J = (aI + Jmax - Math.sqrt((aI + Jmax) ** 2 - 4 * THETA * aI * Jmax)) / (2 * THETA);
  const Ac = (Vc * (Ci - G)) / (Ci + Kc * (1 + O2 / Ko));
  const Aj = (J * (Ci - G)) / (4 * Ci + 8 * G);
  const A = Math.min(Ac, Aj) - Rd;
  // 온도가 최적에서 많이 벗어나 효소가 느리면 '온도'가 제한 요인
  const tf = peaked(1, 65330, T) / peaked(1, 65330, OPT_T);
  const limit: PhotoOut["limit"] = tf < 0.55 ? "temp" : Aj < Ac ? "light" : "co2";
  return { A, Ac, Aj, J, Jmax, Rd, limit };
}

/** Vcmax가 가장 큰 온도 (°C) — 루비스코의 최적 온도 */
export const OPT_T = (() => {
  let best = 25;
  let bv = 0;
  for (let T = 0; T <= 50; T += 0.1) {
    const v = peaked(1, 65330, T);
    if (v > bv) {
      bv = v;
      best = T;
    }
  }
  return best;
})();

/**
 * 명반응의 상대 빠르기 (0..1) — 전자 흐름 J / Jmax(25 °C).
 * 애니메이션 속도에 쓴다.
 */
export function lightSpeed(I: number, T: number): number {
  const J = photoRate(I, 400, T).J;
  return Math.max(0, Math.min(1.2, J / JMAX25));
}

/** 캘빈 회로 한 바퀴(CO₂ 3개 → G3P 1개)에 드는 것 — 교과서 값 */
export const CALVIN_PER_G3P = { co2: 3, atp: 9, nadph: 6, rubp: 3, pga: 6 } as const;
