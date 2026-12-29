import { expect, it } from "vitest";
import { parseSim } from "./apps";
it("aliases", () => {
  const m = (s: string) => parseSim(s)?.preset;
  expect(m("bb")).toBe("bb"); expect(m("BB(5)")).toBe("bb5"); expect(m("바쁜 비버 3")).toBe("bb3"); expect(m("회문")).toBe("pal");
  expect(m("24포체")).toBe("24cell"); expect(m("초구")).toBe("glome"); expect(m("만델박스")).toBe("foldbox"); expect(m("줄리아 z^3")).toBe("julia3"); expect(m("줄리아")).toBe("julia");
});
