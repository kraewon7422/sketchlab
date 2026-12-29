/// <reference lib="webworker" />
import { runJs } from "./jsRun";
import { setWorkerLang } from "./output";

/** JavaScript 셀 작업자 — 노트마다 하나. 오래 걸리면 화면 쪽에서 통째로 끝낸다 (kernel.ts). */
self.onmessage = async (e: MessageEvent<{ id: number; code: string; stdin?: string; ui?: string }>) => {
  setWorkerLang(e.data.ui);
  const t0 = performance.now();
  const items = await runJs(e.data.code, e.data.stdin ?? "");
  self.postMessage({ id: e.data.id, items, ms: performance.now() - t0 });
};
