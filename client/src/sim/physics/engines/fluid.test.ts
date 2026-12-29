import { describe, expect, it } from "vitest";
import { FlipFluid } from "./fluid";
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
});
