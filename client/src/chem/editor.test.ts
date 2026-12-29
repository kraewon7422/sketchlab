import initRDKit from "@rdkit/rdkit";
import { beforeAll, describe, expect, it } from "vitest";
import { addAcross, addAtom, addGroup, addRing, cycleWedge, flipEZ, fromMolblock, removeAtom, setElement, setOrder, shiftCharge, toMolblock, type EMol } from "./editor";
import { depict, smilesFromMolblock } from "./rdkit";

let rd: Awaited<ReturnType<typeof initRDKit>>;
beforeAll(async () => {
  rd = await initRDKit();
}, 60_000);

const mol = (smiles: string): EMol => fromMolblock(depict(rd, smiles, false)!.molblock);
const smi = (m: EMol) => smilesFromMolblock(rd, toMolblock(m));
const canon = (s: string) => {
  const m = rd.get_mol(s)!;
  const c = m.get_smiles();
  m.delete();
  return c;
};
/** 원소가 el인 첫 원자 */
const at = (m: EMol, el: string, nth = 0) => m.atoms.map((a, i) => [a.el, i] as const).filter(([e]) => e === el)[nth]![1];
const doubleBond = (m: EMol) => m.bonds.findIndex((b) => b.order === 2);

describe("MOL 파일 왕복", () => {
  it("읽고 다시 써도 같은 분자 (입체·전하 포함)", () => {
    for (const s of ["CCO", "C[C@H](N)C(=O)O", "C/C=C/C", "O=[N+]([O-])c1ccccc1", "c1ccccc1"]) expect(smi(mol(s))).toBe(canon(s));
  });
});

describe("원자·결합 고치기", () => {
  it("원소 바꾸기·잇기·지우기·전하", () => {
    expect(smi(setElement(mol("CCC"), 2, "O"))).toBe(canon("CCO"));
    expect(smi(addAtom(mol("CC"), 1, "N"))).toBe(canon("CCN"));
    expect(smi(removeAtom(mol("CCCO"), 3))).toBe(canon("CCC"));
    expect(smi(shiftCharge(mol("CN"), 1, 1))).toBe(canon("C[NH3+]"));
  });
  it("결합 차수: 에테인 → 에텐 → 에타인", () => {
    expect(smi(setOrder(mol("CC"), 0, 2))).toBe(canon("C=C"));
    expect(smi(setOrder(mol("CC"), 0, 3))).toBe(canon("C#C"));
  });
  it("원자가가 넘치면 RDKit이 거절 (탄소 결합 5개)", () => {
    const m = setOrder(mol("CC(C)(C)C"), 0, 2);
    expect(smi(m)).toBeNull();
  });
});

describe("입체", () => {
  it("쐐기 하나로 키랄 중심이 생기고, 다시 누르면 반대(점선) → 거울상", () => {
    const base = mol("CC(N)C(=O)O");
    const k = base.bonds.findIndex((b) => (base.atoms[b.a]!.el === "N" || base.atoms[b.b]!.el === "N"));
    const w1 = cycleWedge(base, k);
    const w2 = cycleWedge(w1, k);
    const s1 = smi(w1)!;
    const s2 = smi(w2)!;
    expect(s1).toMatch(/@/);
    expect(s2).toMatch(/@/);
    expect(s1).not.toBe(s2);
    expect(new Set([s1, s2])).toEqual(new Set([canon("C[C@H](N)C(=O)O"), canon("C[C@@H](N)C(=O)O")]));
  });
  it("E ↔ Z 뒤집기 (trans-2-뷰텐 → cis)", () => {
    const m = mol("C/C=C/C");
    expect(smi(flipEZ(m, doubleBond(m))!)).toBe(canon("C/C=C\\C"));
  });
  it("고리 안 이중결합은 뒤집지 않는다", () => {
    const m = mol("C1=CCCCC1");
    expect(flipEZ(m, doubleBond(m))).toBeNull();
    const t = mol("CC=C");
    expect(flipEZ(t, doubleBond(t))).toBeNull(); // 끝 이중결합은 E/Z 없음
  });
});

describe("고리·작용기", () => {
  it("고리는 누른 원자를 꼭짓점으로 붙는다: 에테인 끝 → 톨루엔·메틸사이클로헥세인", () => {
    expect(smi(addRing(mol("C"), 0, 6, true))).toBe(canon("c1ccccc1"));
    expect(smi(addRing(mol("CC"), 1, 6, true))).toBe(canon("Cc1ccccc1"));
    expect(smi(addRing(mol("CC"), 1, 6))).toBe(canon("CC1CCCCC1"));
    expect(smi(addRing(mol("CCC"), 2, 3))).toBe(canon("CCC1CC1"));
  });
  it("작용기 붙이기", () => {
    const b = mol("c1ccccc1");
    expect(smi(addGroup(b, 0, "COOH"))).toBe(canon("OC(=O)c1ccccc1"));
    expect(smi(addGroup(b, 0, "NO2"))).toBe(canon("O=[N+]([O-])c1ccccc1"));
    expect(smi(addGroup(mol("CC"), 1, "CHO"))).toBe(canon("CCC=O"));
    expect(smi(addGroup(mol("CCC"), 1, "C=O"))).toBe(canon("CC(C)=O"));
    expect(smi(addGroup(mol("CC"), 1, "COOCH3"))).toBe(canon("CCC(=O)OC"));
    expect(smi(addGroup(mol("CC"), 1, "CN"))).toBe(canon("CCC#N"));
    expect(smi(addGroup(mol("CC"), 1, "Ph"))).toBe(canon("CCc1ccccc1"));
    expect(smi(addGroup(mol("CC"), 1, "CONH2"))).toBe(canon("CCC(N)=O"));
  });
});

describe("첨가 반응", () => {
  it("에텐 + H₂ → 에테인, + Br₂ → 1,2-다이브로모에테인", () => {
    const e = mol("C=C");
    expect(smi(addAcross(e, 0, "H2")!.mol)).toBe(canon("CC"));
    expect(smi(addAcross(e, 0, "Br2")!.mol)).toBe(canon("BrCCBr"));
  });
  it("프로펜 + HBr → 2-브로모프로페인 (마르코브니코프), + H₂O → 2-프로판올", () => {
    const p = mol("CC=C");
    const k = doubleBond(p);
    const r = addAcross(p, k, "HBr")!;
    expect(smi(r.mol)).toBe(canon("CC(C)Br"));
    expect(r.note.en).toMatch(/Markovnikov/);
    expect(smi(addAcross(p, k, "H2O")!.mol)).toBe(canon("CC(C)O"));
  });
  it("에타인 + H₂ → 에텐 (한 번), 단일 결합에는 첨가 안 됨", () => {
    expect(smi(addAcross(mol("C#C"), 0, "H2")!.mol)).toBe(canon("C=C"));
    expect(addAcross(mol("CC"), 0, "H2")).toBeNull();
  });
  it("at() 도우미", () => {
    expect(at(mol("CCO"), "O")).toBe(2);
  });
});
