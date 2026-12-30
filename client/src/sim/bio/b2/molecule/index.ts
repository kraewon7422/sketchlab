import { lazy } from "react";
import type { B2Subject } from "../subject";
import { ALPHAFOLD_DEFAULTS, PROTEIN_DEFAULTS } from "./state";

/** 단백질 구조 — 실제 PDB 구조 3D · AlphaFold 원리 (헤모글로빈 산소 해리·혈당의 인슐린 주제와 말이 겹치지 않게) */
export const MOLECULE: B2Subject[] = [
  {
    key: "protein3d",
    ko: "3D 단백질 구조",
    en: "3D protein structures",
    alias: /단백질\s*(3\s*d|구조(?!\s*예측)|입체|모형)|3\s*d\s*단백질|protein\s*(structures?(?!\s*prediction)|3\s*d|models?)|3\s*d\s*proteins?|미오글로빈|myoglobin|유비퀴틴|ubiquitin|\bgfp\b|녹색\s*형광\s*단백질|green\s*fluorescent|트립\s*케이지|trp-?\s*cage|\bpdb\b|단백질\s*데이터\s*은행|protein\s*data\s*bank|2차\s*구조|secondary\s*structure|알파\s*나선|α\s*나선|베타\s*병풍|β\s*병풍|alpha\s*helix|beta\s*sheet/i,
    group: "molecule",
    defaults: PROTEIN_DEFAULTS,
    View: lazy(() => import("./ProteinView")),
  },
  {
    key: "alphafold",
    ko: "AlphaFold 구조 예측",
    en: "AlphaFold structure prediction",
    alias: /알파\s*폴드|alpha\s*fold|단백질\s*(구조\s*)?예측|protein\s*(structure\s*)?prediction|plddt|공진화|co-?evolution|다중\s*서열\s*정렬|\bmsa\b|multiple\s*sequence\s*alignment|단백질\s*접힘|protein\s*folding/i,
    group: "molecule",
    defaults: ALPHAFOLD_DEFAULTS,
    View: lazy(() => import("./AlphaFoldView")),
  },
];
