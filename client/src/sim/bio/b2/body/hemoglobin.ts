/**
 * 산소–헤모글로빈 해리 곡선 — Hill 식  S = Pⁿ / (Pⁿ + P50ⁿ),  n ≈ 2.7.
 * 표준 조건(37 °C, pH 7.4, Pco₂ 40 mmHg, 2,3-BPG 5 mM)에서 P50 = 26.8 mmHg.
 * 오른쪽 이동(P50 증가) 계수 — 로그(밑 10) P50의 변화:
 *   pH:   ∂logP50/∂pH = −0.48   (보어 효과)          Severinghaus JW (1979) J Appl Physiol 46:599
 *   온도: ∂logP50/∂T  = +0.024 /°C                   Severinghaus 1979
 *   CO₂:  ∂logP50/∂logPco₂ = +0.06 (pH 고정, 카바미노)  Kelman GR (1966) J Appl Physiol 21:1375 · Dash & Bassingthwaighte (2010) Ann Biomed Eng 38:1683
 *   2,3-BPG: ≈ +0.038 /mM (근사, 정상 근처에서)     Dash & Bassingthwaighte 2010 (그림 3의 기울기에서 어림)
 * 미오글로빈: P50 ≈ 2.8 mmHg, n = 1 (쌍곡선) · 태아 헤모글로빈(HbF): P50 ≈ 19 mmHg (2,3-BPG와 덜 붙는다).
 */

export interface HbCond {
  /** °C */
  T: number;
  pH: number;
  /** mmHg */
  pco2: number;
  /** mM */
  bpg: number;
}

export const STD: HbCond = { T: 37, pH: 7.4, pco2: 40, bpg: 5 };
export const P50_STD = 26.8;
export const HILL_N = 2.7;

export function p50(c: HbCond): number {
  const d = -0.48 * (c.pH - 7.4) + 0.024 * (c.T - 37) + 0.06 * Math.log10(Math.max(1, c.pco2) / 40) + 0.038 * (c.bpg - 5);
  return P50_STD * Math.pow(10, d);
}

/** 포화도 0..1 */
export function hill(P: number, P50: number, n = HILL_N): number {
  if (P <= 0) return 0;
  const a = Math.pow(P, n);
  return a / (a + Math.pow(P50, n));
}

export const MB_P50 = 2.8;
export const HBF_P50 = 19;
