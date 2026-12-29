/// <reference lib="webworker" />
import { PBF } from "./pbf";
import { runStep, type FrameMsg, type StepMsg } from "./simHost";

/** 3D 유체 작업자 — 상자 하나에 하나. 받은 명령을 처리하고 한 걸음 진행해 입자 위치를 돌려준다 (simHost.ts). */
let f: PBF | null = null;

self.onmessage = (e: MessageEvent<StepMsg | { t: "init"; bx: number; by: number; bz: number; pr: number; max: number }>) => {
  const m = e.data;
  if (m.t === "init") {
    f = new PBF(m.bx, m.by, m.bz, m.pr, m.max);
    return;
  }
  if (!f) return;
  const out: FrameMsg = runStep(f, m);
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(out, [out.pos.buffer, out.spd.buffer]);
};
