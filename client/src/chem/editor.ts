/**
 * 구조식 직접 고치기 — 원자·결합 그래프를 손보고 RDKit이 다시 읽어 SMILES로 만든다.
 *   주고받는 형식: MOL 파일(V2000) 한 덩어리. 좌표가 있어서 쐐기(입체)·E/Z가 그대로 넘어간다.
 *   되는 것: 원소·전하 바꾸기, 원자 잇기·지우기, 결합 단일↔이중↔삼중, 쐐기·점선 쐐기, E/Z 뒤집기,
 *            고리 붙이기(3~8각, 벤젠), 작용기 붙이기, 첨가 반응(H₂·X₂·HX·H₂O — 마르코브니코프 규칙)
 * 이 파일은 순수 함수만 (RDKit 없이 테스트). 원자가 검사는 RDKit이 다시 읽을 때 한다.
 */

export interface EAtom {
  el: string;
  charge: number;
  x: number;
  y: number;
}
export interface EBond {
  a: number;
  b: number;
  /** 1 · 2 · 3 */
  order: number;
  /** 0 없음 · 1 쐐기(앞으로) · 6 점선 쐐기(뒤로) — a가 입체 중심 */
  stereo: 0 | 1 | 6;
}
export interface EMol {
  atoms: EAtom[];
  bonds: EBond[];
}

const BOND = 1.5; // RDKit 그림 좌표의 결합 길이

// ─────────────────────────────────────────────── MOL 파일 읽기·쓰기

export function fromMolblock(mb: string): EMol {
  const lines = mb.split(/\r?\n/);
  const counts = lines[3] ?? "";
  const na = Number(counts.slice(0, 3));
  const nb = Number(counts.slice(3, 6));
  const atoms: EAtom[] = [];
  for (let i = 0; i < na; i++) {
    const l = lines[4 + i] ?? "";
    const code = Number(l.slice(36, 39)) || 0;
    atoms.push({ x: Number(l.slice(0, 10)), y: Number(l.slice(10, 20)), el: l.slice(31, 34).trim(), charge: code ? 4 - code : 0 });
  }
  const bonds: EBond[] = [];
  for (let i = 0; i < nb; i++) {
    const l = lines[4 + na + i] ?? "";
    const st = Number(l.slice(9, 12));
    bonds.push({ a: Number(l.slice(0, 3)) - 1, b: Number(l.slice(3, 6)) - 1, order: Math.min(3, Number(l.slice(6, 9)) || 1), stereo: st === 1 ? 1 : st === 6 ? 6 : 0 });
  }
  // M  CHG 줄이 있으면 그게 기준
  for (const l of lines.slice(4 + na + nb)) {
    if (!l.startsWith("M  CHG")) continue;
    const f = l.slice(6).trim().split(/\s+/).map(Number);
    for (let k = 1; k + 1 < f.length; k += 2) {
      const atom = atoms[(f[k] as number) - 1];
      if (atom) atom.charge = f[k + 1] as number;
    }
  }
  return { atoms, bonds };
}

const pad = (v: string | number, n: number) => String(v).padStart(n, " ");
const fx = (v: number) => pad(v.toFixed(4), 10);

export function toMolblock(m: EMol): string {
  const out = ["", "  SketchLab", "", `${pad(m.atoms.length, 3)}${pad(m.bonds.length, 3)}  0  0  0  0  0  0  0  0999 V2000`];
  for (const a of m.atoms) out.push(`${fx(a.x)}${fx(a.y)}${fx(0)} ${a.el.padEnd(3, " ")} 0  0  0  0  0  0  0  0  0  0  0  0`);
  for (const b of m.bonds) out.push(`${pad(b.a + 1, 3)}${pad(b.b + 1, 3)}${pad(b.order, 3)}${pad(b.stereo, 3)}`);
  const charged = m.atoms.map((a, i) => [i + 1, a.charge] as const).filter(([, c]) => c !== 0);
  for (let k = 0; k < charged.length; k += 8) {
    const part = charged.slice(k, k + 8);
    out.push(`M  CHG${pad(part.length, 3)}${part.map(([i, c]) => `${pad(i, 4)}${pad(c, 4)}`).join("")}`);
  }
  out.push("M  END");
  return out.join("\n");
}

// ─────────────────────────────────────────────── 도움 함수

const clone = (m: EMol): EMol => ({ atoms: m.atoms.map((a) => ({ ...a })), bonds: m.bonds.map((b) => ({ ...b })) });
const neighbors = (m: EMol, i: number) => m.bonds.flatMap((b) => (b.a === i ? [b.b] : b.b === i ? [b.a] : []));
const VALENCE: Record<string, number> = { C: 4, Si: 4, N: 3, P: 3, B: 3, O: 2, S: 2, F: 1, Cl: 1, Br: 1, I: 1, H: 1 };

/** 붙은 수소 수 (기본 원자가 − 결합 차수 합, 전하는 N⁺처럼 원자가를 바꾼다) */
export function implicitH(m: EMol, i: number): number {
  const a = m.atoms[i];
  if (!a) return 0;
  const v = VALENCE[a.el];
  if (v === undefined) return 0;
  const used = m.bonds.reduce((s, b) => s + (b.a === i || b.b === i ? b.order : 0), 0);
  // N⁺·O⁺는 원자가 +1, C⁻ 등은 −1 … 탄소 양이온·음이온은 원자가 3
  const adj = a.el === "C" ? -Math.abs(a.charge) : a.charge;
  return Math.max(0, v + adj - used);
}

/** 원자 i에서 새 원자를 놓을 방향 — 이웃이 없는 쪽 (각도 평균의 반대, 사슬이면 지그재그) */
function freeDirection(m: EMol, i: number): [number, number] {
  const a = m.atoms[i] as EAtom;
  const ns = neighbors(m, i);
  if (ns.length === 0) return [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
  if (ns.length === 1) {
    const n = m.atoms[ns[0] as number] as EAtom;
    const ang = Math.atan2(a.y - n.y, a.x - n.x);
    // 지그재그: 이웃의 다른 이웃과 반대쪽으로 60° 꺾는다
    const nn = neighbors(m, ns[0] as number).filter((k) => k !== i)[0];
    let turn = Math.PI / 3;
    if (nn !== undefined) {
      const p = m.atoms[nn] as EAtom;
      const cross = (a.x - n.x) * (p.y - n.y) - (a.y - n.y) * (p.x - n.x);
      turn = cross > 0 ? -Math.PI / 3 : Math.PI / 3;
    }
    return [Math.cos(ang + turn), Math.sin(ang + turn)];
  }
  // 이웃 방향의 빈 각 중 가장 넓은 곳 한가운데
  const angs = ns.map((k) => Math.atan2((m.atoms[k] as EAtom).y - a.y, (m.atoms[k] as EAtom).x - a.x)).sort((p, q) => p - q);
  let best = 0;
  let bestGap = -1;
  for (let k = 0; k < angs.length; k++) {
    const from = angs[k] as number;
    const to = k + 1 < angs.length ? (angs[k + 1] as number) : (angs[0] as number) + 2 * Math.PI;
    if (to - from > bestGap) {
      bestGap = to - from;
      best = from + (to - from) / 2;
    }
  }
  return [Math.cos(best), Math.sin(best)];
}

function attach(m: EMol, to: number, el: string, order = 1, dir?: [number, number]): number {
  const a = m.atoms[to] as EAtom;
  const [dx, dy] = dir ?? freeDirection(m, to);
  m.atoms.push({ el, charge: 0, x: a.x + dx * BOND, y: a.y + dy * BOND });
  const i = m.atoms.length - 1;
  m.bonds.push({ a: to, b: i, order, stereo: 0 });
  return i;
}

// ─────────────────────────────────────────────── 원자

export function setElement(m0: EMol, i: number, el: string): EMol {
  const m = clone(m0);
  const a = m.atoms[i];
  if (a) {
    a.el = el;
    a.charge = 0;
  }
  return m;
}

export function shiftCharge(m0: EMol, i: number, d: 1 | -1): EMol {
  const m = clone(m0);
  const a = m.atoms[i];
  if (a) a.charge = Math.max(-3, Math.min(3, a.charge + d));
  return m;
}

export function addAtom(m0: EMol, i: number, el = "C"): EMol {
  const m = clone(m0);
  if (!m.atoms[i]) return m;
  attach(m, i, el);
  return m;
}

/** 원자 지우기 — 남은 덩어리 중 가장 큰 것만 (가운데를 지우면 둘로 나뉜다) */
export function removeAtom(m0: EMol, i: number): EMol {
  const keep = m0.atoms.map((_, k) => k).filter((k) => k !== i);
  const bonds = m0.bonds.filter((b) => b.a !== i && b.b !== i);
  const comp = new Map<number, number>();
  for (const s of keep) {
    if (comp.has(s)) continue;
    comp.set(s, s);
    const stack = [s];
    while (stack.length) {
      const c = stack.pop() as number;
      for (const b of bonds) {
        const o = b.a === c ? b.b : b.b === c ? b.a : -1;
        if (o >= 0 && !comp.has(o)) {
          comp.set(o, s);
          stack.push(o);
        }
      }
    }
  }
  const size = new Map<number, number>();
  for (const r of comp.values()) size.set(r, (size.get(r) ?? 0) + 1);
  const root = [...size.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const left = keep.filter((k) => comp.get(k) === root);
  const idx = new Map(left.map((k, n) => [k, n]));
  return {
    atoms: left.map((k) => ({ ...(m0.atoms[k] as EAtom) })),
    bonds: bonds.filter((b) => idx.has(b.a) && idx.has(b.b)).map((b) => ({ ...b, a: idx.get(b.a) as number, b: idx.get(b.b) as number })),
  };
}

// ─────────────────────────────────────────────── 결합

export function setOrder(m0: EMol, k: number, order: number): EMol {
  const m = clone(m0);
  const b = m.bonds[k];
  if (b) {
    b.order = order;
    if (order !== 1) b.stereo = 0;
  }
  return m;
}

/** 쐐기: 없음 → 쐐기(앞) → 점선 쐐기(뒤) → 없음. 좁은 끝은 이웃이 많은 쪽(입체 중심 쪽) */
export function cycleWedge(m0: EMol, k: number): EMol {
  const m = clone(m0);
  const b = m.bonds[k];
  if (!b || b.order !== 1) return m;
  if (neighbors(m, b.b).length > neighbors(m, b.a).length) [b.a, b.b] = [b.b, b.a];
  b.stereo = b.stereo === 0 ? 1 : b.stereo === 1 ? 6 : 0;
  return m;
}

/** 이중결합 E ↔ Z — 한쪽(b 쪽) 곁가지를 결합 축에 대해 뒤집는다. 고리 안 이중결합은 못 뒤집는다 */
export function flipEZ(m0: EMol, k: number): EMol | null {
  const m = clone(m0);
  const bond = m.bonds[k];
  if (!bond || bond.order !== 2) return null;
  // 양 끝 모두 다른 원자가 붙어 있어야 E/Z가 있다 (=CH₂ 끝이면 뒤집어도 같은 분자)
  if (neighbors(m, bond.a).length < 2 || neighbors(m, bond.b).length < 2) return null;
  // b에서 시작해 a를 건너지 않고 닿는 원자들
  const side = new Set<number>([bond.b]);
  const stack = [bond.b];
  while (stack.length) {
    const c = stack.pop() as number;
    for (const n of neighbors(m, c)) {
      if (c === bond.b && n === bond.a) continue;
      if (n === bond.a) return null; // 고리
      if (!side.has(n)) {
        side.add(n);
        stack.push(n);
      }
    }
  }
  const A = m.atoms[bond.a] as EAtom;
  const B = m.atoms[bond.b] as EAtom;
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const L2 = dx * dx + dy * dy || 1;
  for (const i of side) {
    if (i === bond.b) continue;
    const p = m.atoms[i] as EAtom;
    // 결합 축(A→B 직선)에 대한 거울 대칭
    const t = ((p.x - A.x) * dx + (p.y - A.y) * dy) / L2;
    const fxp = A.x + t * dx;
    const fyp = A.y + t * dy;
    p.x = 2 * fxp - p.x;
    p.y = 2 * fyp - p.y;
  }
  return m;
}

// ─────────────────────────────────────────────── 고리·작용기

/** 원자 i에 n각 고리 붙이기 (i가 고리의 한 꼭짓점) — aromatic이면 벤젠처럼 이중결합을 번갈아 */
export function addRing(m0: EMol, i: number, n: number, aromatic = false, el = "C"): EMol {
  const m = clone(m0);
  const a = m.atoms[i];
  if (!a || n < 3 || n > 8) return m;
  const [dx, dy] = freeDirection(m, i);
  const R = BOND / (2 * Math.sin(Math.PI / n));
  const cx = a.x + dx * R;
  const cy = a.y + dy * R;
  const start = Math.atan2(a.y - cy, a.x - cx);
  const ring = [i];
  for (let k = 1; k < n; k++) {
    const ang = start + (2 * Math.PI * k) / n;
    m.atoms.push({ el, charge: 0, x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang) });
    ring.push(m.atoms.length - 1);
  }
  for (let k = 0; k < n; k++) {
    // 방향족 6각: i에 이미 이중결합이 있으면 i가 낀 두 결합은 단일로 시작
    const order = aromatic && n === 6 ? (k % 2 === 0 ? 2 : 1) : 1;
    m.bonds.push({ a: ring[k] as number, b: ring[(k + 1) % n] as number, order, stereo: 0 });
  }
  const usedAt = (j: number) => m.bonds.reduce((s, b) => s + (b.a === j || b.b === j ? b.order : 0), 0);
  if (aromatic && n === 6 && usedAt(i) > (VALENCE[a.el] ?? 4)) {
    // 원자가가 넘치면 번갈이를 한 칸 민다
    for (let k = 0; k < n; k++) (m.bonds[m.bonds.length - n + k] as EBond).order = k % 2 === 0 ? 1 : 2;
  }
  return m;
}

export type Group = "CH3" | "OH" | "NH2" | "CHO" | "C=O" | "COOH" | "COOCH3" | "OCH3" | "CONH2" | "NO2" | "CN" | "Ph" | "F" | "Cl" | "Br" | "I" | "SH";

export const GROUPS: Array<{ id: Group; label: string; ko: string; en: string }> = [
  { id: "CH3", label: "–CH₃", ko: "메틸", en: "methyl" },
  { id: "OH", label: "–OH", ko: "하이드록시", en: "hydroxy" },
  { id: "NH2", label: "–NH₂", ko: "아미노", en: "amino" },
  { id: "CHO", label: "–CHO", ko: "알데하이드", en: "aldehyde" },
  { id: "C=O", label: "=O", ko: "케톤(카보닐)", en: "ketone (carbonyl)" },
  { id: "COOH", label: "–COOH", ko: "카복실산", en: "carboxylic acid" },
  { id: "COOCH3", label: "–COOCH₃", ko: "에스터", en: "ester" },
  { id: "OCH3", label: "–OCH₃", ko: "에터", en: "ether" },
  { id: "CONH2", label: "–CONH₂", ko: "아마이드", en: "amide" },
  { id: "NO2", label: "–NO₂", ko: "나이트로", en: "nitro" },
  { id: "CN", label: "–C≡N", ko: "나이트릴", en: "nitrile" },
  { id: "Ph", label: "–C₆H₅", ko: "페닐", en: "phenyl" },
  { id: "SH", label: "–SH", ko: "싸이올", en: "thiol" },
  { id: "F", label: "–F", ko: "플루오로", en: "fluoro" },
  { id: "Cl", label: "–Cl", ko: "클로로", en: "chloro" },
  { id: "Br", label: "–Br", ko: "브로모", en: "bromo" },
  { id: "I", label: "–I", ko: "아이오도", en: "iodo" },
];

export function addGroup(m0: EMol, i: number, g: Group): EMol {
  const m = clone(m0);
  if (!m.atoms[i]) return m;
  switch (g) {
    case "CH3":
      attach(m, i, "C");
      break;
    case "OH":
      attach(m, i, "O");
      break;
    case "SH":
      attach(m, i, "S");
      break;
    case "NH2":
      attach(m, i, "N");
      break;
    case "F":
    case "Cl":
    case "Br":
    case "I":
      attach(m, i, g);
      break;
    case "C=O":
      attach(m, i, "O", 2);
      break;
    case "CHO": {
      const c = attach(m, i, "C");
      attach(m, c, "O", 2);
      break;
    }
    case "COOH": {
      const c = attach(m, i, "C");
      attach(m, c, "O", 2);
      attach(m, c, "O");
      break;
    }
    case "COOCH3": {
      const c = attach(m, i, "C");
      attach(m, c, "O", 2);
      const o = attach(m, c, "O");
      attach(m, o, "C");
      break;
    }
    case "OCH3": {
      const o = attach(m, i, "O");
      attach(m, o, "C");
      break;
    }
    case "CONH2": {
      const c = attach(m, i, "C");
      attach(m, c, "O", 2);
      attach(m, c, "N");
      break;
    }
    case "NO2": {
      const n = attach(m, i, "N");
      (m.atoms[n] as EAtom).charge = 1;
      attach(m, n, "O", 2);
      const o = attach(m, n, "O");
      (m.atoms[o] as EAtom).charge = -1;
      break;
    }
    case "CN": {
      const c = attach(m, i, "C");
      // 나이트릴은 일직선 (C–C≡N 180°)
      const ci = m.atoms[c] as EAtom;
      const a = m.atoms[i] as EAtom;
      attach(m, c, "N", 3, [(ci.x - a.x) / BOND, (ci.y - a.y) / BOND]);
      break;
    }
    case "Ph": {
      const c = attach(m, i, "C");
      return addRing(m, c, 6, true);
    }
  }
  return m;
}

// ─────────────────────────────────────────────── 첨가 반응 (이중·삼중 결합에)

export type Reagent = "H2" | "Br2" | "Cl2" | "HBr" | "HCl" | "H2O";

export const REAGENTS: Array<{ id: Reagent; label: string; ko: string; en: string }> = [
  { id: "H2", label: "H₂", ko: "수소 첨가 (Pt·Ni 촉매)", en: "Hydrogenation (Pt/Ni catalyst)" },
  { id: "Br2", label: "Br₂", ko: "브로민 첨가 (적갈색이 사라짐)", en: "Bromination (red-brown colour fades)" },
  { id: "Cl2", label: "Cl₂", ko: "염소 첨가", en: "Chlorination" },
  { id: "HBr", label: "HBr", ko: "HBr 첨가 (마르코브니코프)", en: "HBr addition (Markovnikov)" },
  { id: "HCl", label: "HCl", ko: "HCl 첨가 (마르코브니코프)", en: "HCl addition (Markovnikov)" },
  { id: "H2O", label: "H₂O", ko: "물 첨가 (산 촉매, 마르코브니코프)", en: "Hydration (acid catalyst, Markovnikov)" },
];

/**
 * 첨가 반응 — 결합 차수를 하나 낮추고 양 끝에 원자를 붙인다.
 * HX·H₂O는 마르코브니코프: H는 수소가 더 많은 탄소에, X·OH는 수소가 적은(더 치환된) 탄소에.
 * 고친 분자와 설명 한 줄. 이중·삼중 결합이 아니면 null.
 */
export function addAcross(m0: EMol, k: number, r: Reagent): { mol: EMol; note: { ko: string; en: string } } | null {
  const bond = m0.bonds[k];
  if (!bond || bond.order < 2) return null;
  const m = clone(m0);
  const b = m.bonds[k] as EBond;
  b.order -= 1;
  b.stereo = 0;
  const hA = implicitH(m0, b.a);
  const hB = implicitH(m0, b.b);
  // X가 갈 탄소: 수소가 적은 쪽 (같으면 a)
  const xAt = hA < hB ? b.a : hB < hA ? b.b : b.a;
  switch (r) {
    case "H2":
      return { mol: m, note: { ko: "H₂ 첨가: 양쪽 탄소에 H가 하나씩 → 결합이 하나 줄어요", en: "H₂ adds one H to each carbon, so the bond order drops by one" } };
    case "Br2":
    case "Cl2": {
      const X = r === "Br2" ? "Br" : "Cl";
      attach(m, b.a, X);
      attach(m, b.b, X);
      return { mol: m, note: { ko: `${X}₂ 첨가: 양쪽 탄소에 ${X}가 하나씩 (다이할로젠화물)`, en: `${X}₂ adds one ${X} to each carbon (a vicinal dihalide)` } };
    }
    case "HBr":
    case "HCl":
    case "H2O": {
      const X = r === "HBr" ? "Br" : r === "HCl" ? "Cl" : "O";
      attach(m, xAt, X);
      const same = hA === hB;
      const what = r === "H2O" ? "OH" : X;
      return {
        mol: m,
        note: same
          ? { ko: `${r === "H2O" ? "H₂O" : "H" + X} 첨가: 양쪽 탄소가 같아서 어느 쪽이든 같은 물질`, en: `Both carbons are equivalent, so either orientation gives the same product` }
          : { ko: `마르코브니코프 규칙: H는 수소가 많은 탄소에, ${what}는 수소가 적은 탄소에 (더 안정한 탄소 양이온을 거친다)`, en: `Markovnikov's rule: H goes to the carbon with more hydrogens and ${what} to the more substituted carbon (via the more stable carbocation)` },
      };
    }
  }
}
