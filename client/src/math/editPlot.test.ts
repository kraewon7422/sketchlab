import { describe, expect, it } from "vitest";
import { buildFromInput } from "./build";
import { applyEquations, canEditEquations, equationLines } from "./editPlot";

const plot = (input: string) => {
  const r = buildFromInput(input);
  if (!r.ok || r.ir.kind !== "plot2d") throw new Error(input);
  return r.ir.data;
};

describe("그래프 식 편집", () => {
  it("이차함수 식을 고친다 (범위·색 그대로)", () => {
    const d = { ...plot("y=x^2"), functions: [{ ...plot("y=x^2").functions[0]!, color: "#DC2626" }] };
    const r = applyEquations(d, ["y=x^2-2x+1"]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.functions).toHaveLength(1);
    expect(r.data.functions[0]?.kind).toBe("explicit");
    expect(r.data.functions[0]?.color).toBe("#DC2626");
    expect(r.data.view).toEqual(d.view);
  });
  it("극좌표 식을 고치고 다른 식을 더한다", () => {
    const d = plot("r=2\\cos\\theta");
    expect(equationLines(d)).toHaveLength(1);
    const r = applyEquations(d, [equationLines(d)[0]!.replace("2", "3"), "y=x"]);
    expect(r.ok && r.data.functions.map((f) => f.kind)).toEqual(["polar", "explicit"]);
  });
  it("문자 값은 이어받고 새 문자는 더한다", () => {
    const d = plot("y=ax^2");
    const kept = { ...d, params: d.params!.map((p) => ({ ...p, value: 3 })) };
    const r = applyEquations(kept, ["y=ax^2+b"]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.params?.find((p) => p.name === "a")?.value).toBe(3);
    expect(r.data.params?.map((p) => p.name).sort()).toEqual(["a", "b"]);
  });
  it("문자가 없어지면 슬라이더도 없어진다", () => {
    const r = applyEquations(plot("y=ax"), ["y=2x"]);
    expect(r.ok && r.data.params).toBeUndefined();
  });
  it("틀린 줄은 몇 번째인지 알려 주고 그대로 둔다", () => {
    const r = applyEquations(plot("y=x"), ["y=x", "y=(x"]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.line).toBe(1);
    expect(applyEquations(plot("y=x"), ["", "  "]).ok).toBe(false);
    // 그래프가 아닌 것 (구조식 이름 등은 수식 시트에서) — 행렬은 거절
    const m = applyEquations(plot("y=x"), ["[[1,2],[3,4]]"]);
    expect(m.ok).toBe(false);
  });
  it("정적분 음영은 그 식이 그대로일 때만 남는다", () => {
    const d = plot("\\int_0^2 x^2 dx");
    expect(d.shade).toHaveLength(1);
    const same = applyEquations(d, equationLines(d));
    expect(same.ok && same.data.shade).toHaveLength(1);
    expect(same.ok && same.data.caption).toBe(d.caption);
    const changed = applyEquations(d, ["y=x^3"]);
    expect(changed.ok && changed.data.shade).toBeUndefined();
    expect(changed.ok && changed.data.caption).toBeUndefined();
  });
  it("범위 다시 맞추기", () => {
    const d = plot("y=x");
    const r = applyEquations(d, ["y=100x^2"], true);
    expect(r.ok && r.data.view).toEqual(plot("y=100x^2").view);
  });
  it("특수 곡선·막대 그래프는 식 편집 대상이 아니다", () => {
    expect(canEditEquations(plot("y=x"))).toBe(true);
    const z = buildFromInput("zeta");
    if (z.ok && z.ir.kind === "plot2d") expect(canEditEquations(z.ir.data)).toBe(false);
  });
});
