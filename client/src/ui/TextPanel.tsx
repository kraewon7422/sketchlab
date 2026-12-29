import { tr } from "../i18n";
import {
  Bold,
  Italic,
  List,
  ListChecks,
  ListIndentDecrease,
  ListIndentIncrease,
  ListOrdered,
  Minus,
  Plus,
  Strikethrough,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignStart,
  Underline,
} from "lucide-react";
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { theme } from "../render/theme";
import { useTextEdit } from "../store/textEdit";
import { activeFormats, onFormatChange, run, setColor, setFontFamily, setFontSize, setHighlight, toggleChecklist, type Cmd } from "./richText";

/** 글씨체 이름 (theme의 이름은 한국어) */
const FONT_EN: Record<string, string> = { gothic: "Sans", myeongjo: "Serif", pen: "Handwriting", mono: "Mono" };
const fontName = (f: { key: string; label: string }): string => tr(f.label, FONT_EN[f.key] ?? f.label);

/**
 * 글 상자 서식 패널 — 삼성노트의 텍스트 패널처럼.
 *   글씨체 · 크기 · B I U S · 글자 색 · 형광 · 체크/글머리/번호 목록 · 정렬 · 들여쓰기
 * 단추는 누르는 순간 편집기의 포커스를 뺏지 않는다 (onPointerDown preventDefault) — 고른 글자가 그대로 남도록.
 */

/** 글자 색 — 삼성노트처럼 4줄 × 8 */
const TEXT_COLORS = [
  "#EF4444", "#FBBF24", "#FACC15", "#2DD4BF", "#3B82F6", "#1D4ED8", "#9333EA", "#1A1A1A",
  "#F08A7A", "#DC4B3E", "#16324F", "#3E7F7A", "#5F87B5", "#4C3D8F", "#A0612B", "#D2B79A",
  "#FBE16A", "#E85A71", "#6DD58C", "#7C8CF8", "#D9D9D9", "#6B6B6B", "#F4B400", "#34C759",
  "#6FA8E8", "#8FA7D8", "#A7CF9A", "#B8920A", "#E8735F", "#7A3EA0", "#C86BA8", "#C27A62",
];
/** 형광(글자 뒤 배경) — 맨 앞은 없애기 */
const HIGHLIGHTS = ["transparent", "#FCA5A5", "#FDBA74", "#FDE047", "#86EFAC", "#7DD3FC", "#D8B4FE", "#E5E7EB"];
const SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 60];

export function TextPanel(): ReactElement {
  const editing = useTextEdit((s) => s.session !== null);
  const [fmt, setFmt] = useState(activeFormats);
  const [size, setSize] = useState(20);
  const [font, setFont] = useState<string>("gothic");
  useEffect(() => onFormatChange(() => setFmt(activeFormats())), []);

  const keep = (e: { preventDefault: () => void }) => e.preventDefault();
  const icon = (label: string, node: ReactNode, onClick: () => void, on = false) => (
    <button
      key={label}
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={label}
      onPointerDown={keep}
      onMouseDown={keep}
      onClick={onClick}
      disabled={!editing}
      style={{
        width: 40,
        height: 40,
        display: "grid",
        placeItems: "center",
        border: "none",
        borderRadius: theme.radius.s,
        background: on ? theme.color.selection : "transparent",
        color: on ? theme.color.accent : theme.color.ink,
        opacity: editing ? 1 : 0.35,
        cursor: editing ? "pointer" : "default",
      }}
    >
      {node}
    </button>
  );
  const cmd = (c: Cmd) => () => run(c);
  const dot = (c: string, label: string, onClick: () => void, highlight = false) => (
    <button
      key={label + c}
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={keep}
      onMouseDown={keep}
      onClick={onClick}
      disabled={!editing}
      style={{
        width: 26,
        height: 26,
        padding: 0,
        border: "none",
        borderRadius: "50%",
        background: c === "transparent" ? theme.color.bg : c,
        boxShadow: `inset 0 0 0 1px ${theme.color.sub}`,
        opacity: editing ? (highlight ? 0.85 : 1) : 0.35,
        cursor: editing ? "pointer" : "default",
        position: "relative",
      }}
    >
      {c === "transparent" && <span aria-hidden style={{ position: "absolute", inset: 5, borderTop: `2px solid ${theme.color.danger}`, transform: "rotate(-45deg)" }} />}
    </button>
  );
  const changeSize = (dir: -1 | 1) => {
    const i = SIZES.findIndex((s) => s >= size);
    const next = SIZES[Math.min(SIZES.length - 1, Math.max(0, (i < 0 ? SIZES.length - 1 : i) + dir))] ?? size;
    setSize(next);
    setFontSize(next);
  };
  const section = (title: string) => <div style={{ fontSize: 12, color: theme.color.asymptote, marginTop: theme.space[1] }}>{title}</div>;

  return (
    <div style={{ display: "grid", gap: theme.space[2] }}>
      <strong style={{ fontSize: 14 }}>{tr("글 상자", "Text box")}</strong>
      {!editing && <p style={{ margin: 0, fontSize: 13, color: theme.color.asymptote, lineHeight: 1.6 }}>{tr("페이지를 누르면 글 상자가 생겨요. 이미 있는 글 상자를 누르면 고칠 수 있어요.", "Tap the page to add a text box. Tap an existing one to edit it.")}</p>}

      {section(tr("글씨체", "Font"))}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
        {theme.textFonts.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-label={tr(`글씨체 ${f.label}`, `Font: ${fontName(f)}`)}
            aria-pressed={font === f.key}
            onPointerDown={keep}
            onMouseDown={keep}
            disabled={!editing}
            onClick={() => {
              setFont(f.key);
              setFontFamily(f.css);
            }}
            style={{
              display: "grid",
              justifyItems: "center",
              gap: 1,
              padding: "6px 2px",
              border: `1px solid ${font === f.key ? theme.color.accent : theme.color.sub}`,
              borderRadius: theme.radius.s,
              background: font === f.key ? theme.color.selection : theme.color.bg,
              color: font === f.key ? theme.color.accent : theme.color.ink,
              opacity: editing ? 1 : 0.4,
              cursor: editing ? "pointer" : "not-allowed",
            }}
          >
            <span style={{ fontFamily: f.css, fontSize: f.key === "pen" ? 22 : 17, lineHeight: 1.2 }}>가 Aa</span>
            <span style={{ fontSize: 11 }}>{fontName(f)}</span>
          </button>
        ))}
      </div>

      {section(tr("글자 크기", "Text size"))}
      <div style={{ display: "flex", alignItems: "center", gap: theme.space[2] }}>
        {icon(tr("작게", "Smaller"), <Minus size={18} />, () => changeSize(-1))}
        <span style={{ minWidth: 44, textAlign: "center", fontSize: 15 }}>{size}px</span>
        {icon(tr("크게", "Larger"), <Plus size={18} />, () => changeSize(1))}
      </div>

      <div style={{ display: "flex", gap: 2 }}>
        {icon(tr("굵게", "Bold"), <Bold size={18} />, cmd("bold"), fmt.bold)}
        {icon(tr("기울임", "Italic"), <Italic size={18} />, cmd("italic"), fmt.italic)}
        {icon(tr("밑줄", "Underline"), <Underline size={18} />, cmd("underline"), fmt.underline)}
        {icon(tr("취소선", "Strikethrough"), <Strikethrough size={18} />, cmd("strikeThrough"), fmt.strikeThrough)}
      </div>

      {section(tr("글자 색", "Text color"))}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(8, 26px)", gap: 8 }}>
        {TEXT_COLORS.map((c) => dot(c, tr(`글자 색 ${c}`, `Text color ${c}`), () => setColor(c)))}
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: theme.space[2], fontSize: 13 }}>
        {tr("직접 고르기", "Custom")}
        <input
          type="color"
          aria-label={tr("글자 색 직접 고르기", "Custom text color")}
          disabled={!editing}
          onChange={(e) => setColor(e.target.value)}
          style={{ width: 40, height: 28, padding: 0, border: "none", background: "transparent" }}
        />
      </label>

      {section(tr("형광 (글자 배경)", "Highlight (text background)"))}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {HIGHLIGHTS.map((c) => dot(c, c === "transparent" ? tr("형광 없애기", "No highlight") : tr(`형광 ${c}`, `Highlight ${c}`), () => setHighlight(c), true))}
      </div>

      {section(tr("목록", "Lists"))}
      <div style={{ display: "flex", gap: 2 }}>
        {icon(tr("체크 목록", "Checklist"), <ListChecks size={18} />, toggleChecklist)}
        {icon(tr("글머리 목록", "Bulleted list"), <List size={18} />, cmd("insertUnorderedList"))}
        {icon(tr("번호 목록", "Numbered list"), <ListOrdered size={18} />, cmd("insertOrderedList"))}
      </div>

      {section(tr("정렬", "Alignment"))}
      <div style={{ display: "flex", gap: 2 }}>
        {icon(tr("왼쪽 정렬", "Align left"), <TextAlignStart size={18} />, cmd("justifyLeft"))}
        {icon(tr("가운데 정렬", "Center"), <TextAlignCenter size={18} />, cmd("justifyCenter"))}
        {icon(tr("오른쪽 정렬", "Align right"), <TextAlignEnd size={18} />, cmd("justifyRight"))}
        {icon(tr("들여쓰기", "Indent"), <ListIndentIncrease size={18} />, cmd("indent"))}
        {icon(tr("내어쓰기", "Outdent"), <ListIndentDecrease size={18} />, cmd("outdent"))}
      </div>
    </div>
  );
}
