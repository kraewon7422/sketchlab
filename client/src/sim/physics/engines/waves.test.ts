import { describe, expect, it } from "vitest";
import { antinodes, brightAngle, dopplerObserver, dopplerSource, harmonic, harmonicLambda, machAngle, modeShape, nodes, Ripple, stringSpeed } from "./waves";

describe("정상파", () => {
  it("줄: v = √(T/μ), fₙ = n v / 2L", () => {
    const v = stringSpeed(100, 0.01);
    expect(v).toBeCloseTo(100, 10);
    expect(harmonic(1, v, 0.5, "string")).toBeCloseTo(100, 10);
    expect(harmonic(3, v, 0.5, "string")).toBeCloseTo(300, 10);
    expect(harmonicLambda(2, 0.5, "string")).toBeCloseTo(0.5, 10);
  });
  it("관: 열린 관 n v/2L, 한쪽 닫힌 관 (2n−1) v/4L", () => {
    expect(harmonic(1, 343, 0.5, "open")).toBeCloseTo(343, 10);
    expect(harmonic(1, 343, 0.5, "closed")).toBeCloseTo(171.5, 10);
    expect(harmonic(2, 343, 0.5, "closed")).toBeCloseTo(514.5, 10);
  });
  it("마디에서 변위가 0", () => {
    for (const ends of ["string", "open", "closed"] as const)
      for (const n of [1, 2, 4]) for (const x of nodes(n, 2, ends)) expect(Math.abs(modeShape(n, x, 2, ends))).toBeLessThan(1e-12);
    expect(nodes(3, 1, "string").length).toBe(4);
    for (const ends of ["string", "open", "closed"] as const) for (const n of [1, 3]) for (const x of antinodes(n, 2, ends)) expect(Math.abs(modeShape(n, x, 2, ends))).toBeCloseTo(1, 12);
  });
});

describe("도플러", () => {
  it("다가오는 음원은 높게, 멀어지는 음원은 낮게", () => {
    expect(dopplerSource(440, 34, 340, 1)).toBeCloseTo(440 / 0.9, 8);
    expect(dopplerSource(440, 34, 340, -1)).toBeCloseTo(440 / 1.1, 8);
    expect(dopplerSource(440, 34, 340, 0)).toBe(440);
    expect(dopplerObserver(440, 34, 340, 1)).toBeCloseTo(484, 8);
  });
  it("마하 원뿔 sin α = v / v_s", () => {
    expect(machAngle(680, 340)).toBeCloseTo(Math.PI / 6, 10);
    expect(Number.isNaN(machAngle(300, 340))).toBe(true);
  });
});

describe("물결통", () => {
  it("파원 하나: 파장이 설정값과 같다 (같은 위상 점 사이 거리)", () => {
    const r = new Ripple();
    r.resize(240, 240);
    const lam = 20;
    const src = [{ x: 0.5, y: 0.5, kind: "point" as const, phase: 0 }];
    for (let i = 0; i < 700; i++) r.step(src, lam);
    // 파원 오른쪽 줄에서 부호가 바뀌는 곳 사이 간격의 평균 ≈ λ/2
    const j = 120;
    const zs: number[] = [];
    for (let i = 135; i < 215; i++) {
      const a = r.u[j * 240 + i]!;
      const b = r.u[j * 240 + i + 1]!;
      if (a * b < 0) zs.push(i + a / (a - b));
    }
    expect(zs.length).toBeGreaterThan(4);
    const half = (zs[zs.length - 1]! - zs[0]!) / (zs.length - 1);
    // 격자 분산 때문에 조금 짧다 (c·Δt/Δx = 0.5에서 1~2 %)
    expect(Math.abs(2 * half - lam) / lam).toBeLessThan(0.04);
  });
  it("가장자리 흡수층: 파원을 끈 뒤 에너지가 거의 다 빠져나간다", () => {
    const r = new Ripple();
    r.resize(160, 120);
    const src = [{ x: 0.5, y: 0.5, kind: "point" as const, phase: 0 }];
    for (let i = 0; i < 200; i++) r.step(src, 16);
    const e0 = r.energy();
    for (let i = 0; i < 1200; i++) r.step([], 16);
    expect(r.energy()).toBeLessThan(e0 * 0.01);
  });
  it("벽은 파동을 막는다", () => {
    const r = new Ripple();
    r.resize(200, 120);
    r.setWalls([{ x1: 0.5, y1: 0, x2: 0.5, y2: 1 }], 1.5);
    const src = [{ x: 0.25, y: 0.5, kind: "point" as const, phase: 0 }];
    let right = 0;
    for (let i = 0; i < 600; i++) {
      r.step(src, 16);
      for (let j = 20; j < 100; j++) right = Math.max(right, Math.abs(r.u[j * 200 + 150]!));
    }
    expect(right).toBeLessThan(1e-6);
  });
  it("두 파원의 밝은 줄 sin θ = mλ/d", () => {
    expect(brightAngle(1, 1, 2)).toBeCloseTo(Math.PI / 6, 10);
    expect(Number.isNaN(brightAngle(3, 1, 2))).toBe(true);
  });
});
