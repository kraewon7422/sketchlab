import type { Mode } from "./mendel";

/** 생명과학 상자의 주제 — 상자 하나 = 주제 하나 (안의 알약으로 가까운 주제끼리만 갈아탄다: 복제↔전사↔번역, 동물↔식물↔세균 세포) */
export type BioKey =
  | "dna"
  | "replication"
  | "transcription"
  | "translation"
  | "codon"
  | "pcr"
  | "gel"
  | "mendel"
  | "hw"
  | "animalcell"
  | "plantcell"
  | "bacterium"
  | "ap"
  | "myelin"
  | "synapse";

export const BIO_KEYS: BioKey[] = ["dna", "replication", "transcription", "translation", "codon", "pcr", "gel", "mendel", "hw", "animalcell", "plantcell", "bacterium", "ap", "myelin", "synapse"];

/** preset 글자 → 주제 (모르는 값이면 DNA) */
export const keyOf = (preset: string | undefined): BioKey => (BIO_KEYS.includes(preset as BioKey) ? (preset as BioKey) : "dna");

export interface View3 {
  yaw: number;
  pitch: number;
}

export interface DnaState {
  seq: string;
  view: View3;
  /** 염기 글자 · 수소 결합 · 홈 표시 */
  letters: boolean;
  hbonds: boolean;
  grooves: boolean;
  spin: boolean;
}
export interface CentralState {
  /** 진행 0~1 */
  t: number;
}
export interface CodonState {
  /** 원래 DNA (암호 가닥, 5'→3') */
  dna: string;
  /** 돌연변이 넣은 DNA (없으면 원래와 같다) */
  mut: string;
  kind: "sub" | "ins" | "del";
  base: "A" | "C" | "G" | "T";
  /** 3글자·1글자 아미노산 */
  short: boolean;
  sample: string;
}
export interface PcrState {
  /** 지금까지 돈 사이클 + 사이클 안 위치 (예: 3.4) */
  c: number;
  cycles: number;
  /** 효율 0.5~1 */
  E: number;
  /** 처음 주형 수 (10^logN0) */
  logN0: number;
  plateau: boolean;
  log: boolean;
}
export interface GelState {
  kind: "crime" | "paternity";
  seed: number;
  /** 전기 영동 진행 0~1 */
  run: number;
  agarose: number;
  /** 고른 답 (레인 id) */
  pick: string;
  /** 두드려 크기를 잰 띠 (레인 id, bp) */
  probe: [string, number] | null;
}
export interface MendelState {
  mode: Mode;
  /** 엄마·아빠 유전자형 (유전자마다 [a, b]) */
  mom: Array<[number, number]>;
  dad: Array<[number, number]>;
  /** 실제로 교배한 자손 수 */
  n: number;
  seed: number;
}
export interface HwState {
  p0: number;
  N: number;
  gens: number;
  reps: number;
  s: number;
  h: number;
  u: number;
  m: number;
  pm: number;
  event: "none" | "bottleneck" | "founder";
  Nb: number;
  seed: number;
  /** 그려진 세대 (재생) */
  shown: number;
  /** 위쪽 슬라이더 묶음 (기본 · 선택 · 돌연변이/이주) */
  panel: "basic" | "select" | "flow";
}
export interface CellState {
  view: View3;
  zoom: number;
  /** 꺼 둔 소기관 */
  off: string[];
  /** 반을 잘라 속 보기 */
  cut: boolean;
  /** 두드려 고른 소기관 */
  pick: string;
}
export interface ApState {
  amp: number;
  dur: number;
  /** 두 번째 자극 (불응기 실험) — 0이면 없음 */
  gap: number;
  ttx: boolean;
  tea: boolean;
  temp: number;
  /** 시점 (ms) — 통로 그림 */
  t: number;
  gates: boolean;
}
export interface MyelinState {
  d: number;
  /** 재생 위치 (ms) */
  t: number;
}
export interface SynapseState {
  inhib: boolean;
  ca: number;
  block: boolean;
  /** 재흡수·분해 억제 */
  slow: boolean;
  /** 자극 횟수 (연달아) */
  burst: number;
  /** 연달은 자극 사이 (ms) */
  isi: number;
  t: number;
}

export interface BioState {
  key: BioKey;
  dna: DnaState;
  cd: CentralState;
  co: CodonState;
  pcr: PcrState;
  gel: GelState;
  me: MendelState;
  hw: HwState;
  cell: CellState;
  ap: ApState;
  my: MyelinState;
  sy: SynapseState;
}

export const DEFAULTS: BioState = {
  key: "dna",
  dna: { seq: "ATGCGTACGTTAGCCGATCA", view: { yaw: 0.3, pitch: 0 }, letters: true, hbonds: true, grooves: false, spin: false },
  cd: { t: 0.35 },
  co: { dna: "", mut: "", kind: "sub", base: "T", short: false, sample: "hbb" },
  pcr: { c: 0, cycles: 35, E: 0.95, logN0: 3, plateau: true, log: true },
  gel: { kind: "crime", seed: 1, run: 1, agarose: 2, pick: "", probe: null },
  me: { mode: "mono", mom: [[0, 1]], dad: [[0, 1]], n: 0, seed: 1 },
  hw: { p0: 0.5, N: 50, gens: 100, reps: 12, s: 0, h: 0.5, u: 0, m: 0, pm: 0.5, event: "none", Nb: 5, seed: 1, shown: 100, panel: "basic" },
  cell: { view: { yaw: 0.6, pitch: 0.35 }, zoom: 1, off: [], cut: true, pick: "" },
  ap: { amp: 10, dur: 1, gap: 0, ttx: false, tea: false, temp: 6.3, t: 2.6, gates: false },
  my: { d: 10, t: 0 },
  sy: { inhib: false, ca: 2, block: false, slow: false, burst: 1, isi: 4, t: 0 },
};

export type SetFn<T> = (patch: Partial<T>, done: boolean, label: string) => void;
export interface ViewProps<T> {
  W: number;
  interactive: boolean;
  st: T;
  set: SetFn<T>;
  /** 가까운 주제로 갈아타기 (Undo 1단계) */
  go: (k: BioKey) => void;
  k: BioKey;
}
