import type { MainModule } from "@rdkit/rdkit";
import { elementSymbol } from "./layout";
import PUBCHEM from "./pubchem.json";

/**
 * 물성 카드 — 분자 하나의 성질을 계산하거나(RDKit) 찾아온다(PubChem).
 *   계산: 분자식(힐 표기)·분자량·작용기·고리·방향족 고리·입체 중심·수소 결합 주개/받개·logP·극성 표면적
 *   찾아옴: 녹는점·끓는점 (PubChem 실험값 여러 개의 가운데 값, °C) → 25 °C에서의 상태
 * pubchem.json은 카탈로그 분자를 PubChem과 대조(InChIKey가 같은 것만)해 만든 표다.
 */

export interface MolProps {
  formula: string;
  /** g/mol */
  mw: number;
  groups: string[];
  rings: number;
  aromaticRings: number;
  stereoCenters: number;
  hbd: number;
  hba: number;
  logP: number;
  tpsa: number;
  /** PubChem 값 (없으면 undefined) */
  mp?: number;
  bp?: number;
  state?: "고체" | "액체" | "기체";
  iupac?: string;
  cid?: number;
}

/** 작용기 — 위에서부터 (더 구체적인 것이 먼저, 겹치는 일반 이름은 뺀다) */
const GROUPS: Array<[name: string, smarts: string, hides?: string[]]> = [
  ["카복실산", "[CX3](=O)[OX2H1,OX1-]", ["알코올", "케톤"]],
  ["에스터", "[#6][CX3](=O)[OX2][#6]", ["에터", "케톤"]],
  ["산 무수물", "[CX3](=O)[OX2][CX3](=O)", ["에스터", "에터", "케톤"]],
  ["아마이드", "[CX3](=O)[NX3]", ["아민", "케톤"]],
  ["산 할로젠화물", "[CX3](=O)[Cl,Br,F,I]", ["할로젠", "케톤"]],
  ["알데하이드", "[CX3H1](=O)[#6,#1]", []],
  ["케톤", "[#6][CX3](=O)[#6]", []],
  ["페놀", "[OX2H]c", ["알코올"]],
  ["알코올", "[OX2H][CX4,CX3;!$(C=O)]", []],
  ["에터", "[OD2;!$(OC=O)]([#6])[#6]", []],
  ["나이트로", "[N+](=O)[O-]", []],
  ["나이트릴", "[CX2]#[NX1]", []],
  ["아민", "[NX3;!$(NC=O);!$(N=*);!$([N+]);!$(Na);!$(N-a)]", []],
  ["아닐린형 아민", "[NX3;H2,H1;!$(NC=O)]c", []],
  ["방향족 질소 고리", "n", []],
  ["싸이올", "[SX2H]", []],
  ["설폰산", "S(=O)(=O)[OX2H1]", []],
  ["인산기", "P(=O)(O)O", []],
  ["할로젠", "[F,Cl,Br,I]", []],
  ["알카인 (삼중 결합)", "C#C", []],
  ["알켄 (이중 결합)", "C=C", []],
  ["방향족 고리", "a", []],
];

type PubchemRow = { cid: number; iupac?: string; mp?: number; bp?: number };
const TABLE = PUBCHEM as Record<string, PubchemRow>;

/** 정규 SMILES → PubChem 값 (RDKit으로 카탈로그 SMILES를 정규화해 한 번 만든다) */
let byCanonical: Map<string, PubchemRow> | null = null;
function pubchemRow(rd: MainModule, canonical: string): PubchemRow | undefined {
  if (!byCanonical) {
    byCanonical = new Map();
    for (const [smi, row] of Object.entries(TABLE)) {
      const m = rd.get_mol(smi);
      if (!m) continue;
      byCanonical.set(m.get_smiles(), row);
      m.delete();
    }
  }
  return byCanonical.get(canonical);
}

/** 힐 표기: C 먼저, H 다음, 나머지는 알파벳 */
export function hillFormula(counts: Map<string, number>): string {
  const keys = [...counts.keys()];
  const hasC = counts.has("C");
  const order = hasC ? ["C", "H", ...keys.filter((k) => k !== "C" && k !== "H").sort()] : keys.sort();
  return order
    .filter((k) => counts.get(k))
    .map((k) => {
      const n = counts.get(k) as number;
      return n === 1 ? k : `${k}${toSub(n)}`;
    })
    .join("");
}
const SUB = "₀₁₂₃₄₅₆₇₈₉";
const toSub = (n: number) => String(n).replace(/\d/g, (d) => SUB[+d] as string);

export function moleculeProps(rd: MainModule, smiles: string): MolProps | null {
  const mol = rd.get_mol(smiles);
  if (!mol) return null;
  try {
    const canonical = mol.get_smiles();
    // 분자식: 원자 + 암시적 수소, 전하는 뒤에 (이온 쌍은 점으로 나뉘어도 한 식으로)
    const json = JSON.parse(mol.get_json()) as {
      defaults?: { atom?: { z?: number; impHs?: number; chg?: number } };
      molecules: Array<{ atoms: Array<{ z?: number; impHs?: number; chg?: number }> }>;
    };
    const def = json.defaults?.atom ?? {};
    const counts = new Map<string, number>();
    let charge = 0;
    for (const m of json.molecules) {
      for (const a of m.atoms) {
        const sym = elementSymbol(a.z ?? def.z ?? 6);
        counts.set(sym, (counts.get(sym) ?? 0) + 1);
        const h = a.impHs ?? def.impHs ?? 0;
        if (h) counts.set("H", (counts.get("H") ?? 0) + h);
        charge += a.chg ?? def.chg ?? 0;
      }
    }
    let formula = hillFormula(counts);
    if (charge) formula += Math.abs(charge) === 1 ? (charge > 0 ? "⁺" : "⁻") : `${String(Math.abs(charge)).replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[+d] as string)}${charge > 0 ? "⁺" : "⁻"}`;

    const desc = JSON.parse(mol.get_descriptors()) as Record<string, number>;
    const found: string[] = [];
    const hidden = new Set<string>();
    for (const [name, smarts, hides] of GROUPS) {
      if (hidden.has(name)) continue;
      const q = rd.get_qmol(smarts);
      if (!q) continue;
      const hits = JSON.parse(mol.get_substruct_matches(q)) as unknown[];
      q.delete();
      if (hits.length) {
        found.push(name);
        for (const h of hides ?? []) hidden.add(h);
      }
    }
    const groups = found.filter((g) => !hidden.has(g));
    const row = pubchemRow(rd, canonical);
    const props: MolProps = {
      formula,
      mw: desc.amw ?? 0,
      groups,
      rings: desc.NumRings ?? 0,
      aromaticRings: desc.NumAromaticRings ?? 0,
      stereoCenters: desc.NumAtomStereoCenters ?? 0,
      hbd: desc.NumHBD ?? 0,
      hba: desc.NumHBA ?? 0,
      logP: desc.CrippenClogP ?? 0,
      tpsa: desc.tpsa ?? 0,
    };
    if (row) {
      props.cid = row.cid;
      if (row.iupac) props.iupac = row.iupac;
      if (row.mp != null) props.mp = row.mp;
      if (row.bp != null) props.bp = row.bp;
      const st = stateAt25(row.mp, row.bp);
      if (st) props.state = st;
    }
    return props;
  } finally {
    mol.delete();
  }
}

/** 25 °C에서의 상태 — 녹는점이 25보다 높으면 고체, 아니면 끓는점으로 액체/기체 */
export function stateAt25(mp?: number, bp?: number): MolProps["state"] | undefined {
  if (mp != null && mp > 25) return "고체";
  if (bp != null) return bp > 25 ? "액체" : "기체";
  return undefined;
}
