import { lazy } from "react";
import type { B2Subject } from "../subject";
import { LENIA_DEFAULTS, SLIME_DEFAULTS, TURING_DEFAULTS } from "./state";

/** 인공 생명 — 레니아 · 점균류 · 튜링 패턴 (바이러스·세균 배양은 evolution/index.ts) */
export const ALIFE: B2Subject[] = [
  {
    key: "lenia",
    ko: "레니아 인공 생명",
    en: "Lenia artificial life",
    alias: /레니아|lenia|인공 ?생명|artificial life|오비움|orbium|세포 ?자동자|cellular automat|시노르비움|자이로비움|스쿠티움|파랍테라|펜타우리움|크로니움|에키니움|헥사헬리시움|하이드로제미니움|synorbium|gyrorbium|scutium|paraptera|pentaurium|kronium|echinium|hexahelicium|hydrogeminium/i,
    group: "alife",
    defaults: LENIA_DEFAULTS,
    View: lazy(() => import("./LeniaView")),
  },
  {
    key: "slime",
    ko: "점균류 길 찾기",
    en: "Slime mould maze",
    alias: /점균|황색망사점균|physarum|slime ?mou?ld/i,
    group: "alife",
    defaults: SLIME_DEFAULTS,
    View: lazy(() => import("./SlimeView")),
  },
  {
    key: "turingpattern",
    ko: "튜링 패턴",
    en: "Turing patterns",
    alias: /튜링 ?패턴|반응.?확산|그레이.?스콧|turing pattern|reaction.?diffusion|gray.?scott|얼룩말 ?무늬|표범 ?무늬/i,
    group: "alife",
    defaults: TURING_DEFAULTS,
    View: lazy(() => import("./TuringView")),
  },
];
