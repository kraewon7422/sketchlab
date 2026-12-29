/**
 * 튜링 패턴 — 그레이–스콧 반응–확산 (Gray & Scott 1984; Pearson, "Complex patterns in a simple system", Science 261:189, 1993).
 *   ∂u/∂t = Du∇²u − uv² + F(1 − u)
 *   ∂v/∂t = Dv∇²v + uv² − (F + k)v
 *   u: 원료(억제), v: 활성 물질. 격자 간격 1, Δt = 1, 5점 라플라시안, 둥근 세계.
 * 같은 만든이의 Turing Lab (C:\dev\projects\turing-lab)과 같은 값 (Du 0.16, Dv 0.08).
 * 무늬 이름은 비유 — 실제 얼룩말·표범 무늬가 그레이–스콧으로 생기는 것은 아니고, 튜링(1952)이 말한
 * "확산하는 두 물질의 반응"이 비슷한 무늬를 만든다는 뜻이다 (Kondo & Miura 2010, Science 329:1616).
 */

export interface GSPreset {
  key: "zebra" | "leopard" | "coral" | "mitosis";
  ko: string;
  en: string;
  F: number;
  k: number;
  /** 색: v가 0일 때, 1일 때 */
  lo: [number, number, number];
  hi: [number, number, number];
}

export const GS_PRESETS: GSPreset[] = [
  { key: "zebra", ko: "얼룩말", en: "Zebra", F: 0.029, k: 0.057, lo: [250, 250, 248], hi: [24, 24, 27] },
  { key: "leopard", ko: "표범", en: "Leopard", F: 0.03, k: 0.062, lo: [236, 178, 92], hi: [58, 36, 20] },
  { key: "coral", ko: "산호", en: "Coral", F: 0.0545, k: 0.062, lo: [255, 244, 240], hi: [226, 94, 108] },
  { key: "mitosis", ko: "세포 분열", en: "Mitosis", F: 0.0367, k: 0.0649, lo: [240, 248, 255], hi: [37, 99, 235] },
];

export const DU = 0.16;
export const DV = 0.08;

export interface GSGrid {
  nx: number;
  ny: number;
  u: Float32Array;
  v: Float32Array;
  u2: Float32Array;
  v2: Float32Array;
}

export function makeGS(nx: number, ny: number): GSGrid {
  const n = nx * ny;
  const g = { nx, ny, u: new Float32Array(n).fill(1), v: new Float32Array(n), u2: new Float32Array(n), v2: new Float32Array(n) };
  return g;
}

/** (cx, cy) 둘레 반지름 r에 v를 심는다 */
export function seed(g: GSGrid, cx: number, cy: number, r: number, rnd: () => number): void {
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y > r * r) continue;
      const i = (((cy + y) % g.ny) + g.ny) % g.ny * g.nx + ((((cx + x) % g.nx) + g.nx) % g.nx);
      g.u[i] = 0.5 + rnd() * 0.02;
      g.v[i] = 0.25 + rnd() * 0.02;
    }
}

export function stepGS(g: GSGrid, F: number, k: number, steps = 1): void {
  const { nx, ny } = g;
  for (let s = 0; s < steps; s++) {
    const { u, v, u2, v2 } = g;
    for (let y = 0; y < ny; y++) {
      const ym = ((y - 1 + ny) % ny) * nx;
      const yp = ((y + 1) % ny) * nx;
      const yo = y * nx;
      for (let x = 0; x < nx; x++) {
        const xm = (x - 1 + nx) % nx;
        const xp = (x + 1) % nx;
        const i = yo + x;
        const U = u[i]!;
        const V = v[i]!;
        const lu = u[yo + xm]! + u[yo + xp]! + u[ym + x]! + u[yp + x]! - 4 * U;
        const lv = v[yo + xm]! + v[yo + xp]! + v[ym + x]! + v[yp + x]! - 4 * V;
        const uvv = U * V * V;
        u2[i] = U + DU * lu - uvv + F * (1 - U);
        v2[i] = V + DV * lv + uvv - (F + k) * V;
      }
    }
    g.u = u2;
    g.v = v2;
    g.u2 = u;
    g.v2 = v;
  }
}
