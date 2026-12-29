import { describe, expect, it } from "vitest";
import { parseSim } from "../apps";
import {
  BASEL,
  baselSum,
  boundaryPoints,
  buffonPi,
  circleImage,
  diceMean,
  diceRun,
  diceSums,
  diceVar,
  dist,
  interiorPoints,
  isSimple,
  napoleon,
  POLYS,
  rollTo,
  shoelace,
  throwNeedles,
  windingNumber,
  type P2,
} from "./classics";

describe("중심극한정리", () => {
  it("평균·분산이 3.5n, 35n/12 에 가깝다", () => {
    const n = 5;
    const h = diceSums(n, 20000, 3);
    const N = h.reduce((a, b) => a + b, 0);
    expect(N).toBe(20000);
    let m = 0;
    let m2 = 0;
    h.forEach((c, i) => {
      m += c * (i + n);
      m2 += c * (i + n) ** 2;
    });
    m /= N;
    const v = m2 / N - m * m;
    expect(Math.abs(m - diceMean(n))).toBeLessThan(0.05);
    expect(Math.abs(v - diceVar(n)) / diceVar(n)).toBeLessThan(0.04);
  });
  it("이어 굴리기 = 한 번에 굴리기", () => {
    const run = diceRun(4, 9);
    rollTo(run, 300);
    rollTo(run, 1000);
    expect(run.hist).toEqual(diceSums(4, 1000, 9));
  });
});

describe("뷔퐁의 바늘", () => {
  it("바늘이 많으면 π에 가깝다", () => {
    const L = 0.8;
    const nd = throwNeedles(200000, L, 20, 20, 5);
    const hits = nd.filter((x) => x.hit).length;
    expect(Math.abs(buffonPi(L, nd.length, hits) - Math.PI)).toBeLessThan(0.03);
  });
  it("걸친 게 없으면 NaN", () => {
    expect(buffonPi(1, 10, 0)).toBeNaN();
  });
});

describe("바젤 문제", () => {
  it("부분합 → π²/6, 차이 ≈ 1/n", () => {
    expect(baselSum(1)).toBe(1);
    const n = 1000;
    const gap = BASEL - baselSum(n);
    expect(gap).toBeGreaterThan(0);
    expect(Math.abs(gap * n - 1)).toBeLessThan(0.01);
  });
});

describe("대수학의 기본 정리", () => {
  for (const p of POLYS) {
    it(`${p.key}: 감은 횟수 = 원 안 근 수`, () => {
      for (const R of [0.3, 0.9, 1.3, 1.9, 2.4, 3]) {
        // 근이 원 위에 너무 가까우면 건너뛴다
        if (p.roots.some(([a, b]) => Math.abs(Math.hypot(a, b) - R) < 0.05)) continue;
        const inside = p.roots.filter(([a, b]) => Math.hypot(a, b) < R).length;
        expect(windingNumber(circleImage(p.roots, R, 2000))).toBe(inside);
      }
      expect(windingNumber(circleImage(p.roots, 10, 4000))).toBe(p.roots.length);
    });
  }
});

describe("나폴레옹 정리", () => {
  const tris: Array<[P2, P2, P2]> = [
    [[0, 0], [4, 0], [1, 3]],
    [[0, 0], [1, 3], [4, 0]],
    [[2, 7], [-3, 1], [5, -2]],
  ];
  for (const T of tris)
    for (const out of [true, false])
      it(`${JSON.stringify(T)} ${out ? "바깥" : "안쪽"} → 정삼각형`, () => {
        const { centers } = napoleon(T, out);
        const d = [dist(centers[0]!, centers[1]!), dist(centers[1]!, centers[2]!), dist(centers[2]!, centers[0]!)];
        expect(Math.abs(d[0]! - d[1]!)).toBeLessThan(1e-9);
        expect(Math.abs(d[1]! - d[2]!)).toBeLessThan(1e-9);
      });
  it("바깥 정삼각형 꼭짓점은 삼각형 밖에 있다", () => {
    const T: [P2, P2, P2] = [[0, 0], [4, 0], [1, 3]];
    const { apexes } = napoleon(T, true);
    expect(apexes[0]![1]).toBeLessThan(0); // 밑변 AB 아래쪽
  });
});

describe("픽의 정리", () => {
  const shapes: P2[][] = [
    [[0, 0], [4, 0], [4, 3], [0, 3]],
    [[1, 1], [7, 2], [6, 5], [3, 6], [2, 4]],
    [[0, 0], [5, 1], [2, 4]],
    [[0, 0], [6, 0], [6, 4], [3, 2], [0, 4]],
  ];
  for (const P of shapes)
    it(`${JSON.stringify(P)}: A = I + B/2 − 1`, () => {
      expect(isSimple(P)).toBe(true);
      expect(shoelace(P)).toBeCloseTo(interiorPoints(P).length + boundaryPoints(P) / 2 - 1, 9);
    });
  it("꼬인 다각형을 알아챈다", () => {
    expect(isSimple([[0, 0], [4, 4], [4, 0], [0, 4]])).toBe(false);
  });
});

describe("수학 정리 상자 이름", () => {
  const cases: Array<[string, string]> = [
    ["중심극한정리", "clt"],
    ["뷔퐁의 바늘", "buffon"],
    ["바젤 문제", "basel"],
    ["대수학의 기본 정리", "fta"],
    ["나폴레옹 정리", "napoleon"],
    ["픽의 정리", "pick"],
    ["Central limit theorem", "clt"],
    ["Pick's theorem", "pick"],
  ];
  for (const [text, preset] of cases)
    it(text, () => {
      const m = parseSim(text);
      expect(m?.app).toBe("theorem");
      expect(m?.preset).toBe(preset);
    });
});

describe("검토 뒤 고친 것", () => {
  it("픽: 꼭짓점이 다른 변 위에 있거나 한 줄이면 단순 다각형이 아니다", () => {
    // (2,0)이 변 (0,0)–(4,0) 위에 닿는 다각형
    expect(isSimple([[0, 0], [4, 0], [4, 3], [2, 0]])).toBe(false);
    // 한 줄로 늘어선 점
    expect(isSimple([[0, 0], [2, 0], [4, 0]])).toBe(false);
    // 보통 삼각형·사각형은 그대로
    expect(isSimple([[0, 0], [4, 0], [0, 3]])).toBe(true);
    expect(isSimple([[0, 0], [4, 0], [4, 3], [0, 3]])).toBe(true);
  });
  it("뷔퐁: 줄 높이가 정수배가 아닌 칸(폰 폭)에서도 π 추정이 치우치지 않는다", () => {
    const L = 0.8;
    const n = 200_000;
    const hits = throwNeedles(n, L, 10, 5.4, 7).filter((d) => d.hit).length;
    expect(Math.abs(buffonPi(L, n, hits) - Math.PI)).toBeLessThan(0.03);
  });
});
