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

/** 물체 시험용 수조: 0.6 × 0.5 × 0.4 m, 물 깊이 0.24 m, 가라앉힌 뒤 물체를 떨어뜨린다 */
function tank(key: string): PBF {
  const f = new PBF(0.6, 0.5, 0.4, 0.015, 9000);
  f.setFluid(FLUIDS.find((q) => q.key === key)!);
  f.addBlock(0, 0.6, 0, 0.24, 0, 0.4);
  for (let s = 0; s < 60; s++) f.step(1 / 60);
  return f;
}
/** 물체에서 먼 곳의 수면 높이 (위 3 % 입자 높이 + 반지름) */
function level(f: PBF, bx: number, bz: number): number {
  const ys: number[] = [];
  for (let a = 0; a < f.n; a++) if (Math.hypot(f.x[a * 3]! - bx, f.x[a * 3 + 2]! - bz) > 0.15) ys.push(f.x[a * 3 + 1]!);
  ys.sort((p, q) => p - q);
  return ys[Math.floor(ys.length * 0.97)]! + f.pr;
}
/** 공이 높이 hc 만큼 잠겼을 때 잠긴 부피 비율 (구 모자 부피 πh²(3r−h)/3) */
const capFrac = (r: number, hc: number) => {
  const c = Math.max(0, Math.min(2 * r, hc));
  return (Math.PI * c * c * (3 * r - c)) / 3 / ((4 / 3) * Math.PI * r ** 3);
};

describe("뜨고 가라앉는 물체 (양방향 결합)", () => {
  it("아르키메데스: 나무(ρ=600)와 얼음(ρ=920)은 ρ_물체/ρ_물 만큼 잠긴 채 멈춘다", () => {
    for (const rho of [600, 920]) {
      const f = tank("water");
      const b = f.addBody(0.3, 0.36, 0.2, 0.06, rho);
      const ys: number[] = [];
      for (let s = 0; s < 330; s++) {
        f.step(1 / 60);
        if (s >= 270) ys.push(b.y);
      }
      const frac = capFrac(b.r, level(f, b.x, b.z) - (b.y - b.r));
      expect(Math.abs(frac - rho / f.fluidRho)).toBeLessThan(0.07);
      // 위아래로 계속 흔들리지 않는다: 마지막 1 초 동안 높이 변화 < 3 mm
      expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.003);
    }
  }, 120000);

  it("쇠공(ρ=7800)은 바닥까지 가라앉고, 물(빈자리)이 뒤를 채운다", () => {
    const f = tank("water");
    const b = f.addBody(0.3, 0.36, 0.2, 0.06, 7800);
    for (let s = 0; s < 90; s++) f.step(1 / 60);
    expect(b.y).toBeLessThan(b.r + 0.005);
    // 공 바로 위(공 꼭대기 ~ 수면 사이)에 물이 차 있다
    expect(f.densityAt(b.x, b.y + b.r + 0.04, b.z)).toBeGreaterThan(0.5);
  }, 60000);

  it("떠 있는 물체의 운동 에너지가 줄어든다 (감쇠)", () => {
    const f = tank("water");
    const b = f.addBody(0.3, 0.36, 0.2, 0.06, 600);
    const ke = () => 0.5 * b.rho * (4 / 3) * Math.PI * b.r ** 3 * (b.vx ** 2 + b.vy ** 2 + b.vz ** 2);
    let peak = 0;
    for (let s = 0; s < 60; s++) {
      f.step(1 / 60);
      peak = Math.max(peak, ke());
    }
    for (let s = 0; s < 180; s++) f.step(1 / 60);
    expect(ke()).toBeLessThan(peak * 0.01);
  }, 60000);

  it("운동량을 주고받는다: 흐르는 물이 물체를 나르고, 떨어진 물체는 물을 움직인다", () => {
    // 왼쪽 물기둥이 무너지며 생긴 물결이 오른쪽에 떠 있는 공을 민다
    const f = new PBF(0.8, 0.5, 0.3, 0.015, 9000);
    f.setFluid(FLUIDS[0]!);
    f.addBlock(0, 0.8, 0, 0.12, 0, 0.3);
    f.addBlock(0, 0.18, 0.12, 0.4, 0, 0.3);
    const b = f.addBody(0.45, 0.12, 0.15, 0.05, 600);
    let vmax = 0;
    for (let s = 0; s < 60; s++) {
      f.step(1 / 60);
      vmax = Math.max(vmax, b.vx);
    }
    expect(vmax).toBeGreaterThan(0.15);
    const g = tank("water");
    const e0 = g.kinetic();
    g.addBody(0.3, 0.36, 0.2, 0.06, 7800);
    for (let s = 0; s < 30; s++) g.step(1 / 60);
    expect(g.kinetic()).toBeGreaterThan(e0 + 0.01);
  }, 60000);
});

