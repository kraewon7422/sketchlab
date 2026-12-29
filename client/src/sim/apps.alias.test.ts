import { expect, it } from "vitest";
import { parseSim } from "./apps";
it("aliases", () => {
  const m = (s: string) => parseSim(s)?.preset;
  expect(m("bb")).toBe("bb"); expect(m("BB(5)")).toBe("bb5"); expect(m("바쁜 비버 3")).toBe("bb3"); expect(m("회문")).toBe("pal");
  expect(m("24포체")).toBe("24cell"); expect(m("초구")).toBe("glome"); expect(m("만델박스")).toBe("foldbox"); expect(m("줄리아 z^3")).toBe("julia3"); expect(m("줄리아")).toBe("julia");
});
it("새 증명 별칭", () => {
  const m = (s: string) => parseSim(s);
  for (const s of ["카케야 4차원", "4차원 카케야", "kakeya 4d", "4d kakeya", "카케야 추측 4차원", "Kakeya 4D"]) expect(m(s)?.preset, s).toBe("kakeya4");
  for (const s of ["카케야", "카케야 추측", "kakeya"]) expect(m(s)?.preset, s).toBe("kakeya");
  expect(m("4차원")?.app).toBe("hyper4d");
  expect(m("리만 가설")?.preset).toBe("riemann");
  expect(m("소파 문제")?.preset).toBe("sofa");
  expect(m("아인슈타인 타일")?.preset).toBe("hat");
  expect(m("bb5")?.preset).toBe("bb5");
  // 리만 가설은 2026 증명 발표 — "미해결/open"이라 하지 않는다
  const r = m("리만 가설")!;
  expect(r.ko).toContain("2026");
  expect(r.en).toContain("2026");
  expect(`${r.ko} ${r.en}`).not.toMatch(/미해결|unsolved|\bopen\b/i);
});
it("생명과학 별칭", () => {
  const m = (s: string) => parseSim(s);
  const cases: Array<[string, string]> = [
    ["DNA", "dna"], ["DNA 이중 나선", "dna"], ["이중 나선", "dna"], ["double helix", "dna"],
    ["DNA 복제", "replication"], ["오카자키 절편", "replication"], ["replication fork", "replication"],
    ["전사", "transcription"], ["RNA polymerase", "transcription"],
    ["번역", "translation"], ["리보솜", "translation"], ["central dogma", "translation"],
    ["코돈 번역기", "codon"], ["코돈표", "codon"], ["유전 암호", "codon"], ["돌연변이", "codon"], ["genetic code", "codon"], ["frameshift", "codon"],
    ["PCR", "pcr"], ["중합 효소 연쇄 반응", "pcr"],
    ["전기 영동", "gel"], ["친자 확인", "gel"], ["DNA 지문", "gel"], ["gel electrophoresis", "gel"],
    ["멘델", "mendel"], ["멘델 교배기", "mendel"], ["퍼넷 사각형", "mendel"], ["Punnett square", "mendel"], ["반성 유전", "mendel"],
    ["하디-바인베르크", "hw"], ["하디–바인베르크 평형", "hw"], ["유전적 부동", "hw"], ["창시자 효과", "hw"], ["Hardy-Weinberg", "hw"], ["genetic drift", "hw"],
    ["세포", "animalcell"], ["3D 세포", "animalcell"], ["동물 세포", "animalcell"], ["cell", "animalcell"], ["식물 세포", "plantcell"], ["세균", "bacterium"], ["bacteria", "bacterium"],
    ["활동 전위", "ap"], ["호지킨-헉슬리", "ap"], ["action potential", "ap"], ["뉴런", "ap"],
    ["도약 전도", "myelin"], ["말이집", "myelin"], ["saltatory conduction", "myelin"],
    ["시냅스", "synapse"], ["synapse", "synapse"], ["신경 전달 물질", "synapse"],
  ];
  for (const [s, p] of cases) {
    expect(m(s)?.app, s).toBe("bio");
    expect(m(s)?.preset, s).toBe(p);
  }
  // 다른 앱의 이름은 그대로
  expect(m("PZT")?.app).toBe("material");
  expect(m("양자")?.app).toBe("physics");
});
