/**
 * 유전 암호 — 표준 코돈표 64개 · 번역 · 돌연변이 분류.
 * 출처: NCBI Genetic Codes, transl_table=1 (The Standard Code) https://www.ncbi.nlm.nih.gov/Taxonomy/Utils/wprintgc.cgi
 * 아미노산 이름·성질 분류·Kyte–Doolittle 소수성 값: Kyte & Doolittle, J. Mol. Biol. 157:105 (1982).
 * 사용자의 Codon Forge (C:\dev\projects\codon-forge, MIT) core에서 옮겨 TypeScript로 정리했다.
 * 예시 서열: NCBI RefSeq HBB NM_000518.5, INS NM_000207.3, GFP M62653.1 (Codon Forge가 2026-11-03에 받아 번역을 확인한 것).
 */

export type Base = "A" | "C" | "G" | "U";

const ORDER = "UCAG";
const AA_STRING = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";

/** 코돈(RNA) → 한 글자 아미노산 (*=종결) */
export const CODE: Readonly<Record<string, string>> = (() => {
  const o: Record<string, string> = {};
  let k = 0;
  for (const x of ORDER) for (const y of ORDER) for (const z of ORDER) o[x + y + z] = AA_STRING[k++]!;
  return o;
})();

export const STOPS = ["UAA", "UAG", "UGA"] as const;
export const START = "AUG";

export type AaClass = "np" | "po" | "pos" | "neg" | "sp";
export interface AaInfo {
  t3: string;
  ko: string;
  en: string;
  cls: AaClass;
  kd: number;
}

export const AA: Readonly<Record<string, AaInfo>> = {
  A: { t3: "Ala", ko: "알라닌", en: "Alanine", cls: "np", kd: 1.8 },
  R: { t3: "Arg", ko: "아르지닌", en: "Arginine", cls: "pos", kd: -4.5 },
  N: { t3: "Asn", ko: "아스파라진", en: "Asparagine", cls: "po", kd: -3.5 },
  D: { t3: "Asp", ko: "아스파르트산", en: "Aspartate", cls: "neg", kd: -3.5 },
  C: { t3: "Cys", ko: "시스테인", en: "Cysteine", cls: "sp", kd: 2.5 },
  E: { t3: "Glu", ko: "글루탐산", en: "Glutamate", cls: "neg", kd: -3.5 },
  Q: { t3: "Gln", ko: "글루타민", en: "Glutamine", cls: "po", kd: -3.5 },
  G: { t3: "Gly", ko: "글라이신", en: "Glycine", cls: "sp", kd: -0.4 },
  H: { t3: "His", ko: "히스티딘", en: "Histidine", cls: "pos", kd: -3.2 },
  I: { t3: "Ile", ko: "아이소류신", en: "Isoleucine", cls: "np", kd: 4.5 },
  L: { t3: "Leu", ko: "류신", en: "Leucine", cls: "np", kd: 3.8 },
  K: { t3: "Lys", ko: "라이신", en: "Lysine", cls: "pos", kd: -3.9 },
  M: { t3: "Met", ko: "메싸이오닌", en: "Methionine", cls: "np", kd: 1.9 },
  F: { t3: "Phe", ko: "페닐알라닌", en: "Phenylalanine", cls: "np", kd: 2.8 },
  P: { t3: "Pro", ko: "프롤린", en: "Proline", cls: "sp", kd: -1.6 },
  S: { t3: "Ser", ko: "세린", en: "Serine", cls: "po", kd: -0.8 },
  T: { t3: "Thr", ko: "트레오닌", en: "Threonine", cls: "po", kd: -0.7 },
  W: { t3: "Trp", ko: "트립토판", en: "Tryptophan", cls: "np", kd: -0.9 },
  Y: { t3: "Tyr", ko: "타이로신", en: "Tyrosine", cls: "po", kd: -1.3 },
  V: { t3: "Val", ko: "발린", en: "Valine", cls: "np", kd: 4.2 },
};

/** 아미노산 성질 색 (그림용) */
export const CLS_COLOR: Record<AaClass | "stop", string> = { np: "#E0A526", po: "#2FA37A", pos: "#2563EB", neg: "#DC4A3F", sp: "#8B6FD0", stop: "#1A1A1A" };

const COMP: Record<string, string> = { A: "T", T: "A", G: "C", C: "G", U: "A", N: "N" };
const COMP_R: Record<string, string> = { A: "U", U: "A", T: "A", G: "C", C: "G" };

/** 글자만 남겨 대문자로 (A C G T U) */
export const clean = (s: string) => s.toUpperCase().replace(/[^ACGTU]/g, "");
export const toRNA = (s: string) => clean(s).replace(/T/g, "U");
export const toDNA = (s: string) => clean(s).replace(/U/g, "T");
/** DNA 상보 가닥 (같은 방향으로 맞춰 적기 — 3'→5') */
export const complementDNA = (s: string) => [...toDNA(s)].map((c) => COMP[c] ?? "N").join("");
export const complementRNA = (s: string) => [...s].map((c) => COMP_R[c] ?? "N").join("");
export const reverseComplement = (s: string) => complementDNA(s).split("").reverse().join("");

/** 염기쌍의 수소 결합 수: A–T(U) 2개, G–C 3개 */
export const hBonds = (b: string) => (b === "G" || b === "C" ? 3 : 2);

export interface Translation {
  /** 읽은 코돈 (start부터 3개씩) */
  codons: string[];
  /** 한 글자 단백질 (종결 전까지) */
  protein: string;
  /** 종결 코돈을 만났는가 */
  stop: boolean;
  /** 종결 코돈의 번호 (codons 안) */
  stopIndex: number;
}

/** mRNA를 start 자리부터 번역 — 종결 코돈에서 멈춘다 */
export function translate(rna: string, start = 0): Translation {
  const r = toRNA(rna);
  const codons: string[] = [];
  let protein = "";
  for (let i = start; i + 3 <= r.length; i += 3) {
    const c = r.slice(i, i + 3);
    codons.push(c);
    const a = CODE[c]!;
    if (a === "*") return { codons, protein, stop: true, stopIndex: codons.length - 1 };
    protein += a;
  }
  return { codons, protein, stop: false, stopIndex: -1 };
}

/** 첫 AUG 자리 (없으면 −1) */
export const firstAUG = (rna: string) => toRNA(rna).indexOf(START);

export type MutKind = "sub" | "ins" | "del";
export type MutClass = "none" | "silent" | "missense" | "nonsense" | "frameshift" | "inframe" | "stoploss" | "startloss";

/** 서열에 돌연변이 하나 — sub: pos 자리를 base로 · ins: pos 앞에 base 넣기 · del: pos 자리 빼기 */
export function mutate(seq: string, kind: MutKind, pos: number, base = "A"): string {
  const p = Math.max(0, Math.min(seq.length, pos));
  if (kind === "sub") return p < seq.length ? seq.slice(0, p) + base + seq.slice(p + 1) : seq;
  if (kind === "ins") return seq.slice(0, p) + base + seq.slice(p);
  return p < seq.length ? seq.slice(0, p) + seq.slice(p + 1) : seq;
}

export interface MutResult {
  cls: MutClass;
  /** 바뀐 첫 아미노산 번호 (0부터) */
  at: number;
  from?: string;
  to?: string;
  /** 같은 성질의 아미노산으로 바뀌었는가 (보존적 미스센스) */
  conservative?: boolean;
  ref: Translation;
  alt: Translation;
}

/**
 * 돌연변이 분류 — ref와 alt는 같은 자리(start)부터 번역한다.
 * 침묵(아미노산 그대로) · 미스센스(하나 바뀜) · 넌센스(일찍 종결) · 틀 이동(3의 배수가 아닌 삽입·결실) · 틀 유지 삽입·결실.
 */
export function classify(refSeq: string, altSeq: string, start = 0): MutResult {
  const a = toRNA(refSeq);
  const b = toRNA(altSeq);
  const ref = translate(a, start);
  const alt = translate(b, start);
  const delta = b.length - a.length;
  let k = 0;
  while (k < ref.protein.length && ref.protein[k] === alt.protein[k]) k++;
  if (a === b) return { cls: "none", at: -1, ref, alt };
  if (a.slice(start, start + 3) === START && b.slice(start, start + 3) !== START) return { cls: "startloss", at: 0, ref, alt };
  if (delta % 3 !== 0) return { cls: "frameshift", at: k, ref, alt };
  if (delta !== 0) return { cls: "inframe", at: k, ref, alt };
  if (ref.protein === alt.protein && ref.stop === alt.stop) return { cls: "silent", at: -1, ref, alt };
  if (alt.stop && alt.protein.length < ref.protein.length && k === alt.protein.length) return { cls: "nonsense", at: k, from: ref.protein[k], to: "*", ref, alt };
  if (alt.protein.length === ref.protein.length || (k < ref.protein.length && k < alt.protein.length)) {
    const from = ref.protein[k]!;
    const to = alt.protein[k]!;
    return { cls: "missense", at: k, from, to, conservative: AA[from]?.cls === AA[to]?.cls, ref, alt };
  }
  return { cls: "stoploss", at: k, ref, alt };
}

/** 실제 유전자 앞부분 (코딩 서열 CDS, 5'→3' 암호 가닥) */
export const SAMPLES: Array<{ key: string; ko: string; en: string; dna: string; note?: [string, string] }> = [
  // HBB 1–90 nt (NM_000518.5) — 6번째 코돈 GAG(Glu)가 GTG(Val)로 바뀌면 낫 모양 적혈구 빈혈증 (HbS, c.20A>T)
  { key: "hbb", ko: "β-글로빈 (HBB)", en: "β-globin (HBB)", dna: "ATGGTGCATCTGACTCCTGAGGAGAAGTCTGCCGTTACTGCCCTGTGGGGCAAGGTGAACGTGGATGAAGTTGGTGGTGAGGCCCTGGGC", note: ["6번째 GAG→GTG 이면 낫 모양 적혈구", "Codon 6 GAG→GTG gives sickle-cell haemoglobin"] },
  // INS 1–72 nt (NM_000207.3)
  { key: "ins", ko: "인슐린 (INS)", en: "Insulin (INS)", dna: "ATGGCCCTGTGGATGCGCCTCCTGCCCCTGCTGGCGCTGCTGGCCCTCTGGGGACCTGACCCAGCCGCAGCC" },
  // GFP 1–60 nt + 발색단 부근은 생략 (M62653.1)
  { key: "gfp", ko: "녹색 형광 단백질 (GFP)", en: "Green fluorescent protein (GFP)", dna: "ATGAGTAAAGGAGAAGAACTTTTCACTGGAGTTGTCCCAATTCTTGTTGAATTAGATGGTGATGTTAATGGG" },
];
