import type { MainModule } from "@rdkit/rdkit";
import wasmUrl from "@rdkit/rdkit/RDKit_minimal.wasm?url";

/**
 * RDKit.js 로더 (마스터스펙 v4 §13.1) — 약 7 MB WASM이라 화학 구조식을 처음 그릴 때만 내려받는다.
 * 하는 일은 하나: SMILES → 2D 좌표가 든 JSON. 그리기는 chem/layout.ts.
 */

let module: Promise<MainModule> | null = null;

export function loadRDKit(): Promise<MainModule> {
  module ??= import("@rdkit/rdkit").then((m) => m.default({ locateFile: () => wasmUrl }));
  // 실패하면 다음 번에 다시 시도할 수 있게
  module.catch(() => {
    module = null;
  });
  return module;
}

/**
 * SMILES → RDKit JSON (교과서 배치 좌표 포함). 잘못된 SMILES면 null.
 * explicitH: 수소를 원자로 꺼내 놓는다 (완전 구조식).
 */
/** MOL 파일 → 정규 SMILES (입체 포함). 원자가가 맞지 않는 등 읽지 못하면 null */
export function smilesFromMolblock(rd: MainModule, molblock: string): string | null {
  const mol = rd.get_mol(molblock);
  if (!mol) return null;
  try {
    return mol.is_valid() ? mol.get_smiles() : null;
  } finally {
    mol.delete();
  }
}

export function moleculeJson(rd: MainModule, smiles: string, explicitH: boolean): string | null {
  return depict(rd, smiles, explicitH)?.json ?? null;
}

/** 그림에 필요한 것 한 번에 — 좌표 JSON + 입체 쐐기 + R/S·E/Z + 정규 SMILES(이름 찾기용) */
export interface Depiction {
  json: string;
  /** [입체 중심 원자, 다른 끝, 쐐기 종류] — molblock의 결합 입체 표시 (1 = 쐐기, 6 = 점선 쐐기) */
  wedges: Array<[number, number, "wedge" | "hash"]>;
  /** [원자, "R" | "S"] */
  cip: Array<[number, string]>;
  /** [원자, 원자, "E" | "Z"] */
  ez: Array<[number, number, string]>;
  canonical: string;
  /** 좌표·쐐기가 든 MOL 파일 — 구조 고치기(editor.ts)가 이걸 받아 손본다 */
  molblock: string;
}

export function depict(rd: MainModule, smiles: string, explicitH: boolean): Depiction | null {
  let mol = rd.get_mol(smiles);
  if (!mol) return null;
  try {
    const canonical = mol.get_smiles();
    if (explicitH) {
      const withH = rd.get_mol(mol.add_hs());
      mol.delete();
      mol = withH;
      if (!mol) return null;
    }
    // 골격식은 CoordGen (고리·사슬이 반듯). 완전 구조식은 RDKit 기본 배치가 교과서처럼
    // H–C–C–O를 일직선, H를 위아래 직각으로 놓는다 (CoordGen은 H를 비스듬히 흩뜨린다).
    mol.set_new_coords(!explicitH);
    // 방향 다듬기는 모양만 바꾼다. 메테인+H처럼 무거운 원자 결합이 없으면 RDKit이 예외를 던지는데,
    // 이때는 방금 놓은 좌표(결합 길이 1.5 그대로)를 쓰면 된다.
    try {
      mol.normalize_depiction(1);
      mol.straighten_depiction();
    } catch {
      /* 다듬기 생략 */
    }
    const json = mol.get_json();
    const wedges: Depiction["wedges"] = [];
    const molblock = mol.get_molblock();
    const lines = molblock.split("\n");
    const counts = lines[3] ?? "";
    const nAtoms = Number(counts.slice(0, 3));
    const nBonds = Number(counts.slice(3, 6));
    for (let i = 0; i < nBonds; i++) {
      const l = lines[4 + nAtoms + i] ?? "";
      const flag = Number(l.slice(9, 12));
      if (flag === 1 || flag === 6) wedges.push([Number(l.slice(0, 3)) - 1, Number(l.slice(3, 6)) - 1, flag === 1 ? "wedge" : "hash"]);
    }
    let cip: Depiction["cip"] = [];
    let ez: Depiction["ez"] = [];
    try {
      const t = JSON.parse(mol.get_stereo_tags()) as { CIP_atoms?: Array<[number, string]>; CIP_bonds?: Array<[number, number, string]> };
      cip = (t.CIP_atoms ?? []).map(([a, l]) => [a, l.replace(/[()]/g, "")]);
      ez = (t.CIP_bonds ?? []).map(([a, b, l]) => [a, b, l.replace(/[()]/g, "")]);
    } catch {
      /* 입체 표시 생략 */
    }
    return { json, wedges, cip, ez, canonical, molblock };
  } finally {
    mol?.delete();
  }
}
