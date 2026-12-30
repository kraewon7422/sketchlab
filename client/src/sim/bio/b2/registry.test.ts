import { describe, expect, it } from "vitest";
import { B2_SUBJECTS, b2Match, b2Subject } from "./index";

/**
 * 주제 목록 점검 — 이름·별명이 자기 주제를 찾고, 다른 주제의 예시 말과 겹치지 않는다.
 * SAMPLES: 사람들이 실제로 칠 만한 말 (제목 두 개는 자동으로 더한다).
 */
const SAMPLES: Record<string, string[]> = {
  protein3d: ["단백질 구조", "3D 단백질", "미오글로빈", "유비퀴틴", "GFP", "녹색 형광 단백질", "protein structure", "PDB", "알파 나선", "베타 병풍"],
  alphafold: ["알파폴드", "AlphaFold", "단백질 구조 예측", "단백질 접힘", "공진화", "MSA", "pLDDT", "protein folding"],
  photosynthesis: ["광합성", "명반응", "캘빈 회로", "photosynthesis", "Calvin cycle"],
  respiration: ["세포 호흡", "해당 과정", "TCA 회로", "전자 전달계", "cellular respiration", "glycolysis", "Krebs cycle"],
  atpsynthase: ["ATP 합성효소", "ATP synthase", "화학 삼투"],
  enzyme: ["효소", "미카엘리스-멘텐", "라인웨버-버크", "enzyme kinetics", "Michaelis–Menten"],
  heart: ["심장", "심전도", "ECG", "cardiac cycle"],
  hemoglobin: ["산소 해리 곡선", "헤모글로빈", "보어 효과", "oxygen dissociation curve"],
  glucose: ["혈당 조절", "인슐린", "글루카곤", "blood glucose"],
  immune: ["면역 반응", "백신", "항체", "vaccine", "antibody"],
  sir: ["SIR", "감염병 확산", "집단 면역", "herd immunity", "epidemic"],
  predator: ["포식자-피식자", "로트카-볼테라", "Lotka–Volterra", "predator–prey"],
  growth: ["개체군 성장", "로지스틱", "환경 수용력", "logistic growth", "carrying capacity"],
  foodweb: ["먹이 그물", "에너지 피라미드", "food web", "energy pyramid"],
  carbon: ["탄소 순환", "carbon cycle"],
  nitrogen: ["질소 순환", "질소 고정", "nitrogen cycle"],
  succession: ["천이", "생태계 천이", "ecological succession"],
  moth: ["자연 선택", "공업 암화", "회색가지나방", "peppered moth", "natural selection"],
  phylo: ["계통수", "UPGMA", "phylogenetic tree"],
  creatures: ["진화하는 생물", "evolving creatures"],
  lenia: ["레니아", "Lenia", "인공 생명"],
  slime: ["점균류", "Physarum", "slime mould"],
  turingpattern: ["튜링 패턴", "반응 확산", "Gray–Scott", "Turing patterns"],
  virus: ["바이러스", "코로나바이러스", "박테리오파지", "virus", "bacteriophage"],
  agar: ["세균 배양", "항생제", "항생제 내성", "antibiotic resistance", "agar plate"],
};

describe("생명과학 B2 주제 목록", () => {
  it("열쇠는 서로 다르고, 모든 주제에 기본값·보기·무리가 있다", () => {
    const keys = B2_SUBJECTS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const s of B2_SUBJECTS) {
      expect(s.defaults).toBeTruthy();
      expect(JSON.parse(JSON.stringify(s.defaults))).toEqual(s.defaults);
      expect(s.View).toBeTruthy();
      expect(["molecule", "metabolism", "body", "ecology", "evolution", "alife"]).toContain(s.group);
      expect(b2Subject(s.key)).toBe(s);
    }
  });
  it("예시 말마다 정확히 자기 주제 하나만 맞는다", () => {
    for (const s of B2_SUBJECTS) {
      const samples = [s.ko, s.en, ...(SAMPLES[s.key] ?? [])];
      expect(SAMPLES[s.key], `${s.key} has samples`).toBeTruthy();
      for (const text of samples) {
        const hits = B2_SUBJECTS.filter((o) => o.alias.test(text)).map((o) => o.key);
        expect(hits, `"${text}"`).toEqual([s.key]);
        expect(b2Match(text)?.key).toBe(s.key);
      }
    }
  });
});
