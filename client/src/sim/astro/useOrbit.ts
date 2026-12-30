import { useEffect, useRef, type PointerEvent as RPointerEvent, type RefObject } from "react";
import type { Cam } from "./gl";

/**
 * 끌어서 돌리기 · 두 손가락/휠로 확대 · 톡 = 고르기.
 *   휠: Ctrl/⌘+휠은 언제나, 그냥 휠은 캔버스를 한 번 누른 뒤(포인터가 떠날 때까지)만 — 노트 스크롤을 빼앗지 않게.
 *   움직이는 동안은 onMove(카메라 미리보기), 다 놓으면 onEnd(기록 1번).
 */
export function useOrbit(opts: {
  host: RefObject<HTMLDivElement | null>;
  cam: RefObject<Cam>;
  interactive: boolean;
  minDist: number;
  maxDist: number;
  onMove: () => void;
  onEnd: () => void;
  onTap?: (x: number, y: number) => void;
  /** 위아래 각 한계 (라디안) */
  pitchLim?: number;
}) {
  const o = useRef(opts);
  o.current = opts;
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; dist: number } | null>(null);
  const start = useRef<{ x: number; y: number; t: number; moved: boolean } | null>(null);
  const armed = useRef(false);
  const clampD = (d: number) => Math.max(o.current.minDist, Math.min(o.current.maxDist, d));

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (!o.current.interactive) return;
    armed.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 캡처 실패해도 돌리기는 된다 */
    }
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 1) start.current = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      if (a && b) pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: o.current.cam.current.dist };
      if (start.current) start.current.moved = true;
    }
  };
  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const p = ptrs.current.get(e.pointerId);
    if (!p) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const c = o.current.cam.current;
    if (ptrs.current.size >= 2 && pinch.current) {
      const [a, b] = [...ptrs.current.values()];
      if (a && b) c.dist = clampD((pinch.current.dist * pinch.current.d) / Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)));
      o.current.onMove();
      return;
    }
    const s = start.current;
    if (s && !s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 5) s.moved = true;
    if (!s?.moved) return;
    const k = 0.006 * Math.min(1, c.dist / 4 + 0.35);
    c.yaw -= (e.clientX - p.x) * k;
    const lim = o.current.pitchLim ?? 1.45;
    c.pitch = Math.max(-lim, Math.min(lim, c.pitch + (e.clientY - p.y) * k));
    o.current.onMove();
  };
  const onPointerUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size < 2) pinch.current = null;
    if (ptrs.current.size > 0) return;
    const s = start.current;
    start.current = null;
    if (s && !s.moved && performance.now() - s.t < 500 && o.current.onTap) {
      const r = e.currentTarget.getBoundingClientRect();
      const k = r.width > 0 ? e.currentTarget.offsetWidth / r.width : 1;
      o.current.onTap((e.clientX - r.left) * k, (e.clientY - r.top) * k);
      return;
    }
    if (s?.moved) o.current.onEnd();
  };
  const onPointerLeave = () => {
    if (ptrs.current.size === 0) armed.current = false;
  };

  useEffect(() => {
    const el = opts.host.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wheel = (e: WheelEvent) => {
      if (!o.current.interactive || (!e.ctrlKey && !e.metaKey && !armed.current)) return;
      e.preventDefault();
      const c = o.current.cam.current;
      c.dist = clampD(c.dist * Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022));
      o.current.onMove();
      clearTimeout(timer);
      timer = setTimeout(() => o.current.onEnd(), 400);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", wheel);
      clearTimeout(timer);
    };
  }, [opts.host]);

  // data-own-pinch: 두 손가락이 모두 이 위면 노트가 아니라 이 상자가 확대한다 (PointerCanvas)
  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onPointerLeave, "data-own-pinch": "" };
}

/** 문서가 숨겨졌는가 (다른 탭) — 그때도 그리기를 쉰다 */
export function useDocVisible(): RefObject<boolean> {
  const r = useRef(typeof document === "undefined" ? true : document.visibilityState !== "hidden");
  useEffect(() => {
    const f = () => {
      r.current = document.visibilityState !== "hidden";
    };
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, []);
  return r;
}
