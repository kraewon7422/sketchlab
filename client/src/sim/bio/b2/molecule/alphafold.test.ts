import { describe, expect, it } from "vitest";
import type { V3 } from "../three";
import { alignSeq, assignSS, bestPartner, contactFraction, covariation, distMatrix, foldCoords, foldFit, foldStep, handedness, makeFold, plddtBand, precision, simulateMsa, SWEEPS_PER_PASS, topPairs } from "./alphafold";
import { superpose, toV3 } from "./protein";
import { AF_MODELS, PROTEINS } from "./proteinData";

const model = (k: string) => AF_MODELS.find((m) => m.key === k)!;
const exp = (k: string) => PROTEINS.find((p) => p.key === k)!.chains[0]!;

describe("거리 지도", () => {
  it("대칭이고 대각은 0, 이웃 Cα는 3.8 Å 근처", () => {
    for (const m of AF_MODELS) {
      const p = toV3(m.ca);
      const n = p.length;
      const D = distMatrix(p);
      let bad = 0;
      for (let i = 0; i < n; i++) {
        expect(D[i * n + i]).toBe(0);
        for (let j = 0; j < n; j++) expect(D[i * n + j]).toBe(D[j * n + i]);
        // 좌표가 0.1 Å로 반올림돼 있다. GFP는 cis 펩타이드(P89) 한 곳이 3 Å, 프로인슐린은 신뢰도 낮은 부분에서 몇 곳이 3.1–3.4 Å
        if (i > 0 && Math.abs(D[i * n + i - 1]! - 3.8) > 0.25) bad++;
      }
      expect(bad).toBeLessThanOrEqual(m.key === "proinsulin" ? 5 : 1);
    }
  });
  it("Cα로 어림한 2차 구조가 실험 구조(PDB) 기록과 대체로 맞는다", () => {
    for (const k of ["myoglobin", "gfp"]) {
      const m = model(k);
      const ss = assignSS(toV3(m.ca));
      const e = exp(k);
      const al = alignSeq(m.seq, e.seq);
      const ok = al.filter(([a, b]) => ss[a] === e.ss[b]).length;
      expect(ok / al.length).toBeGreaterThan(0.75);
    }
  });
});

describe("예시 MSA · 공진화", () => {
  it("같은 씨앗이면 같은 정렬, 다른 씨앗이면 다른 정렬", () => {
    const m = model("myoglobin");
    const D = distMatrix(toV3(m.ca));
    const a = simulateMsa(m.seq, D, 40, 3);
    const b = simulateMsa(m.seq, D, 40, 3);
    const c = simulateMsa(m.seq, D, 40, 4);
    expect(a.seqs).toEqual(b.seqs);
    expect(a.seqs).not.toEqual(c.seqs);
    expect(a.seqs.length).toBe(40);
    expect(a.seqs[0]).toBe(m.seq);
    for (const s of a.seqs) expect(s.length).toBe(m.seq.length);
  });
  it("공진화 상위 L/2 쌍은 실제 접촉이 무작위보다 훨씬 많다 (여러 씨앗)", () => {
    for (const k of ["myoglobin", "gfp"]) {
      const m = model(k);
      const n = m.seq.length;
      const D = distMatrix(toV3(m.ca));
      const base = contactFraction(D, n);
      for (const seed of [1, 2, 3]) {
        const C = covariation(simulateMsa(m.seq, D, 40, seed).seqs);
        const pr = precision(topPairs(C, n, Math.floor(n / 2)), D, n);
        expect(pr).toBeGreaterThan(0.4);
        expect(pr).toBeGreaterThan(10 * base);
      }
    }
  });
  it("공진화 점수는 대칭, 가장 짝이 되는 열은 자기 자신 근처가 아니다", () => {
    const m = model("myoglobin");
    const n = m.seq.length;
    const C = covariation(simulateMsa(m.seq, distMatrix(toV3(m.ca)), 40, 1).seqs);
    for (let i = 0; i < n; i += 7) for (let j = 0; j < n; j += 5) expect(C[i * n + j]).toBeCloseTo(C[j * n + i]!, 12);
    const p = bestPartner(C, n, 30);
    expect(Math.abs(p.j - 30)).toBeGreaterThanOrEqual(6);
  });
});

describe("거리 맞추기 접기", () => {
  const run = (k: string, seed: number) => {
    const target = toV3(model(k).ca);
    const f = makeFold(target, seed);
    const per: number[] = [];
    while (f.pass < 3) {
      foldStep(f, SWEEPS_PER_PASS);
      per.push(foldFit(f, target).rmsd);
    }
    return { f, target, per };
  };
  it("미오글로빈: 재활용 3번 뒤 RMSD < 4 Å, 회차마다 좋아지고, 거울상이 아니다", () => {
    for (const seed of [1, 2, 5]) {
      const { f, target, per } = run("myoglobin", seed);
      expect(per[2]!).toBeLessThan(4);
      expect(per[2]!).toBeLessThanOrEqual(per[0]! + 1e-9);
      const mir = target.map((q): V3 => [-q[0], q[1], q[2]]);
      const rm = superpose(mir, foldCoords(f)).rmsd;
      expect(rm).toBeGreaterThan(per[2]! + 3);
      expect(handedness(f)).toBeGreaterThan(0.9);
    }
  });
  it("GFP(238 잔기)도 접힌다 — 한 틱(1 sweep)이 8 ms 안", () => {
    const target = toV3(model("gfp").ca);
    const f = makeFold(target, 1);
    foldStep(f, 3); // JIT 데우기
    const ts: number[] = [];
    for (let k = 0; k < 20; k++) {
      const t = performance.now();
      foldStep(f, 1);
      ts.push(performance.now() - t);
    }
    ts.sort((a, b) => a - b);
    expect(ts[10]!).toBeLessThan(8);
    while (f.pass < 3) foldStep(f, 10);
    expect(foldFit(f, target).rmsd).toBeLessThan(4);
  });
});

describe("실험 구조 겹치기", () => {
  it("서열 정렬로 번호를 맞추면 AF 모델과 실험 구조의 Cα RMSD가 작다", () => {
    for (const [k, max] of [
      ["myoglobin", 2],
      ["gfp", 2],
    ] as const) {
      const m = model(k);
      const e = exp(k);
      const al = alignSeq(m.seq, e.seq);
      expect(al.length).toBe(e.seq.length);
      const a = toV3(m.ca);
      const b = toV3(e.ca);
      expect(superpose(al.map(([i]) => a[i]!), al.map(([, j]) => b[j]!)).rmsd).toBeLessThan(max);
    }
    // 미오글로빈: AF 칸 i+1 ↔ 1MBN 칸 i
    expect(alignSeq(model("myoglobin").seq, exp("myoglobin").seq).every(([a, b]) => a === b + 1)).toBe(true);
  });
  it("pLDDT 띠 경계", () => {
    expect([95, 90, 89.9, 70, 69, 50, 49].map(plddtBand)).toEqual([0, 0, 1, 1, 2, 2, 3]);
  });
});
