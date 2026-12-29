import { tr } from "../i18n";
import { toSmiles } from "./iupac";
import { parseName } from "./iupacParse";
import { CATEGORIES, MOLECULES } from "./catalog";

/**
 * 화학 구조식 입력 (마스터스펙 v4 §13) — 이름("벤젠", "ethanol") 또는 SMILES("c1ccccc1").
 * 이름 목록은 교과서에 자주 나오는 분자만. 그 밖은 SMILES로 입력한다.
 */

export { MOLECULES, CATEGORIES } from "./catalog";

const key = (s: string) => s.toLowerCase().replace(/\s+/g, "");
const BY_NAME = new Map<string, { smiles: string; name: string }>();
/** 한국어 대표 이름 → 영어 이름 (별칭 중 첫 영어) */
const EN_NAME = new Map<string, string>();
for (const [smiles, name, ...aliases] of MOLECULES) {
  for (const n of [name, ...aliases]) BY_NAME.set(key(n), { smiles, name });
  const en = aliases.find((a) => /[a-z]/i.test(a) && !/[가-힣]/.test(a));
  if (en && !EN_NAME.has(name)) EN_NAME.set(name, en);
}

/** 목록에 있는 물질 이름을 지금 언어로 (영어 화면에서 "에탄올" → "ethanol"). 모르는 이름은 그대로 */
export function localName(name: string): string {
  const hit = BY_NAME.get(key(name));
  const en = hit ? EN_NAME.get(hit.name) : undefined;
  return en ? tr(name, en) : name;
}

/**
 * 구조로 이름 찾기 — 직접 고쳐 만든 분자나 SMILES로 넣은 분자도, 목록에 있는 물질이면 그 이름을 쓴다.
 * 정규화(canonicalize)는 RDKit이 하므로 함수를 받는다 (이 파일은 RDKit 없이도 테스트된다).
 */
let byCanonical: Map<string, string> | null = null;
export function nameByStructure(canonical: string, canonicalize: (smiles: string) => string | null): string | undefined {
  if (!byCanonical) {
    byCanonical = new Map();
    for (const [smiles, name] of MOLECULES) {
      const c = canonicalize(smiles);
      // 같은 구조가 여러 이름이면 앞의 것 (예: "젖산 (입체 미지정)"보다 분류 앞쪽 이름)
      if (c && !byCanonical.has(c)) byCanonical.set(c, name);
    }
  }
  return byCanonical.get(canonical);
}

/** FormulaSheet 칩에 보일 분자 — 분류마다 고른 것 (chips가 없으면 앞의 6개) */
export const CHEM_EXAMPLES: string[] = CATEGORIES.flatMap((c) => c.chips ?? c.items.slice(0, 6).map((e) => e[1]));

/**
 * SMILES처럼 생긴 입력인지 (RDKit을 부르기 전 빠른 거르기).
 * 수식(y=x^2, x+1, sin x)과 겹치지 않게: 원소 기호·고리 번호·결합 기호만, 그리고 탄소나 방향족 c가 있어야 한다.
 */
export function looksLikeSmiles(input: string): boolean {
  const s = input.trim();
  if (s.length < 2 || /\s/.test(s)) return false;
  if (!/^[BCNOPSFIHclnospbr0-9()[\]=#@+\-/\\.%]+$/.test(s)) return false;
  if (!/[Cc]/.test(s)) return false;
  // 소문자만 있는 건 단어일 가능성 (예: "cos")
  if (!/[A-Z]/.test(s) && !/\d/.test(s)) return false;
  return true;
}

/**
 * 이름 또는 SMILES → 그릴 분자. 화학 입력이 아니면 null.
 * guessed: SMILES처럼 생겨서 추측한 것 — RDKit이 못 읽으면 수식으로 다시 시도한다.
 */
export function chemFromInput(input: string): { smiles: string; name?: string; guessed?: boolean } | null {
  const t = input.trim();
  if (!t) return null;
  const named = BY_NAME.get(key(t));
  if (named) return named;
  // IUPAC 이름 (사슬 분자) — "3-methylbutan-1-ol", "2-메틸프로페인"
  const p = parseName(t);
  if (p) {
    const smiles = toSmiles(p.mol);
    if (p.exact || !p.naming) return { smiles };
    // 규칙에 어긋난 이름: 구조는 그리고, 캡션에 바로잡은 이름
    return { smiles, name: tr(`“${t}” → 올바른 이름: ${p.naming.ko} (${p.naming.en})`, `“${t}” → correct name: ${p.naming.en}`) };
  }
  const prefixed = /^smiles\s*:\s*(\S+)$/i.exec(t);
  if (prefixed) return { smiles: prefixed[1] as string };
  return looksLikeSmiles(t) ? { smiles: t, guessed: true } : null;
}
