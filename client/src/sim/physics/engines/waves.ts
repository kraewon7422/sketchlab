/**
 * 파동 모드 계산 (화면 없음) — 물결통(2차원 파동 방정식) · 정상파 · 도플러 효과.
 */

// ───────────────────────────────── 물결통

export interface WaveSource {
  /** 무대 폭·높이에 대한 비율 (0~1) */
  x: number;
  y: number;
  /** 점 파원 · 선 파원(세로줄 → 평면파) */
  kind: "point" | "line";
  /** 위상 (도) */
  phase: number;
}
export interface WaveWall {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * u_tt = c²∇²u − γ(x)u_t  (도약 차분). 칸 하나 = 1, Δt = 1, c = COURANT (≤ 1/√2 안정).
 *   가장자리 SPONGE 칸에서 γ가 2차로 커져 파동을 흡수한다 (반사 거의 없음).
 *   벽 칸은 u = 0 (고정 끝 → 반사).
 */
export const COURANT = 0.5;
export const SPONGE = 14;

export class Ripple {
  nx = 0;
  ny = 0;
  u = new Float32Array(0);
  up = new Float32Array(0);
  /** 시간 평균 u² (세기) */
  avg = new Float32Array(0);
  wall = new Uint8Array(0);
  private damp = new Float32Array(0);
  t = 0;

  resize(nx: number, ny: number): void {
    if (nx === this.nx && ny === this.ny) return;
    this.nx = nx;
    this.ny = ny;
    const n = nx * ny;
    this.u = new Float32Array(n);
    this.up = new Float32Array(n);
    this.avg = new Float32Array(n);
    this.wall = new Uint8Array(n);
    this.damp = new Float32Array(n);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const d = Math.min(i, j, nx - 1 - i, ny - 1 - j);
        const s = d < SPONGE ? (SPONGE - d) / SPONGE : 0;
        this.damp[j * nx + i] = 0.35 * s * s;
      }
    this.t = 0;
  }

  clear(): void {
    this.u.fill(0);
    this.up.fill(0);
    this.avg.fill(0);
    this.t = 0;
  }

  /** 벽 선분들을 칸에 그린다 (비율 좌표, 두께 th 칸) */
  setWalls(walls: readonly WaveWall[], th = 1.2): void {
    const { nx, ny } = this;
    this.wall.fill(0);
    for (const w of walls) {
      const ax = w.x1 * nx;
      const ay = w.y1 * ny;
      const bx = w.x2 * nx;
      const by = w.y2 * ny;
      const len = Math.hypot(bx - ax, by - ay);
      const steps = Math.max(1, Math.ceil(len * 2));
      const r = Math.ceil(th);
      for (let s = 0; s <= steps; s++) {
        const px = ax + ((bx - ax) * s) / steps;
        const py = ay + ((by - ay) * s) / steps;
        for (let dj = -r; dj <= r; dj++)
          for (let di = -r; di <= r; di++) {
            const i = Math.floor(px + di);
            const j = Math.floor(py + dj);
            if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
            if (Math.hypot(i + 0.5 - px, j + 0.5 - py) <= th) this.wall[j * nx + i] = 1;
          }
      }
    }
    for (let k = 0; k < this.u.length; k++)
      if (this.wall[k]) {
        this.u[k] = 0;
        this.up[k] = 0;
      }
  }

  /**
   * 한 단계 — 파원은 부드러운 원천(soft source)으로 더한다.
   * lam = 파장 (칸), 파원 진폭 amp.
   */
  step(sources: readonly WaveSource[], lam: number, amp = 1): void {
    const { nx, ny, u, up, wall, damp } = this;
    const c2 = COURANT * COURANT;
    const w = (2 * Math.PI * COURANT) / lam; // 각진동수 (c = COURANT 칸/단계)
    // 새 값은 up 자리에 쓴다 (u_prev는 더 쓰지 않음)
    for (let j = 1; j < ny - 1; j++) {
      const row = j * nx;
      for (let i = 1; i < nx - 1; i++) {
        const k = row + i;
        if (wall[k]) {
          up[k] = 0;
          continue;
        }
        const lap = u[k - 1]! + u[k + 1]! + u[k - nx]! + u[k + nx]! - 4 * u[k]!;
        const g = damp[k]!;
        up[k] = (2 * u[k]! - (1 - g) * up[k]! + c2 * lap) / (1 + g);
      }
    }
    // 원천 — 서서히 켜지게 (처음 충격파 없이)
    const ramp = Math.min(1, this.t / (2 * lam / COURANT));
    for (const s of sources) {
      const val = amp * ramp * Math.sin(w * this.t + (s.phase * Math.PI) / 180);
      if (s.kind === "point") {
        const i = Math.min(nx - 2, Math.max(1, Math.floor(s.x * nx)));
        const j = Math.min(ny - 2, Math.max(1, Math.floor(s.y * ny)));
        const k = j * nx + i;
        if (!wall[k]) up[k] = up[k]! + 0.5 * val;
      } else {
        const i = Math.min(nx - 2, Math.max(1, Math.floor(s.x * nx)));
        for (let j = 1; j < ny - 1; j++) {
          const k = j * nx + i;
          if (!wall[k]) up[k] = up[k]! + 0.12 * val;
        }
      }
    }
    // 바꿔치기: 지금 → 이전, 새 → 지금
    this.up = u;
    this.u = up;
    // 세기 = u²의 지수 평균 (몇 주기)
    const a = this.avg;
    const kk = 1 / Math.max(20, (3 * lam) / COURANT);
    const nu = this.u;
    for (let q = 0; q < nu.length; q++) a[q] = a[q]! + (nu[q]! * nu[q]! - a[q]!) * kk;
    this.t++;
  }

  /** 에너지 비슷한 값 (시험용) */
  energy(): number {
    let e = 0;
    for (let k = 0; k < this.u.length; k++) e += this.u[k]! * this.u[k]!;
    return e;
  }
}

/** 두 점 파원: 경로 차 |r₁ − r₂| = mλ 이면 보강, (m + ½)λ 이면 상쇄 */
export function pathDiffPhase(x: number, y: number, s1: { x: number; y: number }, s2: { x: number; y: number }, lam: number): number {
  const d = Math.hypot(x - s1.x, y - s1.y) - Math.hypot(x - s2.x, y - s2.y);
  return d / lam;
}

/** 이중 슬릿·두 파원의 m차 밝은 줄 방향 sinθ = mλ/d (못 가면 NaN) */
export function brightAngle(m: number, lam: number, d: number): number {
  const s = (m * lam) / d;
  return Math.abs(s) > 1 ? NaN : Math.asin(s);
}

// ───────────────────────────────── 정상파

export type Ends = "string" | "open" | "closed";

/** 줄의 파동 속력 v = √(T/μ) (T N, μ kg/m) */
export const stringSpeed = (T: number, mu: number) => Math.sqrt(T / mu);

/**
 * n번째 고유 진동수 (Hz).
 *   양 끝 고정 줄·열린 관: fₙ = n v / 2L  (n = 1, 2, 3 …)
 *   한쪽 닫힌 관: fₙ = (2n − 1) v / 4L (홀수 배음만)
 */
export function harmonic(n: number, v: number, L: number, ends: Ends): number {
  return ends === "closed" ? ((2 * n - 1) * v) / (4 * L) : (n * v) / (2 * L);
}
/** 파장 λ = v / f */
export const harmonicLambda = (n: number, L: number, ends: Ends) => (ends === "closed" ? (4 * L) / (2 * n - 1) : (2 * L) / n);

/**
 * 모양 y(x, t) — 줄: 변위, 관: 공기 변위 (열린 끝 = 배, 닫힌 끝 = 마디).  x ∈ [0, L], 진폭 1
 */
export function modeShape(n: number, x: number, L: number, ends: Ends): number {
  if (ends === "string") return Math.sin((n * Math.PI * x) / L);
  if (ends === "open") return Math.cos((n * Math.PI * x) / L);
  // 닫힌 끝 x = 0 (마디), 열린 끝 x = L (배)
  return Math.sin(((2 * n - 1) * Math.PI * x) / (2 * L));
}

/** 마디 위치 (0~L) */
export function nodes(n: number, L: number, ends: Ends): number[] {
  const out: number[] = [];
  if (ends === "string") for (let k = 0; k <= n; k++) out.push((k * L) / n);
  else if (ends === "open") for (let k = 0; k < n; k++) out.push(((k + 0.5) * L) / n);
  else for (let k = 0; k < n; k++) out.push((2 * k * L) / (2 * n - 1));
  return out;
}

/** 배 위치 (0~L) */
export function antinodes(n: number, L: number, ends: Ends): number[] {
  const out: number[] = [];
  if (ends === "string") for (let k = 0; k < n; k++) out.push(((k + 0.5) * L) / n);
  else if (ends === "open") for (let k = 0; k <= n; k++) out.push((k * L) / n);
  else for (let k = 0; k < n; k++) out.push(((2 * k + 1) * L) / (2 * n - 1));
  return out;
}

// ───────────────────────────────── 도플러

/**
 * 움직이는 음원 · 정지한 관측자: f′ = f / (1 − (v_s/v) cos θ)
 *   θ = 음원의 속도와 (소리를 낸 순간 음원 → 관측자) 방향 사이 각. 앞 = θ 0, 뒤 = θ π.
 */
export const dopplerSource = (f: number, vs: number, v: number, cosTheta: number) => f / (1 - (vs / v) * cosTheta);
/** 움직이는 관측자 · 정지한 음원: f′ = f (1 + (v_o/v) cos θ) — θ = 관측자 속도와 (관측자 → 음원) 방향 사이 각 */
export const dopplerObserver = (f: number, vo: number, v: number, cosTheta: number) => f * (1 + (vo / v) * cosTheta);
/** 마하 원뿔 반각 sin α = v / v_s (v_s ≤ v면 NaN) */
export const machAngle = (vs: number, v: number) => (vs > v ? Math.asin(v / vs) : NaN);
