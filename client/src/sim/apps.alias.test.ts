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

it("생명과학 B2 — 제목(한·영)마다 그 주제 상자, 시트 단추 입력도 그 주제", async () => {
  const { B2_SUBJECTS } = await import("./bio/b2");
  for (const b of B2_SUBJECTS) {
    for (const t of [b.ko, b.en]) {
      const p = parseSim(t);
      expect(p?.app, t).toBe("bio");
      expect(p?.preset, t).toBe(b.key);
    }
  }
  // 시트의 생명과학 단추는 모두 생명과학 상자를 연다
  const { GROUPS } = await import("../ui/formulaExamples");
  for (const g of GROUPS.filter((x) => x.field === "bio")) for (const [, input] of g.examples) expect(parseSim(input)?.app, input).toBe("bio");
});

it("B2 별칭이 다른 앱 이름을 가로채지 않는다", () => {
  const keep: Array<[string, string, string]> = [
    ["튜링 기계", "turing", ""],
    ["DNA 복제", "bio", "replication"],
    ["시냅스", "bio", "synapse"],
    ["태양", "astro", "sun"],
    ["핵융합", "physics", "nuclear/fusion"],
    ["유체", "physics", "fluid"],
  ];
  for (const [t, app, preset] of keep) {
    const p = parseSim(t);
    expect(p?.app, t).toBe(app);
    if (preset) expect(p?.preset, t).toBe(preset);
  }
});

it("생명과학 B2 — 사람들이 칠 만한 말도 그 주제 상자를 연다 (줄기만 맞는 말 포함)", () => {
  const cases: Array<[string, string]> = [
    ["캘빈 회로", "photosynthesis"], ["Calvin cycle", "photosynthesis"], ["명반응", "photosynthesis"],
    ["TCA 회로", "respiration"], ["Krebs cycle", "respiration"], ["해당 과정", "respiration"],
    ["화학 삼투", "atpsynthase"], ["ATP 합성효소", "atpsynthase"],
    ["효소", "enzyme"], ["미카엘리스-멘텐", "enzyme"], ["Michaelis–Menten", "enzyme"],
    ["심전도", "heart"], ["ECG", "heart"], ["헤모글로빈", "hemoglobin"], ["보어 효과", "hemoglobin"],
    ["인슐린", "glucose"], ["백신", "immune"], ["vaccine", "immune"], ["antibody", "immune"], ["항체", "immune"],
    ["SIR", "sir"], ["herd immunity", "sir"], ["epidemic", "sir"],
    ["로트카-볼테라", "predator"], ["Lotka–Volterra", "predator"],
    ["logistic growth", "growth"], ["환경 수용력", "growth"], ["carrying capacity", "growth"],
    ["먹이 그물", "foodweb"], ["food web", "foodweb"], ["질소 고정", "nitrogen"], ["천이", "succession"],
    ["공업 암화", "moth"], ["natural selection", "moth"], ["UPGMA", "phylo"],
    ["레니아", "lenia"], ["Lenia", "lenia"], ["점균류", "slime"], ["Physarum", "slime"], ["slime mould", "slime"],
    ["반응 확산", "turingpattern"], ["Gray–Scott", "turingpattern"],
    ["코로나바이러스", "virus"], ["박테리오파지", "virus"], ["bacteriophage", "virus"],
    ["항생제 내성", "agar"], ["antibiotic resistance", "agar"], ["agar plate", "agar"],
  ];
  for (const [t, key] of cases) {
    const p = parseSim(t);
    expect(p?.app, t).toBe("bio");
    expect(p?.preset, t).toBe(key);
  }
});

it("생명과학 B2가 그림 이름·수식을 가로채지 않는다", () => {
  for (const t of ["로지스틱", "logistic", "로지스틱 사상", "logistic map", "분기 도표", "라이프 게임", "생명 게임", "나비 효과", "오비탈", "y=x^2-3", "y=\\log_2 x", "x^2+y^2=4", "\\int_0^2 x^2\\,dx"]) {
    expect(parseSim(t)?.app ?? "", t).not.toBe("bio");
  }
});

it("3D 유체 · 3D 전자기는 그 3D 화면으로 바로 열린다", () => {
  for (const t of ["3D 유체", "3d 물", "유체 3D", "3D fluid", "3D water"]) expect(parseSim(t)?.preset, t).toBe("fluid/3d");
  for (const t of ["3D 전자기", "전자기 3D", "3D electromagnetism"]) expect(parseSim(t)?.preset, t).toBe("em/d3");
  expect(parseSim("유체")?.preset).toBe("fluid");
  expect(parseSim("전자기")?.preset).toBe("em");
});
