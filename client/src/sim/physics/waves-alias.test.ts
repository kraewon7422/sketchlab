import { expect, it } from "vitest";
import { parseSim } from "../apps";

it("파동 · 양자 별칭", () => {
  for (const s of ["파동", "물결통", "물결 통", "waves", "Ripple tank", "정상파", "도플러 효과", "Doppler effect"]) expect(parseSim(s)?.preset, s).toBe("waves");
  for (const s of ["슈뢰딩거 방정식", "수소 원자", "Schrödinger equation", "particle in a box", "조화 진동자", "양자"]) expect(parseSim(s)?.preset, s).toBe("quantum");
  expect(parseSim("광학")?.preset).toBe("optics");
});
