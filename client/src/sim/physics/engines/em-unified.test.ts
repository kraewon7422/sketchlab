import { describe, expect, it } from "vitest";
import { kinetic, newLive, potentialEnergy, stepWorld, type Item } from "./em-unified";

const run = (items: Item[], T: number, dt = 1 / 240) => {
  const live = newLive();
  for (let t = 0; t < T - 1e-9; t += dt) stepWorld(items, live, dt, null, false);
  return live;
};

describe("통합 전자기 공간", () => {
  it("사이클로트론: r = mv/(qB), 한 주기 뒤 제자리, 속력 그대로, ⊙장에서 + 전하는 시계 방향(화면)", () => {
    // q = 1 nC, m = 50 ng, B = 0.5 T, v = 1 m/s → r = 0.1 m = 100 mm, T = 2πm/(qB) = 0.628 s
    const p: Item = { t: "q", id: 1, x: 0, y: 0, q: 1, free: true, m: 50, vx: 1, vy: 0 };
    const items: Item[] = [{ t: "bz", id: 2, x: 0, y: 0, w: 2000, h: 2000, B: 0.5 }, p];
    run(items, 0.02);
    expect(p.y).toBeGreaterThan(0); // 화면 아래로 휜다 = 시계 방향
    let maxD = 0;
    const live = newLive();
    const T = (2 * Math.PI * 50e-12) / (1e-9 * 0.5);
    p.x = 0;
    p.y = 0;
    p.vx = 1;
    p.vy = 0;
    for (let t = 0; t < T - 1e-9; t += T / 400) {
      stepWorld(items, live, T / 400, null, false);
      maxD = Math.max(maxD, Math.hypot(p.x, p.y));
    }
    expect(maxD).toBeCloseTo(200, -1); // 지름 2r = 200 mm
    expect(Math.hypot(p.x, p.y)).toBeLessThan(2);
    expect(Math.hypot(p.vx, p.vy)).toBeCloseTo(1, 6);
  });

  it("속도 선택기: v = E/B 인 입자는 곧게 지나간다", () => {
    // E = 0.5 kV/m 위쪽(화면 −y), B = 0.5 T ⊙ → v = 1000 m/s
    const p: Item = { t: "q", id: 1, x: -100, y: 0, q: 1, free: true, m: 50, vx: 1000, vy: 0 };
    const items: Item[] = [{ t: "bz", id: 2, x: 0, y: 0, w: 400, h: 200, B: 0.5 }, { t: "ez", id: 3, x: 0, y: 0, w: 400, h: 200, E: 0.5, a: -90 }, p];
    run(items, 1.5e-4, 1e-6);
    expect(p.x).toBeGreaterThan(40);
    expect(Math.abs(p.y)).toBeLessThan(0.5);
    // 더 느린 입자는 전기력 쪽(위, −y)으로 휜다
    // 알짜 힘 q(E − vB) = 1 nC × (500 − 50) V/m → a = 9000 m/s², 1 ms 뒤 약 4.5 mm
    const s: Item = { t: "q", id: 4, x: -100, y: 0, q: 1, free: true, m: 50, vx: 100, vy: 0 };
    const it2: Item[] = [items[0]!, items[1]!, s];
    run(it2, 1e-3, 1e-5);
    expect(s.y).toBeLessThan(-2);
  });

  it("쿨롱 장 속 입자: 운동 + 위치 에너지가 보존된다", () => {
    // 원 궤도 근처: v² = kqQ/(m r) → r = 100 mm 에서 v ≈ 60 m/s, 주기 ≈ 10 ms. 조금 느리게 → 타원
    const p: Item = { t: "q", id: 1, x: -100, y: 0, q: -1, free: true, m: 50, vx: 0, vy: 50 };
    const items: Item[] = [{ t: "q", id: 2, x: 0, y: 0, q: 2, free: false, m: 0, vx: 0, vy: 0 }, p];
    const e0 = kinetic(items) + potentialEnergy(items);
    run(items, 0.03, 1 / 20000);
    const e1 = kinetic(items) + potentialEnergy(items);
    expect(Math.abs(e1 - e0) / Math.abs(e0)).toBeLessThan(0.02);
  });

  it("고리가 일정한 속력으로 B 영역에 들어가면 ε = BLv (렌츠: 자속이 늘면 ε < 0)", () => {
    const lp: Item = { t: "loop", id: 1, x: -200, y: 0, w: 80, h: 60, R: 0.1, m: 10, vx: 0.2, vy: 0, free: false };
    const items: Item[] = [{ t: "bz", id: 2, x: 100, y: 0, w: 300, h: 300, B: 0.5 }, lp];
    const live = newLive();
    // 오른쪽 변이 영역 경계(−50 mm)를 넘을 때까지
    // 0.75 s 뒤 x = −50 mm: 오른쪽 변만 영역 안 (들어가는 중)
    for (let k = 0; k < 150; k++) stepWorld(items, live, 1 / 200, null, false);
    const s = live.loops.get(1)!;
    expect(lp.x + 40).toBeGreaterThan(-50);
    expect(lp.x - 40).toBeLessThan(-50);
    expect(s.emf).toBeCloseTo(-0.5 * 0.06 * 0.2, 5);
    expect(s.I).toBeCloseTo(s.emf / 0.1, 6);
  });

  it("자유 고리는 B 영역에 들어가며 느려진다 (전자기 제동)", () => {
    const lp: Item = { t: "loop", id: 1, x: -120, y: 0, w: 80, h: 60, R: 0.01, m: 5, vx: 0.5, vy: 0, free: true };
    const items: Item[] = [{ t: "bz", id: 2, x: 100, y: 0, w: 300, h: 300, B: 1 }, lp];
    run(items, 0.5, 1 / 240);
    expect(lp.vx).toBeLessThan(0.45);
    expect(lp.vx).toBeGreaterThan(0);
  });
});
