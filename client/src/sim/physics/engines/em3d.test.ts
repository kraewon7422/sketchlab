import { describe, expect, it } from "vitest";
import { MU0 } from "./b-kit";
import { b3, bLines3, boris3, e3, eLines3, ellipKE, HALF, loopBiotSavart, loopBrz, newLive3, step3, type World3 } from "./em3d";

const W = (items: World3["items"], B0: [number, number, number] = [0, 0, 0], E0: [number, number, number] = [0, 0, 0]): World3 => ({ items, B0, E0 });

describe("3D 전자기 — 장", () => {
  it("타원 적분 K(0)=E(0)=π/2, K(0.5)≈1.8541, E(0.5)≈1.3506", () => {
    const [k0, e0] = ellipKE(0);
    expect(k0).toBeCloseTo(Math.PI / 2, 12);
    expect(e0).toBeCloseTo(Math.PI / 2, 12);
    const [k, e] = ellipKE(0.5);
    expect(k).toBeCloseTo(1.854_074_677, 8);
    expect(e).toBeCloseTo(1.350_643_881, 8);
  });

  it("원형 고리 축 위 B = μ0 I R² / (2 (R²+z²)^{3/2})", () => {
    const R = 0.03;
    const I = 5;
    for (const z of [0, 0.01, 0.03, 0.08]) {
      const [br, bz] = loopBrz(R, I, 0, z);
      const exact = (MU0 * I * R * R) / (2 * Math.pow(R * R + z * z, 1.5));
      expect(br).toBe(0);
      expect(Math.abs(bz - exact) / exact).toBeLessThan(1e-9);
    }
    // 세계 좌표(축 = y, 중심 옮김)에서도
    const out = new Float64Array(3);
    b3(W([{ t: "loop", id: 1, x: 0.01, y: -0.02, z: 0.005, ax: "y", R, I }]), 0.01, 0.0, 0.005, out);
    const exact = (MU0 * I * R * R) / (2 * Math.pow(R * R + 0.02 * 0.02, 1.5));
    expect(out[1]! / exact).toBeCloseTo(1, 9);
    expect(Math.abs(out[0]!) + Math.abs(out[2]!)).toBeLessThan(1e-12);
  });

  it("축 밖에서도 타원 적분 식 = 비오–사바르 수치 적분", () => {
    const R = 0.03;
    for (const [x, y, z] of [
      [0.02, 0, 0.01],
      [0.05, 0.01, -0.02],
      [0.01, 0.015, 0.04],
    ] as const) {
      const rho = Math.hypot(x, y);
      const [br, bz] = loopBrz(R, 2, rho, z, 1e-9);
      const bs = loopBiotSavart(R, 2, x, y, z, 4000);
      expect(bs[2] / bz).toBeCloseTo(1, 5);
      expect((bs[0] * x + bs[1] * y) / rho / br).toBeCloseTo(1, 5);
    }
  });

  it("직선 도선 B = μ0 I / 2πr, 방향은 오른손", () => {
    const out = new Float64Array(3);
    b3(W([{ t: "wire", id: 1, x: 0, y: 0, z: 0, ax: "z", I: 10 }]), 0.02, 0, 0, out);
    expect(out[1]! / ((MU0 * 10) / (2 * Math.PI * 0.02))).toBeCloseTo(1, 10);
    expect(out[0]).toBeCloseTo(0, 15);
  });

  it("점전하 쿨롱 장 · 전위", () => {
    const out = new Float64Array(3);
    const v = e3(W([{ t: "q", id: 1, x: 0, y: 0, z: 0, q: 1 }]), 0, 0.05, 0, out, 0);
    expect(out[1]! / (8.9875517923e9 * 1e-9 / 0.0025)).toBeCloseTo(1, 6);
    expect(v / (8.9875517923e9 * 1e-9 / 0.05)).toBeCloseTo(1, 6);
  });
});

describe("3D 전자기 — 장선", () => {
  it("쌍극자: +에서 나온 선 대부분이 −에 닿는다", () => {
    const w = W([
      { t: "q", id: 1, x: -0.03, y: 0, z: 0, q: 2 },
      { t: "q", id: 2, x: 0.03, y: 0, z: 0, q: -2 },
    ]);
    const ls = eLines3(w);
    const ends = ls.filter((l) => Math.hypot(l.pts[3 * l.n - 3]! - 0.03, l.pts[3 * l.n - 2]!, l.pts[3 * l.n - 1]!) < 0.009).length;
    expect(ls.length).toBeGreaterThanOrEqual(12);
    expect(ends / ls.length).toBeGreaterThan(0.75);
  });

  it("직선 도선의 자기력선은 닫힌 원 (반지름 일정)", () => {
    const ls = bLines3(W([{ t: "wire", id: 1, x: 0, y: 0, z: 0, ax: "z", I: 10 }]));
    expect(ls.length).toBe(9);
    for (const l of ls) {
      expect(l.closed).toBe(true);
      const r0 = Math.hypot(l.pts[0]!, l.pts[1]!);
      for (let i = 0; i < l.n; i++) expect(Math.abs(Math.hypot(l.pts[3 * i]!, l.pts[3 * i + 1]!) - r0) / r0).toBeLessThan(0.005);
    }
  });

  it("원형 고리의 자기력선은 고리를 지나 닫힌다", () => {
    const ls = bLines3(W([{ t: "loop", id: 1, x: 0, y: 0, z: 0, ax: "y", R: 0.03, I: 20 }]));
    const closed = ls.filter((l) => l.closed).length;
    // 축 위 씨앗은 무한대로 가는 선 하나 (축 위는 곧은 선)
    expect(closed).toBeGreaterThanOrEqual(ls.length - 1);
  });

  it("솔레노이드·자석도 장선이 닫힌다", () => {
    const ls = bLines3(W([
      { t: "sol", id: 1, x: 0, y: 0, z: 0, ax: "x", R: 0.02, L: 0.08, n: 12, I: 5 },
      { t: "mag", id: 2, x: 0, y: 0.06, z: 0, ax: "x", s: 1 },
    ]));
    expect(ls.filter((l) => l.closed).length).toBeGreaterThanOrEqual(ls.length - 2);
  });
});

describe("3D 전자기 — 보리스 입자", () => {
  it("순수 B: 속력 보존, 반지름 mv/(qB)", () => {
    const q = 1.6e-19;
    const m = 9.1e-31;
    const B = 1e-3;
    const v = 1e6;
    const s = new Float64Array([0, 0, 0, v, 0, 0]);
    const om = (q * B) / m;
    const dt = 0.05 / om;
    let minY = 0;
    let maxY = 0;
    for (let i = 0; i < 2000; i++) {
      boris3(s, q / m, [0, 0, 0], [0, 0, B], dt);
      minY = Math.min(minY, s[1]!);
      maxY = Math.max(maxY, s[1]!);
    }
    expect(Math.hypot(s[3]!, s[4]!, s[5]!) / v).toBeCloseTo(1, 12);
    const r = (m * v) / (q * B);
    expect((maxY - minY) / 2 / r).toBeCloseTo(1, 3);
  });

  it("E×B 표류 속도 = E/B", () => {
    const qm = 1e6;
    const s = new Float64Array([0, 0, 0, 0, 0, 0]);
    const E = 100;
    const B = 0.5;
    const om = qm * B;
    const dt = 0.02 / om;
    const T = (2 * Math.PI) / om;
    const n = Math.round((10 * T) / dt);
    for (let i = 0; i < n; i++) boris3(s, qm, [0, E, 0], [0, 0, B], dt);
    // E×B = ŷ×ẑ = x̂ 방향
    expect(s[0]! / (n * dt) / (E / B)).toBeCloseTo(1, 2);
    expect(Math.abs(s[2]!)).toBeLessThan(1e-12);
  });

  it("step3: 균일 B 속 나선 — 축 방향 속도는 그대로, 벽 안에 머문다", () => {
    const w = W([{ t: "p", id: 1, x: 0, y: -0.05, z: 0, vx: 0.4, vy: 0.3, vz: 0, q: 1, m: 1 }], [0, 0.5, 0]);
    const live = newLive3(w);
    for (let i = 0; i < 60; i++) step3(w, live, 0.02);
    const s = live.ps.get(1)!.s;
    expect(s[4]).toBeCloseTo(0.3, 9);
    expect(Math.max(Math.abs(s[0]!), Math.abs(s[1]!), Math.abs(s[2]!))).toBeLessThanOrEqual(HALF);
    expect(Math.hypot(s[3]!, s[5]!)).toBeCloseTo(0.4, 9);
  });
});
