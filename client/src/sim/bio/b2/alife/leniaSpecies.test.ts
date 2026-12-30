import { describe, expect, it } from "vitest";
import { decodeRLE, makeWorld, mass, stamp, stepLenia } from "./lenia";

describe("생물 놓기", () => {
  it("직사각형 생물을 어느 방향으로 돌려도 돌린 크기의 칸 안에 놓인다", () => {
    const pat = { w: 5, h: 2, data: new Float32Array(10).fill(1) };
    for (let rot = 0; rot < 4; rot++) {
      const w = makeWorld(16, 16, 3);
      stamp(w, pat, 4, 4, rot);
      const [rw, rh] = rot % 2 ? [2, 5] : [5, 2];
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) expect(w.A[y * 16 + x], `rot ${rot} (${x},${y})`).toBe(x >= 4 && x < 4 + rw && y >= 4 && y < 4 + rh ? 1 : 0);
    }
  });
});
import { LENIA_SPECIES } from "./leniaSpecies";

/** 생물 12종이 이 엔진(FFT, 둥근 세계)에서 200걸음 동안 사라지지도 터지지도 않고, 움직이는 종은 실제로 움직인다 */
describe("레니아 생물 12종", () => {
  const com = (A: Float32Array, n: number) => {
    // 둥근 세계라 각도 평균으로 무게 중심을 잰다
    let cx = 0, sx = 0, cy = 0, sy = 0;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const v = A[y * n + x]!;
        cx += v * Math.cos((2 * Math.PI * x) / n);
        sx += v * Math.sin((2 * Math.PI * x) / n);
        cy += v * Math.cos((2 * Math.PI * y) / n);
        sy += v * Math.sin((2 * Math.PI * y) / n);
      }
    return [Math.atan2(sx, cx), Math.atan2(sy, cy)];
  };
  for (const sp of LENIA_SPECIES) {
    it(`${sp.code} ${sp.name}`, () => {
      const pat = decodeRLE(sp.cells);
      const n = 128;
      const w = makeWorld(n, n, sp.R, sp.b);
      stamp(w, pat, Math.floor(n / 2 - pat.w / 2), Math.floor(n / 2 - pat.h / 2));
      const m0 = mass(w);
      const c0 = com(w.A, n);
      for (let t = 0; t < 200; t++) stepLenia(w, sp.m, sp.s, 1 / sp.T);
      const m1 = mass(w);
      expect(m1).toBeGreaterThan(m0 * 0.5);
      expect(m1).toBeLessThan(m0 * 2);
      const c1 = com(w.A, n);
      const wrap = (d: number) => ((((d + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
      const moved = Math.hypot(wrap(c1[0]! - c0[0]!), wrap(c1[1]! - c0[1]!)) * (n / (2 * Math.PI));
      // 도는 종(자이로비움·헥사헬리시움)은 한자리에 머물고, 나머지는 헤엄친다
      if (sp.code === "OG2g" || sp.code === "H6s") expect(moved).toBeLessThan(12); // 작은 원을 맴돌거나 제자리에서 돈다
      else expect(moved).toBeGreaterThan(15);
    });
  }
});
