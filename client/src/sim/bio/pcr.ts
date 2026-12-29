/**
 * PCR과 전기 영동.
 * PCR: 한 사이클(변성 95 °C → 결합 55 °C → 신장 72 °C)마다 DNA가 (1 + E)배. 이상적이면 E = 1 → N₀·2ⁿ.
 *   후반 정체기: 프라이머·dNTP·효소가 모자라 E가 줄어든다 — 로지스틱 근사 E_n = E·(1 − N_n/K).
 *   가닥 셈 (E = 1): 원래 가닥 2 · 긴 가닥 2n · 표적 길이 가닥 2ⁿ⁺¹ − 2n − 2 → 표적 길이 이중 가닥 2ⁿ − 2n.
 *   출처: Mullis & Faloona, Methods Enzymol. 155:335 (1987); Saiki et al., Science 239:487 (1988) (Taq, 72 °C 신장, ~1 kb/분);
 *   Rychlik et al., Nucleic Acids Res. 18:6409 (1990) (정체기).
 * 전기 영동: 선형 DNA의 이동 거리는 분해 범위 안에서 log(bp)에 대해 거의 직선 (반대수 표준 곡선).
 *   출처: Helling, Goodman & Boyer, J. Virol. 14:1235 (1974); Sambrook & Russell, Molecular Cloning 3판 5장 (아가로스 농도별 분리 범위).
 *   사다리: NEB 100 bp DNA Ladder (N3231) 띠 크기.
 */

// ─────────────────────────────── PCR

/** 사이클마다 복사본 수 (길이 cycles+1) — E: 효율 0~1, K: 정체기 상한 (Infinity면 없음) */
export function pcrCurve(N0: number, cycles: number, E: number, K = Infinity): number[] {
  const out = [N0];
  let N = N0;
  for (let n = 0; n < cycles; n++) {
    const e = Number.isFinite(K) ? E * Math.max(0, 1 - N / K) : E;
    N = N * (1 + e);
    out.push(N);
  }
  return out;
}

/** 이상적 PCR(E=1)에서 n 사이클 뒤 가닥 종류 (주형 이중 가닥 1개에서) */
export function strandCounts(n: number): { original: number; long: number; short: number; exactDuplex: number } {
  const O = 2;
  let L = 0;
  let S = 0;
  for (let i = 0; i < n; i++) {
    // 모든 가닥이 주형이 된다: 원래 → 긴 가닥, 긴 가닥 → 표적 길이, 표적 길이 → 표적 길이
    const nL = L + O;
    const nS = 2 * S + L;
    L = nL;
    S = nS;
  }
  return { original: O, long: L, short: S, exactDuplex: Math.max(0, 2 ** n - 2 * n) };
}

export type Phase = "denature" | "anneal" | "extend";
export const PHASES: Array<{ k: Phase; T: number; ko: string; en: string }> = [
  { k: "denature", T: 95, ko: "변성", en: "Denature" },
  { k: "anneal", T: 55, ko: "결합", en: "Anneal" },
  { k: "extend", T: 72, ko: "신장", en: "Extend" },
];

/** 한 사이클 안 위치 u(0~1) → 온도 (°C), 단계 — 각 단계 앞 20%는 온도 바꾸는 시간 */
export function cycleTemp(u: number): { T: number; phase: Phase; inPhase: number } {
  const x = Math.max(0, Math.min(0.99999, u)) * 3;
  const i = Math.floor(x);
  const f = x - i;
  const cur = PHASES[i]!;
  const prev = PHASES[(i + 2) % 3]!;
  const ramp = 0.2;
  const T = f < ramp ? prev.T + (cur.T - prev.T) * smooth(f / ramp) : cur.T;
  return { T, phase: cur.k, inPhase: f };
}
const smooth = (t: number) => t * t * (3 - 2 * t);

// ─────────────────────────────── 전기 영동

export const LADDER = [1517, 1200, 1000, 900, 800, 700, 600, 517, 500, 400, 300, 200, 100];

/** 아가로스 농도(%)별 잘 갈리는 선형 DNA 범위 (bp) — Sambrook & Russell 표 5-6을 로그로 이어 붙였다 */
const RANGES: Array<[number, number, number]> = [
  [0.3, 5000, 60000],
  [0.6, 1000, 20000],
  [0.7, 800, 10000],
  [0.9, 500, 7000],
  [1.2, 400, 6000],
  [1.5, 200, 3000],
  [2.0, 100, 2000],
  [3.0, 50, 800],
];
export function gelRange(agarose: number): [number, number] {
  const a = Math.max(RANGES[0]![0], Math.min(RANGES[RANGES.length - 1]![0], agarose));
  let i = 0;
  while (i < RANGES.length - 2 && RANGES[i + 1]![0] < a) i++;
  const [x0, l0, h0] = RANGES[i]!;
  const [x1, l1, h1] = RANGES[i + 1]!;
  const t = (a - x0) / (x1 - x0);
  return [10 ** (Math.log10(l0) + t * (Math.log10(l1) - Math.log10(l0))), 10 ** (Math.log10(h0) + t * (Math.log10(h1) - Math.log10(h0)))];
}

/**
 * 띠의 상대 이동 거리 (0 = 우물, 1 = 겔 끝까지 다 감) — 범위 안에서 log(bp)에 직선,
 * 범위 밖은 부드럽게 눌린다 (큰 조각은 우물 근처에 몰리고, 작은 조각은 끝으로 빠진다).
 */
export function mobility(bp: number, agarose: number): number {
  const [lo, hi] = gelRange(agarose);
  const x = (Math.log10(hi) - Math.log10(bp)) / (Math.log10(hi) - Math.log10(lo)); // 0..1 (범위 안)
  // 0.1~0.9 사이는 그대로(직선), 바깥은 tanh로 눌러 0.02~1.0 안에 둔다
  const lin = 0.1 + 0.8 * x;
  if (x >= 0 && x <= 1) return lin;
  if (x < 0) return 0.1 + 0.08 * Math.tanh((0.8 * x) / 0.08);
  return 0.9 + 0.1 * Math.tanh((0.8 * (x - 1)) / 0.1);
}

/** 사다리 띠로 표준 곡선 log10(bp) = a + b·d 맞추기 (최소제곱) */
export function fitStandard(points: Array<{ bp: number; d: number }>): { a: number; b: number; r2: number } {
  const n = points.length;
  const xs = points.map((p) => p.d);
  const ys = points.map((p) => Math.log10(p.bp));
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) ** 2;
    syy += (ys[i]! - my) ** 2;
  }
  const b = sxx > 0 ? sxy / sxx : 0;
  return { a: my - b * mx, b, r2: sxx > 0 && syy > 0 ? (sxy * sxy) / (sxx * syy) : 1 };
}

// ─────────────────────────────── 퍼즐 (범인 찾기 · 친자 확인)

export interface Lane {
  id: string;
  ko: string;
  en: string;
  bands: number[];
  /** 사다리 */
  ladder?: boolean;
}
export interface Puzzle {
  kind: "crime" | "paternity";
  lanes: Lane[];
  /** 정답 레인 id */
  answer: string;
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** STR 자리 3개 — 자리마다 반복 수가 다른 대립유전자 크기 (bp). 서로 겹치지 않게 범위를 나눴다 */
const LOCI: number[][] = [
  [130, 150, 170, 190, 210, 230, 250],
  [320, 350, 380, 410, 440, 470],
  [620, 680, 740, 800, 860, 920, 980],
];

type Person = Array<[number, number]>;
const pickPair = (r: () => number, n: number): [number, number] => {
  const a = Math.floor(r() * n);
  let b = Math.floor(r() * n);
  if (r() < 0.75) while (b === a) b = Math.floor(r() * n);
  return [a, b];
};
const randomPerson = (r: () => number): Person => LOCI.map((L) => pickPair(r, L.length));
const bandsOf = (p: Person) => [...new Set(p.flatMap(([a, b], i) => [LOCI[i]![a]!, LOCI[i]![b]!]))].sort((x, y) => y - x);
const sameBands = (a: Person, b: Person) => bandsOf(a).join() === bandsOf(b).join();

export function makePuzzle(kind: "crime" | "paternity", seed: number): Puzzle {
  const r = rng(seed * 7919 + (kind === "crime" ? 1 : 2));
  const ladder: Lane = { id: "L", ko: "사다리", en: "Ladder", bands: LADDER, ladder: true };
  const n = 3;
  const answerIdx = Math.floor(r() * n);
  if (kind === "crime") {
    const people: Person[] = [];
    while (people.length < n) {
      const p = randomPerson(r);
      if (people.every((q) => !sameBands(p, q))) people.push(p);
    }
    const culprit = people[answerIdx]!;
    return {
      kind,
      answer: `S${answerIdx + 1}`,
      lanes: [ladder, { id: "E", ko: "현장", en: "Scene", bands: bandsOf(culprit) }, ...people.map((p, i) => ({ id: `S${i + 1}`, ko: `용의자 ${i + 1}`, en: `Suspect ${i + 1}`, bands: bandsOf(p) }))],
    };
  }
  // 친자 확인: 아이는 자리마다 엄마에게서 하나, 진짜 아빠에게서 하나를 받는다
  const mom = randomPerson(r);
  const dads: Person[] = [];
  const childFrom = (m: Person, d: Person): Person => m.map(([a, b], i) => [r() < 0.5 ? a : b, r() < 0.5 ? d[i]![0] : d[i]![1]] as [number, number]);
  const real = randomPerson(r);
  const child = childFrom(mom, real);
  // 아빠 후보: 정답은 real, 나머지는 적어도 한 자리에서 아이의 "아빠 쪽" 대립유전자를 줄 수 없는 사람
  for (let i = 0; i < n; i++) {
    if (i === answerIdx) {
      dads.push(real);
      continue;
    }
    let p: Person;
    let tries = 0;
    do {
      p = randomPerson(r);
      tries++;
    } while (tries < 200 && (couldBeFather(p, child, mom) || dads.some((q) => sameBands(p, q)) || sameBands(p, real)));
    dads.push(p);
  }
  return {
    kind,
    answer: `F${answerIdx + 1}`,
    lanes: [ladder, { id: "M", ko: "엄마", en: "Mother", bands: bandsOf(mom) }, { id: "C", ko: "아이", en: "Child", bands: bandsOf(child) }, ...dads.map((p, i) => ({ id: `F${i + 1}`, ko: `아빠 ${i + 1}`, en: `Father ${i + 1}`, bands: bandsOf(p) }))],
  };
}

/** 이 사람이 아빠일 수 있는가 — 모든 자리에서 아이의 대립유전자 하나는 엄마, 다른 하나는 이 사람에게서 */
export function couldBeFather(dad: Person, child: Person, mom: Person): boolean {
  return child.every(([a, b], i) => {
    const m = mom[i]!;
    const d = dad[i]!;
    const fromM = (x: number) => m[0] === x || m[1] === x;
    const fromD = (x: number) => d[0] === x || d[1] === x;
    return (fromM(a) && fromD(b)) || (fromM(b) && fromD(a));
  });
}

/** 레인 띠만으로 판정 (화면의 정답 확인용) — 범인: 띠가 똑같음 · 아빠: 아이 띠가 모두 엄마나 아빠 띠에 있고 자리마다 아빠가 하나는 준다 */
export function laneMatches(p: Puzzle, id: string): boolean {
  const lane = p.lanes.find((l) => l.id === id);
  if (!lane) return false;
  if (p.kind === "crime") return lane.bands.join() === p.lanes.find((l) => l.id === "E")!.bands.join();
  const mom = p.lanes.find((l) => l.id === "M")!.bands;
  const child = p.lanes.find((l) => l.id === "C")!.bands;
  return LOCI.every((L) => {
    const c = child.filter((b) => L.includes(b));
    const m = mom.filter((b) => L.includes(b));
    const d = lane.bands.filter((b) => L.includes(b));
    if (c.length === 1) return m.includes(c[0]!) && d.includes(c[0]!);
    const [x, y] = c as [number, number];
    return (m.includes(x) && d.includes(y)) || (m.includes(y) && d.includes(x));
  });
}
