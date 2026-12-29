import { describe, expect, it } from "vitest";
import { bField, borisStep, coilLinkage, contour, cyclotronPeriod, cyclotronRadius, eField, electricLines, loopFlux, magneticLines, magnetPoles, wireB, wireLines, type Line } from "./b-em";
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


/** 선이 이어져 있는가 — 화면 안에서 이웃 점 사이가 한 걸음(여유 포함)보다 멀면 끊긴 것 */
const maxGapOnScreen = (l: Line, w: number, h: number) => {
  let g = 0;
  for (let k = 1; k < l.n; k++) {
    const x = l.pts[2 * k]!;
    const y = l.pts[2 * k + 1]!;
    const px = l.pts[2 * k - 2]!;
    const py = l.pts[2 * k - 1]!;
    if (x < 0 || y < 0 || x > w || y > h || px < 0 || py < 0 || px > w || py > h) continue;
    g = Math.max(g, Math.hypot(x - px, y - py));
  }
  return g;
};

describe("장선 — 끊기지 않는 선", () => {
  it("쌍극자: +에서 나온 선은 (화면 밖으로 돌아 나가도) 모두 −에 닿고, 같은 선을 두 번 그리지 않는다", () => {
    const ch = new Float64Array([300, 250, 2, 460, 250, -2]);
    const lines = electricLines(ch, 2, 6, 12, [0, 0, 760, 500], 2.5);
    const fromPlus = lines.filter((l) => l.dir > 0);
    expect(fromPlus.length).toBe(12);
    // 축을 따라 바깥으로 나가는 선(아주 멀리 감) 말고는 모두 −로
    const reached = fromPlus.filter((l) => Math.hypot(l.pts[2 * l.n - 2]! - 460, l.pts[2 * l.n - 1]! - 250) < 12);
    expect(reached.length).toBeGreaterThanOrEqual(11);
    // −에 도착한 선이 이미 충분하니 −에서 거꾸로 새로 그린 선은 거의 없다
    expect(lines.length - fromPlus.length).toBeLessThanOrEqual(1);
    for (const l of lines) expect(maxGapOnScreen(l, 760, 500)).toBeLessThan(3.5);
  });

  it("쌍극자 그림은 축에 대해 위아래 대칭", () => {
    const ch = new Float64Array([300, 250, 2, 460, 250, -2]);
    const lines = electricLines(ch, 2, 6, 12, [0, 0, 760, 500], 2.5).filter((l) => l.dir > 0);
    // 처음 점들의 y가 250을 기준으로 짝을 이룬다
    const ys = lines.map((l) => Math.round((l.pts[1]! - 250) * 100) / 100).sort((a, b) => a - b);
    for (let i = 0; i < ys.length; i++) expect(ys[i]! + ys[ys.length - 1 - i]!).toBeCloseTo(0, 1);
  });

  it("크기가 다른 두 전하: 작은 −에 다 못 닿은 몫은 큰 +에서 멀리 나가고, 선이 겹치지 않는다", () => {
    const ch = new Float64Array([300, 250, 4, 440, 250, -1]);
    const lines = electricLines(ch, 2, 6, 12, [0, 0, 760, 500], 2.5);
    expect(lines.filter((l) => l.dir > 0).length).toBe(24);
    expect(lines.filter((l) => l.dir < 0).length).toBe(0); // −1 몫(6줄)은 +에서 온 선이 이미 채움
  });

  it("직선 도선 하나: 모든 선이 닫힌 원 (반지름 일정)", () => {
    const ws = new Float64Array([380, 250, 10]);
    const lines = wireLines(ws, 1, [0, 0, 760, 500], 2.5, 4.5, 14);
    expect(lines.length).toBeGreaterThan(4);
    for (const l of lines) {
      expect(l.closed).toBe(true);
      const r0 = Math.hypot(l.pts[0]! - 380, l.pts[1]! - 250);
      for (let k = 0; k < l.n; k++) expect(Math.abs(Math.hypot(l.pts[2 * k]! - 380, l.pts[2 * k + 1]! - 250) - r0) / r0).toBeLessThan(0.002);
    }
    // 이웃 고리 반지름 비 = e^(ΔΨ/I) (선 간격 ∝ 1/B)
    const rs = lines.map((l) => Math.hypot(l.pts[0]! - 380, l.pts[1]! - 250)).sort((a, b) => a - b);
    expect(rs[1]! / rs[0]!).toBeCloseTo(Math.exp(4.5 / 10), 3);
  });

  it("같은 방향 두 도선: 안쪽 고리 둘 + 둘을 감싸는 고리, 모두 닫힘 · 같은 고리 중복 없음", () => {
    const ws = new Float64Array([325, 250, 10, 435, 250, 10]);
    const lines = wireLines(ws, 2, [0, 0, 760, 500], 2.5, 4.5, 14);
    expect(lines.every((l) => l.closed)).toBe(true);
    const enclosesBoth = lines.filter((l) => {
      let minX = Infinity;
      let maxX = -Infinity;
      for (let k = 0; k < l.n; k++) {
        minX = Math.min(minX, l.pts[2 * k]!);
        maxX = Math.max(maxX, l.pts[2 * k]!);
      }
      return minX < 325 && maxX > 435;
    });
    expect(enclosesBoth.length).toBeGreaterThan(2);
    for (const l of lines) expect(maxGapOnScreen(l, 760, 500)).toBeLessThan(3.5);
  });

  it("막대자석: N극에서 나온 선은 화면 밖으로 돌아도 S극으로 돌아온다", () => {
    const P = new Float64Array(18);
    const MM = 1e-3;
    const np = magnetPoles(380 * MM, 250 * MM, 0.112, 0.03, 0, 40, 3, P, 0) / 3;
    const f = (x: number, y: number, out: Float64Array) => {
      bField(new Float64Array(0), 0, P, np, x * MM, y * MM, out, 3 * MM);
    };
    const seeds: { x: number; y: number; ax: number; ay: number }[] = [];
    for (let j = 0; j < 14; j++) {
      const t = ((j + 0.5) / 14 - 0.5) * 5;
      seeds.push({ x: 421 + Math.cos(t) * 18, y: 250 + Math.sin(t) * 18, ax: Math.cos(t), ay: Math.sin(t) });
    }
    const inS = (x: number, y: number) => x - 380 < -28 && x - 380 > -58 && Math.abs(y - 250) < 17;
    const lines = magneticLines(f, seeds, [], inS, [0, 0, 760, 500], 2.5, 13);
    const home = lines.filter((l) => inS(l.pts[2 * l.n - 2]!, l.pts[2 * l.n - 1]!));
    expect(home.length).toBeGreaterThanOrEqual(12);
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
