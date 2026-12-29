/**
 * 생태계 천이 — 교과서식 단계 모형.
 *   1차 천이(맨 바위): 지의류 → 이끼 → 초본(풀) → 관목 → 양수림(소나무) → 음수림(참나무, 극상)
 *   2차 천이(산불·벌목 뒤, 흙이 남음): 초본부터 시작해 훨씬 빠르다.
 * 각 단계의 덮개 = 오르는 시그모이드 × (다음 단계 그늘에 밀려 내려가는 시그모이드), 합이 1을 넘으면 나눠 맞춘다.
 * 실제 1차 천이는 수백~천 년 넘게 걸린다 — 여기 연도는 보기 좋게 줄인 상대 시간.
 * 참고: Campbell Biology 12e §54.3, 고등학교 생명과학Ⅱ "군집의 천이".
 */
export type Kind = "primary" | "secondary";

export interface Stage {
  id: string;
  ko: string;
  en: string;
  color: string;
}

export const STAGES: Stage[] = [
  { id: "lichen", ko: "지의류", en: "Lichens", color: "#A3A380" },
  { id: "moss", ko: "이끼", en: "Mosses", color: "#7FA650" },
  { id: "herb", ko: "초본", en: "Grasses", color: "#B5CC5A" },
  { id: "shrub", ko: "관목", en: "Shrubs", color: "#5E9E4A" },
  { id: "pine", ko: "양수림", en: "Sun trees", color: "#3F7D5A" },
  { id: "oak", ko: "음수림", en: "Shade trees", color: "#1F5B3A" },
];

// [오르는 시각, 밀려나는 시각, 밀려날 때 남는 비율] — 년
const TIMING: Record<Kind, Array<[number, number, number]>> = {
  primary: [
    [12, 55, 0.04],
    [40, 95, 0.06],
    [80, 150, 0.15],
    [130, 200, 0.2],
    [180, 260, 0.25],
    [240, 1e9, 0],
  ],
  secondary: [
    [-100, -60, 0],
    [-100, -60, 0],
    [3, 35, 0.12],
    [22, 70, 0.18],
    [55, 125, 0.25],
    [110, 1e9, 0],
  ],
};

const sig = (x: number) => 1 / (1 + Math.exp(-x));

/** 단계별 덮개 (0..1, 합 ≤ 1) */
export function cover(kind: Kind, t: number): number[] {
  const w = TIMING[kind].map(([a, b, keep], i) => {
    if (kind === "secondary" && i < 2) return 0;
    return sig((t - a) / 6) * (1 - (1 - keep) * sig((t - b) / 9));
  });
  const sum = w.reduce((x, y) => x + y, 0);
  return w.map((v) => (sum > 1 ? v / sum : v));
}

/** 지금 가장 많이 덮은 단계 (−1 = 맨땅) */
export function dominant(kind: Kind, t: number): number {
  const c = cover(kind, t);
  let best = -1;
  let bv = 0.15;
  c.forEach((v, i) => {
    if (v > bv) {
      bv = v;
      best = i;
    }
  });
  return best;
}

/** 땅에 닿는 빛 (0..1) — 키 큰 식물이 많을수록 어두워진다 */
export function groundLight(kind: Kind, t: number): number {
  const c = cover(kind, t);
  const shade = c[2]! * 0.1 + c[3]! * 0.35 + c[4]! * 0.6 + c[5]! * 0.88;
  return Math.max(0.05, 1 - shade);
}

/** 흙 깊이 (0..1) — 1차는 맨 바위(0)에서 풍화·유기물로 조금씩, 2차는 흙이 남아 있다 */
export function soilDepth(kind: Kind, t: number): number {
  const base = kind === "primary" ? 0 : 0.7;
  return Math.min(1, base + (1 - base) * (1 - Math.exp(-Math.max(0, t) / (kind === "primary" ? 140 : 90))));
}

/** 숲(양수림 + 음수림 덮개 > 0.5)이 되는 첫 해 */
export function forestYear(kind: Kind): number {
  for (let t = 0; t <= 400; t += 1) {
    const c = cover(kind, t);
    if (c[4]! + c[5]! > 0.5) return t;
  }
  return Infinity;
}
