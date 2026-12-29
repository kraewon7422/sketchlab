import { describe, expect, it } from "vitest";
import { diodeI, j0Rad, jscSQ, kT, mpp, ONE_SUN, operating, photonSampler, sqEfficiency, sunPhotons, vocOf, type Diode } from "./b-solar";

describe("이상 다이오드 태양 전지", () => {
  const d: Diode = { IL: 3, I0: 1e-10, Vt: 0.025852 };
  it("V_oc: I(V_oc) = 0, 단락 전류 = I_L", () => {
    const voc = vocOf(d);
    expect(diodeI(d, voc)).toBeCloseTo(0, 9);
    expect(voc).toBeCloseTo(0.025852 * Math.log(3e10 + 1), 9);
    expect(diodeI(d, 0)).toBe(3);
  });
  it("최대 전력점: dP/dV = 0, 곡선인자 0.7–0.9", () => {
    const m = mpp(d);
    const h = 1e-5;
    const P = (v: number) => v * diodeI(d, v);
    expect((P(m.V + h) - P(m.V - h)) / (2 * h)).toBeCloseTo(0, 3);
    // 정확한 조건 e^{V/Vt}(1 + V/Vt) = 1 + I_L/I₀
    expect(Math.exp(m.V / d.Vt) * (1 + m.V / d.Vt)).toBeCloseTo(1 + d.IL / d.I0, -6);
    const ff = m.P / (vocOf(d) * d.IL);
    expect(ff).toBeGreaterThan(0.8);
    expect(ff).toBeLessThan(0.9);
  });
  it("부하선: 저항이 작으면 단락에 가깝고, 크면 개방에 가깝다; 사이에서 MPP를 지난다", () => {
    const lo = operating(d, 0.001);
    const hi = operating(d, 1e4);
    expect(lo.I).toBeCloseTo(3, 2);
    expect(hi.V).toBeCloseTo(vocOf(d), 2);
    const m = mpp(d);
    const R = m.V / m.I;
    expect(operating(d, R).P).toBeCloseTo(m.P, 6);
    expect(operating(d, R * 2).P).toBeLessThan(m.P);
    expect(operating(d, R / 2).P).toBeLessThan(m.P);
  });
});

describe("쇼클리–퀘이서 한계 (5778 K 흑체, 1000 W/m²)", () => {
  it("햇빛 전체 세기 = 1000 W/m²", () => {
    let s = 0;
    const dE = 0.002;
    for (let E = 0.01; E < 12; E += dE) s += E * 1.602176634e-19 * sunPhotons(E) * dE;
    expect(s / ONE_SUN).toBeCloseTo(1, 2);
  });
  it("실리콘(1.12 eV) 복사 한계 V_oc ≈ 0.85–0.9 V", () => {
    const voc = kT(300) * Math.log(jscSQ(1.12) / j0Rad(1.12));
    expect(voc).toBeGreaterThan(0.83);
    expect(voc).toBeLessThan(0.92);
  });
  it("봉우리 ≈ 1.1–1.45 eV 에서 ≈ 30–34 %", () => {
    let best = 0;
    let bestE = 0;
    for (let E = 0.6; E <= 2.4; E += 0.02) {
      const e = sqEfficiency(E);
      if (e > best) {
        best = e;
        bestE = E;
      }
    }
    expect(bestE).toBeGreaterThan(1.1);
    expect(bestE).toBeLessThan(1.45);
    expect(best).toBeGreaterThan(0.3);
    expect(best).toBeLessThan(0.345);
    // 양쪽 끝은 훨씬 낮다
    expect(sqEfficiency(0.6)).toBeLessThan(best - 0.05);
    expect(sqEfficiency(2.4)).toBeLessThan(best - 0.08);
  });
  it("광자 뽑기는 0.3–4.4 eV 사이, 중간값 ≈ 1.2–1.6 eV", () => {
    const s = photonSampler();
    const xs = Array.from({ length: 201 }, (_, i) => s(i / 200)).sort((a, b) => a - b);
    expect(xs[0]).toBeGreaterThanOrEqual(0.3);
    expect(xs[200]).toBeLessThanOrEqual(4.4);
    expect(xs[100]).toBeGreaterThan(1.0);
    expect(xs[100]).toBeLessThan(1.7);
  });
});
