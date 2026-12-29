/**
 * 탄소 순환 · 질소 순환.
 *
 * 탄소 — 그림의 흐름 값(GtC/년)은 IPCC AR6 WG1 Fig. 5.12 (2010년대 평균)의 어림값:
 *   광합성(GPP) ≈ 120, 식물 호흡 ≈ 60, 분해(토양 호흡) ≈ 60, 바다 흡수 ≈ 80 / 방출 ≈ 78,
 *   화석 연료 ≈ 9.5, 토지 이용(산림 파괴) ≈ 1.1. 저장량: 대기 ≈ 875, 식생 ≈ 450, 토양 ≈ 1700,
 *   표층 바다 ≈ 900, 심층 바다 ≈ 37 100, 화석 연료 ≈ 930 GtC.
 *   1 ppm CO₂ ≈ 2.12 GtC (Ballantyne et al. 2012; Global Carbon Budget).
 * 상자 모형은 교육용 4상자(대기·육지·표층 바다·심층 바다) 선형 교환 모형:
 *   광합성 = 120(1 + β ln(A/A₀)) (CO₂ 시비 효과 β = 0.3), 육지 방출 = 120·L/L₀,
 *   바다 순흡수 = k(A − A₀(S/S₀)^ξ) (레벨 인자 ξ ≈ 10 — 바다가 CO₂를 덜 받아들이게 됨), 표층→심층 = k₂(S − S₀·D/D₀).
 *   상수는 2020년 무렵 바다 순흡수 ≈ 2.8, 육지 순흡수 ≈ 3.1 GtC/년 (Friedlingstein et al. 2022)에 맞췄다.
 *
 * 질소 — 질소 고정(뿌리혹박테리아·아조토박터·번개·하버–보슈), 암모니아화(분해자),
 *   질산화(아질산균 Nitrosomonas → 질산균 Nitrobacter), 동화, 탈질산화(탈질 세균 Pseudomonas 등).
 *   흐름 값(Tg N/년)은 Fowler et al. 2013 (Phil. Trans. R. Soc. B 368: 20130164) 어림값.
 */

export const GTC_PER_PPM = 2.12;
export const ppmOf = (gtc: number): number => gtc / GTC_PER_PPM;

export interface CarbonState {
  A: number;
  L: number;
  S: number;
  D: number;
  /** 지금까지 태운 화석 탄소 (GtC) */
  burned: number;
}

const A0 = 590; // 산업화 이전 대기 (278 ppm)
const L0 = 2150;
const S0 = 900;
const D0 = 37100;
const BETA = 0.3;
const XI = 10;
const KAS = 0.1;
const KSD = 0.085;

/** 2020년 무렵 (대기 412 ppm) — 순흡수 바다 ≈ 2.8, 육지 ≈ 3.1에 맞춘 시작점 */
export function carbonNow(): CarbonState {
  return { A: 412 * GTC_PER_PPM, L: 2349, S: 933, D: 37250, burned: 0 };
}

export interface CarbonFlux {
  gpp: number;
  landOut: number;
  oceanNet: number;
  deep: number;
}

export function carbonFlux(c: CarbonState): CarbonFlux {
  return {
    gpp: 120 * (1 + BETA * Math.log(c.A / A0)),
    landOut: (120 * c.L) / L0,
    oceanNet: KAS * (c.A - A0 * Math.pow(c.S / S0, XI)),
    deep: KSD * (c.S - (S0 * c.D) / D0),
  };
}

/** 1년 걸음 (화석 연료 fossil, 산림 파괴 defor GtC/년) — 작은 걸음 10번 */
export function carbonYear(c: CarbonState, fossil: number, defor: number): CarbonState {
  let s = { ...c };
  const h = 0.1;
  for (let i = 0; i < 10; i++) {
    const f = carbonFlux(s);
    s = {
      A: s.A + h * (fossil + defor - f.gpp + f.landOut - f.oceanNet),
      L: s.L + h * (f.gpp - f.landOut - defor),
      S: s.S + h * (f.oceanNet - f.deep),
      D: s.D + h * f.deep,
      burned: s.burned + h * fossil,
    };
  }
  return s;
}

/** n년 동안의 대기 CO₂ (ppm), 0년 포함 n+1개 */
export function carbonPath(years: number, fossil: number, defor: number): number[] {
  let s = carbonNow();
  const out = [ppmOf(s.A)];
  for (let y = 0; y < years; y++) {
    s = carbonYear(s, fossil, defor);
    out.push(ppmOf(s.A));
  }
  return out;
}

export const carbonTotal = (c: CarbonState): number => c.A + c.L + c.S + c.D - c.burned;

// ───────────────────────────── 질소
export type NNode = "N2" | "NH4" | "NO2" | "NO3" | "plant" | "animal" | "organic";

export interface NProcess {
  id: string;
  from: NNode;
  to: NNode;
  ko: string;
  en: string;
  /** 하는 생물·원인 */
  whoKo: string;
  whoEn: string;
  /** 어림 흐름 Tg N/년 (전 지구) */
  flux: number;
}

export const N_PROCESSES: NProcess[] = [
  { id: "fixBio", from: "N2", to: "NH4", ko: "질소 고정", en: "Nitrogen fixation", whoKo: "뿌리혹박테리아(콩과 식물)·아조토박터", whoEn: "Rhizobium in legume nodules, Azotobacter", flux: 200 },
  { id: "haber", from: "N2", to: "NH4", ko: "하버–보슈 공정", en: "Haber–Bosch process", whoKo: "공장 비료 (사람)", whoEn: "Fertiliser factories (people)", flux: 120 },
  { id: "lightning", from: "N2", to: "NO3", ko: "공중 방전", en: "Lightning", whoKo: "번개", whoEn: "Lightning", flux: 5 },
  { id: "nitri1", from: "NH4", to: "NO2", ko: "질산화 ①", en: "Nitrification ①", whoKo: "아질산균 (Nitrosomonas)", whoEn: "Nitrosomonas", flux: 250 },
  { id: "nitri2", from: "NO2", to: "NO3", ko: "질산화 ②", en: "Nitrification ②", whoKo: "질산균 (Nitrobacter)", whoEn: "Nitrobacter", flux: 250 },
  { id: "assimNO3", from: "NO3", to: "plant", ko: "질소 동화", en: "Assimilation", whoKo: "식물 뿌리 (NO₃⁻ 흡수)", whoEn: "Plant roots take up NO₃⁻", flux: 250 },
  { id: "assimNH4", from: "NH4", to: "plant", ko: "질소 동화", en: "Assimilation", whoKo: "식물 뿌리 (NH₄⁺ 흡수)", whoEn: "Plant roots take up NH₄⁺", flux: 100 },
  { id: "eat", from: "plant", to: "animal", ko: "섭식", en: "Feeding", whoKo: "초식 동물", whoEn: "Herbivores", flux: 60 },
  { id: "deathP", from: "plant", to: "organic", ko: "낙엽·사체", en: "Litter & death", whoKo: "식물", whoEn: "Plants", flux: 290 },
  { id: "deathA", from: "animal", to: "organic", ko: "배설·사체", en: "Waste & death", whoKo: "동물", whoEn: "Animals", flux: 60 },
  { id: "ammon", from: "organic", to: "NH4", ko: "암모니아화", en: "Ammonification", whoKo: "분해자 (세균·곰팡이)", whoEn: "Decomposers (bacteria, fungi)", flux: 350 },
  { id: "denit", from: "NO3", to: "N2", ko: "탈질산화", en: "Denitrification", whoKo: "탈질 세균 (Pseudomonas 등)", whoEn: "Denitrifying bacteria (e.g. Pseudomonas)", flux: 325 },
];

export const N_NODES: NNode[] = ["N2", "NH4", "NO2", "NO3", "plant", "animal", "organic"];
