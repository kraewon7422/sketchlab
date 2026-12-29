import { useEffect, useRef, useState, type ReactElement } from "react";
import { readState, type SimAppProps } from "../types";
import { BaselView, BuffonView, CltView, FtaView, NapoleonView, PickView } from "./ClassicViews";
import { HatView } from "./HatView";
import { Kakeya4View } from "./Kakeya4View";
import { KakeyaView } from "./KakeyaView";
import { bare, useAutoHeight } from "./kit";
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
 * 고전 정리: 중심극한정리 · 뷔퐁의 바늘 · 바젤 문제 · 대수학의 기본 정리 · 나폴레옹 정리 · 픽의 정리 (ClassicViews.tsx).
 * 상자 하나 = 정리 하나 (서로 관계없는 정리라 고르는 줄을 없앴다). 예전 노트에 저장된 tab은 그대로 그 정리를 연다.
 * 모양은 그림 객체와 같게: 카드 없음 · 그림 먼저 · 그 아래 가운데 알약 단추 · 설명은 <Note> (기본 숨김).
 */

const THEOREM_TABS: Array<{ v: Tab; ko: string; en: string }> = [
  { v: "kakeya", ko: "카케야 3D", en: "Kakeya 3D" },
  { v: "kakeya4", ko: "카케야 4D", en: "Kakeya 4D" },
  { v: "sofa", ko: "소파", en: "Sofa" },
  { v: "hat", ko: "모자 타일", en: "Hat tile" },
  { v: "riemann", ko: "리만 가설", en: "Riemann" },
  { v: "clt", ko: "중심극한정리", en: "Central limit theorem" },
  { v: "buffon", ko: "뷔퐁의 바늘", en: "Buffon's needle" },
  { v: "basel", ko: "바젤 문제", en: "Basel problem" },
  { v: "fta", ko: "대수학의 기본 정리", en: "Fundamental theorem of algebra" },
  { v: "napoleon", ko: "나폴레옹 정리", en: "Napoleon's theorem" },
  { v: "pick", ko: "픽의 정리", en: "Pick's theorem" },
];
const TABS = THEOREM_TABS;

function loadTheorem(data: SimAppProps["data"]): TheoremState {
  const tab: Tab = TABS.find((t) => t.v === data.preset)?.v ?? "kakeya";
  const base: TheoremState = { ...structuredClone(DEFAULTS), tab };
  const s = readState(data, base);
  // 탭마다 칸을 기본값과 합친다 (예전 저장본에 새 값이 없어도)
  return {
    tab: TABS.some((t) => t.v === s.tab) ? s.tab : tab,
    k: { ...base.k, ...s.k },
    k4: { ...base.k4, ...s.k4 },
    s: { ...base.s, ...s.s },
    h: { ...base.h, ...s.h },
    r: { ...base.r, ...s.r },
    cl: { ...base.cl, ...s.cl },
    bu: { ...base.bu, ...s.bu },
    ba: { ...base.ba, ...s.ba },
    ft: { ...base.ft, ...s.ft },
    na: { ...base.na, ...s.na },
    pk: { ...base.pk, ...s.pk },
  };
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
  const patch = <K extends "k" | "k4" | "s" | "h" | "r" | "cl" | "bu" | "ba" | "ft" | "na" | "pk">(key: K, p: Partial<TheoremState[K]>, done: boolean, label: string) => {
    const cur = stRef.current;
    put({ ...cur, [key]: { ...cur[key], ...p } }, done, label);
  };

  const v = { W, interactive };
  return (
    <div ref={rootRef} style={{ ...bare(interactive), width: W }}>
      {st.tab === "kakeya" && <KakeyaView {...v} st={st.k} set={(p, d, l) => patch("k", p, d, l)} />}
      {st.tab === "kakeya4" && <Kakeya4View {...v} st={st.k4} set={(p, d, l) => patch("k4", p, d, l)} />}
      {st.tab === "sofa" && <SofaView {...v} st={st.s} set={(p, d, l) => patch("s", p, d, l)} />}
      {st.tab === "hat" && <HatView {...v} st={st.h} set={(p, d, l) => patch("h", p, d, l)} />}
      {st.tab === "riemann" && <RiemannView {...v} st={st.r} set={(p, d, l) => patch("r", p, d, l)} />}
      {st.tab === "clt" && <CltView {...v} st={st.cl} set={(p, d, l) => patch("cl", p, d, l)} />}
      {st.tab === "buffon" && <BuffonView {...v} st={st.bu} set={(p, d, l) => patch("bu", p, d, l)} />}
      {st.tab === "basel" && <BaselView {...v} st={st.ba} set={(p, d, l) => patch("ba", p, d, l)} />}
      {st.tab === "fta" && <FtaView {...v} st={st.ft} set={(p, d, l) => patch("ft", p, d, l)} />}
      {st.tab === "napoleon" && <NapoleonView {...v} st={st.na} set={(p, d, l) => patch("na", p, d, l)} />}
      {st.tab === "pick" && <PickView {...v} st={st.pk} set={(p, d, l) => patch("pk", p, d, l)} />}
    </div>
  );
}
