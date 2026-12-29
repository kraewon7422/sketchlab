/**
 * 효소 반응 속도 — 미카엘리스–멘텐과 저해, 온도·pH.
 *   v = Vmax·[S] / (Km + [S])   (Michaelis & Menten 1913; Briggs & Haldane 1925)
 *   라인웨버–버크: 1/v = (Km/Vmax)·(1/[S]) + 1/Vmax   (Lineweaver & Burk 1934)
 *   저해 (Cornish-Bowden, "Fundamentals of Enzyme Kinetics", 4th ed., ch.6):
 *     경쟁적     Km,app = Km(1+[I]/Ki),  Vmax 그대로
 *     비경쟁적   Vmax,app = Vmax/(1+[I]/Ki), Km 그대로 (순수 비경쟁 — 다른 자리에 붙는다)
 *     반경쟁적   둘 다 1/(1+[I]/Ki)배 (ES에만 붙는다)
 *   온도: 반응 속도는 아레니우스 식으로 오르고, 높은 온도에서 단백질이 풀려(변성) 활성이 떨어진다
 *         a(T) ∝ exp(−Ea/RT) · 1/(1+exp((T−Tm)/w))   (Daniel & Danson 2010, Trends Biochem Sci 35:584 의 단순형)
 *   pH: 두 이온화 자리 모형 a = 1/(1 + 10^(pKa1−pH) + 10^(pH−pKa2))  (Dixon 1953)
 */

export type Inhib = "none" | "comp" | "noncomp" | "uncomp";

export interface Kin {
  Vmax: number;
  Km: number;
}

export function mm(S: number, k: Kin): number {
  return S <= 0 ? 0 : (k.Vmax * S) / (k.Km + S);
}

/** 저해제가 있을 때 겉보기 Vmax, Km */
export function apparent(k: Kin, type: Inhib, I: number, Ki: number): Kin {
  const a = 1 + Math.max(0, I) / Math.max(1e-9, Ki);
  if (type === "comp") return { Vmax: k.Vmax, Km: k.Km * a };
  if (type === "noncomp") return { Vmax: k.Vmax / a, Km: k.Km };
  if (type === "uncomp") return { Vmax: k.Vmax / a, Km: k.Km / a };
  return { ...k };
}

/** 라인웨버–버크 점 (1/[S], 1/v) */
export function lbPoint(S: number, k: Kin): [number, number] {
  return [1 / S, 1 / mm(S, k)];
}

/** 라인웨버–버크 직선의 기울기·y절편·x절편 */
export function lbLine(k: Kin): { slope: number; yInt: number; xInt: number } {
  return { slope: k.Km / k.Vmax, yInt: 1 / k.Vmax, xInt: -1 / k.Km };
}

export interface EnzymeKind {
  key: "pepsin" | "amylase" | "trypsin";
  ko: string;
  en: string;
  pKa1: number;
  pKa2: number;
  /** 변성 중간 온도 (°C) */
  Tm: number;
}

// 최적 pH: 펩신 ≈2 (위), 침 아밀레이스 ≈6.8 (입), 트립신 ≈8 (작은창자) — 교과서 값에 맞춘 pKa
export const ENZYMES: EnzymeKind[] = [
  { key: "pepsin", ko: "펩신", en: "Pepsin", pKa1: 1.0, pKa2: 3.0, Tm: 46 },
  { key: "amylase", ko: "아밀레이스", en: "Amylase", pKa1: 5.6, pKa2: 8.0, Tm: 46 },
  { key: "trypsin", ko: "트립신", en: "Trypsin", pKa1: 6.9, pKa2: 9.1, Tm: 47 },
];

const R = 8.314;
const EA = 55e3; // J/mol — 흔한 효소 반응의 활성화 에너지 크기
const WIDTH = 2.2; // °C

function rawTemp(T: number, Tm: number): number {
  const K = T + 273.15;
  return Math.exp(-EA / (R * K)) / (1 + Math.exp((T - Tm) / WIDTH));
}

const peakCache = new Map<number, number>();
function peakTemp(Tm: number): number {
  let m = peakCache.get(Tm);
  if (m === undefined) {
    m = 0;
    for (let T = 0; T <= 80; T += 0.1) m = Math.max(m, rawTemp(T, Tm));
    peakCache.set(Tm, m);
  }
  return m;
}

/** 온도에 따른 상대 활성 (최대 1) */
export function tempActivity(T: number, Tm = 46): number {
  return rawTemp(T, Tm) / peakTemp(Tm);
}

/** pH에 따른 상대 활성 (최대 1) */
export function phActivity(pH: number, e: Pick<EnzymeKind, "pKa1" | "pKa2">): number {
  const f = (x: number) => 1 / (1 + Math.pow(10, e.pKa1 - x) + Math.pow(10, x - e.pKa2));
  const top = f((e.pKa1 + e.pKa2) / 2);
  return f(pH) / top;
}

/** 곡선의 최댓값 위치 (온도) */
export function optimumTemp(Tm = 46): number {
  let best = 0;
  let bv = -1;
  for (let T = 0; T <= 80; T += 0.1) {
    const v = rawTemp(T, Tm);
    if (v > bv) {
      bv = v;
      best = T;
    }
  }
  return best;
}
