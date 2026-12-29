import type { SceneIR } from "@sketchlab/shared";
import { rotate, type View3 } from "../solid/project";
import { tr } from "../i18n";

/**
 * 유명한 그림 (수학·과학·컴퓨터) — 이름 하나로 그린다. 그리는 방법은 넷:
 *   3D 곡면(돌리기)        뫼비우스 띠 · 클라인 병 · 세잎 매듭        — 칠한 조각을 먼 것부터 (양면을 다 밝게)
 *   거리 함수(광선 진행)    종수 0·1·2·3 (구 · 도넛 · 구멍 두 개 …)    — topology.ts renderSdf
 *   평면 그림               코흐 눈송이 · 시에르핀스키 · 황금 나선 · 오일러 단위원
 *   그림 파일(화소)          만델브로 집합(톡 확대) · 로지스틱 사상 분기 도표
 *   그 밖                   로렌츠 끌개(돌리기) · 라이프 게임(칸 톡 · 재생)
 */

type V = [number, number, number];
type FigData = Extract<SceneIR, { kind: "figure" }>["data"];
export type FigureName = FigData["name"];

export interface FigureInfo {
  title: string;
  /** 그림 밑에 쓰는 한 줄 설명 */
  note: string;
  /** 처음 값 */
  init: Partial<FigData>;
}

/** 제목·설명은 언어에 따라 — 읽을 때마다 tr() */
const fig = (title: [string, string], note: [string, string], init: Partial<FigData>): FigureInfo => ({
  get title() {
    return tr(...title);
  },
  get note() {
    return tr(...note);
  },
  init,
});

export const FIGURES: Record<FigureName, FigureInfo> = {
  mobius: fig(["뫼비우스 띠", "Möbius strip"], ["면이 하나뿐인 띠 — 한 바퀴 돌면 뒤집혀 돌아온다", "A strip with only one side — go around once and you come back flipped"], {}),
  klein: fig(["클라인 병", "Klein bottle"], ["안과 밖이 없는 닫힌 곡면 (3차원에서는 스스로를 뚫고 지나간다)", "A closed surface with no inside or outside (in 3D it passes through itself)"], {}),
  trefoil: fig(["세잎 매듭", "Trefoil knot"], ["풀 수 없는 가장 간단한 매듭", "The simplest knot that can't be untied"], { p: { p: 2, q: 3 } }),
  genus: fig(["종수 (구멍 수)", "Genus (number of holes)"], ["위상수학: 구멍 수가 같으면 같은 모양", "Topology: same number of holes, same shape"], { n: 2 }),
  mandelbrot: fig(["만델브로 집합", "Mandelbrot set"], ["zₙ₊₁ = zₙ² + c 가 무한히 커지지 않는 c — 안쪽 c의 줄리아 집합은 한 덩어리", "The values of c for which zₙ₊₁ = zₙ² + c stays bounded — for c inside, the Julia set is connected"], { zoom: { cx: -0.6, cy: 0, s: 3.2 } }),
  koch: fig(["코흐 눈송이", "Koch snowflake"], ["변을 3등분해 가운데에 삼각형 — 둘레는 무한, 넓이는 유한", "Split each side in three and add a triangle in the middle — infinite perimeter, finite area"], { n: 3 }),
  sierpinski: fig(["시에르핀스키 삼각형", "Sierpiński triangle"], ["가운데를 계속 빼내는 프랙탈 (넓이 → 0)", "A fractal made by removing the middle again and again (area → 0)"], { n: 4 }),
  golden: fig(["황금 나선", "Golden spiral"], ["피보나치 정사각형에 그린 나선 — 비가 황금비 φ ≈ 1.618에 가까워진다", "A spiral drawn through Fibonacci squares — the ratio approaches the golden ratio φ ≈ 1.618"], { n: 8 }),
  lorenz: fig(["로렌츠 끌개", "Lorenz attractor"], ["나비 효과 — 처음이 조금만 달라도 전혀 다른 길 (σ=10, ρ=28, β=8/3)", "The butterfly effect — a tiny change at the start leads somewhere else entirely (σ=10, ρ=28, β=8/3)"], {}),
  life: fig(["라이프 게임", "Game of Life"], ["콘웨이: 이웃 3개면 태어나고 2·3개면 산다 — 칸 톡 · 재생", "Conway: born with 3 neighbors, survives with 2 or 3 — tap cells · play"], { gen: 0 }),
  logistic: fig(["로지스틱 사상 분기 도표", "Logistic map bifurcation diagram"], ["xₙ₊₁ = r·xₙ(1−xₙ) — r이 커지며 주기 2·4·8… 그리고 혼돈 (갈라지는 간격의 비 → 파이겐바움 수 4.669…)", "xₙ₊₁ = r·xₙ(1−xₙ) — as r grows: period 2, 4, 8… then chaos (ratio of the gaps → Feigenbaum constant 4.669…)"], { p: { r0: 2.5, r1: 4, rc: 3.5 } }),
  euler: fig(["오일러 공식", "Euler's formula"], ["e^(iθ) = cos θ + i sin θ — 단위원 위의 점", "e^(iθ) = cos θ + i sin θ — a point on the unit circle"], { t: Math.PI / 4 }),
  gd: fig(["경사하강법", "Gradient descent"], ["기울기의 반대쪽으로 조금씩 — x ← x − η·f′(x). 학습률 η가 크면 튕기거나 터진다 (인공지능 학습의 기본)", "Small steps against the slope — x ← x − η·f′(x). Too large a learning rate η bounces or blows up (the core of how AI learns)"], { p: { fn: 0, lr: 0.1, mom: 0, x0: 2.2, y0: 0, steps: 0 } }),
  orbital: fig(["원자 오비탈", "Atomic orbitals"], ["전자가 있을 확률이 큰 곳의 모양 — 색은 파동함수의 부호 (파랑 +, 주황 −)", "The shape where an electron is most likely to be — color shows the sign of the wave function (blue +, orange −)"], { p: { l: 1, m: 0 } }),
  emwave: fig(["전자기파", "Electromagnetic wave"], ["전기장 E와 자기장 B가 서로 수직으로, 같은 위상으로 진동하며 빛의 속도 c로 나아간다 (c = fλ)", "The electric field E and magnetic field B oscillate at right angles and in phase, traveling at the speed of light c (c = fλ)"], { p: { lam: 1.6, amp: 0.8, band: 3 } }),
  det: fig(["행렬식", "Determinant"], ["행렬이 넓이(부피)를 몇 배로 바꾸는지 — 부호가 음수면 방향이 뒤집힌다", "How much a matrix scales area (volume) — a negative sign means orientation flips"], { p: { n: 2, a: 2, b: 1, c: 1, d: 3 } }),
  euclid: fig(["피타고라스 정리 — 유클리드의 증명", "Pythagorean theorem — Euclid's proof"], ["원론 1권 47: 빗변 위 정사각형을 수선으로 나누면 두 직사각형이 각각 다른 두 변 위 정사각형과 넓이가 같다", "Elements I.47: a perpendicular splits the square on the hypotenuse into two rectangles, each equal in area to the square on one leg"], { t: 1.15, n: 0 }),
};

const ALIASES: Array<[RegExp, FigureName]> = [
  [/^(뫼비우스(\s*띠)?|m[oö]bius(\s*strip)?)$/i, "mobius"],
  [/^(클라인(\s*병)?|klein(\s*bottle)?)$/i, "klein"],
  [/^((세잎|삼엽)\s*매듭|매듭|trefoil(\s*knot)?)$/i, "trefoil"],
  [/^(종수|genus|구멍)\s*(\d)?(\s*개)?(\s*도넛)?$/i, "genus"],
  [/^(만델브로(\s*집합)?|mandelbrot(\s*set)?)$/i, "mandelbrot"],
  [/^(코흐(\s*눈송이)?|koch(\s*snowflake)?)$/i, "koch"],
  [/^(시에르핀스키(\s*삼각형)?|sierpinski(\s*triangle)?)$/i, "sierpinski"],
  [/^(황금\s*(나선|비)?|피보나치(\s*나선)?|golden(\s*spiral)?|fibonacci(\s*spiral)?)$/i, "golden"],
  [/^(로렌츠(\s*끌개)?|나비\s*효과|lorenz(\s*attractor)?)$/i, "lorenz"],
  [/^(라이프\s*게임|생명\s*게임|(conway'?s\s*)?game\s*of\s*life|콘웨이)$/i, "life"],
  [/^(로지스틱(\s*(사상|맵))?|분기\s*도표|bifurcation|logistic(\s*map)?)$/i, "logistic"],
  [/^(오일러(\s*(공식|원|항등식))?|euler(\s*formula)?|e\^\{?i\\?theta\}?)$/i, "euler"],
  [/^(경사\s*하강(법)?|gradient\s*descent)$/i, "gd"],
  [/^((원자\s*)?오비탈|orbitals?|[spdf]\s*오비탈)$/i, "orbital"],
  [/^(전자기파(\s*(파동\s*)?진행)?|em\s*wave|electromagnetic\s*wave|빛의\s*파동)$/i, "emwave"],
  [/^(행렬식(\s*그림)?|determinant)$/i, "det"],
  [/^(피타고라스(\s*정리)?(\s*유클리드(\s*증명)?)?|유클리드(의)?\s*(피타고라스\s*)?증명|euclid(\s*proof)?)$/i, "euclid"],
];

const fmt = (v: number, d = 2) => String(Number(v.toFixed(d)));

/** 그림 제목 — 값에 따라 바뀌는 것(매듭 p·q, 띠의 꼬임 수)도 */
export function figureTitle(d: FigData): string {
  if (d.name === "trefoil") return knotInfo(d.p?.p ?? 2, d.p?.q ?? 3).title;
  if (d.name === "mobius") {
    const k = d.p?.tw ?? 1;
    return k === 1 ? FIGURES.mobius.title : tr(`반 바퀴 ${k}번 꼬인 띠`, `Strip with ${k} half-twists`);
  }
  return FIGURES[d.name].title;
}

/** 그림 밑 한 줄 설명 — 지금 값으로 */
export function figureNote(d: FigData): string {
  switch (d.name) {
    case "mobius":
      return (d.p?.tw ?? 1) % 2 === 1 ? tr("면이 하나뿐 (반 꼬임이 홀수) — 한 바퀴 돌면 뒤집혀 돌아온다", "One side (odd number of half-twists) — go around once and you come back flipped") : tr("면이 둘 (반 꼬임이 짝수) — 보통 고리처럼 안팎이 있다", "Two sides (even number of half-twists) — an inside and outside, like an ordinary loop");
    case "trefoil": {
      const p = d.p?.p ?? 2;
      const q = d.p?.q ?? 3;
      return tr(`도넛 둘레를 ${p}번·구멍을 ${q}번 감는 매듭 — 교차 ${knotInfo(p, q).crossings}번, 풀 수 없다`, `Winds ${p} times around the torus and ${q} times through the hole — ${knotInfo(p, q).crossings} crossings, can't be untied`);
    }
    case "genus": {
      const g = d.n ?? 2;
      return tr(`구멍 수가 같으면 같은 모양 — 오일러 지표 χ = 2 − 2g = ${String(2 - 2 * g).replace("-", "−")}`, `Same number of holes, same shape — Euler characteristic χ = 2 − 2g = ${String(2 - 2 * g).replace("-", "−")}`);
    }
    case "lorenz": {
      const L = lorenzParams(d);
      return tr(`나비 효과 — 처음이 조금만 달라도 전혀 다른 길 (σ=${fmt(L.s)}, ρ=${fmt(L.r)}, β=${fmt(L.b)})`, `The butterfly effect — a tiny change at the start leads somewhere else entirely (σ=${fmt(L.s)}, ρ=${fmt(L.r)}, β=${fmt(L.b)})`);
    }
    default:
      return FIGURES[d.name].note;
  }
}

/** 입력 → 그림 (아니면 null) */
export function parseFigure(input: string): FigData | null {
  const s = input.trim();
  for (const [re, name] of ALIASES) {
    const m = re.exec(s);
    if (!m) continue;
    const data: FigData = { name, ...structuredClone(FIGURES[name].init) };
    if (name === "genus") {
      const k = /\d/.exec(s);
      if (k) data.n = Math.min(4, Number(k[0]));
    }
    if (name === "life") data.cells = GOSPER;
    return data;
  }
  return null;
}

// ─────────────────────────────────────────────────────────── 3D 곡면 (칠한 조각)

/** 그물 (u, v) → 3D 점 — 그리기 좌표 (y 위) */
function grid(nu: number, nv: number, f: (u: number, v: number) => V): V[][] {
  const g: V[][] = [];
  for (let i = 0; i <= nu; i++) {
    const row: V[] = [];
    for (let j = 0; j <= nv; j++) row.push(f(i / nu, j / nv));
    g.push(row);
  }
  return g;
}

/** 가운데로 옮기고 반지름 1 안에 들게 */
function fit(g: V[][]): V[][] {
  const pts = g.flat();
  const c = [0, 1, 2].map((k) => (Math.min(...pts.map((p) => p[k]!)) + Math.max(...pts.map((p) => p[k]!))) / 2);
  const r = Math.max(...pts.map((p) => Math.hypot(p[0] - c[0]!, p[1] - c[1]!, p[2] - c[2]!))) || 1;
  return g.map((row) => row.map((p) => [(p[0] - c[0]!) / r, (p[1] - c[1]!) / r, (p[2] - c[2]!) / r] as V));
}

const TAU = Math.PI * 2;
const meshCache = new Map<string, V[][]>();

export const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));

/** 토러스 매듭 T(p, q)의 이름과 교차 수 (p·q는 서로소) */
export function knotInfo(p: number, q: number): { title: string; crossings: number } {
  const names: Record<string, string> = { "2,3": tr("세잎 매듭 (3₁)", "Trefoil knot (3₁)"), "2,5": tr("오엽 매듭 (5₁)", "Cinquefoil knot (5₁)"), "2,7": tr("7₁ 매듭", "7₁ knot"), "2,9": tr("9₁ 매듭", "9₁ knot"), "3,4": tr("8₁₉ 매듭", "8₁₉ knot"), "3,5": tr("10₁₂₄ 매듭", "10₁₂₄ knot") };
  return { title: names[`${p},${q}`] ?? tr(`토러스 매듭 T(${p}, ${q})`, `Torus knot T(${p}, ${q})`), crossings: Math.min(p * (q - 1), q * (p - 1)) };
}

/**
 * 3D 곡면 그물 — mobius: a = 반 바퀴 꼬임 수(1이면 뫼비우스 띠)
 *                trefoil: 토러스 매듭 T(a, b) (기본 2, 3 = 세잎 매듭)
 */
export function surfaceMesh(name: "mobius" | "klein" | "trefoil", a = 0, b = 0): V[][] {
  const key = `${name}|${a}|${b}`;
  const hit = meshCache.get(key);
  if (hit) return hit;
  let g: V[][];
  if (name === "mobius") {
    const k = a || 1;
    g = grid(72 + 12 * k, 8, (s, t) => {
      const u = s * TAU;
      const v = (t - 0.5) * 0.9;
      const r = 1 + v * Math.cos((k * u) / 2);
      return [r * Math.cos(u), v * Math.sin((k * u) / 2), r * Math.sin(u)];
    });
  } else if (name === "klein") {
    // 흔히 보는 "병" 모양 (Wikipedia의 매개변수 식)
    g = grid(60, 30, (a, b) => {
      const u = a * Math.PI;
      const v = b * TAU;
      const cu = Math.cos(u);
      const su = Math.sin(u);
      const cv = Math.cos(v);
      const x = (-2 / 15) * cu * (3 * cv - 30 * su + 90 * cu ** 4 * su - 60 * cu ** 6 * su + 5 * cu * cv * su);
      const y = (-1 / 15) * su * (3 * cv - 3 * cu ** 2 * cv - 48 * cu ** 4 * cv + 48 * cu ** 6 * cv - 60 * su + 5 * cu * cv * su - 5 * cu ** 3 * cv * su - 80 * cu ** 5 * cv * su + 80 * cu ** 7 * cv * su);
      const z = (2 / 15) * (3 + 5 * cu * su) * Math.sin(v);
      return [x, -y, z];
    });
  } else {
    // 토러스 매듭을 따라가는 관 (곡선의 접선에 수직인 원) — 도넛 둘레를 p번, 구멍을 q번 감는다
    const p = a || 2;
    const q = b || 3;
    const c = (t: number): V => [(2 + Math.cos(q * t)) * Math.cos(p * t), (2 + Math.cos(q * t)) * Math.sin(p * t), -Math.sin(q * t)];
    const tube = Math.min(0.42, 1.5 / q);
    g = grid(60 * Math.max(p, q), 12, (s, w0) => {
      const t = s * TAU;
      const p = c(t);
      const h = 1e-3;
      const q = c(t + h);
      const T = norm([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
      const N = norm(cross(T, [0.3, 0.2, 1]));
      const B = cross(T, N);
      const w = w0 * TAU;
      const r = tube;
      return [p[0] + r * (Math.cos(w) * N[0] + Math.sin(w) * B[0]), p[2] + r * (Math.cos(w) * N[2] + Math.sin(w) * B[2]), p[1] + r * (Math.cos(w) * N[1] + Math.sin(w) * B[1])];
    });
  }
  const fitted = fit(g);
  if (meshCache.size > 24) meshCache.clear();
  meshCache.set(key, fitted);
  return fitted;
}

const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export interface Patch {
  d: string;
  fill: string;
}

/** 그물 → 칠한 조각 (먼 것부터). 양면 곡면이라 법선의 방향과 상관없이 밝기를 준다 */
export function paintMesh(g: V[][], view: View3, scale: number, cx: number, cy: number, hue: number): Patch[] {
  const L = norm([-0.4, 0.75, 0.55]);
  const R = g.map((row) => row.map((p) => rotate(p, view)));
  const quads: Array<{ pts: V[]; z: number }> = [];
  for (let i = 0; i < R.length - 1; i++)
    for (let j = 0; j < (R[0]?.length ?? 1) - 1; j++) {
      const pts = [R[i]![j]!, R[i + 1]![j]!, R[i + 1]![j + 1]!, R[i]![j + 1]!];
      quads.push({ pts, z: (pts[0]![2] + pts[1]![2] + pts[2]![2] + pts[3]![2]) / 4 });
    }
  quads.sort((a, b) => a.z - b.z);
  return quads.map(({ pts }) => {
    const [p0, p1, p2, p3] = pts as [V, V, V, V];
    const n = norm(cross([p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]], [p3[0] - p1[0], p3[1] - p1[1], p3[2] - p1[2]]));
    const I = Math.abs(n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
    // 보는 쪽을 향하면 조금 더 밝게 (앞뒤가 구별되게)
    const facing = n[2] > 0 ? 6 : 0;
    const light = Math.round(36 + 42 * I + facing);
    return { d: `M${pts.map((p) => `${(cx + p[0] * scale).toFixed(1)},${(cy - p[1] * scale).toFixed(1)}`).join("L")}Z`, fill: `hsl(${hue} 58% ${light}%)` };
  });
}

// ─────────────────────────────────────────────────────────── 종수 (거리 함수)

/** 종수 n: 0 = 구, 1 = 도넛, 2·3·4 = 구멍이 n개인 도넛 (도넛 n개를 매끄럽게 붙인 것) */
export function genusSdf(n: number): (p: V) => number {
  if (n <= 0) return (p) => Math.hypot(...p) - 0.95;
  const R = n === 1 ? 0.8 : 0.5;
  const r = n === 1 ? 0.34 : 0.22;
  const gap = 0.95;
  const centers = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * gap);
  const k = 0.12;
  return (p) => {
    let d = Infinity;
    for (const cx of centers) {
      const t = Math.hypot(Math.hypot(p[0] - cx, p[2]) - R, p[1]) - r;
      // 매끄러운 합집합
      const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (t - d)) / k));
      d = d === Infinity ? t : t * (1 - h) + d * h - k * h * (1 - h);
    }
    return d;
  };
}

// ─────────────────────────────────────────────────────────── 평면 프랙탈

type P = [number, number];

/** 코흐 눈송이 n단계: 처음 삼각형에 대한 둘레·넓이 배 (둘레 → ∞, 넓이 → 8/5) */
export function kochStats(n: number): { perimeter: number; area: number } {
  return { perimeter: (4 / 3) ** n, area: 8 / 5 - (3 / 5) * (4 / 9) ** n };
}

/** 시에르핀스키 n단계: 남은 넓이 배 (3/4)ⁿ → 0 */
export const sierpinskiArea = (n: number): number => (3 / 4) ** n;

/** 혼돈 게임: 아무 점에서 시작해 무작위 꼭짓점 쪽으로 반씩 — 시에르핀스키 삼각형이 나타난다 */
export function chaosGame(count: number, seed = 7): P[] {
  const V3: P[] = [
    [0, 1],
    [-Math.sqrt(3) / 2, -0.5],
    [Math.sqrt(3) / 2, -0.5],
  ];
  let r = seed >>> 0 || 1;
  const rand = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  let x = 0.1;
  let y = 0.2;
  const out: P[] = [];
  for (let i = 0; i < count; i++) {
    const v = V3[Math.floor(rand() * 3)] as P;
    x = (x + v[0]) / 2;
    y = (y + v[1]) / 2;
    if (i >= 8) out.push([x, y]);
  }
  return out;
}

/** 코흐 눈송이 (단위 원 안, 위가 꼭짓점) — 점들 (닫힌 다각형) */
export function koch(n: number): P[] {
  const s = Math.min(6, Math.max(0, n));
  let pts: P[] = [0, 1, 2].map((k) => [Math.sin((k * TAU) / 3), Math.cos((k * TAU) / 3)] as P);
  for (let it = 0; it < s; it++) {
    const next: P[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i] as P;
      const b = pts[(i + 1) % pts.length] as P;
      const dx = (b[0] - a[0]) / 3;
      const dy = (b[1] - a[1]) / 3;
      const p1: P = [a[0] + dx, a[1] + dy];
      const p2: P = [a[0] + 2 * dx, a[1] + 2 * dy];
      // 바깥쪽으로 정삼각형 꼭짓점 (오른쪽으로 60° 돌리기 — 시계 방향 다각형의 바깥)
      const peak: P = [p1[0] + dx * 0.5 + dy * (Math.sqrt(3) / 2), p1[1] + dy * 0.5 - dx * (Math.sqrt(3) / 2)];
      next.push(a, p1, peak, p2);
    }
    pts = next;
  }
  return pts;
}

/** 시에르핀스키 삼각형 — 칠할 작은 삼각형들 */
export function sierpinski(n: number): P[][] {
  const s = Math.min(8, Math.max(0, n));
  let tris: P[][] = [
    [
      [0, 1],
      [-Math.sqrt(3) / 2, -0.5],
      [Math.sqrt(3) / 2, -0.5],
    ],
  ];
  const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  for (let it = 0; it < s; it++) {
    tris = tris.flatMap(([a, b, c]) => {
      const ab = mid(a as P, b as P);
      const bc = mid(b as P, c as P);
      const ca = mid(c as P, a as P);
      return [
        [a as P, ab, ca],
        [ab, b as P, bc],
        [ca, bc, c as P],
      ];
    });
  }
  return tris;
}

/** 황금 나선: 피보나치 정사각형 n개와 사분원 호들 */
export function golden(n: number): { squares: Array<{ x: number; y: number; s: number; f: number }>; arcs: string[] } {
  const N = Math.min(14, Math.max(1, n));
  const fib = [1, 1];
  while (fib.length < N) fib.push((fib[fib.length - 1] as number) + (fib[fib.length - 2] as number));
  const squares: Array<{ x: number; y: number; s: number; f: number }> = [];
  const arcs: string[] = [];
  // 사각형을 반시계로 붙여 나간다: 오른쪽 → 위 → 왼쪽 → 아래
  let minX = 0;
  let minY = 0;
  let maxX = 1;
  let maxY = 1;
  squares.push({ x: 0, y: 0, s: 1, f: 1 });
  arcs.push(`M1,0A1,1 0 0 1 0,1`);
  for (let i = 1; i < N; i++) {
    const s = fib[i] as number;
    const dir = i % 4;
    // 붙일 자리: 1 왼쪽 · 2 아래 · 3 오른쪽 · 0 위 (화면 좌표, y 아래)
    const [x, y] = dir === 1 ? [minX - s, minY] : dir === 2 ? [minX, minY - s] : dir === 3 ? [maxX, minY] : [minX, maxY];
    const arc =
      dir === 1
        ? `M${x + s},${y + s}A${s},${s} 0 0 1 ${x},${y}`
        : dir === 2
          ? `M${x},${y + s}A${s},${s} 0 0 1 ${x + s},${y}`
          : dir === 3
            ? `M${x},${y}A${s},${s} 0 0 1 ${x + s},${y + s}`
            : `M${x + s},${y}A${s},${s} 0 0 1 ${x},${y + s}`;
    squares.push({ x, y, s, f: s });
    arcs.push(arc);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + s);
    maxY = Math.max(maxY, y + s);
  }
  return { squares, arcs };
}

// ─────────────────────────────────────────────────────────── 화소 그림

/** 만델브로 집합 — 보는 곳(가운데·너비)을 w×h 화소로. 바깥은 탈출 속도로 색칠 */
export function mandelbrot(zoom: { cx: number; cy: number; s: number }, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  const iter = Math.min(1200, Math.round(80 + 40 * Math.log2(3.2 / zoom.s + 1)));
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const cr = zoom.cx + ((px + 0.5) / w - 0.5) * zoom.s;
      const ci = zoom.cy - ((py + 0.5) / h - 0.5) * zoom.s * (h / w);
      let x = 0;
      let y = 0;
      let k = 0;
      while (k < iter && x * x + y * y <= 4) {
        const t = x * x - y * y + cr;
        y = 2 * x * y + ci;
        x = t;
        k++;
      }
      paintEscape(out, (py * w + px) * 4, k, iter, x, y);
    }
  return out;
}

/** 탈출 횟수 → 색 (집합 안은 어두운 남색, 밖은 매끄러운 무지개) */
function paintEscape(out: Uint8ClampedArray, i: number, k: number, iter: number, x: number, y: number): void {
  if (k >= iter) {
    out[i] = 20;
    out[i + 1] = 24;
    out[i + 2] = 48;
  } else {
    // 매끄러운 색 (탈출 횟수의 소수부)
    const mu = k + 1 - Math.log2(Math.log2(Math.sqrt(x * x + y * y)) || 1);
    const t = (mu / 40) % 1;
    out[i] = 255 * (0.5 + 0.5 * Math.cos(TAU * (t + 0.0)));
    out[i + 1] = 255 * (0.5 + 0.5 * Math.cos(TAU * (t + 0.15)));
    out[i + 2] = 255 * (0.5 + 0.5 * Math.cos(TAU * (t + 0.3)));
  }
  out[i + 3] = 255;
}

/** 줄리아 집합 — z → z² + c 에서 시작점 z가 달아나지 않는 곳. c가 만델브로 집합 안이면 이어진 한 덩어리 */
export function julia(c: { x: number; y: number }, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  const iter = 160;
  const span = 3.4;
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      let x = ((px + 0.5) / w - 0.5) * span;
      let y = -((py + 0.5) / h - 0.5) * span * (h / w);
      let k = 0;
      while (k < iter && x * x + y * y <= 4) {
        const t = x * x - y * y + c.x;
        y = 2 * x * y + c.y;
        x = t;
        k++;
      }
      paintEscape(out, (py * w + px) * 4, k, iter, x, y);
    }
  return out;
}

/** c가 만델브로 집합 안인지 (줄리아 집합이 이어져 있는지) */
export function inMandelbrot(c: { x: number; y: number }, iter = 500): boolean {
  let x = 0;
  let y = 0;
  for (let k = 0; k < iter; k++) {
    const t = x * x - y * y + c.x;
    y = 2 * x * y + c.y;
    x = t;
    if (x * x + y * y > 4) return false;
  }
  return true;
}

/** 로지스틱 사상 분기 도표 — 가로 r ∈ [r0, r1] (기본 2.5~4), 세로 x ∈ [0, 1] (점이 많이 찍힌 곳일수록 진하게) */
export function logistic(w: number, h: number, r0 = 2.5, r1 = 4): Uint8ClampedArray {
  const count = new Float32Array(w * h);
  for (let px = 0; px < w; px++) {
    const r = r0 + ((r1 - r0) * (px + 0.5)) / w;
    let x = 0.5;
    for (let k = 0; k < 500; k++) x = r * x * (1 - x);
    for (let k = 0; k < 400; k++) {
      x = r * x * (1 - x);
      const py = Math.min(h - 1, Math.max(0, Math.floor((1 - x) * h)));
      count[py * w + px]! += 1;
    }
  }
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const a = Math.min(1, Math.sqrt(count[i]! / 30));
    out[i * 4] = 30;
    out[i * 4 + 1] = 60;
    out[i * 4 + 2] = 140;
    out[i * 4 + 3] = Math.round(255 * a);
  }
  return out;
}

/**
 * 한 r에서 xₙ₊₁ = r·xₙ(1−xₙ) 를 오래 돌린 뒤의 모습
 *   period: 결국 도는 주기 (1·2·4·8… / 혼돈이면 null)  · values: 마지막 값들
 *   lyap: 랴푸노프 지수 (평균 ln|r(1−2x)|) — 음수면 안정, 양수면 혼돈
 */
export function logisticOrbit(r0: number): { period: number | null; values: number[]; lyap: number } {
  const r = Math.min(4, Math.max(0, r0));
  let x = 0.5;
  for (let k = 0; k < 3000; k++) x = r * x * (1 - x);
  let sum = 0;
  const N = 2000;
  for (let k = 0; k < N; k++) {
    x = r * x * (1 - x);
    sum += Math.log(Math.max(1e-12, Math.abs(r * (1 - 2 * x))));
  }
  const values: number[] = [];
  for (let k = 0; k < 128; k++) {
    x = r * x * (1 - x);
    values.push(x);
  }
  let period: number | null = null;
  for (let p = 1; p <= 64 && period === null; p++) {
    let ok = true;
    for (let i = 0; i + p < values.length && ok; i++) if (Math.abs((values[i + p] as number) - (values[i] as number)) > 1e-5) ok = false;
    if (ok) period = p;
  }
  return { period, values, lyap: sum / N };
}

/** 같은 r에서 x₀부터 몇 번 돌린 값들 (시간에 따른 xₙ) */
export function logisticSeries(r: number, n: number, x0 = 0.2): number[] {
  const out = [x0];
  let x = x0;
  for (let k = 0; k < n; k++) out.push((x = r * x * (1 - x)));
  return out;
}

// ─────────────────────────────────────────────────────────── 로렌츠 끌개

export interface LorenzParams {
  s: number;
  r: number;
  b: number;
}
export const LORENZ0: LorenzParams = { s: 10, r: 28, b: 8 / 3 };
export const LORENZ_DT = 0.008;
const LORENZ_STEPS = 7000;

export const lorenzParams = (d: FigData): LorenzParams => ({ s: d.p?.s ?? LORENZ0.s, r: d.p?.r ?? LORENZ0.r, b: d.p?.b ?? LORENZ0.b });

/**
 * ρ에 따라 바뀌는 모습 — ρ < 1: 원점으로, 1 < ρ < ρ_H: 두 고정점 C± 중 하나로, ρ > ρ_H: 혼돈 (이상한 끌개)
 * ρ_H = σ(σ+β+3)/(σ−β−1) (호프 분기; σ ≤ β+1이면 혼돈 없음)
 */
export function lorenzRegime(L: LorenzParams): { rhoH: number; kind: "origin" | "fixed" | "chaos"; text: string } {
  const rhoH = L.s > L.b + 1 ? (L.s * (L.s + L.b + 3)) / (L.s - L.b - 1) : Infinity;
  if (L.r < 1) return { rhoH, kind: "origin", text: tr("ρ < 1 — 모든 길이 원점으로 모인다 (안정)", "ρ < 1 — every path settles at the origin (stable)") };
  if (L.r < rhoH) return { rhoH, kind: "fixed", text: tr(`1 < ρ < ρ_H ≈ ${Number.isFinite(rhoH) ? fmt(rhoH) : "∞"} — 두 고정점 C± 중 하나로 소용돌이치며 모인다`, `1 < ρ < ρ_H ≈ ${Number.isFinite(rhoH) ? fmt(rhoH) : "∞"} — paths spiral into one of the two fixed points C±`) };
  return { rhoH, kind: "chaos", text: tr(`ρ > ρ_H ≈ ${fmt(rhoH)} — 혼돈: 두 날개를 예측할 수 없이 오간다`, `ρ > ρ_H ≈ ${fmt(rhoH)} — chaos: the path switches between the two wings unpredictably`) };
}

function lorenzRaw(L: LorenzParams, x0: number): V[] {
  const f = ([x, y, z]: V): V => [L.s * (y - x), x * (L.r - z) - y, x * y - L.b * z];
  let p: V = [x0, 0, 0];
  const dt = LORENZ_DT;
  const pts: V[] = [p];
  for (let k = 0; k < LORENZ_STEPS; k++) {
    // 4차 룽게-쿠타
    const k1 = f(p);
    const k2 = f([p[0] + (dt / 2) * k1[0], p[1] + (dt / 2) * k1[1], p[2] + (dt / 2) * k1[2]]);
    const k3 = f([p[0] + (dt / 2) * k2[0], p[1] + (dt / 2) * k2[1], p[2] + (dt / 2) * k2[2]]);
    const k4 = f([p[0] + dt * k3[0], p[1] + dt * k3[1], p[2] + dt * k3[2]]);
    p = [p[0] + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]), p[1] + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]), p[2] + (dt / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2])];
    if (!p.every(Number.isFinite)) break;
    pts.push(p);
  }
  return pts;
}

const lorenzCache = new Map<string, { a: V[]; b: V[] | null; split: number | null }>();

/**
 * 로렌츠 방정식을 따라간 길 (그리기 좌표, 반지름 1 안 — z가 위)
 *   butterfly: 시작이 0.00001 다른 두 번째 길도  · split: 두 길이 눈에 띄게 갈라진 시각 (안 갈라지면 null)
 */
export function lorenz(L: LorenzParams, butterfly = false): { a: V[]; b: V[] | null; split: number | null } {
  const key = `${L.s}|${L.r}|${L.b}|${butterfly}`;
  const hit = lorenzCache.get(key);
  if (hit) return hit;
  const A = lorenzRaw(L, 0.1);
  const B = butterfly ? lorenzRaw(L, 0.1 + 1e-5) : null;
  let split: number | null = null;
  if (B)
    for (let k = 0; k < Math.min(A.length, B.length); k++) {
      const a = A[k] as V;
      const b = B[k] as V;
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 1) {
        split = k * LORENZ_DT;
        break;
      }
    }
  // 두 길 모두가 들어가게 가운데·크기를 맞춘다
  const all = B ? A.concat(B) : A;
  const lo = [0, 1, 2].map((i) => Math.min(...all.map((p) => p[i] as number)));
  const hi = [0, 1, 2].map((i) => Math.max(...all.map((p) => p[i] as number)));
  const c = lo.map((v, i) => (v + (hi[i] as number)) / 2);
  const R = Math.max(1e-9, ...hi.map((v, i) => (v - (lo[i] as number)) / 2));
  const map = (p: V): V => [(p[0] - c[0]!) / R, (p[2] - c[2]!) / R, (p[1] - c[1]!) / R];
  const out = { a: A.map(map), b: B ? B.map(map) : null, split };
  if (lorenzCache.size > 30) lorenzCache.clear();
  lorenzCache.set(key, out);
  return out;
}

// ─────────────────────────────────────────────────────────── 라이프 게임

export const LIFE_ROWS = 26;
export const LIFE_COLS = 40;

/** 고스퍼 글라이더 총 (글라이더를 끝없이 쏘아 낸다) */
export const GOSPER: Array<[number, number]> = (
  [
    [5, 1], [5, 2], [6, 1], [6, 2],
    [5, 11], [6, 11], [7, 11], [4, 12], [8, 12], [3, 13], [9, 13], [3, 14], [9, 14], [6, 15], [4, 16], [8, 16], [5, 17], [6, 17], [7, 17], [6, 18],
    [3, 21], [4, 21], [5, 21], [3, 22], [4, 22], [5, 22], [2, 23], [6, 23], [1, 25], [2, 25], [6, 25], [7, 25],
    [3, 35], [4, 35], [3, 36], [4, 36],
  ] as Array<[number, number]>
).map(([r, c]) => [r + 1, c + 1]);

/** 판 크기 — 예전 노트(p 없음)는 26×40 */
export const LIFE_MIN = 10;
export const LIFE_MAX = 300;
/** IR(cells)에 담을 수 있는 산 칸 수 (shared/src/ir.ts Figure.cells 최대) */
export const LIFE_CELLS_MAX = 20000;
export function lifeSize(d: { p?: Record<string, number> | undefined }): { rows: number; cols: number } {
  const clamp = (v: number | undefined, def: number) => (v === undefined || !Number.isFinite(v) ? def : Math.max(LIFE_MIN, Math.min(LIFE_MAX, Math.round(v))));
  return { rows: clamp(d.p?.rows, LIFE_ROWS), cols: clamp(d.p?.cols, LIFE_COLS) };
}

/** 무작위로 채우기 (밀도 0~1) */
export function lifeRandom(density: number, seed: number, rows = LIFE_ROWS, cols = LIFE_COLS): Array<[number, number]> {
  let r = seed >>> 0 || 1;
  const rand = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const out: Array<[number, number]> = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) if (rand() < density && out.length < LIFE_CELLS_MAX) out.push([i, j]);
  return out;
}

/** 한 세대 앞으로 — 가장자리 밖은 죽은 칸, wrap이면 위아래·좌우가 이어진 도넛 판 */
export function lifeStep(cells: ReadonlyArray<readonly [number, number]>, rows = LIFE_ROWS, cols = LIFE_COLS, wrap = false): Array<[number, number]> {
  const alive = new Set(cells.map(([r, c]) => r * cols + c));
  const counts = new Map<number, number>();
  for (const [r, c] of cells)
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        let rr = r + dr;
        let cc = c + dc;
        if (wrap) {
          rr = (rr + rows) % rows;
          cc = (cc + cols) % cols;
        } else if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
        const k = rr * cols + cc;
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
  const next: Array<[number, number]> = [];
  for (const [k, n] of counts) if (n === 3 || (n === 2 && alive.has(k))) next.push([Math.floor(k / cols), k % cols]);
  return next.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/**
 * 가장자리 가까이에 산 칸이 있으면 그쪽으로 판을 넓힌다 (한 번에 step칸, 최대 LIFE_MAX).
 * 위·왼쪽으로 넓히면 모든 칸의 좌표를 그만큼 민다. 넓힌 게 없으면 null.
 */
export function lifeGrow(cells: ReadonlyArray<readonly [number, number]>, rows: number, cols: number, step = 8): { cells: Array<[number, number]>; rows: number; cols: number; dr: number; dc: number } | null {
  let top = false;
  let bottom = false;
  let left = false;
  let right = false;
  for (const [r, c] of cells) {
    if (r <= 1) top = true;
    if (r >= rows - 2) bottom = true;
    if (c <= 1) left = true;
    if (c >= cols - 2) right = true;
  }
  const addT = top ? Math.min(step, LIFE_MAX - rows) : 0;
  const addB = bottom ? Math.min(step, LIFE_MAX - rows - addT) : 0;
  const addL = left ? Math.min(step, LIFE_MAX - cols) : 0;
  const addR = right ? Math.min(step, LIFE_MAX - cols - addL) : 0;
  if (!addT && !addB && !addL && !addR) return null;
  return { cells: cells.map(([r, c]) => [r + addT, c + addL]), rows: rows + addT + addB, cols: cols + addL + addR, dr: addT, dc: addL };
}

/** 판 크기 바꾸기 — 줄이면 밖으로 나간 칸은 사라진다 */
export function lifeResize(cells: ReadonlyArray<readonly [number, number]>, rows: number, cols: number): Array<[number, number]> {
  return cells.filter(([r, c]) => r >= 0 && c >= 0 && r < rows && c < cols).map(([r, c]) => [r, c]);
}

/** 무늬 그림("O" = 산 칸) → 좌표 */
const pat = (rows: string[]): Array<[number, number]> => rows.flatMap((line, r) => [...line].flatMap((ch, c) => (ch === "O" ? [[r, c] as [number, number]] : [])));

/** 유명한 무늬 — 출처: LifeWiki (conwaylife.com/wiki) */
export const LIFE_PATTERNS: Array<{ key: string; ko: string; en: string; cells: Array<[number, number]> }> = [
  { key: "glider", ko: "글라이더", en: "Glider", cells: pat([".O.", "..O", "OOO"]) },
  { key: "lwss", ko: "경량 우주선", en: "LWSS", cells: pat([".O..O", "O....", "O...O", "OOOO."]) },
  { key: "pulsar", ko: "펄서", en: "Pulsar", cells: pat(["..OOO...OOO..", ".............", "O....O.O....O", "O....O.O....O", "O....O.O....O", "..OOO...OOO..", ".............", "..OOO...OOO..", "O....O.O....O", "O....O.O....O", "O....O.O....O", ".............", "..OOO...OOO.."]) },
  { key: "gun", ko: "고스퍼 글라이더 총", en: "Gosper glider gun", cells: GOSPER.map(([r, c]) => [r - 2, c - 2]) },
  { key: "rpent", ko: "R-펜토미노", en: "R-pentomino", cells: pat([".OO", "OO.", ".O."]) },
  { key: "acorn", ko: "도토리", en: "Acorn", cells: pat([".O.....", "...O...", "OO..OOO"]) },
  { key: "diehard", ko: "다이하드", en: "Diehard", cells: pat(["......O.", "OO......", ".O...OOO"]) },
  { key: "penta", ko: "펜타데카슬론", en: "Pentadecathlon", cells: pat(["..O....O..", "OO.OOOO.OO", "..O....O.."]) },
];

/** 무늬를 (r, c)를 가운데로 찍는다 (판 밖은 버림, 이미 산 칸과 합친다) */
export function lifeStamp(cells: ReadonlyArray<readonly [number, number]>, shape: ReadonlyArray<readonly [number, number]>, r: number, c: number, rows: number, cols: number): Array<[number, number]> {
  const h = Math.max(...shape.map(([a]) => a)) + 1;
  const w = Math.max(...shape.map(([, b]) => b)) + 1;
  const r0 = r - Math.floor(h / 2);
  const c0 = c - Math.floor(w / 2);
  const set = new Set(cells.map(([a, b]) => a * cols + b));
  const out = cells.map(([a, b]) => [a, b] as [number, number]);
  for (const [a, b] of shape) {
    const rr = a + r0;
    const cc = b + c0;
    if (rr < 0 || cc < 0 || rr >= rows || cc >= cols || set.has(rr * cols + cc)) continue;
    set.add(rr * cols + cc);
    out.push([rr, cc]);
  }
  return out;
}
