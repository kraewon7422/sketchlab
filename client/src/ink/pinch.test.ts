import { describe, expect, it } from "vitest";
import { doubleTapView, lerpView, pickPair, pinchView } from "./pinch";

const LIM = { min: 0.1, max: 10, detent: 0.035 };
const toWorld = (v: { k: number; tx: number; ty: number }, x: number, y: number) => ({ x: (x - v.tx) / v.k, y: (y - v.ty) / v.k });

describe("두 손가락 핀치", () => {
  const start = { view: { k: 1.5, tx: -40, ty: 20 }, mx: 300, my: 200, dist: 100 };

  it("손가락 가운데 아래 점이 손가락을 따라간다 (확대하며 옮겨도)", () => {
    const w0 = toWorld(start.view, start.mx, start.my);
    const v = pinchView(start, 360, 150, 250, LIM);
    const w1 = toWorld(v, 360, 150);
    expect(v.k).toBeCloseTo(3.75);
    expect(w1.x).toBeCloseTo(w0.x);
    expect(w1.y).toBeCloseTo(w0.y);
  });

  it("손가락을 처음 자리로 되돌리면 처음 화면으로 정확히 돌아온다", () => {
    pinchView(start, 500, 400, 30, LIM);
    const back = pinchView(start, 300, 200, 100, LIM);
    expect(back).toEqual(start.view);
  });

  it("벌리면 확대, 오므리면 축소 — 방향이 뒤집히지 않는다", () => {
    let prev = start.view.k;
    for (let d = 100; d <= 400; d += 20) {
      const k = pinchView(start, 300, 200, d, LIM).k;
      expect(k).toBeGreaterThanOrEqual(prev);
      prev = k;
    }
    prev = start.view.k;
    for (let d = 100; d >= 10; d -= 10) {
      const k = pinchView(start, 300, 200, d, LIM).k;
      expect(k).toBeLessThanOrEqual(prev);
      prev = k;
    }
  });

  it("최대·최소 배율에서 멈추고, 멈춘 채로도 손가락 가운데 점은 따라간다", () => {
    const big = pinchView(start, 320, 210, 5000, LIM);
    expect(big.k).toBe(10);
    const w0 = toWorld(start.view, start.mx, start.my);
    const w1 = toWorld(big, 320, 210);
    expect(w1.x).toBeCloseTo(w0.x);
    expect(pinchView(start, 300, 200, 1, LIM).k).toBe(0.1);
  });

  it("100% 근처에서는 100%에 붙는다 (손가락을 움직이는 동안)", () => {
    const s = { view: { k: 1, tx: 0, ty: 0 }, mx: 200, my: 200, dist: 200 };
    expect(pinchView(s, 200, 200, 205, LIM).k).toBe(1);
    expect(pinchView(s, 200, 200, 220, LIM).k).toBeCloseTo(1.1);
  });

  it("거리 0인 손가락(겹침)에도 무한대·NaN이 나오지 않는다", () => {
    const v = pinchView({ ...start, dist: 0 }, 300, 200, 0, LIM);
    expect(Number.isFinite(v.k) && Number.isFinite(v.tx) && Number.isFinite(v.ty)).toBe(true);
  });
});

describe("손가락 짝", () => {
  it("짝이 남아 있으면 그대로 (세 번째 손가락이 끼어들어도)", () => {
    expect(pickPair([3, 7, 9], [3, 7])).toEqual([3, 7]);
  });
  it("짝 중 하나가 떨어지면 남은 손가락으로 새 짝", () => {
    expect(pickPair([7, 9], [3, 7])).toEqual([7, 9]);
  });
  it("손가락이 하나면 짝이 없다", () => {
    expect(pickPair([7], [3, 7])).toBeNull();
  });
});

describe("빈 곳 두 번 톡", () => {
  const W = 1000;
  const H = 800;
  it("100%에서 → 2배, 톡한 점이 화면 가운데로 온다", () => {
    const v0 = { k: 1, tx: 0, ty: 0 };
    const v = doubleTapView(v0, 200, 600, W, H, 2, LIM);
    expect(v.k).toBe(2);
    const c = toWorld(v, W / 2, H / 2);
    expect(c.x).toBeCloseTo(200);
    expect(c.y).toBeCloseTo(600);
  });
  it("이미 확대돼 있으면 → 100%로, 톡한 점은 손가락 아래 그대로", () => {
    const v0 = { k: 3, tx: -500, ty: -300 };
    const w0 = toWorld(v0, 400, 300);
    const v = doubleTapView(v0, 400, 300, W, H, 2, LIM);
    expect(v.k).toBe(1);
    const w1 = toWorld(v, 400, 300);
    expect(w1.x).toBeCloseTo(w0.x);
  });
  it("축소돼 있으면 → 100%", () => {
    expect(doubleTapView({ k: 0.4, tx: 0, ty: 0 }, 100, 100, W, H, 2, LIM).k).toBe(1);
  });
  it("애니메이션 중간 화면: 처음·끝이 정확하고 배율은 그 사이", () => {
    const a = { k: 1, tx: 0, ty: 0 };
    const b = doubleTapView(a, 200, 600, W, H, 2, LIM);
    expect(lerpView(a, b, 0, W, H).k).toBeCloseTo(1);
    const end = lerpView(a, b, 1, W, H);
    expect(end.k).toBeCloseTo(b.k);
    expect(end.tx).toBeCloseTo(b.tx);
    expect(end.ty).toBeCloseTo(b.ty);
    const mid = lerpView(a, b, 0.5, W, H).k;
    expect(mid).toBeGreaterThan(1);
    expect(mid).toBeLessThan(2);
  });
});
