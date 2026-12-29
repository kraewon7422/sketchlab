import { describe, expect, it } from "vitest";
import { apply4, buildRot, D600, N600, OBJECTS, sdf4 } from "./geom4";

type V4 = [number, number, number, number];

/** 600포체 꼭짓점 120개 = 이십면체 군의 단위 사원수 (hyperslice/cell600.py와 같은 방법) */
function cell600Vertices(): V4[] {
  const phi = (1 + Math.sqrt(5)) / 2;
  const out: V4[] = [];
  for (let i = 0; i < 4; i++)
    for (const s of [1, -1]) {
      const v: V4 = [0, 0, 0, 0];
      v[i] = s;
      out.push(v);
    }
  for (let m = 0; m < 16; m++) out.push([0, 1, 2, 3].map((k) => (m >> k) & 1 ? -0.5 : 0.5) as V4);
  const even = [
    [0, 1, 2, 3], [0, 2, 3, 1], [0, 3, 1, 2], [1, 0, 3, 2], [1, 2, 0, 3], [1, 3, 2, 0],
    [2, 0, 1, 3], [2, 1, 3, 0], [2, 3, 0, 1], [3, 0, 2, 1], [3, 1, 0, 2], [3, 2, 1, 0],
  ];
  const base = [phi / 2, 0.5, 1 / (2 * phi), 0];
  for (const p of even)
    for (let m = 0; m < 8; m++) {
      const v: V4 = [0, 0, 0, 0];
      const signed = [(m & 1 ? -1 : 1) * base[0]!, (m & 2 ? -1 : 1) * base[1]!, (m & 4 ? -1 : 1) * base[2]!, 0];
      for (let k = 0; k < 4; k++) v[p[k]!] = signed[k]!;
      out.push(v);
    }
  return out;
}

describe("4차원 회전", () => {
  it("회전 행렬은 직교 (RᵀR = I) — 거리를 보존", () => {
    const R = buildRot({ xy: 0.3, xz: -1.1, yz: 0.7, xw: 0.9, yw: -0.4, zw: 2.2 });
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += R[i * 4 + k]! * R[j * 4 + k]!;
        expect(s).toBeCloseTo(i === j ? 1 : 0, 6);
      }
  });
  it("4차원 구(글롬)는 어떻게 돌려도 같은 거리", () => {
    const R = buildRot({ xy: 1.57, xz: 0.65, yz: -0.9, xw: 0.4, yw: 1, zw: -2 });
    const p: V4 = [0.3, -0.7, 0.2, 0.5];
    expect(sdf4(0, apply4(R, p))).toBeCloseTo(sdf4(0, p), 6);
  });
  it("XW = 45°면 테서랙트 단면의 x 폭이 √2배", () => {
    const R = buildRot({ xy: 0, xz: 0, yz: 0, xw: Math.PI / 4, yw: 0, zw: 0 });
    // 단면 w = 0 위 x축에서 표면까지 이분법
    let lo = 0;
    let hi = 3;
    for (let i = 0; i < 60; i++) {
      const m = (lo + hi) / 2;
      if (sdf4(1, apply4(R, [m, 0, 0, 0])) < 0) lo = m;
      else hi = m;
    }
    expect(lo / 0.92).toBeCloseTo(Math.SQRT2, 5);
  });
});

describe("600포체", () => {
  it("접은 법선 54개는 단위 벡터", () => {
    expect(N600.length).toBe(54 * 4);
    for (let i = 0; i < 54; i++) expect(Math.hypot(N600[i * 4]!, N600[i * 4 + 1]!, N600[i * 4 + 2]!, N600[i * 4 + 3]!)).toBeCloseTo(1, 5);
  });
  it("꼭짓점 120개가 모두 표면 위 (거리 ≈ 0), 원점은 안쪽 (−내접 반지름)", () => {
    const V = cell600Vertices();
    expect(V.length).toBe(120);
    for (const v of V) expect(Math.abs(sdf4(11, v.map((c) => c * 1.62) as V4))).toBeLessThan(2e-5);
    expect(sdf4(11, [0, 0, 0, 0])).toBeCloseTo(-D600 * 1.62, 6);
  });
  it("열두 도형, 셰이더 번호 0~11이 하나씩", () => {
    expect(OBJECTS.map((o) => o.id).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });
});
