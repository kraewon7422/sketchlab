import type { LVParams } from "./lv";
import type { Kind } from "./succession";

/** 생태 주제들의 저장 상태와 처음 값 (보기 파일과 떨어뜨려 둔다 — 목록이 보기를 끌어오지 않게) */

export interface PredatorState extends LVParams {
  x0: number;
  y0: number;
}
export const PredatorDefaults: PredatorState = { a: 1, b: 0.1, g: 1.5, d: 0.075, x0: 10, y0: 5 };

export interface GrowthState {
  r: number;
  K: number;
  N0: number;
}
export const GrowthDefaults: GrowthState = { r: 0.5, K: 600, N0: 10 };

export interface FoodWebState {
  removed: string[];
  /** 영양 단계 사이 에너지 전달 효율 (0.05–0.2) */
  eff: number;
}
export const FoodWebDefaults: FoodWebState = { removed: [], eff: 0.1 };

export interface CarbonState {
  /** 화석 연료 배출 GtC/년 */
  fossil: number;
  /** 산림 파괴(토지 이용) GtC/년 */
  defor: number;
}
export const CarbonDefaults: CarbonState = { fossil: 9.5, defor: 1.1 };

export interface NitrogenState {
  /** 강조한 과정 id ("" = 없음) */
  focus: string;
}
export const NitrogenDefaults: NitrogenState = { focus: "" };

export interface SuccessionState {
  kind: Kind;
  year: number;
  seed: number;
}
export const SuccessionDefaults: SuccessionState = { kind: "primary", year: 0, seed: 1 };
