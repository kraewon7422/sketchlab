import { FLUIDS, PBF, type Body, type Sphere } from "./pbf";

/**
 * 3D 유체 계산을 화면 스레드 밖(웹 작업자)에서 돌린다.
 *   화면은 매 프레임 가장 최근에 받은 입자 위치로 그리고, 작업자는 그동안 다음 걸음을 계산한다 (주고받기 한 번에 한 걸음).
 *   → 계산이 한 프레임보다 오래 걸려도 돌려 보기·끌기가 끊기지 않는다 (느리면 조금 느린 화면이 될 뿐).
 *   작업자를 못 만들면(오래된 브라우저) 같은 코드를 화면 스레드에서 바로 돈다.
 */

export const BX = 1;
export const BY = 0.62;
export const BZ = 0.55;
export const PR = 0.015;
export const MAXP = 12000;

export type Scene = "dam" | "drop" | "slosh" | "double" | "pool";

export function makeScene(f: PBF, scene: Scene): void {
  f.clear();
  if (scene === "dam") f.addBlock(0, 0.34, 0, 0.5, 0, BZ);
  else if (scene === "double") {
    f.addBlock(0, 0.24, 0, 0.45, 0, BZ);
    f.addBlock(BX - 0.24, BX, 0, 0.45, 0, BZ);
  } else if (scene === "drop") {
    f.addBlock(0, BX, 0, 0.12, 0, BZ);
    f.addBall(BX / 2, 0.45, BZ / 2, 0.11);
  } else if (scene === "pool") f.addBlock(0, BX, 0, 0.24, 0, BZ);
  else f.addBlock(0, BX, 0, 0.2, 0, BZ);
}

export type Op =
  | { k: "fluid"; key: string }
  | { k: "scene"; scene: Scene }
  | { k: "spheres"; list: Sphere[] }
  | { k: "tilt"; v: number }
  | { k: "addBody"; id: number; x: number; y: number; z: number; r: number; rho: number }
  | { k: "removeBody"; id: number }
  | { k: "clearBodies" };

export interface StepMsg {
  t: "step";
  ops: Op[];
  /** 진행할 시간 (s) — 1/60 걸음 몇 번으로 */
  dt: number;
  ax: number;
  az: number;
  /** 다 쓴 그릇 돌려주기 (다시 쓴다) */
  pos?: Float32Array;
  spd?: Float32Array;
}

export interface FrameMsg {
  t: "frame";
  pos: Float32Array;
  spd: Float32Array;
  n: number;
  bodies: Body[];
  /** 걸음 계산에 든 시간 (ms) */
  ms: number;
}

/** 작업자·화면 스레드가 같이 쓰는 한 걸음 처리 */
export function applyOps(f: PBF, ops: Op[]): void {
  for (const op of ops) {
    if (op.k === "fluid") {
      const fl = FLUIDS.find((q) => q.key === op.key);
      if (fl) f.setFluid(fl);
    } else if (op.k === "scene") makeScene(f, op.scene);
    else if (op.k === "spheres") f.spheres = op.list;
    else if (op.k === "tilt") f.tiltZ = op.v;
    else if (op.k === "addBody") f.addBody(op.x, op.y, op.z, op.r, op.rho, op.id);
    else if (op.k === "removeBody") f.removeBody(op.id);
    else f.bodies = [];
  }
}

export function runStep(f: PBF, m: StepMsg): FrameMsg {
  const t0 = performance.now();
  applyOps(f, m.ops);
  f.ax = m.ax;
  f.az = m.az;
  // 화면 주사율과 상관없이 실제 시간으로 — 1/60 걸음 최대 2번 (안에서 빠르기에 맞춰 다시 쪼갠다)
  const k = Math.min(2, Math.round(m.dt * 60));
  for (let s = 0; s < k; s++) f.step(1 / 60, 2);
  const n = f.n;
  const pos = m.pos && m.pos.length >= n * 3 ? m.pos : new Float32Array(Math.max(n, 256) * 3);
  const spd = m.spd && m.spd.length >= n ? m.spd : new Float32Array(Math.max(n, 256));
  pos.set(f.x.subarray(0, n * 3));
  for (let a = 0; a < n; a++) spd[a] = Math.hypot(f.v[a * 3]!, f.v[a * 3 + 1]!, f.v[a * 3 + 2]!);
  return { t: "frame", pos, spd, n, bodies: f.bodies.map((b) => ({ ...b })), ms: performance.now() - t0 };
}

export class SimHost {
  frame: FrameMsg = { t: "frame", pos: new Float32Array(0), spd: new Float32Array(0), n: 0, bodies: [], ms: 0 };
  /** 작업자에서 도는지 (아니면 화면 스레드) */
  readonly threaded: boolean;
  private worker: Worker | null = null;
  private local: PBF | null = null;
  private ops: Op[] = [];
  private busy = false;
  private spare: { pos?: Float32Array; spd?: Float32Array } = {};
  /** 새 결과가 왔다 (화면이 다시 그릴 때 쓴다) */
  fresh = false;

  constructor() {
    let w: Worker | null;
    try {
      w = new Worker(new URL("./pbf.worker.ts", import.meta.url), { type: "module" });
    } catch {
      w = null;
    }
    this.threaded = !!w;
    if (w) {
      this.worker = w;
      w.onmessage = (e: MessageEvent<FrameMsg>) => {
        // 지난 그릇은 다음 걸음에 돌려준다
        this.spare = { pos: this.frame.pos, spd: this.frame.spd };
        this.frame = e.data;
        this.busy = false;
        this.fresh = true;
      };
      w.onerror = () => {
        // 작업자가 죽으면 화면 스레드로 넘어간다
        this.worker?.terminate();
        this.worker = null;
        this.busy = false;
      };
      w.postMessage({ t: "init", bx: BX, by: BY, bz: BZ, pr: PR, max: MAXP });
    }
  }

  /** 지금 상태를 다시 만들 수 있는 명령 기록 (작업자가 죽어 화면 스레드로 넘어갈 때 다시 적용) */
  private history: Op[] = [];
  send(op: Op): void {
    this.ops.push(op);
    if (op.k === "scene") this.history = this.history.filter((q) => q.k !== "scene");
    if (op.k === "clearBodies") this.history = this.history.filter((q) => q.k !== "addBody" && q.k !== "removeBody");
    this.history.push(op);
  }

  /** 한 프레임: dt 초만큼 진행을 부탁한다 (작업자가 아직 바쁘면 시간만 모아 둔다) */
  private acc = 0;
  tick(dt: number, ax: number, az: number, playing: boolean): void {
    if (playing) this.acc = Math.min(this.acc + dt, 2 / 60);
    const ready = this.acc >= 1 / 60 - 1e-6;
    // 멈춰 있어도 명령(장면 바꾸기·물체 지우기)은 바로 처리하도록 0 걸음으로 보낸다
    if (!ready && !this.ops.length) return;
    const msg: StepMsg = { t: "step", ops: this.ops, dt: ready ? this.acc : 0, ax, az };
    if (this.worker) {
      if (this.busy) return;
      this.busy = true;
      this.ops = [];
      if (ready) this.acc -= Math.min(2, Math.round(this.acc * 60)) / 60;
      const tr: Transferable[] = [];
      if (this.spare.pos && this.spare.pos.byteLength) {
        msg.pos = this.spare.pos;
        tr.push(msg.pos.buffer);
      }
      if (this.spare.spd && this.spare.spd.byteLength) {
        msg.spd = this.spare.spd;
        tr.push(msg.spd.buffer);
      }
      this.spare = {};
      this.worker.postMessage(msg, tr);
    } else {
      if (!this.local) {
        this.local = new PBF(BX, BY, BZ, PR, MAXP);
        applyOps(this.local, this.history);
        this.ops = [];
        msg.ops = [];
      }
      this.ops = [];
      if (ready) this.acc -= Math.min(2, Math.round(this.acc * 60)) / 60;
      msg.pos = this.frame.pos;
      msg.spd = this.frame.spd;
      this.frame = runStep(this.local, msg);
      this.fresh = true;
    }
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}
