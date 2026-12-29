import { describe, expect, it } from "vitest";
import { FLUIDS, PBF } from "./pbf";

/** 둑 무너짐: 왼쪽에 쌓인 물기둥 → 바닥 전체로 퍼진다 */
function dam(key: string, t: number): PBF {
  const f = new PBF(0.6, 0.4, 0.2, 0.012, 6000);
  f.setFluid(FLUIDS.find((q) => q.key === key)!);
  f.addBlock(0, 0.18, 0, 0.3, 0, 0.2);
  for (let s = 0; s < Math.round(t * 60); s++) f.step(1 / 60);
  return f;
}
const front = (f: PBF) => {
  let m = 0;
  for (let a = 0; a < f.n; a++) m = Math.max(m, f.x[a * 3]!);
  return m;
};

describe("PBF 3D 유체", () => {
  it("물기둥이 무너져 바닥으로 퍼지고, 상자 밖으로 새지 않는다", () => {
    const f = dam("water", 1.2);
    expect(front(f)).toBeGreaterThan(0.45);
    for (let i = 0; i < f.n * 3; i++)
      expect(Number.isFinite(f.x[i]!)).toBe(true);
    for (let a = 0; a < f.n; a++) {
      expect(f.x[a * 3]!).toBeGreaterThanOrEqual(0);
      expect(f.x[a * 3]!).toBeLessThanOrEqual(0.6);
      expect(f.x[a * 3 + 1]!).toBeGreaterThanOrEqual(0);
      expect(f.x[a * 3 + 2]!).toBeLessThanOrEqual(0.2);
    }
  }, 60000);

  it("거의 압축되지 않는다: 가라앉은 뒤 부피(평균 밀도)가 유지된다", () => {
    const f = dam("water", 2.5);
    let s = 0;
    let c = 0;
    for (let a = 0; a < f.n; a++)
      if (f.x[a * 3 + 1]! < 0.05) {
        s += f.dens[a]!;
        c++;
      }
    expect(s / c).toBeGreaterThan(0.85);
    expect(s / c).toBeLessThan(1.25);
  }, 60000);

  it("꿀은 물보다 훨씬 천천히 퍼진다 (점성)", () => {
    const w = front(dam("water", 0.6));
    const h = front(dam("honey", 0.6));
    expect(h).toBeLessThan(w - 0.08);
  }, 60000);

  it("가만두면 멎는다 (에너지가 줄어든다)", () => {
    const f = dam("water", 3);
    expect(f.kinetic()).toBeLessThan(0.2);
  }, 60000);

  it("구 장애물 안으로 입자가 들어가지 않는다", () => {
    const f = new PBF(0.4, 0.4, 0.2, 0.012, 4000);
    f.spheres.push({ x: 0.2, y: 0.08, z: 0.1, r: 0.06 });
    f.addBlock(0.1, 0.3, 0.2, 0.35, 0, 0.2);
    for (let s = 0; s < 60; s++) f.step(1 / 60);
    for (let a = 0; a < f.n; a++) {
      const d = Math.hypot(
        f.x[a * 3]! - 0.2,
        f.x[a * 3 + 1]! - 0.08,
        f.x[a * 3 + 2]! - 0.1,
      );
      expect(d).toBeGreaterThan(0.06);
    }
  }, 60000);
});
