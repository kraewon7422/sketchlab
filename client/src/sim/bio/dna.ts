/**
 * B형 DNA 이중 나선 기하 — 오른손 나선, 한 바퀴 10.5 bp, 염기쌍 사이 3.4 Å, 지름 약 20 Å.
 * 두 가닥의 당-인산 뼈대는 염기쌍마다 정반대(180°)가 아니라 한쪽으로 치우쳐 있어 큰 홈(약 22 Å)과 작은 홈(약 12 Å)이 생긴다.
 * 출처: Watson & Crick, Nature 171:737 (1953); Wang, PNAS 76:200 (1979) (용액 속 10.5 bp/바퀴);
 *   Dickerson et al., Science 216:475 (1982); Alberts, Molecular Biology of the Cell 6판 4장 (큰 홈·작은 홈).
 */

export const B_DNA = {
  /** 염기쌍 사이 거리 (Å) */
  rise: 3.4,
  /** 염기쌍당 회전 (도) = 360 / 10.5 */
  twist: 360 / 10.5,
  /** 인산 뼈대 반지름 (Å) */
  radius: 10,
  /** 한 염기쌍의 두 뼈대가 작은 홈 쪽으로 벌어진 각 (도) — 180보다 작아 홈 두 개가 생긴다 */
  minorDeg: 140,
} as const;

export interface BasePair {
  i: number;
  /** 위 가닥(5'→3') 염기와 짝 */
  b1: string;
  b2: string;
  /** 높이 (Å) */
  z: number;
  /** 위 가닥 뼈대 각 (라디안) */
  a1: number;
  a2: number;
  /** 뼈대(인산) 위치 (Å) */
  p1: [number, number, number];
  p2: [number, number, number];
}

const PAIR: Record<string, string> = { A: "T", T: "A", G: "C", C: "G" };

export function helix(seq: string): BasePair[] {
  const s = seq.toUpperCase().replace(/U/g, "T").replace(/[^ACGT]/g, "");
  const n = s.length;
  const z0 = -((n - 1) * B_DNA.rise) / 2;
  const R = B_DNA.radius;
  const out: BasePair[] = [];
  for (let i = 0; i < n; i++) {
    const a1 = (i * B_DNA.twist * Math.PI) / 180;
    const a2 = a1 + (B_DNA.minorDeg * Math.PI) / 180;
    const z = z0 + i * B_DNA.rise;
    const b1 = s[i]!;
    out.push({ i, b1, b2: PAIR[b1]!, z, a1, a2, p1: [R * Math.cos(a1), R * Math.sin(a1), z], p2: [R * Math.cos(a2), R * Math.sin(a2), z] });
  }
  return out;
}

/** 염기 색 — 교과서에서 흔히 쓰는 A 초록, T 빨강, G 노랑(주황), C 파랑 */
export const BASE_COLOR: Record<string, string> = { A: "#3FA34D", T: "#DC4A3F", G: "#E8A020", C: "#2F6FD6", U: "#B5487A" };

/** GC 비율 (0~1) — G·C가 많을수록 수소 결합이 많아 녹는점(Tm)이 높다 */
export const gcContent = (s: string) => (s.length ? [...s].filter((c) => c === "G" || c === "C").length / s.length : 0);

/**
 * 짧은 DNA 녹는점 어림 (°C) — 14 bp 미만: Wallace 규칙 2(A+T) + 4(G+C) (Wallace et al., Nucleic Acids Res. 6:3543, 1979),
 * 그 이상: 64.9 + 41(G+C − 16.4)/N (Marmur & Doty 꼴).
 */
export function meltingTemp(s: string): number {
  const gc = [...s].filter((c) => c === "G" || c === "C").length;
  const at = s.length - gc;
  if (s.length < 14) return 2 * at + 4 * gc;
  return 64.9 + (41 * (gc - 16.4)) / s.length;
}
