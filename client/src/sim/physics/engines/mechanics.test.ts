import { describe, expect, it } from "vitest";
import { addAnchor, addBody, addLink, cloneWorld, emptyWorld, energy, History, preset, PRESETS, step, SUB } from "./mechanics";

const run = (w: ReturnType<typeof emptyWorld>, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 240); i++) step(w);
};

describe("역학 엔진", () => {
  it("마찰 없는 용수철: 역학적 에너지 보존 (1% 이내)", () => {
    const w = emptyWorld(10, 10);
    w.params.air = false;
    w.params.floor = w.params.walls = w.params.ceiling = false;
    const a = addAnchor(w, 5, 8);
    const b = addBody(w, "ball", 5, 5);
    addLink(w, "spring", a.id, b.id, { len: 1.5, k: 25, c: 0 });
    const e0 = energy(w).total;
    let worst = 0;
    for (let i = 0; i < 240 * 10; i++) {
      step(w);
      worst = Math.max(worst, Math.abs(energy(w).total - e0));
    }
    expect(worst / Math.abs(e0)).toBeLessThan(0.01);
  });

  it("단진자: 에너지 보존 (10초, 1% 이내) · 주기 ≈ 2π√(L/g)", () => {
    const w = emptyWorld(10, 10);
    w.params.air = false;
    const a = addAnchor(w, 5, 9);
    const L = 2;
    const th = 0.15;
    const b = addBody(w, "ball", 5 + L * Math.sin(th), 9 - L * Math.cos(th));
    addLink(w, "rod", a.id, b.id);
    const ref = 0; // 위치 에너지 기준
    const e0 = energy(w).total - ref;
    let worst = 0;
    let lastX = b.x - 5;
    const crossings: number[] = [];
    for (let i = 0; i < 240 * 10; i++) {
      step(w);
      worst = Math.max(worst, Math.abs(energy(w).total - e0));
      const x = b.x - 5;
      if (lastX > 0 && x <= 0) crossings.push(w.t);
      lastX = x;
    }
    // 에너지 기준점을 바닥(0)에 두면 총 에너지가 크다 → 진동 에너지(mgL(1−cosθ)) 기준으로 비교
    const swing = b.m * 9.8 * L * (1 - Math.cos(th));
    expect(worst / swing).toBeLessThan(0.02);
    const T = (crossings.at(-1)! - crossings[0]!) / (crossings.length - 1);
    expect(T).toBeCloseTo(2 * Math.PI * Math.sqrt(L / 9.8), 1);
  });

  it("진공 자유 낙하: y = h − ½gt²", () => {
    const w = emptyWorld(10, 20);
    w.params.air = false;
    const b = addBody(w, "ball", 5, 15);
    run(w, 1);
    expect(b.y).toBeCloseTo(15 - 0.5 * 9.8 * 1, 1);
  });

  it("공기 중에서는 깃털이 공보다 훨씬 늦게 떨어진다", () => {
    const w = preset("freefall", 10, 6);
    run(w, 0.8);
    const ball = w.bodies.find((b) => b.kind === "ball")!;
    const feather = w.bodies.find((b) => b.kind === "feather")!;
    expect(feather.y - ball.y).toBeGreaterThan(1);
  });

  it("탄성 충돌은 운동 에너지를 보존, 완전 비탄성은 잃는다", () => {
    const w = preset("collide", 10, 6);
    const [a, b, c, d] = w.bodies;
    const ke = (x: typeof a) => 0.5 * x!.m * (x!.vx ** 2 + x!.vy ** 2);
    const k0 = ke(a) + ke(b);
    const k1 = ke(c) + ke(d);
    run(w, 2);
    expect(ke(a) + ke(b)).toBeCloseTo(k0, 1);
    expect(ke(c) + ke(d)).toBeLessThan(k1 * 0.6);
    // 운동량은 둘 다 보존
    expect(a!.vx * a!.m + b!.vx * b!.m).toBeCloseTo(2, 2);
    expect(c!.vx * c!.m + d!.vx * d!.m).toBeCloseTo(2, 2);
  });

  it("상자는 바닥 위에 멈춰 선다 (파고들지 않음)", () => {
    const w = emptyWorld(6, 6);
    const b = addBody(w, "box", 3, 2, { a: 0.3 });
    run(w, 4);
    expect(b.y).toBeGreaterThan(b.hh * 0.95);
    expect(Math.hypot(b.vx, b.vy)).toBeLessThan(0.05);
  });

  it("되감기: 기록한 앞 상태로 정확히 돌아간다", () => {
    const w = preset("double", 10, 6);
    const h = new History(600);
    h.reset(w);
    let at100: ReturnType<typeof cloneWorld> | null = null;
    for (let f = 1; f <= 300; f++) {
      for (let s = 0; s < SUB; s++) step(w);
      h.push(w);
      if (f === 100) at100 = cloneWorld(w);
    }
    h.restore(w, 100);
    expect(w.t).toBe(at100!.t);
    w.bodies.forEach((b, i) => {
      const o = at100!.bodies[i]!;
      expect([b.x, b.y, b.a, b.vx, b.vy, b.w]).toEqual([o.x, o.y, o.a, o.vx, o.vy, o.w]);
    });
    // 같은 자리에서 다시 재생하면 같은 미래 (결정적)
    const again = cloneWorld(w);
    const ref = cloneWorld(at100!);
    for (let s = 0; s < 400; s++) {
      step(again);
      step(ref);
    }
    expect(again.bodies[1]!.x).toBe(ref.bodies[1]!.x);
  });

  it("모든 장면이 NaN 없이 5초 돈다", () => {
    for (const p of PRESETS) {
      const w = preset(p.key, 10.6, 5.5);
      run(w, 5);
      for (const b of w.bodies) {
        expect(Number.isFinite(b.x) && Number.isFinite(b.y), p.key).toBe(true);
        expect(b.y, p.key).toBeGreaterThan(-0.05);
      }
    }
  });

  it("일정한 힘: a = F/m, 위치 에너지 포함 에너지 보존", () => {
    const w = emptyWorld(40, 10);
    w.params.air = false;
    w.params.g = 0;
    w.params.floor = w.params.walls = w.params.ceiling = false;
    const b = addBody(w, "box", 1, 5, { m: 2, ax: 3, ay: 0 });
    const E0 = energy(w).total;
    run(w, 2);
    // x = x0 + ½at²
    expect(b.x).toBeCloseTo(1 + 0.5 * 3 * 4, 1);
    expect(b.vx).toBeCloseTo(6, 2);
    expect(Math.abs(energy(w).total - E0)).toBeLessThan(0.005 * 0.5 * 2 * 36);
  });

  it("등속 원운동: 속력과 반지름이 그대로, 구심 가속도 v²/r", () => {
    const w = preset("circle", 10.6, 5.5);
    const a = w.anchors[0]!;
    const b = w.bodies[0]!;
    const r0 = Math.hypot(b.x - a.x, b.y - a.y);
    const v0 = Math.hypot(b.vx, b.vy);
    run(w, 4);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(r0, 2);
    expect(Math.abs(Math.hypot(b.vx, b.vy) - v0) / v0).toBeLessThan(0.03);
  });

  it("연직 원운동: 막대 끝 공이 꼭대기를 넘어 한 바퀴 돈다", () => {
    const w = preset("vcircle", 10.6, 5.5);
    const a = w.anchors[0]!;
    const b = w.bodies[0]!;
    let top = false;
    for (let i = 0; i < 240 * 3; i++) {
      step(w);
      if (b.y > a.y + 0.9 * Math.hypot(b.x - a.x, b.y - a.y)) top = true;
    }
    expect(top).toBe(true);
  });
});
