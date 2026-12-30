import { describe, expect, it } from "vitest";
import type { V3 } from "../three";
import { cartoon, extent, plddtColor, spline, superpose, toV3 } from "./protein";
import { AF_MODELS, PROTEINS } from "./proteinData";

describe("단백질 자료", () => {
  it("6개 구조 · 이웃 Cα 거리는 3.8 Å 근처 (사슬이 끊기지 않았다)", () => {
    expect(PROTEINS.map((p) => p.key)).toEqual(["trpcage", "insulin", "ubiquitin", "myoglobin", "gfp", "hemoglobin"]);
    for (const p of PROTEINS)
      for (const c of p.chains) {
        const v = toV3(c.ca);
        expect(v.length).toBe(c.seq.length);
        expect(c.ss.length).toBe(c.seq.length);
        let bad = 0;
        for (let i = 1; i < v.length; i++) {
          const d = Math.hypot(v[i]![0] - v[i - 1]![0], v[i]![1] - v[i - 1]![1], v[i]![2] - v[i - 1]![2]);
          if (d < 3.4 || d > 4.3) bad++;
        }
        // GFP는 발색단(65–67)과 끝부분 몇 곳이 조금 벗어난다
        expect(bad).toBeLessThanOrEqual(p.key === "gfp" ? 4 : 0);
      }
  });
  it("알려진 사실: 인슐린 이황화 결합 3개, 헤모글로빈 사슬 4개·헴 4개, 미오글로빈 대부분 나선", () => {
    const by = (k: string) => PROTEINS.find((p) => p.key === k)!;
    expect(by("insulin").ssbond.length).toBe(3);
    expect(by("hemoglobin").chains.length).toBe(4);
    expect(by("hemoglobin").het.filter((h) => h.name === "HEM").length).toBe(4);
    const mb = by("myoglobin").chains[0]!;
    expect(mb.ss.split("").filter((s) => s === "H").length / mb.ss.length).toBeGreaterThan(0.7);
    const gfp = by("gfp").chains[0]!;
    expect(gfp.ss.split("").filter((s) => s === "E").length / gfp.ss.length).toBeGreaterThan(0.4);
  });
  it("AlphaFold 모델: pLDDT 0–100, 서열 길이와 같다", () => {
    for (const m of AF_MODELS) {
      expect(m.plddt.length).toBe(m.seq.length);
      expect(Math.min(...m.plddt)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...m.plddt)).toBeLessThanOrEqual(100);
    }
  });
});

describe("기하", () => {
  it("곡선은 잔기 점을 지난다", () => {
    const p: V3[] = [[0, 0, 0], [1, 2, 0], [3, 1, 1], [4, 4, 2]];
    const s = spline(p, 4);
    expect(s.length).toBe(13);
    for (let i = 0; i < p.length; i++) for (let k = 0; k < 3; k++) expect(s[i * 4]![k]).toBeCloseTo(p[i]![k]!, 9);
  });
  it("카툰: 나선·병풍은 띠, 고리는 관", () => {
    const mb = PROTEINS.find((p) => p.key === "ubiquitin")!.chains[0]!;
    const prims = cartoon(toV3(mb.ca), mb.ss, { color: () => "#888888", sub: 3 });
    expect(prims.some((p) => p.k === "face")).toBe(true);
    expect(prims.some((p) => p.k === "rod" && p.r < 0.5)).toBe(true);
  });
  it("겹치기: 돌리고 옮긴 사본은 RMSD 0으로 돌아온다 (거울상은 아니다)", () => {
    const A = toV3(PROTEINS.find((p) => p.key === "ubiquitin")!.chains[0]!.ca);
    const th = 1.1;
    const B = A.map((p): V3 => [Math.cos(th) * p[0] - Math.sin(th) * p[1] + 5, Math.sin(th) * p[0] + Math.cos(th) * p[1] - 3, p[2] + 7]);
    expect(superpose(A, B).rmsd).toBeLessThan(1e-6);
    const M = A.map((p): V3 => [-p[0], p[1], p[2]]);
    expect(superpose(A, M).rmsd).toBeGreaterThan(3);
  });
  it("겹치기는 거울상·엉망인 짝에서도 가장 좋은 회전을 고른다 (무작위 회전 2000개보다 나쁘지 않다)", () => {
    const A = toV3(PROTEINS.find((p) => p.key === "trpcage")!.chains[0]!.ca);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const cases: V3[][] = [
      A.map((p): V3 => [-p[0], p[2], p[1]]), // 거울상 + 돌림
      A.map((_p, i): V3 => A[(i * 7) % A.length]!), // 순서 섞기
      A.map((): V3 => [rnd() * 20 - 10, rnd() * 20 - 10, rnd() * 20 - 10]),
    ];
    // 문제가 됐던 꼴: S = −10 × 순환 치환 행렬 (거울상 쪽 고유값이 더 크다)
    const P: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
    cases.push(P.map((p): V3 => [-p[1] * 10, -p[2] * 10, -p[0] * 10]));
    const As = [A, A, A, P];
    cases.forEach((B, k) => {
      const AA = As[k]!;
      const got = superpose(AA, B).rmsd;
      let best = Infinity;
      for (let t = 0; t < 2000; t++) {
        // 무작위 단위 사원수 → 회전
        const q = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5];
        const l = Math.hypot(...q);
        const [w, x, y, z] = q.map((v) => v / l) as [number, number, number, number];
        const R = [
          [w * w + x * x - y * y - z * z, 2 * (x * y - w * z), 2 * (x * z + w * y)],
          [2 * (x * y + w * z), w * w - x * x + y * y - z * z, 2 * (y * z - w * x)],
          [2 * (x * z - w * y), 2 * (y * z + w * x), w * w - x * x - y * y + z * z],
        ];
        const ca = AA.reduce((s, p) => [s[0] + p[0] / AA.length, s[1] + p[1] / AA.length, s[2] + p[2] / AA.length], [0, 0, 0]);
        const cb = B.reduce((s, p) => [s[0] + p[0] / B.length, s[1] + p[1] / B.length, s[2] + p[2] / B.length], [0, 0, 0]);
        let e = 0;
        B.forEach((p, i) => {
          const d = [p[0] - cb[0]!, p[1] - cb[1]!, p[2] - cb[2]!];
          for (let r = 0; r < 3; r++) {
            const v = R[r]![0]! * d[0]! + R[r]![1]! * d[1]! + R[r]![2]! * d[2]! + ca[r]! - AA[i]![r]!;
            e += v * v;
          }
        });
        best = Math.min(best, Math.sqrt(e / B.length));
      }
      expect(got, `case ${k}`).toBeLessThanOrEqual(best + 1e-6);
    });
  });
  it("AlphaFold 미오글로빈 예측은 1958년 실험 구조(1MBN)와 2 Å 안쪽으로 겹친다", () => {
    const exp = toV3(PROTEINS.find((p) => p.key === "myoglobin")!.chains[0]!.ca);
    // 실험 구조는 잔기 1부터, AlphaFold(UniProt)는 메싸이오닌 0번이 앞에 하나 더 있다
    const af = toV3(AF_MODELS.find((m) => m.key === "myoglobin")!.ca).slice(1, 1 + exp.length);
    const r = superpose(exp, af).rmsd;
    expect(r).toBeLessThan(2);
    expect(extent(exp)).toBeGreaterThan(15);
    expect(plddtColor(95)).toBe("#0053D6");
  });
});
