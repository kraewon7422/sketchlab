import { describe, expect, it } from "vitest";
import { viewport } from "../render/theme";
import { levelToWidth, widthToLevel } from "./pen";

describe("펜 굵기 단계 (비율 눈금)", () => {
  it("펜 1단계를 최대 확대(1000 %)에서 보면 화면 2 px — 보통 손글씨 굵기", () => {
    expect(viewport.maxZoom).toBe(10);
    expect(levelToWidth("pen", 1) * viewport.maxZoom).toBeCloseTo(2, 5);
  });
  it("양 끝과 단조 증가", () => {
    expect(levelToWidth("pen", 100)).toBe(40);
    expect(levelToWidth("highlighter", 1)).toBe(0.6);
    expect(levelToWidth("highlighter", 100)).toBe(90);
    for (let L = 2; L <= 100; L++) expect(levelToWidth("pen", L)).toBeGreaterThan(levelToWidth("pen", L - 1));
  });
  it("단계 → 굵기 → 단계가 그대로 돌아온다", () => {
    for (let L = 1; L <= 100; L++) {
      expect(widthToLevel("pen", levelToWidth("pen", L))).toBe(L);
      expect(widthToLevel("highlighter", levelToWidth("highlighter", L))).toBe(L);
    }
  });
  it("예전 기본 굵기(1.8 px)는 중간쯤, 범위 밖 값은 1·100으로", () => {
    expect(widthToLevel("pen", 1.8)).toBeGreaterThan(35);
    expect(widthToLevel("pen", 1.8)).toBeLessThan(50);
    expect(widthToLevel("pen", 0.01)).toBe(1);
    expect(widthToLevel("pen", 500)).toBe(100);
  });
});
