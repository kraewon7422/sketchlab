/**
 * 세포 호흡 장부 — 포도당 1개당 단계별 생성물.
 *   해당 과정 (세포질): 포도당 → 피루브산 2, ATP 순 +2, NADH +2
 *   피루브산 산화 (미토콘드리아 기질): ×2 → 아세틸 CoA 2, NADH +2, CO₂ +2
 *   TCA 회로: ×2 → ATP(GTP) +2, NADH +6, FADH₂ +2, CO₂ +4
 *   산화적 인산화: NADH 1개 ≈ 2.5 ATP, FADH₂ 1개 ≈ 1.5 ATP (Hinkle 2005, Biochim Biophys Acta 1706:1;
 *     Berg, Tymoczko & Stryer "Biochemistry" 표 18.4 — 포도당 1개당 약 30–32 ATP)
 *     해당 과정의 NADH는 말산–아스파르트산 셔틀이면 2.5, 글리세롤 3-인산 셔틀이면 1.5 ATP.
 *   산소가 없으면 발효: 젖산 발효(NADH → NAD⁺, CO₂ 없음) 또는 알코올 발효(CO₂ +2) — ATP는 해당 과정의 2개뿐.
 */

export type Shuttle = "malate" | "g3p";
export type Ferment = "lactate" | "ethanol";

export interface Tally {
  atp: number;
  nadh: number;
  fadh2: number;
  co2: number;
  o2: number;
  h2o: number;
}

export interface Stage {
  key: "glycolysis" | "link" | "tca" | "etc" | "ferment";
  ko: string;
  en: string;
  /** 이 단계에서 바뀌는 양 */
  d: Tally;
}

const z = (): Tally => ({ atp: 0, nadh: 0, fadh2: 0, co2: 0, o2: 0, h2o: 0 });

export function stages(aerobic: boolean, shuttle: Shuttle = "malate", ferment: Ferment = "lactate"): Stage[] {
  const gly: Stage = { key: "glycolysis", ko: "해당 과정", en: "Glycolysis", d: { ...z(), atp: 2, nadh: 2 } };
  if (!aerobic) {
    return [gly, { key: "ferment", ko: ferment === "lactate" ? "젖산 발효" : "알코올 발효", en: ferment === "lactate" ? "Lactic acid fermentation" : "Alcoholic fermentation", d: { ...z(), nadh: -2, co2: ferment === "ethanol" ? 2 : 0 } }];
  }
  const glyNadhAtp = shuttle === "malate" ? 2.5 : 1.5;
  // 산화적 인산화: NADH 10 (해당 2 + 연결 2 + TCA 6), FADH₂ 2
  const oxAtp = 2 * glyNadhAtp + 8 * 2.5 + 2 * 1.5;
  return [
    gly,
    { key: "link", ko: "피루브산 산화", en: "Pyruvate oxidation", d: { ...z(), nadh: 2, co2: 2 } },
    { key: "tca", ko: "TCA 회로", en: "Citric acid cycle", d: { ...z(), atp: 2, nadh: 6, fadh2: 2, co2: 4 } },
    { key: "etc", ko: "전자 전달계", en: "Electron transport chain", d: { ...z(), atp: oxAtp, nadh: -10, fadh2: -2, o2: 6, h2o: 6 } },
  ];
}

/** 진행 u (0 … 단계 수) 까지 쌓인 양 — 단계 안에서는 고르게 늘어난다 */
export function tally(list: Stage[], u: number): Tally {
  const out = z();
  list.forEach((s, i) => {
    const k = Math.max(0, Math.min(1, u - i));
    for (const key of Object.keys(out) as Array<keyof Tally>) out[key] += s.d[key] * k;
  });
  return out;
}

/** 포도당 1개의 ATP 합계 */
export function totalAtp(aerobic: boolean, shuttle: Shuttle = "malate"): number {
  return tally(stages(aerobic, shuttle), 99).atp;
}

/**
 * ATP 합성효소 — c 고리 한 바퀴(360°)에 H⁺ c개가 지나가고, F₁ 머리의 β 3개가 ATP 3개를 만든다.
 *   사람·소 미토콘드리아 c8 (Watt et al. 2010, PNAS 107:16823), 효모 c10 (Stock et al. 1999, Science 286:1700).
 *   → H⁺ / ATP = c / 3
 */
export function protonsPerAtp(c: number): number {
  return c / 3;
}

/** 회전각(라디안)까지 만든 ATP 수와 지나간 H⁺ 수 */
export function synthaseCount(angle: number, c: number): { atp: number; h: number } {
  const turns = Math.max(0, angle) / (2 * Math.PI);
  return { atp: Math.floor(turns * 3), h: Math.floor(turns * c) };
}
