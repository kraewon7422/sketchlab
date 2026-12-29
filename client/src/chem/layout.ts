/**
 * 분자 → 교과서 골격식 선화 (마스터스펙 v4 §13). 순수 함수 — RDKit 없이 테스트할 수 있다.
 *
 * 원자 배치(2D 좌표)는 RDKit이 한다 (손으로 짠 SMILES 해석기는 금지 — v4 §13.1).
 * 여기서는 그 결과(get_json)를 받아 "어떻게 보이게 그릴지"만 정한다:
 *   - 탄소는 꼭짓점으로만 (골격식). 다른 원소는 기호 + 붙은 H 개수 (OH, NH₂)
 *   - 이중결합: 고리 안이면 안쪽에 짧은 선, 끝 원자(C=O)면 가운데 대칭 두 줄
 *   - 방향족 고리는 원 표기를 고를 수 있다 (벤젠 안의 원)
 */

export type P2 = [number, number];

export interface AtomLabel {
  at: P2;
  symbol: string;
  /** 붙은 수소 개수 (0이면 안 씀) */
  hydrogens: number;
  /** 수소를 기호 왼쪽에 쓸지 (HO−처럼, 이웃이 오른쪽에 있을 때) */
  hLeft: boolean;
  /** "+", "−", "2+" … 없으면 "" */
  charge: string;
}

export interface ChemDrawing {
  lines: Array<[P2, P2]>;
  labels: AtomLabel[];
  circles: Array<{ c: P2; r: number }>;
  /** 입체 쐐기 — 좁은 끝(입체 중심)에서 넓은 끝으로. wedge = 앞으로 나옴(채운 삼각형), hash = 뒤로 들어감(점선 쐐기) */
  wedges: Array<{ from: P2; to: P2; kind: "wedge" | "hash" }>;
  /** RDKit 정규 SMILES — 그린 분자가 목록의 어느 분자인지 찾을 때 (chemDrawing이 채운다) */
  canonical?: string;
  /** 목록에 있는 물질이면 그 이름 */
  knownName?: string;
  /** 수소를 뺀 MOL 파일 (원자 번호가 그림의 atoms와 같다) — 구조 고치기용 */
  molblock?: string;
  /** R/S·E/Z 글자 (opt.stereoLabels를 줬을 때만) */
  stereo: Array<{ at: P2; text: string }>;
  /** 원자 자리 (SMILES 차례 = RDKit 차례, 완전 구조식이면 H가 뒤에 붙는다) — 번호 붙이기·톡 편집용 */
  atoms: P2[];
  width: number;
  height: number;
}

export interface LayoutOptions {
  /** 결합 길이 px */
  bond: number;
  /** 모든 원자 기호(C, H 포함)를 쓴다 — 완전 구조식 */
  showCarbons: boolean;
  /** 방향족 고리를 원으로 */
  aromaticCircle: boolean;
  multiGap: number;
  innerTrim: number;
  labelGap: number;
  /** 원소 기호 글자 크기 (결합 길이 비율) — 기호 상자 크기 계산용. 없으면 0.48 */
  fontScale?: number;
  circleRatio: number;
  /** 입체 쐐기 [입체 중심, 다른 끝, 종류] (rdkit.ts depict) */
  wedges?: ReadonlyArray<readonly [number, number, "wedge" | "hash"]>;
  /** R/S·E/Z 글자를 쓴다 */
  stereoLabels?: { cip: ReadonlyArray<readonly [number, string]>; ez: ReadonlyArray<readonly [number, number, string]> };
}

const SYMBOLS = (
  "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr " +
  "Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba " +
  "La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn " +
  "Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og"
).split(" ");

/** 수소화물을 H가 앞에 오게 쓰는 원소 */
const HYDRIDE_H_FIRST = new Set(["O", "S", "Se", "Te", "F", "Cl", "Br", "I"]);

export function elementSymbol(z: number): string {
  return SYMBOLS[z - 1] ?? "?";
}

interface RdAtom {
  z?: number;
  impHs?: number;
  chg?: number;
}
interface RdBond {
  atoms: [number, number];
  bo?: number;
}
interface RdJson {
  defaults?: { atom?: RdAtom; bond?: { bo?: number } };
  molecules: Array<{
    atoms: RdAtom[];
    bonds?: RdBond[];
    conformers?: Array<{ coords: number[][] }>;
    extensions?: Array<{ aromaticBonds?: number[]; atomRings?: number[][] }>;
  }>;
}

/** RDKit 좌표의 결합 길이 (normalize_depiction 기준) */
const RD_BOND = 1.5;

const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const add = (a: P2, b: P2): P2 => [a[0] + b[0], a[1] + b[1]];
const mul = (a: P2, k: number): P2 => [a[0] * k, a[1] * k];
const len = (a: P2) => Math.hypot(a[0], a[1]);
const cross = (a: P2, b: P2) => a[0] * b[1] - a[1] * b[0];

function chargeText(c: number): string {
  if (!c) return "";
  const sign = c > 0 ? "+" : "−";
  return Math.abs(c) === 1 ? sign : `${Math.abs(c)}${sign}`;
}

export function layoutMolecule(json: string, opt: LayoutOptions): ChemDrawing {
  const doc = JSON.parse(json) as RdJson;
  const mol = doc.molecules[0];
  if (!mol) throw new Error("분자가 비어 있어요");
  const atomDefault = doc.defaults?.atom ?? {};
  const bondDefault = doc.defaults?.bond?.bo ?? 1;
  const atoms = mol.atoms.map((a) => ({
    z: a.z ?? atomDefault.z ?? 6,
    h: a.impHs ?? atomDefault.impHs ?? 0,
    chg: a.chg ?? atomDefault.chg ?? 0,
  }));
  const bonds = (mol.bonds ?? []).map((b) => ({ a: b.atoms[0], b: b.atoms[1], order: b.bo ?? bondDefault }));
  const ext = mol.extensions?.find((e) => e.atomRings || e.aromaticBonds) ?? {};
  const rings = ext.atomRings ?? [];
  const aromaticBonds = new Set(ext.aromaticBonds ?? []);
  const raw = mol.conformers?.[0]?.coords ?? atoms.map(() => [0, 0]);

  // RDKit 좌표(y 위) → 화면 px (y 아래)
  const k = opt.bond / RD_BOND;
  const pos: P2[] = raw.map((c) => [(c[0] ?? 0) * k, -(c[1] ?? 0) * k]);
  const nbrs: number[][] = atoms.map(() => []);
  for (const b of bonds) {
    nbrs[b.a]?.push(b.b);
    nbrs[b.b]?.push(b.a);
  }

  // 기호를 쓰는 원자: 탄소가 아닌 것, 전하가 있는 것, 혼자인 탄소(CH₄), 완전 구조식이면 전부
  const labeled = atoms.map((a, i) => opt.showCarbons || a.z !== 6 || a.chg !== 0 || (nbrs[i]?.length ?? 0) === 0);

  // 원으로 그릴 방향족 고리: 고리의 모든 결합이 방향족
  const ringBonds = (ring: number[]) =>
    ring.map((ai, j) => {
      const bj = ring[(j + 1) % ring.length] as number;
      return bonds.findIndex((b) => (b.a === ai && b.b === bj) || (b.a === bj && b.b === ai));
    });
  const circleRings = opt.aromaticCircle ? rings.filter((r) => ringBonds(r).every((bi) => bi >= 0 && aromaticBonds.has(bi))) : [];
  const circledBonds = new Set(circleRings.flatMap(ringBonds));
  const centroid = (ring: number[]): P2 => mul(ring.reduce<P2>((s, i) => add(s, pos[i] as P2), [0, 0]), 1 / ring.length);

  // 수소를 기호 왼쪽에 붙일지: 이웃이 오른쪽에 몰려 있으면 왼쪽 (혼자면 16·17족만 왼쪽)
  const hLeftOf = (i: number) => {
    const a = atoms[i]!;
    if ((nbrs[i]?.length ?? 0) === 0) return HYDRIDE_H_FIRST.has(elementSymbol(a.z));
    const meanDx = (nbrs[i] ?? []).reduce((s, m) => s + ((pos[m] as P2)[0] - (pos[i] as P2)[0]), 0);
    return meanDx > opt.bond * 0.1;
  };
  // 기호 상자 (원자 자리 기준, px): 원소 기호 + 수소(H, 개수) + 전하. ChemObject의 Label과 같은 글자 치수
  const fs = opt.bond * (opt.fontScale ?? 0.48);
  const cw = fs * 0.62; // 글자 하나 너비
  const pad = fs * 0.14;
  type Box = { l: number; r: number; t: number; b: number };
  /** 원자 i의 기호 상자들: [기호+수소], 전하가 있으면 오른쪽 위 작은 상자 하나 더 */
  const boxOf = (i: number): Box[] => {
    const a = atoms[i]!;
    const symW = cw * elementSymbol(a.z).length;
    let l = -symW / 2;
    let r = symW / 2;
    let bot = fs * 0.4;
    if (a.h > 0) {
      const hw = cw + (a.h > 1 ? cw * 0.7 * String(a.h).length : 0);
      if (hLeftOf(i)) l -= hw;
      else r += hw;
      if (a.h > 1) bot = fs * 0.62; // 아래 첨자
    }
    const out: Box[] = [{ l: l - pad, r: r + pad, t: -fs * 0.42 - pad, b: bot + pad }];
    if (a.chg) {
      // 전하는 기호(수소가 왼쪽이면 기호) 바로 뒤, 위 첨자 높이
      const cx = a.h > 0 && !hLeftOf(i) ? r : symW / 2;
      out.push({ l: cx - pad, r: cx + cw * 0.7 * chargeText(a.chg).length + pad, t: -fs * 0.85 - pad, b: -fs * 0.1 });
    }
    return out;
  };
  const boxes = atoms.map((_, i) => (labeled[i] ? boxOf(i) : null));
  /** 원자 i에서 (원자 자리 + off) 출발해 방향 u로 갈 때 기호 상자들을 모두 벗어나는 거리 (기호 없으면 0).
   *  off는 이중·삼중 결합의 옆줄 어긋남 */
  const gapAt = (i: number, u: P2, off: P2 = [0, 0]) => {
    const bs = boxes[i];
    if (!bs) return 0;
    let t = opt.labelGap * opt.bond * 0.6;
    for (const bx of bs) {
      // 반직선과 상자의 교차 (slab): 상자를 빠져나가는 거리
      let t0 = 0;
      let t1 = Infinity;
      for (const [lo, hi, d] of [
        [bx.l - off[0], bx.r - off[0], u[0]],
        [bx.t - off[1], bx.b - off[1], u[1]],
      ] as const) {
        if (Math.abs(d) < 1e-9) {
          if (lo > 0 || hi < 0) t1 = -1;
          continue;
        }
        const a1 = lo / d;
        const a2 = hi / d;
        t0 = Math.max(t0, Math.min(a1, a2));
        t1 = Math.min(t1, Math.max(a1, a2));
      }
      if (t1 >= t0 && t1 > t) t = t1;
    }
    return t;
  };
  /** a→b 선분을 기호 있는 끝에서 잘라낸다 */
  const trimmed = (a: number, b: number, offset: P2 = [0, 0], extra = 0): [P2, P2] => {
    const pa = add(pos[a] as P2, offset);
    const pb = add(pos[b] as P2, offset);
    const d = sub(pb, pa);
    const L = len(d) || 1;
    const u = mul(d, 1 / L);
    // 두 기호가 결합을 다 덮을 만큼 크면 가운데 짧은 선은 남긴다
    // 옆줄은 반대쪽 짝과 같은 길이로 자른다 (이중결합 두 줄의 끝이 가지런하게)
    const back = mul(u, -1);
    const neg = mul(offset, -1);
    let ta = Math.max(gapAt(a, u, offset), gapAt(a, u, neg), extra);
    let tb = Math.max(gapAt(b, back, offset), gapAt(b, back, neg), extra);
    const room = L * 0.8;
    if (ta + tb > room) {
      const k = room / (ta + tb);
      ta *= k;
      tb *= k;
    }
    return [add(pa, mul(u, ta)), sub(pb, mul(u, tb))];
  };

  const lines: Array<[P2, P2]> = [];
  const wedges: ChemDrawing["wedges"] = [];
  const wedgeOf = new Map<string, readonly [number, number, "wedge" | "hash"]>();
  for (const w of opt.wedges ?? []) {
    wedgeOf.set(`${w[0]}-${w[1]}`, w);
    wedgeOf.set(`${w[1]}-${w[0]}`, w);
  }
  bonds.forEach((b, bi) => {
    const w = b.order === 1 ? wedgeOf.get(`${b.a}-${b.b}`) : undefined;
    if (w) {
      const [from, to] = trimmed(w[0], w[1]);
      wedges.push({ from, to, kind: w[2] });
      return;
    }
    const pa = pos[b.a] as P2;
    const pb = pos[b.b] as P2;
    const d = sub(pb, pa);
    const L = len(d) || 1;
    const n: P2 = [-d[1] / L, d[0] / L];
    const gap = opt.multiGap * opt.bond;
    const order = circledBonds.has(bi) ? 1 : b.order;

    if (order === 3) {
      lines.push(trimmed(b.a, b.b));
      lines.push(trimmed(b.a, b.b, mul(n, gap)));
      lines.push(trimmed(b.a, b.b, mul(n, -gap)));
      return;
    }
    if (order !== 2) {
      lines.push(trimmed(b.a, b.b));
      return;
    }

    // 이중결합은 어느 쪽에 둘째 선을 놓을지가 관건
    const ring = rings.filter((r) => r.includes(b.a) && r.includes(b.b)).sort((x, y) => x.length - y.length)[0];
    let side = 0;
    if (ring) {
      side = Math.sign(cross(d, sub(centroid(ring), pa)));
    } else {
      const terminal = (nbrs[b.a]?.length ?? 0) === 1 || (nbrs[b.b]?.length ?? 0) === 1;
      const labeledEnd = labeled[b.a] || labeled[b.b];
      if (!(terminal && labeledEnd)) {
        // 이웃 원자들이 몰린 쪽 (사슬의 C=C는 지그재그 안쪽으로)
        let s = 0;
        for (const [self, other] of [
          [b.a, b.b],
          [b.b, b.a],
        ] as const) {
          for (const m of nbrs[self] ?? []) if (m !== other) s += Math.sign(cross(d, sub(pos[m] as P2, pa)));
        }
        side = Math.sign(s);
      }
    }

    if (side === 0) {
      // 대칭 두 줄 (C=O, O=C=O)
      lines.push(trimmed(b.a, b.b, mul(n, gap / 2)));
      lines.push(trimmed(b.a, b.b, mul(n, -gap / 2)));
    } else {
      lines.push(trimmed(b.a, b.b));
      lines.push(trimmed(b.a, b.b, mul(n, side * gap), opt.innerTrim * opt.bond));
    }
  });

  const labels: AtomLabel[] = [];
  atoms.forEach((a, i) => {
    if (!labeled[i]) return;
    // 혼자인 원자: 16·17족은 수소를 앞에 (H₂O, H₂S, HCl), 나머지는 뒤에 (NH₃, CH₄) — 교과서 관행
    labels.push({
      at: pos[i] as P2,
      symbol: elementSymbol(a.z),
      hydrogens: a.h,
      hLeft: hLeftOf(i),
      charge: chargeText(a.chg),
    });
  });

  const circles = circleRings.map((r) => {
    const c = centroid(r);
    const apothem = Math.min(
      ...r.map((ai, j) => {
        const p = pos[ai] as P2;
        const q = pos[r[(j + 1) % r.length] as number] as P2;
        return len(sub(mul(add(p, q), 0.5), c));
      }),
    );
    return { c, r: apothem * opt.circleRatio };
  });

  // R/S는 원자 옆(이웃이 적은 쪽), E/Z는 이중결합 가운데 바깥쪽
  const stereo: ChemDrawing["stereo"] = [];
  if (opt.stereoLabels) {
    for (const [ai, text] of opt.stereoLabels.cip) {
      const p = pos[ai];
      if (!p) continue;
      let v: P2 = [0, 0];
      for (const m of nbrs[ai] ?? []) v = add(v, sub(p, pos[m] as P2));
      const L = len(v);
      const u: P2 = L > 1e-6 ? mul(v, 1 / L) : [0, -1];
      stereo.push({ at: add(p, mul(u, opt.bond * 0.55)), text });
    }
    for (const [a, b, text] of opt.stereoLabels.ez) {
      const pa = pos[a];
      const pb = pos[b];
      if (!pa || !pb) continue;
      const d = sub(pb, pa);
      const L = len(d) || 1;
      let n: P2 = [-d[1] / L, d[0] / L];
      // 이웃이 몰린 반대쪽
      let s = 0;
      for (const m of [...(nbrs[a] ?? []), ...(nbrs[b] ?? [])]) if (m !== a && m !== b) s += cross(d, sub(pos[m] as P2, pa));
      if (s > 0) n = mul(n, -1);
      stereo.push({ at: add(mul(add(pa, pb), 0.5), mul(n, opt.bond * 0.45)), text });
    }
  }

  // 여백: 기호·수소가 삐져나갈 자리
  const margin = opt.bond * 0.75;
  const xs = pos.map((p) => p[0]);
  const ys = pos.map((p) => p[1]);
  const minX = Math.min(...xs) - margin;
  const minY = Math.min(...ys) - margin;
  const shift = (p: P2): P2 => [p[0] - minX, p[1] - minY];
  return {
    lines: lines.map(([p, q]) => [shift(p), shift(q)]),
    labels: labels.map((l) => ({ ...l, at: shift(l.at) })),
    circles: circles.map((c) => ({ ...c, c: shift(c.c) })),
    wedges: wedges.map((w) => ({ ...w, from: shift(w.from), to: shift(w.to) })),
    stereo: stereo.map((t) => ({ ...t, at: shift(t.at) })),
    atoms: pos.map(shift),
    width: Math.max(...xs) + margin - minX,
    height: Math.max(...ys) + margin - minY,
  };
}
