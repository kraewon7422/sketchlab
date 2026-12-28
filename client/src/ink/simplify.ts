import { tuning } from "./penTuning";
import type { Point } from "./types";

/**
 * Ramer-Douglas-Peucker 폴리라인 단순화 — 모양 + 필압 + 시간을 함께 지킨다.
 *
 * 포인터 이벤트는 1~2px 간격으로 쏟아지므로 그대로 그리면 path 데이터가 비대해지고
 * 리렌더가 느려진다. 사람 눈에 차이가 없는 점을 걷어낸다.
 *
 * v2 (2026-12-29): 예전에는 x·y만 봐서, 곧은 획이면 필압이 바뀐 점까지 버렸다 (실측: 241점 → 9점,
 * 만년필 굵기가 펜을 떼는 순간 최대 79 % 바뀜). 이제 "빼도 되는 점"은
 *   위치 오차 ≤ epsilon  그리고  필압 오차 ≤ pressureTol  그리고  시각 오차 ≤ timeTolMs
 * 를 모두 만족할 때만 — 쓰는 동안 본 굵기(필압·속도)가 저장된 획에서도 그대로다.
 *
 * ⚠️ 원본은 절대 건드리지 않는다 (§12.4). 여기서 나온 결과는 "그리기용"이다.
 * 재귀가 아니라 명시적 스택 — 아주 긴 획에서도 스택이 터지지 않는다.
 */
/**
 * 획을 줄일 때의 허용 오차 (월드 px) — 그릴 때의 확대 배율 k에 맞춘다.
 * 화면에서 0.6px 이하로만 어긋나게: 크게 확대해 쓴 획은 그만큼 촘촘히 남는다 (축소해 쓴 획은 0.6 그대로).
 */
export function simplifyEpsilonAt(k: number, base = tuning().simplify.epsilonPx): number {
  return base / Math.max(1, k);
}

export interface SimplifyTolerance {
  /** 필압 허용 오차 (0~1). 0 이하 = 필압 보지 않음 */
  pressure?: number;
  /** 시각 허용 오차 (ms). 0 이하 = 시각 보지 않음 */
  time?: number;
}

export function simplifyRDP(points: readonly Point[], epsilon: number, tol: SimplifyTolerance = {}): Point[] {
  if (points.length <= 2 || epsilon <= 0) return [...points];
  const pTol = tol.pressure ?? 0;
  const tTol = tol.time ?? 0;

  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: Array<[number, number]> = [[0, points.length - 1]];

  while (stack.length > 0) {
    const range = stack.pop();
    if (!range) break;
    const [startIdx, endIdx] = range;
    if (endIdx <= startIdx + 1) continue;

    const start = points[startIdx];
    const end = points[endIdx];
    if (!start || !end) continue;

    let worstIdx = -1;
    let worst = -1;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lenSq = dx * dx + dy * dy;

    for (let i = startIdx + 1; i < endIdx; i++) {
      const p = points[i];
      if (!p) continue;
      // 오차를 각 허용치로 나눠 "몇 배 넘었나"로 비교 — 1을 넘으면 남겨야 한다
      let e = perpendicularDistance(p, start, end) / epsilon;
      if (pTol > 0 || tTol > 0) {
        // 직선 위 어디쯤인가 (사영) → 그 자리에서 이어 붙였을 때의 필압·시각
        const u = lenSq > 0 ? Math.min(1, Math.max(0, ((p.x - start.x) * dx + (p.y - start.y) * dy) / lenSq)) : (i - startIdx) / (endIdx - startIdx);
        if (pTol > 0) e = Math.max(e, Math.abs(p.p - (start.p + (end.p - start.p) * u)) / pTol);
        if (tTol > 0) e = Math.max(e, Math.abs(p.t - (start.t + (end.t - start.t) * u)) / tTol);
      }
      if (e > worst) {
        worst = e;
        worstIdx = i;
      }
    }

    if (worst > 1 && worstIdx > 0) {
      keep[worstIdx] = 1;
      stack.push([startIdx, worstIdx], [worstIdx, endIdx]);
    }
  }

  const out: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (keep[i] === 1 && p) out.push(p);
  }
  return out;
}

/**
 * 저장용 단순화 — 지금 가중치의 허용 오차로 (모양·필압·시각).
 * widths: 점마다 그려지는 굵기 배율 (있으면 필압 대신 이것으로 허용 오차를 잰다 — 만년필).
 * keepTailPx: 끝에서 이 길이만큼은 1.5px 간격으로 촘촘히 남긴다 — 만년필 끝의 튕기는 가늘어짐은
 * 굵기가 곡선으로 줄어서, 점이 드물면 쓰는 동안 본 끝 모양과 달라진다.
 */
export function simplifyStroke(points: readonly Point[], k: number, keepTailPx = 0, widths?: readonly number[]): Point[] {
  const s = tuning().simplify;
  const tol = { pressure: s.pressureTol, time: s.timeTolMs };
  if (widths && widths.length === points.length) {
    // 굵기를 따로 계산하는 펜(만년필): 필압 대신 "그려지는 굵기"가 어긋나지 않게 고른다.
    // 같은 자리에 굵기를 넣은 사본으로 고른 뒤, 원래 점(필압)을 돌려준다.
    const keyed = points.map((p, i) => ({ ...p, p: widths[i] as number, i }));
    return simplifyStroke(keyed, k, keepTailPx).map((q) => points[(q as Point & { i: number }).i] as Point);
  }
  if (keepTailPx <= 0 || points.length < 3) return simplifyRDP(points, simplifyEpsilonAt(k), tol);
  let i = points.length - 1;
  let run = 0;
  while (i > 0 && run < keepTailPx) {
    run += Math.hypot((points[i] as Point).x - (points[i - 1] as Point).x, (points[i] as Point).y - (points[i - 1] as Point).y);
    i--;
  }
  const head = simplifyRDP(points.slice(0, i + 1), simplifyEpsilonAt(k), tol);
  const tail: Point[] = [];
  let last = head[head.length - 1] as Point;
  for (let j = i + 1; j < points.length; j++) {
    const p = points[j] as Point;
    if (j === points.length - 1 || Math.hypot(p.x - last.x, p.y - last.y) >= 1.5) {
      tail.push(p);
      last = p;
    }
  }
  return [...head, ...tail];
}

/**
 * 점에서 직선 start-end 까지의 수직 거리.
 *
 * distanceToSegment 와 달리 선분이 아니라 무한직선 기준이다 —
 * RDP는 "이 구간을 직선으로 대체했을 때의 오차"를 재는 것이므로 이쪽이 맞다.
 * start와 end가 같은 점이면 직선이 정의되지 않으므로 점 사이 거리로 폴백한다.
 */
function perpendicularDistance(p: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) return Math.hypot(p.x - start.x, p.y - start.y);

  const cross = Math.abs(dx * (start.y - p.y) - (start.x - p.x) * dy);
  return cross / Math.sqrt(lenSq);
}
