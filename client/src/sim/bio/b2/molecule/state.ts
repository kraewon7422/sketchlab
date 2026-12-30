/** 단백질 구조 주제들의 저장 상태 (JSON) */

export type ProteinKey = "trpcage" | "insulin" | "ubiquitin" | "myoglobin" | "gfp" | "hemoglobin";
export type ProteinColor = "ss" | "rainbow" | "chain" | "hydro";

export interface ProteinState {
  protein: ProteinKey;
  color: ProteinColor;
  spin: boolean;
  /** 헴·발색단·이황화 결합 보이기 */
  het: boolean;
}
export const PROTEIN_DEFAULTS: ProteinState = { protein: "myoglobin", color: "ss", spin: true, het: true };

export type AfProtein = "myoglobin" | "gfp" | "proinsulin";
export interface AlphaFoldState {
  /** 1 서열 · 2 MSA·공진화 · 3 거리 지도 · 4 구조 만들기 · 5 신뢰도 */
  step: number;
  protein: AfProtein;
  play: boolean;
  /** 예시 MSA · 접기 시작 모양의 씨앗 */
  seed: number;
  /** 5단계: 실험 구조(PDB) 겹쳐 보기 */
  overlay: boolean;
  /** 4단계: 목표(AF 모델) 겹쳐 보기 — 예전 저장에는 없다 */
  target?: boolean;
}
export const ALPHAFOLD_DEFAULTS: AlphaFoldState = { step: 1, protein: "myoglobin", play: true, seed: 1, overlay: false, target: false };
