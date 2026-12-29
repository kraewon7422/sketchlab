import { lazy } from "react";
import type { B2Subject } from "../subject";
import { ATP_DEFAULTS, ENZYME_DEFAULTS, PHOTO_DEFAULTS, RESP_DEFAULTS } from "./state";

/** 대사 — 광합성 · 세포 호흡 · ATP 합성효소 · 효소 */
export const METABOLISM: B2Subject[] = [
  {
    key: "photosynthesis",
    ko: "광합성",
    en: "Photosynthesis",
    alias: /광합성|명반응|캘빈|광계|엽록체|photosynth|light.dependent reaction|calvin|photosystem|chloroplast/i,
    group: "metabolism",
    defaults: PHOTO_DEFAULTS,
    View: lazy(() => import("./PhotosynthesisView")),
  },
  {
    key: "respiration",
    ko: "세포 호흡",
    en: "Cellular respiration",
    alias: /세포 ?호흡|해당 ?과정|TCA|시트르산 ?회로|크렙스|전자 ?전달계|발효|cellular respiration|glycolysis|krebs|citric acid cycle|electron transport chain|fermentation/i,
    group: "metabolism",
    defaults: RESP_DEFAULTS,
    View: lazy(() => import("./RespirationView")),
  },
  {
    key: "atpsynthase",
    ko: "ATP 합성효소",
    en: "ATP synthase",
    alias: /ATP ?합성 ?효소|ATP ?synthase|화학 ?삼투|chemiosmo|분자 ?모터|molecular motor/i,
    group: "metabolism",
    defaults: ATP_DEFAULTS,
    View: lazy(() => import("./AtpSynthaseView")),
  },
  {
    key: "enzyme",
    ko: "효소 반응 속도",
    en: "Enzyme kinetics",
    alias: /(?<!합성 ?)효소|미카엘리스|멘텐|라인웨버|기질 ?농도|저해제|enzyme|michaelis|menten|lineweaver|inhibit/i,
    group: "metabolism",
    defaults: ENZYME_DEFAULTS,
    View: lazy(() => import("./EnzymeView")),
  },
];
