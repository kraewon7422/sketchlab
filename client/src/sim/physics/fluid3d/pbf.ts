/**
 * 3D 유체 — 위치 기반 유체 (Position Based Fluids, Macklin & Müller, SIGGRAPH 2013).
 *   한 걸음: 힘(중력 + 상자 가속) → 위치 예측 → 이웃 찾기(공간 해시) → 밀도 제약 반복(λ, Δp, 인공 압력 sCorr)
 *          → 벽·구 장애물 충돌 → 속도 = Δx/Δt → 소용돌이 보존(vorticity confinement) → XSPH 점성.
 *   점성: XSPH 계수 c 를 물(0.01)부터 꿀(0.9)까지. 높은 점성은 반복 횟수를 늘리고 속도 확산을 여러 번 한다
 *        (꿀은 쌓였다가 천천히 퍼진다). 물은 소용돌이 보존으로 출렁임·소용돌이가 오래 남는다.
 *   단위: 길이 m (상자 기본 1 m), 시간 s. 화면 없음 — 형식 배열만, 매 걸음 새 메모리 없음.
 */

export interface Sphere {
  x: number;
  y: number;
  z: number;
  r: number;
}

export interface FluidPreset {
  key: "water" | "oil" | "honey" | "lava";
  ko: string;
  en: string;
  /** XSPH 점성 계수 (0..1) */
  xsph: number;
  /** 점성 확산 반복 (높을수록 끈적) */
  visIters: number;
  /** 벽에 붙는 정도 (미끄럼 없음 조건 근사, 0..1) — 점성 유체는 바닥·벽에 달라붙어 천천히 흐른다 */
  wall: number;
  /** 소용돌이 보존 세기 */
  vort: number;
  /** 실제 물성 (표시용): 밀도 kg/m³, 점성 Pa·s */
  rho: number;
  mu: number;
  color: [number, number, number];
}

/** 물성 값 출처: 물·올리브유·꿀 = CRC Handbook / Engineering Toolbox (20 °C); 용암 = 현무암질 용암 10²–10³ Pa·s (USGS) */
export const FLUIDS: FluidPreset[] = [
  {
    key: "water",
    wall: 0,
    ko: "물",
    en: "Water",
    xsph: 0.012,
    visIters: 0,
    vort: 0.9,
    rho: 998,
    mu: 0.001,
    color: [0.2, 0.5, 0.95],
  },
  {
    key: "oil",
    wall: 0.04,
    ko: "기름",
    en: "Oil",
    xsph: 0.12,
    visIters: 1,
    vort: 0.25,
    rho: 915,
    mu: 0.08,
    color: [0.93, 0.74, 0.2],
  },
  {
    key: "honey",
    wall: 0.3,
    ko: "꿀",
    en: "Honey",
    xsph: 0.6,
    visIters: 6,
    vort: 0,
    rho: 1420,
    mu: 10,
    color: [0.86, 0.55, 0.1],
  },
  {
    key: "lava",
    wall: 0.55,
    ko: "용암",
    en: "Lava",
    xsph: 0.85,
    visIters: 12,
    vort: 0,
    rho: 2600,
    mu: 300,
    color: [0.95, 0.3, 0.08],
  },
];

const PI = Math.PI;
const cube = (t: number) => t * t * t;
const sq = (t: number) => t * t;

export class PBF {
  /** 상자 크기 (m) */
  readonly bx: number;
  readonly by: number;
  readonly bz: number;
  /** 입자 반지름·커널 반지름 */
  readonly pr: number;
  readonly h: number;
  readonly max: number;
  n = 0;
  x: Float32Array;
  v: Float32Array;
  p: Float32Array; // 예측 위치
  lam: Float32Array;
  dp: Float32Array;
  w: Float32Array; // 소용돌이 ω
  dens: Float32Array;
  // 공간 해시
  private gx: number;
  private gy: number;
  private gz: number;
  private cellStart: Int32Array;
  private cellCount: Int32Array;
  private sorted: Int32Array;
  private cellOf: Int32Array;
  private nb: Int32Array;
  private nbN: Int32Array;
  /** 짝마다 캐시: 기울기 계수 g = spiky(h−r)²/(r·ρ0) 와 sCorr (λ 단계에서 계산 → Δp 단계에서 다시 씀) */
  private pg: Float32Array;
  private ps: Float32Array;
  readonly maxNb = 48;
  // 커널 상수
  private poly6: number;
  private spiky: number;
  private rho0: number;
  // 조절 값
  gravity = 9.81;
  iters = 3;
  xsph = 0.012;
  visIters = 0;
  vort = 0.9;
  wall = 0;
  /** 상자(그릇)의 가속 — 흔들면 출렁인다 (m/s²) */
  ax = 0;
  az = 0;
  /** 기울기 (rad): 중력 방향을 돌린다 */
  tiltX = 0;
  tiltZ = 0;
  spheres: Sphere[] = [];

  constructor(bx = 1, by = 0.7, bz = 0.6, pr = 0.012, max = 9000) {
    this.bx = bx;
    this.by = by;
    this.bz = bz;
    this.pr = pr;
    this.h = pr * 4;
    this.max = max;
    this.x = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.p = new Float32Array(max * 3);
    this.lam = new Float32Array(max);
    this.dp = new Float32Array(max * 3);
    this.w = new Float32Array(max * 3);
    this.dens = new Float32Array(max);
    this.gx = Math.ceil(bx / this.h) + 1;
    this.gy = Math.ceil((by * 3) / this.h) + 1; // 튀어 오른 물도 담게 위로 넉넉히
    this.gz = Math.ceil(bz / this.h) + 1;
    const nc = this.gx * this.gy * this.gz;
    this.cellStart = new Int32Array(nc + 1);
    this.cellCount = new Int32Array(nc);
    this.sorted = new Int32Array(max);
    this.cellOf = new Int32Array(max);
    this.nb = new Int32Array(max * this.maxNb);
    this.nbN = new Int32Array(max);
    this.pg = new Float32Array(max * this.maxNb);
    this.ps = new Float32Array(max * this.maxNb);
    const h = this.h;
    this.poly6 = 315 / (64 * PI * h ** 9);
    this.spiky = -45 / (PI * h ** 6);
    // 기준 밀도: 입자 간격 2r 격자로 채운 상태의 밀도 (질량 1)
    const s = 2 * pr;
    let d = 0;
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j <= 4; j++)
        for (let k = -4; k <= 4; k++) {
          const r2 = (i * s) ** 2 + (j * s) ** 2 + (k * s) ** 2;
          if (r2 < h * h) d += this.poly6 * (h * h - r2) ** 3;
        }
    this.rho0 = d;
  }

  setFluid(f: FluidPreset): void {
    this.xsph = f.xsph;
    this.visIters = f.visIters;
    this.vort = f.vort;
    this.wall = f.wall;
    this.iters = f.visIters > 4 ? 4 : 3;
  }

  clear(): void {
    this.n = 0;
  }

  /** 직육면체 [x0,x1]×[y0,y1]×[z0,z1] 를 입자로 채운다 (간격 2r, 조금 흔들어서) */
  addBlock(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    vx = 0,
    vy = 0,
    vz = 0,
  ): void {
    const s = 2 * this.pr;
    let seed = 7 + this.n;
    const rnd = () =>
      ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * this.pr * 0.2;
    for (let y = y0 + this.pr; y < y1; y += s)
      for (let x = x0 + this.pr; x < x1; x += s)
        for (let z = z0 + this.pr; z < z1; z += s) {
          if (this.n >= this.max) return;
          const i = this.n++ * 3;
          this.x[i] = x + rnd();
          this.x[i + 1] = y + rnd();
          this.x[i + 2] = z + rnd();
          this.v[i] = vx;
          this.v[i + 1] = vy;
          this.v[i + 2] = vz;
        }
  }

  /** 공 모양 물방울 */
  addBall(cx: number, cy: number, cz: number, R: number, vy = 0): void {
    const s = 2 * this.pr;
    for (let y = cy - R; y <= cy + R; y += s)
      for (let x = cx - R; x <= cx + R; x += s)
        for (let z = cz - R; z <= cz + R; z += s) {
          if (
            (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 > R * R ||
            this.n >= this.max
          )
            continue;
          const i = this.n++ * 3;
          this.x[i] = x;
          this.x[i + 1] = y;
          this.x[i + 2] = z;
          this.v[i] = 0;
          this.v[i + 1] = vy;
          this.v[i + 2] = 0;
        }
  }

  private cellIndex(x: number, y: number, z: number): number {
    const i = Math.min(this.gx - 1, Math.max(0, Math.floor(x / this.h)));
    const j = Math.min(this.gy - 1, Math.max(0, Math.floor(y / this.h)));
    const k = Math.min(this.gz - 1, Math.max(0, Math.floor(z / this.h)));
    return (i * this.gy + j) * this.gz + k;
  }

  private buildNeighbours(): void {
    const n = this.n;
    const P = this.p;
    this.cellCount.fill(0);
    for (let a = 0; a < n; a++) {
      const c = this.cellIndex(P[a * 3]!, P[a * 3 + 1]!, P[a * 3 + 2]!);
      this.cellOf[a] = c;
      this.cellCount[c]!++;
    }
    let acc = 0;
    for (let c = 0; c < this.cellCount.length; c++) {
      this.cellStart[c] = acc;
      acc += this.cellCount[c]!;
    }
    this.cellStart[this.cellCount.length] = acc;
    this.cellCount.fill(0);
    for (let a = 0; a < n; a++) {
      const c = this.cellOf[a]!;
      this.sorted[this.cellStart[c]! + this.cellCount[c]!++] = a;
    }
    const h2 = this.h * this.h;
    const { gx, gy, gz, maxNb } = this;
    for (let a = 0; a < n; a++) {
      const ax = P[a * 3]!;
      const ay = P[a * 3 + 1]!;
      const az = P[a * 3 + 2]!;
      const ci = Math.min(gx - 1, Math.max(0, Math.floor(ax / this.h)));
      const cj = Math.min(gy - 1, Math.max(0, Math.floor(ay / this.h)));
      const ck = Math.min(gz - 1, Math.max(0, Math.floor(az / this.h)));
      let cnt = 0;
      for (let i = Math.max(0, ci - 1); i <= Math.min(gx - 1, ci + 1); i++)
        for (let j = Math.max(0, cj - 1); j <= Math.min(gy - 1, cj + 1); j++)
          for (
            let k = Math.max(0, ck - 1);
            k <= Math.min(gz - 1, ck + 1);
            k++
          ) {
            const c = (i * gy + j) * gz + k;
            for (
              let s = this.cellStart[c]!, e = this.cellStart[c + 1]!;
              s < e;
              s++
            ) {
              const b = this.sorted[s]!;
              if (b === a) continue;
              const dx = ax - P[b * 3]!;
              const dy = ay - P[b * 3 + 1]!;
              const dz = az - P[b * 3 + 2]!;
              if (dx * dx + dy * dy + dz * dz < h2 && cnt < maxNb)
                this.nb[a * maxNb + cnt++] = b;
            }
          }
      this.nbN[a] = cnt;
    }
  }

  /** 벽(위는 열림 — 높이 3배까지)과 구 장애물 밖으로 밀어낸다 */
  private collide(a: number): void {
    const P = this.p;
    const r = this.pr;
    const i = a * 3;
    for (const s of this.spheres) {
      const dx = P[i]! - s.x;
      const dy = P[i + 1]! - s.y;
      const dz = P[i + 2]! - s.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const R = s.r + r;
      if (d2 < R * R && d2 > 1e-12) {
        const d = Math.sqrt(d2);
        const k = R / d;
        P[i] = s.x + dx * k;
        P[i + 1] = s.y + dy * k;
        P[i + 2] = s.z + dz * k;
      }
    }
    // 벽은 맨 나중에 — 구가 바닥·벽 밖으로 밀어낸 입자도 상자 안으로 돌아오게
    if (P[i]! < r) P[i] = r;
    if (P[i]! > this.bx - r) P[i] = this.bx - r;
    if (P[i + 1]! < r) P[i + 1] = r;
    if (P[i + 1]! > this.by * 3 - r) P[i + 1] = this.by * 3 - r;
    if (P[i + 2]! < r) P[i + 2] = r;
    if (P[i + 2]! > this.bz - r) P[i + 2] = this.bz - r;
  }

  /** dt 초 진행 (안에서 쪼갠다) */
  step(dt: number, sub = 1): void {
    const h = Math.min(dt, 1 / 30) / sub;
    for (let s = 0; s < sub; s++) this.substep(h);
  }

  private substep(dt: number): void {
    const n = this.n;
    if (!n) return;
    const { x, v, p, lam, dp, nb, nbN, maxNb } = this;
    const h = this.h;
    const h2 = h * h;
    // 중력: 기울기만큼 돌린 방향 + 상자 가속은 반대로 (그릇이 오른쪽으로 가속 → 물은 왼쪽으로 쏠림)
    const gx = this.gravity * Math.sin(this.tiltZ) - this.ax;
    const gy = -this.gravity * Math.cos(this.tiltZ) * Math.cos(this.tiltX);
    const gz = -this.gravity * Math.sin(this.tiltX) - this.az;
    const vmax = (0.5 * this.h) / dt; // CFL — 한 걸음에 커널 반지름 반 이상 못 간다
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      v[i] = v[i]! + gx * dt;
      v[i + 1] = v[i + 1]! + gy * dt;
      v[i + 2] = v[i + 2]! + gz * dt;
      const sp = Math.sqrt(
        v[i]! * v[i]! + v[i + 1]! * v[i + 1]! + v[i + 2]! * v[i + 2]!,
      );
      if (sp > vmax) {
        const k = vmax / sp;
        v[i] = v[i]! * k;
        v[i + 1] = v[i + 1]! * k;
        v[i + 2] = v[i + 2]! * k;
      }
      p[i] = x[i]! + v[i]! * dt;
      p[i + 1] = x[i + 1]! + v[i + 1]! * dt;
      p[i + 2] = x[i + 2]! + v[i + 2]! * dt;
      this.collide(a);
    }
    this.buildNeighbours();
    const poly6 = this.poly6;
    const spiky = this.spiky;
    const rho0 = this.rho0;
    const eps = 600; // 완화 (CFM) — 클수록 부드럽고 덜 단단
    // 인공 압력 (표면 장력처럼 뭉치게, 덩어리 끼리 붙는 것 방지): Δq = 0.2h, k = 0.0001, n = 4 (논문 값)
    const wq = poly6 * (h2 - (0.2 * h) ** 2) ** 3;
    for (let it = 0; it < this.iters; it++) {
      for (let a = 0; a < n; a++) {
        const i = a * 3;
        let rho = poly6 * cube(h2); // 자기 자신
        let gsx = 0;
        let gsy = 0;
        let gsz = 0;
        let sum2 = 0;
        const pg = this.pg;
        const ps = this.ps;
        for (let q = 0; q < nbN[a]!; q++) {
          const slot = a * maxNb + q;
          const b = nb[slot]! * 3;
          const dx = p[i]! - p[b]!;
          const dy = p[i + 1]! - p[b + 1]!;
          const dz = p[i + 2]! - p[b + 2]!;
          const r2 = dx * dx + dy * dy + dz * dz;
          pg[slot] = 0;
          if (r2 >= h2) continue;
          const wv = poly6 * cube(h2 - r2);
          rho += wv;
          const r = Math.sqrt(r2);
          if (r > 1e-9) {
            const g = (spiky * sq(h - r)) / r / rho0;
            pg[slot] = g;
            const t = wv / wq;
            const t2 = t * t;
            ps[slot] = -0.0001 * t2 * t2;
            gsx += g * dx;
            gsy += g * dy;
            gsz += g * dz;
            sum2 += g * g * r2;
          }
        }
        this.dens[a] = rho / rho0;
        const C = rho / rho0 - 1;
        // 밀도가 기준보다 낮으면(표면) 당기지 않는다 — 물이 공중에서 뭉쳐 끈적이지 않게
        lam[a] =
          C > 0
            ? -C / (gsx * gsx + gsy * gsy + gsz * gsz + sum2 + eps / rho0)
            : 0;
      }
      for (let a = 0; a < n; a++) {
        const i = a * 3;
        let ox = 0;
        let oy = 0;
        let oz = 0;
        const pg = this.pg;
        const ps = this.ps;
        for (let q = 0; q < nbN[a]!; q++) {
          const slot = a * maxNb + q;
          const g0 = pg[slot]!;
          if (g0 === 0) continue;
          const bi = nb[slot]!;
          const b = bi * 3;
          const dx = p[i]! - p[b]!;
          const dy = p[i + 1]! - p[b + 1]!;
          const dz = p[i + 2]! - p[b + 2]!;
          const g = (lam[a]! + lam[bi]! + ps[slot]!) * g0;
          ox += g * dx;
          oy += g * dy;
          oz += g * dz;
        }
        dp[i] = ox;
        dp[i + 1] = oy;
        dp[i + 2] = oz;
      }
      for (let a = 0; a < n; a++) {
        const i = a * 3;
        p[i] = p[i]! + dp[i]!;
        p[i + 1] = p[i + 1]! + dp[i + 1]!;
        p[i + 2] = p[i + 2]! + dp[i + 2]!;
        this.collide(a);
      }
    }
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      v[i] = (p[i]! - x[i]!) / dt;
      v[i + 1] = (p[i + 1]! - x[i + 1]!) / dt;
      v[i + 2] = (p[i + 2]! - x[i + 2]!) / dt;
      const sp = Math.sqrt(
        v[i]! * v[i]! + v[i + 1]! * v[i + 1]! + v[i + 2]! * v[i + 2]!,
      );
      if (sp > vmax) {
        const k = vmax / sp;
        v[i] = v[i]! * k;
        v[i + 1] = v[i + 1]! * k;
        v[i + 2] = v[i + 2]! * k;
      }
      x[i] = p[i]!;
      x[i + 1] = p[i + 1]!;
      x[i + 2] = p[i + 2]!;
    }
    if (this.wall > 0) this.wallDrag();
    if (this.vort > 0) this.vorticity(dt);
    this.viscosity(this.xsph);
    for (let k = 0; k < this.visIters; k++)
      this.viscosity(Math.min(0.5, this.xsph));
  }

  /** 벽·바닥 가까이(입자 지름 안)에서 벽을 따라 미끄러지는 속도를 줄인다 */
  private wallDrag(): void {
    const { x, v, n } = this;
    const d = 2.2 * this.pr;
    const k = 1 - this.wall;
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      if (x[i + 1]! < d) {
        v[i] = v[i]! * k;
        v[i + 2] = v[i + 2]! * k;
      }
      if (x[i]! < d || x[i]! > this.bx - d) {
        v[i + 1] = v[i + 1]! * k;
        v[i + 2] = v[i + 2]! * k;
      }
      if (x[i + 2]! < d || x[i + 2]! > this.bz - d) {
        v[i] = v[i]! * k;
        v[i + 1] = v[i + 1]! * k;
      }
    }
  }

  /** 소용돌이 보존: 수치 점성으로 사라지는 회전을 돌려준다 (Fedkiw 2001 방식) */
  private vorticity(dt: number): void {
    const { x, v, w, nb, nbN, maxNb, n } = this;
    const h = this.h;
    const h2 = h * h;
    const sp = this.spiky;
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      let wx = 0;
      let wy = 0;
      let wz = 0;
      for (let q = 0; q < nbN[a]!; q++) {
        const b = nb[a * maxNb + q]! * 3;
        const dx = x[i]! - x[b]!;
        const dy = x[i + 1]! - x[b + 1]!;
        const dz = x[i + 2]! - x[b + 2]!;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 >= h2 || r2 < 1e-18) continue;
        const r = Math.sqrt(r2);
        const g = (sp * sq(h - r)) / r;
        const gx = g * dx;
        const gy = g * dy;
        const gz = g * dz;
        const ux = v[b]! - v[i]!;
        const uy = v[b + 1]! - v[i + 1]!;
        const uz = v[b + 2]! - v[i + 2]!;
        // ω += u × ∇W
        wx += uy * gz - uz * gy;
        wy += uz * gx - ux * gz;
        wz += ux * gy - uy * gx;
      }
      // ω = Σ (m/ρ) u × ∇W — 질량 1, 밀도 rho0 → 1/rho0 을 곱해 단위를 1/s 로
      w[i] = wx / this.rho0;
      w[i + 1] = wy / this.rho0;
      w[i + 2] = wz / this.rho0;
    }
    // 가속 = ε h (N × ω)  (ε ≈ 0.5 정도가 보기 좋은 출렁임)
    const eps = this.vort * 0.5 * h;
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      let nx = 0;
      let ny = 0;
      let nz = 0;
      const wa = Math.sqrt(
        w[i]! * w[i]! + w[i + 1]! * w[i + 1]! + w[i + 2]! * w[i + 2]!,
      );
      for (let q = 0; q < nbN[a]!; q++) {
        const b = nb[a * maxNb + q]! * 3;
        const dx = x[i]! - x[b]!;
        const dy = x[i + 1]! - x[b + 1]!;
        const dz = x[i + 2]! - x[b + 2]!;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 >= h2 || r2 < 1e-18) continue;
        const r = Math.sqrt(r2);
        const wb = Math.sqrt(
          w[b]! * w[b]! + w[b + 1]! * w[b + 1]! + w[b + 2]! * w[b + 2]!,
        );
        const g = ((wb - wa) * sp * sq(h - r)) / r;
        nx -= g * dx;
        ny -= g * dy;
        nz -= g * dz;
      }
      const L = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (L < 1e-9) continue;
      nx /= L;
      ny /= L;
      nz /= L;
      // f = ε (N × ω)
      v[i] = v[i]! + eps * (ny * w[i + 2]! - nz * w[i + 1]!) * dt;
      v[i + 1] = v[i + 1]! + eps * (nz * w[i]! - nx * w[i + 2]!) * dt;
      v[i + 2] = v[i + 2]! + eps * (nx * w[i + 1]! - ny * w[i]!) * dt;
    }
  }

  /** XSPH 점성: 이웃 평균 속도 쪽으로 c 만큼 */
  private viscosity(c: number): void {
    const { x, v, dp, nb, nbN, maxNb, n } = this;
    const h2 = this.h * this.h;
    const poly6 = this.poly6;
    const norm = poly6 * cube(h2);
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      let sx = 0;
      let sy = 0;
      let sz = 0;
      let ws = 0;
      for (let q = 0; q < nbN[a]!; q++) {
        const b = nb[a * maxNb + q]! * 3;
        const dx = x[i]! - x[b]!;
        const dy = x[i + 1]! - x[b + 1]!;
        const dz = x[i + 2]! - x[b + 2]!;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 >= h2) continue;
        const wgt = (poly6 * cube(h2 - r2)) / norm;
        sx += (v[b]! - v[i]!) * wgt;
        sy += (v[b + 1]! - v[i + 1]!) * wgt;
        sz += (v[b + 2]! - v[i + 2]!) * wgt;
        ws += wgt;
      }
      const k = ws > 0 ? c / Math.max(1, ws) : 0;
      dp[i] = sx * k;
      dp[i + 1] = sy * k;
      dp[i + 2] = sz * k;
    }
    for (let a = 0; a < n * 3; a++) v[a] = v[a]! + dp[a]!;
  }

  /** 운동 에너지 (J, 입자 질량 = ρ·(2r)³) — 감쇠 확인용 */
  kinetic(rhoReal = 1000): number {
    const m = rhoReal * (2 * this.pr) ** 3;
    let e = 0;
    for (let i = 0; i < this.n * 3; i++) e += this.v[i]! ** 2;
    return 0.5 * m * e;
  }

  /** 평균 높이 (m) */
  meanY(): number {
    let s = 0;
    for (let a = 0; a < this.n; a++) s += this.x[a * 3 + 1]!;
    return this.n ? s / this.n : 0;
  }
}
