import { afterEach, describe, expect, it } from "vitest";
import { brushOutlineOptions, fountainDynamics, maxHalfWidth, strokeD, usesPressure } from "./brushes";
import { createPressureFilter, guardStrokeEnd } from "./inputFilter";
import { mergeTuning, pressureCurve, savedTuning, setTuning, tuning } from "./penTuning";
import { simplifyRDP, simplifyStroke } from "./simplify";
import { dwellSpots, strokeSeed } from "./stampBrush";
import type { Point } from "./types";
import { createStroke, sessionStore } from "../store/session";

/** 240Hz 펜으로 완만한 호를 긋는다 — 필압은 살살 → 꾹 → 살살 */
function arc(n = 240): Point[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = i / n;
    return { x: a * 150, y: Math.sin(a * Math.PI) * 20, p: 0.2 + 0.6 * Math.sin(a * Math.PI), t: i * 4.17 };
  });
}
/** x 자리의 굵기 (점 사이는 곧게 이어서 — 외곽선을 만들 때처럼) */
function pAt(arr: readonly Point[], x: number): number {
  for (let i = 1; i < arr.length; i++) {
    const a = arr[i - 1]!;
    const b = arr[i]!;
    if (x >= a.x && x <= b.x) return a.p + ((b.p - a.p) * (x - a.x)) / (b.x - a.x || 1);
  }
  return arr[arr.length - 1]!.p;
}
function worstGap(a: readonly Point[], b: readonly Point[]): number {
  let worst = 0;
  for (let x = 5; x < 145; x += 2.5) worst = Math.max(worst, Math.abs(pAt(a, x) - pAt(b, x)) / pAt(a, x));
  return worst;
}

afterEach(() => setTuning(savedTuning()));

describe("쓰는 동안 본 선 = 저장된 선", () => {
  it("만년필: 점을 줄여도 굵기가 6 % 넘게 바뀌지 않는다", () => {
    const pts = arc();
    const live = fountainDynamics(pts);
    const fin = fountainDynamics(simplifyStroke(pts, 1, tuning().fountain.flickLen, live.map((p) => p.p)));
    const old = fountainDynamics(simplifyRDP(pts, 0.6));
    expect(worstGap(live, fin)).toBeLessThan(0.06);
    // 예전 엔진(모양만 보는 단순화 + 표본 간격에 따라 다른 굵기 흐름)은 16 %까지 어긋났다
    expect(worstGap(live, old)).toBeGreaterThan(0.06);
  });
  it("필압이 그대로인 곧은 획은 여전히 많이 줄어든다", () => {
    const pts = Array.from({ length: 200 }, (_, i) => ({ x: i, y: 0, p: 0.5, t: i * 4 }));
    expect(simplifyStroke(pts, 1).length).toBeLessThan(5);
  });
  it("모양만 보는 예전 단순화와 달리 필압이 바뀐 점은 남긴다", () => {
    // 곧은 선 위에서 필압만 살살 → 꾹 → 살살
    const pts = Array.from({ length: 200 }, (_, i) => ({ x: i, y: 0, p: 0.2 + 0.6 * Math.sin((i / 199) * Math.PI), t: i * 4 }));
    expect(simplifyRDP(pts, 0.6).length).toBe(2);
    expect(simplifyStroke(pts, 1).length).toBeGreaterThan(6);
  });
});

describe("필압 다듬기", () => {
  it("닿는 순간 0이 와도 다음 점부터 실제 필압 쪽으로 — 시작이 바늘처럼 가늘지 않다", () => {
    const f = createPressureFilter();
    const out = [0.05, 0.4, 0.45, 0.5, 0.5, 0.5, 0.5].map((p) => f.push(p));
    expect(out[1]).toBeGreaterThanOrEqual(0.4);
    expect(out[6]).toBeCloseTo(0.5, 1);
  });
  it("센서 떨림은 줄어든다", () => {
    const f = createPressureFilter();
    for (let i = 0; i < 10; i++) f.push(0.5);
    const a = f.push(0.8);
    expect(a).toBeLessThan(0.7);
  });
  it("떼기 직전 뚝 떨어진 필압은 받쳐 준다", () => {
    const pts = Array.from({ length: 40 }, (_, i) => ({ x: i * 3, y: 0, p: i > 35 ? 0.05 : 0.6, t: i * 8 }));
    const g = guardStrokeEnd(pts);
    expect(g[g.length - 1]?.p).toBeGreaterThanOrEqual(0.6 * tuning().input.endKeep - 1e-9);
    expect(g[10]?.p).toBe(0.6);
  });
});

describe("필압 켜기·끄기", () => {
  it("예전 획 규칙: 볼펜·캘리그래피는 고른 굵기, 만년필·연필·브러시는 필압", () => {
    expect(usesPressure({ tool: "pen" })).toBe(false);
    expect(usesPressure({ tool: "pen", brush: "calligraphy" })).toBe(false);
    expect(usesPressure({ tool: "pen", brush: "fountain" })).toBe(true);
    expect(usesPressure({ tool: "pen", brush: "pencil" })).toBe(true);
    expect(usesPressure({ tool: "highlighter", pressure: true })).toBe(false);
  });
  it("펜: 필압을 켜면 꾹 누른 곳이 굵고, 끄면 같은 굵기", () => {
    const soft = [{ x: 0, y: 0, p: 0.1, t: 0 }, { x: 40, y: 0, p: 0.1, t: 50 }];
    const hard = soft.map((p) => ({ ...p, p: 0.95 }));
    const h = (d: string) => {
      const ys = [...d.matchAll(/-?\d+(\.\d+)?,(-?\d+(\.\d+)?)/g)].map((m) => Number(m[2]));
      return Math.max(...ys) - Math.min(...ys);
    };
    const on = { tool: "pen" as const, width: 4, pressure: true };
    expect(h(strokeD(hard, on))).toBeGreaterThan(h(strokeD(soft, on)) * 1.6);
    const off = { tool: "pen" as const, width: 4, pressure: false };
    expect(h(strokeD(hard, off))).toBeCloseTo(h(strokeD(soft, off)), 5);
  });
  it("필압 곡선: lo~hi 사이, gamma가 크면 살살 쓸 때 더 가늘다", () => {
    expect(pressureCurve(0, 0.5, 1.5)).toBe(0.5);
    expect(pressureCurve(1, 0.5, 1.5)).toBe(1.5);
    expect(pressureCurve(0.3, 0, 1, 2)).toBeLessThan(pressureCurve(0.3, 0, 1, 1));
  });
});

describe("영역 지우개로 잘린 끝", () => {
  it("만년필 잘린 끝은 튕기듯 가늘어지지 않는다", () => {
    const pts = Array.from({ length: 40 }, (_, i) => ({ x: i * 5, y: 0, p: 0.5, t: i * 16 }));
    const whole = fountainDynamics(pts);
    const cut = fountainDynamics(pts, { tool: "pen", brush: "fountain", cutEnd: true });
    expect(whole[whole.length - 1]!.p).toBeLessThan(cut[cut.length - 1]!.p * 0.5);
  });
  it("지우개로 자르면 조각에 잘린 끝 표시가 붙는다", () => {
    const s = sessionStore.getState();
    s.clearAll();
    const pts = Array.from({ length: 50 }, (_, i) => ({ x: i * 4, y: 0, p: 0.5, t: i * 8 }));
    sessionStore.getState().addStroke(createStroke(pts, Date.now(), { tool: "pen", color: "#000000", width: 3, brush: "fountain" }));
    sessionStore.getState().eraseAt(100, 0, 5, "area");
    const strokes = sessionStore.getState().items.flatMap((it) => (it.kind === "ink" ? it.strokes : []));
    expect(strokes).toHaveLength(2);
    const left = strokes.find((st) => st.points[0]!.x === 0)!;
    const right = strokes.find((st) => st.points[0]!.x !== 0)!;
    expect(left.cutEnd).toBe(true);
    expect(left.cutStart).toBeUndefined();
    expect(right.cutStart).toBe(true);
    expect(right.cutEnd).toBeUndefined();
  });
});

describe("획 지우개는 선 굵기를 본다", () => {
  it("굵은 형광펜은 가운데 선이 아니라 칠해진 가장자리를 문질러도 지워진다", () => {
    sessionStore.getState().clearAll();
    const pts = Array.from({ length: 20 }, (_, i) => ({ x: i * 10, y: 0, p: 0.5, t: i * 8 }));
    sessionStore.getState().addStroke(createStroke(pts, Date.now(), { tool: "highlighter", color: "#FACC15", width: 30 }));
    // 가운데 선에서 20px 떨어진 곳 (형광펜 반폭 15 + 지우개 반지름 8 안)
    expect(sessionStore.getState().eraseAt(100, 20, 8, "stroke")).toBe(1);
  });
  it("멀리 떨어진 곳은 지우지 않는다", () => {
    sessionStore.getState().clearAll();
    const pts = Array.from({ length: 20 }, (_, i) => ({ x: i * 10, y: 0, p: 0.5, t: i * 8 }));
    sessionStore.getState().addStroke(createStroke(pts, Date.now(), { tool: "pen", color: "#000000", width: 3 }));
    expect(sessionStore.getState().eraseAt(100, 30, 8, "stroke")).toBe(0);
  });
});

describe("가중치 (조정 페이지)", () => {
  it("모르는 키·숫자가 아닌 값은 버리고, 아는 숫자만 바꾼다", () => {
    const m = mergeTuning(savedTuning(), { fountain: { lagPx: 10, bogus: 3, flickLen: "x" }, nope: { a: 1 } });
    expect(m.fountain.lagPx).toBe(10);
    expect(m.fountain.flickLen).toBe(savedTuning().fountain.flickLen);
    expect((m.fountain as Record<string, number>)["bogus"]).toBeUndefined();
  });
  it("가중치를 바꾸면 그리는 모양이 바로 바뀐다", () => {
    const pts = [{ x: 0, y: 0, p: 0.5, t: 0 }, { x: 40, y: 0, p: 0.5, t: 50 }];
    const before = strokeD(pts, { tool: "pen", width: 4 });
    setTuning({ ballpoint: { sizeScale: 2 } });
    expect(strokeD(pts, { tool: "pen", width: 4 })).not.toBe(before);
  });
});

describe("수채화 물감 고임", () => {
  it("펜이 머문 곳을 찾는다", () => {
    const pts: Point[] = [];
    for (let i = 0; i < 20; i++) pts.push({ x: i * 5, y: 0, p: 0.5, t: i * 8 });
    for (let i = 0; i < 30; i++) pts.push({ x: 95 + (i % 2) * 0.2, y: 0, p: 0.5, t: 160 + i * 10 });
    const spots = dwellSpots(pts, 5);
    expect(spots.length).toBeGreaterThan(0);
    expect(spots[0]![0]).toBeGreaterThan(90);
    expect(spots[0]![2]).toBeGreaterThan(200);
  });
});

describe("리뷰 후 고친 것", () => {
  it("수채화 크기 배율은 한 번만 곱한다 (넘긴 굵기 그대로)", () => {
    setTuning({ brush: { sizeScale: 2 } });
    expect(brushOutlineOptions({ tool: "pen", brush: "brush" }, 10).baseWidth).toBe(10);
  });

  it("지우개 반폭은 지금 가중치의 필압 최대·크기 배율을 따른다", () => {
    const look = { tool: "pen" as const, brush: "fountain" as const, width: 4, pressure: true };
    const a = maxHalfWidth(look);
    expect(a).toBeCloseTo((4 * tuning().fountain.pressureHi * 1.3) / 2, 5);
    setTuning({ fountain: { sizeScale: 2 } });
    expect(maxHalfWidth(look)).toBeCloseTo(a * 2, 5);
    // 필압 끈 펜은 기본 굵기 근처
    expect(maxHalfWidth({ tool: "pen", brush: "ballpoint", width: 4, pressure: false })).toBeCloseTo(2.1, 5);
    expect(maxHalfWidth({ tool: "highlighter", width: 30 })).toBe(15);
  });

  it("가중치 병합은 __proto__ 같은 이름을 무시하고 터무니없는 값은 자른다", () => {
    const m = mergeTuning(savedTuning(), JSON.parse('{"__proto__":{"toString":1},"brush":{"bleedLayers":1e9,"constructor":3}}'));
    expect(m.brush.bleedLayers).toBe(12);
    expect(Object.hasOwn(m.brush, "constructor")).toBe(false);
    expect(typeof ({} as object).toString).toBe("function");
  });

  it("캘리그래피 경로가 지나치게 길지 않다 (100px 획 < 12KB)", () => {
    const pts = Array.from({ length: 101 }, (_, i) => ({ x: i, y: Math.sin(i / 10) * 10, p: 0.5, t: i * 4 }));
    expect(strokeD(pts, { tool: "pen", brush: "calligraphy", width: 2.75 }).length).toBeLessThan(12000);
  });

  it("도장 무늬 씨앗은 첫 점으로 정해진다 (그리는 중 = 다 그은 그림)", () => {
    const a = [{ x: 10.5, y: 3, p: 0.5, t: 0 }];
    expect(strokeSeed(a)).toBe(strokeSeed([...a, { x: 20, y: 9, p: 0.7, t: 5 }]));
    expect(strokeSeed(a)).not.toBe(strokeSeed([{ x: 11, y: 3, p: 0.5, t: 0 }]));
  });
});
