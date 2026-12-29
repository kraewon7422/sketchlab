import { EU_EV } from "./b-quantum";

/**
 * 1차원 시간 의존 슈뢰딩거 방정식 — 크랭크–니콜슨(Crank–Nicolson) 방법.
 *   (1 + iHΔt/2) ψⁿ⁺¹ = (1 − iHΔt/2) ψⁿ,  H = −½ ∂²/∂x² + V(x)   (ħ = mₑ = 1, 길이 Å, 에너지 단위 EU_EV ≈ 7.62 eV)
 *   케일리 꼴이라 매 단계가 정확히 유니터리 → 노름이 보존된다. 양 끝은 ψ = 0 (무한히 높은 벽).
 *   삼중 대각 행렬이라 한 단계 = O(N) (토마스 알고리즘, 앞으로 지우기 계수는 V·Δt가 바뀔 때만 다시 계산).
 */
export class CN1D {
  readonly n: number;
  readonly x0: number;
  readonly dx: number;
  readonly x: Float64Array;
  /** 에너지 단위 */
  readonly V: Float64Array;
  readonly re: Float64Array;
  readonly im: Float64Array;
  dt = 0.02;
  t = 0;
  // 토마스 계수: c′ᵢ (복소) 와 1/분모ᵢ (복소)
  private cr: Float64Array;
  private ci: Float64Array;
  private dr: Float64Array;
  private di: Float64Array;
  private wr: Float64Array;
  private wi: Float64Array;
  private rr: Float64Array;
  private ri: Float64Array;

  /** 안쪽 점 n개, 구간 (xMin, xMax) — 양 끝점 자체는 ψ = 0 */
  constructor(n: number, xMin: number, xMax: number) {
    this.n = n;
    this.x0 = xMin;
    this.dx = (xMax - xMin) / (n + 1);
    this.x = new Float64Array(n);
    for (let i = 0; i < n; i++) this.x[i] = xMin + (i + 1) * this.dx;
    this.V = new Float64Array(n);
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
    this.cr = new Float64Array(n);
    this.ci = new Float64Array(n);
    this.dr = new Float64Array(n);
    this.di = new Float64Array(n);
    this.wr = new Float64Array(n);
    this.wi = new Float64Array(n);
    this.rr = new Float64Array(n);
    this.ri = new Float64Array(n);
  }

  /** V(에너지 단위)·Δt를 정하고 계수를 다시 계산 */
  setup(V: ArrayLike<number>, dt: number): void {
    this.dt = dt;
    const n = this.n;
    for (let i = 0; i < n; i++) this.V[i] = V[i]!;
    this.factor();
  }

  /** V를 바꾼 뒤 (this.V를 직접 고쳤을 때) 다시 계산 */
  factor(): void {
    const n = this.n;
    const h = this.dt / 2;
    const k = 1 / (this.dx * this.dx);
    // A = I + i h H: 대각 1 + i h (k + V), 곁대각 o = −i h k/2 (순허수)
    const oi = (-h * k) / 2;
    let pr = 0; // c′ᵢ₋₁
    let pi = 0;
    for (let i = 0; i < n; i++) {
      // 분모 = aᵢ − o·c′ᵢ₋₁,  o·c′ = (i·oi)(pr + i pi) = −oi·pi + i oi·pr
      const br = 1 - -oi * pi;
      const bi = h * (k + this.V[i]!) - oi * pr;
      const m = br * br + bi * bi;
      const ir = br / m;
      const ii = -bi / m;
      this.dr[i] = ir;
      this.di[i] = ii;
      // c′ᵢ = o / 분모 = (i oi)(ir + i ii) = −oi·ii + i oi·ir
      pr = -oi * ii;
      pi = oi * ir;
      this.cr[i] = pr;
      this.ci[i] = pi;
    }
  }

  step(steps = 1): void {
    const n = this.n;
    const h = this.dt / 2;
    const k = 1 / (this.dx * this.dx);
    const oi = (-h * k) / 2; // A의 곁대각 (i·oi), B의 곁대각은 (−i·oi)
    const re = this.re;
    const im = this.im;
    const rr = this.rr;
    const ri = this.ri;
    const wr = this.wr;
    const wi = this.wi;
    for (let s = 0; s < steps; s++) {
      // r = Bψ,  B = I − i h H: 대각 1 − i h (k + V), 곁대각 −i·oi … 즉 (+i h k/2)
      for (let i = 0; i < n; i++) {
        const a = h * (k + this.V[i]!);
        let sr = re[i]! + a * im[i]!;
        let si = im[i]! - a * re[i]!;
        // 이웃 합 × (−i·oi):  (−i oi)(ur + i ui) = oi·ui − i oi·ur
        let ur = 0;
        let ui = 0;
        if (i > 0) {
          ur += re[i - 1]!;
          ui += im[i - 1]!;
        }
        if (i < n - 1) {
          ur += re[i + 1]!;
          ui += im[i + 1]!;
        }
        sr += oi * ui;
        si -= oi * ur;
        rr[i] = sr;
        ri[i] = si;
      }
      // 앞으로 지우기: d′ᵢ = (rᵢ − o·d′ᵢ₋₁) / 분모ᵢ
      let pr = 0;
      let pi = 0;
      for (let i = 0; i < n; i++) {
        // o·d′ = (i oi)(pr + i pi) = −oi pi + i oi pr
        const xr = rr[i]! + oi * pi;
        const xi = ri[i]! - oi * pr;
        const ir = this.dr[i]!;
        const ii = this.di[i]!;
        pr = xr * ir - xi * ii;
        pi = xr * ii + xi * ir;
        wr[i] = pr;
        wi[i] = pi;
      }
      // 뒤로 대입: ψᵢ = d′ᵢ − c′ᵢ ψᵢ₊₁
      let nr = wr[n - 1]!;
      let ni = wi[n - 1]!;
      re[n - 1] = nr;
      im[n - 1] = ni;
      for (let i = n - 2; i >= 0; i--) {
        const cr = this.cr[i]!;
        const ci = this.ci[i]!;
        const vr = wr[i]! - (cr * nr - ci * ni);
        const vi = wi[i]! - (cr * ni + ci * nr);
        re[i] = vr;
        im[i] = vi;
        nr = vr;
        ni = vi;
      }
      this.t += this.dt;
    }
  }

  norm(): number {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += this.re[i]! ** 2 + this.im[i]! ** 2;
    return s * this.dx;
  }

  /** 합이 1이 되게 */
  normalize(): void {
    const f = 1 / Math.sqrt(this.norm() || 1);
    for (let i = 0; i < this.n; i++) {
      this.re[i] = this.re[i]! * f;
      this.im[i] = this.im[i]! * f;
    }
  }

  /** ⟨x⟩ (Å) */
  meanX(): number {
    let s = 0;
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      const p = this.re[i]! ** 2 + this.im[i]! ** 2;
      s += p * this.x[i]!;
      w += p;
    }
    return w > 0 ? s / w : 0;
  }

  /** ⟨H⟩ (에너지 단위) — 격자 해밀토니안 그대로 */
  energy(): number {
    const n = this.n;
    const k = 1 / (this.dx * this.dx);
    let e = 0;
    let w = 0;
    for (let i = 0; i < n; i++) {
      const r = this.re[i]!;
      const m = this.im[i]!;
      const lr = (i > 0 ? this.re[i - 1]! : 0) + (i < n - 1 ? this.re[i + 1]! : 0);
      const li = (i > 0 ? this.im[i - 1]! : 0) + (i < n - 1 ? this.im[i + 1]! : 0);
      // (Hψ)ᵢ = k ψᵢ − k/2 (ψᵢ₋₁ + ψᵢ₊₁) + Vᵢ ψᵢ ;  Re(ψ* Hψ)
      const hr = (k + this.V[i]!) * r - (k / 2) * lr;
      const hi = (k + this.V[i]!) * m - (k / 2) * li;
      e += r * hr + m * hi;
      w += r * r + m * m;
    }
    return w > 0 ? e / w : 0;
  }

  /** x > at 인 쪽 확률 */
  probBeyond(at: number): number {
    let s = 0;
    for (let i = 0; i < this.n; i++) if (this.x[i]! > at) s += this.re[i]! ** 2 + this.im[i]! ** 2;
    return s * this.dx;
  }

  /** 가우스 파속 ψ = e^{−(x−c)²/4σ²} e^{ik₀x} (정규화) */
  gaussian(c: number, sigma: number, k0: number): void {
    for (let i = 0; i < this.n; i++) {
      const x = this.x[i]!;
      const g = Math.exp(-((x - c) ** 2) / (4 * sigma * sigma));
      this.re[i] = g * Math.cos(k0 * (x - c));
      this.im[i] = g * Math.sin(k0 * (x - c));
    }
    this.t = 0;
    this.normalize();
  }
}

// ───────────────────────────────── 이론값 (eV · Å)

/** 무한 우물 (폭 L Å) 에너지 Eₙ = n²π²ħ²/(2mL²), eV */
export const boxLevel = (n: number, L: number) => ((n * n * Math.PI * Math.PI) / (2 * L * L)) * EU_EV;
/** 무한 우물 고유 함수 √(2/L) sin(nπx/L) (x는 왼쪽 벽 기준) */
export const boxState = (n: number, L: number, x: number) => Math.sqrt(2 / L) * Math.sin((n * Math.PI * x) / L);
/** 무한 우물 되살아남(revival) 시간 T_rev = 4mL²/(πħ) (시간 단위) */
export const reviveTime = (L: number) => (4 * L * L) / Math.PI;

/** 조화 진동자 (ħω eV) 준위 (n + ½)ħω, eV */
export const shoLevel = (n: number, hw: number) => (n + 0.5) * hw;
/** ħω (eV) → ω (시간 단위의 역수) */
export const omegaOf = (hw: number) => hw / EU_EV;
/** 진동자 길이 ℓ = √(ħ/mω) (Å) */
export const oscLength = (hw: number) => 1 / Math.sqrt(omegaOf(hw));

/** 계단 퍼텐셜 반사율 (평면파): E, V0 eV — E < V0면 1 */
export function stepR(E: number, V0: number): number {
  if (E <= 0) return 1;
  if (E <= V0) return 1;
  const k1 = Math.sqrt(E);
  const k2 = Math.sqrt(E - V0);
  return ((k1 - k2) / (k1 + k2)) ** 2;
}

/** 가우스 파속 (위치 폭 σ Å)의 운동량 분포로 평균한 계단 반사율 */
export function packetStepR(E: number, V0: number, sigma: number): number {
  const k0 = Math.sqrt((2 * E) / EU_EV);
  const sk = 1 / (2 * sigma);
  let num = 0;
  let den = 0;
  for (let i = -300; i <= 300; i++) {
    const k = k0 + (i / 60) * sk;
    if (k <= 0) continue;
    const w = Math.exp(-((k - k0) ** 2) / (2 * sk * sk));
    num += w * stepR((k * k * EU_EV) / 2, V0);
    den += w;
  }
  return den > 0 ? num / den : 0;
}

/** 에너지 (eV) → 파수 k (Å⁻¹) */
export const kOf = (E: number) => Math.sqrt((2 * Math.max(0, E)) / EU_EV);
