import { describe, expect, it } from "vitest";
import { FlipFluid, type Obstacle } from "./fluid";
import { SmokeFluid } from "./smoke";

describe("FLIP 물", () => {
  const dam = () => {
    const f = new FlipFluid(2, 1, 40, 6000);
    f.fillRect(f.h, f.h, 0.8, 0.7);
    return f;
  };

  it("입자 수가 그대로이고, 모두 수조 안에 있다", { timeout: 30000 }, () => {
    const f = dam();
    const n0 = f.count;
    expect(n0).toBeGreaterThan(1500);
    for (let i = 0; i < 180; i++) f.step(1 / 60);
    expect(f.count).toBe(n0);
    for (let k = 0; k < f.count; k++) {
      const x = f.pos[2 * k]!;
      const y = f.pos[2 * k + 1]!;
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(f.h);
      expect(x).toBeLessThanOrEqual(f.W);
      expect(y).toBeGreaterThanOrEqual(f.h);
    }
  });

  it("댐 붕괴: 물이 오른쪽으로 퍼진다", () => {
    const f = dam();
    let x0 = 0;
    for (let k = 0; k < f.count; k++) x0 += f.pos[2 * k]!;
    for (let i = 0; i < 60; i++) f.step(1 / 60);
    let x1 = 0;
    for (let k = 0; k < f.count; k++) x1 += f.pos[2 * k]!;
    expect(x1 / f.count).toBeGreaterThan(x0 / f.count + 0.1);
  });

  it("압력 투영이 발산을 거의 없앤다", () => {
    const f = dam();
    for (let i = 0; i < 30; i++) f.step(1 / 60);
    // 마구 흔든 속도장을 만들어 투영해 본다 (밀도 보정 없이)
    for (let c = 0; c < f.n; c++) {
      f.u[c] = Math.sin(c * 0.37) * 2;
      f.v[c] = Math.cos(c * 0.91) * 2;
    }
    // 고체 면은 0
    for (let i = 0; i < f.nx; i++)
      for (let j = 0; j < f.ny; j++) {
        const c = i * f.ny + j;
        if (f.s[c] === 0 || (i > 0 && f.s[c - f.ny] === 0)) f.u[c] = 0;
        if (f.s[c] === 0 || (j > 0 && f.s[c - 1] === 0)) f.v[c] = 0;
      }
    const before = f.maxDivergence();
    f.pressureIters = 300;
    f.solve(1 / 60, false);
    const after = f.maxDivergence();
    expect(before).toBeGreaterThan(1);
    expect(after).toBeLessThan(before * 0.02);
  });

  it("점성: 꿀·용암은 물보다 빨리 잦아들고 느리게 퍼지며, 큰 점성에도 터지지 않는다", { timeout: 30000 }, () => {
    const run = (nu: number) => {
      const f = new FlipFluid(0.6, 0.3, 30, 6000);
      f.viscosity = nu;
      f.fillRect(f.h, f.h, 0.2, 0.24);
      let x15 = 0;
      for (let i = 0; i < 60; i++) {
        f.step(1 / 60);
        if (i === 14) for (let k = 0; k < f.count; k++) x15 = Math.max(x15, f.pos[2 * k]!);
      }
      let ke = 0;
      let vmax = 0;
      for (let k = 0; k < f.count; k++) {
        const v2 = f.vel[2 * k]! ** 2 + f.vel[2 * k + 1]! ** 2;
        ke += v2;
        vmax = Math.max(vmax, Math.sqrt(v2));
      }
      return { x15, ke: ke / f.count, vmax };
    };
    const water = run(1e-6);
    const honey = run(0.007);
    const lava = run(0.37);
    expect(honey.ke).toBeLessThan(water.ke / 3);
    expect(lava.x15).toBeLessThan(water.x15 - 0.05);
    expect(Number.isFinite(lava.vmax) && lava.vmax < 3).toBe(true);
  });

  it("점성 풀기는 고르게 흐르는 속도장을 그대로 둔다 (상수장은 라플라시안 0)", () => {
    const f = new FlipFluid(1, 0.5, 20, 4000);
    f.fillRect(f.h, f.h, 1 - f.h, 0.5 - f.h);
    f.step(1 / 60);
    for (let c = 0; c < f.n; c++) f.u[c] = 0;
    const mid = Math.floor(f.nx / 2) * f.ny + Math.floor(f.ny / 3);
    f.u[mid] = 1;
    f.viscous(5);
    // 튀어나온 값이 이웃으로 퍼져 작아진다
    expect(f.u[mid]!).toBeLessThan(0.5);
    expect(f.u[mid + f.ny]!).toBeGreaterThan(0);
  });
});

describe("연기 (안정 유체)", () => {
  it("투영 뒤 발산이 작다", () => {
    const s = new SmokeFluid(1.6, 1, 50);
    for (let c = 0; c < s.n; c++) {
      s.u[c] = Math.sin(c * 0.37);
      s.v[c] = Math.cos(c * 0.53);
    }
    s.setSolids();
    for (let i = 0; i < s.nx; i++)
      for (let j = 0; j < s.ny; j++) {
        const c = i * s.ny + j;
        if (s.s[c] === 0 || (i > 0 && s.s[c - s.ny] === 0)) s.u[c] = 0;
        if (s.s[c] === 0 || (j > 0 && s.s[c - 1] === 0)) s.v[c] = 0;
      }
    const before = s.maxDivergence();
    s.iters = 400;
    s.project(1 / 60);
    expect(s.maxDivergence()).toBeLessThan(before * 0.01);
  });

  it("풍동 + 원기둥: 뒤쪽에 소용돌이가 생긴다 (안정, NaN 없음)", { timeout: 30000 }, () => {
    const s = new SmokeFluid(2.4, 1, 40);
    s.inflow = 1;
    s.nu0 = 0.001;
    s.obstacles.push({ x: 0.5, y: 0.5, r: 0.08, vx: 0, vy: 0 });
    for (let i = 0; i < 240; i++) s.step(1 / 60);
    s.computeCurl();
    let maxW = 0;
    let finite = true;
    for (let c = 0; c < s.n; c++) {
      finite &&= Number.isFinite(s.u[c]!);
      maxW = Math.max(maxW, Math.abs(s.curl[c]!));
    }
    expect(finite).toBe(true);
    expect(maxW).toBeGreaterThan(1);
  });

  it("상자 장애물: 칸이 고체가 되고, 흐름이 둘레로 돌아간다 (안은 장애물 속도, 투영 뒤 발산 작음)", () => {
    const s = new SmokeFluid(2, 1, 40);
    s.inflow = 1;
    s.obstacles.push({ kind: "box", x: 0.6, y: 0.5, w: 0.06, hh: 0.12, r: Math.hypot(0.06, 0.12), vx: 0, vy: 0 });
    for (let i = 0; i < 90; i++) s.step(1 / 60);
    const cell = (x: number, y: number) => Math.floor(x / s.h) * s.ny + Math.floor(y / s.h);
    const mid = cell(0.6, 0.5);
    expect(s.s[mid]).toBe(0);
    expect(s.s[cell(0.6, 0.5 + 0.1)]).toBe(0);
    expect(s.s[cell(0.6, 0.5 + 0.18)]).toBe(1);
    expect(s.s[cell(0.6 + 0.1, 0.5)]).toBe(1);
    // 장애물 안 속도 = 장애물 속도 (0)
    expect(Math.abs(s.u[mid]!)).toBeLessThan(1e-6);
    expect(Math.abs(s.v[mid]!)).toBeLessThan(1e-6);
    // 바로 앞은 느려지고, 위아래로 비켜 가는 흐름은 빨라진다
    const front = s.sample(0.6 - 0.09, 0.5, 0);
    const side = s.sample(0.6, 0.5 + 0.17, 0);
    expect(front).toBeLessThan(0.5);
    expect(side).toBeGreaterThan(1);
    s.setSolids();
    s.iters = 300;
    s.project(1 / 60);
    // 칸 하나의 순 유량 (m/s 단위) — 들어오는 속도 1 m/s에 비해 아주 작다
    expect(s.maxDivergence()).toBeLessThan(5e-3);
  });

  it("움직이는 상자는 안쪽 면 속도를 자기 속도로 맞춘다", () => {
    const s = new SmokeFluid(2, 1, 40);
    s.obstacles.push({ kind: "box", x: 1, y: 0.5, w: 0.1, hh: 0.1, r: 0.15, vx: 0.4, vy: -0.2 });
    s.setSolids();
    const c = Math.floor(1 / s.h) * s.ny + Math.floor(0.5 / s.h);
    expect(s.u[c]).toBeCloseTo(0.4, 6);
    expect(s.v[c]).toBeCloseTo(-0.2, 6);
  });

  it("레일리-테일러: 무거운 염료가 위에 있으면 무게중심이 내려간다", { timeout: 30000 }, () => {
    const s = new SmokeFluid(2, 1, 40);
    s.gravity = 4;
    s.rayleighTaylor([0.8, 0.42, 0.06]);
    const y0 = s.dyeCenterY();
    expect(y0).toBeGreaterThan(0.6);
    for (let i = 0; i < 180; i++) s.step(1 / 60);
    const y1 = s.dyeCenterY();
    expect(y1).toBeLessThan(y0 - 0.04);
    // 중력이 없으면 (거의) 그대로
    const q = new SmokeFluid(2, 1, 40);
    q.rayleighTaylor([0.8, 0.42, 0.06]);
    for (let i = 0; i < 180; i++) q.step(1 / 60);
    expect(Math.abs(q.dyeCenterY() - y0)).toBeLessThan(0.01);
  });
});

describe("뜨고 가라앉는 공 (2D FLIP, 양방향 결합)", () => {
  /** 0.6 × 0.4 m 수조, 물 깊이 0.2 m — 공을 0.3 m 높이에서 떨어뜨리고 t 초 */
  const drop = (rho: number, t: number, watch?: (o: Obstacle, f: FlipFluid, s: number) => void) => {
    const f = new FlipFluid(0.6, 0.4, 60, 12000);
    f.fillRect(f.h, f.h, 0.6 - f.h, 0.2);
    for (let i = 0; i < 30; i++) f.step(1 / 60);
    const o: Obstacle = { x: 0.3, y: 0.3, r: 0.03, vx: 0, vy: 0, rho };
    f.obstacles.push(o);
    for (let s = 0; s < t * 60; s++) {
      const n = Math.min(4, Math.max(1, Math.ceil(f.stats().maxSpeed / 60 / (0.9 * f.h))));
      for (let k = 0; k < n; k++) f.step(1 / 60 / n);
      watch?.(o, f, s);
    }
    return { f, o };
  };
  /** 공에서 먼 곳의 수면 */
  const level = (f: FlipFluid, x: number) => {
    const ys: number[] = [];
    for (let k = 0; k < f.count; k++) if (Math.abs(f.pos[2 * k]! - x) > 0.1) ys.push(f.pos[2 * k + 1]!);
    ys.sort((a, b) => a - b);
    return ys[Math.floor(ys.length * 0.97)]! + f.r;
  };
  /** 원이 깊이 c 만큼 잠긴 넓이 비율 (활꼴 넓이) */
  const segFrac = (r: number, c0: number) => {
    const c = Math.max(0, Math.min(2 * r, c0));
    const d = r - c;
    return (r * r * Math.acos(d / r) - d * Math.sqrt(Math.max(0, r * r - d * d))) / (Math.PI * r * r);
  };

  it("가벼운 공(ρ=600, 920)은 ρ_공/ρ_물 만큼 잠겨 뜨고, 위아래로 계속 흔들리지 않는다", { timeout: 60000 }, () => {
    for (const rho of [600, 920]) {
      const ys: number[] = [];
      const { f, o } = drop(rho, 5, (b, _f, s) => s >= 240 && ys.push(b.y));
      const frac = segFrac(o.r, level(f, o.x) - (o.y - o.r));
      expect(Math.abs(frac - rho / f.rho)).toBeLessThan(0.12);
      expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.012);
    }
  });

  it("무거운 공(ρ=2500)은 바닥까지 가라앉고, 지나간 자리는 물이 다시 채운다 (빈 구멍 없음)", { timeout: 60000 }, () => {
    const { f, o } = drop(2500, 2);
    expect(o.y).toBeLessThan(o.r + f.h * 1.5);
    // 공 위 (공 꼭대기 ~ 2r 위) 띠의 입자 밀도가 먼 곳과 비슷하다
    const band = (x0: number, x1: number, y0: number, y1: number) => {
      let c = 0;
      for (let k = 0; k < f.count; k++) {
        const x = f.pos[2 * k]!;
        const y = f.pos[2 * k + 1]!;
        if (x > x0 && x < x1 && y > y0 && y < y1) c++;
      }
      return c / ((x1 - x0) * (y1 - y0));
    };
    const above = band(o.x - o.r, o.x + o.r, o.y + o.r + f.h, o.y + 3 * o.r);
    const far = band(0.05, 0.15, o.y + o.r + f.h, o.y + 3 * o.r);
    expect(above).toBeGreaterThan(0.6 * far);
  });

  it("가만둔 물이 저절로 튀지 않는다 (밀도 보정이 속도에 쌓이지 않음)", { timeout: 60000 }, () => {
    const f = new FlipFluid(0.6, 0.4, 60, 12000);
    f.fillRect(f.h, f.h, 0.6 - f.h, 0.2);
    let worst = 0;
    for (let s = 0; s < 360; s++) {
      const n = Math.min(4, Math.max(1, Math.ceil(f.stats().maxSpeed / 60 / (0.9 * f.h))));
      for (let k = 0; k < n; k++) f.step(1 / 60 / n);
      if (s > 60) worst = Math.max(worst, Math.sqrt((2 * f.stats().ke) / f.count));
    }
    expect(worst).toBeLessThan(0.2);
  });
});
