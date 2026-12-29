/**
 * 연기·염료 유체 (2D 비압축 나비에-스토크스, Stam의 "안정 유체" 방식) — MAC 격자, 순수 계산.
 *   ∂u/∂t + (u·∇)u = −∇p/ρ + ν∇²u + f,   ∇·u = 0
 *   한 걸음: 힘(부력·손) → 점성 확산(암시적, 가우스-자이델) → 소용돌이 가두기 → 압력 투영 → 속도 이류(반-라그랑주) → 염료 이류
 *   풍동(바람 굴): 왼쪽에서 일정한 속도 U로 들어오고 오른쪽으로 빠진다 → 원기둥 뒤 카르만 소용돌이 길.
 *   칸 (i,j) 번호 = i·ny + j, 칸 i는 x∈[i·h,(i+1)·h], y는 위쪽. 둘레 한 칸은 벽(s=0) — 풍동이면 오른쪽은 열린다.
 */

export interface SmokeObstacle {
  x: number;
  y: number;
  /** 원이면 반지름, 상자면 감싸는 원 반지름 (잡기·화면 밖 검사용) */
  r: number;
  vx: number;
  vy: number;
  /** 모양 — 없으면 원 */
  kind?: "circle" | "box";
  /** 상자 반폭 · 반높이 (m) */
  w?: number;
  hh?: number;
  held?: boolean;
}

/** 점 (x,y)가 장애물 안(여유 pad 포함)에 있나 */
export function insideObstacle(o: SmokeObstacle, x: number, y: number, pad = 0): boolean {
  const dx = x - o.x;
  const dy = y - o.y;
  if (o.kind === "box") return Math.abs(dx) < (o.w ?? o.r) + pad && Math.abs(dy) < (o.hh ?? o.r) + pad;
  return dx * dx + dy * dy < (o.r + pad) * (o.r + pad);
}

/** 흐름을 가로지르는 크기 D (레이놀즈 수용) — 원은 지름, 상자는 높이 */
export function obstacleSize(o: SmokeObstacle): number {
  return o.kind === "box" ? 2 * (o.hh ?? o.r) : 2 * o.r;
}

export class SmokeFluid {
  readonly W: number;
  readonly H: number;
  readonly h: number;
  readonly nx: number;
  readonly ny: number;
  readonly n: number;
  u: Float32Array;
  v: Float32Array;
  nu: Float32Array;
  nv: Float32Array;
  p: Float32Array;
  s: Float32Array;
  /** 염료 세 빛깔 (흡수량 r·g·b, 0~1) */
  dr: Float32Array;
  dg: Float32Array;
  db: Float32Array;
  private t0: Float32Array;
  private t1: Float32Array;
  private t2: Float32Array;
  curl: Float32Array;
  // 설정
  /** 동점성 ν (m²/s) */
  nu0 = 0.0015;
  /** 소용돌이 가두기 세기 */
  vorticity = 0;
  /** 부력: 염료 농도 × 이 값만큼 위로 (음수면 가라앉는다) */
  buoyancy = 0;
  gravity = 0;
  iters = 20;
  overRelax = 1.9;
  /** 풍동 들어오는 속도 (0이면 닫힌 상자) */
  inflow = 0;
  /** 풍동 염료 줄 (들어오는 쪽 줄무늬) */
  streaks = true;
  /** 염료가 옅어지는 빠르기 (1/s) */
  fade = 0;
  obstacles: SmokeObstacle[] = [];

  constructor(W: number, H: number, cellsY: number) {
    this.W = W;
    this.H = H;
    this.h = H / cellsY;
    this.nx = Math.floor(W / this.h) + 2;
    this.ny = cellsY + 2;
    this.n = this.nx * this.ny;
    const n = this.n;
    this.u = new Float32Array(n);
    this.v = new Float32Array(n);
    this.nu = new Float32Array(n);
    this.nv = new Float32Array(n);
    this.p = new Float32Array(n);
    this.s = new Float32Array(n);
    this.dr = new Float32Array(n);
    this.dg = new Float32Array(n);
    this.db = new Float32Array(n);
    this.t0 = new Float32Array(n);
    this.t1 = new Float32Array(n);
    this.t2 = new Float32Array(n);
    this.curl = new Float32Array(n);
    this.setSolids();
  }

  setSolids(): void {
    const { nx, ny, s, u, v, h } = this;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        let sv = 1;
        if (i === 0 || j === 0 || j === ny - 1) sv = 0;
        if (i === nx - 1 && this.inflow === 0) sv = 0;
        s[i * ny + j] = sv;
      }
    for (const o of this.obstacles) {
      // 둘레 상자 안 칸만 본다
      const ex = o.kind === "box" ? (o.w ?? o.r) : o.r;
      const ey = o.kind === "box" ? (o.hh ?? o.r) : o.r;
      const i0 = Math.max(1, Math.floor((o.x - ex) / h) - 1);
      const i1 = Math.min(nx - 2, Math.ceil((o.x + ex) / h) + 1);
      const j0 = Math.max(1, Math.floor((o.y - ey) / h) - 1);
      const j1 = Math.min(ny - 2, Math.ceil((o.y + ey) / h) + 1);
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          if (!insideObstacle(o, (i + 0.5) * h, (j + 0.5) * h)) continue;
          const c = i * ny + j;
          s[c] = 0;
          u[c] = o.vx;
          u[c + ny] = o.vx;
          v[c] = o.vy;
          v[c + 1] = o.vy;
          this.dr[c] = this.dg[c] = this.db[c] = 0;
        }
    }
    if (this.inflow > 0) {
      for (let j = 0; j < ny; j++) {
        u[ny + j] = this.inflow;
        u[j] = this.inflow;
      }
    }
  }

  clear(): void {
    this.u.fill(0);
    this.v.fill(0);
    this.p.fill(0);
    this.dr.fill(0);
    this.dg.fill(0);
    this.db.fill(0);
  }

  step(dt: number): void {
    this.setSolids();
    this.forces(dt);
    if (this.nu0 > 0) this.diffuse(dt);
    if (this.vorticity > 0) this.confine(dt);
    this.project(dt);
    this.extrapolate();
    this.advectVel(dt);
    this.advectDye(dt);
    if (this.fade > 0) {
      const k = Math.exp(-this.fade * dt);
      for (let c = 0; c < this.n; c++) {
        this.dr[c] = this.dr[c]! * k;
        this.dg[c] = this.dg[c]! * k;
        this.db[c] = this.db[c]! * k;
      }
    }
    if (this.inflow > 0 && this.streaks) this.injectStreaks();
  }

  private forces(dt: number): void {
    const { nx, ny, v, s, dr, dg, db } = this;
    if (this.buoyancy === 0 && this.gravity === 0) return;
    for (let i = 1; i < nx; i++)
      for (let j = 1; j < ny - 1; j++) {
        const c = i * ny + j;
        if (s[c] === 0 || s[c - 1] === 0) continue;
        const dens = ((dr[c] as number) + (dg[c] as number) + (db[c] as number) + (dr[c - 1] as number) + (dg[c - 1] as number) + (db[c - 1] as number)) / 6;
        v[c] = v[c]! + dt * (this.buoyancy * dens - this.gravity * dens);
      }
  }

  /** 점성: (I − νΔt∇²)u* = u  — 가우스-자이델 몇 번 */
  private diffuse(dt: number): void {
    const { nx, ny, u, v, s } = this;
    const a = (this.nu0 * dt) / (this.h * this.h);
    if (a < 1e-7) return;
    this.t0.set(u);
    this.t1.set(v);
    const u0 = this.t0;
    const v0 = this.t1;
    for (let it = 0; it < 12; it++) {
      for (let i = 1; i < nx - 1; i++)
        for (let j = 1; j < ny - 1; j++) {
          const c = i * ny + j;
          if (s[c] !== 0 && s[c - ny] !== 0) u[c] = ((u0[c] as number) + a * ((u[c - ny] as number) + (u[c + ny] as number) + (u[c - 1] as number) + (u[c + 1] as number))) / (1 + 4 * a);
          if (s[c] !== 0 && s[c - 1] !== 0) v[c] = ((v0[c] as number) + a * ((v[c - ny] as number) + (v[c + ny] as number) + (v[c - 1] as number) + (v[c + 1] as number))) / (1 + 4 * a);
        }
    }
  }

  /** 소용돌이도 ω = ∂v/∂x − ∂u/∂y (칸 중심) */
  computeCurl(): void {
    const { nx, ny, u, v, h, curl } = this;
    curl.fill(0);
    for (let i = 1; i < nx - 1; i++)
      for (let j = 1; j < ny - 1; j++) {
        const c = i * ny + j;
        const vr = 0.5 * ((v[c + ny] as number) + (v[c + ny + 1] as number));
        const vl = 0.5 * ((v[c - ny] as number) + (v[c - ny + 1] as number));
        const ut = 0.5 * ((u[c + 1] as number) + (u[c + ny + 1] as number));
        const ub = 0.5 * ((u[c - 1] as number) + (u[c + ny - 1] as number));
        curl[c] = ((vr - vl) - (ut - ub)) / (2 * h);
      }
  }

  /** 소용돌이 가두기 (Fedkiw 2001) — 수치 점성으로 뭉개지는 작은 소용돌이를 되살린다 */
  private confine(dt: number): void {
    this.computeCurl();
    const { nx, ny, u, v, h, curl, s } = this;
    const eps = this.vorticity;
    for (let i = 2; i < nx - 2; i++)
      for (let j = 2; j < ny - 2; j++) {
        const c = i * ny + j;
        if (s[c] === 0) continue;
        const gx = (Math.abs(curl[c + ny] as number) - Math.abs(curl[c - ny] as number)) / (2 * h);
        const gy = (Math.abs(curl[c + 1] as number) - Math.abs(curl[c - 1] as number)) / (2 * h);
        const L = Math.hypot(gx, gy) + 1e-6;
        const w = curl[c] as number;
        const fx = eps * h * (gy / L) * w;
        const fy = -eps * h * (gx / L) * w;
        u[c] = u[c]! + 0.5 * fx * dt;
        u[c + ny] = u[c + ny]! + 0.5 * fx * dt;
        v[c] = v[c]! + 0.5 * fy * dt;
        v[c + 1] = v[c + 1]! + 0.5 * fy * dt;
      }
  }

  /** 압력 투영 — ∇·u = 0 (빨강-검정 순서 없이 가우스-자이델 + 과완화). 벽에 안 닿은 칸은 빠른 길로 */
  project(dt: number): void {
    const { nx, ny, u, v, s, p } = this;
    p.fill(0);
    const cp = (1000 * this.h) / dt;
    const or = this.overRelax;
    for (let it = 0; it < this.iters; it++) {
      for (let i = 1; i < nx - 1; i++) {
        const row = i * ny;
        for (let j = 1; j < ny - 1; j++) {
          const c = row + j;
          if (s[c] === 0) continue;
          const sx0 = s[c - ny]!;
          const sx1 = s[c + ny]!;
          const sy0 = s[c - 1]!;
          const sy1 = s[c + 1]!;
          const st = sx0 + sx1 + sy0 + sy1;
          if (st === 0) continue;
          const pp = (-(u[c + ny]! - u[c]! + v[c + 1]! - v[c]!) / st) * or;
          p[c] = p[c]! + cp * pp;
          if (st === 4) {
            u[c] = u[c]! - pp;
            u[c + ny] = u[c + ny]! + pp;
            v[c] = v[c]! - pp;
            v[c + 1] = v[c + 1]! + pp;
          } else {
            u[c] = u[c]! - sx0 * pp;
            u[c + ny] = u[c + ny]! + sx1 * pp;
            v[c] = v[c]! - sy0 * pp;
            v[c + 1] = v[c + 1]! + sy1 * pp;
          }
        }
      }
    }
  }

  maxDivergence(): number {
    const { nx, ny, u, v, s } = this;
    let m = 0;
    for (let i = 1; i < nx - 1; i++)
      for (let j = 1; j < ny - 1; j++) {
        const c = i * ny + j;
        if (s[c] === 0) continue;
        m = Math.max(m, Math.abs((u[c + ny] as number) - (u[c] as number) + (v[c + 1] as number) - (v[c] as number)));
      }
    return m;
  }

  private extrapolate(): void {
    const { nx, ny, u, v } = this;
    for (let i = 0; i < nx; i++) {
      u[i * ny] = u[i * ny + 1] as number;
      u[i * ny + ny - 1] = u[i * ny + ny - 2] as number;
    }
    for (let j = 0; j < ny; j++) {
      v[j] = v[ny + j] as number;
      v[(nx - 1) * ny + j] = v[(nx - 2) * ny + j] as number;
    }
  }

  /** 마당 표본 — 0:u, 1:v, 2:칸 중심 값 f */
  sample(x: number, y: number, field: 0 | 1 | 2, f?: Float32Array): number {
    const { nx, ny, h } = this;
    const h1 = 1 / h;
    const h2 = 0.5 * h;
    x = Math.max(Math.min(x, nx * h), h);
    y = Math.max(Math.min(y, ny * h), h);
    let dx = 0;
    let dy = 0;
    let arr: Float32Array;
    if (field === 0) {
      arr = this.u;
      dy = h2;
    } else if (field === 1) {
      arr = this.v;
      dx = h2;
    } else {
      arr = f ?? this.dr;
      dx = h2;
      dy = h2;
    }
    const x0 = Math.min(Math.floor((x - dx) * h1), nx - 1);
    const tx = (x - dx - x0 * h) * h1;
    const x1 = Math.min(x0 + 1, nx - 1);
    const y0 = Math.min(Math.floor((y - dy) * h1), ny - 1);
    const ty = (y - dy - y0 * h) * h1;
    const y1 = Math.min(y0 + 1, ny - 1);
    const sx = 1 - tx;
    const sy = 1 - ty;
    return sx * sy * (arr[x0 * ny + y0] as number) + tx * sy * (arr[x1 * ny + y0] as number) + tx * ty * (arr[x1 * ny + y1] as number) + sx * ty * (arr[x0 * ny + y1] as number);
  }

  private avgU(i: number, j: number): number {
    const { ny, u } = this;
    const c = i * ny + j;
    return ((u[c - 1] as number) + (u[c] as number) + (u[c + ny - 1] as number) + (u[c + ny] as number)) * 0.25;
  }

  private avgV(i: number, j: number): number {
    const { ny, v } = this;
    const c = i * ny + j;
    return ((v[c - ny] as number) + (v[c] as number) + (v[c - ny + 1] as number) + (v[c + 1] as number)) * 0.25;
  }

  private advectVel(dt: number): void {
    const { nx, ny, h, u, v, s, nu, nv } = this;
    nu.set(u);
    nv.set(v);
    const h2 = 0.5 * h;
    for (let i = 1; i < nx; i++)
      for (let j = 1; j < ny; j++) {
        const c = i * ny + j;
        if (s[c] !== 0 && s[c - ny] !== 0 && j < ny - 1) {
          let x = i * h;
          let y = j * h + h2;
          const uu = u[c] as number;
          const vv = this.avgV(i, j);
          x -= dt * uu;
          y -= dt * vv;
          nu[c] = this.sample(x, y, 0);
        }
        if (s[c] !== 0 && s[c - 1] !== 0 && i < nx - 1) {
          let x = i * h + h2;
          let y = j * h;
          const uu = this.avgU(i, j);
          const vv = v[c] as number;
          x -= dt * uu;
          y -= dt * vv;
          nv[c] = this.sample(x, y, 1);
        }
      }
    u.set(nu);
    v.set(nv);
  }

  private advectDye(dt: number): void {
    const { nx, ny, h, u, v, s, dr, dg, db, t0, t1, t2 } = this;
    t0.set(dr);
    t1.set(dg);
    t2.set(db);
    const h2 = 0.5 * h;
    for (let i = 1; i < nx - 1; i++)
      for (let j = 1; j < ny - 1; j++) {
        const c = i * ny + j;
        if (s[c] === 0) continue;
        const uu = ((u[c] as number) + (u[c + ny] as number)) * 0.5;
        const vv = ((v[c] as number) + (v[c + 1] as number)) * 0.5;
        const x = i * h + h2 - dt * uu;
        const y = j * h + h2 - dt * vv;
        dr[c] = this.sample(x, y, 2, t0);
        dg[c] = this.sample(x, y, 2, t1);
        db[c] = this.sample(x, y, 2, t2);
      }
  }

  /** 풍동 입구의 염료 줄무늬 — 가는 줄 여러 개, 가운데 줄만 주황 */
  private injectStreaks(): void {
    const { ny, dr, dg, db } = this;
    const gap = Math.max(4, Math.round(ny / 12));
    const mid = Math.round(ny / 2);
    for (let j = 1; j < ny - 1; j++) {
      const k = ny + j;
      const d = (j - mid) % gap;
      if (j === mid || j === mid + 1) [dr[k], dg[k], db[k]] = [0.1, 0.55, 0.85];
      else if (d === 0) [dr[k], dg[k], db[k]] = [0.7, 0.4, 0.06];
    }
  }

  /**
   * 레일리-테일러 불안정: 위 절반에 무거운(염료 든) 유체, 아래는 가벼운 유체.
   * 경계면을 살짝 물결 지게 (진폭 amp m, 파장 W/5 + 작은 둘째 모드) — 중력이 물결을 키워 버섯 모양 손가락이 된다.
   * 선형 성장률 σ = √(A·g·k) (A = 아트우드 수).
   */
  rayleighTaylor(col: [number, number, number], amp = 0.012): void {
    const { nx, ny, h } = this;
    this.clear();
    const H = (ny - 2) * h;
    const W = (nx - 2) * h;
    const k1 = (2 * Math.PI) / (W / 5);
    const k2 = (2 * Math.PI) / (W / 3);
    for (let i = 1; i < nx - 1; i++) {
      const x = (i + 0.5) * h;
      const y0 = h + H / 2 + amp * Math.cos(k1 * x) + 0.4 * amp * Math.sin(k2 * x + 0.7);
      for (let j = 1; j < ny - 1; j++) {
        const c = i * ny + j;
        // 경계 칸은 걸친 만큼만 (계단 모양을 줄인다)
        const t = Math.max(0, Math.min(1, ((j + 1) * h - y0) / h));
        this.dr[c] = col[0] * t;
        this.dg[c] = col[1] * t;
        this.db[c] = col[2] * t;
      }
    }
  }

  /** 염료 무게중심 높이 (m) — 무거운 염료가 가라앉는지 볼 때 */
  dyeCenterY(): number {
    const { nx, ny, h, dr, dg, db } = this;
    let m = 0;
    let my = 0;
    for (let i = 1; i < nx - 1; i++)
      for (let j = 1; j < ny - 1; j++) {
        const c = i * ny + j;
        const d = (dr[c] as number) + (dg[c] as number) + (db[c] as number);
        m += d;
        my += d * (j + 0.5) * h;
      }
    return m > 0 ? my / m : 0;
  }

  /** 손으로 염료 + 힘 넣기 (x,y 미터) */
  inject(x: number, y: number, vx: number, vy: number, R: number, col: [number, number, number], amount: number): void {
    const { nx, ny, h, u, v, s, dr, dg, db } = this;
    const i0 = Math.max(1, Math.floor((x - R) / h));
    const i1 = Math.min(nx - 2, Math.ceil((x + R) / h) + 1);
    const j0 = Math.max(1, Math.floor((y - R) / h));
    const j1 = Math.min(ny - 2, Math.ceil((y + R) / h) + 1);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const dx = (i + 0.5) * h - x;
        const dy = (j + 0.5) * h - y;
        const d2 = dx * dx + dy * dy;
        if (d2 > R * R) continue;
        const c = i * ny + j;
        if (s[c] === 0) continue;
        const w = Math.exp((-3 * d2) / (R * R));
        u[c] = u[c]! + (vx - (u[c] as number)) * w * 0.6;
        v[c] = v[c]! + (vy - (v[c] as number)) * w * 0.6;
        dr[c] = Math.min(1, (dr[c] as number) + col[0] * amount * w);
        dg[c] = Math.min(1, (dg[c] as number) + col[1] * amount * w);
        db[c] = Math.min(1, (db[c] as number) + col[2] * amount * w);
      }
  }
}
