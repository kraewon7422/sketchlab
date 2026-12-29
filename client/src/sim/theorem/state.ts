import type { ReactNode } from "react";

/** 정리 상자의 저장 상태 — 탭마다 칸 하나 */
export type Tab = "kakeya" | "kakeya4" | "sofa" | "hat" | "riemann";

export interface KakeyaState {
  /** 페론 나무 단계 (2ⁿ 조각) */
  n: number;
  /** 바늘 방향 (도, 0 = 오른쪽, 반시계) */
  dir: number;
  /** 세 묶음(120°씩)으로 모든 방향 덮기 */
  all: boolean;
}
/** 4차원 카케야 — 명제 그림 (증명 아님) */
export interface Kakeya4State {
  /** 4번째 축: 방향의 |w| 성분이 이 값 근처인 바늘을 강조 (0 ~ 1) */
  w: number;
  /** xw 평면 회전각 (도) */
  spin: number;
}
export interface SofaState {
  kind: "hammersley" | "gerver";
  /** 진행 0 → 1 (들어오기 · 돌기 · 나가기) */
  u: number;
  /** 소파 기준으로 보기 (복도가 돈다) */
  frame: "hall" | "sofa";
}
export interface HatState {
  level: number;
  /** 거울상(뒤집힌) 모자 강조 */
  mirror: boolean;
  /** 메타타일 경계 보이기 */
  meta: boolean;
}
export interface RiemannState {
  view: "line" | "color" | "primes";
  /** 임계선 그래프의 t 끝 */
  T: number;
  /** 소수 그래프의 x 끝 (10^logX) */
  logX: number;
}
export interface TheoremState {
  tab: Tab;
  k: KakeyaState;
  k4: Kakeya4State;
  s: SofaState;
  h: HatState;
  r: RiemannState;
}

export const DEFAULTS: TheoremState = {
  tab: "kakeya",
  k: { n: 4, dir: 75, all: false },
  k4: { w: 0.4, spin: 30 },
  s: { kind: "gerver", u: 0.5, frame: "hall" },
  h: { level: 3, mirror: true, meta: false },
  r: { view: "line", T: 50, logX: 4 },
};

export type SetFn<T> = (patch: Partial<T>, done: boolean, label: string) => void;
export interface ViewProps<T> {
  W: number;
  interactive: boolean;
  st: T;
  set: SetFn<T>;
  /** 정리 고르기 알약 줄 — 그림 바로 아래에 둔다 */
  tabs?: ReactNode;
}
