/**
 * 펜로즈 타일링 (P3, 굵은·얇은 마름모) — 로빈슨 삼각형을 접어 넣기(deflation)로 만든다.
 *   굵은 마름모 72°/108°, 얇은 마름모 36°/144°. 세대가 늘수록 굵은 수 / 얇은 수 → 황금비 φ = 1.618…
 *   (Penrose 1974; 알고리즘: Jeff Preshing, "Penrose Tiling Explained" (2011))
 * 회절: 꼭짓점에 같은 산란체를 두고 |Σ e^{i k·r}|² — 날카로운 점과 10회 대칭 (Shechtman 1984, 2011 노벨 화학상)
 */

export const PHI = (1 + Math.sqrt(5)) / 2;

type C = [number, number];
/** color 0 = 꼭지각 36°의 금빛 삼각형 (밑변끼리 붙으면 얇은 마름모 36°/144°), 1 = 꼭지각 108° (굵은 마름모 72°/108°의 반쪽) */
export interface Tri {
  color: 0 | 1;
  A: C;
  B: C;
  C: C;
}

const lerp = (p: C, q: C, t: number): C => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];

/** 해(sun) 모양 10개 삼각형에서 시작 */
export function sun(r = 1): Tri[] {
  const out: Tri[] = [];
  for (let i = 0; i < 10; i++) {
    let B: C = [r * Math.cos(((2 * i - 1) * Math.PI) / 10), r * Math.sin(((2 * i - 1) * Math.PI) / 10)];
    let Cc: C = [r * Math.cos(((2 * i + 1) * Math.PI) / 10), r * Math.sin(((2 * i + 1) * Math.PI) / 10)];
    if (i % 2 === 0) [B, Cc] = [Cc, B];
    out.push({ color: 0, A: [0, 0], B, C: Cc });
  }
  return out;
}

export function deflate(tris: Tri[]): Tri[] {
  const out: Tri[] = [];
  for (const t of tris) {
    if (t.color === 0) {
      const P = lerp(t.A, t.B, 1 / PHI);
      out.push({ color: 0, A: t.C, B: P, C: t.B }, { color: 1, A: P, B: t.C, C: t.A });
    } else {
      const Q = lerp(t.B, t.A, 1 / PHI);
      const R = lerp(t.B, t.C, 1 / PHI);
      out.push({ color: 1, A: R, B: t.C, C: t.A }, { color: 1, A: Q, B: R, C: t.B }, { color: 0, A: R, B: Q, C: t.A });
    }
  }
  return out;
}

export interface Rhomb {
  thick: boolean;
  pts: [C, C, C, C];
}

const k2 = (p: C) => `${Math.round(p[0] * 1e6)},${Math.round(p[1] * 1e6)}`;

/** 밑변(B–C)을 나누는 삼각형 둘을 붙여 마름모로. 짝이 없는 가장자리 반쪽은 버린다 */
export function rhombs(tris: Tri[]): Rhomb[] {
  const map = new Map<string, Tri>();
  const out: Rhomb[] = [];
  for (const t of tris) {
    const a = k2(t.B);
    const b = k2(t.C);
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    const m = map.get(key);
    if (m && m.color === t.color) {
      out.push({ thick: t.color === 1, pts: [t.B, t.A, t.C, m.A] });
      map.delete(key);
    } else map.set(key, t);
  }
  return out;
}

/** gen 세대 타일링 (반지름 r) */
export function penrose(gen: number, r = 1): { tris: Tri[]; rhombs: Rhomb[] } {
  let t = sun(r);
  for (let g = 0; g < gen; g++) t = deflate(t);
  return { tris: t, rhombs: rhombs(t) };
}

/** 꼭짓점 (겹친 것 하나로) */
export function vertices(rs: Rhomb[]): C[] {
  const m = new Map<string, C>();
  for (const r of rs) for (const p of r.pts) m.set(k2(p), p);
  return [...m.values()];
}

/**
 * 회절 무늬 — 꼭짓점마다 같은 점 산란체, 가장자리 효과를 줄이려고 가우스 창.
 * size×size 격자, kmax = 2π·kScale / 변 길이. 돌려주는 값은 0~1 (로그 눈금)
 */
export function diffraction(pts: C[], edge: number, size: number, kScale = 2.2): Float32Array {
  const R = Math.max(...pts.map((p) => Math.hypot(p[0], p[1])));
  const w = pts.map((p) => Math.exp(-((Math.hypot(p[0], p[1]) / (0.6 * R)) ** 2)));
  const kmax = (2 * Math.PI * kScale) / edge;
  const out = new Float32Array(size * size);
  const xs = new Float64Array(pts.length);
  const ys = new Float64Array(pts.length);
  pts.forEach((p, i) => {
    xs[i] = p[0];
    ys[i] = p[1];
  });
  let max = 0;
  const half = (size - 1) / 2;
  for (let j = 0; j < size; j++) {
    const ky = ((j - half) / half) * kmax;
    for (let i = 0; i <= half; i++) {
      const kx = ((i - half) / half) * kmax;
      let re = 0;
      let im = 0;
      for (let n = 0; n < xs.length; n++) {
        const ph = kx * xs[n]! + ky * ys[n]!;
        re += w[n]! * Math.cos(ph);
        im += w[n]! * Math.sin(ph);
      }
      const I = re * re + im * im;
      out[j * size + i] = I;
      // |F(−k)| = |F(k)| (프리델 법칙) — 반만 계산
      out[(size - 1 - j) * size + (size - 1 - i)] = I;
      if (I > max) max = I;
    }
  }
  // 가운데(k = 0) 점은 너무 밝으니 빼고 눈금 잡기
  const c = Math.round(half) * size + Math.round(half);
  let max2 = 0;
  for (let i = 0; i < out.length; i++) if (i !== c && out[i]! > max2) max2 = out[i]!;
  const top = max2 || max || 1;
  for (let i = 0; i < out.length; i++) {
    const v = Math.log10(1 + (999 * out[i]!) / top) / 3;
    out[i] = Math.min(1, v);
  }
  return out;
}
