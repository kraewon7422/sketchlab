/**
 * 계통수 — 염기 서열 차이(p-거리) → UPGMA (Sokal & Michener 1958).
 *   가장 가까운 두 묶음을 합치고, 높이 = 거리/2, 새 거리는 크기로 가중 평균.
 *   예시 출처: Wikipedia "UPGMA" (5개 분류군 a–e 예제).
 */

export interface Merge {
  a: number;
  b: number;
  /** 새 묶음 번호 (잎 n개 다음부터) */
  id: number;
  height: number;
  /** 합칠 때의 거리 */
  d: number;
}

export function pDistanceCounts(seqs: string[]): number[][] {
  return seqs.map((s) =>
    seqs.map((t) => {
      let n = 0;
      for (let i = 0; i < Math.min(s.length, t.length); i++) if (s[i] !== t[i]) n++;
      return n;
    }),
  );
}

/** UPGMA — 합친 순서 (n−1개). 같은 거리면 앞 번호부터 */
export function upgma(dist: number[][]): Merge[] {
  const n = dist.length;
  const D = new Map<string, number>();
  const key = (i: number, j: number) => (i < j ? `${i},${j}` : `${j},${i}`);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) D.set(key(i, j), dist[i]![j]!);
  const size = new Map<number, number>();
  let live: number[] = [];
  for (let i = 0; i < n; i++) {
    size.set(i, 1);
    live.push(i);
  }
  const out: Merge[] = [];
  let next = n;
  while (live.length > 1) {
    let best = Infinity;
    let bi = -1;
    let bj = -1;
    for (let x = 0; x < live.length; x++)
      for (let y = x + 1; y < live.length; y++) {
        const d = D.get(key(live[x]!, live[y]!))!;
        if (d < best - 1e-12) {
          best = d;
          bi = live[x]!;
          bj = live[y]!;
        }
      }
    const id = next++;
    const si = size.get(bi)!;
    const sj = size.get(bj)!;
    size.set(id, si + sj);
    live = live.filter((c) => c !== bi && c !== bj);
    for (const c of live) D.set(key(id, c), (si * D.get(key(bi, c))! + sj * D.get(key(bj, c))!) / (si + sj));
    live.push(id);
    out.push({ a: bi, b: bj, id, height: best / 2, d: best });
  }
  return out;
}

/** 잎 순서 (그림에서 가지가 꼬이지 않게) */
export function leafOrder(n: number, merges: Merge[]): number[] {
  const kids = new Map<number, [number, number]>();
  for (const m of merges) kids.set(m.id, [m.a, m.b]);
  const root = merges.length ? merges[merges.length - 1]!.id : 0;
  const out: number[] = [];
  const walk = (c: number) => {
    const k = kids.get(c);
    if (!k) out.push(c);
    else {
      walk(k[0]);
      walk(k[1]);
    }
  };
  if (n > 0) walk(root);
  return out;
}

const BASES = "ACGT";
export const nextBase = (b: string) => BASES[(BASES.indexOf(b) + 1) % 4]!;

/**
 * 예시 서열 (실제 유전자가 아님 — 설명용으로 만든 20염기).
 * 공통 조상 서열에 가지마다 정한 자리를 바꿔 만들었다 → 사람·침팬지가 가장 가깝다.
 */
const ANC = "ATGGCCTTAGCACGTTCAGA";
function mut(s: string, ps: number[]): string {
  const a = s.split("");
  for (const p of ps) a[p] = nextBase(a[p]!);
  return a.join("");
}
const ape = mut(ANC, [19]);
const hominid = mut(ape, [3, 11]);
const homininae = mut(hominid, [7]);
const hc = mut(homininae, [15]);
export const SAMPLE_SEQS: string[] = [
  mut(hc, [1]), // 사람
  mut(hc, [18]), // 침팬지
  mut(homininae, [5, 13]), // 고릴라
  mut(hominid, [0, 9, 17]), // 오랑우탄
  mut(ape, [2, 6, 14]), // 긴팔원숭이
  mut(ANC, [4, 8, 10, 12, 16]), // 마카크 (바깥 무리)
];

/** 저장되는 상태 */
export interface PhyloState {
  seqs: string[];
  /** 몇 번째 합치기까지 보일지 (0 … 종 수 − 1) */
  step: number;
}

export const phyloDefaults: PhyloState = { seqs: SAMPLE_SEQS, step: 5 };

export const SPECIES: Array<[string, string]> = [
  ["사람", "Human"],
  ["침팬지", "Chimp"],
  ["고릴라", "Gorilla"],
  ["오랑우탄", "Orangutan"],
  ["긴팔원숭이", "Gibbon"],
  ["마카크", "Macaque"],
];
