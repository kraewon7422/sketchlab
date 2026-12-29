/**
 * 사람 몸 주제들의 저장 상태 (JSON) 와 처음 값 — 보기 파일(*View.tsx)과 떨어뜨려 둔다
 * (index.ts가 이것만 읽어야 lazy 보기가 처음 꾸러미에 끌려 들어가지 않는다).
 * 새 칸은 늘 선택(optional)으로 더한다 — 예전 노트도 열려야 한다.
 */

export interface HeartState {
  /** 심박수 (회/분) */
  hr: number;
  view: "wiggers" | "pv";
}
export const HeartDefaults: HeartState = { hr: 72, view: "wiggers" };

export interface HbState {
  T: number;
  pH: number;
  pco2: number;
  bpg: number;
  /** 조직의 산소 분압 (mmHg) */
  tissue: number;
  mb: boolean;
  fetal: boolean;
}
export const HbDefaults: HbState = { T: 37, pH: 7.4, pco2: 40, bpg: 5, tissue: 40, mb: false, fetal: false };

export interface GluState {
  sc: "meal" | "fast" | "exercise";
  cond: "normal" | "t1" | "t2";
}
export const GluDefaults: GluState = { sc: "meal", cond: "normal" };

export interface ImmState {
  mode: "boost" | "vaccine";
  /** 두 번째 만남(2차 노출 · 감염)의 날 */
  day2: number;
}
export const ImmDefaults: ImmState = { mode: "boost", day2: 30 };

export interface SirState {
  R0: number;
  /** 백신 맞은 비율 0..0.9 */
  vacc: number;
  /** 감염 기간 (일) */
  tau: number;
  seed: number;
}
export const SirDefaults: SirState = { R0: 2.5, vacc: 0, tau: 7, seed: 1 };
