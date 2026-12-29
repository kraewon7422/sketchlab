import katex from "katex";
import { Plus, X } from "lucide-react";
import { useMemo, useState, type ReactElement } from "react";
import { tr } from "../i18n";
import type { ObjectItem } from "../ink/types";
import { normalizeInput } from "../math/latex";
import { applyEquations, equationLines } from "../math/editPlot";
import { theme } from "../render/theme";
import { sessionStore } from "../store/session";

/**
 * 식 편집 패널 — 그래프를 고르고 [식 편집]을 누르면 열린다.
 * 식마다 한 줄: 고치기 · 지우기(✕) · [+ 식 추가]. 미리보기는 KaTeX, 틀린 줄은 빨갛게.
 * [적용] = 되돌리기 1단계. "범위 다시 맞추기"를 켜면 첫 식에 맞춘 범위로.
 */
export function EquationPanel({ item, onDone }: { item: ObjectItem; onDone: () => void }): ReactElement | null {
  const ir = item.ir.kind === "plot2d" ? item.ir : null;
  const [lines, setLines] = useState<string[]>(() => (ir ? equationLines(ir.data) : []));
  const [refit, setRefit] = useState(false);
  const [err, setErr] = useState<{ line: number; message: string } | null>(null);
  const previews = useMemo(
    () =>
      lines.map((l) => {
        if (!l.trim()) return "";
        try {
          return katex.renderToString(normalizeInput(l), { throwOnError: false, displayMode: false });
        } catch {
          return "";
        }
      }),
    [lines],
  );
  if (!ir) return null;

  const set = (i: number, v: string) => {
    setLines((ls) => ls.map((l, k) => (k === i ? v : l)));
    setErr(null);
  };
  const apply = () => {
    const now = sessionStore.getState().items.find((x) => x.id === item.id);
    if (!now || now.kind !== "object" || now.ir.kind !== "plot2d") return;
    const r = applyEquations(now.ir.data, lines, refit);
    if (!r.ok) {
      setErr({ line: r.line, message: r.message });
      return;
    }
    sessionStore.getState().commitObjectIR(item.id, now.ir, { ...now.ir, data: r.data }, tr("식 편집", "Edit equation"));
    onDone();
  };

  return (
    <div style={{ display: "grid", gap: theme.space[2], minWidth: 0, width: "min(520px, calc(100vw - 48px))" }}>
      {lines.map((l, i) => (
        <div key={i} style={{ display: "grid", gap: 2 }}>
          <div style={{ display: "flex", alignItems: "center", gap: theme.space[1] }}>
            <input
              value={l}
              aria-label={tr(`식 ${i + 1}`, `Equation ${i + 1}`)}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(e) => set(i, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") apply();
              }}
              style={{
                flex: 1,
                minWidth: 0,
                height: 40,
                padding: `0 ${theme.space[2]}px`,
                border: `1.5px solid ${err?.line === i ? theme.color.danger : theme.color.sub}`,
                borderRadius: theme.radius.s,
                fontFamily: "ui-monospace, Consolas, monospace",
                fontSize: 15,
                color: theme.color.ink,
                background: theme.color.bg,
              }}
            />
            {lines.length > 1 && (
              <button type="button" aria-label={tr("이 식 지우기", "Remove this equation")} onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))} style={iconBtn}>
                <X size={18} />
              </button>
            )}
          </div>
          {previews[i] && <div style={{ fontSize: 15, color: theme.color.ink, paddingLeft: 4, overflowX: "auto" }} dangerouslySetInnerHTML={{ __html: previews[i] }} />}
          {err?.line === i && <div style={{ fontSize: 12.5, color: theme.color.danger, paddingLeft: 4 }}>{err.message}</div>}
        </div>
      ))}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: theme.space[2] }}>
        <button type="button" onClick={() => setLines((ls) => [...ls, ""])} disabled={lines.length >= 8} style={textBtn}>
          <Plus size={16} /> {tr("식 추가", "Add equation")}
        </button>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: theme.color.ink, cursor: "pointer" }}>
          <input type="checkbox" checked={refit} onChange={(e) => setRefit(e.target.checked)} />
          {tr("범위 다시 맞추기", "Refit the view")}
        </label>
        <span style={{ flex: 1 }} />
        <button type="button" onClick={onDone} style={textBtn}>
          {tr("취소", "Cancel")}
        </button>
        <button type="button" onClick={apply} style={{ ...textBtn, background: theme.color.accent, color: "#fff", borderColor: theme.color.accent }}>
          {tr("적용", "Apply")}
        </button>
      </div>
      <div style={{ fontSize: 12, color: theme.color.asymptote, wordBreak: "keep-all" }}>
        {tr("수식 입력과 같은 방식: y=x^2-3, r=2\\cos\\theta, x^2+y^2=4, y>x … 문자 a·b는 슬라이더가 돼요", "Same syntax as the formula input: y=x^2-3, r=2\\cos\\theta, x^2+y^2=4, y>x … Letters like a and b become sliders.")}
      </div>
    </div>
  );
}

const iconBtn = {
  width: 40,
  height: 40,
  display: "grid",
  placeItems: "center",
  border: "none",
  borderRadius: theme.radius.s,
  background: "transparent",
  color: theme.color.asymptote,
  cursor: "pointer",
} as const;
const textBtn = {
  minHeight: 36,
  padding: `0 ${theme.space[3]}px`,
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  border: `1px solid ${theme.color.sub}`,
  borderRadius: 999,
  background: theme.color.bg,
  color: theme.color.ink,
  fontSize: 14,
  cursor: "pointer",
  whiteSpace: "nowrap",
} as const;
