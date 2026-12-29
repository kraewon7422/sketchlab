import { describe, expect, it } from "vitest";
import { CALVIN_PER_G3P, OPT_T, photoRate } from "./photo";

describe("광합성 속도 (FvCB)", () => {
  it("빛이 세질수록 빨라지다가 포화된다", () => {
    const a = [0, 100, 300, 800, 1500, 2000].map((I) => photoRate(I, 400, 25).A);
    for (let i = 1; i < a.length; i++) expect(a[i]!).toBeGreaterThanOrEqual(a[i - 1]! - 1e-9);
    expect(a[0]!).toBeLessThan(0); // 어둠: 호흡만 → 음수
    expect(a[5]! - a[4]!).toBeLessThan((a[2]! - a[1]!) * 0.2); // 높은 빛에서는 거의 평평
    expect(a[4]!).toBeGreaterThan(8);
    expect(a[4]!).toBeLessThan(30);
  });
  it("약한 빛에서는 빛이, 센 빛·낮은 CO₂에서는 CO₂가 제한 요인", () => {
    expect(photoRate(80, 400, 25).limit).toBe("light");
    expect(photoRate(1800, 200, 25).limit).toBe("co2");
    // CO₂를 늘리면 센 빛에서 더 빨라진다
    expect(photoRate(1800, 1000, 25).A).toBeGreaterThan(photoRate(1800, 400, 25).A);
  });
  it("온도: 30 °C 근처에서 빠르고 45 °C 넘으면 급히 느려진다", () => {
    expect(OPT_T).toBeGreaterThan(30);
    expect(OPT_T).toBeLessThan(42);
    expect(photoRate(1500, 400, 28).A).toBeGreaterThan(photoRate(1500, 400, 10).A);
    expect(photoRate(1500, 400, 48).A).toBeLessThan(photoRate(1500, 400, 30).A * 0.5);
    expect(photoRate(1500, 400, 48).limit).toBe("temp");
  });
  it("CO₂ 보상점 근처 (≈ 50 ppm)에서 순 광합성 ≈ 0", () => {
    expect(photoRate(1500, 30, 25).A).toBeLessThan(0);
    expect(photoRate(1500, 120, 25).A).toBeGreaterThan(0);
  });
  it("캘빈 회로: CO₂ 3개 → G3P 1개에 ATP 9, NADPH 6", () => {
    expect(CALVIN_PER_G3P.atp / CALVIN_PER_G3P.co2).toBe(3);
    expect(CALVIN_PER_G3P.nadph / CALVIN_PER_G3P.co2).toBe(2);
  });
});
