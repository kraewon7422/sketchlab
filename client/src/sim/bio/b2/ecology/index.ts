import { lazy } from "react";
import type { B2Subject } from "../subject";
import { CarbonDefaults, FoodWebDefaults, GrowthDefaults, NitrogenDefaults, PredatorDefaults, SuccessionDefaults } from "./state";

/** 생태 주제들 (상태·처음 값은 state.ts — 보기는 열 때만 내려받는다) */
export const ECOLOGY: B2Subject[] = [
  {
    key: "predator",
    ko: "포식자–피식자",
    en: "Predator–prey",
    alias: /포식자|피식자|로트카|볼테라|lotka|volterra|predator|\bprey\b/i,
    group: "ecology",
    defaults: PredatorDefaults,
    View: lazy(() => import("./PredatorView")),
  },
  {
    key: "growth",
    ko: "개체군 성장 J·S",
    en: "Population growth (J & S curves)",
    alias: /개체군 ?성장|J ?자 ?(곡선|형|·)|S ?자 ?(곡선|형)|로지스틱|환경 ?수용력|logistic|carrying capacity|exponential growth|population growth/i,
    group: "ecology",
    defaults: GrowthDefaults,
    View: lazy(() => import("./GrowthView")),
  },
  {
    key: "foodweb",
    ko: "먹이 그물과 에너지 피라미드",
    en: "Food web & energy pyramid",
    alias: /먹이 ?(그물|사슬)|에너지 ?피라미드|생태 ?피라미드|food (web|chain)|energy pyramid|trophic/i,
    group: "ecology",
    defaults: FoodWebDefaults,
    View: lazy(() => import("./FoodWebView")),
  },
  {
    key: "carbon",
    ko: "탄소 순환",
    en: "Carbon cycle",
    alias: /탄소 ?순환|carbon cycle/i,
    group: "ecology",
    defaults: CarbonDefaults,
    View: lazy(() => import("./CarbonView")),
  },
  {
    key: "nitrogen",
    ko: "질소 순환",
    en: "Nitrogen cycle",
    alias: /질소 ?순환|질소 ?고정|질산화|탈질|nitrogen (cycle|fixation)|nitrification|denitrification/i,
    group: "ecology",
    defaults: NitrogenDefaults,
    View: lazy(() => import("./NitrogenView")),
  },
  {
    key: "succession",
    ko: "생태계 천이",
    en: "Ecological succession",
    alias: /천이|양수림|음수림|극상|succession|climax community/i,
    group: "ecology",
    defaults: SuccessionDefaults,
    View: lazy(() => import("./SuccessionView")),
  },
];
