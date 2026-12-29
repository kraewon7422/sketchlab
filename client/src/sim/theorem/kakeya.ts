/**
 * 카케야 바늘 문제 · 베시코비치 집합.
 *   2차원: 길이 1인 바늘을 모든 방향으로 담는 집합은 넓이를 얼마든지 작게 할 수 있다 (Besicovitch 1919/1928).
 *     여기서는 페론 나무(Perron tree, 1928; Schoenberg 1962의 정리)로 그린다:
 *     삼각형을 2ⁿ 조각으로 잘라 이웃끼리 겹치도록 밀면, 방향은 그대로인데 넓이가 줄어든다.
 *   그런데 "차원"은 줄일 수 없다 — 2차원 카케야 집합의 하우스도르프 차원은 2 (Davies 1971).
 *   3차원: Hong Wang & Joshua Zahl, "Volume estimates for unions of convex sets, and the Kakeya set conjecture
 *     in three dimensions" (2025, https://arxiv.org/abs/2502.17655) — ℝ³의 모든 카케야 집합은 민코프스키·하우스도르프 차원이 3.
 *     (부피는 0일 수 있지만 "얇아질" 수는 없다.)
 *   4차원: 2026년 OpenAI 모델이 낸 논문들 가운데 증명이 나왔다 (Quanta Magazine 2026.12 보도) — 그림은 Kakeya4View.
 */

export interface Tri {
  /** 밑변 왼쪽·오른쪽 x (y = 0), 꼭짓점 (ax, h) */
  x0: number;
  x1: number;
  ax: number;
}

/**
 * 페론 나무: 밑변 [0, 1], 높이 h, 꼭짓점 (1/2, h)인 삼각형을 2ⁿ개로 나눠
 * 아래에서부터 둘씩 묶어 겹친다 — 두 묶음의 바깥 변이 높이 α·h에서 만나도록 오른쪽 묶음을 왼쪽으로 민다.
 */
export function perronTree(n: number, alpha: number): Tri[] {
  const N = 1 << n;
  // 각 조각: 밑변 [i/N, (i+1)/N], 꼭짓점 (1/2, h) — 방향 집합은 조각마다 다르고, 평행이동해도 그대로
  const shift = new Float64Array(N);
  // 묶음의 "핵심 삼각형" 밑변 [l, r] (평행이동 반영)
  const build = (lo: number, hi: number): [number, number] => {
    if (hi - lo === 1) return [lo / N + shift[lo]!, (lo + 1) / N + shift[lo]!];
    const mid = (lo + hi) >> 1;
    const L = build(lo, mid);
    const R = build(mid, hi);
    // 오른쪽 묶음을 왼쪽 묶음 바로 옆에 붙인 뒤 (1−α)·(전체 폭)만큼 왼쪽으로
    const gap = R[0] - L[1];
    const d = gap + (1 - alpha) * (R[1] - gap - L[0]);
    for (let i = mid; i < hi; i++) shift[i] = shift[i]! - d;
    return [L[0], R[1] - d];
  };
  build(0, N);
  const tris: Tri[] = [];
  for (let i = 0; i < N; i++) tris.push({ x0: i / N + shift[i]!, x1: (i + 1) / N + shift[i]!, ax: 0.5 + shift[i]! });
  return tris;
}

/** 삼각형들의 합집합 넓이 — 가로줄마다 구간을 합쳐 잰다 */
export function unionArea(tris: Tri[], h = 1, rows = 600): number {
  let area = 0;
  for (let j = 0; j < rows; j++) {
    const y = ((j + 0.5) / rows) * h;
    const k = y / h;
    const iv = tris.map((t) => [t.x0 + (t.ax - t.x0) * k, t.x1 + (t.ax - t.x1) * k] as [number, number]).sort((a, b) => a[0] - b[0]);
    let len = 0;
    let cs = -Infinity;
    let ce = -Infinity;
    for (const [a, b] of iv) {
      if (a > ce) {
        if (ce > cs) len += ce - cs;
        cs = a;
        ce = b;
      } else ce = Math.max(ce, b);
    }
    if (ce > cs) len += ce - cs;
    area += len * (h / rows);
  }
  return area;
}

/** 단계 n에서 쓰는 겹침 높이 α — 넓이가 가장 작아지는 값을 수치로 찾아 맞춘 식 (n = 1…12에서 최적 ±0.01) */
export const perronAlpha = (n: number) => 1 - 2 / (n + 5);
