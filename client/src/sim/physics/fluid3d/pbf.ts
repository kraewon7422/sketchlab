/**
 * 3D 유체 — 위치 기반 유체 (Position Based Fluids, Macklin & Müller, SIGGRAPH 2013).
 *   한 걸음: 뜨는 물체 힘 → 힘(중력 + 상자 가속) → 위치 예측 → 이웃 찾기(공간 해시) → 밀도 제약 반복(λ, Δp, 인공 압력 sCorr)
 *          → 벽·구·물체 충돌 → 속도 = Δx/Δt → 짝 가중치 한 번 계산 → 소용돌이 보존 → XSPH 점성(캐시한 가중치로 여러 번).
 *   빠르게: 짝마다 커널 값을 한 번만 계산해 소용돌이·점성 단계가 같이 쓴다 (꿀·용암의 점성 반복이 거의 공짜).
 *          빠르기에 맞춰 걸음을 쪼갠다 (잔잔하면 한 번, 빠르면 두 번). 점성 세기는 걸음 길이에 맞춰 바꿔 같게 보인다.
 *   뜨는 물체 (구): 잠긴 부피 V_sub 를 둘레 유체 밀도로 재고 (높이 조각마다 고리 표본)
 *          (m + ½ρ_f V_sub) dv/dt = (m − ρ_f V_sub) g − 끌림(유체 속도 기준) − 상하 감쇠(물결로 에너지가 빠짐).
 *          물체는 입자를 밀어내고(물체 → 유체), 끌림의 반작용은 둘레 입자에 나눠 준다(유체 ← 물체): 운동량 주고받기.
 *   단위: 길이 m (상자 기본 1 m), 시간 s. 화면 없음 — 형식 배열만, 매 걸음 새 메모리 없음.
 */

export interface Sphere {
  x: number;
  y: number;
  z: number;
  r: number;
}

/** 떠다니는(또는 가라앉는) 공 — 유체와 힘을 주고받는다 */
export interface Body {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  /** 밀도 kg/m³ */
  rho: number;
  /** 잠긴 부피 비율 (0..1, 읽기용) */
  sub: number;
}

export interface FluidPreset {
  key: "water" | "oil" | "honey" | "lava";
  ko: string;
  en: string;
  /** XSPH 점성 계수 (0..1, 걸음 1/120 s 기준) */
  xsph: number;
  /** 격자 점성 확산 횟수 (높을수록 넓게 같이 움직인다 = 끈적) */
  visIters: number;
  /** 격자 점성으로 입자 속도를 맞추는 비율 (0..1, 걸음 1/120 s 기준) */
  grid: number;
  /** 벽에 붙는 정도 (미끄럼 없음 조건 근사, 0..1) — 점성 유체는 바닥·벽에 달라붙어 천천히 흐른다 */
  wall: number;
  /** 소용돌이 보존 세기 */
  vort: number;
  /** 실제 물성 (표시용·물체 힘): 밀도 kg/m³, 점성 Pa·s */
  rho: number;
  mu: number;
  color: [number, number, number];
}

/** 물성 값 출처: 물·올리브유·꿀 = CRC Handbook / Engineering Toolbox (20 °C); 용암 = 현무암질 용암 10²–10³ Pa·s (USGS) */
export const FLUIDS: FluidPreset[] = [
  { key: "water", wall: 0, ko: "물", en: "Water", xsph: 0.012, visIters: 0, grid: 0, vort: 0.9, rho: 998, mu: 0.001, color: [0.2, 0.5, 0.95] },
  { key: "oil", wall: 0.04, ko: "기름", en: "Oil", xsph: 0.12, visIters: 1, grid: 0.08, vort: 0.25, rho: 915, mu: 0.08, color: [0.93, 0.74, 0.2] },
  { key: "honey", wall: 0.3, ko: "꿀", en: "Honey", xsph: 0.6, visIters: 4, grid: 0.35, vort: 0, rho: 1420, mu: 10, color: [0.86, 0.55, 0.1] },
  { key: "lava", wall: 0.55, ko: "용암", en: "Lava", xsph: 0.85, visIters: 8, grid: 0.6, vort: 0, rho: 2600, mu: 300, color: [0.95, 0.3, 0.08] },
];

const PI = Math.PI;
const cube = (t: number) => t * t * t;
const sq = (t: number) => t * t;
const clampA = (a: number, m: number) => (a > m ? m : a < -m ? -m : a);
/** 점성 계수의 기준 걸음 (s) — 걸음 길이가 달라도 같은 끈적임이 되게 */
const DT_REF = 1 / 120;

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
  /** 걸음 끝 위치로 짝마다 한 번: 정규화한 poly6 가중치, spiky 기울기/r — 소용돌이·점성이 같이 쓴다 */
  private pw: Float32Array;
  private pgr: Float32Array;
  /** 격자 점성: 칸마다 속도 합·무게 */
  private gv: Float32Array;
  private gv2: Float32Array;
  private gwt: Float32Array;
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
  grid = 0;
  vort = 0.9;
  wall = 0;
  /** 유체 실제 밀도·점성 (물체 부력·끌림) */
  fluidRho = 998;
  fluidMu = 0.001;
  /** 상자(그릇)의 가속 — 흔들면 출렁인다 (m/s²) */
  ax = 0;
  az = 0;
  /** 기울기 (rad): 중력 방향을 돌린다 */
  tiltX = 0;
  tiltZ = 0;
  spheres: Sphere[] = [];
  bodies: Body[] = [];
  /** 마지막 step 에서 쓴 쪼갬 수 (읽기용) */
  lastSub = 1;
  private nextId = 1;
  private stepCount = 0;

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
    this.pw = new Float32Array(max * this.maxNb);
    this.pgr = new Float32Array(max * this.maxNb);
    this.gv = new Float32Array(nc * 3);
    this.gv2 = new Float32Array(nc * 3);
    this.gwt = new Float32Array(nc);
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
    this.grid = f.grid;
    this.vort = f.vort;
    this.wall = f.wall;
    this.fluidRho = f.rho;
    this.fluidMu = f.mu;
    this.iters = f.visIters > 4 ? 4 : 3;
  }

  clear(): void {
    this.n = 0;
  }

  /** 직육면체 [x0,x1]×[y0,y1]×[z0,z1] 를 입자로 채운다 (간격 2r, 조금 흔들어서) */
  addBlock(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, vx = 0, vy = 0, vz = 0): void {
    const s = 2 * this.pr;
    let seed = 7 + this.n;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * this.pr * 0.2;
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
          if ((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 > R * R || this.n >= this.max) continue;
          const i = this.n++ * 3;
          this.x[i] = x;
          this.x[i + 1] = y;
          this.x[i + 2] = z;
          this.v[i] = 0;
          this.v[i + 1] = vy;
          this.v[i + 2] = 0;
        }
  }

  /** 물체(공) 떨어뜨리기 — 만든 물체를 돌려준다 */
  addBody(x: number, y: number, z: number, r: number, rho: number, id?: number): Body {
    if (id !== undefined) this.nextId = Math.max(this.nextId, id + 1);
    const b: Body = { id: id ?? this.nextId++, x, y, z, vx: 0, vy: 0, vz: 0, r, rho, sub: 0 };
    this.bodies.push(b);
    return b;
  }

  removeBody(id: number): void {
    this.bodies = this.bodies.filter((b) => b.id !== id);
    this.uPrev.delete(id);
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
    const { cellCount, cellStart, cellOf, sorted, nb, nbN } = this;
    cellCount.fill(0);
    for (let a = 0; a < n; a++) {
      const c = this.cellIndex(P[a * 3]!, P[a * 3 + 1]!, P[a * 3 + 2]!);
      cellOf[a] = c;
      cellCount[c]!++;
    }
    let acc = 0;
    for (let c = 0; c < cellCount.length; c++) {
      cellStart[c] = acc;
      acc += cellCount[c]!;
    }
    cellStart[cellCount.length] = acc;
    cellCount.fill(0);
    for (let a = 0; a < n; a++) {
      const c = cellOf[a]!;
      sorted[cellStart[c]! + cellCount[c]!++] = a;
    }
    // 짝을 한 번씩만 본다: 칸마다 "앞쪽" 이웃 칸(13개 = 연속 구간 5개)과 같은 칸의 뒤 입자만 → 거리 계산이 절반
    const h = this.h;
    const h2 = h * h;
    const { gx, gy, gz, maxNb } = this;
    nbN.fill(0, 0, n);
    const pair = (a: number, b: number, ax: number, ay: number, az: number) => {
      const dx = ax - P[b * 3]!;
      const dy = ay - P[b * 3 + 1]!;
      const dz = az - P[b * 3 + 2]!;
      if (dx * dx + dy * dy + dz * dz >= h2) return;
      const ca = nbN[a]!;
      if (ca < maxNb) {
        nb[a * maxNb + ca] = b;
        nbN[a] = ca + 1;
      }
      const cb = nbN[b]!;
      if (cb < maxNb) {
        nb[b * maxNb + cb] = a;
        nbN[b] = cb + 1;
      }
    };
    const ranges = new Int32Array(10);
    for (let i = 0; i < gx; i++)
      for (let j = 0; j < gy; j++)
        for (let k = 0; k < gz; k++) {
          const c = (i * gy + j) * gz + k;
          const s0 = cellStart[c]!;
          const e0 = cellStart[c + 1]!;
          if (s0 === e0) continue;
          // 앞쪽 구간들 [시작 칸, 끝 칸] (같은 줄의 k 칸들은 정렬 배열에서 이어져 있다)
          let nr = 0;
          const k0 = Math.max(0, k - 1);
          const k1 = Math.min(gz - 1, k + 1);
          if (k + 1 < gz) {
            ranges[nr++] = c + 1;
            ranges[nr++] = c + 1;
          }
          if (j + 1 < gy) {
            const row = (i * gy + j + 1) * gz;
            ranges[nr++] = row + k0;
            ranges[nr++] = row + k1;
          }
          if (i + 1 < gx)
            for (let dj = -1; dj <= 1; dj++) {
              const jj = j + dj;
              if (jj < 0 || jj >= gy) continue;
              const row = ((i + 1) * gy + jj) * gz;
              ranges[nr++] = row + k0;
              ranges[nr++] = row + k1;
            }
          for (let sa = s0; sa < e0; sa++) {
            const a = sorted[sa]!;
            const ax = P[a * 3]!;
            const ay = P[a * 3 + 1]!;
            const az = P[a * 3 + 2]!;
            for (let sb = sa + 1; sb < e0; sb++) pair(a, sorted[sb]!, ax, ay, az);
            for (let r = 0; r < nr; r += 2) {
              const e = cellStart[ranges[r + 1]! + 1]!;
              for (let sb = cellStart[ranges[r]!]!; sb < e; sb++) pair(a, sorted[sb]!, ax, ay, az);
            }
          }
        }
  }

  /** 칸 순서로 입자 다시 줄 세우기 (x, v 만 — 나머지는 매 걸음 다시 만든다) */
  private reorder(): void {
    const n = this.n;
    if (n < 2) return;
    const { x, v, p, dp, cellCount, cellStart, cellOf, sorted } = this;
    cellCount.fill(0);
    for (let a = 0; a < n; a++) {
      const c = this.cellIndex(x[a * 3]!, x[a * 3 + 1]!, x[a * 3 + 2]!);
      cellOf[a] = c;
      cellCount[c]!++;
    }
    let acc = 0;
    for (let c = 0; c < cellCount.length; c++) {
      cellStart[c] = acc;
      acc += cellCount[c]!;
    }
    cellStart[cellCount.length] = acc;
    cellCount.fill(0);
    for (let a = 0; a < n; a++) {
      const c = cellOf[a]!;
      sorted[cellStart[c]! + cellCount[c]!++] = a;
    }
    // p, dp 를 임시 그릇으로 (다음 걸음에서 다시 채운다)
    for (let s = 0; s < n; s++) {
      const a = sorted[s]! * 3;
      p[s * 3] = x[a]!;
      p[s * 3 + 1] = x[a + 1]!;
      p[s * 3 + 2] = x[a + 2]!;
      dp[s * 3] = v[a]!;
      dp[s * 3 + 1] = v[a + 1]!;
      dp[s * 3 + 2] = v[a + 2]!;
    }
    x.set(p.subarray(0, n * 3));
    v.set(dp.subarray(0, n * 3));
    // 해시는 이제 새 번호와 맞지 않는다 → 표본 함수가 쓰지 않게 비운다 (다음 이웃 찾기에서 다시 채움)
    for (let s = 0; s < n; s++) sorted[s] = s;
  }

  /** 벽(위는 열림 — 높이 3배까지)과 구 장애물·물체 밖으로 밀어낸다 */
  private collide(a: number): void {
    const P = this.p;
    const r = this.pr;
    const i = a * 3;
    for (let q = 0; q < this.spheres.length; q++) this.pushOut(i, this.spheres[q]!, r);
    for (let q = 0; q < this.bodies.length; q++) this.pushOut(i, this.bodies[q]!, r);
    // 벽은 맨 나중에 — 구가 바닥·벽 밖으로 밀어낸 입자도 상자 안으로 돌아오게
    if (P[i]! < r) P[i] = r;
    if (P[i]! > this.bx - r) P[i] = this.bx - r;
    if (P[i + 1]! < r) P[i + 1] = r;
    if (P[i + 1]! > this.by * 3 - r) P[i + 1] = this.by * 3 - r;
    if (P[i + 2]! < r) P[i + 2] = r;
    if (P[i + 2]! > this.bz - r) P[i + 2] = this.bz - r;
  }

  private pushOut(i: number, s: Sphere, r: number): void {
    const P = this.p;
    const dx = P[i]! - s.x;
    const dy = P[i + 1]! - s.y;
    const dz = P[i + 2]! - s.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const R = s.r + r;
    if (d2 < R * R && d2 > 1e-12) {
      const k = R / Math.sqrt(d2);
      P[i] = s.x + dx * k;
      P[i + 1] = s.y + dy * k;
      P[i + 2] = s.z + dz * k;
    }
  }

  /** 점 (x,y,z) 의 유체 밀도 / 기준 밀도 (공간 해시 사용, 이웃 찾기 뒤에만 정확) — 바깥 0, 물속 ≈ 1 */
  densityAt(x: number, y: number, z: number, vel?: number[]): number {
    const { gx, gy, gz, h, cellStart, sorted } = this;
    const P = this.x;
    const h2 = h * h;
    const ci = Math.floor(x / h);
    const cj = Math.floor(y / h);
    const ck = Math.floor(z / h);
    let rho = 0;
    let wx = 0;
    let wy = 0;
    let wz = 0;
    for (let i = Math.max(0, ci - 1); i <= Math.min(gx - 1, ci + 1); i++)
      for (let j = Math.max(0, cj - 1); j <= Math.min(gy - 1, cj + 1); j++) {
        const row = (i * gy + j) * gz;
        const k0 = Math.max(0, ck - 1);
        const k1 = Math.min(gz - 1, ck + 1);
        if (k0 > k1) continue;
        const e = cellStart[row + k1 + 1]!;
        for (let s = cellStart[row + k0]!; s < e; s++) {
          const b = sorted[s]!;
          if (b >= this.n) continue;
          const dx = x - P[b * 3]!;
          const dy = y - P[b * 3 + 1]!;
          const dz = z - P[b * 3 + 2]!;
          const r2 = dx * dx + dy * dy + dz * dz;
          if (r2 >= h2) continue;
          const w = cube(h2 - r2);
          rho += w;
          if (vel) {
            wx += w * this.v[b * 3]!;
            wy += w * this.v[b * 3 + 1]!;
            wz += w * this.v[b * 3 + 2]!;
          }
        }
      }
    if (vel) {
      vel[0] = vel[0]! + wx * this.poly6;
      vel[1] = vel[1]! + wy * this.poly6;
      vel[2] = vel[2]! + wz * this.poly6;
      vel[3] = vel[3]! + rho * this.poly6;
    }
    return (rho * this.poly6) / this.rho0;
  }

  /** 유효 중력 (기울기 + 상자 가속의 반대) */
  private gEff(): [number, number, number] {
    return [
      this.gravity * Math.sin(this.tiltZ) - this.ax,
      -this.gravity * Math.cos(this.tiltZ) * Math.cos(this.tiltX),
      -this.gravity * Math.sin(this.tiltX) - this.az,
    ];
  }

  /**
   * 물체 하나의 잠긴 부피 비율과 둘레 유체 평균 속도.
   * 높이를 K 조각으로 나눠, 각 조각 높이의 고리(공 표면 바로 바깥 8 점)에서 유체 밀도를 잰다 → 젖은 정도 0..1.
   * 수면 높이 = 바닥 + Σ 젖은 정도 × 조각 두께 (조각의 실제 부피로 가중해 잠긴 부피).
   */
  probe(b: Body, out: { frac: number; level: number; u: [number, number, number] }): void {
    const K = 10;
    const r = b.r;
    const off = 0.55 * this.h;
    const vel = [0, 0, 0, 0];
    let vsub = 0;
    let wetH = 0;
    const V = (4 / 3) * PI * r * r * r;
    for (let k = 0; k < K; k++) {
      const y0 = -r + (2 * r * k) / K;
      const y1 = -r + (2 * r * (k + 1)) / K;
      const ym = 0.5 * (y0 + y1);
      const rr = Math.sqrt(Math.max(0, r * r - ym * ym)) + off;
      let d = 0;
      for (let q = 0; q < 8; q++) {
        const a = (q / 8) * 2 * PI + k * 0.4;
        d += this.densityAt(b.x + rr * Math.cos(a), b.y + ym, b.z + rr * Math.sin(a), vel);
      }
      d /= 8;
      const wet = d <= 0.32 ? 0 : d >= 0.82 ? 1 : (() => {
        const t = (d - 0.32) / 0.5;
        return t * t * (3 - 2 * t);
      })();
      // 조각 부피 = π ∫ (r² − y²) dy
      const sv = PI * (r * r * (y1 - y0) - (y1 ** 3 - y0 ** 3) / 3);
      vsub += wet * sv;
      wetH += wet * (y1 - y0);
    }
    out.frac = Math.min(1, vsub / V);
    out.level = b.y - r + wetH;
    const s = vel[3]! > 1e-9 ? 1 / vel[3]! : 0;
    out.u[0] = vel[0]! * s;
    out.u[1] = vel[1]! * s;
    out.u[2] = vel[2]! * s;
  }

  /** 물체마다 지난 걸음의 둘레 유체 속도 (유체 가속도 Du/Dt 추정) */
  private uPrev = new Map<number, number[]>();
  private probeOut = { frac: 0, level: 0, u: [0, 0, 0] as [number, number, number] };

  /** 물체 힘 → 속도·위치 (반-암시적: 감쇠는 암시적으로 → 아무리 끈적여도 안정) */
  private stepBodies(dt: number): void {
    if (!this.bodies.length) return;
    const [gx, gy, gz] = this.gEff();
    const gm = Math.hypot(gx, gy, gz) || 1;
    const rf = this.fluidRho;
    // 화면 속 점성 유체는 실제보다 묽게 흐르므로 스토크스 끌림의 μ 도 30 Pa·s 에서 멈춘다 (용암에 박혀 꼼짝 않지 않게)
    const mu = Math.min(this.fluidMu, 30);
    const mp = rf * (2 * this.pr) ** 3; // 입자 하나의 실제 질량
    for (const b of this.bodies) {
      const o = this.probeOut;
      this.probe(b, o);
      b.sub = o.frac;
      const V = (4 / 3) * PI * b.r ** 3;
      const m = b.rho * V;
      const Vs = o.frac * V;
      const M = m + 0.5 * rf * Vs; // 더해진 질량 (구: C_a = ½)
      // 상대 속도와 끌림 계수 (선형화): 뉴턴 끌림 ½ρC_dA|v| + 스토크스 6πμr
      const rx = b.vx - o.u[0];
      const ry = b.vy - o.u[1];
      const rz = b.vz - o.u[2];
      const vr = Math.hypot(rx, ry, rz);
      const A = PI * b.r * b.r * o.frac;
      const c = 0.5 * rf * 0.5 * A * vr + 6 * PI * mu * b.r * o.frac;
      // 수면에 걸쳐 있으면: 물결로 빠지는 에너지 → 위아래 흔들림 감쇠 (감쇠비 ζ ≈ 0.4)
      const dy = o.level - b.y;
      const awp = o.frac > 0.02 && o.frac < 0.98 ? PI * Math.max(0, b.r * b.r - dy * dy) : 0;
      const cHeave = 2 * 0.55 * Math.sqrt(rf * gm * awp * M);
      // 바깥 힘 (중력 + 부력) / M
      const fb = (m - rf * Vs) / M;
      // 프루드-크릴로프 + 더해진 질량: 둘레 물이 가속하면 (그 압력 기울기로) 물체도 ρ_f V_sub (1 + C_a) Du/Dt 만큼 끌려간다
      let prev = this.uPrev.get(b.id);
      if (!prev) {
        prev = [o.u[0], o.u[1], o.u[2]];
        this.uPrev.set(b.id, prev);
      }
      const amax = 3 * gm;
      const fk = (rf * Vs * 1.5) / M / dt;
      const ax = gx * fb + clampA((o.u[0] - prev[0]!) * fk * dt, amax);
      const ay = gy * fb + clampA((o.u[1] - prev[1]!) * fk * dt, amax);
      const az = gz * fb + clampA((o.u[2] - prev[2]!) * fk * dt, amax);
      prev[0] = o.u[0];
      prev[1] = o.u[1];
      prev[2] = o.u[2];
      // 암시적 감쇠: v' = (v + dt·a + dt·c/M·u_f) / (1 + dt·c/M) — 상하(중력 방향)만 cHeave 추가
      const k = (dt * c) / M;
      const kh = (dt * (c + cHeave)) / M;
      const nvx = (b.vx + dt * ax + k * o.u[0]) / (1 + k);
      const nvy = (b.vy + dt * ay + kh * o.u[1]) / (1 + kh);
      const nvz = (b.vz + dt * az + k * o.u[2]) / (1 + k);
      // 반작용: 끌림이 물체에서 뺀 운동량을 둘레 입자에 돌려준다
      const Jx = M * (b.vx + dt * ax - nvx); // 끌림 충격량 (물체가 잃은 만큼)
      const Jy = M * (b.vy + dt * ay - nvy);
      const Jz = M * (b.vz + dt * az - nvz);
      b.vx = nvx;
      b.vy = nvy;
      b.vz = nvz;
      if (o.frac > 0.01) this.giveImpulse(b, Jx, Jy, Jz, mp);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      // 상자 벽·바닥 (조금 튀고 미끄러질 때 마찰)
      const e = 0.2;
      if (b.y < b.r) {
        b.y = b.r;
        if (b.vy < 0) b.vy = -b.vy * e;
        b.vx *= 0.97;
        b.vz *= 0.97;
      }
      if (b.y > this.by * 3 - b.r) [b.y, b.vy] = [this.by * 3 - b.r, Math.min(0, b.vy)];
      if (b.x < b.r) [b.x, b.vx] = [b.r, Math.abs(b.vx) * e];
      if (b.x > this.bx - b.r) [b.x, b.vx] = [this.bx - b.r, -Math.abs(b.vx) * e];
      if (b.z < b.r) [b.z, b.vz] = [b.r, Math.abs(b.vz) * e];
      if (b.z > this.bz - b.r) [b.z, b.vz] = [this.bz - b.r, -Math.abs(b.vz) * e];
      // 고정 장애물에 부딪히면 밀려난다
      for (const s of this.spheres) this.separate(b, s, null);
    }
    // 물체끼리 (질량비로 밀어내고 맞닿는 방향 속도를 나눈다)
    const B = this.bodies;
    for (let i = 0; i < B.length; i++)
      for (let j = i + 1; j < B.length; j++) this.separate(B[i]!, B[j]!, B[j]!);
  }

  /** 공 a 를 구 s 밖으로 (s 도 물체면 질량비로 나눠 움직이고 충돌 속도를 맞춘다) */
  private separate(a: Body, s: Sphere, sb: Body | null): void {
    const dx = a.x - s.x;
    const dy = a.y - s.y;
    const dz = a.z - s.z;
    const d = Math.hypot(dx, dy, dz) || 1e-6;
    const over = a.r + s.r - d;
    if (over <= 0) return;
    const nx = dx / d;
    const ny = dy / d;
    const nz = dz / d;
    const ma = a.rho * a.r ** 3;
    const mb = sb ? sb.rho * sb.r ** 3 : Infinity;
    const wa = Number.isFinite(mb) ? mb / (ma + mb) : 1;
    const wb = 1 - wa;
    a.x += nx * over * wa;
    a.y += ny * over * wa;
    a.z += nz * over * wa;
    if (sb) {
      sb.x -= nx * over * wb;
      sb.y -= ny * over * wb;
      sb.z -= nz * over * wb;
    }
    // 다가오는 속도만 없앤다 (조금 튀게)
    const vbx = sb ? sb.vx : 0;
    const vby = sb ? sb.vy : 0;
    const vbz = sb ? sb.vz : 0;
    const vn = (a.vx - vbx) * nx + (a.vy - vby) * ny + (a.vz - vbz) * nz;
    if (vn >= 0) return;
    const j = -1.2 * vn;
    a.vx += nx * j * wa;
    a.vy += ny * j * wa;
    a.vz += nz * j * wa;
    if (sb) {
      sb.vx -= nx * j * wb;
      sb.vy -= ny * j * wb;
      sb.vz -= nz * j * wb;
    }
  }

  /** 물체 둘레(표면에서 h 안) 입자들에 충격량 J 를 고르게 나눈다 */
  private giveImpulse(b: Body, Jx: number, Jy: number, Jz: number, mp: number): void {
    const { x, v, n } = this;
    const R2 = (b.r + this.h) ** 2;
    let cnt = 0;
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      const dx = x[i]! - b.x;
      const dy = x[i + 1]! - b.y;
      const dz = x[i + 2]! - b.z;
      if (dx * dx + dy * dy + dz * dz < R2) cnt++;
    }
    if (!cnt) return;
    const k = 1 / (cnt * mp);
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      const dx = x[i]! - b.x;
      const dy = x[i + 1]! - b.y;
      const dz = x[i + 2]! - b.z;
      if (dx * dx + dy * dy + dz * dz >= R2) continue;
      v[i] = v[i]! + Jx * k;
      v[i + 1] = v[i + 1]! + Jy * k;
      v[i + 2] = v[i + 2]! + Jz * k;
    }
  }

  /** dt 초 진행 — 빠르기에 맞춰 1..maxSub 번으로 쪼갠다 (CFL: 한 걸음에 커널 반지름의 0.3 이하) */
  step(dt: number, maxSub = 2): void {
    dt = Math.min(dt, 1 / 30);
    let vmax2 = 0;
    const v = this.v;
    for (let i = 0; i < this.n * 3; i += 3) {
      const s = v[i]! * v[i]! + v[i + 1]! * v[i + 1]! + v[i + 2]! * v[i + 2]!;
      if (s > vmax2) vmax2 = s;
    }
    for (const b of this.bodies) vmax2 = Math.max(vmax2, b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
    const need = Math.ceil((Math.sqrt(vmax2) * dt) / (0.3 * this.h));
    const sub = Math.max(1, Math.min(maxSub, need));
    this.lastSub = sub;
    // 가끔 입자 번호를 공간 순서로 다시 매긴다 → 이웃 입자가 메모리에서도 가까워 캐시가 잘 맞는다
    if (++this.stepCount % 20 === 1) this.reorder();
    const h = dt / sub;
    for (let s = 0; s < sub; s++) this.substep(h);
  }

  private substep(dt: number): void {
    this.stepBodies(dt);
    const n = this.n;
    if (!n) return;
    const { x, v, p, lam, dp, nb, nbN, maxNb } = this;
    const h = this.h;
    const h2 = h * h;
    // 중력: 기울기만큼 돌린 방향 + 상자 가속은 반대로 (그릇이 오른쪽으로 가속 → 물은 왼쪽으로 쏠림)
    const [gx, gy, gz] = this.gEff();
    const vmax = (0.5 * this.h) / dt; // CFL — 한 걸음에 커널 반지름 반 이상 못 간다
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      v[i] = v[i]! + gx * dt;
      v[i + 1] = v[i + 1]! + gy * dt;
      v[i + 2] = v[i + 2]! + gz * dt;
      const sp2 = v[i]! * v[i]! + v[i + 1]! * v[i + 1]! + v[i + 2]! * v[i + 2]!;
      if (sp2 > vmax * vmax) {
        const k = vmax / Math.sqrt(sp2);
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
    const self = poly6 * cube(h2);
    const pg = this.pg;
    const ps = this.ps;
    for (let it = 0; it < this.iters; it++) {
      for (let a = 0; a < n; a++) {
        const i = a * 3;
        const pxa = p[i]!;
        const pya = p[i + 1]!;
        const pza = p[i + 2]!;
        let rho = self; // 자기 자신
        let gsx = 0;
        let gsy = 0;
        let gsz = 0;
        let sum2 = 0;
        const base = a * maxNb;
        const cnt = nbN[a]!;
        for (let q = 0; q < cnt; q++) {
          const slot = base + q;
          const b = nb[slot]! * 3;
          const dx = pxa - p[b]!;
          const dy = pya - p[b + 1]!;
          const dz = pza - p[b + 2]!;
          const r2 = dx * dx + dy * dy + dz * dz;
          if (r2 >= h2 || r2 < 1e-18) {
            pg[slot] = 0;
            continue;
          }
          const wv = poly6 * cube(h2 - r2);
          rho += wv;
          const r = Math.sqrt(r2);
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
        this.dens[a] = rho / rho0;
        const C = rho / rho0 - 1;
        // 밀도가 기준보다 낮으면(표면) 당기지 않는다 — 물이 공중에서 뭉쳐 끈적이지 않게
        lam[a] = C > 0 ? -C / (gsx * gsx + gsy * gsy + gsz * gsz + sum2 + eps / rho0) : 0;
      }
      for (let a = 0; a < n; a++) {
        const i = a * 3;
        let ox = 0;
        let oy = 0;
        let oz = 0;
        const la = lam[a]!;
        const base = a * maxNb;
        const cnt = nbN[a]!;
        for (let q = 0; q < cnt; q++) {
          const slot = base + q;
          const g0 = pg[slot]!;
          if (g0 === 0) continue;
          const bi = nb[slot]!;
          const b = bi * 3;
          const g = (la + lam[bi]! + ps[slot]!) * g0;
          ox += g * (p[i]! - p[b]!);
          oy += g * (p[i + 1]! - p[b + 1]!);
          oz += g * (p[i + 2]! - p[b + 2]!);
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
    const idt = 1 / dt;
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      let vx = (p[i]! - x[i]!) * idt;
      let vy = (p[i + 1]! - x[i + 1]!) * idt;
      let vz = (p[i + 2]! - x[i + 2]!) * idt;
      const sp2 = vx * vx + vy * vy + vz * vz;
      if (sp2 > vmax * vmax) {
        const k = vmax / Math.sqrt(sp2);
        vx *= k;
        vy *= k;
        vz *= k;
      }
      v[i] = vx;
      v[i + 1] = vy;
      v[i + 2] = vz;
      x[i] = p[i]!;
      x[i + 1] = p[i + 1]!;
      x[i + 2] = p[i + 2]!;
    }
    // 걸음 길이에 맞춘 계수: 1 − (1 − c)^(dt/DT_REF)
    const rate = dt / DT_REF;
    const scaled = (c: number) => 1 - Math.pow(1 - Math.min(0.999, c), rate);
    if (this.wall > 0) this.wallDrag(scaled(this.wall));
    this.pairCache();
    if (this.vort > 0) this.vorticity(dt);
    this.viscosity(scaled(this.xsph));
    // 끈적한 유체: 입자 사이 XSPH 를 수십 번 되풀이하는 대신, 성긴 격자(칸 = h)에서 속도를 확산시켜 한 번에 섞는다
    if (this.visIters > 0 && this.grid > 0) this.gridViscosity(scaled(this.grid), this.visIters);
  }

  /** 걸음 끝 위치로 짝 가중치 한 번 계산 (소용돌이·점성 단계가 공유) */
  private pairCache(): void {
    const { x, nb, nbN, maxNb, n, pw, pgr } = this;
    const h = this.h;
    const h2 = h * h;
    const sp = this.spiky;
    const k6 = 1 / cube(h2);
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      const base = a * maxNb;
      const cnt = nbN[a]!;
      for (let q = 0; q < cnt; q++) {
        const slot = base + q;
        const b = nb[slot]! * 3;
        const dx = x[i]! - x[b]!;
        const dy = x[i + 1]! - x[b + 1]!;
        const dz = x[i + 2]! - x[b + 2]!;
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 >= h2 || r2 < 1e-18) {
          pw[slot] = 0;
          pgr[slot] = 0;
          continue;
        }
        pw[slot] = cube(h2 - r2) * k6; // poly6 / poly6(0)
        const r = Math.sqrt(r2);
        pgr[slot] = (sp * sq(h - r)) / r;
      }
    }
  }

  /** 벽·바닥 가까이(입자 지름 안)에서 벽을 따라 미끄러지는 속도를 줄인다 */
  private wallDrag(c: number): void {
    const { x, v, n } = this;
    const d = 2.2 * this.pr;
    const k = 1 - c;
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
    const { x, v, w, nb, nbN, maxNb, n, pgr } = this;
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      let wx = 0;
      let wy = 0;
      let wz = 0;
      const base = a * maxNb;
      const cnt = nbN[a]!;
      for (let q = 0; q < cnt; q++) {
        const g = pgr[base + q]!;
        if (g === 0) continue;
        const b = nb[base + q]! * 3;
        const gx = g * (x[i]! - x[b]!);
        const gy = g * (x[i + 1]! - x[b + 1]!);
        const gz = g * (x[i + 2]! - x[b + 2]!);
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
    const eps = this.vort * 0.5 * this.h;
    // |ω| 를 한 번만 (dens 배열을 임시로 쓰지 않고 lam 을 빌린다 — 다음 걸음에 다시 채운다)
    const wm = this.lam;
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      wm[a] = Math.sqrt(w[i]! * w[i]! + w[i + 1]! * w[i + 1]! + w[i + 2]! * w[i + 2]!);
    }
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      let nx = 0;
      let ny = 0;
      let nz = 0;
      const wa = wm[a]!;
      const base = a * maxNb;
      const cnt = nbN[a]!;
      for (let q = 0; q < cnt; q++) {
        const g0 = pgr[base + q]!;
        if (g0 === 0) continue;
        const bi = nb[base + q]!;
        const b = bi * 3;
        const g = (wm[bi]! - wa) * g0;
        nx -= g * (x[i]! - x[b]!);
        ny -= g * (x[i + 1]! - x[b + 1]!);
        nz -= g * (x[i + 2]! - x[b + 2]!);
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

  /** XSPH 점성: 이웃 평균 속도 쪽으로 c 만큼 (캐시한 가중치) */
  private viscosity(c: number): void {
    if (c <= 0) return;
    const { v, dp, nb, nbN, maxNb, n, pw } = this;
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      let sx = 0;
      let sy = 0;
      let sz = 0;
      let ws = 0;
      const vx = v[i]!;
      const vy = v[i + 1]!;
      const vz = v[i + 2]!;
      const base = a * maxNb;
      const cnt = nbN[a]!;
      for (let q = 0; q < cnt; q++) {
        const wgt = pw[base + q]!;
        if (wgt === 0) continue;
        const b = nb[base + q]! * 3;
        sx += (v[b]! - vx) * wgt;
        sy += (v[b + 1]! - vy) * wgt;
        sz += (v[b + 2]! - vz) * wgt;
        ws += wgt;
      }
      const k = ws > 0 ? c / Math.max(1, ws) : 0;
      dp[i] = sx * k;
      dp[i + 1] = sy * k;
      dp[i + 2] = sz * k;
    }
    for (let a = 0; a < n * 3; a++) v[a] = v[a]! + dp[a]!;
  }

  /**
   * 격자 점성 (PIC 방식): 입자 속도 → 칸 (세 선형 나눔) → 물 있는 칸끼리 야코비 확산 몇 번 → 입자 속도를 c 만큼 격자 값 쪽으로.
   * 칸 수(수천)가 입자 짝 수(십만)보다 훨씬 적어 XSPH 를 수십 번 되풀이하는 것보다 수십 배 싸다.
   */
  private gridViscosity(c: number, passes: number): void {
    const { x, v, n, gx, gy, gz, gv, gv2, gwt } = this;
    const ih = 1 / this.h;
    gv.fill(0);
    gwt.fill(0);
    const sYZ = gy * gz;
    // 칸 중심 기준 세 선형 가중치
    const corner = (i: number): [number, number, number, number, number, number] => {
      const fx = Math.min(gx - 1.001, Math.max(0, x[i]! * ih - 0.5));
      const fy = Math.min(gy - 1.001, Math.max(0, x[i + 1]! * ih - 0.5));
      const fz = Math.min(gz - 1.001, Math.max(0, x[i + 2]! * ih - 0.5));
      const i0 = Math.floor(fx);
      const j0 = Math.floor(fy);
      const k0 = Math.floor(fz);
      return [i0, j0, k0, fx - i0, fy - j0, fz - k0];
    };
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      const [i0, j0, k0, tx, ty, tz] = corner(i);
      for (let q = 0; q < 8; q++) {
        const di = q & 1;
        const dj = (q >> 1) & 1;
        const dk = (q >> 2) & 1;
        const w = (di ? tx : 1 - tx) * (dj ? ty : 1 - ty) * (dk ? tz : 1 - tz);
        const c0 = (i0 + di) * sYZ + (j0 + dj) * gz + k0 + dk;
        gwt[c0] = gwt[c0]! + w;
        gv[c0 * 3] = gv[c0 * 3]! + w * v[i]!;
        gv[c0 * 3 + 1] = gv[c0 * 3 + 1]! + w * v[i + 1]!;
        gv[c0 * 3 + 2] = gv[c0 * 3 + 2]! + w * v[i + 2]!;
      }
    }
    const nc = gwt.length;
    for (let c0 = 0; c0 < nc; c0++) {
      const w = gwt[c0]!;
      if (w > 1e-6) {
        gv[c0 * 3] = gv[c0 * 3]! / w;
        gv[c0 * 3 + 1] = gv[c0 * 3 + 1]! / w;
        gv[c0 * 3 + 2] = gv[c0 * 3 + 2]! / w;
      }
    }
    // 확산 (물 있는 칸끼리만 — 빈 칸은 자유 표면)
    const occ = 0.05;
    let src = gv;
    let dst = gv2;
    for (let it = 0; it < passes; it++) {
      for (let i = 0; i < gx; i++)
        for (let j = 0; j < gy; j++)
          for (let k = 0; k < gz; k++) {
            const c0 = i * sYZ + j * gz + k;
            if (gwt[c0]! < occ) continue;
            let sx = src[c0 * 3]!;
            let sy = src[c0 * 3 + 1]!;
            let sz = src[c0 * 3 + 2]!;
            let cnt = 1;
            const nbr = (d: number) => {
              if (gwt[d]! < occ) return;
              sx += src[d * 3]!;
              sy += src[d * 3 + 1]!;
              sz += src[d * 3 + 2]!;
              cnt++;
            };
            if (i > 0) nbr(c0 - sYZ);
            if (i < gx - 1) nbr(c0 + sYZ);
            if (j > 0) nbr(c0 - gz);
            if (j < gy - 1) nbr(c0 + gz);
            if (k > 0) nbr(c0 - 1);
            if (k < gz - 1) nbr(c0 + 1);
            dst[c0 * 3] = sx / cnt;
            dst[c0 * 3 + 1] = sy / cnt;
            dst[c0 * 3 + 2] = sz / cnt;
          }
      const t = src;
      src = dst;
      dst = t;
    }
    for (let a = 0; a < n; a++) {
      const i = a * 3;
      const [i0, j0, k0, tx, ty, tz] = corner(i);
      let ux = 0;
      let uy = 0;
      let uz = 0;
      let ws = 0;
      for (let q = 0; q < 8; q++) {
        const di = q & 1;
        const dj = (q >> 1) & 1;
        const dk = (q >> 2) & 1;
        const c0 = (i0 + di) * sYZ + (j0 + dj) * gz + k0 + dk;
        if (gwt[c0]! < occ) continue;
        const w = (di ? tx : 1 - tx) * (dj ? ty : 1 - ty) * (dk ? tz : 1 - tz);
        ux += w * src[c0 * 3]!;
        uy += w * src[c0 * 3 + 1]!;
        uz += w * src[c0 * 3 + 2]!;
        ws += w;
      }
      if (ws < 1e-6) continue;
      v[i] = v[i]! + c * (ux / ws - v[i]!);
      v[i + 1] = v[i + 1]! + c * (uy / ws - v[i + 1]!);
      v[i + 2] = v[i + 2]! + c * (uz / ws - v[i + 2]!);
    }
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
