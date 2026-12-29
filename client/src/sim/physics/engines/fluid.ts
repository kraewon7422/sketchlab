/**
 * FLIP/PIC 물 (2D) — MAC 격자 + 입자. 순수 계산 (DOM 없음), 형식 배열만 쓰고 매 걸음 새 메모리를 만들지 않는다.
 *   한 걸음: 입자 이동(중력) → 입자끼리 밀어내기 → 벽·장애물 충돌 → 입자→격자 속도 → 밀도
 *            → 압력 투영(비압축, 가우스-자이델 + 과완화, 밀도 보정) → 격자→입자 (FLIP 비율로 섞기)
 *   좌표: 미터, y는 위쪽. 격자 칸 (i, j)의 번호 = i·ny + j.
 *   참고: Bridson & Müller-Fischer, "Fluid Simulation for Computer Animation"; Müller의 10분 물리 FLIP 강의 구조.
 */

const FLUID = 0;
const AIR = 1;
const SOLID = 2;

export interface Obstacle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  /** 뜨는 공이면 그 밀도 (kg/m³) — 없으면 고정(또는 손으로 끄는) 장애물 */
  rho?: number;
  /** 손으로 잡고 있으면 물리로 움직이지 않는다 */
  held?: boolean;
  /** 잠긴 넓이 비율 (읽기용) */
  sub?: number;
}

export class FlipFluid {
  readonly W: number;
  readonly H: number;
  readonly h: number;
  readonly nx: number;
  readonly ny: number;
  readonly n: number;
  readonly maxP: number;
  readonly r: number;
  // 격자
  u: Float32Array;
  v: Float32Array;
  du: Float32Array;
  dv: Float32Array;
  prevU: Float32Array;
  prevV: Float32Array;
  p: Float32Array;
  s: Float32Array;
  type: Int32Array;
  density: Float32Array;
  restDensity = 0;
  // 입자
  pos: Float32Array;
  vel: Float32Array;
  count = 0;
  // 입자 해시 (밀어내기)
  private pInv: number;
  private pnx: number;
  private pny: number;
  private cellCount: Int32Array;
  private firstCell: Int32Array;
  private cellIds: Int32Array;
  // 설정
  gx = 0;
  gy = -9.81;
  flipRatio = 0.92;
  /** 동점성 ν = μ/ρ (m²/s) — 물 1e−6, 꿀 ~1e−2, 용암 ~0.1. 격자에서 암시적으로 푼다 */
  viscosity = 0;
  /** 마지막 단계에서 실제로 쓴 FLIP 비율 (점성이 크면 PIC 쪽으로) */
  flipUsed = 0.92;
  pressureIters = 30;
  /** 밀도 보정 세기 (위치만 옮긴다) */
  driftGain = 0.3;
  overRelax = 1.9;
  obstacles: Obstacle[] = [];
  /** 물결 판 (왼쪽 벽이 움직인다) — x 위치와 속도 */
  paddle: { x: number; vx: number } | null = null;
  /** 물 밀도 (kg/m³) — 뜨는 공의 부력과 압력 단위 */
  rho = 1000;

  constructor(W: number, H: number, cellsY: number, maxParticles: number) {
    this.W = W;
    this.H = H;
    this.h = H / cellsY;
    this.nx = Math.floor(W / this.h) + 1;
    this.ny = Math.floor(H / this.h) + 1;
    this.n = this.nx * this.ny;
    const n = this.n;
    this.u = new Float32Array(n);
    this.v = new Float32Array(n);
    this.du = new Float32Array(n);
    this.dv = new Float32Array(n);
    this.prevU = new Float32Array(n);
    this.prevV = new Float32Array(n);
    this.p = new Float32Array(n);
    this.s = new Float32Array(n);
    this.type = new Int32Array(n);
    this.density = new Float32Array(n);
    this.maxP = maxParticles;
    this.pos = new Float32Array(2 * maxParticles);
    this.vel = new Float32Array(2 * maxParticles);
    this.r = 0.3 * this.h;
    this.pInv = 1 / (2.2 * this.r);
    this.pnx = Math.floor(W * this.pInv) + 1;
    this.pny = Math.floor(H * this.pInv) + 1;
    this.cellCount = new Int32Array(this.pnx * this.pny);
    this.firstCell = new Int32Array(this.pnx * this.pny + 1);
    this.cellIds = new Int32Array(maxParticles);
    this.setSolids();
  }

  /** 테두리(왼·오른·아래)와 장애물은 고체 */
  private setSolids(): void {
    const { nx, ny, h, s, u, v } = this;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        let sv = 1;
        if (i === 0 || i === nx - 1 || j === 0) sv = 0;
        s[i * ny + j] = sv;
      }
    if (this.paddle) {
      const px = this.paddle.x;
      for (let i = 1; i < nx - 1; i++) {
        if ((i + 0.5) * h > px) break;
        for (let j = 1; j < ny; j++) {
          s[i * ny + j] = 0;
          u[i * ny + j] = this.paddle.vx;
          u[(i + 1) * ny + j] = this.paddle.vx;
          v[i * ny + j] = 0;
        }
      }
    }
    for (const o of this.obstacles) {
      const i0 = Math.max(1, Math.floor((o.x - o.r) / h));
      const i1 = Math.min(nx - 2, Math.ceil((o.x + o.r) / h));
      const j0 = Math.max(1, Math.floor((o.y - o.r) / h));
      const j1 = Math.min(ny - 2, Math.ceil((o.y + o.r) / h));
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          const dx = (i + 0.5) * h - o.x;
          const dy = (j + 0.5) * h - o.y;
          if (dx * dx + dy * dy < o.r * o.r) {
            const c = i * ny + j;
            s[c] = 0;
            u[c] = o.vx;
            u[c + ny] = o.vx;
            v[c] = o.vy;
            v[c + 1] = o.vy;
          }
        }
    }
  }

  /** 입자 하나 넣기 (꽉 찼으면 false) */
  add(x: number, y: number, vx = 0, vy = 0): boolean {
    if (this.count >= this.maxP) return false;
    const k = this.count++;
    this.pos[2 * k] = x;
    this.pos[2 * k + 1] = y;
    this.vel[2 * k] = vx;
    this.vel[2 * k + 1] = vy;
    return true;
  }

  /** 직사각형을 물로 채우기 (육각 배치) */
  fillRect(x0: number, y0: number, x1: number, y1: number): void {
    const dx = 2 * this.r;
    const dy = (Math.sqrt(3) / 2) * dx;
    let row = 0;
    for (let y = y0 + this.r; y < y1 - this.r; y += dy, row++)
      for (let x = x0 + this.r + (row % 2 ? this.r : 0); x < x1 - this.r; x += dx) this.add(x, y);
  }

  clear(): void {
    this.count = 0;
    this.restDensity = 0;
    this.u.fill(0);
    this.v.fill(0);
  }

  step(dt: number): void {
    this.floaters(dt);
    this.setSolids();
    this.integrate(dt);
    this.pushApart(2);
    this.collide();
    this.toGrid();
    this.updateDensity();
    // FLIP 차이는 점성 + 압력 둘 다 포함해야 한다 → 점성 풀기 전에 남겨 둔다
    this.prevU.set(this.u);
    this.prevV.set(this.v);
    const a = (this.viscosity * dt) / (this.h * this.h);
    if (a > 1e-4) this.viscous(a);
    // 속도는 밀도 보정 없이 투영한다: 보정 속도가 FLIP 차이로 입자에 쌓이면 가만둔 물이 계속 떤다 (멈추지 않는 출렁임의 원인)
    this.solve(dt, false, false);
    // 끈끈할수록 입자 속도를 격자(PIC)에 더 맞춘다 — 끈끈한 유체가 덜덜 떨지 않게
    this.flipUsed = this.flipRatio / (1 + 4 * a);
    this.toParticles();
    // 밀도 보정은 위치만 옮긴다: 뭉친 곳은 펴고, 묽어진 곳(가라앉은 공이 지나간 자리)은 둘레 물로 메운다
    this.driftPositions(dt);
  }

  /** 밀도 오차만으로 만든 보정 흐름을 풀어 입자 "위치"만 그만큼 옮긴다 (속도에는 넣지 않는다) */
  private driftPositions(dt: number): void {
    if (this.restDensity <= 0) return;
    const { u, v, s, nx, ny, h, pos } = this;
    u.fill(0);
    v.fill(0);
    const it = this.pressureIters;
    this.pressureIters = Math.max(10, Math.round(it * 0.5));
    this.solve(dt, true, false);
    this.pressureIters = it;
    // 한 걸음에 오차의 일부만 고친다 (한꺼번에 고치면 넘쳐서 물이 튄다)
    const k = dt * this.driftGain;
    for (let q = 0; q < this.count; q++) {
      const x = clampF(pos[2 * q] as number, h, (nx - 1) * h);
      const y = clampF(pos[2 * q + 1] as number, h, (ny - 1) * h);
      // u 는 (i·h, (j+½)h), v 는 ((i+½)h, j·h)
      const sx = (x: number, y: number, f: Float32Array, ox: number, oy: number) => {
        const fx = (x - ox) / h;
        const fy = (y - oy) / h;
        const i0 = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
        const j0 = Math.max(0, Math.min(ny - 2, Math.floor(fy)));
        const tx = Math.max(0, Math.min(1, fx - i0));
        const ty = Math.max(0, Math.min(1, fy - j0));
        const c = i0 * ny + j0;
        return (1 - tx) * (1 - ty) * f[c]! + tx * (1 - ty) * f[c + ny]! + tx * ty * f[c + ny + 1]! + (1 - tx) * ty * f[c + 1]!;
      };
      const du = sx(x, y, u, 0, h / 2);
      const dv = sx(x, y, v, h / 2, 0);
      const nxp = pos[2 * q]! + du * k;
      const nyp = pos[2 * q + 1]! + dv * k;
      const c = Math.floor(nxp / h) * ny + Math.floor(nyp / h);
      if (s[c] === 0) continue; // 벽·공 속으로는 옮기지 않는다
      pos[2 * q] = nxp;
      pos[2 * q + 1] = nyp;
    }
    // 다음 걸음은 입자에서 격자를 다시 만든다 — 고체 면 속도(공·판)는 setSolids 가 다시 넣는다
    u.fill(0);
    v.fill(0);
  }

  /**
   * 뜨는 공 (2D 원기둥, 깊이 1 m 당) — 양방향 결합.
   *   잠긴 넓이 A_sub: 공이 걸친 칸 줄마다, 공 바로 옆(좌우) 물 칸의 채움 정도(밀도/정지 밀도)로 젖은 정도를 재고
   *     그 줄의 원 조각 넓이(정확한 활꼴 넓이)로 더한다 → 수면에 걸친 공도 매끈하게.
   *   (m + C_a ρ A_sub) dv/dt = (m − ρ A_sub) g − c (v − u),   원기둥 C_a = 1 (u = 공에서 조금 떨어진 고리의 물 속도)
   *   c = ½ρ C_d (2r) |v − u| + 스토크스풍 4πμ — 암시적으로 풀어 아무리 끈적여도 안정.
   *   수면에 걸치면 물결로 빠지는 에너지만큼 위아래 감쇠 (감쇠비 ζ ≈ 0.5, 복원 강성 ρ g × 수선 폭) → 몇 번 흔들리고 멈춘다.
   *   반작용: 끌림 충격량을 둘레 입자에 돌려준다. 공은 고체 칸(공 속도)으로 물을 민다.
   */
  private floaters(dt: number): void {
    const { nx, ny, h, type, u, v, density } = this;
    const rest = this.restDensity > 0 ? this.restDensity : 1;
    const g = Math.hypot(this.gx, this.gy);
    const gxu = g > 0 ? this.gx / g : 0;
    const gyu = g > 0 ? this.gy / g : -1;
    const rf = this.rho;
    const mu = Math.min(this.viscosity * rf, 30);
    const F = (y: number, r: number) => {
      const q = Math.max(-r, Math.min(r, y));
      return q * Math.sqrt(Math.max(0, r * r - q * q)) + r * r * Math.asin(q / r);
    };
    for (const o of this.obstacles) {
      if (o.rho === undefined || o.held) continue;
      const r = o.r;
      const i0 = Math.max(1, Math.floor((o.x - r) / h));
      const i1 = Math.min(nx - 2, Math.floor((o.x + r) / h));
      const j0 = Math.max(1, Math.floor((o.y - r) / h));
      const j1 = Math.min(ny - 2, Math.floor((o.y + r) / h));
      // 공 위가 물이면 통째로 잠김
      const top = Math.min(ny - 2, Math.floor((o.y + r) / h) + 1);
      const ic = Math.max(1, Math.min(nx - 2, Math.floor(o.x / h)));
      const covered = type[ic * ny + top] === FLUID && density[ic * ny + top]! > 0.5 * rest;
      let asub = 0;
      let wetH = 0;
      for (let j = j0; j <= j1; j++) {
        const y0 = Math.max(j * h, o.y - r) - o.y;
        const y1 = Math.min((j + 1) * h, o.y + r) - o.y;
        if (y1 <= y0) continue;
        let wet: number;
        if (covered) wet = 1;
        else {
          let sum = 0;
          let cnt = 0;
          for (const dir of [-1, 1]) {
            // 공 가장자리 바깥 첫 고체 아닌 칸 (최대 3칸)
            const ie = dir < 0 ? i0 - 1 : i1 + 1;
            for (let k = 0; k < 3; k++) {
              const i = ie + dir * k;
              if (i < 1 || i > nx - 2) break;
              const c = i * ny + j;
              if (this.s[c] === 0) continue;
              sum += type[c] === FLUID ? Math.min(1, density[c]! / rest) : 0;
              cnt++;
              break;
            }
          }
          wet = cnt ? sum / cnt : 0;
        }
        asub += wet * (F(y1, r) - F(y0, r));
        wetH += wet * (y1 - y0);
      }
      // 둘레 물의 평균 속도 — 공에 닿은 칸은 공 속도가 섞여 있으니 빼고, 1.5~3 칸 떨어진 고리에서
      let fu = 0;
      let fv = 0;
      let cnt = 0;
      const rin = r + 1.5 * h;
      const rout = r + 3 * h;
      for (let i = Math.max(1, Math.floor((o.x - rout) / h)); i <= Math.min(nx - 2, Math.floor((o.x + rout) / h)); i++)
        for (let j = Math.max(1, Math.floor((o.y - rout) / h)); j <= Math.min(ny - 2, Math.floor((o.y + rout) / h)); j++) {
          const dd = Math.hypot((i + 0.5) * h - o.x, (j + 0.5) * h - o.y);
          if (dd < rin || dd > rout) continue;
          const c = i * ny + j;
          if (type[c] !== FLUID) continue;
          fu += 0.5 * (u[c]! + u[c + ny]!);
          fv += 0.5 * (v[c]! + v[c + 1]!);
          cnt++;
        }
      const ux = cnt ? fu / cnt : o.vx;
      const uy = cnt ? fv / cnt : o.vy;
      const area = Math.PI * r * r;
      const frac = Math.min(1, asub / area);
      o.sub = frac;
      const m = o.rho * area;
      const M = m + rf * asub; // 더해진 질량 C_a = 1
      const vr = Math.hypot(o.vx - ux, o.vy - uy);
      const c = 0.5 * rf * 1.0 * 2 * r * frac * vr + 4 * Math.PI * mu * frac;
      const level = o.y - r + wetH;
      const dy = level - o.y;
      const bw = frac > 0.02 && frac < 0.98 ? 2 * Math.sqrt(Math.max(0, r * r - dy * dy)) : 0;
      const cH = 2 * 0.5 * Math.sqrt(rf * g * bw * M);
      const fb = (m - rf * asub) / M;
      const ax = this.gx * fb;
      const ay = this.gy * fb;
      // 중력 방향(위아래) 성분에만 수면 감쇠를 더한다
      const k = (dt * c) / M;
      const kh = (dt * cH) / M;
      let nvx = (o.vx + dt * ax + k * ux) / (1 + k);
      let nvy = (o.vy + dt * ay + k * uy) / (1 + k);
      const along = nvx * gxu + nvy * gyu;
      const uAlong = ux * gxu + uy * gyu;
      const damped = (along + kh * uAlong) / (1 + kh);
      nvx += (damped - along) * gxu;
      nvy += (damped - along) * gyu;
      const Jx = M * (o.vx + dt * ax - nvx);
      const Jy = M * (o.vy + dt * ay - nvy);
      o.vx = nvx;
      o.vy = nvy;
      if (frac > 0.01) this.giveImpulse(o, Jx, Jy, rf * h * h / rest);
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      const minX = h + r;
      const maxX = (nx - 1) * h - r;
      if (o.x < minX) [o.x, o.vx] = [minX, Math.abs(o.vx) * 0.3];
      if (o.x > maxX) [o.x, o.vx] = [maxX, -Math.abs(o.vx) * 0.3];
      if (o.y < h + r) [o.y, o.vy] = [h + r, Math.abs(o.vy) * 0.2];
      if (o.y > (ny - 1) * h - r) [o.y, o.vy] = [(ny - 1) * h - r, 0];
    }
    // 공끼리 겹치지 않게
    const fl = this.obstacles;
    for (let a = 0; a < fl.length; a++)
      for (let b = a + 1; b < fl.length; b++) {
        const A = fl[a]!;
        const B = fl[b]!;
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        const d = Math.hypot(dx, dy) || 1e-6;
        const over = A.r + B.r - d;
        if (over <= 0) continue;
        const ma = A.rho === undefined || A.held ? 0 : 1;
        const mb = B.rho === undefined || B.held ? 0 : 1;
        if (ma + mb === 0) continue;
        const k = over / (ma + mb);
        A.x -= (dx / d) * k * ma;
        A.y -= (dy / d) * k * ma;
        B.x += (dx / d) * k * mb;
        B.y += (dy / d) * k * mb;
      }
  }

  /** 공 둘레(표면에서 2칸 안) 입자들에 충격량 J 를 고르게 나눈다 */
  private giveImpulse(o: Obstacle, Jx: number, Jy: number, mp: number): void {
    const { pos, vel } = this;
    const R2 = (o.r + 2 * this.h) ** 2;
    let cnt = 0;
    for (let k = 0; k < this.count; k++) {
      const dx = pos[2 * k]! - o.x;
      const dy = pos[2 * k + 1]! - o.y;
      if (dx * dx + dy * dy < R2) cnt++;
    }
    if (!cnt) return;
    const s = 1 / (cnt * mp);
    for (let k = 0; k < this.count; k++) {
      const dx = pos[2 * k]! - o.x;
      const dy = pos[2 * k + 1]! - o.y;
      if (dx * dx + dy * dy >= R2) continue;
      vel[2 * k] = vel[2 * k]! + Jx * s;
      vel[2 * k + 1] = vel[2 * k + 1]! + Jy * s;
    }
  }

  private integrate(dt: number): void {
    const { pos, vel } = this;
    for (let k = 0; k < this.count; k++) {
      vel[2 * k] = vel[2 * k]! + dt * this.gx;
      vel[2 * k + 1] = vel[2 * k + 1]! + dt * this.gy;
      pos[2 * k] = pos[2 * k]! + vel[2 * k]! * dt;
      pos[2 * k + 1] = pos[2 * k + 1]! + vel[2 * k + 1]! * dt;
    }
  }

  private pushApart(iters: number): void {
    const { pos, pnx, pny, pInv, cellCount, firstCell, cellIds } = this;
    const N = this.count;
    cellCount.fill(0);
    for (let k = 0; k < N; k++) {
      const xi = clampI(Math.floor((pos[2 * k] as number) * pInv), 0, pnx - 1);
      const yi = clampI(Math.floor((pos[2 * k + 1] as number) * pInv), 0, pny - 1);
      (cellCount[xi * pny + yi] as number)++;
    }
    let first = 0;
    for (let c = 0; c < pnx * pny; c++) {
      first += cellCount[c] as number;
      firstCell[c] = first;
    }
    firstCell[pnx * pny] = first;
    for (let k = 0; k < N; k++) {
      const xi = clampI(Math.floor((pos[2 * k] as number) * pInv), 0, pnx - 1);
      const yi = clampI(Math.floor((pos[2 * k + 1] as number) * pInv), 0, pny - 1);
      const c = xi * pny + yi;
      firstCell[c] = (firstCell[c] as number) - 1;
      cellIds[firstCell[c] as number] = k;
    }
    const minD = 2 * this.r;
    const minD2 = minD * minD;
    for (let it = 0; it < iters; it++) {
      for (let k = 0; k < N; k++) {
        const px = pos[2 * k] as number;
        const py = pos[2 * k + 1] as number;
        const pxi = Math.floor(px * pInv);
        const pyi = Math.floor(py * pInv);
        const x0 = Math.max(pxi - 1, 0);
        const y0 = Math.max(pyi - 1, 0);
        const x1 = Math.min(pxi + 1, pnx - 1);
        const y1 = Math.min(pyi + 1, pny - 1);
        for (let xi = x0; xi <= x1; xi++)
          for (let yi = y0; yi <= y1; yi++) {
            const c = xi * pny + yi;
            const a = firstCell[c] as number;
            const b = firstCell[c + 1] as number;
            for (let q = a; q < b; q++) {
              const id = cellIds[q] as number;
              if (id === k) continue;
              const qx = pos[2 * id] as number;
              const qy = pos[2 * id + 1] as number;
              let dx = qx - (pos[2 * k] as number);
              let dy = qy - (pos[2 * k + 1] as number);
              const d2 = dx * dx + dy * dy;
              if (d2 > minD2 || d2 === 0) continue;
              const d = Math.sqrt(d2);
              const s = (0.5 * (minD - d)) / d;
              dx *= s;
              dy *= s;
              pos[2 * k] = pos[2 * k]! - dx;
              pos[2 * k + 1] = pos[2 * k + 1]! - dy;
              pos[2 * id] = pos[2 * id]! + dx;
              pos[2 * id + 1] = pos[2 * id + 1]! + dy;
            }
          }
      }
    }
  }

  private collide(): void {
    const { pos, vel, h, r } = this;
    const minX = (this.paddle ? Math.max(this.paddle.x, h) : h) + r;
    const maxX = (this.nx - 1) * h - r;
    const minY = h + r;
    const maxY = (this.ny - 1) * h - r; // 격자 위 끝 (그 위는 격자가 없어 압력을 못 푼다)
    for (let k = 0; k < this.count; k++) {
      let x = pos[2 * k] as number;
      let y = pos[2 * k + 1] as number;
      for (const o of this.obstacles) {
        const dx = x - o.x;
        const dy = y - o.y;
        const d2 = dx * dx + dy * dy;
        const R = o.r + r;
        if (d2 < R * R) {
          const d = Math.sqrt(d2) || 1e-6;
          x = o.x + (dx / d) * R;
          y = o.y + (dy / d) * R;
          // 장애물 속도로 (끌면 물을 민다)
          const vn = ((vel[2 * k] as number) - o.vx) * (dx / d) + ((vel[2 * k + 1] as number) - o.vy) * (dy / d);
          if (vn < 0) {
            vel[2 * k] = vel[2 * k]! - vn * (dx / d);
            vel[2 * k + 1] = vel[2 * k + 1]! - vn * (dy / d);
          }
        }
      }
      if (x < minX) {
        x = minX;
        vel[2 * k] = this.paddle ? Math.max(this.paddle.vx, 0) : 0;
      }
      if (x > maxX) {
        x = maxX;
        vel[2 * k] = 0;
      }
      if (y < minY) {
        y = minY;
        vel[2 * k + 1] = 0;
      }
      if (y > maxY) {
        y = maxY;
        vel[2 * k + 1] = 0;
      }
      pos[2 * k] = x;
      pos[2 * k + 1] = y;
    }
  }

  /** 입자 속도 → 격자 (반 칸 엇갈린 u·v) */
  private toGrid(): void {
    const { nx, ny, h, u, v, du, dv, prevU, prevV, type, s, pos, vel } = this;
    prevU.set(u);
    prevV.set(v);
    u.fill(0);
    v.fill(0);
    du.fill(0);
    dv.fill(0);
    for (let c = 0; c < this.n; c++) type[c] = s[c] === 0 ? SOLID : AIR;
    for (let k = 0; k < this.count; k++) {
      const xi = clampI(Math.floor((pos[2 * k] as number) / h), 0, nx - 1);
      const yi = clampI(Math.floor((pos[2 * k + 1] as number) / h), 0, ny - 1);
      const c = xi * ny + yi;
      if (type[c] === AIR) type[c] = FLUID;
    }
    for (let comp = 0; comp < 2; comp++) {
      const dx = comp === 0 ? 0 : h / 2;
      const dy = comp === 0 ? h / 2 : 0;
      const f = comp === 0 ? u : v;
      const d = comp === 0 ? du : dv;
      for (let k = 0; k < this.count; k++) {
        const x = clampF(pos[2 * k] as number, h, (nx - 1) * h);
        const y = clampF(pos[2 * k + 1] as number, h, (ny - 1) * h);
        const x0 = Math.min(Math.floor((x - dx) / h), nx - 2);
        const tx = (x - dx - x0 * h) / h;
        const x1 = Math.min(x0 + 1, nx - 2);
        const y0 = Math.min(Math.floor((y - dy) / h), ny - 2);
        const ty = (y - dy - y0 * h) / h;
        const y1 = Math.min(y0 + 1, ny - 2);
        const sx = 1 - tx;
        const sy = 1 - ty;
        const pv = vel[2 * k + comp] as number;
        const n0 = x0 * ny + y0;
        const n1 = x1 * ny + y0;
        const n2 = x1 * ny + y1;
        const n3 = x0 * ny + y1;
        f[n0] = f[n0]! + pv * sx * sy;
        d[n0] = d[n0]! + sx * sy;
        f[n1] = f[n1]! + pv * tx * sy;
        d[n1] = d[n1]! + tx * sy;
        f[n2] = f[n2]! + pv * tx * ty;
        d[n2] = d[n2]! + tx * ty;
        f[n3] = f[n3]! + pv * sx * ty;
        d[n3] = d[n3]! + sx * ty;
      }
      for (let c = 0; c < this.n; c++) if ((d[c] as number) > 0) f[c] = (f[c] as number) / (d[c] as number);
    }
    // 고체 면은 이전 값(벽·장애물 속도) 그대로
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        const c = i * ny + j;
        const solid = type[c] === SOLID;
        if (solid || (i > 0 && type[c - ny] === SOLID)) u[c] = prevU[c] as number;
        if (solid || (j > 0 && type[c - 1] === SOLID)) v[c] = prevV[c] as number;
      }
  }

  private updateDensity(): void {
    const { nx, ny, h, density, pos } = this;
    density.fill(0);
    const h2 = h / 2;
    for (let k = 0; k < this.count; k++) {
      const x = clampF(pos[2 * k] as number, h, (nx - 1) * h);
      const y = clampF(pos[2 * k + 1] as number, h, (ny - 1) * h);
      const x0 = Math.floor((x - h2) / h);
      const tx = (x - h2 - x0 * h) / h;
      const x1 = Math.min(x0 + 1, nx - 2);
      const y0 = Math.floor((y - h2) / h);
      const ty = (y - h2 - y0 * h) / h;
      const y1 = Math.min(y0 + 1, ny - 2);
      const sx = 1 - tx;
      const sy = 1 - ty;
      if (x0 < nx && y0 < ny) density[x0 * ny + y0] = density[x0 * ny + y0]! + sx * sy;
      if (x1 < nx && y0 < ny) density[x1 * ny + y0] = density[x1 * ny + y0]! + tx * sy;
      if (x1 < nx && y1 < ny) density[x1 * ny + y1] = density[x1 * ny + y1]! + tx * ty;
      if (x0 < nx && y1 < ny) density[x0 * ny + y1] = density[x0 * ny + y1]! + sx * ty;
    }
    if (this.restDensity === 0) {
      let sum = 0;
      let cnt = 0;
      for (let c = 0; c < this.n; c++)
        if (this.type[c] === FLUID) {
          sum += density[c] as number;
          cnt++;
        }
      if (cnt > 0) this.restDensity = sum / cnt;
    }
  }

  /** 압력 투영 — 물 칸마다 속도 발산을 0으로 (밀도 보정이 켜져 있으면 뭉친 곳을 조금 더 밀어낸다) */
  solve(dt: number, drift: boolean, snapshot = true): void {
    const { nx, ny, u, v, s, p, type, density } = this;
    // FLIP는 투영 "전후의 차이"를 입자에 더한다 → 투영 직전 격자 속도를 남겨 둔다
    if (snapshot) {
      this.prevU.set(u);
      this.prevV.set(v);
    }
    p.fill(0);
    const cp = (this.rho * this.h) / dt; // 압력 단위 (Pa)
    for (let it = 0; it < this.pressureIters; it++) {
      for (let i = 1; i < nx - 1; i++)
        for (let j = 1; j < ny - 1; j++) {
          const c = i * ny + j;
          if (type[c] !== FLUID) continue;
          const left = c - ny;
          const right = c + ny;
          const bottom = c - 1;
          const top = c + 1;
          const sx0 = s[left] as number;
          const sx1 = s[right] as number;
          const sy0 = s[bottom] as number;
          const sy1 = s[top] as number;
          const st = sx0 + sx1 + sy0 + sy1;
          if (st === 0) continue;
          let div = (u[right] as number) - (u[c] as number) + (v[top] as number) - (v[c] as number);
          if (drift && this.restDensity > 0) {
            const comp = (density[c] as number) - this.restDensity;
            if (comp > 0) div -= comp;
            // 묽어진 곳(물속인데 입자가 모자람 — 가라앉는 공이 지나간 자리)은 둘레 물을 끌어와 메운다.
            // 수면 칸(공기와 닿음)은 빼서 물이 위로 빨려 올라가지 않게.
            else if (type[left] !== AIR && type[right] !== AIR && type[bottom] !== AIR && type[top] !== AIR) div -= 0.5 * comp;
          }
          const pp = (-div / st) * this.overRelax;
          p[c] = p[c]! + cp * pp;
          u[c] = u[c]! - sx0 * pp;
          u[right] = u[right]! + sx1 * pp;
          v[c] = v[c]! - sy0 * pp;
          v[top] = v[top]! + sy1 * pp;
        }
    }
  }

  /** 물 칸들의 최대 |∇·u| (격자 단위, 시험용) */
  maxDivergence(): number {
    const { nx, ny, u, v, type, s } = this;
    let m = 0;
    for (let i = 1; i < nx - 1; i++)
      for (let j = 1; j < ny - 1; j++) {
        const c = i * ny + j;
        if (type[c] !== FLUID || s[c] === 0) continue;
        // 고체 면 사이의 칸은 고체 면 속도를 그대로 쓴다
        const d = (u[c + ny] as number) - (u[c] as number) + (v[c + 1] as number) - (v[c] as number);
        m = Math.max(m, Math.abs(d));
      }
    return m;
  }

  /**
   * 점성 확산 (암시적 오일러): (1 − a∇²)u = u*,  a = ν·dt/h².
   * 가우스-자이델(과이완 1.4). 벽 면은 그대로(미끄럼 없음 → 꿀이 벽에 붙는다),
   * 공기 쪽 이웃은 빼서 자유 표면은 "기울기 0".
   */
  viscous(a: number): void {
    const { nx, ny, u, v, s, type } = this;
    const u0 = this.du;
    const v0 = this.dv;
    u0.set(u);
    v0.set(v);
    const iters = Math.min(40, Math.max(6, Math.ceil(6 + 4 * Math.sqrt(a))));
    const om = 1.4;
    const dirs = [-ny, ny, -1, 1];
    const live = (c: number, off: number) => s[c] !== 0 && s[c - off] !== 0 && (type[c] === FLUID || type[c - off] === FLUID);
    for (let it = 0; it < iters; it++) {
      for (let comp = 0; comp < 2; comp++) {
        const f = comp === 0 ? u : v;
        const f0 = comp === 0 ? u0 : v0;
        const off = comp === 0 ? ny : 1;
        for (let i = 1; i < nx - 1; i++)
          for (let j = 1; j < ny - 1; j++) {
            const c = i * ny + j;
            if (!live(c, off)) continue;
            let sum = 0;
            let cnt = 0;
            // 네 이웃 면: 살아 있으면 그 값, 고체에 닿으면 그 값(벽 속도), 공기면 뺀다
            for (let k = 0; k < 4; k++) {
              const q = c + dirs[k]!;
              if (q - off < 0 || q >= this.n) continue;
              if (live(q, off)) {
                sum += f[q]!;
                cnt++;
              } else if (s[q] === 0 || s[q - off] === 0) {
                // 같은 축 이웃: 벽 면 속도 그대로. 옆 이웃: 벽이 반 칸 거리 → 거울 값(−u)이라 분모만 2 늘린다
                const normal = comp === 0 ? k < 2 : k >= 2;
                if (normal) {
                  sum += f[q]!;
                  cnt++;
                } else cnt += 2;
              }
            }
            const nv = (f0[c]! + a * sum) / (1 + a * cnt);
            f[c] = f[c]! + om * (nv - f[c]!);
          }
      }
    }
  }

  /** 격자 → 입자 (PIC과 FLIP을 flipRatio로 섞는다) */
  private toParticles(): void {
    const { nx, ny, h, u, v, prevU, prevV, type, pos, vel } = this;
    for (let comp = 0; comp < 2; comp++) {
      const dx = comp === 0 ? 0 : h / 2;
      const dy = comp === 0 ? h / 2 : 0;
      const f = comp === 0 ? u : v;
      const pf = comp === 0 ? prevU : prevV;
      const off = comp === 0 ? ny : 1;
      for (let k = 0; k < this.count; k++) {
        const x = clampF(pos[2 * k] as number, h, (nx - 1) * h);
        const y = clampF(pos[2 * k + 1] as number, h, (ny - 1) * h);
        const x0 = Math.min(Math.floor((x - dx) / h), nx - 2);
        const tx = (x - dx - x0 * h) / h;
        const x1 = Math.min(x0 + 1, nx - 2);
        const y0 = Math.min(Math.floor((y - dy) / h), ny - 2);
        const ty = (y - dy - y0 * h) / h;
        const y1 = Math.min(y0 + 1, ny - 2);
        const sx = 1 - tx;
        const sy = 1 - ty;
        const n0 = x0 * ny + y0;
        const n1 = x1 * ny + y0;
        const n2 = x1 * ny + y1;
        const n3 = x0 * ny + y1;
        const ok = (c: number) => (type[c] !== AIR || type[c - off] !== AIR ? 1 : 0);
        const v0 = ok(n0) * sx * sy;
        const v1 = ok(n1) * tx * sy;
        const v2 = ok(n2) * tx * ty;
        const v3 = ok(n3) * sx * ty;
        const d = v0 + v1 + v2 + v3;
        if (d > 0) {
          const pic = (v0 * (f[n0] as number) + v1 * (f[n1] as number) + v2 * (f[n2] as number) + v3 * (f[n3] as number)) / d;
          const corr = (v0 * ((f[n0] as number) - (pf[n0] as number)) + v1 * ((f[n1] as number) - (pf[n1] as number)) + v2 * ((f[n2] as number) - (pf[n2] as number)) + v3 * ((f[n3] as number) - (pf[n3] as number))) / d;
          const flip = (vel[2 * k + comp] as number) + corr;
          vel[2 * k + comp] = (1 - this.flipUsed) * pic + this.flipUsed * flip;
        }
      }
    }
  }

  /** 끌어서 물 밀기 — (x,y) 둘레 R 안 입자를 손 속도 쪽으로 */
  push(x: number, y: number, vx: number, vy: number, R: number): void {
    const { pos, vel } = this;
    const R2 = R * R;
    for (let k = 0; k < this.count; k++) {
      const dx = (pos[2 * k] as number) - x;
      const dy = (pos[2 * k + 1] as number) - y;
      const d2 = dx * dx + dy * dy;
      if (d2 > R2) continue;
      const w = 1 - Math.sqrt(d2) / R;
      vel[2 * k] = vel[2 * k]! + (vx - (vel[2 * k] as number)) * w * 0.5;
      vel[2 * k + 1] = vel[2 * k + 1]! + (vy - (vel[2 * k + 1] as number)) * w * 0.5;
    }
  }

  /** 운동 에너지 · 평균 깊이 등 읽기 */
  stats(): { ke: number; maxSpeed: number } {
    let ke = 0;
    let mx = 0;
    for (let k = 0; k < this.count; k++) {
      const s2 = (this.vel[2 * k] as number) ** 2 + (this.vel[2 * k + 1] as number) ** 2;
      ke += s2;
      if (s2 > mx) mx = s2;
    }
    return { ke: 0.5 * ke, maxSpeed: Math.sqrt(mx) };
  }
}

const clampI = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const clampF = clampI;

// ─────────────────────────────────────────────────────────── 화면용 밀도장

/** 화면 밀도장이 덮는 높이 = 격자 높이 × 이 값 */
export const SPLASH = 1;

/**
 * 입자 → 고운 격자 밀도(0~)와 속력 — 매끈한 물 표면을 그리려고 쓴다.
 * 덮는 범위: x ∈ [0, nx·h], y ∈ [0, SPLASH·ny·h] (위로 튄 물까지). 새 메모리를 만들지 않는다.
 */
export function splat(f: FlipFluid, fw: number, fh: number, rho: Float32Array, spd: Float32Array, tmp: Float32Array): void {
  rho.fill(0);
  spd.fill(0);
  const cx = fw / (f.nx * f.h);
  const cy = fh / (SPLASH * f.ny * f.h);
  for (let k = 0; k < f.count; k++) {
    const x = (f.pos[2 * k] as number) * cx - 0.5;
    const y = (f.pos[2 * k + 1] as number) * cy - 0.5;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = x - x0;
    const ty = y - y0;
    const s = Math.hypot(f.vel[2 * k] as number, f.vel[2 * k + 1] as number);
    for (let a = 0; a < 2; a++)
      for (let b = 0; b < 2; b++) {
        const xi = x0 + a;
        const yi = y0 + b;
        if (xi < 0 || yi < 0 || xi >= fw || yi >= fh) continue;
        const w = (a ? tx : 1 - tx) * (b ? ty : 1 - ty);
        const c = yi * fw + xi;
        rho[c] = rho[c]! + w;
        spd[c] = spd[c]! + w * s;
      }
  }
  // 3×3 흐림 두 번 → 입자 알갱이가 안 보이게 (속력도 같이)
  for (let pass = 0; pass < 4; pass++) {
    const f2 = pass % 2 ? spd : rho;
    tmp.set(f2);
    for (let y = 1; y < fh - 1; y++)
      for (let x = 1; x < fw - 1; x++) {
        const c = y * fw + x;
        f2[c] = (tmp[c]! * 4 + (tmp[c - 1]! + tmp[c + 1]! + tmp[c - fw]! + tmp[c + fw]!) * 2 + tmp[c - fw - 1]! + tmp[c - fw + 1]! + tmp[c + fw - 1]! + tmp[c + fw + 1]!) / 16;
      }
  }
}
