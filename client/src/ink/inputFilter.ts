import { tuning } from "./penTuning";
import type { Point } from "./types";

/**
 * 필압 다듬기 — 펜에서 들어온 필압을 굵기 계산 전에 한 번 거른다.
 *
 *   시작: S Pen은 닿는 순간 필압이 0이거나 튀는 값이 온다. 처음 몇 점은 지금까지의 평균으로
 *         (perfect-freehand처럼) — 시작이 뭉툭한 덩어리나 바늘처럼 가늘게 되지 않는다.
 *   중간: 지수 평균(EMA)으로 떨림만 걷어낸다 — 필압 센서의 잔떨림이 굵기 물결로 보이지 않게.
 *   끝:   떼기 직전 수십 ms 동안 필압이 뚝 떨어져 획 끝에 가는 꼬리가 붙는다. 마지막 endGuardMs 동안은
 *         그 직전 필압의 endKeep 배 아래로 내려가지 않게 받친다 (자연스러운 가늘어짐은 남는다).
 *
 * 필압이 없는 입력(마우스·손가락 = 0.5 고정)은 그대로 지나간다.
 */
export function createPressureFilter(): {
  push(p: number): number;
} {
  let n = 0;
  let avg = 0;
  let ema = -1;
  return {
    push(raw) {
      const t = tuning().input;
      const p = raw < 0 ? 0 : raw > 1 ? 1 : raw;
      n += 1;
      avg += (p - avg) / n;
      if (n <= t.startAvgPoints) {
        // 시작: 지금까지의 평균 (0으로 시작해도 곧 실제 필압에 맞춰진다)
        ema = Math.max(p, avg);
        return ema;
      }
      const a = Math.min(1, Math.max(0.02, t.pressureEma));
      ema = ema < 0 ? p : ema + (p - ema) * a;
      return ema;
    },
  };
}

/** 획 끝 받치기 — 떼기 직전에 뚝 떨어진 필압을 끌어올린다 (점 목록을 새로 만들어 돌려준다) */
export function guardStrokeEnd(points: readonly Point[]): Point[] {
  const { endGuardMs, endKeep } = tuning().input;
  const n = points.length;
  if (n < 3 || endGuardMs <= 0) return [...points];
  const last = points[n - 1] as Point;
  const from = last.t - endGuardMs;
  // 받칠 구간 바로 앞의 필압 = 기준
  let i = n - 1;
  while (i > 0 && (points[i] as Point).t > from) i--;
  if (i <= 0) return [...points];
  const ref = (points[i] as Point).p;
  const floor = ref * Math.min(1, Math.max(0, endKeep));
  return points.map((p, k) => (k > i && p.p < floor ? { ...p, p: floor } : p));
}
