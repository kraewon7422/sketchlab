import { Languages } from "lucide-react";
import type { ReactElement } from "react";
import { setLang, tr, useLang } from "../i18n";
import { theme } from "../render/theme";

/** 한국어 ↔ English 전환 단추 — 누르면 화면 전체가 그 언어로 다시 그려진다 (기기에 기억) */
export function LangToggle({ compact = false }: { compact?: boolean }): ReactElement {
  const lang = useLang();
  const next = lang === "ko" ? "en" : "ko";
  return (
    <button
      type="button"
      onClick={() => setLang(next)}
      aria-label={tr("언어: 한국어 (English로 바꾸기)", "Language: English (switch to 한국어)")}
      title={tr("English로 바꾸기", "한국어로 바꾸기")}
      style={{
        height: 38,
        padding: compact ? "0 10px" : "0 12px",
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        flex: "0 0 auto",
        border: `1px solid ${theme.color.sub}`,
        borderRadius: 999,
        background: theme.color.bg,
        color: theme.color.ink,
        fontSize: 13.5,
        fontWeight: 600,
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
    >
      <Languages size={16} />
      <span style={{ color: lang === "ko" ? theme.color.accent : theme.color.asymptote }}>한</span>
      <span style={{ color: theme.color.sub }}>/</span>
      <span style={{ color: lang === "en" ? theme.color.accent : theme.color.asymptote }}>EN</span>
    </button>
  );
}
