import { describe, expect, it } from "vitest";
import { parseStandard, Runner, runToHalt, TM_PRESETS, toStandard } from "./turing";

const preset = (k: string) => {
  const p = TM_PRESETS.find((x) => x.key === k);
  if (!p) throw new Error(k);
  return p;
};

describe("튜링 기계", () => {
  it("표준 표기를 읽고 다시 쓴다", () => {
    const s = "1RB1LB_1LA1RH";
    expect(toStandard(parseStandard(s))).toBe(s);
  });

  it("바쁜 비버 BB(2)·BB(3)·BB(4) — 걸음 수와 1의 개수", () => {
    expect(runToHalt(preset("bb2").machine)).toMatchObject({ steps: 6, ones: 4, halted: true });
    expect(runToHalt(preset("bb3").machine)).toMatchObject({ steps: 21, ones: 5, halted: true });
    expect(runToHalt(preset("bb3s").machine)).toMatchObject({ steps: 14, ones: 6, halted: true });
    expect(runToHalt(preset("bb4").machine)).toMatchObject({ steps: 107, ones: 13, halted: true });
  });

  it("바쁜 비버 BB(5) — 끝까지 47,176,870걸음 · 1이 4098개", () => {
    const r = runToHalt(preset("bb5").machine);
    expect(r.steps).toBe(47_176_870);
    expect(r.ones).toBe(4098);
    expect(r.halted).toBe(true);
    expect(r.width).toBeGreaterThan(12000); // 테이프가 양쪽으로 자랐다
  });

  it("조금씩 나눠 돌려도 결과가 같다 (테이프 늘리기)", () => {
    const r = new Runner(preset("bb4").machine, [], 8);
    while (!r.halted) r.run(3);
    expect(r.steps).toBe(107);
    expect(r.ones()).toBe(13);
  });

  it("이진수 1011 + 1 = 1100", () => {
    const p = preset("inc");
    const r = new Runner(p.machine, p.input);
    r.run(1000);
    expect(r.halted && !r.stuck).toBe(true);
    expect([0, 1, 2, 3].map((i) => p.machine.symbols[r.read(i)]).join("")).toBe("1100");
  });

  it("단항 덧셈 111+11 = 11111", () => {
    const p = preset("unary");
    const r = new Runner(p.machine, p.input);
    r.run(1000);
    expect(r.halted && !r.stuck).toBe(true);
    expect(r.ones()).toBe(5);
    expect([0, 1, 2, 3, 4, 5].map((i) => p.machine.symbols[r.read(i)]).join("")).toBe("11111_");
  });

  it("회문 판별 — 예/아니오 상태로 멈춘다", () => {
    const p = preset("pal");
    const yes = p.machine.states.indexOf("yes");
    const no = p.machine.states.indexOf("no");
    const check = (word: string) => {
      const r = new Runner(p.machine, [...word].map((c) => (c === "a" ? 1 : 2)));
      // 멈춤 상태로 들어가는 칸은 next = yes/no 이고 그 상태의 규칙은 없다 → 한 걸음 더 하면 stuck
      r.run(10000);
      return r.state;
    };
    expect(check("abba")).toBe(yes);
    expect(check("abbbba")).toBe(yes);
    expect(check("abab")).toBe(no);
    expect(check("a")).toBe(yes);
  });
});
