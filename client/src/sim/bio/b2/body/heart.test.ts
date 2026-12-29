import { describe, expect, it } from "vitest";
import { ecg, phaseAt, simulateHeart } from "./heart";

describe("time-varying elastance heart", () => {
  const c = simulateHeart(75);
  it("volumes and pressures at 75 bpm are physiological", () => {
    expect(c.edv).toBeGreaterThan(110);
    expect(c.edv).toBeLessThan(140);
    expect(c.esv).toBeGreaterThan(40);
    expect(c.esv).toBeLessThan(70);
    expect(c.sv).toBeGreaterThan(50);
    expect(c.sv).toBeLessThan(90);
    expect(Math.abs(c.sys - 120)).toBeLessThan(15);
    expect(Math.abs(c.dia - 80)).toBeLessThan(15);
  });
  it("valves open and close in order with isovolumic phases between", () => {
    const { mc, ao, ac, mo } = c.ev;
    expect(mc).toBeLessThan(ao);
    expect(ao).toBeLessThan(ac);
    expect(ac).toBeLessThan(mo);
    expect(ao - mc).toBeGreaterThan(0.02); // 등용적 수축
    expect(mo - ac).toBeGreaterThan(0.03); // 등용적 이완
    // 두 판막이 함께 열린 때는 없다
    for (let i = 0; i < c.t.length; i++) expect(c.mitral[i]! & c.aortic[i]!).toBe(0);
    expect(phaseAt((ao + ac) / 2, c)).toBe("eject");
    expect(phaseAt((ac + mo) / 2, c)).toBe("ivr");
  });
  it("blood volume is conserved enough that a faster heart still pumps", () => {
    const fast = simulateHeart(130);
    expect(fast.co).toBeGreaterThan(c.co);
  });
  it("ECG R peak is at t = 0", () => {
    expect(ecg(0, c)).toBeGreaterThan(0.9);
    expect(ecg(0.2, c)).toBeLessThan(0.5);
  });
});
