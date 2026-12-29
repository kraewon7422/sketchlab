/**
 * 수학 정리 — 고전 정리 6개의 계산 (화면 없음, 시험 가능).
 *   중심극한정리 · 뷔퐁의 바늘 · 바젤 문제 · 대수학의 기본 정리 · 나폴레옹 정리 · 픽의 정리
 * 난수는 씨앗이 있는 mulberry32 — 저장은 개수만 하고 같은 그림을 다시 만든다.
 */

export type P2 = [number, number];

/** 씨앗 있는 난수 (0 ≤ r < 1) */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── 중심극한정리: 주사위 n개의 합을 count번 → 합별 횟수 (n ~ 6n)
export interface DiceRun {
  n: number;
  seed: number;
  count: number;
  hist: number[];
  next: () => number;
}
/** 이어서 굴릴 수 있는 기록 — 같은 (n, seed)면 diceSums와 같은 순서 */
export function diceRun(n: number, seed = 1): DiceRun {
  return { n, seed, count: 0, hist: new Array<number>(5 * n + 1).fill(0), next: rng(seed * 7919 + n) };
}
/** count가 될 때까지 더 굴린다 */
export function rollTo(run: DiceRun, count: number): void {
  for (; run.count < count; run.count++) {
    let s = 0;
    for (let k = 0; k < run.n; k++) s += 1 + Math.floor(run.next() * 6);
    run.hist[s - run.n]! += 1;
  }
}
export function diceSums(n: number, count: number, seed = 1): number[] {
  const run = diceRun(n, seed);
  rollTo(run, count);
  return run.hist;
}
/** 주사위 n개 합의 평균·분산 (한 개: 3.5, 35/12) */
export const diceMean = (n: number) => 3.5 * n;
export const diceVar = (n: number) => (35 / 12) * n;
/** 정규분포 밀도 */
export const normalPdf = (x: number, mu: number, v: number) => Math.exp(-((x - mu) ** 2) / (2 * v)) / Math.sqrt(2 * Math.PI * v);

// ── 뷔퐁의 바늘: 간격 1인 평행선, 바늘 길이 L ≤ 1. 걸칠 확률 = 2L/π
export interface Needle {
  x: number;
  y: number;
  a: number;
  hit: boolean;
}
/** 너비 w, 높이 h(선 간격 단위)인 바닥에 바늘 count개 */
export function throwNeedles(count: number, L: number, w: number, h: number, seed = 1): Needle[] {
  const r = rng(seed * 104729 + 3);
  const out: Needle[] = [];
  for (let i = 0; i < count; i++) {
    const x = r() * w;
    // 줄 간격의 정수 배 범위에서 뽑아야 줄과의 위치가 고르다 (아니면 π 추정이 치우친다)
    const y = r() * Math.max(1, Math.floor(h));
    const a = r() * Math.PI;
    const dy = (L / 2) * Math.sin(a);
    out.push({ x, y, a, hit: Math.floor(y - dy) !== Math.floor(y + dy) });
  }
  return out;
}
/** 걸친 비율로 π 추정: π ≈ 2L·N / C (걸친 게 없으면 NaN) */
export const buffonPi = (L: number, n: number, hits: number) => (hits > 0 ? (2 * L * n) / hits : NaN);

// ── 바젤 문제: Σ 1/k² (k = 1..n) → π²/6
export function baselSum(n: number): number {
  let s = 0;
  for (let k = n; k >= 1; k--) s += 1 / (k * k); // 작은 항부터 더해 반올림 오차 줄이기
  return s;
}
export const BASEL = (Math.PI * Math.PI) / 6;

// ── 대수학의 기본 정리: 원 |z| = R 의 상 p(z)가 0을 몇 번 감는가 = 원 안 근의 수
export interface PolyPreset {
  key: string;
  ko: string;
  en: string;
  roots: P2[];
}
export const POLYS: PolyPreset[] = [
  { key: "cubic", ko: "3차", en: "Cubic", roots: [[0.5, 0.1], [-1.2, 0.8], [0.3, -1.7]] },
  { key: "quartic", ko: "4차", en: "Quartic", roots: [[0.4, 0.3], [-1.2, 0.5], [1.6, -1.1], [-0.2, -1.8]] },
  { key: "quintic", ko: "5차", en: "Quintic", roots: [[0, 0], [0.8, 0.8], [-1.5, 0.2], [0.5, -1.4], [2.1, 0.6]] },
];
/** p(z) = Π (z − r_k) */
export function polyAt(roots: P2[], x: number, y: number): P2 {
  let re = 1;
  let im = 0;
  for (const [a, b] of roots) {
    const u = x - a;
    const v = y - b;
    const nr = re * u - im * v;
    im = re * v + im * u;
    re = nr;
  }
  return [re, im];
}
/** 원 |z| = R 의 상 (점 m개) */
export function circleImage(roots: P2[], R: number, m = 720): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= m; i++) {
    const t = (2 * Math.PI * i) / m;
    out.push(polyAt(roots, R * Math.cos(t), R * Math.sin(t)));
  }
  return out;
}
/** 닫힌 곡선이 원점을 감은 횟수 (편각 변화 / 2π) */
export function windingNumber(curve: P2[]): number {
  let total = 0;
  for (let i = 1; i < curve.length; i++) {
    const a0 = Math.atan2(curve[i - 1]![1], curve[i - 1]![0]);
    const a1 = Math.atan2(curve[i]![1], curve[i]![0]);
    let d = a1 - a0;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    total += d;
  }
  return Math.round(total / (2 * Math.PI));
}

// ── 나폴레옹 정리: 세 변 바깥(또는 안쪽)에 세운 정삼각형의 중심 셋은 정삼각형
/** 선분 AB 위 정삼각형의 셋째 꼭짓점 (sign = +1 이면 AB의 왼쪽) */
function apex(A: P2, B: P2, sign: number): P2 {
  const mx = (A[0] + B[0]) / 2;
  const my = (A[1] + B[1]) / 2;
  const k = (sign * Math.sqrt(3)) / 2;
  return [mx - k * (B[1] - A[1]), my + k * (B[0] - A[0])];
}
/** 세 정삼각형의 꼭짓점과 중심. outward=true 면 삼각형 바깥쪽에 세운다 */
export function napoleon(T: [P2, P2, P2], outward: boolean): { apexes: P2[]; centers: P2[] } {
  const [A, B, C] = T;
  // 꼭짓점 순서가 반시계면 바깥 = 변의 오른쪽(−1)
  const ccw = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0;
  const s = (ccw ? -1 : 1) * (outward ? 1 : -1);
  const sides: Array<[P2, P2]> = [
    [A, B],
    [B, C],
    [C, A],
  ];
  const apexes = sides.map(([p, q]) => apex(p, q, s));
  const centers = sides.map(([p, q], i): P2 => [(p[0] + q[0] + apexes[i]![0]) / 3, (p[1] + q[1] + apexes[i]![1]) / 3]);
  return { apexes, centers };
}
export const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// ── 픽의 정리: 격자 다각형 넓이 = I + B/2 − 1
const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));
/** 신발끈 공식 넓이 */
export function shoelace(P: P2[]): number {
  let s = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i]!;
    const b = P[(i + 1) % P.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
}
/** 경계 위 격자점 수 */
export function boundaryPoints(P: P2[]): number {
  let b = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i]!;
    const c = P[(i + 1) % P.length]!;
    b += gcd(c[0] - a[0], c[1] - a[1]);
  }
  return b;
}
/** 점이 다각형 안에 있는가 (경계 제외, 짝홀 규칙) */
function insideStrict(P: P2[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i]!;
    const [xj, yj] = P[j]!;
    // 변 위면 안이 아니다
    const cross = (xj - xi) * (y - yi) - (yj - yi) * (x - xi);
    if (cross === 0 && Math.min(xi, xj) <= x && x <= Math.max(xi, xj) && Math.min(yi, yj) <= y && y <= Math.max(yi, yj)) return false;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** 안쪽 격자점 (직접 센다) */
export function interiorPoints(P: P2[]): P2[] {
  const xs = P.map((p) => p[0]);
  const ys = P.map((p) => p[1]);
  const out: P2[] = [];
  for (let x = Math.min(...xs) + 1; x < Math.max(...xs); x++) for (let y = Math.min(...ys) + 1; y < Math.max(...ys); y++) if (insideStrict(P, x, y)) out.push([x, y]);
  return out;
}
/** 단순 다각형인가 — 이웃하지 않은 변은 만나지도 닿지도 않고, 이웃한 변은 되접히지 않으며, 넓이가 0이 아니다.
 *  (꼭짓점이 다른 변 위에 놓이거나 한 줄로 늘어서면 픽의 정리가 성립하지 않는다) */
export function isSimple(P: P2[]): boolean {
  const n = P.length;
  if (n < 3) return false;
  const o = (p: P2, q: P2, r: P2) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  /** r이 선분 pq 위(끝 포함)에 있는가 — 한 줄일 때만 부른다 */
  const onSeg = (p: P2, q: P2, r: P2) => Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
  const meet = (a: P2, b: P2, c: P2, d: P2) => {
    const o1 = o(a, b, c);
    const o2 = o(a, b, d);
    const o3 = o(c, d, a);
    const o4 = o(c, d, b);
    if (o1 * o2 < 0 && o3 * o4 < 0) return true;
    return (o1 === 0 && onSeg(a, b, c)) || (o2 === 0 && onSeg(a, b, d)) || (o3 === 0 && onSeg(c, d, a)) || (o4 === 0 && onSeg(c, d, b));
  };
  for (let i = 0; i < n; i++) {
    const a = P[i]!;
    const b = P[(i + 1) % n]!;
    const c = P[(i + 2) % n]!;
    // 이웃한 두 변이 한 줄로 되돌아가면(겹침) 안 된다
    if (o(a, b, c) === 0 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0) return false;
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (meet(a, b, P[j]!, P[(j + 1) % n]!)) return false;
    }
  }
  return shoelace(P) > 0;
}
