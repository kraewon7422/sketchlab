import initRDKit from "@rdkit/rdkit";
import { beforeAll, describe, expect, it } from "vitest";
import { fromMolblock } from "./editor";
import { embed3d, type Mol3 } from "./embed3d";
import { depict } from "./rdkit";

let rd: Awaited<ReturnType<typeof initRDKit>>;
beforeAll(async () => {
  rd = await initRDKit();
}, 60_000);
const mol3 = (smiles: string) => embed3d(fromMolblock(depict(rd, smiles, false)!.molblock));
const v = (m: Mol3, i: number) => m.atoms[i]!;
const dist = (m: Mol3, i: number, j: number) => Math.hypot(v(m, i).x - v(m, j).x, v(m, i).y - v(m, j).y, v(m, i).z - v(m, j).z);
const angle = (m: Mol3, c: number, i: number, j: number) => {
  const a = [v(m, i).x - v(m, c).x, v(m, i).y - v(m, c).y, v(m, i).z - v(m, c).z];
  const b = [v(m, j).x - v(m, c).x, v(m, j).y - v(m, c).y, v(m, j).z - v(m, c).z];
  const dot = a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  return (Math.acos(dot / (Math.hypot(...a) * Math.hypot(...b))) * 180) / Math.PI;
};
const nb = (m: Mol3, i: number) => m.bonds.flatMap((b) => (b.a === i ? [b.b] : b.b === i ? [b.a] : []));
/** 원자들이 한 평면에서 벗어난 최대 거리 */
function planeDev(m: Mol3, ids: number[]): number {
  const P = ids.map((i) => [v(m, i).x, v(m, i).y, v(m, i).z]);
  const c = [0, 1, 2].map((k) => P.reduce((s, p) => s + p[k]!, 0) / P.length);
  // 가장 작은 고유벡터 대신: 세 점으로 법선을 여러 번 구해 최소 편차
  let best = Infinity;
  for (let a = 0; a < P.length; a++)
    for (let b = a + 1; b < P.length; b++) {
      const u = [0, 1, 2].map((k) => P[a]![k]! - c[k]!);
      const w = [0, 1, 2].map((k) => P[b]![k]! - c[k]!);
      const nrm = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
      const L = Math.hypot(...nrm);
      if (L < 0.3) continue;
      const dev = Math.max(...P.map((p) => Math.abs(((p[0]! - c[0]!) * nrm[0]! + (p[1]! - c[1]!) * nrm[1]! + (p[2]! - c[2]!) * nrm[2]!) / L)));
      best = Math.min(best, dev);
    }
  return best;
}

describe("3D 배치", () => {
  it("메테인: 정사면체 (H–C–H ≈ 109.5°), C–H ≈ 1.07 Å", () => {
    const m = mol3("C");
    expect(m.atoms).toHaveLength(5);
    const hs = nb(m, 0);
    for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) expect(Math.abs(angle(m, 0, hs[p]!, hs[q]!) - 109.5)).toBeLessThan(4);
    for (const h of hs) expect(Math.abs(dist(m, 0, h) - 1.07)).toBeLessThan(0.05);
  });
  it("에텐: 여섯 원자가 한 평면, C=C ≈ 1.32 Å", () => {
    const m = mol3("C=C");
    expect(planeDev(m, m.atoms.map((_, i) => i))).toBeLessThan(0.08);
    expect(Math.abs(dist(m, 0, 1) - 1.32)).toBeLessThan(0.05);
  });
  it("에타인: 일직선", () => {
    const m = mol3("C#C");
    const h = nb(m, 0).find((j) => j !== 1)!;
    expect(angle(m, 0, 1, h)).toBeGreaterThan(172);
  });
  it("벤젠: 평평하고 C–C 1.40 Å", () => {
    const m = mol3("c1ccccc1");
    expect(planeDev(m, m.atoms.map((_, i) => i))).toBeLessThan(0.1);
    for (const b of m.bonds) if (!m.atoms[b.b]!.isH) expect(Math.abs(dist(m, b.a, b.b) - 1.4)).toBeLessThan(0.05);
  });
  it("사이클로헥세인: 평평하지 않다 (주름진 고리), C–C–C ≈ 109.5°", () => {
    const m = mol3("C1CCCCC1");
    expect(planeDev(m, [0, 1, 2, 3, 4, 5])).toBeGreaterThan(0.15);
    expect(Math.abs(angle(m, 1, 0, 2) - 109.5)).toBeLessThan(6);
  });
  it("L-알라닌과 D-알라닌은 3D에서 거울상 (중심 부피 부호가 반대)", () => {
    const sign = (s: string) => {
      const m = mol3(s);
      const c = 1; // C[C@H](N)C(=O)O 의 두 번째 원자
      const ns = nb(m, c).filter((j) => !m.atoms[j]!.isH).sort((a, b) => a - b);
      const h = nb(m, c).find((j) => m.atoms[j]!.isH)!;
      const at = (i: number) => [v(m, i).x - v(m, c).x, v(m, i).y - v(m, c).y, v(m, i).z - v(m, c).z];
      const [a, b, d] = ns.map(at);
      const vol = a![0]! * (b![1]! * d![2]! - b![2]! * d![1]!) - a![1]! * (b![0]! * d![2]! - b![2]! * d![0]!) + a![2]! * (b![0]! * d![1]! - b![1]! * d![0]!);
      expect(h).toBeDefined();
      return Math.sign(vol);
    };
    const L = sign("C[C@H](N)C(=O)O");
    const D = sign("C[C@@H](N)C(=O)O");
    expect(L).not.toBe(0);
    expect(L).toBe(-D);
  });
  it("trans-2-뷰텐은 3D에서도 trans (메틸끼리 멀다), cis는 가깝다", () => {
    const t = mol3("C/C=C/C");
    const c = mol3("C/C=C\\C");
    expect(dist(t, 0, 3)).toBeGreaterThan(dist(c, 0, 3) + 0.25);
  });
  it("큰 분자(콜레스테롤)도 금방 끝나고 결합 길이가 맞다", () => {
    const t0 = performance.now();
    const m = mol3("CC(C)CCCC(C)C1CCC2C1(CCC3C2CC=C4C3(CCC(C4)O)C)C");
    expect(performance.now() - t0).toBeLessThan(process.env.CI ? 6000 : 3000);
    let worst = 0;
    for (const b of m.bonds) {
      const d = dist(m, b.a, b.b);
      const want = b.order === 2 ? 1.32 : m.atoms[b.b]!.isH || m.atoms[b.a]!.isH ? 1.07 : 1.52;
      worst = Math.max(worst, Math.abs(d - want) / want);
    }
    expect(worst).toBeLessThan(0.12);
  });
});
