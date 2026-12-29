/**
 * 2차원 단단한 원판 기체 (아르곤 원자처럼) — 순수 계산.
 *   단위: 길이 nm, 시간 ps, 속력 nm/ps (= 1000 m/s), 질량 kg, 온도 K.
 *   벽: 위·아래·오른쪽(피스톤)은 거울 반사, 왼쪽은 "열욕" 이 켜져 있으면 그 온도의 맥스웰 분포로 다시 내보낸다.
 *   피스톤이 움직이면 v' = 2u − v 로 튕겨 일을 주고받는다 (단열 압축 → 뜨거워짐).
 *   압력(2D) = 벽에 준 운동량 / (시간 × 둘레 길이) — 이상 기체 PA = NkT 와 비교.
 */

import { KB, rng } from "./thermo";

export const M_AR = 6.63e-26; // kg
export const H_PLANCK = 6.62607015e-34;

/** (nm/ps)² 단위의 kT/m */
export const kTm = (T: number, m = M_AR) => ((KB * T) / m) * 1e-6;

export class GasBox {
  N: number;
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  /** 원판 반지름 (nm) */
  r = 0.19;
  /** 상자 높이 · 피스톤 위치 (nm) */
  H: number;
  L: number;
  /** 피스톤 속도 (nm/ps) */
  u = 0;
  bath = true;
  Tbath: number;
  t = 0;
  /** 벽에 준 운동량 (kg·nm/ps) 누적 · 그 시간 */
  private imp = 0;
  private impT = 0;
  /** 측정 압력 (N/m, 지수 평균) */
  P = 0;
  /** 피스톤이 기체에 한 일 누적 (J) */
  work = 0;
  /** 열욕이 넣은 열 누적 (J) */
  heat = 0;
  private rand: () => number;
  private cell: Int32Array;
  private next: Int32Array;
  private cs: number;

  constructor(N: number, L: number, H: number, T: number, seed = 7) {
    this.N = N;
    this.L = L;
    this.H = H;
    this.Tbath = T;
    this.x = new Float64Array(N);
    this.y = new Float64Array(N);
    this.vx = new Float64Array(N);
    this.vy = new Float64Array(N);
    this.next = new Int32Array(N);
    this.rand = rng(seed);
    this.cs = 2.2 * this.r;
    this.cell = new Int32Array(1);
    // 격자에 겹치지 않게 놓고 맥스웰 분포 속도
    const cols = Math.ceil(Math.sqrt((N * L) / H));
    const rows = Math.ceil(N / cols);
    const s = Math.sqrt(kTm(T));
    for (let i = 0; i < N; i++) {
      const c = i % cols;
      const rr = Math.floor(i / cols);
      this.x[i] = ((c + 0.5) / cols) * (L - 2 * this.r) + this.r;
      this.y[i] = ((rr + 0.5) / rows) * (H - 2 * this.r) + this.r;
      this.vx[i] = s * this.gauss();
      this.vy[i] = s * this.gauss();
    }
  }

  private gauss(): number {
    const u = Math.max(1e-12, this.rand());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.rand());
  }

  /** 운동 에너지로 잰 온도 (2D: ⟨½mv²⟩ = kT) */
  temperature(): number {
    let s = 0;
    for (let i = 0; i < this.N; i++) s += this.vx[i]! ** 2 + this.vy[i]! ** 2;
    return ((0.5 * M_AR * (s / this.N)) / KB) * 1e6;
  }

  /** 내부 에너지 U = N kT (J) */
  energy(): number {
    let s = 0;
    for (let i = 0; i < this.N; i++) s += this.vx[i]! ** 2 + this.vy[i]! ** 2;
    return 0.5 * M_AR * s * 1e6;
  }

  area(): number {
    return this.L * this.H * 1e-18;
  }

  /** 이상 기체 압력 NkT/A (N/m) */
  idealP(): number {
    return (this.N * KB * this.temperature()) / this.area();
  }

  /** 2D 사쿠르-테트로드: S/(Nk) = ln(A/(Nλ²)) + 2 */
  entropyPerNk(): number {
    const T = this.temperature();
    const lam = H_PLANCK / Math.sqrt(2 * Math.PI * M_AR * KB * T);
    return Math.log(this.area() / (this.N * lam * lam)) + 2;
  }

  /** 피스톤을 L로 (dt 동안) 옮긴다 */
  movePiston(L: number, dt: number): void {
    this.u = dt > 0 ? (L - this.L) / dt : 0;
  }

  step(dt: number, Lmin = 2, Lmax = 1e9): void {
    const { N, x, y, vx, vy, r, H } = this;
    const m = M_AR;
    // 피스톤
    // 피스톤은 한 단계에 너무 멀리 못 간다 (상자 크기가 갑자기 줄어도 기체를 순간 압축하지 않게)
    const Lt = Math.max(Lmin, Math.min(Lmax, this.L + this.u * dt));
    const maxd = 0.3 * dt;
    const L = this.L + Math.max(-maxd, Math.min(maxd, Lt - this.L));
    this.u = (L - this.L) / dt;
    this.L = L;
    let imp = 0;
    const s = Math.sqrt(kTm(this.Tbath));
    for (let i = 0; i < N; i++) {
      x[i] = x[i]! + vx[i]! * dt;
      y[i] = y[i]! + vy[i]! * dt;
      // 왼쪽 벽 (열욕이면 새 속도)
      if (x[i]! < r) {
        x[i] = r;
        const before = vx[i]! ** 2 + vy[i]! ** 2;
        if (this.bath) {
          const vn = s * Math.sqrt(-2 * Math.log(Math.max(1e-12, this.rand())));
          imp += m * (vn - vx[i]!);
          vx[i] = vn;
          vy[i] = s * this.gauss();
          this.heat += 0.5 * m * (vx[i]! ** 2 + vy[i]! ** 2 - before) * 1e6;
        } else {
          imp += -2 * m * vx[i]!;
          vx[i] = -vx[i]!;
        }
      }
      // 피스톤 (오른쪽)
      if (x[i]! > L - r) {
        x[i] = L - r;
        if (vx[i]! > this.u) {
          const nv = 2 * this.u - vx[i]!;
          imp += m * (vx[i]! - nv);
          this.work += 0.5 * m * (nv * nv - vx[i]! ** 2) * 1e6;
          vx[i] = nv;
        }
      }
      if (y[i]! < r) {
        y[i] = r;
        imp += -2 * m * vy[i]!;
        vy[i] = Math.abs(vy[i]!);
      } else if (y[i]! > H - r) {
        y[i] = H - r;
        imp += 2 * m * vy[i]!;
        vy[i] = -Math.abs(vy[i]!);
      }
    }
    this.collide();
    // 압력: 운동량(kg·nm/ps) / (ps × nm) = kg/ps² → ×1e24 → N/m
    this.imp += imp;
    this.impT += dt;
    if (this.impT > 2) {
      const Pnow = (this.imp / (this.impT * 2 * (L + H))) * 1e24;
      this.P = this.P === 0 ? Pnow : this.P * 0.85 + Pnow * 0.15;
      this.imp = 0;
      this.impT = 0;
    }
    this.t += dt;
  }

  /** 겹친 원판끼리 탄성 충돌 (같은 질량: 법선 성분 맞바꾸기) */
  private collide(): void {
    const { N, x, y, vx, vy, r, cs } = this;
    const gx = Math.max(1, Math.ceil(this.L / cs) + 1);
    const gy = Math.max(1, Math.ceil(this.H / cs) + 1);
    if (this.cell.length < gx * gy) this.cell = new Int32Array(gx * gy * 2);
    const cell = this.cell;
    cell.fill(-1, 0, gx * gy);
    for (let i = 0; i < N; i++) {
      const cx = Math.min(gx - 1, Math.max(0, Math.floor(x[i]! / cs)));
      const cy = Math.min(gy - 1, Math.max(0, Math.floor(y[i]! / cs)));
      const c = cx * gy + cy;
      this.next[i] = cell[c]!;
      cell[c] = i;
    }
    const d2min = 4 * r * r;
    for (let i = 0; i < N; i++) {
      const cx = Math.min(gx - 1, Math.max(0, Math.floor(x[i]! / cs)));
      const cy = Math.min(gy - 1, Math.max(0, Math.floor(y[i]! / cs)));
      for (let ax = cx - 1; ax <= cx + 1; ax++) {
        if (ax < 0 || ax >= gx) continue;
        for (let ay = cy - 1; ay <= cy + 1; ay++) {
          if (ay < 0 || ay >= gy) continue;
          for (let j = cell[ax * gy + ay]!; j !== -1; j = this.next[j]!) {
            if (j <= i) continue;
            const dx = x[j]! - x[i]!;
            const dy = y[j]! - y[i]!;
            const d2 = dx * dx + dy * dy;
            if (d2 >= d2min || d2 === 0) continue;
            const dvx = vx[j]! - vx[i]!;
            const dvy = vy[j]! - vy[i]!;
            const dot = dvx * dx + dvy * dy;
            if (dot >= 0) continue; // 이미 멀어지는 중
            const k = dot / d2;
            vx[i] = vx[i]! + k * dx;
            vy[i] = vy[i]! + k * dy;
            vx[j] = vx[j]! - k * dx;
            vy[j] = vy[j]! - k * dy;
            // 겹친 만큼 떼기
            const d = Math.sqrt(d2);
            const push = (2 * r - d) / 2 / d;
            x[i] = x[i]! - dx * push;
            y[i] = y[i]! - dy * push;
            x[j] = x[j]! + dx * push;
            y[j] = y[j]! + dy * push;
          }
        }
      }
    }
  }
}

/** 2D 맥스웰-볼츠만 속력 분포 f(v) = (v/σ²) e^{−v²/2σ²}, σ² = kT/m */
export function mb2d(v: number, T: number): number {
  const s2 = kTm(T);
  return (v / s2) * Math.exp((-v * v) / (2 * s2));
}
