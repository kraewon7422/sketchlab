import type { ReactNode } from "react";

/** 정리 상자의 저장 상태 — 탭마다 칸 하나 */
export type Tab = "kakeya" | "kakeya4" | "sofa" | "hat" | "riemann" | "clt" | "buffon" | "basel" | "fta" | "napoleon" | "pick";

type P2 = [number, number];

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
  /** "line" = 예전 저장값 (그때의 기본 보기) → 영점 지도로 연다. Z(t) 그래프는 "zt". */
  view: "plane" | "zt" | "color" | "primes" | "line";
  /** 임계선 그래프의 t 끝 */
  T: number;
  /** 소수 그래프의 x 끝 (10^logX) */
  logX: number;
}
/** 중심극한정리 — 주사위 n개 합을 count번 (씨앗으로 다시 만든다) */
export interface CltState {
  n: number;
  count: number;
  seed: number;
}
/** 뷔퐁의 바늘 — 바늘 길이 L (선 간격 1), count개 */
export interface BuffonState {
  L: number;
  count: number;
  seed: number;
}
/** 바젤 문제 — 항 n개 */
export interface BaselState {
  n: number;
}
/** 대수학의 기본 정리 — 다항식 예시 · 원 반지름 R */
export interface FtaState {
  poly: string;
  R: number;
}
/** 나폴레옹 정리 — 꼭짓점 세 개 (상자 안 비율 0~1) */
export interface NapoleonState {
  T: [P2, P2, P2];
  outward: boolean;
}
/** 픽의 정리 — 격자 다각형 꼭짓점 */
export interface PickState {
  P: P2[];
}
export interface TheoremState {
  tab: Tab;
  k: KakeyaState;
  k4: Kakeya4State;
  s: SofaState;
  h: HatState;
  r: RiemannState;
  cl: CltState;
  bu: BuffonState;
  ba: BaselState;
  ft: FtaState;
  na: NapoleonState;
  pk: PickState;
}

export const DEFAULTS: TheoremState = {
  tab: "kakeya",
  k: { n: 4, dir: 75, all: false },
  k4: { w: 0.4, spin: 30 },
  s: { kind: "gerver", u: 0.5, frame: "hall" },
  h: { level: 3, mirror: true, meta: false },
  r: { view: "plane", T: 50, logX: 4 },
  cl: { n: 2, count: 500, seed: 1 },
  bu: { L: 0.8, count: 300, seed: 1 },
  ba: { n: 10 },
  ft: { poly: "cubic", R: 1.2 },
  na: { T: [[0.28, 0.78], [0.74, 0.7], [0.45, 0.28]], outward: true },
  pk: { P: [[1, 1], [7, 2], [6, 5], [3, 6], [2, 4]] },
};

export type SetFn<T> = (patch: Partial<T>, done: boolean, label: string) => void;
export interface ViewProps<T> {
  W: number;
  interactive: boolean;
  st: T;
  set: SetFn<T>;
  /** (예전) 정리 고르기 알약 줄 — 이제 상자마다 정리 하나라 쓰지 않는다 */
  tabs?: ReactNode;
}
