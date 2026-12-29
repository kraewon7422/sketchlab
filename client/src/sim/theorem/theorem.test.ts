import { describe, expect, it } from "vitest";
import { hatPatch, hatPoly, isMirror, polyArea, type Pt } from "./hat";
import { perronAlpha, perronTree, unionArea } from "./kakeya";
import { gerverPath, SOFA_AREA, sofaShape } from "./sofa";
import { criticalZeros, Li, primePi, zeta } from "./zeta";

const inPoly = (p: Pt, P: Pt[]) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i]!;
    const b = P[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
};

describe("소파 옮기기", () => {
  it("Hammersley 넓이 π/2 + 2/π ≈ 2.2074 (각도 나눔 때문에 조금 크게)", () => {
    const s = sofaShape("hammersley", 500, 300, 400);
    expect(s.area).toBeGreaterThan(SOFA_AREA.hammersley - 0.004);
    expect(s.area).toBeLessThan(SOFA_AREA.hammersley + 0.006);
    expect(s.x1 - s.x0).toBeCloseTo(2 + 4 / Math.PI, 1);
  });
  it("Gerver 경로: x(0) = 0, 좌우 대칭, 넓이 ≈ 2.2195 이고 Hammersley보다 크다", () => {
    expect(Math.hypot(gerverPath(0).x, gerverPath(0).y)).toBeLessThan(1e-12);
    // 대칭: x′(π/2 − t) = diag(1, −1) x′(t)  →  x(π/2 − t) + x(t) 의 y 는 상수 0, x 는 x(π/2)
    const end = gerverPath(Math.PI / 2);
    for (const t of [0.02, 0.3, 0.6, 0.75]) {
      const a = gerverPath(t);
      const b = gerverPath(Math.PI / 2 - t);
      expect(a.x + b.x).toBeCloseTo(end.x, 6);
      expect(a.y - b.y).toBeCloseTo(0, 6);
    }
    const g = sofaShape("gerver", 500, 300, 400);
    expect(g.area).toBeGreaterThan(SOFA_AREA.gerver - 0.004);
    expect(g.area).toBeLessThan(SOFA_AREA.gerver + 0.006);
    expect(g.area).toBeGreaterThan(sofaShape("hammersley", 500, 300, 400).area);
  });
});

describe("모자 타일", () => {
  it("치환할수록 모자가 늘고 (4 → 25 → 169 → 1156), 거울상은 일부", () => {
    expect([1, 2, 3, 4].map((l) => hatPatch(l).hats.length)).toEqual([4, 25, 169, 1156]);
    const h = hatPatch(4).hats;
    const m = h.filter((x) => isMirror(x.T)).length;
    expect(m).toBeGreaterThan(0);
    expect(m / h.length).toBeLessThan(0.2);
    // 거울상 = 라벨 H1
    expect(h.every((x) => isMirror(x.T) === (x.label === "H1"))).toBe(true);
  });
  it("모자는 모두 같은 넓이 (합동), 서로 겹치지 않고 빈틈 없이 붙는다", () => {
    const { hats } = hatPatch(3);
    const polys = hats.map((x) => hatPoly(x.T));
    const A = Math.abs(polyArea(polys[0]!));
    for (const P of polys) expect(Math.abs(polyArea(P))).toBeCloseTo(A, 9);
    // 겹침: 표본 점이 두 장 이상에 들면 안 된다 · 빈틈: 가운데 영역의 표본 점은 꼭 한 장에
    let cx = 0;
    let cy = 0;
    for (const P of polys) for (const p of P) {
      cx += p.x / (P.length * polys.length);
      cy += p.y / (P.length * polys.length);
    }
    let twice = 0;
    let none = 0;
    for (let i = 0; i < 40; i++)
      for (let j = 0; j < 40; j++) {
        const p = { x: cx - 6 + (i + 0.37) * 0.3, y: cy - 6 + (j + 0.61) * 0.3 };
        const n = polys.reduce((s, P) => s + (inPoly(p, P) ? 1 : 0), 0);
        if (n > 1) twice++;
        if (n === 0) none++;
      }
    expect(twice).toBe(0);
    expect(none).toBe(0);
  });
});

describe("카케야 (페론 나무)", () => {
  it("단계가 깊어질수록 넓이가 줄어든다 (처음 삼각형 넓이 1/2)", () => {
    const a = [0, 2, 4, 8, 12].map((n) => unionArea(perronTree(n, perronAlpha(n)), 1, 400));
    expect(a[0]).toBeCloseTo(0.5, 2);
    for (let i = 1; i < a.length; i++) expect(a[i]!).toBeLessThan(a[i - 1]!);
    expect(a[4]!).toBeLessThan(0.09);
  });
  it("방향은 그대로: 조각을 밀어도 꼭짓점-밑변 방향의 범위가 같다", () => {
    const t = perronTree(5, 0.8);
    expect(t.length).toBe(32);
    t.forEach((x, i) => {
      expect(x.ax - x.x0).toBeCloseTo(0.5 - i / 32, 9);
      expect(x.ax - x.x1).toBeCloseTo(0.5 - (i + 1) / 32, 9);
    });
  });
});

describe("리만 제타", () => {
  it("ζ(2) = π²/6, ζ(−1) = −1/12", () => {
    expect(zeta([2, 0])[0]).toBeCloseTo(Math.PI ** 2 / 6, 10);
    expect(zeta([-1, 0])[0]).toBeCloseTo(-1 / 12, 10);
  });
  it("임계선 위 처음 영점들 (LMFDB 값과 비교)", () => {
    const z = criticalZeros(50);
    const known = [14.134725142, 21.022039639, 25.01085758, 30.424876126, 32.935061588, 37.586178159, 40.918719012, 43.327073281, 48.005150881, 49.773832478];
    expect(z.length).toBe(known.length);
    z.forEach((v, i) => expect(v).toBeCloseTo(known[i]!, 6));
  });
  it("π(x)와 Li(x)", () => {
    const pi = primePi(100000);
    expect([pi[100], pi[1000], pi[100000]]).toEqual([25, 168, 9592]);
    expect(Li(100000)).toBeCloseTo(9628.76, 1);
  });
});

describe("새 증명 문구", () => {
  it("리만 가설을 '미해결'이라 말하는 문구가 없다 (2026 Claude 증명 발표)", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const dir = new URL(".", import.meta.url);
    const files = readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const src = readFileSync(new URL(f, dir), "utf8");
      expect(src, f).not.toMatch(/미해결|unsolved|아직\s*(아무도\s*)?증명(되지|하지)\s*(않|못)|no proof|open problem/i);
    }
    const riemann = readFileSync(new URL("RiemannView.tsx", dir), "utf8");
    expect(riemann).toContain("Lean");
    expect(riemann).toContain("Claude");
  });
  it("카케야 4차원 탭이 상태 기본값에 있다 (예전 저장본도 열린다)", async () => {
    const { DEFAULTS } = await import("./state");
    expect(DEFAULTS.k4.w).toBeGreaterThanOrEqual(0);
    expect(DEFAULTS.k4.w).toBeLessThanOrEqual(1);
    expect(typeof DEFAULTS.k4.spin).toBe("number");
  });
});
