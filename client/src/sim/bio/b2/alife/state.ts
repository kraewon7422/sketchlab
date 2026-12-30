import type { GSPreset } from "./grayscott";

/** 인공 생명 주제들의 저장 상태 (JSON) — 보기 파일과 떨어뜨려 둔다 */

export interface LeniaState {
  mu: number;
  sigma: number;
  play: boolean;
  /** "orbium"은 예전에 저장된 상자 — "one"과 같다 */
  start: "one" | "orbium" | "flock" | "soup";
  seed: number;
  /** 생물 종 코드 (leniaSpecies.ts) — 없으면 오비움 */
  species?: string;
}
export const LENIA_DEFAULTS: LeniaState = { mu: 0.15, sigma: 0.015, play: true, start: "flock", seed: 1, species: "O2u" };

export interface SlimeState {
  seed: number;
  play: boolean;
  showPath: boolean;
  /** 두 번째 먹이가 놓인 미로 칸 (null = 오른쪽 아래 끝) */
  goal: number | null;
}
export const SLIME_DEFAULTS: SlimeState = { seed: 3, play: true, showPath: false, goal: null };

export interface TuringState {
  preset: GSPreset["key"];
  F: number;
  k: number;
  play: boolean;
  seed: number;
}
export const TURING_DEFAULTS: TuringState = { preset: "zebra", F: 0.029, k: 0.057, play: true, seed: 1 };
