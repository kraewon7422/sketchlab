import { describe, expect, it } from "vitest";
import { borisStep, coilLinkage, contour, cyclotronPeriod, cyclotronRadius, eField, electricLines, loopFlux, wireB } from "./b-em";
import { KE, ME, MP, MU0, QE } from "./b-kit";

describe("점전하 전기장", () => {
  it("크기가 kq/r² 이고 1/r² 로 줄어든다", () => {
    const ch = new Float64Array([0, 0, 1e-9]);
    const o = new Float64Array(2);
    eField(ch, 1, 0.1, 0, o);
    expect(o[0]).toBeCloseTo((KE * 1e-9) / 0.01, 6);
    const e1 = Math.hypot(o[0]!, o[1]!);
    eField(ch, 1, 0, 0.2, o);
    const e2 = Math.hypot(o[0]!, o[1]!);
    expect(e1 / e2).toBeCloseTo(4, 9);
    expect(o[1]).toBeGreaterThan(0); // 양전하에서 밖으로
  });

  it("전위는 kq/r, 쌍극자 가운데는 0", () => {
    const o = new Float64Array(2);
    const v = eField(new Float64Array([0, 0, 2e-9]), 1, 0.5, 0, o);
    expect(v).toBeCloseTo((KE * 2e-9) / 0.5, 9);
    const d = new Float64Array([-0.1, 0, 1e-9, 0.1, 0, -1e-9]);
    expect(eField(d, 2, 0, 0.3, o)).toBeCloseTo(0, 9);
    expect(o[0]).toBeGreaterThan(0); // 쌍극자 수직 이등분선 위: +에서 −쪽(+x)
  });

  it("쌍극자 전기력선은 +에서 나와 −에 닿는다", () => {
    const ch = new Float64Array([100, 150, 1, 300, 150, -1]);
    const lines = electricLines(ch, 2, 8, 12, [0, 0, 400, 300], 3);
    expect(lines.length).toBeGreaterThanOrEqual(8);
    const ends = lines.filter((l) => Math.hypot(l.pts[2 * l.n - 2]! - 300, l.pts[2 * l.n - 1]! - 150) < 12).length;
    expect(ends).toBeGreaterThanOrEqual(6);
  });
});

describe("자기장", () => {
  it("직선 도선: B = μ0 I / 2πr, ⊙ 전류는 반시계", () => {
    const o = new Float64Array(2);
    wireB(10, 0.05, 0, o);
    expect(o[1]).toBeCloseTo((MU0 * 10) / (2 * Math.PI * 0.05), 12);
    expect(o[0]).toBeCloseTo(0, 15);
    wireB(10, 0, 0.05, o);
    expect(o[0]).toBeLessThan(0);
  });
});

describe("등전위선", () => {
  it("원뿔 높이의 등고선은 반지름이 맞는 원", () => {
    const n = 41;
    const g = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) g[j * n + i] = Math.hypot(i - 20, j - 20);
    const out = new Float32Array(4000);
    const m = contour(g, n, n, 10, out);
    expect(m).toBeGreaterThan(40);
    for (let k = 0; k < m; k++) expect(Math.hypot(out[4 * k]! - 20, out[4 * k + 1]! - 20)).toBeCloseTo(10, 0);
  });
});

describe("하전 입자 — 사이클로트론 운동", () => {
  it("반지름 r = mv/(qB), 주기 T = 2πm/(qB) (전자, 1 mT, 2×10⁶ m/s)", () => {
    const B = 1e-3;
    const v = 2e6;
    const q = -QE;
    const r = cyclotronRadius(ME, v, q, B);
    const T = cyclotronPeriod(ME, q, B);
    expect(r).toBeCloseTo((ME * v) / (QE * B), 12);
    expect(T).toBeCloseTo((2 * Math.PI * ME) / (QE * B), 18);
    // 수치 적분: 한 주기 돈 뒤 제자리, 지나는 동안 가장 먼 점까지 거리 = 2r
    const s = new Float64Array([0, 0, v, 0]);
    const steps = 4000;
    const dt = T / steps;
    let far = 0;
    for (let i = 0; i < steps; i++) {
      borisStep(s, q, ME, 0, 0, B, dt);
      far = Math.max(far, Math.hypot(s[0]!, s[1]!));
    }
    expect(far / (2 * r)).toBeCloseTo(1, 4);
    expect(Math.hypot(s[0]!, s[1]!) / r).toBeLessThan(2e-3);
    expect(Math.hypot(s[2]!, s[3]!)).toBeCloseTo(v, 3); // 자기력은 일을 안 한다
  });

  it("양성자(+)는 Bz > 0 에서 시계 방향, 전자(−)는 반시계", () => {
    const p = new Float64Array([0, 0, 1e6, 0]);
    borisStep(p, QE, MP, 0, 0, 0.2, 1e-10);
    expect(p[3]).toBeLessThan(0);
    const e = new Float64Array([0, 0, 1e6, 0]);
    borisStep(e, -QE, ME, 0, 0, 1e-3, 1e-12);
    expect(e[3]).toBeGreaterThan(0);
  });

  it("속도 선택기: v = E/B 인 입자는 곧게 간다", () => {
    const B = 0.2;
    const E = 2e5; // v = 1e6
    const s = new Float64Array([0, 0, E / B, 0]);
    // E는 −y, B는 −z (종이로 들어감)
    for (let i = 0; i < 2000; i++) borisStep(s, QE, MP, 0, -E, -B, 1e-11);
    expect(Math.abs(s[1]!)).toBeLessThan(1e-9);
    const slow = new Float64Array([0, 0, 0.5 * (E / B), 0]);
    for (let i = 0; i < 2000; i++) borisStep(slow, QE, MP, 0, -E, -B, 1e-11);
    expect(slow[1]).toBeLessThan(-1e-6); // 느리면 전기력이 이겨 아래로
  });
});

describe("패러데이 유도", () => {
  it("자속은 고리 가운데서 최대 μ0 m / 2a, 멀어지면 z⁻³ 으로", () => {
    expect(loopFlux(1, 0.05, 0)).toBeCloseTo((MU0 * 1) / (2 * 0.05), 12);
    const far = loopFlux(1, 0.05, 2) / loopFlux(1, 0.05, 4);
    expect(far).toBeCloseTo(8, 1);
  });

  it("dΛ/dx 는 수치 미분과 같고, 코일 가운데에서 0", () => {
    const o = new Float64Array(2);
    const a = new Float64Array(2);
    const b = new Float64Array(2);
    coilLinkage(1, 0.05, 0.08, 0, 0.12, 200, o);
    coilLinkage(1, 0.05, 0.08 + 1e-6, 0, 0.12, 200, a);
    coilLinkage(1, 0.05, 0.08 - 1e-6, 0, 0.12, 200, b);
    expect(o[1]! / ((a[0]! - b[0]!) / 2e-6)).toBeCloseTo(1, 4);
    coilLinkage(1, 0.05, 0, 0, 0.12, 200, o);
    expect(Math.abs(o[1]!)).toBeLessThan(1e-12);
  });
});
