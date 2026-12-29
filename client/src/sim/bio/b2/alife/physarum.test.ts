import { describe, expect, it } from "vitest";
import { makeMaze, mazeEdges, mazePath, pressures, stepTero } from "./physarum";

describe("미로", () => {
  it("모든 칸이 이어져 있다 (어느 두 칸 사이에도 길이 있다)", () => {
    const m = makeMaze(9, 6, 3);
    for (let c = 0; c < 54; c++) expect(mazePath(m, 0, c).length).toBeGreaterThan(0);
    const p = mazePath(m, 0, 53);
    expect(p[0]).toBe(0);
    expect(p[p.length - 1]).toBe(53);
    for (let i = 1; i < p.length; i++) {
      const d = Math.abs(p[i]! - p[i - 1]!);
      expect(d === 1 || d === 9).toBe(true);
    }
  });
});

describe("점균 관 적응 (Tero 2007)", () => {
  it("키르히호프: 들어온 만큼 나간다", () => {
    const m = makeMaze(5, 4, 2);
    const E = mazeEdges(m);
    const p = pressures(20, E, 0, 19, 1);
    // 마디마다 순흐름 = b
    const net = new Float64Array(20);
    for (const e of E) {
      const q = e.D * (p[e.a]! - p[e.b]!);
      net[e.a] = net[e.a]! + q;
      net[e.b] = net[e.b]! - q;
    }
    expect(net[0]).toBeCloseTo(1, 9);
    expect(net[19]).toBeCloseTo(-1, 9);
    for (let i = 1; i < 19; i++) expect(net[i]).toBeCloseTo(0, 9);
  });
  it("시간이 지나면 가장 짧은 길(들)의 관만 남는다 (고리가 있는 미로)", () => {
    for (const seed of [3, 4, 5]) {
      const m = makeMaze(8, 5, seed, 0.2);
      const E = mazeEdges(m);
      const goal = 39;
      for (let t = 0; t < 800; t++) stepTero(40, E, 0, goal, 0.1, 1, t % 2 === 1);
      // 각 칸까지 거리 (출발·도착에서)
      const dist = (from: number) => Array.from({ length: 40 }, (_, c) => mazePath(m, from, c).length - 1);
      const dS = dist(0);
      const dT = dist(goal);
      const L = dS[goal]!;
      let total = 0;
      for (const e of E) {
        const onShortest = dS[e.a]! + 1 + dT[e.b]! === L || dS[e.b]! + 1 + dT[e.a]! === L;
        if (!onShortest) expect(e.D).toBeLessThan(0.05);
        total += e.D;
      }
      // 남은 관 길이의 합 = 가장 짧은 길의 길이 (흐름 1이 모두 짧은 길로)
      expect(Math.abs(total - L)).toBeLessThan(0.3);
    }
  });
});
