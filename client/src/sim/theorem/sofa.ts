/**
 * 소파 옮기기 문제 — 폭 1인 ㄱ자 복도의 모퉁이를 돌 수 있는 가장 넓은 평면 도형.
 *   Hammersley (1968): 넓이 π/2 + 2/π ≈ 2.2074 — 반원을 파낸 직사각형 + 사분원 둘
 *   Gerver (1992): 곡선 18조각, 넓이 2.21953166… — 최적이라고 추측
 *   Jineon Baek (백진언), "Optimality of Gerver's Sofa" (2024, 119쪽 프리프린트): Gerver의 소파가 최대임을 증명
 *     https://arxiv.org/abs/2411.19826
 *
 * 소파 = 회전 경로 x(t)로 만든 모양 (Romik, "Differential equations and exact solutions in the moving sofa problem",
 *   Experimental Math. 2018, https://arxiv.org/abs/1606.08111 식 (8)):
 *   S = L_horiz ∩ ⋂_{0≤t≤π/2} (x(t) + R_t L) ∩ (x(π/2) + R_{π/2} L_vert)
 *   L_horiz = {x ≤ 1, 0 ≤ y ≤ 1},  L_vert = {y ≤ 1, 0 ≤ x ≤ 1},  L = 둘의 합 — 소파는 그대로, 복도가 돌며 미끄러진다.
 * Gerver 경로는 Romik 논문 (SOL1)–(SOL5)와 표 1의 상수를 그대로 쓴다.
 */

export interface P2 {
  x: number;
  y: number;
}

const rot = (t: number, x: number, y: number): P2 => ({ x: Math.cos(t) * x - Math.sin(t) * y, y: Math.sin(t) * x + Math.cos(t) * y });

// Romik 표 1 — Gerver 소파의 상수
const PHI = 0.039177364790083644;
const THETA = 0.6813015093827249;
const K1 = [-0.21032242207268875, 0.25];
const K2 = [-0.9191792927715933, 0.47240661975080545];
const K3 = [-0.6137632294302516, 0.8896264790032219];
const K4 = [-0.30834716608891, 0.47240661975080545];
const K5 = [-1.0172040367878146, 0.25];
const A1 = 1.2103224220726887;
const A2 = -0.25;
const B1 = -0.5276245980267846;
const B2 = 0.9202583851606376;
const C1 = 0.6260455228484658;
const C2 = -0.9447508039464307;
const D1 = 1.313022761424233;
const D2 = -0.5253826704145544;
const E1 = 1.2103224220726887;
const E2 = 0.25;

const add = (p: P2, k: number[]): P2 => ({ x: p.x + (k[0] ?? 0), y: p.y + (k[1] ?? 0) });

/** Gerver 소파의 회전 경로 (복도 안쪽 모서리가 소파 기준으로 지나는 길) */
export function gerverPath(t: number): P2 {
  const c = Math.cos(t);
  const s = Math.sin(t);
  if (t < PHI) return add(rot(t, A1 * c + A2 * s - 1, -A2 * c + A1 * s - 0.5), K1);
  if (t < THETA) return add(rot(t, -0.25 * t * t + B1 * t + B2, 0.5 * t - B1 - 1), K2);
  if (t <= Math.PI / 2 - THETA) return add(rot(t, C1 - t, C2 + t), K3);
  if (t <= Math.PI / 2 - PHI) return add(rot(t, -0.5 * t + D1 - 1, -0.25 * t * t + D1 * t + D2), K4);
  return add(rot(t, E1 * c + E2 * s - 0.5, -E2 * c + E1 * s - 1), K5);
}

/** Hammersley 소파의 회전 경로 — 안쪽 모서리가 반지름 2/π 반원을 그린다 */
export function hammersleyPath(t: number): P2 {
  const r = 2 / Math.PI;
  return { x: r * (Math.cos(2 * t) - 1), y: r * Math.sin(2 * t) };
}

export type SofaKind = "hammersley" | "gerver";
export const SOFA_AREA: Record<SofaKind, number> = {
  hammersley: Math.PI / 2 + 2 / Math.PI, // 2.2074…
  gerver: 2.21953166887197, // Romik 2018 · Baek 2024
};
export const pathOf = (k: SofaKind) => (k === "gerver" ? gerverPath : hammersleyPath);

/** 점 p가 소파 안인가 (회전각 nT개로 나눠 검사) */
function inside(p: P2, angles: Array<{ c: number; s: number; o: P2 }>, end: P2): boolean {
  if (p.x > 1 || p.y < 0 || p.y > 1) return false;
  if (p.x - end.x < -1 || p.y - end.y < 0 || p.y - end.y > 1) return false;
  for (const a of angles) {
    const dx = p.x - a.o.x;
    const dy = p.y - a.o.y;
    const qx = a.c * dx + a.s * dy;
    const qy = -a.s * dx + a.c * dy;
    if (!((qx <= 1 && qy >= 0 && qy <= 1) || (qy <= 1 && qx >= 0 && qx <= 1))) return false;
  }
  return true;
}

export interface SofaShape {
  /** 바깥 경계 (위쪽 왼→오, 아래쪽 오→왼) */
  outline: P2[];
  /** 칸 세기로 잰 넓이 */
  area: number;
  /** 왼쪽·오른쪽 끝 */
  x0: number;
  x1: number;
}

/**
 * 소파 모양 계산 — 세로줄마다 안에 드는 y 구간(위·아래 끝)을 찾는다.
 *   cols: 세로줄 수 · rows: 한 줄의 y 칸 수 · nT: 회전각 개수
 */
export function sofaShape(kind: SofaKind, cols = 360, rows = 240, nT = 240): SofaShape {
  const path = pathOf(kind);
  const angles = Array.from({ length: nT + 1 }, (_, i) => {
    const t = (i / nT) * (Math.PI / 2);
    return { c: Math.cos(t), s: Math.sin(t), o: path(t) };
  });
  const end = path(Math.PI / 2);
  const xa = end.x - 1.05;
  const xb = 1.05;
  const top: P2[] = [];
  const bot: P2[] = [];
  let area = 0;
  let x0 = Infinity;
  let x1 = -Infinity;
  const dx = (xb - xa) / cols;
  const dy = 1 / rows;
  for (let i = 0; i < cols; i++) {
    const x = xa + (i + 0.5) * dx;
    let lo = -1;
    let hi = -1;
    let n = 0;
    for (let j = 0; j < rows; j++) {
      const y = (j + 0.5) * dy;
      if (inside({ x, y }, angles, end)) {
        n++;
        if (lo < 0) lo = y - dy / 2;
        hi = y + dy / 2;
      }
    }
    if (n === 0) continue;
    area += n * dx * dy;
    x0 = Math.min(x0, x - dx / 2);
    x1 = Math.max(x1, x + dx / 2);
    top.push({ x, y: hi });
    bot.push({ x, y: lo });
  }
  return { outline: [...top, ...bot.reverse()], area, x0, x1 };
}

/** 소파 위의 점 p → 복도 기준 자리 (회전각 t일 때) — 소파를 움직여 보이기용 */
export function toHall(p: P2, t: number, path: (t: number) => P2): P2 {
  const o = path(t);
  const dx = p.x - o.x;
  const dy = p.y - o.y;
  return { x: Math.cos(t) * dx + Math.sin(t) * dy, y: -Math.sin(t) * dx + Math.cos(t) * dy };
}
