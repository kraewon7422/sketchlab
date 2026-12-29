/**
 * 열기관 · 통계역학 계산 (순수 함수).
 *   이상 기체 사이클: 카르노 · 스털링 · 오토 · 디젤 · 브레이턴 — 과정마다 Q, W(기체가 한 일), ΔU, ΔS 와 P–V·T–S 경로
 *   랭킨: 물·수증기 포화표(간단히 줄인 표, 선형 보간)로 만든 교과서식 이상 랭킨 사이클 (포화 증기, 과열 없음)
 *   아인슈타인 고체: 진동자 N개에 에너지 양자 q개 → Ω = C(q+N−1, q), S = k ln Ω
 *   열전도 막대: 푸리에 법칙 1차원 열 방정식 ∂T/∂t = α ∂²T/∂x² (α = k/ρc), 양함수 FTCS (안정 조건 αΔt/Δx² ≤ ½)
 * 단위: SI (Pa, m³, K, J). 랭킨은 물 1 kg 기준 (J/kg, m³/kg).
 */

export const R = 8.314462618;
export const KB = 1.380649e-23;

export type EngineKey = "carnot" | "stirling" | "otto" | "diesel" | "brayton" | "rankine";
export type ProcKind = "isothermal" | "adiabatic" | "isochoric" | "isobaric";

export interface TState {
  P: number;
  V: number;
  T: number;
  S: number;
}

export interface Step {
  kind: ProcKind;
  /** 랭킨에서 쓰는 이름 (펌프·보일러·터빈·응축기) */
  role?: "pump" | "boiler" | "turbine" | "condenser";
  a: TState;
  b: TState;
  Q: number;
  W: number;
  /** 내부 에너지 변화 (랭킨은 엔탈피 변화 ΔH) */
  dU: number;
  dS: number;
  path: TState[];
  /** 재생기 안에서만 오가는 열 (스털링) — 바깥에서 받는 열에 넣지 않는다 */
  internal?: boolean;
}

export interface Cycle {
  engine: EngineKey;
  steps: Step[];
  Qin: number;
  Qout: number;
  W: number;
  eta: number;
  carnot: number;
  /** 입력이 맞지 않아 고친 것 */
  warn?: "thLow" | "clamped";
  steam: boolean;
}

export interface CycleParams {
  Th: number;
  Tc: number;
  /** 카르노·스털링: 부피비 V₂/V₁, 오토·디젤: 압축비, 브레이턴: 압력비 */
  r: number;
  gamma: number;
  n: number;
  /** 스털링 재생기 */
  regen: boolean;
}

const V_PER_MOL = 2e-3; // 가장 작은 부피 = 몰당 2 L

// ─────────────────────────────────────────────────────────── 이상 기체

function gasState(n: number, gamma: number, T: number, V: number): TState {
  const Cv = R / (gamma - 1);
  return { T, V, P: (n * R * T) / V, S: n * Cv * Math.log(T / 300) + n * R * Math.log(V / (n * V_PER_MOL)) };
}

function proc(kind: ProcKind, a: TState, b: TState, n: number, gamma: number): Step {
  const Cv = R / (gamma - 1);
  const dU = n * Cv * (b.T - a.T);
  let W = 0;
  if (kind === "isothermal") W = n * R * a.T * Math.log(b.V / a.V);
  else if (kind === "adiabatic") W = -dU;
  else if (kind === "isobaric") W = a.P * (b.V - a.V);
  const path: TState[] = [];
  const K = 48;
  for (let i = 0; i <= K; i++) {
    const t = i / K;
    let T: number;
    let V: number;
    if (kind === "isothermal") {
      T = a.T;
      V = a.V * (b.V / a.V) ** t;
    } else if (kind === "adiabatic") {
      V = a.V * (b.V / a.V) ** t;
      T = a.T * (a.V / V) ** (gamma - 1);
    } else if (kind === "isochoric") {
      V = a.V;
      T = a.T + (b.T - a.T) * t;
    } else {
      V = a.V + (b.V - a.V) * t;
      T = (a.P * V) / (n * R);
    }
    path.push(gasState(n, gamma, T, V));
  }
  return { kind, a, b, Q: dU + W, W, dU, dS: b.S - a.S, path };
}

function finish(engine: EngineKey, steps: Step[], p: CycleParams, warn?: Cycle["warn"], steam = false): Cycle {
  let Qin = 0;
  let Qout = 0;
  let W = 0;
  for (const s of steps) {
    W += s.W;
    if (s.internal) continue;
    if (s.Q > 0) Qin += s.Q;
    else Qout -= s.Q;
  }
  // 정의대로: 열효율 = 알짜 일 / 받은 열
  return { engine, steps, Qin, Qout, W, eta: Qin > 0 ? W / Qin : 0, carnot: 1 - p.Tc / p.Th, warn, steam };
}

export function cycle(engine: EngineKey, p: CycleParams): Cycle {
  if (engine === "rankine") return rankine(p);
  const { n, gamma } = p;
  const g = gamma;
  const Vmin = n * V_PER_MOL;
  const S = (T: number, V: number) => gasState(n, g, T, V);
  const Th = Math.max(p.Th, p.Tc * 1.01);
  const Tc = p.Tc;
  switch (engine) {
    case "carnot": {
      const r = Math.max(1.05, p.r);
      const k = (Th / Tc) ** (1 / (g - 1));
      const s1 = S(Th, Vmin);
      const s2 = S(Th, Vmin * r);
      const s3 = S(Tc, Vmin * r * k);
      const s4 = S(Tc, Vmin * k);
      return finish(engine, [proc("isothermal", s1, s2, n, g), proc("adiabatic", s2, s3, n, g), proc("isothermal", s3, s4, n, g), proc("adiabatic", s4, s1, n, g)], p);
    }
    case "stirling": {
      const r = Math.max(1.05, p.r);
      const s1 = S(Th, Vmin);
      const s2 = S(Th, Vmin * r);
      const s3 = S(Tc, Vmin * r);
      const s4 = S(Tc, Vmin);
      const steps = [proc("isothermal", s1, s2, n, g), proc("isochoric", s2, s3, n, g), proc("isothermal", s3, s4, n, g), proc("isochoric", s4, s1, n, g)];
      if (p.regen) {
        (steps[1] as Step).internal = true;
        (steps[3] as Step).internal = true;
      }
      return finish(engine, steps, p);
    }
    case "otto": {
      const r = Math.max(1.2, p.r);
      const Vmax = Vmin * r;
      const T2 = Tc * r ** (g - 1);
      const warn = Th <= T2 * 1.02 ? "thLow" : undefined;
      const T3 = Math.max(Th, T2 * 1.02);
      const s1 = S(Tc, Vmax);
      const s2 = S(T2, Vmin);
      const s3 = S(T3, Vmin);
      const s4 = S(T3 * r ** (1 - g), Vmax);
      return finish(engine, [proc("adiabatic", s1, s2, n, g), proc("isochoric", s2, s3, n, g), proc("adiabatic", s3, s4, n, g), proc("isochoric", s4, s1, n, g)], p, warn);
    }
    case "diesel": {
      const r = Math.max(1.5, p.r);
      const Vmax = Vmin * r;
      const T2 = Tc * r ** (g - 1);
      let warn: Cycle["warn"] = Th <= T2 * 1.02 ? "thLow" : undefined;
      let T3 = Math.max(Th, T2 * 1.02);
      // 차단비 rc = V₃/V₂ 는 압축비보다 작아야 한다
      if (T3 / T2 > r * 0.95) {
        T3 = T2 * r * 0.95;
        warn = "clamped";
      }
      const V3 = Vmin * (T3 / T2);
      const s1 = S(Tc, Vmax);
      const s2 = S(T2, Vmin);
      const s3 = S(T3, V3);
      const s4 = S(T3 * (V3 / Vmax) ** (g - 1), Vmax);
      return finish(engine, [proc("adiabatic", s1, s2, n, g), proc("isobaric", s2, s3, n, g), proc("adiabatic", s3, s4, n, g), proc("isochoric", s4, s1, n, g)], p, warn);
    }
    case "brayton": {
      const rp = Math.max(1.2, p.r);
      const V1 = Vmin * rp ** (1 / g);
      const T2 = Tc * rp ** ((g - 1) / g);
      const warn = Th <= T2 * 1.02 ? "thLow" : undefined;
      const T3 = Math.max(Th, T2 * 1.02);
      const s1 = S(Tc, V1);
      const s2 = S(T2, Vmin);
      const V3 = Vmin * (T3 / T2);
      const s3 = S(T3, V3);
      const s4 = S(T3 * rp ** (-(g - 1) / g), V3 * rp ** (1 / g));
      return finish(engine, [proc("adiabatic", s1, s2, n, g), proc("isobaric", s2, s3, n, g), proc("adiabatic", s3, s4, n, g), proc("isobaric", s4, s1, n, g)], p, warn);
    }
  }
}

/** 이론 효율 (교과서 식) — 시험과 화면 비교용 */
export function theoryEta(engine: EngineKey, p: CycleParams): number | null {
  const g = p.gamma;
  switch (engine) {
    case "carnot":
      return 1 - p.Tc / p.Th;
    case "otto":
      return 1 - p.r ** (1 - g);
    case "brayton":
      return 1 - p.r ** (-(g - 1) / g);
    case "stirling": {
      if (p.regen) return 1 - p.Tc / p.Th;
      const Cv = R / (g - 1);
      return (R * (p.Th - p.Tc) * Math.log(p.r)) / (R * p.Th * Math.log(p.r) + Cv * (p.Th - p.Tc));
    }
    case "diesel": {
      const T2 = p.Tc * p.r ** (g - 1);
      const rc = p.Th / T2;
      return 1 - (rc ** g - 1) / (g * p.r ** (g - 1) * (rc - 1));
    }
    default:
      return null;
  }
}

// ─────────────────────────────────────────────────────────── 랭킨 (물·수증기)

/**
 * 포화 물·수증기 표 (줄인 것) — T °C, P kPa, vf·vg m³/kg, hf·hfg kJ/kg, sf·sfg kJ/(kg·K)
 * 출처: 표준 증기표 (Çengel & Boles, Table A-4) 값을 반올림.
 */
export const STEAM: Array<[number, number, number, number, number, number, number, number]> = [
  [20, 2.339, 0.001002, 57.76, 83.91, 2453.5, 0.2965, 8.3696],
  [40, 7.384, 0.001008, 19.52, 167.53, 2406.0, 0.5724, 7.6832],
  [60, 19.94, 0.001017, 7.667, 251.13, 2357.5, 0.8312, 7.0784],
  [80, 47.39, 0.001029, 3.405, 334.88, 2308.0, 1.0753, 6.5369],
  [100, 101.42, 0.001043, 1.672, 419.17, 2256.4, 1.3072, 6.047],
  [120, 198.67, 0.00106, 0.8915, 503.81, 2202.1, 1.5279, 5.6013],
  [150, 476.16, 0.001091, 0.3925, 632.18, 2113.8, 1.8418, 4.9953],
  [180, 1002.8, 0.001127, 0.19384, 763.05, 2014.2, 2.1392, 4.4448],
  [200, 1554.9, 0.001157, 0.12721, 852.26, 1939.8, 2.3305, 4.1014],
  [250, 3976.2, 0.001252, 0.05008, 1085.7, 1714.6, 2.7935, 3.2785],
  [300, 8587.9, 0.001404, 0.02166, 1344.8, 1404.8, 3.2548, 2.4511],
  [350, 16529, 0.001741, 0.008806, 1670.9, 893.0, 3.78, 1.4335],
];

export interface Sat {
  T: number;
  P: number;
  vf: number;
  vg: number;
  hf: number;
  hfg: number;
  sf: number;
  sfg: number;
}

/** 포화 온도 (°C)로 표 보간 — 압력·부피는 로그로 보간해 더 정확하게 */
export function sat(Tc: number): Sat {
  const t = Math.max(20, Math.min(350, Tc));
  let i = 0;
  while (i < STEAM.length - 2 && (STEAM[i + 1] as number[])[0]! < t) i++;
  const a = STEAM[i]!;
  const b = STEAM[i + 1]!;
  const k = (t - a[0]) / (b[0] - a[0]);
  const lin = (j: number) => a[j]! + (b[j]! - a[j]!) * k;
  const log = (j: number) => Math.exp(Math.log(a[j]!) + (Math.log(b[j]!) - Math.log(a[j]!)) * k);
  return { T: t, P: log(1), vf: lin(2), vg: log(3), hf: lin(4), hfg: lin(5), sf: lin(6), sfg: lin(7) };
}

function rankine(p: CycleParams): Cycle {
  const tb = Math.max(100, Math.min(350, p.Th - 273.15));
  const tc = Math.max(20, Math.min(80, p.Tc - 273.15));
  const warn: Cycle["warn"] = tb !== p.Th - 273.15 || tc !== p.Tc - 273.15 ? "clamped" : undefined;
  const B = sat(tb);
  const L = sat(tc);
  const K = 273.15;
  // kJ → J
  const st = (T: number, P: number, v: number, s: number): TState => ({ T: T + K, P: P * 1000, V: v, S: s * 1000 });
  const wp = L.vf * (B.P - L.P); // kJ/kg
  const h1 = L.hf;
  const h2 = h1 + wp;
  const h3 = B.hf + B.hfg;
  const s3 = B.sf + B.sfg;
  const x4 = (s3 - L.sf) / L.sfg;
  const h4 = L.hf + x4 * L.hfg;
  const v4 = L.vf + x4 * (L.vg - L.vf);
  const S1 = st(tc, L.P, L.vf, L.sf);
  const S2 = st(tc + wp / 4.18, B.P, L.vf, L.sf);
  const S3 = st(tb, B.P, B.vg, s3);
  const S4 = st(tc, L.P, v4, s3);
  // 경로
  const pump: TState[] = [S1, S2];
  const boil: TState[] = [S2];
  for (let i = 1; i <= 24; i++) {
    const T = tc + ((tb - tc) * i) / 24;
    const q = sat(T);
    boil.push(st(T, B.P, L.vf + (B.vf - L.vf) * (i / 24), q.sf));
  }
  for (let i = 1; i <= 24; i++) {
    const x = i / 24;
    boil.push(st(tb, B.P, B.vf + x * (B.vg - B.vf), B.sf + x * B.sfg));
  }
  const turb: TState[] = [];
  for (let i = 0; i <= 32; i++) {
    const T = tb + ((tc - tb) * i) / 32;
    const q = sat(T);
    const x = Math.min(1, (s3 - q.sf) / q.sfg);
    turb.push(st(T, q.P, q.vf + x * (q.vg - q.vf), s3));
  }
  const cond: TState[] = [];
  for (let i = 0; i <= 24; i++) {
    const x = x4 * (1 - i / 24);
    cond.push(st(tc, L.P, L.vf + x * (L.vg - L.vf), L.sf + x * L.sfg));
  }
  const J = 1000;
  const steps: Step[] = [
    { kind: "adiabatic", role: "pump", a: S1, b: S2, Q: 0, W: -wp * J, dU: (h2 - h1) * J, dS: 0, path: pump },
    { kind: "isobaric", role: "boiler", a: S2, b: S3, Q: (h3 - h2) * J, W: 0, dU: (h3 - h2) * J, dS: S3.S - S2.S, path: boil },
    { kind: "adiabatic", role: "turbine", a: S3, b: S4, Q: 0, W: (h3 - h4) * J, dU: (h4 - h3) * J, dS: 0, path: turb },
    { kind: "isobaric", role: "condenser", a: S4, b: S1, Q: -(h4 - h1) * J, W: 0, dU: (h1 - h4) * J, dS: S1.S - S4.S, path: cond },
  ];
  return finish("rankine", steps, { ...p, Th: tb + K, Tc: tc + K }, warn, true);
}

/** 포화 돔 (T–s, P–v 그림용) */
export function steamDome(): Array<{ T: number; P: number; vf: number; vg: number; sf: number; sg: number }> {
  const out = [];
  for (let t = 20; t <= 350; t += 10) {
    const q = sat(t);
    out.push({ T: t + 273.15, P: q.P * 1000, vf: q.vf, vg: q.vg, sf: q.sf * 1000, sg: (q.sf + q.sfg) * 1000 });
  }
  // 임계점 (374 °C) 근처까지 이어 붙인다
  out.push({ T: 647.1, P: 22.06e6, vf: 0.003106, vg: 0.003106, sf: 4407, sg: 4407 });
  return out;
}

// ─────────────────────────────────────────────────────────── 아인슈타인 고체

const LNF: number[] = [0];
/** ln n! */
export function lnFact(n: number): number {
  for (let i = LNF.length; i <= n; i++) LNF.push(LNF[i - 1]! + Math.log(i));
  return LNF[n]!;
}

/** ln Ω(N, q) = ln C(q+N−1, q) */
export function lnOmega(N: number, q: number): number {
  if (N <= 0) return q === 0 ? 0 : -Infinity;
  return lnFact(q + N - 1) - lnFact(q) - lnFact(N - 1);
}

/** 두 고체 A·B가 에너지 q를 나눌 때, q_A마다 ln(Ω_A·Ω_B) */
export function shareTable(NA: number, NB: number, q: number): number[] {
  const out: number[] = [];
  for (let qa = 0; qa <= q; qa++) out.push(lnOmega(NA, qa) + lnOmega(NB, q - qa));
  return out;
}

/** 결정적 난수 (mulberry32) */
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

/**
 * 진동자들 사이 무작위 에너지 주고받기 — 양자 하나를 아무 진동자에서 아무 진동자로.
 * 모든 미시 상태가 같은 확률이 되는 방향(엔트로피 최대)으로 저절로 간다.
 */
export function exchange(osc: Int32Array, steps: number, rand: () => number): void {
  const N = osc.length;
  for (let s = 0; s < steps; s++) {
    const i = Math.floor(rand() * N);
    if (osc[i]! === 0) continue;
    const j = Math.floor(rand() * N);
    osc[i] = osc[i]! - 1;
    osc[j] = osc[j]! + 1;
  }
}

// ─────────────────────────────────────────────────────────── 열전도 막대

export type RodMat = "copper" | "aluminium" | "steel" | "glass" | "wood";

/** 재료 — 열전도율 k (W/(m·K)), 밀도 ρ (kg/m³), 비열 c (J/(kg·K)) · 실온 근처 값 */
export const ROD_MATS: Record<RodMat, { ko: string; en: string; k: number; rho: number; c: number }> = {
  copper: { ko: "구리", en: "Copper", k: 401, rho: 8960, c: 385 },
  aluminium: { ko: "알루미늄", en: "Aluminium", k: 237, rho: 2700, c: 897 },
  steel: { ko: "스테인리스강", en: "Stainless steel", k: 16, rho: 8000, c: 500 },
  glass: { ko: "유리", en: "Glass", k: 1.0, rho: 2500, c: 840 },
  wood: { ko: "나무 (소나무)", en: "Wood (pine)", k: 0.12, rho: 500, c: 1600 },
};

/** 정상 상태 (단열 안 한 막대): 직선 T(x) = Th + (Tc − Th)·x/L */
export const rodSteady = (x: number, L: number, Th: number, Tc: number): number => Th + ((Tc - Th) * x) / L;

/**
 * 옆면을 단열한 막대 — 왼쪽 끝은 Th로 붙잡고, 오른쪽 끝은 Tc로 붙잡거나(cold) 막는다(insulated: ∂T/∂x = 0).
 * 처음엔 막대 전체가 Tc. 마디 n개 (양 끝 포함).
 */
export class HeatRod {
  readonly n: number;
  readonly L: number;
  readonly k: number;
  readonly alpha: number;
  readonly T: Float64Array;
  Th: number;
  Tc: number;
  insulated = false;
  /** 흐른 시간 (s) */
  t = 0;

  constructor(mat: RodMat, L: number, n: number, Th: number, Tc: number) {
    const m = ROD_MATS[mat];
    this.n = n;
    this.L = L;
    this.k = m.k;
    this.alpha = m.k / (m.rho * m.c);
    this.Th = Th;
    this.Tc = Tc;
    this.T = new Float64Array(n).fill(Tc);
    this.T[0] = Th;
  }

  get dx(): number {
    return this.L / (this.n - 1);
  }

  /** 확산 시간 τ = L²/α — 대략 이만큼 지나면 정상 상태에 가깝다 (가장 느린 모드는 τ/π²) */
  get tau(): number {
    return (this.L * this.L) / this.alpha;
  }

  /** simT 초만큼 — 안정 조건 αΔt/Δx² ≤ 0.45 로 잘게 나눈다 */
  advance(simT: number): void {
    if (!(simT > 0)) return;
    const T = this.T;
    const n = this.n;
    const dtMax = (0.45 * this.dx * this.dx) / this.alpha;
    const steps = Math.min(50000, Math.ceil(simT / dtMax));
    const r = (this.alpha * (simT / steps)) / (this.dx * this.dx);
    for (let s = 0; s < steps; s++) {
      let prev = this.Th;
      T[0] = this.Th;
      for (let i = 1; i < n - 1; i++) {
        const cur = T[i]!;
        T[i] = cur + r * (prev - 2 * cur + T[i + 1]!);
        prev = cur;
      }
      // 막은 끝: 거울 마디 T[n] = T[n−2]
      T[n - 1] = this.insulated ? T[n - 1]! + 2 * r * (prev - T[n - 1]!) : this.Tc;
    }
    this.t += simT;
  }

  /** 뜨거운 끝으로 들어가는 열 흐름 밀도 q = −k ∂T/∂x (W/m², 2차 정확도 차분) */
  fluxIn(): number {
    const T = this.T;
    return (-this.k * (-3 * T[0]! + 4 * T[1]! - T[2]!)) / (2 * this.dx);
  }

  /** 차가운 끝으로 나가는 열 흐름 밀도 (W/m²) */
  fluxOut(): number {
    const T = this.T;
    const n = this.n;
    return (-this.k * (3 * T[n - 1]! - 4 * T[n - 2]! + T[n - 3]!)) / (2 * this.dx);
  }
}
