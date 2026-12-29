import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { readState, type SimAppProps } from "../types";
import { HatView } from "./HatView";
import { KakeyaView } from "./KakeyaView";
import { frame, Header, LINE, Note, ORANGE, Seg, useAutoHeight } from "./kit";
import { RiemannView } from "./RiemannView";
import { SofaView } from "./SofaView";
import { DEFAULTS, type Tab, type TheoremState } from "./state";

/**
 * 새로 증명된 정리 (그리고 아직 안 풀린 리만 가설) — 그림으로 직접 만져 보는 설명.
 *   카케야 추측 3차원 (Wang–Zahl 2025) · 소파 옮기기 (Baek 2024) · 아인슈타인 타일 "모자" (2023) · 리만 가설 (미해결)
 * 출처는 각 그림 파일(kakeya.ts · sofa.ts · hat.ts · zeta.ts) 머리말에.
 *   이층 침대 추측 반례: Gladkov, Pak, Zimin, "The bunkbed conjecture is false" (2024) https://arxiv.org/abs/2410.02545
 *   노퍼트헤드론: Steininger, Yurkevich, "A convex polyhedron without Rupert's property" (2025) https://arxiv.org/abs/2508.18475
 * 탭을 바꿔도 다른 탭의 값은 그대로 남는다 (state JSON에 탭마다 칸).
 */

const TABS: Array<{ v: Tab; ko: string; en: string; tagKo: string; tagEn: string; open?: boolean }> = [
  { v: "kakeya", ko: "카케야 추측", en: "Kakeya", tagKo: "3차원 · 2025 증명", tagEn: "3D · proved 2025" },
  { v: "sofa", ko: "소파 옮기기", en: "Moving sofa", tagKo: "2024 해결", tagEn: "solved 2024" },
  { v: "hat", ko: "아인슈타인 타일", en: "Einstein tile", tagKo: "2023 발견", tagEn: "found 2023" },
  { v: "riemann", ko: "리만 가설", en: "Riemann hypothesis", tagKo: "미해결", tagEn: "unsolved", open: true },
];

function load(data: SimAppProps["data"]): TheoremState {
  const tab: Tab = TABS.find((t) => t.v === data.preset)?.v ?? "kakeya";
  const base: TheoremState = { ...structuredClone(DEFAULTS), tab };
  const s = readState(data, base);
  // 탭마다 칸을 기본값과 합친다 (예전 저장본에 새 값이 없어도)
  return { tab: TABS.some((t) => t.v === s.tab) ? s.tab : tab, k: { ...base.k, ...s.k }, s: { ...base.s, ...s.s }, h: { ...base.h, ...s.h }, r: { ...base.r, ...s.r } };
}

export default function TheoremApp({ data, width, interactive, commit, setHeight }: SimAppProps): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  useAutoHeight(rootRef, setHeight);
  const W = Math.max(320, Math.round(width));
  const [st, setSt] = useState<TheoremState>(() => load(data));
  const stRef = useRef(st);
  stRef.current = st;
  const savedJson = useRef(data.state ?? "");
  useEffect(() => {
    const s = data.state ?? "";
    if (s && s !== savedJson.current) {
      savedJson.current = s;
      setSt(load(data));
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
  const patch = <K extends "k" | "s" | "h" | "r">(key: K, p: Partial<TheoremState[K]>, done: boolean, label: string) => {
    const cur = stRef.current;
    put({ ...cur, [key]: { ...cur[key], ...p } }, done, label);
  };

  const t = TABS.find((x) => x.v === st.tab) ?? TABS[0]!;
  const inner = W - 28;
  return (
    <div ref={rootRef} style={{ ...frame(interactive), width: W }}>
      <Header title={tr("새로 증명된 정리", "Newly proved theorems")} tag={tr(t.tagKo, t.tagEn)} tagColor={t.open ? theme.color.danger : t.v === "kakeya" ? theme.color.accent : ORANGE} />
      <div style={{ padding: "8px 14px 0", display: "flex", justifyContent: "center" }}>
        <Seg value={st.tab} options={TABS.map((x) => ({ v: x.v, label: tr(x.ko, x.en) + (x.open ? " (?)" : "") }))} onChange={(tab) => put({ ...stRef.current, tab }, true, tr("정리 바꾸기", "Switch theorem"))} label={tr("정리 고르기", "Pick a theorem")} />
      </div>
      <div style={{ padding: "8px 14px 12px" }}>
        {st.tab === "kakeya" && <KakeyaView W={inner} interactive={interactive} st={st.k} set={(p, d, l) => patch("k", p, d, l)} />}
        {st.tab === "sofa" && <SofaView W={inner} interactive={interactive} st={st.s} set={(p, d, l) => patch("s", p, d, l)} />}
        {st.tab === "hat" && <HatView W={inner} interactive={interactive} st={st.h} set={(p, d, l) => patch("h", p, d, l)} />}
        {st.tab === "riemann" && <RiemannView W={inner} interactive={interactive} st={st.r} set={(p, d, l) => patch("r", p, d, l)} />}
      </div>
      <div style={{ borderTop: `1px solid ${LINE}`, padding: "6px 14px 10px" }}>
        <Note style={{ fontSize: 11.5 }}>
          {tr(
            "최근 소식 더: 이층 침대 추측은 거짓으로 밝혀짐 (Gladkov–Pak–Zimin 2024, 꼭짓점 7222개짜리 반례) · 자기 자신을 통과하지 못하는 볼록 다면체 \u201c노퍼트헤드론\u201d (Steininger–Yurkevich 2025)",
            "More news: the bunkbed conjecture is false (Gladkov–Pak–Zimin 2024, a 7222-vertex counterexample) · a convex polyhedron that cannot pass through a copy of itself, the \u201cNoperthedron\u201d (Steininger–Yurkevich 2025)",
          )}
        </Note>
      </div>
    </div>
  );
}
