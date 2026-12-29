/**
 * 개체군 성장 — 지수(J자) N = N₀e^{rt}, 로지스틱(S자) N = K / (1 + ((K−N₀)/N₀)e^{−rt}) (Verhulst 1838).
 * dN/dt = rN(1 − N/K) 은 N = K/2 에서 가장 크다 (변곡점).
 * 참고: Campbell Biology 12e, Ch. 53.
 */
export const expN = (N0: number, r: number, t: number): number => N0 * Math.exp(r * t);

export function logisticN(N0: number, r: number, K: number, t: number): number {
  return K / (1 + ((K - N0) / N0) * Math.exp(-r * t));
}

export const logisticRate = (N: number, r: number, K: number): number => r * N * (1 - N / K);

/** 변곡점 시각 (N = K/2) — N₀ < K/2 일 때만 양수 */
export const inflectionT = (N0: number, r: number, K: number): number => Math.log((K - N0) / N0) / r;
