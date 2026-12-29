/**
 * 아인슈타인 타일 "모자(hat)" — 하나의 모양만으로 평면을 덮지만 절대 주기적으로는 덮지 못한다.
 *   D. Smith, J. S. Myers, C. S. Kaplan, C. Goodman-Strauss, "An aperiodic monotile" (2023)
 *   https://arxiv.org/abs/2303.10798  · 거울상을 쓰지 않는 "스펙터(Spectre)": https://arxiv.org/abs/2305.17743
 *
 * 치환(H·T·P·F 메타타일 → 더 큰 메타타일) 구성은 Craig S. Kaplan의 hatviz를 옮겼다.
 *   https://github.com/isohedral/hatviz (BSD 3-Clause, Copyright (c) 2023 Craig S. Kaplan)
 * 라벨 H1 인 모자가 뒤집힌(거울상) 모자다 — 전체의 약 1/7 이 거울상.
 */

export interface Pt {
  x: number;
  y: number;
}
/** 아핀 행렬 [a b c; d e f] — (x, y) → (a x + b y + c, d x + e y + f) */
export type Aff = [number, number, number, number, number, number];

const hr3 = 0.8660254037844386;
const pt = (x: number, y: number): Pt => ({ x, y });
const hexPt = (x: number, y: number) => pt(x + 0.5 * y, hr3 * y);
const ident: Aff = [1, 0, 0, 0, 1, 0];

function inv(T: Aff): Aff {
  const det = T[0] * T[4] - T[1] * T[3];
  return [T[4] / det, -T[1] / det, (T[1] * T[5] - T[2] * T[4]) / det, -T[3] / det, T[0] / det, (T[2] * T[3] - T[0] * T[5]) / det];
}
export function mul(A: Aff, B: Aff): Aff {
  return [A[0] * B[0] + A[1] * B[3], A[0] * B[1] + A[1] * B[4], A[0] * B[2] + A[1] * B[5] + A[2], A[3] * B[0] + A[4] * B[3], A[3] * B[1] + A[4] * B[4], A[3] * B[2] + A[4] * B[5] + A[5]];
}
const padd = (p: Pt, q: Pt) => pt(p.x + q.x, p.y + q.y);
const psub = (p: Pt, q: Pt) => pt(p.x - q.x, p.y - q.y);
const trot = (a: number): Aff => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0];
const ttrans = (x: number, y: number): Aff => [1, 0, x, 0, 1, y];
const rotAbout = (p: Pt, a: number) => mul(ttrans(p.x, p.y), mul(trot(a), ttrans(-p.x, -p.y)));
export const transPt = (M: Aff, P: Pt) => pt(M[0] * P.x + M[1] * P.y + M[2], M[3] * P.x + M[4] * P.y + M[5]);
const matchSeg = (p: Pt, q: Pt): Aff => [q.x - p.x, p.y - q.y, p.x, q.y - p.y, q.x - p.x, p.y];
const matchTwo = (p1: Pt, q1: Pt, p2: Pt, q2: Pt) => mul(matchSeg(p2, q2), inv(matchSeg(p1, q1)));
function intersect(p1: Pt, q1: Pt, p2: Pt, q2: Pt): Pt {
  const d = (q2.y - p2.y) * (q1.x - p1.x) - (q2.x - p2.x) * (q1.y - p1.y);
  const uA = ((q2.x - p2.x) * (p1.y - p2.y) - (q2.y - p2.y) * (p1.x - p2.x)) / d;
  return pt(p1.x + uA * (q1.x - p1.x), p1.y + uA * (q1.y - p1.y));
}

/** 모자 모양 (육각 격자 위 연 8개, 꼭짓점 13개) */
export const HAT: Pt[] = [hexPt(0, 0), hexPt(-1, -1), hexPt(0, -2), hexPt(2, -2), hexPt(2, -1), hexPt(4, -2), hexPt(5, -1), hexPt(4, 0), hexPt(3, 0), hexPt(2, 2), hexPt(0, 3), hexPt(0, 2), hexPt(-1, 2)];

export type HatLabel = "H1" | "H" | "T" | "P" | "F";
interface Hat {
  kind: "hat";
  label: HatLabel;
}
interface Meta {
  kind: "meta";
  shape: Pt[];
  children: Array<{ T: Aff; geom: Geom }>;
}
type Geom = Hat | Meta;

const hat = (label: HatLabel): Hat => ({ kind: "hat", label });
const meta = (shape: Pt[]): Meta => ({ kind: "meta", shape, children: [] });
const evalChild = (m: Meta, n: number, i: number): Pt => {
  const c = m.children[n]!;
  return transPt(c.T, (c.geom as Meta).shape[i]!);
};
function recentre(m: Meta): void {
  let cx = 0;
  let cy = 0;
  for (const p of m.shape) {
    cx += p.x;
    cy += p.y;
  }
  cx /= m.shape.length;
  cy /= m.shape.length;
  m.shape = m.shape.map((p) => pt(p.x - cx, p.y - cy));
  const M = ttrans(-cx, -cy);
  for (const ch of m.children) ch.T = mul(M, ch.T);
}

function initTiles(): [Meta, Meta, Meta, Meta] {
  const H1 = hat("H1");
  const Hh = hat("H");
  const Th = hat("T");
  const Ph = hat("P");
  const Fh = hat("F");
  const Ho = [pt(0, 0), pt(4, 0), pt(4.5, hr3), pt(2.5, 5 * hr3), pt(1.5, 5 * hr3), pt(-0.5, hr3)];
  const H = meta(Ho);
  H.children.push({ T: matchTwo(HAT[5]!, HAT[7]!, Ho[5]!, Ho[0]!), geom: Hh });
  H.children.push({ T: matchTwo(HAT[9]!, HAT[11]!, Ho[1]!, Ho[2]!), geom: Hh });
  H.children.push({ T: matchTwo(HAT[5]!, HAT[7]!, Ho[3]!, Ho[4]!), geom: Hh });
  H.children.push({ T: mul(ttrans(2.5, hr3), mul([-0.5, -hr3, 0, hr3, -0.5, 0], [0.5, 0, 0, 0, -0.5, 0])), geom: H1 });
  const T = meta([pt(0, 0), pt(3, 0), pt(1.5, 3 * hr3)]);
  T.children.push({ T: [0.5, 0, 0.5, 0, 0.5, hr3], geom: Th });
  const P = meta([pt(0, 0), pt(4, 0), pt(3, 2 * hr3), pt(-1, 2 * hr3)]);
  P.children.push({ T: [0.5, 0, 1.5, 0, 0.5, hr3], geom: Ph });
  P.children.push({ T: mul(ttrans(0, 2 * hr3), mul([0.5, hr3, 0, -hr3, 0.5, 0], [0.5, 0, 0, 0, 0.5, 0])), geom: Ph });
  const F = meta([pt(0, 0), pt(3, 0), pt(3.5, hr3), pt(3, 2 * hr3), pt(-1, 2 * hr3)]);
  F.children.push({ T: [0.5, 0, 1.5, 0, 0.5, hr3], geom: Fh });
  F.children.push({ T: mul(ttrans(0, 2 * hr3), mul([0.5, hr3, 0, -hr3, 0.5, 0], [0.5, 0, 0, 0, 0.5, 0])), geom: Fh });
  return [H, T, P, F];
}

type RuleRow = [string] | [number, number, string, number] | [number, number, number, number, string, number];
const RULES: RuleRow[] = [
  ["H"],
  [0, 0, "P", 2],
  [1, 0, "H", 2],
  [2, 0, "P", 2],
  [3, 0, "H", 2],
  [4, 4, "P", 2],
  [0, 4, "F", 3],
  [2, 4, "F", 3],
  [4, 1, 3, 2, "F", 0],
  [8, 3, "H", 0],
  [9, 2, "P", 0],
  [10, 2, "H", 0],
  [11, 4, "P", 2],
  [12, 0, "H", 2],
  [13, 0, "F", 3],
  [14, 2, "F", 1],
  [15, 3, "H", 4],
  [8, 2, "F", 1],
  [17, 3, "H", 0],
  [18, 2, "P", 0],
  [19, 2, "H", 2],
  [20, 4, "F", 3],
  [20, 0, "P", 2],
  [22, 0, "H", 2],
  [23, 4, "F", 3],
  [23, 0, "F", 3],
  [16, 0, "P", 2],
  [9, 4, 0, 2, "T", 2],
  [4, 0, "F", 3],
];

function constructPatch(H: Meta, T: Meta, P: Meta, F: Meta): Meta {
  const shapes: Record<string, Meta> = { H, T, P, F };
  const ret = meta([]);
  for (const r of RULES) {
    if (r.length === 1) {
      ret.children.push({ T: ident, geom: shapes[r[0]]! });
    } else if (r.length === 4) {
      const ch = ret.children[r[0]]!;
      const poly = (ch.geom as Meta).shape;
      const Pp = transPt(ch.T, poly[(r[1] + 1) % poly.length]!);
      const Q = transPt(ch.T, poly[r[1]]!);
      const n = shapes[r[2]]!;
      ret.children.push({ T: matchTwo(n.shape[r[3]]!, n.shape[(r[3] + 1) % n.shape.length]!, Pp, Q), geom: n });
    } else {
      const chP = ret.children[r[0]]!;
      const chQ = ret.children[r[2]]!;
      const Pp = transPt(chQ.T, (chQ.geom as Meta).shape[r[3]]!);
      const Q = transPt(chP.T, (chP.geom as Meta).shape[r[1]]!);
      const n = shapes[r[4]]!;
      ret.children.push({ T: matchTwo(n.shape[r[5]]!, n.shape[(r[5] + 1) % n.shape.length]!, Pp, Q), geom: n });
    }
  }
  return ret;
}

function constructMetatiles(patch: Meta): [Meta, Meta, Meta, Meta] {
  const bps1 = evalChild(patch, 8, 2);
  const bps2 = evalChild(patch, 21, 2);
  const rbps = transPt(rotAbout(bps1, (-2 * Math.PI) / 3), bps2);
  const p72 = evalChild(patch, 7, 2);
  const p252 = evalChild(patch, 25, 2);
  const llc = intersect(bps1, rbps, evalChild(patch, 6, 2), p72);
  let w = psub(evalChild(patch, 6, 2), llc);
  const Ho: Pt[] = [llc, bps1];
  w = transPt(trot(-Math.PI / 3), w);
  Ho.push(padd(Ho[1]!, w));
  Ho.push(evalChild(patch, 14, 2));
  w = transPt(trot(-Math.PI / 3), w);
  Ho.push(psub(Ho[3]!, w));
  Ho.push(evalChild(patch, 6, 2));
  const pick = (m: Meta, ids: number[]) => {
    for (const i of ids) m.children.push({ T: patch.children[i]!.T, geom: patch.children[i]!.geom });
    return m;
  };
  const nH = pick(meta(Ho), [0, 9, 16, 27, 26, 6, 1, 8, 10, 15]);
  const nP = pick(meta([p72, padd(p72, psub(bps1, llc)), bps1, llc]), [7, 2, 3, 4, 28]);
  const nF = pick(meta([bps2, evalChild(patch, 24, 2), evalChild(patch, 25, 0), p252, padd(p252, psub(llc, bps1))]), [21, 20, 22, 23, 24, 25]);
  const AAA = Ho[2]!;
  const BBB = padd(Ho[1]!, psub(Ho[4]!, Ho[5]!));
  const CCC = transPt(rotAbout(BBB, -Math.PI / 3), AAA);
  const nT = pick(meta([BBB, CCC, AAA]), [11]);
  recentre(nH);
  recentre(nP);
  recentre(nF);
  recentre(nT);
  return [nH, nT, nP, nF];
}

export interface PlacedHat {
  label: HatLabel;
  T: Aff;
  /** 몇 번째 단계 슈퍼타일에 속하는지 (색 묶음용) */
  group: number;
}

/** level번 치환한 H 슈퍼타일 안의 모자들 (level 1 = 모자 4개) */
export function hatPatch(level: number): { hats: PlacedHat[]; outline: Pt[] } {
  let tiles = initTiles();
  for (let i = 1; i < level; i++) tiles = constructMetatiles(constructPatch(...tiles));
  const out: PlacedHat[] = [];
  const walk = (g: Geom, T: Aff, group: number, depth: number) => {
    if (g.kind === "hat") {
      out.push({ label: g.label, T, group });
      return;
    }
    g.children.forEach((c, k) => walk(c.geom, mul(T, c.T), depth === 1 ? k : group, depth + 1));
  };
  walk(tiles[0], ident, 0, 0);
  return { hats: out, outline: tiles[0].shape };
}

/** 모자 한 장의 꼭짓점 (변환 후) */
export const hatPoly = (T: Aff): Pt[] => HAT.map((p) => transPt(T, p));

/** 행렬식이 음수면 거울상 */
export const isMirror = (T: Aff) => T[0] * T[4] - T[1] * T[3] < 0;

export function polyArea(P: Pt[]): number {
  let a = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i]!;
    const q = P[(i + 1) % P.length]!;
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}
