/**
 * 회색가지나방(Biston betularia)의 공업 암화 — 한 유전자 두 대립유전자.
 *   검은형(carbonaria) 대립유전자 C가 밝은형(typica) c에 대해 우성 (Cook 2003; van't Hof et al. 2016, Nature 534:102).
 *   q = C의 빈도. 하디–바인베르크로 짝짓기 → 새가 눈에 띄는 나방을 먹는다 (Kettlewell 1955 방사·재포획 실험).
 *   적합도 w = 1 − 포식 × |나방 밝기 − 나무껍질 밝기|  (눈에 잘 띌수록 많이 먹힌다).
 *   선택 뒤 q' = q·w_D / w̄,  w̄ = (1 − p²)·w_D + p²·w_L   (p = 1 − q).
 */

/** 저장되는 상태 */
export interface MothState {
  /** 0 = 깨끗한 숲 (밝은 지의류) → 1 = 매연에 그은 껍질 */
  bg: number;
  pred: number;
  /** 세대별 검은형 대립유전자(C) 빈도 */
  hist: number[];
  seed: number;
  hunt: boolean;
}

export const mothDefaults: MothState = { bg: 0.85, pred: 0.5, hist: [0.03], seed: 1, hunt: false };

export const TONE_DARK = 0.12;
export const TONE_LIGHT = 0.86;

/** 나무껍질 밝기 (0 = 그을음, 1 = 지의류 덮인 밝은 껍질). bg 0 = 깨끗한 숲 → 1 = 산업 매연 */
export const barkTone = (bg: number) => 0.84 - 0.72 * Math.max(0, Math.min(1, bg));

export function fitness(tone: number, bg: number, pred: number): number {
  return Math.max(0, 1 - pred * Math.abs(tone - barkTone(bg)));
}

/** 검은형(표현형) 빈도 = q² + 2pq */
export const darkPheno = (q: number) => 1 - (1 - q) * (1 - q);

/** 한 세대 (무한 집단, 결정론) */
export function nextQ(q: number, bg: number, pred: number): number {
  const p = 1 - q;
  const wd = fitness(TONE_DARK, bg, pred);
  const wl = fitness(TONE_LIGHT, bg, pred);
  const wbar = (1 - p * p) * wd + p * p * wl;
  if (wbar <= 0) return q;
  return Math.max(0, Math.min(1, (q * wd) / wbar));
}

/** 살아남은 나방 수로 다음 세대 q — 검은 개체 하나가 가진 C의 비율은 1/(1+p) (CC:Cc = q²:2pq) */
export function qFromSurvivors(q: number, darkAlive: number, lightAlive: number): number {
  const n = darkAlive + lightAlive;
  if (n === 0) return q;
  const p = 1 - q;
  return Math.max(0, Math.min(1, darkAlive / (1 + p) / n));
}

export function runQ(q0: number, gens: number, bg: number, pred: number): number[] {
  const out = [q0];
  let q = q0;
  for (let i = 0; i < gens; i++) {
    q = nextQ(q, bg, pred);
    out.push(q);
  }
  return out;
}
