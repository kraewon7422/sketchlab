import { expect, it } from "vitest";
import { parseSim } from "./apps";
it("aliases", () => {
  const m = (s: string) => parseSim(s)?.preset;
  expect(m("bb")).toBe("bb"); expect(m("BB(5)")).toBe("bb5"); expect(m("바쁜 비버 3")).toBe("bb3"); expect(m("회문")).toBe("pal");
  expect(m("24포체")).toBe("24cell"); expect(m("초구")).toBe("glome"); expect(m("만델박스")).toBe("foldbox"); expect(m("줄리아 z^3")).toBe("julia3"); expect(m("줄리아")).toBe("julia");
});
it("새 증명 별칭", () => {
  const m = (s: string) => parseSim(s);
  for (const s of ["카케야 4차원", "4차원 카케야", "kakeya 4d", "4d kakeya", "카케야 추측 4차원", "Kakeya 4D"]) expect(m(s)?.preset, s).toBe("kakeya4");
  for (const s of ["카케야", "카케야 추측", "kakeya"]) expect(m(s)?.preset, s).toBe("kakeya");
  expect(m("4차원")?.app).toBe("hyper4d");
  expect(m("리만 가설")?.preset).toBe("riemann");
  expect(m("소파 문제")?.preset).toBe("sofa");
  expect(m("아인슈타인 타일")?.preset).toBe("hat");
  expect(m("bb5")?.preset).toBe("bb5");
  // 리만 가설은 2026 증명 발표 — "미해결/open"이라 하지 않는다
  const r = m("리만 가설")!;
  expect(r.ko).toContain("2026");
  expect(r.en).toContain("2026");
  expect(`${r.ko} ${r.en}`).not.toMatch(/미해결|unsolved|\bopen\b/i);
});
