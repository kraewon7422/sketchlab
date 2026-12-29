/**
 * 호지킨–헉슬리(Hodgkin–Huxley) 신경 세포막 모형.
 *   C dV/dt = I_stim − g_Na·m³h·(V − E_Na) − g_K·n⁴·(V − E_K) − g_L·(V − E_L)
 *   dx/dt = φ·(α_x(V)(1 − x) − β_x(V)·x),   x ∈ {m, h, n},   φ = 3^((T − 6.3)/10)
 * 원 논문: Hodgkin & Huxley, J. Physiol. 117:500 (1952) — 오징어 거대 축삭, 6.3 °C.
 * 여기 식은 휴지 전위를 −65 mV로 옮긴 요즘 표기 (Dayan & Abbott, Theoretical Neuroscience 5.6절; Gerstner et al., Neuronal Dynamics 2.2절):
 *   g_Na = 120, g_K = 36, g_L = 0.3 mS/cm² · E_Na = 50, E_K = −77, E_L = −54.387 mV · C = 1 μF/cm².
 *
 * 축삭 전도(cable): 칸마다 막 + 이웃 칸과 축 방향 저항 (Rall; Hodgkin & Huxley 1952 Part V는 18.5 °C에서 v = 18.8 m/s를 계산, 실측 21.2 m/s).
 *   전압은 반암시적(선형화한 이온 전류 + 축 방향 항을 뒤 시점으로)으로 풀어 큰 시간 간격에도 안정하다 (Hines, 1984).
 * 말이집 축삭: 랑비에 결절(길이 1 μm)에만 이온 통로 (밀도는 HH의 10배 — Frankenhaeuser–Huxley 형 결절 모형의 g_Na ≈ 1 S/cm²에 맞춤),
 *   결절 사이(≈ 지름 × 100, Rushton 1951)는 말이집이 막 정전 용량을 크게 줄인다 (c ≈ 0.005 μF/cm², 수십 겹 막을 직렬로).
 */

export const HH = { gNa: 120, gK: 36, gL: 0.3, ENa: 50, EK: -77, EL: -54.387, C: 1, Vrest: -65 } as const;

const vtrap = (x: number, y: number) => (Math.abs(x / y) < 1e-6 ? y * (1 - x / y / 2) : x / (Math.exp(x / y) - 1));

export const rates = {
  am: (V: number) => 0.1 * vtrap(-(V + 40), 10),
  bm: (V: number) => 4 * Math.exp(-(V + 65) / 18),
  ah: (V: number) => 0.07 * Math.exp(-(V + 65) / 20),
  bh: (V: number) => 1 / (1 + Math.exp(-(V + 35) / 10)),
  an: (V: number) => 0.01 * vtrap(-(V + 55), 10),
  bn: (V: number) => 0.125 * Math.exp(-(V + 65) / 80),
};

export const phi = (T: number) => 3 ** ((T - 6.3) / 10);

/** 정상 상태 게이트 값 */
export function steady(V: number): { m: number; h: number; n: number } {
  const m = rates.am(V) / (rates.am(V) + rates.bm(V));
  const h = rates.ah(V) / (rates.ah(V) + rates.bh(V));
  const n = rates.an(V) / (rates.an(V) + rates.bn(V));
  return { m, h, n };
}

export interface Stim {
  /** 시작 (ms), 길이 (ms), 세기 (μA/cm²) */
  t: number;
  dur: number;
  amp: number;
}

export interface HhOpts {
  stims: Stim[];
  /** 끝 시각 (ms) */
  T: number;
  dt?: number;
  /** 온도 (°C) */
  temp?: number;
  /** Na⁺ 통로 남은 비율 (TTX면 0), K⁺ 통로 남은 비율 (TEA면 0) */
  na?: number;
  k?: number;
}

export interface HhTrace {
  t: Float32Array;
  V: Float32Array;
  m: Float32Array;
  h: Float32Array;
  n: Float32Array;
  /** 전류 (μA/cm², 바깥으로 +) */
  INa: Float32Array;
  IK: Float32Array;
  /** 자극 전류 */
  I: Float32Array;
}

/** 한 칸짜리 막 (공간 고정 — space clamp) RK4 */
export function runHH(o: HhOpts): HhTrace {
  const dt = o.dt ?? 0.01;
  const N = Math.round(o.T / dt) + 1;
  const ph = phi(o.temp ?? 6.3);
  const gNa = HH.gNa * (o.na ?? 1);
  const gK = HH.gK * (o.k ?? 1);
  const out: HhTrace = { t: new Float32Array(N), V: new Float32Array(N), m: new Float32Array(N), h: new Float32Array(N), n: new Float32Array(N), INa: new Float32Array(N), IK: new Float32Array(N), I: new Float32Array(N) };
  const I = (t: number) => o.stims.reduce((s, st) => s + (t >= st.t && t < st.t + st.dur ? st.amp : 0), 0);
  const f = (t: number, y: number[]): number[] => {
    const [V, m, h, n] = y as [number, number, number, number];
    const iNa = gNa * m * m * m * h * (V - HH.ENa);
    const iK = gK * n ** 4 * (V - HH.EK);
    const iL = HH.gL * (V - HH.EL);
    return [
      (I(t) - iNa - iK - iL) / HH.C,
      ph * (rates.am(V) * (1 - m) - rates.bm(V) * m),
      ph * (rates.ah(V) * (1 - h) - rates.bh(V) * h),
      ph * (rates.an(V) * (1 - n) - rates.bn(V) * n),
    ];
  };
  const s0 = steady(HH.Vrest);
  let y = [HH.Vrest, s0.m, s0.h, s0.n];
  for (let i = 0; i < N; i++) {
    const t = i * dt;
    const [V, m, h, n] = y as [number, number, number, number];
    out.t[i] = t;
    out.V[i] = V;
    out.m[i] = m;
    out.h[i] = h;
    out.n[i] = n;
    out.INa[i] = gNa * m ** 3 * h * (V - HH.ENa);
    out.IK[i] = gK * n ** 4 * (V - HH.EK);
    out.I[i] = I(t);
    const k1 = f(t, y);
    const k2 = f(t + dt / 2, y.map((v, j) => v + (dt / 2) * k1[j]!));
    const k3 = f(t + dt / 2, y.map((v, j) => v + (dt / 2) * k2[j]!));
    const k4 = f(t + dt, y.map((v, j) => v + dt * k3[j]!));
    y = y.map((v, j) => v + (dt / 6) * (k1[j]! + 2 * k2[j]! + 2 * k3[j]! + k4[j]!));
  }
  return out;
}

/** 스파이크(0 mV를 위로 넘는 순간) 시각들 */
export function spikeTimes(tr: HhTrace, thresh = 0): number[] {
  const out: number[] = [];
  for (let i = 1; i < tr.V.length; i++) if (tr.V[i - 1]! < thresh && tr.V[i]! >= thresh) out.push(tr.t[i]!);
  return out;
}

// ───────────────────────────────── 축삭 전도 (케이블)

export interface CableOpts {
  /** 축삭 지름 (μm) */
  d: number;
  myelin: boolean;
  /** 길이 (mm) */
  L: number;
  /** 끝 시각 (ms) */
  T: number;
  temp?: number;
  dt?: number;
  /** 축삭 안 비저항 (Ω·cm) — HH 1952: 35.4 */
  Ri?: number;
  /** 기록 간격 (ms) */
  rec?: number;
}

export interface CableRun {
  /** 칸 가운데 위치 (mm) */
  x: Float32Array;
  /** 결절인가 (말이집이면 true인 칸만 통로가 있다) */
  node: Uint8Array;
  /** 기록 프레임마다 칸 전압 */
  frames: Float32Array[];
  times: number[];
  /** 앞쪽 25%와 75% 지점을 지난 시각으로 잰 전도 속도 (m/s, 못 지나가면 0) */
  v: number;
}

/** 칸(구획) 나누기 — 말이집이면 결절(1 μm)과 결절 사이(10토막)를 번갈아 */
function compartments(o: CableOpts): Array<{ len: number; node: boolean }> {
  const Lcm = o.L / 10;
  const dcm = o.d * 1e-4;
  const out: Array<{ len: number; node: boolean }> = [];
  if (!o.myelin) {
    const n = 300;
    for (let i = 0; i < n; i++) out.push({ len: Lcm / n, node: true });
    return out;
  }
  const nodeLen = 1e-4;
  const inter = 100 * dcm;
  const seg = 10;
  let x = 0;
  while (x < Lcm) {
    out.push({ len: nodeLen, node: true });
    x += nodeLen;
    for (let k = 0; k < seg && x < Lcm; k++) {
      out.push({ len: inter / seg, node: false });
      x += inter / seg;
    }
  }
  return out;
}

export function runCable(o: CableOpts): CableRun {
  const dt = o.dt ?? 0.005;
  const Ri = o.Ri ?? 35.4;
  const ph = phi(o.temp ?? 6.3);
  const dcm = o.d * 1e-4;
  const comps = compartments(o);
  const n = comps.length;
  // 칸 넓이 (cm²), 정전 용량 (μF), 통로 (mS)
  const A = comps.map((c) => Math.PI * dcm * c.len);
  const cm = comps.map((c) => (c.node ? 1 : 0.005));
  const dens = o.myelin ? 10 : 1;
  const gNa = comps.map((c, i) => (c.node ? HH.gNa * dens * A[i]! : 0));
  const gK = comps.map((c, i) => (c.node ? HH.gK * dens * A[i]! : 0));
  // 말이집 아래 누설은 아주 작다 (막 여러 겹)
  const gL = comps.map((c, i) => (c.node ? HH.gL * dens : 0.003) * A[i]!);
  const Cap = comps.map((_, i) => cm[i]! * A[i]!);
  // 이웃 칸 사이 축 방향 전도도 (mS) = 단면적 / (Ri · 중심 거리) · 1000
  const area = (Math.PI * dcm * dcm) / 4;
  const gax = new Float64Array(Math.max(0, n - 1));
  for (let i = 0; i < n - 1; i++) gax[i] = (1000 * area) / (Ri * (comps[i]!.len / 2 + comps[i + 1]!.len / 2));
  const s0 = steady(HH.Vrest);
  const V = new Float64Array(n).fill(HH.Vrest);
  const m = new Float64Array(n).fill(s0.m);
  const h = new Float64Array(n).fill(s0.h);
  const nn = new Float64Array(n).fill(s0.n);
  const x = new Float32Array(n);
  const node = new Uint8Array(n);
  let pos = 0;
  comps.forEach((c, i) => {
    x[i] = (pos + c.len / 2) * 10;
    pos += c.len;
    node[i] = c.node ? 1 : 0;
  });
  // 자극: 왼쪽 끝 칸들(처음 결절)에 짧은 전류 — 0.3 ms
  const stimIdx: number[] = [];
  for (let i = 0; i < n && stimIdx.length < (o.myelin ? 1 : 3); i++) if (comps[i]!.node) stimIdx.push(i);
  // μA — 반무한 케이블의 입력 전도도는 d^1.5에 비례하므로 같은 배율로 키운다 (역치의 몇 배)
  const stimAmp = 6e-4 * o.d ** 1.5;
  const rec = o.rec ?? 0.05;
  const frames: Float32Array[] = [];
  const times: number[] = [];
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  const c = new Float64Array(n);
  const r = new Float64Array(n);
  const steps = Math.round(o.T / dt);
  const xq1 = 0.25 * o.L;
  const xq2 = 0.75 * o.L;
  const i1 = nearestNode(x, node, xq1);
  const i2 = nearestNode(x, node, xq2);
  let t1 = -1;
  let t2 = -1;
  let nextRec = 0;
  for (let s = 0; s <= steps; s++) {
    const t = s * dt;
    if (t >= nextRec - 1e-9) {
      frames.push(Float32Array.from(V));
      times.push(t);
      nextRec += rec;
    }
    // 게이트: 지수 오일러 (Rush–Larsen)
    for (let i = 0; i < n; i++) {
      if (!node[i]) continue;
      const v = V[i]!;
      const upd = (g: number, al: number, be: number) => {
        const tau = 1 / (ph * (al + be));
        const inf = al / (al + be);
        return inf + (g - inf) * Math.exp(-dt / tau);
      };
      m[i] = upd(m[i]!, rates.am(v), rates.bm(v));
      h[i] = upd(h[i]!, rates.ah(v), rates.bh(v));
      nn[i] = upd(nn[i]!, rates.an(v), rates.bn(v));
    }
    // 전압: (C/dt + g + Σg_ax) V' − Σ g_ax V'_이웃 = C/dt V + Σ g E + I
    for (let i = 0; i < n; i++) {
      const gna = gNa[i]! * m[i]! ** 3 * h[i]!;
      const gk = gK[i]! * nn[i]! ** 4;
      const gl = gL[i]!;
      const gl0 = i > 0 ? gax[i - 1]! : 0;
      const gr0 = i < n - 1 ? gax[i]! : 0;
      const C = Cap[i]! / dt;
      let I = 0;
      if (t < 0.3 && stimIdx.includes(i)) I = stimAmp;
      b[i] = C + gna + gk + gl + gl0 + gr0;
      a[i] = -gl0;
      c[i] = -gr0;
      r[i] = C * V[i]! + gna * HH.ENa + gk * HH.EK + gl * HH.EL + I;
    }
    // 토머스 알고리즘 (삼중 대각)
    for (let i = 1; i < n; i++) {
      const w = a[i]! / b[i - 1]!;
      b[i] = b[i]! - w * c[i - 1]!;
      r[i] = r[i]! - w * r[i - 1]!;
    }
    V[n - 1] = r[n - 1]! / b[n - 1]!;
    for (let i = n - 2; i >= 0; i--) V[i] = (r[i]! - c[i]! * V[i + 1]!) / b[i]!;
    if (t1 < 0 && V[i1]! > -20) t1 = t;
    if (t2 < 0 && V[i2]! > -20) t2 = t;
  }
  const v = t1 >= 0 && t2 > t1 ? (x[i2]! - x[i1]!) / (t2 - t1) : 0; // mm/ms = m/s
  return { x, node, frames, times, v };
}

function nearestNode(x: Float32Array, node: Uint8Array, at: number): number {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < x.length; i++) {
    if (!node[i]) continue;
    const d = Math.abs(x[i]! - at);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

// ───────────────────────────────── 시냅스 (화학적 시냅스 → 시냅스 후 전위)

/**
 * 시냅스 후 막: τ_m dV/dt = −(V − V_rest) − R·g_syn(t)·(V − E_syn),  g_syn = Σ 알파 함수 g·(t/τ)e^(1 − t/τ).
 *   흥분성(글루탐산 → AMPA): E_syn = 0 mV · 억제성(GABA → GABA_A, Cl⁻): E_syn = −75 mV.
 *   방출되는 소포 수는 Ca²⁺ 유입에 대해 4제곱 근처로 늘어난다 (Dodge & Rahamimoff, J. Physiol. 193:419, 1967).
 *   축삭 둔덕 역치 ≈ −50 mV를 넘으면 시냅스 후 신경이 활동 전위를 낸다 (그때는 +30 mV로 짧게 튀고 −70으로 되돌아간다).
 * 출처: Dayan & Abbott 5.8절 (알파 함수 시냅스); Kandel, Principles of Neural Science 6판 11–13장.
 */
export interface SynOpts {
  /** 시냅스 앞 활동 전위 시각 (ms) */
  spikes: number[];
  inhib: boolean;
  /** 바깥 Ca²⁺ (mM, 기본 2) */
  ca: number;
  /** 수용체 남은 비율 (차단제면 작게) */
  receptor: number;
  /** 분해 효소·재흡수가 느리면(억제제) 신경 전달 물질이 오래 남는다 — τ 배수 */
  clearance: number;
  T: number;
  dt?: number;
}
export interface SynRun {
  t: Float32Array;
  V: Float32Array;
  g: Float32Array;
  /** 소포 몇 개가 터졌나 (시냅스 앞 스파이크마다) */
  quanta: number[];
  /** 시냅스 후 활동 전위 시각 */
  post: number[];
}
export const SYN = { Vrest: -70, thresh: -50, tauM: 10, tau: 2, gq: 0.045 } as const;

/** Ca²⁺(mM)에 따른 방출 소포 수 — 2 mM에서 10개, 4제곱으로 포화 (Dodge–Rahamimoff 꼴) */
export const quantaFor = (ca: number) => Math.round((10 * (ca / (ca + 1.2)) ** 4) / (2 / 3.2) ** 4);

export function runSynapse(o: SynOpts): SynRun {
  const dt = o.dt ?? 0.05;
  const N = Math.round(o.T / dt) + 1;
  const E = o.inhib ? -75 : 0;
  const tau = SYN.tau * o.clearance;
  const q = quantaFor(o.ca);
  const out: SynRun = { t: new Float32Array(N), V: new Float32Array(N), g: new Float32Array(N), quanta: o.spikes.map(() => q), post: [] };
  let V: number = SYN.Vrest;
  let refr = -1;
  for (let i = 0; i < N; i++) {
    const t = i * dt;
    let g = 0;
    for (const s of o.spikes) {
      const u = (t - s - 0.5) / tau; // 0.5 ms 시냅스 지연
      if (u > 0) g += SYN.gq * q * o.receptor * u * Math.exp(1 - u);
    }
    out.t[i] = t;
    out.g[i] = g;
    if (t < refr) {
      // 시냅스 후 활동 전위 (모양만 — 1 ms 위로, 이어 과분극)
      const k = 1 - (refr - t) / 2;
      V = k < 0.25 ? 30 : SYN.Vrest - 8 * Math.exp(-(k - 0.25) * 4);
    } else {
      V += (dt / SYN.tauM) * (-(V - SYN.Vrest) - g * (V - E));
      if (V >= SYN.thresh) {
        out.post.push(t);
        refr = t + 2;
        V = 30;
      }
    }
    out.V[i] = V;
  }
  return out;
}
