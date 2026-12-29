import { expect, it } from "vitest";
import { parseSim } from "../apps";

it("원자핵 · 태양 전지 별칭 → 그 세부 화면 (초신성은 천문학)", () => {
  const cases: Array<[string, string]> = [
    ["핵·천체", "nuclear"],
    ["원자핵", "nuclear"],
    ["핵물리", "nuclear"],
    ["nuclear physics", "nuclear"],
    ["핵분열", "nuclear/fission"],
    ["핵 분열", "nuclear/fission"],
    ["연쇄 반응", "nuclear/fission"],
    ["nuclear fission", "nuclear/fission"],
    ["chain reaction", "nuclear/fission"],
    ["핵융합", "nuclear/fusion"],
    ["nuclear fusion", "nuclear/fusion"],
    ["D-T fusion", "nuclear/fusion"],
    ["양성자-양성자 연쇄", "nuclear/fusion:pp"],
    ["pp 연쇄", "nuclear/fusion:pp"],
    ["proton-proton chain", "nuclear/fusion:pp"],
    ["pp chain", "nuclear/fusion:pp"],
    ["로슨 조건", "nuclear/fusion:lawson"],
    ["Lawson criterion", "nuclear/fusion:lawson"],
    ["핵전지", "nuclear/battery"],
    ["원자력 전지", "nuclear/battery"],
    ["베타볼타 전지", "nuclear/battery"],
    ["RTG", "nuclear/battery"],
    ["radioisotope thermoelectric generator", "nuclear/battery"],
    ["betavoltaic", "nuclear/battery"],
    ["nuclear battery", "nuclear/battery"],
    ["초신성", "supernova"],
    ["초신성 폭발", "supernova"],
    ["supernova", "supernova"],
    ["찬드라세카르 한계", "supernova"],
    ["Chandrasekhar limit", "supernova"],
    ["태양 전지", "solid/solar"],
    ["태양광", "solid/solar"],
    ["solar cell", "solid/solar"],
  ];
  for (const [s, preset] of cases) expect(parseSim(s)?.preset, s).toBe(preset);
  for (const s of ["초신성", "supernova", "찬드라세카르 한계"]) expect(parseSim(s)?.app, s).toBe("astro");
  // 기존 별칭은 그대로
  expect(parseSim("고체")?.preset).toBe("solid");
  expect(parseSim("양자")?.preset).toBe("quantum");
});
