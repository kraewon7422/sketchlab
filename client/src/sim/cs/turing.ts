/**
 * 튜링 기계 — 상태 × 기호 → (쓸 기호, 움직임, 다음 상태). 테이프는 양쪽으로 끝없이 (필요할 때 늘린다).
 *
 * 바쁜 비버(2기호) 챔피언 — 표준 표기 "1RB1LB_1LA1RH" (상태마다 기호 0일 때·1일 때, H = 멈춤)
 *   BB(2)  1RB1LB_1LA1RH                         6걸음 · 1이 4개
 *   BB(3)  1RB1RH_0RC1RB_1LC1LA                  14걸음 · 1이 6개 (Σ(3) = 6 — 1을 가장 많이)
 *          1RB1RZ_1LB0RC_1LC1LA                  21걸음 · 1이 5개 (S(3) = 21 — 가장 오래)
 *   BB(4)  1RB1LB_1LA0LC_1RH1LD_1RD0RA           107걸음 · 1이 13개
 *   BB(5)  1RB1LC_1RC1RB_1RD0LE_1LA1LD_1RH0LA    47,176,870걸음 · 1이 4098개 (Marxen–Buntrock 1989)
 * 출처: https://en.wikipedia.org/wiki/Busy_beaver , https://bbchallenge.org
 *   BB(5) = 47,176,870 은 2024년 bbchallenge 공동 연구가 Coq(Rocq)로 증명했다. 위 수는 전부 이 파일의 시뮬레이터로 다시 확인 (turing.test.ts).
 */

export type Move = "L" | "R" | "N";
export interface Rule {
  write: number;
  move: Move;
  /** 다음 상태 번호, -1 = 멈춤 */
  next: number;
}
export interface Machine {
  /** 상태 이름 (A, B, … 또는 q0 …) */
  states: string[];
  /** 기호 (0번이 빈칸) */
  symbols: string[];
  /** rules[상태][기호] — null이면 정의 안 됨 → 멈춤 */
  rules: Array<Array<Rule | null>>;
}

export interface TMPreset {
  key: string;
  ko: string;
  en: string;
  noteKo: string;
  noteEn: string;
  machine: Machine;
  /** 처음 테이프 (기호 번호), 머리는 0번 칸 */
  input: number[];
  /** 바쁜 비버면 기대 값 */
  bb?: { steps: number; ones: number };
}

/** "1RB1LB_1LA1RH" → 기계 (2기호) */
export function parseStandard(spec: string): Machine {
  const parts = spec.trim().split("_");
  const states = parts.map((_, i) => String.fromCharCode(65 + i));
  const rules = parts.map((p) => {
    const row: Array<Rule | null> = [];
    for (let k = 0; k < p.length; k += 3) {
      const w = p[k];
      const m = p[k + 1];
      const n = p[k + 2];
      if (w === "-" || !w || !m || !n) {
        row.push(null);
        continue;
      }
      const code = n.charCodeAt(0) - 65;
      row.push({ write: Number(w), move: m === "L" ? "L" : m === "R" ? "R" : "N", next: code >= 0 && code < parts.length ? code : -1 });
    }
    return row;
  });
  return { states, symbols: ["0", "1"], rules };
}

/** 기계 → 표준 표기 (2기호일 때) */
export function toStandard(m: Machine): string {
  return m.rules
    .map((row) => row.map((r) => (r ? `${r.write}${r.move}${r.next < 0 ? "H" : String.fromCharCode(65 + r.next)}` : "---")).join(""))
    .join("_");
}

const rule = (write: number, move: Move, next: number): Rule => ({ write, move, next });

export const TM_PRESETS: TMPreset[] = [
  {
    key: "inc",
    ko: "이진수 1 더하기",
    en: "Binary increment",
    noteKo: "오른쪽 끝까지 간 뒤, 1은 0으로 바꾸며 왼쪽으로 — 처음 만난 0(또는 빈칸)을 1로",
    noteEn: "Run to the right end, then turn 1s into 0s moving left until the first 0 (or blank) becomes 1",
    machine: {
      states: ["right", "carry"],
      symbols: ["_", "0", "1"],
      rules: [
        [rule(0, "L", 1), rule(1, "R", 0), rule(2, "R", 0)],
        [rule(2, "N", -1), rule(2, "N", -1), rule(1, "L", 1)],
      ],
    },
    // 1011 (기호 번호: _=0, 0=1, 1=2) → 1100
    input: [2, 1, 2, 2],
  },
  {
    key: "unary",
    ko: "단항 덧셈 (3 + 2)",
    en: "Unary addition (3 + 2)",
    noteKo: "111+11 → 11111: + 를 1로 바꾸고, 맨 끝 1 하나를 지운다",
    noteEn: "111+11 → 11111: turn + into 1, then erase the last 1",
    machine: {
      states: ["scan", "erase"],
      symbols: ["_", "1", "+"],
      rules: [
        [rule(0, "L", 1), rule(1, "R", 0), rule(1, "R", 0)],
        [null, rule(0, "N", -1), null],
      ],
    },
    input: [1, 1, 1, 2, 1, 1],
  },
  {
    key: "pal",
    ko: "회문 판별 (a·b)",
    en: "Palindrome checker (a·b)",
    noteKo: "맨 앞 글자를 지우고 기억한 채 맨 끝으로 — 같으면 지우고 돌아온다. 끝나면 '예' 상태, 다르면 '아니오' 상태로 멈춘다",
    noteEn: "Erase the first letter, remember it, run to the end — if it matches, erase it and come back. Halts in 'yes' or 'no'",
    machine: {
      states: ["start", "haveA", "haveB", "checkA", "checkB", "back", "yes", "no"],
      symbols: ["_", "a", "b"],
      rules: [
        // start: 빈칸이면 회문(예), a/b면 지우고 기억
        [rule(0, "N", 6), rule(0, "R", 1), rule(0, "R", 2)],
        // haveA: 끝까지
        [rule(0, "L", 3), rule(1, "R", 1), rule(2, "R", 1)],
        // haveB: 끝까지
        [rule(0, "L", 4), rule(1, "R", 2), rule(2, "R", 2)],
        // checkA: 마지막 글자가 a여야
        [rule(0, "N", 6), rule(0, "L", 5), rule(2, "N", 7)],
        // checkB: 마지막 글자가 b여야
        [rule(0, "N", 6), rule(1, "N", 7), rule(0, "L", 5)],
        // back: 왼쪽 끝으로
        [rule(0, "R", 0), rule(1, "L", 5), rule(2, "L", 5)],
        [null, null, null],
        [null, null, null],
      ],
    },
    input: [1, 2, 2, 1, 2, 2, 1],
  },
  {
    key: "bb2",
    ko: "바쁜 비버 BB(2)",
    en: "Busy Beaver BB(2)",
    noteKo: "상태 2개로 멈추는 기계 중 가장 오래 — 6걸음, 1이 4개",
    noteEn: "Longest-running halting 2-state machine — 6 steps, four 1s",
    machine: parseStandard("1RB1LB_1LA1RH"),
    input: [],
    bb: { steps: 6, ones: 4 },
  },
  {
    key: "bb3",
    ko: "바쁜 비버 BB(3) · 가장 오래",
    en: "Busy Beaver BB(3) · longest",
    noteKo: "S(3) = 21걸음 (1은 5개). 1을 가장 많이 쓰는 3상태 기계(Σ(3) = 6)는 따로 있다",
    noteEn: "S(3) = 21 steps (five 1s). The 3-state machine writing the most 1s (Σ(3) = 6) is a different one",
    machine: parseStandard("1RB1RH_1LB0RC_1LC1LA"),
    input: [],
    bb: { steps: 21, ones: 5 },
  },
  {
    key: "bb3s",
    ko: "바쁜 비버 BB(3) · 1이 가장 많이",
    en: "Busy Beaver BB(3) · most 1s",
    noteKo: "Σ(3) = 6 — 14걸음 만에 1을 6개 쓰고 멈춘다",
    noteEn: "Σ(3) = 6 — writes six 1s and halts after 14 steps",
    machine: parseStandard("1RB1RH_0RC1RB_1LC1LA"),
    input: [],
    bb: { steps: 14, ones: 6 },
  },
  {
    key: "bb4",
    ko: "바쁜 비버 BB(4)",
    en: "Busy Beaver BB(4)",
    noteKo: "107걸음 · 1이 13개 (Brady 1983 증명)",
    noteEn: "107 steps · thirteen 1s (proved by Brady, 1983)",
    machine: parseStandard("1RB1LB_1LA0LC_1RH1LD_1RD0RA"),
    input: [],
    bb: { steps: 107, ones: 13 },
  },
  {
    key: "bb5",
    ko: "바쁜 비버 BB(5)",
    en: "Busy Beaver BB(5)",
    noteKo: "47,176,870걸음 · 1이 4098개 — 2024년 bbchallenge가 Coq로 증명. 그 위 BB(6)은 아직 모른다",
    noteEn: "47,176,870 steps · 4098 ones — proved in 2024 by bbchallenge, checked in Coq. BB(6) is still unknown",
    machine: parseStandard("1RB1LC_1RC1RB_1RD0LE_1LA1LD_1RH0LA"),
    input: [],
    bb: { steps: 47_176_870, ones: 4098 },
  },
];


// ─────────────────────────────────────────────────────────── 실행기

/**
 * 테이프 = Int8Array, 가운데에서 시작해 머리가 끝에 닿으면 두 배로 늘린다 (왼쪽으로도).
 * 기호 번호는 0..symbols-1 (0 = 빈칸).
 */
export class Runner {
  tape: Int8Array;
  /** 테이프 배열의 몇 번째 칸이 위치 0인지 */
  origin: number;
  head: number;
  state: number;
  steps = 0;
  halted = false;
  /** 정의 안 된 칸을 만나 멈췄는지 */
  stuck = false;
  /** 지금까지 머리가 간 가장 왼쪽·오른쪽 (위치) */
  lo = 0;
  hi = 0;
  private W: Int8Array;
  private M: Int8Array;
  private N: Int16Array;
  private S: number;

  constructor(public machine: Machine, input: number[] = [], size = 4096) {
    const n = Math.max(size, input.length * 4 + 64);
    this.tape = new Int8Array(n);
    this.origin = n >> 1;
    for (let i = 0; i < input.length; i++) this.tape[this.origin + i] = input[i] ?? 0;
    this.head = 0;
    this.state = 0;
    this.hi = Math.max(0, input.length - 1);
    // 표를 평평한 배열로 (빠른 반복용) — 정의 안 됨 = next −2
    this.S = machine.symbols.length;
    const k = machine.states.length * this.S;
    this.W = new Int8Array(k);
    this.M = new Int8Array(k);
    this.N = new Int16Array(k);
    machine.rules.forEach((row, q) =>
      row.forEach((r, s) => {
        const i = q * this.S + s;
        this.W[i] = r ? r.write : 0;
        this.M[i] = r ? (r.move === "L" ? -1 : r.move === "R" ? 1 : 0) : 0;
        this.N[i] = r ? r.next : -2;
      }),
    );
    if (machine.states.length === 0) this.halted = true;
  }

  read(pos: number): number {
    const i = this.origin + pos;
    return i >= 0 && i < this.tape.length ? (this.tape[i] ?? 0) : 0;
  }

  private grow(): void {
    const old = this.tape;
    const n = old.length * 2;
    const t = new Int8Array(n);
    const shift = (n - old.length) >> 1;
    t.set(old, shift);
    this.tape = t;
    this.origin += shift;
  }

  /** 최대 n걸음 (멈추면 일찍 끝) — 한 번에 수백만 걸음도 빠르게 */
  run(n: number): number {
    if (this.halted) return 0;
    const S = this.S;
    let tape = this.tape;
    let p = this.origin + this.head;
    let q = this.state;
    let done = 0;
    const W = this.W;
    const M = this.M;
    const N = this.N;
    let lo = this.origin + this.lo;
    let hi = this.origin + this.hi;
    while (done < n) {
      const i = q * S + (tape[p] ?? 0);
      const nx = N[i] ?? -2;
      if (nx === -2) {
        this.stuck = true;
        this.halted = true;
        break;
      }
      tape[p] = W[i] ?? 0;
      p += M[i] ?? 0;
      done++;
      if (nx === -1) {
        this.halted = true;
        break;
      }
      q = nx;
      if (p < lo) lo = p;
      if (p > hi) hi = p;
      if (p <= 0 || p >= tape.length - 1) {
        // 늘리고 위치를 다시 계산
        const before = this.origin;
        this.head = p - before;
        this.lo = lo - before;
        this.hi = hi - before;
        this.grow();
        tape = this.tape;
        p = this.origin + this.head;
        lo = this.origin + this.lo;
        hi = this.origin + this.hi;
      }
    }
    if (p < lo) lo = p;
    if (p > hi) hi = p;
    this.head = p - this.origin;
    this.lo = lo - this.origin;
    this.hi = hi - this.origin;
    this.state = q;
    this.steps += done;
    return done;
  }

  /** 테이프 위 0 아닌 칸 수 (바쁜 비버의 "1의 개수") */
  ones(): number {
    let c = 0;
    const a = this.origin + this.lo;
    const b = this.origin + this.hi;
    for (let i = a; i <= b; i++) if (this.tape[i]) c++;
    return c;
  }
}

/** 처음부터 끝까지 (테스트·미리 계산용) */
export function runToHalt(m: Machine, input: number[] = [], limit = 1e9): { steps: number; ones: number; halted: boolean; width: number } {
  const r = new Runner(m, input);
  while (!r.halted && r.steps < limit) r.run(Math.min(1 << 22, limit - r.steps));
  return { steps: r.steps, ones: r.ones(), halted: r.halted && !r.stuck, width: r.hi - r.lo + 1 };
}
