import { useEffect, useState, type ReactElement } from "react";
import { App } from "./App";
import { tr, useLang } from "./i18n";
import { theme } from "./render/theme";
import { onDbBlocked } from "./store/db";
import { useLibrary } from "./store/library";
import { Library } from "./ui/Library";

/**
 * 맨 위 화면 고르기 — 노트 보관함 ↔ 노트(편집 화면).
 * 노트마다 편집 화면을 새로 그린다 (key) — 도구·확대 같은 그 노트의 화면 상태가 다른 노트로 새지 않게.
 */
export function Root(): ReactElement {
  const ready = useLibrary((s) => s.ready);
  const open = useLibrary((s) => s.openNoteId);
  // 언어를 바꾸면 화면 전체를 다시 그린다 (노트 내용은 저장소에 있어 그대로)
  const lang = useLang();
  if (!ready) return <Starting />;
  return open ? <App key={`${open}|${lang}`} /> : <Library key={lang} />;
}

/** 불러오는 동안 — 예전 버전이 저장소를 쥐고 있으면 빈 화면 대신 무엇을 하면 되는지 알려 준다 */
function Starting(): ReactElement {
  const [blocked, setBlocked] = useState(false);
  // 앞서 멈춘 요청 뒤에 줄 서 있으면 "막힘" 신호조차 안 온다 → 4초 넘게 못 열면 그때도 안내
  const [slow, setSlow] = useState(false);
  useEffect(() => onDbBlocked(setBlocked), []);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div style={{ height: "100dvh", background: "#F4F5F7", display: "grid", placeItems: "center", padding: 16 }}>
      {(blocked || slow) && (
        <div role="alert" style={{ maxWidth: 440, padding: 20, borderRadius: 16, background: "#fff", boxShadow: "0 4px 20px rgba(0,0,0,.08)", color: theme.color.ink, fontSize: 15, lineHeight: 1.6, wordBreak: "keep-all" }}>
          <b style={{ fontSize: 17 }}>{blocked ? tr("새 버전으로 바꾸는 중이에요", "Updating to the new version") : tr("저장된 노트를 여는 중이에요", "Opening your notes")}</b>
          <p style={{ margin: "8px 0" }}>
            {tr(
              `${blocked ? "저장된 노트를 새 형식으로 옮기려는데, " : "오래 걸린다면 "}예전 버전의 SketchLab이 다른 탭이나 창(설치한 앱 창 포함)에 열려 있어 기다리고 있는 거예요.`,
              `${blocked ? "Your notes are moving to a new storage format, but " : "If this is taking a while, "}an older version of SketchLab is open in another tab or window (including the installed app), so we're waiting for it.`,
            )}
          </p>
          <p style={{ margin: "8px 0" }}>
            <b>{tr("다른 SketchLab 탭·창을 모두 닫으면", "Close every other SketchLab tab and window")}</b>{tr(" 이 화면이 저절로 열려요. 노트는 안전해요.", " and this screen will open on its own. Your notes are safe.")}
          </p>
          <p style={{ margin: 0, fontSize: 13, color: theme.color.asymptote }}>
            {tr(
              `그래도 안 되면: Chrome 창을 모두 닫아 Chrome을 완전히 껐다 켠 뒤 이 페이지를 다시 여세요 (또는 Shift + Esc → ${location.host} 줄 → 프로세스 종료)`,
              `Still stuck? Close all Chrome windows to fully quit Chrome, then reopen this page (or press Shift + Esc → the ${location.host} row → End process).`,
            )}
          </p>
        </div>
      )}
    </div>
  );
}
