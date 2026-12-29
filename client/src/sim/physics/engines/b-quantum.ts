import { C, H, HBAR, ME, QE } from "./b-kit";

/**
 * 양자 모드 계산 (화면 없음) — 광전 효과 · 이중 슬릿 · 전자 회절 · 콤프턴 산란 · 터널링(시간 의존 슈뢰딩거) · 우물 속박 상태
 */

/** hc (eV·nm) ≈ 1239.84 */
export const HC_EVNM = (H * C) / QE / 1e-9;
/** 전자 정지 에너지 (eV) ≈ 510 999 */
export const ME_C2_EV = (ME * C * C) / QE;
/** 콤프턴 파장 h/(m_e c) ≈ 2.426 pm */
export const COMPTON_M = H / (ME * C);

// ─────────────────────────────── 광전 효과

/**
 * 일함수 (eV). 출처: HyperPhysics, "Work Functions for Photoelectric Effect" (Georgia State Univ.),
 * 값은 CRC Handbook of Chemistry and Physics 표에서 옮긴 것. 실제 값은 표면 상태에 따라 ±0.2 eV쯤 달라진다.
 */
export const METALS = [
  { id: "Cs", ko: "세슘", en: "Caesium", phi: 2.1 },
  { id: "Na", ko: "나트륨", en: "Sodium", phi: 2.28 },
  { id: "K", ko: "칼륨", en: "Potassium", phi: 2.3 },
  { id: "Ca", ko: "칼슘", en: "Calcium", phi: 2.9 },
  { id: "Zn", ko: "아연", en: "Zinc", phi: 4.3 },
  { id: "Cu", ko: "구리", en: "Copper", phi: 4.7 },
  { id: "Pt", ko: "백금", en: "Platinum", phi: 6.35 },
] as const;

/** 광자 에너지 (eV) */
export const photonEV = (nm: number) => HC_EVNM / nm;
/** 최대 운동 에너지 K_max = hf − φ (eV, 음수면 0) */
export const kMax = (nm: number, phi: number) => Math.max(0, photonEV(nm) - phi);
/** 문턱 파장 (nm): 이보다 길면 전자가 안 나온다 */
export const thresholdNm = (phi: number) => HC_EVNM / phi;

/**
 * 광전류 (포화 전류 = 1 × 세기).  V = 양극 전위 − 음극 전위 (음수 = 역전압).
 *   역전압이면 K > e|V| 인 전자만 도착 — 튀어나오는 K의 분포를 K_max 쪽으로 줄어드는 꼴로 잡아 (1 − |V|/K_max)²,
 *   순전압이면 모으는 비율이 서서히 포화. 정지 전압 V_s = K_max/e 에서 0.
 */
export function photoCurrent(V: number, kmax: number, intensity: number): number {
  if (kmax <= 0 || intensity <= 0) return 0;
  if (V >= 0) return intensity * (1 - 0.3 * Math.exp(-3 * V));
  const f = 1 + V / kmax;
  return f <= 0 ? 0 : intensity * 0.7 * f * f;
}

// ─────────────────────────────── 이중 슬릿 · 전자 파장

/** 이중 슬릿 세기 (가운데 = 1): cos²(πd sinθ/λ) · sinc²(πa sinθ/λ). y·L·a·d·λ는 같은 길이 단위 */
export function slitIntensity(y: number, lam: number, a: number, d: number, L: number, whichPath = false): number {
  const s = y / Math.hypot(y, L);
  const b = (Math.PI * a * s) / lam;
  const env = b === 0 ? 1 : (Math.sin(b) / b) ** 2;
  if (whichPath) return env; // 어느 슬릿인지 재면 간섭항이 사라지고 두 홑슬릿 무늬의 합만 남는다
  const c = Math.cos((Math.PI * d * s) / lam);
  return c * c * env;
}

/** 전압 V로 가속한 전자의 드브로이 파장 (m) — 상대론 보정 포함: p = √(2meV(1 + eV/2mc²)) */
export function electronLambda(V: number): number {
  const eV = QE * V;
  const p = Math.sqrt(2 * ME * eV * (1 + eV / (2 * ME * C * C)));
  return H / p;
}

/** 브래그 고리 반지름 (m): 2d sinθ = λ, 화면까지 L → r = L tan 2θ */
export function ringRadius(lam: number, d: number, L: number): number {
  const s = lam / (2 * d);
  if (s >= 1) return Infinity;
  return L * Math.tan(2 * Math.asin(s));
}

/** 데이비슨–거머: 니켈 표면 원자 줄 간격 D = 0.215 nm, 1차 극대 D sinφ = λ (각도, 라디안; 없으면 NaN) */
export const NI_ROW_M = 0.215e-9;
export function dgAngle(V: number): number {
  const s = electronLambda(V) / NI_ROW_M;
  return s > 1 ? NaN : Math.asin(s);
}

// ─────────────────────────────── 콤프턴 산란

/** 파장 변화 Δλ = (h/mc)(1 − cosθ) (m) */
export const comptonShift = (theta: number) => COMPTON_M * (1 - Math.cos(theta));

/** 들어온 광자 E (eV), 산란각 θ → 나간 광자 E′, 전자 운동 에너지, 전자 반동각 φ */
export function compton(E: number, theta: number): { E2: number; Ke: number; phi: number } {
  const r = E / ME_C2_EV;
  const E2 = E / (1 + r * (1 - Math.cos(theta)));
  // cot φ = (1 + E/mc²) tan(θ/2)
  const phi = theta <= 0 ? Math.PI / 2 : Math.atan(1 / ((1 + r) * Math.tan(theta / 2)));
  return { E2, Ke: E - E2, phi };
}

// ─────────────────────────────── 터널링 (1차원 시간 의존 슈뢰딩거)

/** 길이 단위 1 Å, 에너지 단위 ħ²/(m_e·Å²) ≈ 7.62 eV, 시간 단위 ħ/에너지 단위 ≈ 0.086 fs */
export const EU_EV = (HBAR * HBAR) / (ME * 1e-20) / QE;
export const TU_S = HBAR / (EU_EV * QE);

/** 사각 장벽 투과율 (평면파): E, V0 eV · 폭 a Å */
export function barrierT(E: number, V0: number, a: number): number {
  if (E <= 0) return 0;
  if (V0 === 0 || a === 0) return 1;
  const e = E / EU_EV;
  const v = V0 / EU_EV;
  if (Math.abs(e - v) < 1e-12) return 1 / (1 + (v * a * a) / 2);
  if (e < v) {
    const k = Math.sqrt(2 * (v - e));
    const s = Math.sinh(k * a);
    return 1 / (1 + (v * v * s * s) / (4 * e * (v - e)));
  }
  const k = Math.sqrt(2 * (e - v));
  const s = Math.sin(k * a);
  return 1 / (1 + (v * v * s * s) / (4 * e * (e - v)));
}

/** 가우스 파속 (운동량 퍼짐 σk = 1/(2σ)) 전체로 평균한 투과율 */
export function packetT(E: number, V0: number, a: number, sigma: number): number {
  const k0 = Math.sqrt((2 * E) / EU_EV);
  const sk = 1 / (2 * sigma);
  let num = 0;
  let den = 0;
  for (let i = -300; i <= 300; i++) {
    const k = k0 + (i / 60) * sk;
    if (k <= 0) continue;
    const w = Math.exp(-((k - k0) ** 2) / (2 * sk * sk));
    num += w * barrierT((k * k * EU_EV) / 2, V0, a);
    den += w;
  }
  return den > 0 ? num / den : 0;
}

/** 제자리 기수-2 FFT (복소수를 실수부·허수부 배열로) */
export class FFT {
  readonly n: number;
  private rev: Uint32Array;
  private cs: Float64Array;
  private sn: Float64Array;
  constructor(n: number) {
    this.n = n;
    const bits = Math.round(Math.log2(n));
    this.rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
    this.cs = new Float64Array(n / 2);
    this.sn = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cs[i] = Math.cos((2 * Math.PI * i) / n);
      this.sn[i] = Math.sin((2 * Math.PI * i) / n);
    }
  }
  /** inverse면 e^{+i}, 1/n로 나눔 */
  run(re: Float64Array, im: Float64Array, inverse: boolean): void {
    const n = this.n;
    const rev = this.rev;
    for (let i = 0; i < n; i++) {
      const j = rev[i]!;
      if (j > i) {
        let t = re[i]!;
        re[i] = re[j]!;
        re[j] = t;
        t = im[i]!;
        im[i] = im[j]!;
        im[j] = t;
      }
    }
    const sg = inverse ? 1 : -1;
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let s = 0; s < n; s += size) {
        for (let k = 0; k < half; k++) {
          const wr = this.cs[k * step]!;
          const wi = sg * this.sn[k * step]!;
          const a = s + k;
          const b = a + half;
          const xr = re[b]! * wr - im[b]! * wi;
          const xi = re[b]! * wi + im[b]! * wr;
          re[b] = re[a]! - xr;
          im[b] = im[a]! - xi;
          re[a] = re[a]! + xr;
          im[a] = im[a]! + xi;
        }
      }
    }
    if (inverse) {
      const f = 1 / n;
      for (let i = 0; i < n; i++) {
        re[i] = re[i]! * f;
        im[i] = im[i]! * f;
      }
    }
  }
}

export interface TunnelParams {
  /** 파속 평균 에너지 (eV) */
  E: number;
  /** 장벽 높이 (eV) */
  V0: number;
  /** 장벽 폭 (Å) */
  a: number;
}

/**
 * 분할 단계 푸리에 방법: ψ ← e^{−iVΔt/2} · F⁻¹[e^{−ik²Δt/2} F[e^{−iVΔt/2} ψ]].
 * 매 단계가 유니터리라 노름이 보존된다. 경계는 주기적 — 파속이 가장자리에 닿기 전에 멈춘다 (tEnd).
 */
export class Tunnel {
  static readonly N = 2048;
  static readonly L = 400; // Å
  static readonly CENTER = 200;
  static readonly SIGMA = 15; // 처음 파속 폭 (Å)
  readonly x = new Float64Array(Tunnel.N);
  readonly V = new Float64Array(Tunnel.N); // 에너지 단위
  readonly re = new Float64Array(Tunnel.N);
  readonly im = new Float64Array(Tunnel.N);
  private vr = new Float64Array(Tunnel.N);
  private vi = new Float64Array(Tunnel.N);
  private kr = new Float64Array(Tunnel.N);
  private ki = new Float64Array(Tunnel.N);
  private fft = new FFT(Tunnel.N);
  readonly dx = Tunnel.L / Tunnel.N;
  dt = 0.05;
  t = 0;
  k0 = 1;
  tEnd = 100;
  p: TunnelParams = { E: 3, V0: 4, a: 3 };

  constructor(p?: TunnelParams) {
    for (let i = 0; i < Tunnel.N; i++) this.x[i] = i * this.dx;
    this.reset(p ?? this.p);
  }

  /** 장벽 왼쪽·오른쪽 끝 (Å) */
  get left() {
    return Tunnel.CENTER - this.p.a / 2;
  }
  get right() {
    return Tunnel.CENTER + this.p.a / 2;
  }

  reset(p: TunnelParams, dt = 0.05): void {
    this.p = { ...p };
    this.dt = dt;
    this.t = 0;
    const N = Tunnel.N;
    const v0 = p.V0 / EU_EV;
    this.k0 = Math.sqrt((2 * Math.max(0.01, p.E)) / EU_EV);
    const x0 = Tunnel.CENTER - 70;
    const s = Tunnel.SIGMA;
    const norm = 1 / Math.pow(2 * Math.PI * s * s, 0.25);
    for (let i = 0; i < N; i++) {
      const x = this.x[i]!;
      // 칸 [x−dx/2, x+dx/2]가 장벽과 겹치는 비율만큼 (가장자리 칸이 폭을 정확히 맞춘다)
      const ov = Math.max(0, Math.min(x + this.dx / 2, this.right) - Math.max(x - this.dx / 2, this.left));
      this.V[i] = (v0 * ov) / this.dx;
      const g = norm * Math.exp(-((x - x0) ** 2) / (4 * s * s));
      this.re[i] = g * Math.cos(this.k0 * x);
      this.im[i] = g * Math.sin(this.k0 * x);
      const ph = (-this.V[i]! * dt) / 2;
      this.vr[i] = Math.cos(ph);
      this.vi[i] = Math.sin(ph);
      // FFT 순서의 파수: 0, 1, …, N/2−1, −N/2, …, −1
      const k = ((i < N / 2 ? i : i - N) * 2 * Math.PI) / Tunnel.L;
      const pk = (-k * k * dt) / 2;
      this.kr[i] = Math.cos(pk);
      this.ki[i] = Math.sin(pk);
    }
    // 반사파·투과파가 주기 경계에 닿기 전 (중심이 약 140 Å 이동)
    this.tEnd = 140 / this.k0;
  }

  private mul(ar: Float64Array, ai: Float64Array): void {
    const re = this.re;
    const im = this.im;
    for (let i = 0; i < Tunnel.N; i++) {
      const r = re[i]!;
      const m = im[i]!;
      re[i] = r * ar[i]! - m * ai[i]!;
      im[i] = r * ai[i]! + m * ar[i]!;
    }
  }

  step(n = 1): void {
    for (let s = 0; s < n; s++) {
      this.mul(this.vr, this.vi);
      this.fft.run(this.re, this.im, false);
      this.mul(this.kr, this.ki);
      this.fft.run(this.re, this.im, true);
      this.mul(this.vr, this.vi);
      this.t += this.dt;
    }
  }

  get done(): boolean {
    return this.t >= this.tEnd;
  }

  norm(): number {
    let s = 0;
    for (let i = 0; i < Tunnel.N; i++) s += this.re[i]! ** 2 + this.im[i]! ** 2;
    return s * this.dx;
  }

  /** 장벽 오른쪽에 있을 확률 */
  probRight(): number {
    let s = 0;
    for (let i = 0; i < Tunnel.N; i++) if (this.x[i]! > this.right) s += this.re[i]! ** 2 + this.im[i]! ** 2;
    return s * this.dx;
  }

  /** 장벽 왼쪽에 있을 확률 */
  probLeft(): number {
    let s = 0;
    for (let i = 0; i < Tunnel.N; i++) if (this.x[i]! < this.left) s += this.re[i]! ** 2 + this.im[i]! ** 2;
    return s * this.dx;
  }
}

// ─────────────────────────────── 유한 우물의 속박 상태

export interface BoundState {
  /** 에너지 (eV, 우물 밖 = 0 기준이라 음수) */
  E: number;
  /** 고유 함수 (최댓값 1로 맞춤) */
  psi: Float64Array;
}

/**
 * 깊이 V0 (eV) · 폭 a (Å) 사각 우물의 속박 상태 — 유한 차분 해밀토니안(삼중 대각)을
 * 스투름 수열 이분법으로 고윳값을, 역반복법으로 고유 함수를 구한다. x 격자는 [−X, X].
 */
export function wellStates(V0: number, a: number, n = 420): { x: Float64Array; V: Float64Array; states: BoundState[] } {
  const X = a / 2 + 8 + a * 0.6;
  const x = new Float64Array(n);
  const V = new Float64Array(n);
  const dx = (2 * X) / (n - 1);
  const v0 = V0 / EU_EV;
  for (let i = 0; i < n; i++) {
    x[i] = -X + i * dx;
    V[i] = Math.abs(x[i]!) <= a / 2 ? -v0 : 0;
  }
  const off = -1 / (2 * dx * dx);
  const diag = new Float64Array(n);
  for (let i = 0; i < n; i++) diag[i] = 1 / (dx * dx) + V[i]!;
  // λ보다 작은 고윳값의 개수 (스투름)
  const count = (lam: number) => {
    let c = 0;
    let q = diag[0]! - lam;
    if (q < 0) c++;
    for (let i = 1; i < n; i++) {
      q = diag[i]! - lam - (off * off) / (q === 0 ? 1e-300 : q);
      if (q < 0) c++;
    }
    return c;
  };
  const nb = count(0);
  const states: BoundState[] = [];
  for (let k = 0; k < Math.min(nb, 8); k++) {
    let lo = -v0;
    let hi = 0;
    for (let it = 0; it < 70; it++) {
      const mid = (lo + hi) / 2;
      if (count(mid) > k) hi = mid;
      else lo = mid;
    }
    const e = (lo + hi) / 2;
    states.push({ E: e * EU_EV, psi: inverseIter(diag, off, e + 1e-9, n) });
  }
  return { x, V, states };
}

/** (H − σ)y = b 를 토마스 알고리즘으로 몇 번 풀어 σ 근처 고유 벡터를 얻는다 */
function inverseIter(diag: Float64Array, off: number, sigma: number, n: number): Float64Array {
  let y = new Float64Array(n).fill(1);
  const c = new Float64Array(n);
  const d = new Float64Array(n);
  for (let it = 0; it < 4; it++) {
    // 앞으로 지우기
    let b0 = diag[0]! - sigma;
    c[0] = off / b0;
    d[0] = y[0]! / b0;
    for (let i = 1; i < n; i++) {
      b0 = diag[i]! - sigma - off * c[i - 1]!;
      if (b0 === 0) b0 = 1e-300;
      c[i] = off / b0;
      d[i] = (y[i]! - off * d[i - 1]!) / b0;
    }
    const z = new Float64Array(n);
    z[n - 1] = d[n - 1]!;
    for (let i = n - 2; i >= 0; i--) z[i] = d[i]! - c[i]! * z[i + 1]!;
    let m = 0;
    for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(z[i]!));
    for (let i = 0; i < n; i++) z[i] = z[i]! / m;
    y = z;
  }
  // 왼쪽 첫 봉우리가 위로 가게 부호 맞춤
  let first = 0;
  for (let i = 0; i < n; i++)
    if (Math.abs(y[i]!) > 0.05) {
      first = y[i]!;
      break;
    }
  if (first < 0) for (let i = 0; i < n; i++) y[i] = -y[i]!;
  return y;
}

/** 시험용: 유한 우물 짝 바닥 상태의 해석해 (k tan(ka/2) = κ 이분법), eV */
export function wellGroundAnalytic(V0: number, a: number): number {
  const v0 = V0 / EU_EV;
  const f = (e: number) => {
    const k = Math.sqrt(2 * (e + v0));
    const kap = Math.sqrt(-2 * e);
    return k * Math.tan((k * a) / 2) - kap;
  };
  // 바닥 상태: ka/2 ∈ (0, π/2)
  const eMax = Math.min(-1e-12, (Math.PI / a) ** 2 / 2 - v0 - 1e-9);
  let lo = -v0 + 1e-12;
  let hi = eMax;
  for (let i = 0; i < 200; i++) {
    const m = (lo + hi) / 2;
    if (f(m) > 0) hi = m;
    else lo = m;
  }
  return ((lo + hi) / 2) * EU_EV;
}
