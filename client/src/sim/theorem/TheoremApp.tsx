import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../i18n";
import { Note } from "../notes";
import { readState, type SimAppProps } from "../types";
import { HatView } from "./HatView";
import { Kakeya4View } from "./Kakeya4View";
import { KakeyaView } from "./KakeyaView";
import { bare, Pills, useAutoHeight } from "./kit";
import { RiemannView } from "./RiemannView";
import { SofaView } from "./SofaView";
import { DEFAULTS, type Tab, type TheoremState } from "./state";

/**
 * 새 증명 — 최근에 증명된 정리를 그림으로 직접 만져 본다.
 *   카케야 3차원 (Wang–Zahl 2025) · 카케야 4차원 (2026, OpenAI 모델이 낸 논문들 중 — Quanta 2026.12 보도)
 *   · 소파 옮기기 (Baek 2024) · 아인슈타인 타일 "모자" (2023)
 *   · 리만 가설 (2026.11.20 Levent Alpöge(Anthropic)가 공개 전 Claude 모델로 만든 증명을 Lean 코드로 발표,
 *     다음 날 Lean FRO·Mathlib Initiative가 컴파일·진술 확인 — 수학자 검토는 진행 중)
 * 출처는 각 그림 파일(kakeya.ts · sofa.ts · hat.ts · zeta.ts) 머리말에.
 *   이층 침대 추측 반례: Gladkov, Pak, Zimin, "The bunkbed conjecture is false" (2024) https://arxiv.org/abs/2410.02545
 *   노퍼트헤드론: Steininger, Yurkevich, "A convex polyhedron without Rupert's property" (2025) https://arxiv.org/abs/2508.18475
 * 탭을 바꿔도 다른 탭의 값은 그대로 남는다 (state JSON에 탭마다 칸).
 * 모양은 그림 객체와 같게: 카드 없음 · 그림 먼저 · 그 아래 가운데 알약 단추 · 설명은 <Note> (기본 숨김).
 */

const THEOREM_TABS: Array<{ v: Tab; ko: string; en: string }> = [
  { v: "kakeya", ko: "카케야 3D", en: "Kakeya 3D" },
  { v: "kakeya4", ko: "카케야 4D", en: "Kakeya 4D" },
  { v: "sofa", ko: "소파", en: "Sofa" },
  { v: "hat", ko: "모자 타일", en: "Hat tile" },
  { v: "riemann", ko: "리만 가설", en: "Riemann" },
];
const TABS = THEOREM_TABS;

function loadTheorem(data: SimAppProps["data"]): TheoremState {
  const tab: Tab = TABS.find((t) => t.v === data.preset)?.v ?? "kakeya";
  const base: TheoremState = { ...structuredClone(DEFAULTS), tab };
  const s = readState(data, base);
  // 탭마다 칸을 기본값과 합친다 (예전 저장본에 새 값이 없어도)
  return { tab: TABS.some((t) => t.v === s.tab) ? s.tab : tab, k: { ...base.k, ...s.k }, k4: { ...base.k4, ...s.k4 }, s: { ...base.s, ...s.s }, h: { ...base.h, ...s.h }, r: { ...base.r, ...s.r } };
}

export default function TheoremApp({ data, width, interactive, commit, setHeight }: SimAppProps): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  useAutoHeight(rootRef, setHeight);
  const W = Math.max(300, Math.round(width));
  const [st, setSt] = useState<TheoremState>(() => loadTheorem(data));
  const stRef = useRef(st);
  stRef.current = st;
  const savedJson = useRef(data.state ?? "");
  useEffect(() => {
    const s = data.state ?? "";
    // 첫 변경을 되돌리면 state가 비게 된다 — 그때도 처음 예시로 돌아가야 한다
    if (s !== savedJson.current) {
      savedJson.current = s;
      setSt(loadTheorem(data));
    }
  }, [data]);

  const put = (next: TheoremState, done: boolean, label: string) => {
    stRef.current = next;
    setSt(next);
    if (!done) return;
    const json = JSON.stringify(next);
    if (json === savedJson.current) return;
    savedJson.current = json;
    commit({ state: json }, label);
  };
  /** 탭 칸 하나 바꾸기 — done이면 기록 (Undo 1단계) */
  const patch = <K extends "k" | "k4" | "s" | "h" | "r">(key: K, p: Partial<TheoremState[K]>, done: boolean, label: string) => {
    const cur = stRef.current;
    put({ ...cur, [key]: { ...cur[key], ...p } }, done, label);
  };

  // 정리 고르기 — 그림 바로 아래 줄
  const tabs = (
    <div inert={!interactive}>
      <Pills value={st.tab} options={TABS.map((x) => ({ v: x.v, label: tr(x.ko, x.en) }))} onChange={(tab) => put({ ...stRef.current, tab }, true, tr("정리 바꾸기", "Switch theorem"))} label={tr("정리 고르기", "Pick a theorem")} />
    </div>
  );
  const v = { W, interactive, tabs };
  return (
    <div ref={rootRef} style={{ ...bare(interactive), width: W }}>
      {st.tab === "kakeya" && <KakeyaView {...v} st={st.k} set={(p, d, l) => patch("k", p, d, l)} />}
      {st.tab === "kakeya4" && <Kakeya4View {...v} st={st.k4} set={(p, d, l) => patch("k4", p, d, l)} />}
      {st.tab === "sofa" && <SofaView {...v} st={st.s} set={(p, d, l) => patch("s", p, d, l)} />}
      {st.tab === "hat" && <HatView {...v} st={st.h} set={(p, d, l) => patch("h", p, d, l)} />}
      {st.tab === "riemann" && <RiemannView {...v} st={st.r} set={(p, d, l) => patch("r", p, d, l)} />}
      <Note>
        {tr(
          "더: 이층 침대 추측은 거짓 (Gladkov–Pak–Zimin 2024) · 자기 자신을 통과 못 하는 볼록 다면체 (Steininger–Yurkevich 2025)",
          "More: the bunkbed conjecture is false (Gladkov–Pak–Zimin 2024) · a convex polyhedron that can't pass through itself (Steininger–Yurkevich 2025)",
        )}
      </Note>
    </div>
  );
}
