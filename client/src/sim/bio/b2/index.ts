import { ALIFE } from "./alife";
import { BODY } from "./body";
import { ECOLOGY } from "./ecology";
import { EVOLUTION } from "./evolution";
import { METABOLISM } from "./metabolism";
import { MOLECULE } from "./molecule";
import type { B2Subject } from "./subject";

/**
 * 생명과학 B2 주제 목록 — 단백질 구조 · 대사 · 사람 몸 · 생태 · 진화 · 인공 생명.
 * 각 View는 lazy (상자를 열 때만 내려받는다). 상태는 순수 JSON, 기본값은 defaults.
 * BioApp(B1)이 key로 골라 <View st set W interactive/>로 그린다.
 */
export type { B2Group, B2Subject } from "./subject";
export type { ViewProps } from "./kit";

const ORDER: B2Subject["group"][] = ["molecule", "metabolism", "body", "ecology", "evolution", "alife"];

/** 무리 순서대로 (같은 무리 안은 넣은 순서) — 바이러스·세균 배양은 evolution/ 폴더에 있지만 무리는 alife */
export const B2_SUBJECTS: B2Subject[] = [...MOLECULE, ...METABOLISM, ...BODY, ...ECOLOGY, ...EVOLUTION, ...ALIFE].sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));

export function b2Subject(key: string | undefined): B2Subject | undefined {
  return B2_SUBJECTS.find((s) => s.key === key);
}

/** 글에서 주제 찾기 (가장 먼저 맞는 것) */
export function b2Match(text: string): B2Subject | undefined {
  return B2_SUBJECTS.find((s) => s.alias.test(text));
}
