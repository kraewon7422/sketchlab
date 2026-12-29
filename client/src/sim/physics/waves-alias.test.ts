import { expect, it } from "vitest";
import { parseSim } from "../apps";

it("파동 · 양자 별칭 → 그 세부 화면", () => {
  const cases: Array<[string, string]> = [
    ["파동", "waves"],
    ["물결통", "waves"],
    ["물결 통", "waves"],
    ["waves", "waves"],
    ["Ripple tank", "waves"],
    ["정상파", "waves/string"],
    ["도플러 효과", "waves/doppler"],
    ["Doppler effect", "waves/doppler"],
    ["양자", "quantum"],
    ["광전 효과", "quantum"],
    ["이중 슬릿", "quantum/slit"],
    ["전자 회절", "quantum/diff"],
    ["콤프턴 산란", "quantum/compton"],
    ["양자 터널링", "quantum/tunnel"],
    ["슈뢰딩거 방정식", "quantum/tunnel"],
    ["Schrödinger equation", "quantum/tunnel"],
    ["particle in a box", "quantum/tunnel:box"],
    ["상자 속 입자", "quantum/tunnel:box"],
    ["조화 진동자", "quantum/tunnel:sho"],
    ["수소 원자", "quantum/hyd"],
    ["hydrogen atom", "quantum/hyd"],
  ];
  for (const [s, preset] of cases) expect(parseSim(s)?.preset, s).toBe(preset);
  expect(parseSim("광학")?.preset).toBe("optics");
});
