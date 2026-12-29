import initRDKit from "@rdkit/rdkit";
import { beforeAll, describe, expect, it } from "vitest";
import { chem } from "../render/theme";
import { layoutMolecule } from "./layout";
import { CATEGORIES, MOLECULES, nameByStructure } from "./names";
import { hillFormula, moleculeProps, stateAt25 } from "./props";
import { depict } from "./rdkit";

let rd: Awaited<ReturnType<typeof initRDKit>>;
beforeAll(async () => {
  rd = await initRDKit();
}, 60_000);

const canon = (s: string) => {
  const m = rd.get_mol(s);
  if (!m) return null;
  const c = m.get_smiles();
  m.delete();
  return c;
};

describe("물성 카드", () => {
  it("에탄올: C₂H₆O · 46.07 g/mol · 알코올 · 액체 · PubChem 녹는점·끓는점", () => {
    const p = moleculeProps(rd, "CCO");
    expect(p?.formula).toBe("C₂H₆O");
    expect(p?.mw).toBeCloseTo(46.07, 1);
    expect(p?.groups).toContain("알코올");
    expect(p?.state).toBe("액체");
    expect(p?.mp).toBe(-114);
    expect(p?.bp).toBe(78);
  });
  it("아세트산: 카복실산이면 알코올·케톤을 따로 쓰지 않는다", () => {
    const p = moleculeProps(rd, "CC(=O)O");
    expect(p?.groups).toEqual(["카복실산"]);
  });
  it("아세트산 에틸: 에스터 (에터·케톤 아님)", () => {
    expect(moleculeProps(rd, "CCOC(C)=O")?.groups).toEqual(["에스터"]);
  });
  it("아스피린: 방향족 고리 1 · 에스터 · 카복실산 · 고체", () => {
    const p = moleculeProps(rd, "CC(=O)Oc1ccccc1C(=O)O");
    expect(p?.aromaticRings).toBe(1);
    expect(p?.groups).toEqual(expect.arrayContaining(["카복실산", "에스터", "방향족 고리"]));
    expect(p?.state).toBe("고체");
  });
  it("메테인은 기체, 입체 중심 수를 센다 (L-알라닌 1개)", () => {
    expect(moleculeProps(rd, "C")?.state).toBe("기체");
    expect(moleculeProps(rd, "C[C@H](N)C(=O)O")?.stereoCenters).toBe(1);
  });
  it("이온 화합물 분자식: 염화 나트륨 = ClNa (힐 표기, 탄소 없음 → 알파벳)", () => {
    expect(moleculeProps(rd, "[Na+].[Cl-]")?.formula).toBe("ClNa");
  });
  it("힐 표기: C 다음 H, 나머지 알파벳", () => {
    expect(hillFormula(new Map([["O", 1], ["H", 6], ["C", 2]]))).toBe("C₂H₆O");
  });
  it("25 °C 상태 규칙", () => {
    expect(stateAt25(100, 300)).toBe("고체");
    expect(stateAt25(-10, 80)).toBe("액체");
    expect(stateAt25(-200, -100)).toBe("기체");
    expect(stateAt25(-10, undefined)).toBeUndefined();
  });
  it("PubChem 끓는점은 녹는점보다 20 °C 이상 높다 (분해 온도를 끓는점으로 잘못 쓰지 않게)", async () => {
    const t = (await import("./pubchem.json")).default as Record<string, { mp?: number; bp?: number }>;
    for (const v of Object.values(t)) if (v.mp != null && v.bp != null) expect(v.bp - v.mp).toBeGreaterThanOrEqual(20);
  });
});

describe("입체 표시", () => {
  it("L-알라닌: 쐐기 1개, (S)", () => {
    const dp = depict(rd, "C[C@H](N)C(=O)O", false);
    expect(dp?.wedges).toHaveLength(1);
    expect(dp?.cip).toEqual([[1, "S"]]);
    const d = layoutMolecule(dp!.json, { ...chem, showCarbons: false, aromaticCircle: false, wedges: dp!.wedges, stereoLabels: { cip: dp!.cip, ez: dp!.ez } });
    expect(d.wedges).toHaveLength(1);
    expect(d.stereo.map((s) => s.text)).toEqual(["S"]);
    // 쐐기는 선 목록에서 빠진다 (같은 결합을 두 번 그리지 않는다)
    // 결합 5개 = 단일 3(선 3) + C=O(선 2) + 쐐기 1 → 선 5개
    expect(d.lines).toHaveLength(5);
  });
  it("trans-2-뷰텐: E 표시, 쐐기 없음", () => {
    const dp = depict(rd, "C/C=C/C", false);
    expect(dp?.wedges).toHaveLength(0);
    expect(dp?.ez.map((e) => e[2])).toEqual(["E"]);
  });
  it("이름 붙은 키랄 분자의 R/S가 이름과 맞는다", () => {
    for (const [smiles, name] of MOLECULES) {
      const m = /^\(([RS])\)-/.exec(name);
      if (!m) continue;
      const dp = depict(rd, smiles, false);
      expect(dp?.cip.map((c) => c[1]), name).toEqual([m[1]]);
    }
  });
});

describe("구조로 이름 찾기", () => {
  it("다르게 쓴 SMILES도 같은 물질이면 이름을 찾는다", () => {
    expect(nameByStructure(canon("OCC")!, canon)).toBe("에탄올");
    expect(nameByStructure(canon("C1=CC=CC=C1")!, canon)).toBe("벤젠");
    expect(nameByStructure(canon("CCCCCCCCCCCO")!, canon)).toBeUndefined();
  });
  it("카탈로그: 분류마다 분자가 있고 칩 이름은 모두 목록에 있다", () => {
    const names = new Set(MOLECULES.map((e) => e[1]));
    for (const c of CATEGORIES) {
      expect(c.items.length).toBeGreaterThan(5);
      for (const chip of c.chips ?? []) expect(names.has(chip), chip).toBe(true);
    }
    expect(MOLECULES.length).toBeGreaterThanOrEqual(340);
  });
});
