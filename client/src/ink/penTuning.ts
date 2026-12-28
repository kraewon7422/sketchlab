import { useSyncExternalStore } from "react";
import saved from "./penTuning.json";
import type { Point } from "./types";

/**
 * 펜 가중치 (손맛 숫자) — 모든 펜 엔진이 여기 한 곳에서 숫자를 읽는다.
 *
 * 기본값은 penTuning.json. 개발 서버에서 PC의 조정 페이지(/pen-tuner.html)가 숫자를 바꾸면
 * 태블릿에 열린 앱에도 바로 들어오고(Vite 개발 서버의 실시간 연결), [저장]을 누르면 이 json에
 * 써져서 그대로 앱의 기본값이 된다. 배포한 앱에는 조정 연결이 없다 (import.meta.hot이 없다).
 */
export type PenTuning = typeof saved;
export type TuningSection = keyof PenTuning;

let current: PenTuning = clone(saved);
let version = 0;
const listeners = new Set<() => void>();

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** 저장된 모양(json)에 있는 숫자만 받아들인다 — 모르는 키·숫자가 아닌 값은 버린다 */
export function mergeTuning(base: PenTuning, patch: unknown): PenTuning {
  const out = clone(base) as unknown as Record<string, Record<string, number>>;
  if (!patch || typeof patch !== "object") return out as unknown as PenTuning;
  for (const [sec, vals] of Object.entries(patch as Record<string, unknown>)) {
    if (!Object.hasOwn(out, sec)) continue;
    const target = out[sec];
    if (!target || !vals || typeof vals !== "object") continue;
    for (const [k, v] of Object.entries(vals as Record<string, unknown>)) {
      if (!Object.hasOwn(target, k) || typeof v !== "number" || !Number.isFinite(v)) continue;
      const cap = k === "bleedLayers" ? 12 : k === "startAvgPoints" ? 40 : 10000;
      target[k] = Math.min(cap, Math.max(-cap, v));
    }
  }
  return out as unknown as PenTuning;
}

/** 지금 쓰는 가중치 */
export function tuning(): PenTuning {
  return current;
}

/** json에 저장된 기본값 */
export function savedTuning(): PenTuning {
  return clone(saved);
}

export function setTuning(next: unknown): void {
  current = mergeTuning(saved, next);
  version += 1;
  for (const l of listeners) l();
}

export function onTuningChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function tuningVersion(): number {
  return version;
}

/** 가중치가 바뀌면 다시 그리게 하는 훅 (평소에는 값이 안 바뀌어 아무 일도 없다) */
export function useTuningVersion(): number {
  return useSyncExternalStore(onTuningChange, tuningVersion, tuningVersion);
}

/** 필압 곡선: p(0~1)^gamma 를 lo~hi 배율로. p=0.5(필압 없는 입력)에서 대략 가운데 */
export function pressureCurve(p: number, lo: number, hi: number, gamma = 1): number {
  const c = p < 0 ? 0 : p > 1 ? 1 : p;
  return lo + (hi - lo) * c ** Math.max(0.05, gamma);
}

// ─────────────────────────────────────────────── 개발 서버 실시간 조정 (배포 앱에는 없음)

interface StrokeReport {
  brush: string;
  tool: string;
  width: number;
  pointerType: string;
  points: Array<[number, number, number, number]>;
}

const hot = import.meta.hot;
if (hot) {
  hot.on("pen-tuning:state", (data: unknown) => setTuning(data));
  // 처음 열 때 지금 조정 중인 값을 받아 온다 (저장 안 한 값도 태블릿 새로고침에 남게)
  hot.send("pen-tuning:get", {});
}

/** 다 그은 획 하나를 조정 페이지로 보낸다 (필압 범위·초당 점 수를 보고, 그 획을 새 숫자로 다시 그려 본다) */
export function reportStroke(points: readonly Point[], style: { tool: string; brush?: string; width: number }, pointerType: string): void {
  if (!hot || points.length < 2) return;
  const step = Math.max(1, Math.ceil(points.length / 600));
  const pts: StrokeReport["points"] = [];
  for (let i = 0; i < points.length; i += step) {
    const p = points[i] as Point;
    pts.push([Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(p.p * 1000) / 1000, Math.round(p.t)]);
  }
  const report: StrokeReport = { brush: style.brush ?? "ballpoint", tool: style.tool, width: style.width, pointerType, points: pts };
  hot.send("pen-tuning:stroke", report);
}
