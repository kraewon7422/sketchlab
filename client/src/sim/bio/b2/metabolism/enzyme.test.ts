import { describe, expect, it } from "vitest";
import { apparent, ENZYMES, lbLine, lbPoint, mm, optimumTemp, phActivity, tempActivity } from "./enzyme";

const k = { Vmax: 100, Km: 2 };

describe("미카엘리스–멘텐", () => {
  it("[S] = Km 이면 v = Vmax/2, [S]→∞ 이면 Vmax", () => {
    expect(mm(2, k)).toBeCloseTo(50, 10);
    expect(mm(1e7, k)).toBeCloseTo(100, 3);
    expect(mm(0, k)).toBe(0);
  });
  it("라인웨버–버크 점들은 한 직선 위 (기울기 Km/Vmax, y절편 1/Vmax)", () => {
    const L = lbLine(k);
    for (const S of [0.3, 0.7, 1, 2.5, 8, 40]) {
      const [x, y] = lbPoint(S, k);
      expect(y).toBeCloseTo(L.slope * x + L.yInt, 10);
    }
    expect(L.xInt).toBeCloseTo(-1 / 2, 12);
  });
  it("경쟁적 저해: Vmax 같고 Km 커짐 · 비경쟁적: Km 같고 Vmax 작아짐 · 반경쟁적: 평행선", () => {
    const c = apparent(k, "comp", 2, 1);
    expect(c.Vmax).toBe(100);
    expect(c.Km).toBeCloseTo(6, 12);
    const n = apparent(k, "noncomp", 2, 1);
    expect(n.Km).toBe(2);
    expect(n.Vmax).toBeCloseTo(100 / 3, 12);
    const u = apparent(k, "uncomp", 2, 1);
    expect(lbLine(u).slope).toBeCloseTo(lbLine(k).slope, 12);
    // 비경쟁적은 x절편이 같다
    expect(lbLine(n).xInt).toBeCloseTo(lbLine(k).xInt, 12);
    // 경쟁적은 y절편이 같다
    expect(lbLine(c).yInt).toBeCloseTo(lbLine(k).yInt, 12);
  });
});

describe("온도·pH", () => {
  it("최적 온도는 사람 체온 근처 (35–45 °C), 60 °C에서는 거의 0", () => {
    const opt = optimumTemp(46);
    expect(opt).toBeGreaterThan(35);
    expect(opt).toBeLessThan(45);
    expect(tempActivity(opt)).toBeCloseTo(1, 3);
    expect(tempActivity(60)).toBeLessThan(0.02);
    expect(tempActivity(10)).toBeLessThan(tempActivity(30));
  });
  it("최적 pH: 펩신 ≈2, 아밀레이스 ≈7, 트립신 ≈8", () => {
    const best = (e: (typeof ENZYMES)[number]) => {
      let b = 0;
      let bv = -1;
      for (let p = 0; p <= 14; p += 0.05) if (phActivity(p, e) > bv) {
          bv = phActivity(p, e);
          b = p;
        }
      return b;
    };
    expect(best(ENZYMES[0]!)).toBeCloseTo(2, 0);
    expect(Math.abs(best(ENZYMES[1]!) - 6.8)).toBeLessThan(0.3);
    expect(best(ENZYMES[2]!)).toBeCloseTo(8, 0);
    expect(phActivity(7, ENZYMES[0]!)).toBeLessThan(0.01);
  });
});
