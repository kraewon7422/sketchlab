import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../i18n";
import { readSaved, shell, SimVisible } from "../physics/engines/b-kit";
import Supernova, { SN0, type SnP } from "../physics/modes/b-nuc-supernova";
import { useOnScreen } from "../physics/ui";
import { useAutoHeight } from "../theorem/kit";
import { readState, type SimAppProps } from "../types";

/**
 * 천문학 · 초신성 — 별이 일생 끝에 터지는 과정 (II형 핵붕괴 · Ia형 백색 왜성).
 * 그림·계산은 물리 샌드박스의 원자핵 탭에 있던 초신성 화면을 그대로 쓴다 (b-nuc-supernova).
 * 상태 = { sn: SnP }. 슬라이더를 놓을 때·단추를 누를 때만 commit (Undo 1단계).
 */
export default function SupernovaBox({ data, width, interactive, commit, setHeight }: SimAppProps): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  useAutoHeight(rootRef, setHeight);
  const onScreen = useOnScreen(rootRef);
  const read = () => readSaved(readState<{ sn?: SnP }>(data, {}).sn, SN0);
  const [p, setP] = useState<SnP>(read);
  const ref = useRef(p);
  ref.current = p;
  // 이 상자가 쓴 상태 — 밖에서 바뀌면(Undo·Redo) 다시 읽는다
  const saved = useRef(data.state ?? "");
  useEffect(() => {
    const st = data.state ?? "";
    if (st === saved.current) return;
    saved.current = st;
    const n = read();
    ref.current = n;
    setP(n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.state]);
  const set = (patch: Partial<SnP>, done: boolean, label: string) => {
    const n = { ...ref.current, ...patch };
    ref.current = n;
    setP(n);
    if (!done) return;
    const json = JSON.stringify({ sn: n });
    saved.current = json;
    commit({ state: json }, label || tr("초신성", "Supernova"));
  };
  const W = Math.max(300, Math.round(width));
  // 좁은 상자는 단추·슬라이더가 두세 줄로 접히므로 그림 칸이 줄지 않게 더 길게
  const H = W < 520 ? 620 : Math.round(Math.min(Math.max(W * 0.72, 460), 600));
  return (
    <div ref={rootRef} style={{ width: W, pointerEvents: interactive ? "auto" : "none" }}>
      <SimVisible.Provider value={onScreen}>
        <div style={shell(W, H)}>
          <Supernova p={p} set={set} interactive={interactive} />
        </div>
      </SimVisible.Provider>
    </div>
  );
}
