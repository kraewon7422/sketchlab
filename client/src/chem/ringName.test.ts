import initRDKit from "@rdkit/rdkit";
import { beforeAll, describe, expect, it } from "vitest";
import { fromMolblock } from "./editor";
import { depict } from "./rdkit";
import { nameRing } from "./ringName";

let rd: Awaited<ReturnType<typeof initRDKit>>;
beforeAll(async () => {
  rd = await initRDKit();
}, 60_000);
const name = (smiles: string) => nameRing(fromMolblock(depict(rd, smiles, false)!.molblock));

describe("고리 이름 (영어)", () => {
  const cases: Array<[string, string]> = [
    ["C1CCCCC1", "cyclohexane"],
    ["C1CC1", "cyclopropane"],
    ["CC1CCCCC1", "methylcyclohexane"],
    ["CC1CCCCC1C", "1,2-dimethylcyclohexane"],
    ["c1ccccc1", "benzene"],
    ["Cc1ccccc1", "methylbenzene"],
    ["Clc1ccccc1", "chlorobenzene"],
    ["Clc1cccc(Cl)c1", "1,3-dichlorobenzene"],
    ["Clc1ccc(Br)cc1", "1-bromo-4-chlorobenzene"],
    ["Cc1ccccc1Cl", "1-chloro-2-methylbenzene"],
    ["Cc1cc(C)cc(C)c1", "1,3,5-trimethylbenzene"],
    ["Oc1ccccc1", "phenol"],
    ["Oc1ccc(cc1)[N+](=O)[O-]", "4-nitrophenol"],
    ["Oc1ccccc1Cl", "2-chlorophenol"],
    ["Oc1c(cc(cc1[N+](=O)[O-])[N+](=O)[O-])[N+](=O)[O-]", "2,4,6-trinitrophenol"],
    ["Nc1cccc(C)c1", "3-methylaniline"],
    ["OC(=O)c1ccc(C)cc1", "4-methylbenzoic acid"],
    ["O=Cc1ccccc1", "benzaldehyde"],
    ["N#Cc1ccccc1", "benzonitrile"],
    ["CCOc1ccccc1", "ethoxybenzene"],
    ["CC(C)c1ccccc1", "(propan-2-yl)benzene"],
    ["CC(C)(C)c1ccccc1", "tert-butylbenzene"],
    ["OC1CCCCC1", "cyclohexanol"],
    ["CC1CCCC(O)C1", "3-methylcyclohexan-1-ol"],
    ["O=C1CCCCC1", "cyclohexanone"],
    ["CC1CCCCC1=O", "2-methylcyclohexan-1-one"],
    ["NC1CCCCC1", "cyclohexanamine"],
    ["OC(=O)C1CCCCC1", "cyclohexanecarboxylic acid"],
    ["C1=CCCCC1", "cyclohexene"],
    ["CC1=CCCCC1", "1-methylcyclohex-1-ene"],
    ["OC1CCCC=C1", "cyclohex-2-en-1-ol"],
  ];
  for (const [smi, en] of cases) it(`${smi} → ${en}`, () => expect(name(smi)?.en).toBe(en));
});

describe("고리 이름 (한국어)", () => {
  it("대한화학회 표기", () => {
    expect(name("C1CCCCC1")?.ko).toBe("사이클로헥세인");
    expect(name("Clc1ccc(Br)cc1")?.ko).toBe("1-브로모-4-클로로벤젠");
    expect(name("Oc1ccc(cc1)[N+](=O)[O-]")?.ko).toBe("4-나이트로페놀");
    expect(name("OC1CCCCC1")?.ko).toBe("사이클로헥산올");
    expect(name("OC(=O)C1CCCCC1")?.ko).toBe("사이클로헥세인카복실산");
    expect(name("C1=CCCCC1")?.ko).toBe("사이클로헥센");
    expect(name("OC1CCCC=C1")?.ko).toBe("사이클로헥스-2-엔-1-올");
  });
  it("고리가 둘이거나 모르는 곁가지면 이름 없음", () => {
    expect(name("c1ccc2ccccc2c1")).toBeNull();
    expect(name("CCCC")).toBeNull();
    expect(name("c1ccccc1S")).toBeNull();
  });
});
