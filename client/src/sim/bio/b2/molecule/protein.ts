import type { Prim, V3 } from "../three";

/**
 * 단백질 3차원 그림의 순수 계산 — Cα 좌표 → 부드러운 사슬 → 카툰(나선은 굵은 관, 병풍은 화살표 띠, 나머지는 가는 관).
 * 그리기는 three.ts (캔버스 화가 알고리즘)가 한다. 좌표 단위는 Å.
 */

export const toV3 = (ca: readonly number[], scale = 0.1): V3[] => {
  const out: V3[] = [];
  for (let i = 0; i + 2 < ca.length; i += 3) out.push([ca[i]! * scale, ca[i + 1]! * scale, ca[i + 2]! * scale]);
  return out;
};

const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm3 = (a: V3): V3 => mul3(a, 1 / (len3(a) || 1));
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** 카트멀–롬 곡선 (중심형) — 잔기 사이를 sub 칸으로. 결과 길이 = (n−1)·sub + 1, 잔기 i는 i·sub 칸 */
export function spline(p: readonly V3[], sub: number): V3[] {
  const n = p.length;
  if (n < 2) return p.slice();
  const out: V3[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = p[Math.max(0, i - 1)]!;
    const p1 = p[i]!;
    const p2 = p[i + 1]!;
    const p3 = p[Math.min(n - 1, i + 2)]!;
    for (let s = 0; s < sub; s++) {
      const t = s / sub;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (k: 0 | 1 | 2) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
      out.push([f(0), f(1), f(2)]);
    }
  }
  out.push(p[n - 1]!);
  return out;
}

/** 병풍 띠의 옆 방향 — Cα 지그재그(앞뒤 평균에서 벗어난 쪽)를 쓰고, 이웃과 방향을 맞춘다 */
function sideVectors(p: readonly V3[]): V3[] {
  const n = p.length;
  const out: V3[] = [];
  let prev: V3 | null = null;
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(0, i - 1)]!;
    const b = p[i]!;
    const c = p[Math.min(n - 1, i + 1)]!;
    const t = norm3(sub3(c, a));
    let s = sub3(b, mul3(add3(a, c), 0.5));
    // 접선 성분 빼기
    s = sub3(s, mul3(t, dot3(s, t)));
    if (len3(s) < 1e-3) s = prev ?? cross3(t, [0, 0, 1]);
    s = norm3(s);
    if (prev && dot3(s, prev) < 0) s = mul3(s, -1);
    out.push(s);
    prev = s;
  }
  return out;
}

export interface CartoonOpts {
  /** 잔기마다 색 */
  color: (i: number) => string;
  /** 잔기 사이 나눔 (3–6) */
  sub?: number;
  /** 가는 관 반지름 (Å) */
  coil?: number;
  alpha?: number;
  /** 나선 띠 가장자리 관 (기본 끔 — 켜면 그림 조각이 세 배, 화면이 느려진다) */
  edges?: boolean;
}

/** 카툰 그림 조각 — 사슬 하나. 나선·병풍은 납작한 띠(폭은 나선 축 / 병풍 면 방향), 병풍 끝은 화살촉, 나머지는 가는 관 */
export function cartoon(ca: readonly V3[], ss: string, o: CartoonOpts): Prim[] {
  const sub = o.sub ?? 4;
  const n = ca.length;
  if (n < 2) return [];
  // 병풍의 지그재그(주름)는 펴서 그린다 — 이웃과 평균
  const path = ca.map((p, i): V3 => {
    if (ss[i] !== "E" || i === 0 || i === n - 1) return p;
    const a = ca[i - 1]!;
    const c = ca[i + 1]!;
    return [(a[0] + 2 * p[0] + c[0]) / 4, (a[1] + 2 * p[1] + c[1]) / 4, (a[2] + 2 * p[2] + c[2]) / 4];
  });
  const P = spline(path, sub);
  const out_ = sideVectors(ca); // 나선: 축에서 바깥쪽 · 병풍: 면에 수직(주름 방향)
  // 띠의 폭 방향 = 접선 × 바깥쪽 → 나선은 축 방향, 병풍은 면 안쪽 방향
  const widthDir: V3[] = [];
  let prev: V3 | null = null;
  for (let i = 0; i < n; i++) {
    const t = norm3(sub3(path[Math.min(n - 1, i + 1)]!, path[Math.max(0, i - 1)]!));
    let w = norm3(cross3(t, out_[i]!));
    if (prev && dot3(w, prev) < 0) w = mul3(w, -1);
    widthDir.push(w);
    prev = w;
  }
  const wAt = (f: number): V3 => {
    const i0 = Math.max(0, Math.min(n - 1, Math.floor(f)));
    const i1 = Math.min(n - 1, i0 + 1);
    const t = f - i0;
    return norm3(add3(mul3(widthDir[i0]!, 1 - t), mul3(widthDir[i1]!, t)));
  };
  const out: Prim[] = [];
  const coil = o.coil ?? 0.45;
  for (let j = 0; j < P.length - 1; j++) {
    const f = j / sub;
    const i = Math.min(n - 1, Math.round(f + 0.5 / sub));
    const s = ss[i] ?? "-";
    const c = o.color(i);
    // 이웃 조각과 조금 겹치게 늘인다 (틈 사이로 배경이 비치지 않게)
    const a0 = P[j]!;
    const b0 = P[j + 1]!;
    const d = mul3(sub3(b0, a0), 0.18);
    const a = s === "-" ? a0 : sub3(a0, d);
    const b = s === "-" ? b0 : add3(b0, d);
    if (s === "E" || s === "H") {
      let w0 = s === "H" ? 1.2 : 1.5;
      let w1 = w0;
      if (s === "E" && ss[i + 1] !== "E") {
        // 이 병풍 마지막 잔기: 화살촉 (넓게 시작해서 끝으로 좁아진다)
        const k0 = Math.max(0, f - (i - 0.5));
        const k1 = Math.min(1, (j + 1) / sub - (i - 0.5));
        w0 = 2.4 * (1 - k0);
        w1 = 2.4 * (1 - k1);
      }
      const sa = wAt(f);
      const sb = wAt((j + 1) / sub);
      out.push({ k: "face", pts: [add3(a, mul3(sa, w0)), add3(b, mul3(sb, w1)), sub3(b, mul3(sb, w1)), sub3(a, mul3(sa, w0))], c, a: o.alpha });
      // 띠 가장자리에 얇은 관 — 옆에서 볼 때도 띠가 보이게
      if (s === "H" && o.edges === true) {
        out.push({ k: "rod", a: add3(a, mul3(sa, w0)), b: add3(b, mul3(sb, w1)), r: 0.16, c, alpha: o.alpha });
        out.push({ k: "rod", a: sub3(a, mul3(sa, w0)), b: sub3(b, mul3(sb, w1)), r: 0.16, c, alpha: o.alpha });
      }
    } else {
      out.push({ k: "rod", a, b, r: coil, c, alpha: o.alpha });
    }
  }
  return out;
}

/** 원자 색 (CPK에 가까운, 흰 종이용) */
export const ELEMENT_COLOR: Record<string, string> = { C: "#6B7280", N: "#2563EB", O: "#DC2626", S: "#CA8A04", F: "#B45309" };

/** 보조 인자(헴·발색단): 원자 공 + 1.9 Å 안쪽 결합 막대 */
export function hetPrims(el: string, xyz: readonly number[], tint?: string): Prim[] {
  const at = toV3(xyz);
  const out: Prim[] = [];
  for (let i = 0; i < at.length; i++) {
    const e = el[i] ?? "C";
    // 철만 입체 공, 나머지 작은 원자는 단색 원 (헴 4개 = 원자 170개 — 그러데이션이 비싸다)
    out.push({ k: "ball", p: at[i]!, r: e === "F" ? 1.0 : 0.55, c: tint && e === "C" ? tint : (ELEMENT_COLOR[e] ?? "#6B7280"), flat: e !== "F" });
    for (let j = i + 1; j < at.length; j++) {
      const d = len3(sub3(at[i]!, at[j]!));
      if (d < (el[i] === "F" || el[j] === "F" ? 2.3 : 1.9)) out.push({ k: "rod", a: at[i]!, b: at[j]!, r: 0.22, c: tint ?? "#9CA3AF" });
    }
  }
  return out;
}

/** 2차 구조 색 */
export const SS_COLOR = { H: "#E0457B", E: "#F2B705", "-": "#A3ABB6" } as const;

/** 무지개 (N 말단 파랑 → C 말단 빨강) */
export function rainbow(t: number): string {
  const h = 240 * (1 - Math.max(0, Math.min(1, t)));
  return hsl(h, 0.72, 0.5);
}
function hsl(h: number, s: number, l: number): string {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** 소수성 (Kyte–Doolittle > 0 = 기름을 좋아함) */
const KD: Record<string, number> = { I: 4.5, V: 4.2, L: 3.8, F: 2.8, C: 2.5, M: 1.9, A: 1.8, G: -0.4, T: -0.7, S: -0.8, W: -0.9, Y: -1.3, P: -1.6, H: -3.2, E: -3.5, Q: -3.5, D: -3.5, N: -3.5, K: -3.9, R: -4.5 };
export const hydropathy = (aa: string) => KD[aa] ?? 0;
export function hydroColor(aa: string): string {
  const v = hydropathy(aa);
  if (v >= 1.5) return "#EA580C";
  if (v > -1) return "#D6C7A1";
  if ("DE".includes(aa)) return "#DC2626";
  if ("KRH".includes(aa)) return "#2563EB";
  return "#60A5FA";
}

/** AlphaFold pLDDT 공식 색 (매우 높음 ≥90 · 높음 ≥70 · 낮음 ≥50 · 매우 낮음) */
export function plddtColor(v: number): string {
  if (v >= 90) return "#0053D6";
  if (v >= 70) return "#65CBF3";
  if (v >= 50) return "#FFDB13";
  return "#FF7D45";
}

/** 무게 중심 */
export function centroid(p: readonly V3[]): V3 {
  const c: V3 = [0, 0, 0];
  for (const q of p) {
    c[0] += q[0];
    c[1] += q[1];
    c[2] += q[2];
  }
  return mul3(c, 1 / (p.length || 1));
}

/** 반지름 (가장 먼 점까지) — 카메라 확대에 */
export function extent(p: readonly V3[]): number {
  const c = centroid(p);
  let r = 0;
  for (const q of p) r = Math.max(r, len3(sub3(q, c)));
  return r;
}

/**
 * 캅슈 정렬 — B를 A에 가장 잘 겹치게 돌리고 옮긴 좌표와 RMSD (Å).
 * 3×3 공분산의 SVD 대신 4×4 사원수 행렬의 가장 큰 고유벡터(거듭제곱법)를 쓴다 (Horn 1987) — 거울상은 만들지 않는다.
 */
export function superpose(A: readonly V3[], B: readonly V3[]): { B: V3[]; rmsd: number } {
  const n = Math.min(A.length, B.length);
  const ca = centroid(A.slice(0, n));
  const cb = centroid(B.slice(0, n));
  let Sxx = 0, Sxy = 0, Sxz = 0, Syx = 0, Syy = 0, Syz = 0, Szx = 0, Szy = 0, Szz = 0;
  for (let i = 0; i < n; i++) {
    const a = sub3(A[i]!, ca);
    const b = sub3(B[i]!, cb);
    Sxx += b[0] * a[0]; Sxy += b[0] * a[1]; Sxz += b[0] * a[2];
    Syx += b[1] * a[0]; Syy += b[1] * a[1]; Syz += b[1] * a[2];
    Szx += b[2] * a[0]; Szy += b[2] * a[1]; Szz += b[2] * a[2];
  }
  const N = [
    [Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx],
    [Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz],
    [Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy],
    [Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz],
  ];
  // 가장 큰 고유값 쪽으로 (음수 고유값을 피하려고 대각에 큰 수를 더한다)
  // 프로베니우스 노름은 모든 고유값의 크기보다 크다 → N + shift·I는 양의 정부호, 가장 큰 고유값이 곧 가장 큰 크기
  const shift = Math.hypot(...N.flat()) + 1;
  let q = [1, 0.01, 0.02, 0.03];
  for (let it = 0; it < 500; it++) {
    const r = [0, 1, 2, 3].map((i) => N[i]!.reduce((s, v, j) => s + v * q[j]!, 0) + shift * q[i]!);
    const l = Math.hypot(...r) || 1;
    q = r.map((v) => v / l);
  }
  const [w, x, y, z] = q as [number, number, number, number];
  const R = [
    [w * w + x * x - y * y - z * z, 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), w * w - x * x + y * y - z * z, 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), w * w - x * x - y * y + z * z],
  ];
  const out = B.map((p): V3 => {
    const d = sub3(p, cb);
    return [R[0]![0]! * d[0] + R[0]![1]! * d[1] + R[0]![2]! * d[2] + ca[0], R[1]![0]! * d[0] + R[1]![1]! * d[1] + R[1]![2]! * d[2] + ca[1], R[2]![0]! * d[0] + R[2]![1]! * d[1] + R[2]![2]! * d[2] + ca[2]];
  });
  let s = 0;
  for (let i = 0; i < n; i++) s += dot3(sub3(out[i]!, A[i]!), sub3(out[i]!, A[i]!));
  return { B: out, rmsd: Math.sqrt(s / (n || 1)) };
}

export { add3, cross3, dot3, len3, mul3, norm3, sub3 };
