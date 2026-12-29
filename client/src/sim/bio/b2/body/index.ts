import { lazy } from "react";
import type { B2Subject } from "../subject";
import { GluDefaults, HbDefaults, HeartDefaults, ImmDefaults, SirDefaults } from "./state";

/** 사람 몸 주제들 — 심장 · 산소 해리 곡선 · 혈당 · 면역 · 감염병(SIR) */
export const BODY: B2Subject[] = [
  {
    key: "heart",
    ko: "심장 박동 주기",
    en: "Cardiac cycle",
    alias: /심장|심전도|ECG|EKG|cardiac|heart|wiggers|압력-?부피/i,
    group: "body",
    defaults: HeartDefaults,
    View: lazy(() => import("./HeartView")),
  },
  {
    key: "hemoglobin",
    ko: "산소 해리 곡선",
    en: "Oxygen–haemoglobin dissociation",
    alias: /산소 ?해리|헤모글로빈|보어 ?효과|oxygen.?(haemo|hemo)globin|dissociation curve|bohr effect|hemoglobin|haemoglobin/i,
    group: "body",
    defaults: HbDefaults,
    View: lazy(() => import("./HemoglobinView")),
  },
  {
    key: "glucose",
    ko: "혈당 조절",
    en: "Blood glucose control",
    alias: /혈당|인슐린|글루카곤|당뇨|blood (glucose|sugar)|insulin|glucagon|diabetes/i,
    group: "body",
    defaults: GluDefaults,
    View: lazy(() => import("./GlucoseView")),
  },
  {
    key: "immune",
    ko: "면역 반응과 백신",
    en: "Immune response & vaccines",
    alias: /면역 ?반응|항체|백신|1차 ?면역|2차 ?면역|immune response|antibod|vaccin/i,
    group: "body",
    defaults: ImmDefaults,
    View: lazy(() => import("./ImmuneView")),
  },
  {
    key: "sir",
    ko: "감염병 확산 (SIR)",
    en: "Epidemic spread (SIR)",
    alias: /\bSIR\b|감염병|전염병|집단 ?면역|기초 ?감염 ?재생산|epidemic|herd immunity|\bR0\b|R₀/i,
    group: "body",
    defaults: SirDefaults,
    View: lazy(() => import("./SirView")),
  },
];
