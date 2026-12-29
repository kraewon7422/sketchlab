import { describe, expect, it } from "vitest";
import { CODE, classify, complementDNA, hBonds, mutate, SAMPLES, STOPS, toRNA, translate } from "./codon";
import { helix, B_DNA } from "./dna";
import { runCable, runHH, runSynapse, spikeTimes, steady, HH } from "./hh";
import { alleleFreq, fates, hwGenotypes, meanHet, simulate, step, type HwParams } from "./hw";
import { chiSquare, crossMany, expected, gammaQ, GENES, gametes, genoText, intRatio, MODE_GENES, type Genotype } from "./mendel";
import { fitStandard, gelRange, LADDER, laneMatches, makePuzzle, mobility, pcrCurve, strandCounts } from "./pcr";

describe("유전 암호", () => {
  it("코돈 64개 · 종결 코돈 3개 · AUG = Met", () => {
    expect(Object.keys(CODE)).toHaveLength(64);
    expect(Object.entries(CODE).filter(([, a]) => a === "*").map(([c]) => c).sort()).toEqual([...STOPS].sort());
    expect(CODE.AUG).toBe("M");
    expect(CODE.UGG).toBe("W");
    // 아미노산 20종 + 종결
    expect(new Set(Object.values(CODE)).size).toBe(21);
    // 류신·세린·아르지닌은 코돈 6개
    for (const a of ["L", "S", "R"]) expect(Object.values(CODE).filter((x) => x === a)).toHaveLength(6);
  });
  it("실제 유전자 앞부분 번역 (NCBI 단백질과 같다)", () => {
    expect(translate(toRNA(SAMPLES[0]!.dna)).protein).toBe("MVHLTPEEKSAVTALWGKVNVDEVGGEALG");
    expect(translate(toRNA(SAMPLES[1]!.dna)).protein).toBe("MALWMRLLPLLALLALWGPDPAAA");
    expect(translate(toRNA(SAMPLES[2]!.dna)).protein).toBe("MSKGEELFTGVVPILVELDGDVNG");
  });
  it("돌연변이 종류", () => {
    const ref = SAMPLES[0]!.dna;
    // 낫 모양 적혈구: c.20A>T → Glu6Val
    const sickle = classify(ref, mutate(ref, "sub", 19, "T"));
    expect(sickle.cls).toBe("missense");
    expect([sickle.from, sickle.to, sickle.at]).toEqual(["E", "V", 6]);
    // 침묵: CTG→CTC (Leu)
    expect(classify(ref, mutate(ref, "sub", 11, "C")).cls).toBe("silent");
    // 넌센스: AAG(Lys)→TAG
    expect(classify(ref, mutate(ref, "sub", 24, "T")).cls).toBe("nonsense");
    // 틀 이동: 염기 하나 삽입·결실
    expect(classify(ref, mutate(ref, "ins", 10, "A")).cls).toBe("frameshift");
    expect(classify(ref, mutate(ref, "del", 10)).cls).toBe("frameshift");
    // 세 개 빼면 틀 유지
    expect(classify(ref, mutate(mutate(mutate(ref, "del", 9), "del", 9), "del", 9)).cls).toBe("inframe");
    expect(classify(ref, ref).cls).toBe("none");
  });
  it("상보 염기 · 수소 결합 수", () => {
    expect(complementDNA("ATGC")).toBe("TACG");
    expect(hBonds("A")).toBe(2);
    expect(hBonds("G")).toBe(3);
  });
});

describe("DNA 이중 나선", () => {
  it("B형: 한 바퀴 10.5 bp · 3.4 Å · 큰 홈이 작은 홈보다 넓다", () => {
    const h = helix("ATGCGTACGTTAGC");
    expect(h.length).toBe(14);
    const d = h[10]!.z - h[0]!.z;
    expect(d).toBeCloseTo(10 * B_DNA.rise, 6);
    // 10.5 bp 뒤 같은 각도
    const turn = (B_DNA.twist * 10.5) % 360;
    expect(Math.min(turn, 360 - turn)).toBeLessThan(1e-6);
    expect(B_DNA.minorDeg).toBeLessThan(180);
  });
});

describe("PCR · 전기 영동", () => {
  it("이상적이면 2ⁿ배", () => {
    const c = pcrCurve(1, 30, 1);
    expect(c[30]).toBe(2 ** 30);
    expect(pcrCurve(5, 10, 1)[10]).toBe(5 * 1024);
  });
  it("정체기: K를 넘지 않는다", () => {
    const c = pcrCurve(100, 40, 0.95, 1e9);
    expect(c[40]!).toBeLessThanOrEqual(1e9 * 1.001);
    expect(c[40]!).toBeGreaterThan(0.9e9);
  });
  it("표적 길이 가닥: 2ⁿ − 2n 이중 가닥", () => {
    for (const n of [1, 2, 3, 5, 10]) {
      const s = strandCounts(n);
      expect(s.original + s.long + s.short).toBe(2 ** (n + 1));
      expect(s.long).toBe(2 * n);
      expect(s.short).toBe(2 ** (n + 1) - 2 * n - 2);
    }
    expect(strandCounts(3).exactDuplex).toBe(2);
  });
  it("이동 거리는 log(bp)에 직선 (분해 범위 안)", () => {
    const [lo, hi] = gelRange(2);
    expect(lo).toBeCloseTo(100, 0);
    expect(hi).toBeCloseTo(2000, 0);
    const pts = [150, 200, 300, 500, 800, 1200, 1500].map((bp) => ({ bp, d: mobility(bp, 2) }));
    const fit = fitStandard(pts);
    expect(fit.r2).toBeGreaterThan(0.999);
    expect(fit.b).toBeLessThan(0);
    // 작은 조각이 더 멀리
    expect(mobility(100, 1.5)).toBeGreaterThan(mobility(1000, 1.5));
    // 표준 곡선으로 모르는 띠 크기 맞히기 (±3%)
    const lad = LADDER.filter((b) => b >= 200 && b <= 1517).map((bp) => ({ bp, d: mobility(bp, 2) }));
    const f = fitStandard(lad);
    const est = 10 ** (f.a + f.b * mobility(437, 2));
    expect(Math.abs(est - 437) / 437).toBeLessThan(0.03);
  });
  it("퍼즐: 정답 레인만 맞는다", () => {
    for (let seed = 1; seed < 40; seed++) {
      for (const kind of ["crime", "paternity"] as const) {
        const p = makePuzzle(kind, seed);
        const cand = p.lanes.filter((l) => /^[SF]\d$/.test(l.id));
        expect(cand.length).toBe(3);
        expect(laneMatches(p, p.answer)).toBe(true);
        for (const l of cand) if (l.id !== p.answer) expect(laneMatches(p, l.id), `${kind} ${seed} ${l.id}`).toBe(false);
      }
    }
  });
});

describe("멘델 교배", () => {
  const defs = (m: keyof typeof MODE_GENES) => MODE_GENES[m].map((k) => GENES[k]);
  it("Rr × Rr → 3:1, 유전자형 1:2:1", () => {
    const e = expected(defs("mono"), [[0, 1]], [[0, 1]]);
    expect(intRatio(e.map((c) => c.p))).toEqual([3, 1]);
  });
  it("RrYy × RrYy → 9:3:3:1, 생식세포 4종", () => {
    const g: Genotype = [[0, 1], [0, 1]];
    expect(gametes(g)).toHaveLength(4);
    expect(intRatio(expected(defs("di"), g, g).map((c) => c.p))).toEqual([9, 3, 3, 1]);
  });
  it("삼성 잡종 → 27:9:9:9:3:3:3:1", () => {
    const g: Genotype = [[0, 1], [0, 1], [0, 1]];
    expect(intRatio(expected(defs("tri"), g, g).map((c) => c.p)).sort((a, b) => b - a)).toEqual([27, 9, 9, 9, 3, 3, 3, 1]);
  });
  it("검정 교배 Rr × rr → 1:1", () => {
    expect(intRatio(expected(defs("mono"), [[0, 1]], [[1, 1]]).map((c) => c.p))).toEqual([1, 1]);
  });
  it("불완전 우성 RW × RW → 붉은 1 : 분홍 2 : 흰 1", () => {
    expect(intRatio(expected(defs("incomplete"), [[0, 1]], [[0, 1]]).map((c) => c.p))).toEqual([1, 2, 1]);
  });
  it("ABO: Iᴬi × Iᴮi → A:B:AB:O = 1:1:1:1", () => {
    const e = expected(defs("abo"), [[0, 2]], [[1, 2]]);
    expect(e.map((c) => c.key[0])).toEqual([0, 1, 2, 3]);
    expect(intRatio(e.map((c) => c.p))).toEqual([1, 1, 1, 1]);
  });
  it("반성 유전: XᴿXʳ × XᴿY → 딸은 모두 붉은 눈, 아들은 반반", () => {
    const e = expected(defs("xlinked"), [[0, 1]], [[0, -1]]);
    // key = [성별, 눈]
    const p = (sex: number, eye: number) => e.find((c) => c.key[0] === sex && c.key[1] === eye)?.p ?? 0;
    expect(p(0, 0)).toBeCloseTo(0.5);
    expect(p(0, 1)).toBe(0);
    expect(p(1, 0)).toBeCloseTo(0.25);
    expect(p(1, 1)).toBeCloseTo(0.25);
    expect(genoText(defs("xlinked"), [[0, -1]])).toBe("XᴿY");
  });
  it("많이 교배하면 기대 비율로 수렴 · χ² 검정", () => {
    const g: Genotype = [[0, 1], [0, 1]];
    const d = defs("di");
    const e = expected(d, g, g).map((c) => c.p);
    const obs = crossMany(d, g, g, 16000, 7);
    obs.forEach((o, i) => expect(Math.abs(o / 16000 - e[i]!)).toBeLessThan(0.015));
    // 같은 씨앗이면 같은 결과
    expect(crossMany(d, g, g, 500, 3)).toEqual(crossMany(d, g, g, 500, 3));
    // 9:3:3:1 데이터를 1:1:1:1로 검정하면 기각
    expect(chiSquare(obs, [0.25, 0.25, 0.25, 0.25]).p).toBeLessThan(1e-6);
  });
  it("χ² p 값 (표와 같다)", () => {
    expect(gammaQ(0.5, 3.841 / 2)).toBeCloseTo(0.05, 3);
    expect(gammaQ(1.5, 7.815 / 2)).toBeCloseTo(0.05, 3);
    expect(chiSquare([315, 108, 101, 32], [9 / 16, 3 / 16, 3 / 16, 1 / 16]).chi2).toBeCloseTo(0.47, 2); // 멘델의 실제 완두 데이터
  });
});

describe("하디–바인베르크 · 부동", () => {
  const base: HwParams = { p0: 0.3, N: 100, gens: 100, reps: 1, s: 0, h: 0.5, u: 0, m: 0, pm: 0.5, event: "none", Nb: 10, seed: 1 };
  it("p² + 2pq + q² = 1, 무작위 교배 한 번이면 평형", () => {
    for (const p of [0, 0.1, 0.37, 0.5, 0.9, 1]) {
      const [AA, Aa, aa] = hwGenotypes(p);
      expect(AA + Aa + aa).toBeCloseTo(1, 12);
      expect(alleleFreq(AA, Aa)).toBeCloseTo(p, 12);
    }
    // 처음 유전자형이 평형이 아니어도 (AA 0.5, aa 0.5) 한 세대 뒤엔 p², 2pq, q²
    const p = alleleFreq(0.5, 0);
    expect(hwGenotypes(p)).toEqual([0.25, 0.5, 0.25]);
  });
  it("힘이 없으면 p는 그대로 (안정)", () => {
    let p = 0.3;
    for (let g = 0; g < 1000; g++) p = step(p, base);
    expect(p).toBeCloseTo(0.3, 12);
  });
  it("열성 해로운 형질에 대한 선택은 q를 줄인다 · 이주는 pm으로 끈다", () => {
    let p = 0.5;
    for (let g = 0; g < 50; g++) p = step(p, { ...base, s: 0.5, h: 0 });
    expect(p).toBeGreaterThan(0.9);
    let p2 = 0.1;
    for (let g = 0; g < 500; g++) p2 = step(p2, { ...base, m: 0.05, pm: 0.8 });
    expect(p2).toBeCloseTo(0.8, 6);
  });
  it("부동: 고정 확률 ≈ p₀, 평균 이형접합도는 (1 − 1/2N)ᵗ로 준다", () => {
    const P: HwParams = { ...base, p0: 0.3, N: 20, gens: 400, reps: 2000, seed: 11 };
    const run = simulate(P);
    const f = fates(run, 400);
    expect(f.poly).toBeLessThan(20);
    expect(Math.abs(f.fixed / P.reps - 0.3)).toBeLessThan(0.035);
    const P2: HwParams = { ...P, N: 50, gens: 40, reps: 3000, seed: 5 };
    const r2 = simulate(P2);
    const H0 = 2 * 0.3 * 0.7;
    expect(meanHet(r2, 40) / (H0 * (1 - 1 / 100) ** 40)).toBeCloseTo(1, 1);
  });
  it("병목·창시자: 작은 집단에서 더 크게 흔들린다", () => {
    const spread = (P: HwParams, g: number) => {
      const r = simulate(P);
      const v = r.lines.map((L) => L[g]!);
      const m = v.reduce((a, b) => a + b, 0) / v.length;
      return v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length;
    };
    const big = { ...base, N: 1000, gens: 30, reps: 300, p0: 0.5 };
    expect(spread({ ...big, event: "founder", Nb: 5 }, 1)).toBeGreaterThan(10 * spread(big, 1));
    expect(spread({ ...big, event: "bottleneck", Nb: 5 }, 20)).toBeGreaterThan(5 * spread(big, 20));
  });
});

describe("호지킨–헉슬리", () => {
  it("휴지 전위 −65 mV에서 가만히 있다", () => {
    const r = runHH({ stims: [], T: 20 });
    expect(Math.max(...r.V)).toBeLessThan(-64.5);
    expect(Math.min(...r.V)).toBeGreaterThan(-65.5);
    const s = steady(-65);
    expect(s.m).toBeCloseTo(0.053, 2);
    expect(s.h).toBeCloseTo(0.596, 2);
    expect(s.n).toBeCloseTo(0.318, 2);
  });
  it("역치를 넘으면 정점 ≈ +40 mV, 못 넘으면 스파이크 없음 (실무율)", () => {
    const big = runHH({ stims: [{ t: 1, dur: 1, amp: 10 }], T: 20 });
    const peak = Math.max(...big.V);
    expect(peak).toBeGreaterThan(30);
    expect(peak).toBeLessThan(50);
    expect(Math.min(...big.V.slice(1000))).toBeLessThan(-70); // 과분극 (E_K 쪽으로)
    const small = runHH({ stims: [{ t: 1, dur: 1, amp: 3 }], T: 20 });
    expect(Math.max(...small.V)).toBeLessThan(-40);
    // 자극을 더 세게 해도 정점은 거의 같다
    const huge = runHH({ stims: [{ t: 1, dur: 1, amp: 40 }], T: 20 });
    expect(Math.abs(Math.max(...huge.V) - peak)).toBeLessThan(8);
  });
  it("불응기: 3 ms 뒤 같은 자극엔 스파이크가 없고 20 ms 뒤엔 있다", () => {
    const near = runHH({ stims: [{ t: 1, dur: 1, amp: 10 }, { t: 4, dur: 1, amp: 10 }], T: 30 });
    expect(spikeTimes(near)).toHaveLength(1);
    const far = runHH({ stims: [{ t: 1, dur: 1, amp: 10 }, { t: 21, dur: 1, amp: 10 }], T: 40 });
    expect(spikeTimes(far)).toHaveLength(2);
  });
  it("TTX(Na⁺ 차단)면 스파이크 없음", () => {
    expect(spikeTimes(runHH({ stims: [{ t: 1, dur: 1, amp: 20 }], T: 20, na: 0 }))).toHaveLength(0);
    expect(HH.ENa).toBe(50);
  });
  it("오징어 거대 축삭(476 μm, 18.5 °C) 전도 속도 ≈ 18.8 m/s (HH 1952 Part V 계산값)", () => {
    const r = runCable({ d: 476, myelin: false, L: 60, T: 5, rec: 1, temp: 18.5 });
    expect(r.v).toBeGreaterThan(17);
    expect(r.v).toBeLessThan(20.5);
  });
  it("민말이집 속도 ∝ √지름, 말이집이면 훨씬 빠르다", () => {
    const a = runCable({ d: 10, myelin: false, L: 10, T: 8, temp: 18.5, rec: 1 });
    const b = runCable({ d: 40, myelin: false, L: 20, T: 8, temp: 18.5, rec: 1 });
    expect(b.v / a.v).toBeGreaterThan(1.7);
    expect(b.v / a.v).toBeLessThan(2.3);
    const my = runCable({ d: 10, myelin: true, L: 30, T: 4, temp: 18.5, rec: 1 });
    expect(my.v).toBeGreaterThan(5 * a.v);
  });
});

describe("시냅스", () => {
  const base = { spikes: [5], inhib: false, ca: 2, receptor: 1, clearance: 1, T: 60 };
  it("EPSP 하나는 역치 아래, 빨리 여러 번이면 시간적 가중으로 활동 전위", () => {
    const one = runSynapse(base);
    const peak = Math.max(...one.V);
    expect(peak).toBeGreaterThan(-68);
    expect(peak).toBeLessThan(-50);
    expect(one.post).toHaveLength(0);
    const many = runSynapse({ ...base, spikes: [5, 8, 11, 14] });
    expect(many.post.length).toBeGreaterThan(0);
  });
  it("억제성(GABA)이면 과분극 · 수용체 차단이면 작아진다", () => {
    expect(Math.min(...runSynapse({ ...base, inhib: true }).V)).toBeLessThan(-70.5);
    const blocked = runSynapse({ ...base, receptor: 0.2 });
    expect(Math.max(...blocked.V)).toBeLessThan(Math.max(...runSynapse(base).V));
  });
});
