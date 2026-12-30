import { zoomAbout, type View } from "./geometry";

/**
 * 두 손가락 확대·이동과 두 번 톡 확대의 계산 (화면 상태만 다룬다 — 그리기·저장과 무관).
 *
 * 핀치는 "시작 순간"을 기준으로 계산한다: 시작 화면에서 두 손가락 가운데 아래 있던 점을
 * 손가락 사이 거리 비율만큼 확대한 뒤, 가운데가 움직인 만큼 옮긴다. 매 프레임 앞 프레임에
 * 곱해 가지 않으므로 오차가 쌓이지 않고, 손가락을 되돌리면 정확히 처음 화면으로 돌아온다.
 * 손가락 짝이 바뀌면(세 번째 손가락, 하나 떼기) 그때 화면으로 시작점을 새로 잡아야 한다 — 그러지 않으면
 * 다른 두 손가락 사이 거리를 옛 거리와 비교해 확대가 갑자기 튄다.
 */
export interface PinchStart {
  view: View;
  /** 시작 때 두 손가락 가운데 (캔버스 안 화면 좌표) */
  mx: number;
  my: number;
  /** 시작 때 두 손가락 사이 거리 (px) */
  dist: number;
}

export interface ZoomLimits {
  min: number;
  max: number;
  /** 100% 둘레 이 안에서는 100%에 붙는다 (손가락을 움직이는 동안 — 뗀 뒤 되돌리지 않는다) */
  detent: number;
}

export function pinchView(start: PinchStart, mx: number, my: number, dist: number, lim: ZoomLimits): View {
  let k = start.view.k * (Math.max(1, dist) / Math.max(1, start.dist));
  if (Math.abs(k - 1) < lim.detent) k = 1;
  const z = zoomAbout(start.view, start.mx, start.my, k, lim.min, lim.max);
  return { k: z.k, tx: z.tx + (mx - start.mx), ty: z.ty + (my - start.my) };
}

/**
 * 빈 곳을 두 번 톡 → 갈 화면.
 *   축소돼 있으면(100% 미만) → 100%, 그 사이(100%~확대 배율) → 확대 배율, 이미 확대돼 있으면 → 100%.
 * 확대할 때는 톡한 점이 화면 가운데로 오게 옮기고(그쪽으로 다가가는 느낌), 100%로 돌아갈 때는
 * 톡한 점이 손가락 아래 그대로 있게 한다.
 */
export function doubleTapView(v: View, sx: number, sy: number, width: number, height: number, zoomIn: number, lim: Pick<ZoomLimits, "min" | "max">): View {
  const wx = (sx - v.tx) / v.k;
  const wy = (sy - v.ty) / v.k;
  const target = v.k < 0.97 ? 1 : v.k < zoomIn * 0.95 ? zoomIn : 1;
  const k = Math.min(lim.max, Math.max(lim.min, target));
  if (k > v.k) return { k, tx: width / 2 - wx * k, ty: height / 2 - wy * k };
  return zoomAbout(v, sx, sy, k, lim.min, lim.max);
}

/**
 * 두 화면 사이 t(0~1) 지점 — 배율은 곱셈으로(로그 선형), 화면 가운데의 월드 점은 직선으로.
 * 이렇게 하면 확대 애니메이션 내내 속도가 고르고 옆으로 휘지 않는다.
 */
export function lerpView(a: View, b: View, t: number, width: number, height: number): View {
  const k = a.k * Math.pow(b.k / a.k, t);
  const ca = { x: (width / 2 - a.tx) / a.k, y: (height / 2 - a.ty) / a.k };
  const cb = { x: (width / 2 - b.tx) / b.k, y: (height / 2 - b.ty) / b.k };
  const cx = ca.x + (cb.x - ca.x) * t;
  const cy = ca.y + (cb.y - ca.y) * t;
  return { k, tx: width / 2 - cx * k, ty: height / 2 - cy * k };
}

/** 손가락 짝 고르기: 지금 짝이 둘 다 남아 있으면 그대로, 아니면 먼저 닿은 두 손가락 */
export function pickPair(ids: readonly number[], current: [number, number] | null): [number, number] | null {
  if (current && ids.includes(current[0]) && ids.includes(current[1])) return current;
  const [a, b] = ids;
  return a !== undefined && b !== undefined ? [a, b] : null;
}
