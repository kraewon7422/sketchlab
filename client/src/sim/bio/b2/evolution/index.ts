import { lazy } from "react";
import type { B2Subject } from "../subject";
import { agarDefaults } from "./agar";
import { creaturesDefaults } from "./creatures";
import { mothDefaults } from "./moth";
import { phyloDefaults } from "./phylo";
import { virusDefaults } from "./virus";

/** 진화 주제들 (+ 바이러스 3D · 세균 배양은 인공 생명·플러스 알파 무리지만 여기 산다) */
export const EVOLUTION: B2Subject[] = [
  {
    key: "moth",
    ko: "자연 선택: 회색가지나방",
    en: "Natural selection: peppered moth",
    alias: /자연 ?선택|공업 ?암화|회색가지나방|후추나방|peppered moth|industrial melanism|natural selection/i,
    group: "evolution",
    defaults: mothDefaults,
    View: lazy(() => import("./MothView")),
  },
  {
    key: "phylo",
    ko: "계통수",
    en: "Phylogenetic tree",
    alias: /계통수|계통 ?분류|공통 ?조상|UPGMA|phylogen|cladogram|common ancestor/i,
    group: "evolution",
    defaults: phyloDefaults,
    View: lazy(() => import("./PhyloView")),
  },
  {
    key: "creatures",
    ko: "진화하는 생물",
    en: "Evolving creatures",
    alias: /진화하는 ?생물|진화 ?시뮬|evolving creatures|evolution sim/i,
    group: "evolution",
    defaults: creaturesDefaults,
    View: lazy(() => import("./CreaturesView")),
  },
  {
    key: "virus",
    ko: "바이러스 3D",
    en: "Viruses in 3D",
    alias: /바이러스|코로나|박테리오파지|파지|virus|corona|bacteriophage|phage/i,
    group: "alife",
    defaults: virusDefaults,
    View: lazy(() => import("./VirusView")),
  },
  {
    key: "agar",
    ko: "세균 배양과 항생제",
    en: "Bacteria & antibiotic discs",
    alias: /세균 ?배양|배지|항생제|내성|디스크 ?확산|bacteria|agar|antibiotic|resistance|disc diffusion|kirby/i,
    group: "alife",
    defaults: agarDefaults,
    View: lazy(() => import("./AgarView")),
  },
];
