import { describe, expect, it } from "vitest";
import { cascade, pyramid, SPECIES } from "./foodweb";

describe("food web", () => {
  it("every consumer eats something that exists", () => {
    const ids = new Set(SPECIES.map((s) => s.id));
    for (const s of SPECIES) for (const f of s.eats) expect(ids.has(f)).toBe(true);
  });
  it("removing grass starves grasshopper and rabbit, then frog and sparrow", () => {
    const f = cascade(["grass"]);
    expect(f.grass).toBe("removed");
    expect(f.grasshopper).toBe("extinct");
    expect(f.rabbit).toBe("extinct");
    expect(f.frog).toBe("extinct");
    expect(f.sparrow).toBe("extinct");
    expect(f.mouse).toBe("down"); // still has acorns
    expect(f.oak).toBe("ok"); // its grazers (mouse, deer) remain
    expect(f.snake).toBe("down"); // lost frogs, still has mice
  });
  it("removing a predator releases its prey", () => {
    const f = cascade(["wolf"]);
    expect(f.deer).toBe("up");
    expect(f.fox).toBe("up");
  });
  it("10 % rule", () => {
    const p = pyramid(10000, 0.1);
    expect(p).toEqual([10000, 1000, 100, 10].map((v) => expect.closeTo(v, 9)));
  });
});
