import katex from "katex";
import "katex/dist/katex.min.css";
import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import { btn as figBtn, MONO } from "../../render/figureKit";
import { theme } from "../../render/theme";

/**
 * 시뮬레이션 상자 앱들(4차원·튜링·정리)이 같이 쓰는 작은 부품 — 모양을 한 곳에서 맞춘다.
 *   useAutoHeight: 상자 높이 = 실제 내용 높이 · Seg: 알약 단추 묶음 · Row: 조작 줄 · Note: 회색 설명
 */

export { MONO };

// 단추 — 그림 객체와 같은 알약 모양. 다만 pointerEvents는 앱 바깥 div를 따른다 (선택 중이면 상자를 옮겨야 하니까)
const { pointerEvents: _pe, ...pill } = figBtn;
void _pe;
export const btn: CSSProperties = pill;
export const onBtn: CSSProperties = { ...pill, background: theme.color.accent, color: "#fff", border: `1px solid ${theme.color.accent}` };

export const ORANGE = "#E2733F";
export const SOFT = "#F7F8FA";
export const LINE = "#E3E6EB";

/** 앱 바깥 div의 높이를 재서 상자 높이로 */
export function useAutoHeight(ref: RefObject<HTMLDivElement | null>, setHeight: (h: number) => void): void {
  const setRef = useRef(setHeight);
  setRef.current = setHeight;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => setRef.current(Math.ceil(el.offsetHeight));
    fit();
    // 다음 프레임에 맞춘다 — 같은 프레임에 높이를 바꾸면 "ResizeObserver loop" 경고가 난다
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(fit);
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [ref]);
}

/** 언마운트될 때 함수 하나 부르기 (재생 멈춤 → 기록) */
export function useUnmount(fn: () => void): void {
  const r = useRef(fn);
  r.current = fn;
  useEffect(() => () => r.current(), []);
}

export function Seg<T extends string | number>({ value, options, onChange, disabled, label }: { value: T; options: Array<{ v: T; label: ReactNode; title?: string }>; onChange: (v: T) => void; disabled?: boolean; label?: string }) {
  return (
    <span role="group" aria-label={label} style={{ display: "inline-flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
      {options.map((o) => (
        <button key={String(o.v)} type="button" title={o.title} aria-pressed={o.v === value} disabled={disabled} onClick={() => onChange(o.v)} style={{ ...(o.v === value ? onBtn : btn), opacity: disabled ? 0.45 : 1 }}>
          {o.label}
        </button>
      ))}
    </span>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 6, ...style }}>{children}</div>;
}

export function Note({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div style={{ textAlign: "center", fontSize: 12.5, color: theme.color.asymptote, wordBreak: "keep-all", lineHeight: 1.5, ...style }}>{children}</div>;
}

/** 숫자 표시 (굵게, 고정폭 숫자) */
export function Stat({ label, value, color }: { label: ReactNode; value: ReactNode; color?: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "baseline", gap: 5, fontSize: 12.5, color: theme.color.asymptote, whiteSpace: "nowrap" }}>
      {label}
      <b style={{ color: color ?? theme.color.ink, fontFamily: MONO, fontVariantNumeric: "tabular-nums", fontSize: 14 }}>{value}</b>
    </span>
  );
}

/** 상자 전체 틀 — 흰 바탕, 얇은 테두리, 둥근 모서리 */
export const frame = (interactive: boolean): CSSProperties => ({ background: theme.color.bg, border: `1px solid ${theme.color.sub}`, borderRadius: 14, overflow: "hidden", pointerEvents: interactive ? "auto" : "none", fontFamily: theme.font.ui, color: theme.color.ink });

/** 이름 · 슬라이더 · 지금 값 — 끄는 동안 onSlide(v, false), 놓으면 onSlide(v, true) */
export function Slide({ label, name, value, min, max, step, show, onSlide, width }: { label: ReactNode; name: string; value: number; min: number; max: number; step: number; show: string; onSlide: (v: number, done: boolean) => void; width?: number }) {
  const end = (e: { currentTarget: HTMLInputElement }) => onSlide(Number(e.currentTarget.value), true);
  return (
    <label style={{ display: "grid", gridTemplateColumns: "auto 1fr 54px", gap: 8, alignItems: "center", width: width ?? "100%", fontSize: 12.5, color: theme.color.ink, minWidth: 0 }}>
      <span style={{ fontFamily: MONO, fontStyle: "italic", whiteSpace: "nowrap", minWidth: 22, textAlign: "center" }}>{label}</span>
      <input
        type="range"
        aria-label={name}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onSlide(Number(e.target.value), false)}
        onPointerUp={end}
        onKeyUp={end}
        style={{ width: "100%", minWidth: 0, accentColor: theme.color.accent, touchAction: "pan-x" }}
      />
      <span style={{ fontFamily: MONO, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{show}</span>
    </label>
  );
}

/** 3자리마다 쉼표 */
export const grouped = (n: number) => Math.round(n).toLocaleString("en-US");

/** 앱 맨 위 제목 줄 — 제목 · 작은 꼬리표 · 오른쪽 단추 자리 */
export function Header({ title, tag, tagColor, right }: { title: ReactNode; tag?: ReactNode; tagColor?: string; right?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px 8px", borderBottom: `1px solid ${LINE}`, minWidth: 0 }}>
      <span style={{ fontSize: 15, fontWeight: 650, letterSpacing: "-0.01em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>{title}</span>
      {tag && (
        <span style={{ fontSize: 11.5, fontWeight: 600, color: tagColor ?? theme.color.accent, border: `1px solid ${tagColor ?? theme.color.accent}`, borderRadius: 999, padding: "1px 8px", whiteSpace: "nowrap" }}>{tag}</span>
      )}
      <span style={{ flex: 1 }} />
      {right}
    </div>
  );
}

/** KaTeX 수식 (display = 가운데 한 줄) */
export function Tex({ tex, display }: { tex: string; display?: boolean }) {
  const html = useMemo(() => katex.renderToString(tex, { throwOnError: false, displayMode: !!display }), [tex, display]);
  return <span style={{ display: display ? "block" : "inline", fontSize: display ? 15 : undefined }} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** 설명 카드 — 연한 바탕 */
export function Card({ children, accent }: { children: ReactNode; accent?: string }) {
  return <div style={{ background: SOFT, border: `1px solid ${LINE}`, borderLeft: `3px solid ${accent ?? theme.color.accent}`, borderRadius: 10, padding: "8px 12px", fontSize: 12.5, lineHeight: 1.6, wordBreak: "keep-all", color: theme.color.ink }}>{children}</div>;
}

/** 재생 고리 — on이면 매 프레임 step(dt초)를 부르고, step이 false를 돌려주면 멈춘다 */
export function useLoop(on: boolean, step: (dt: number) => boolean, onStop: () => void): void {
  const s = useRef(step);
  s.current = step;
  const e = useRef(onStop);
  e.current = onStop;
  useEffect(() => {
    if (!on) return;
    let raf = 0;
    let last = performance.now();
    const f = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      if (!s.current(dt)) {
        e.current();
        return;
      }
      raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [on]);
}

// ─────────────────────────────────────────── 그림 객체(FigureObject)와 같은 모양으로 맞춘 부품
// 테두리·바탕 없이 그림이 종이 위에 바로 놓이고, 그 아래 가운데에 알약 단추 줄 · 작은 숫자 읽기 · 슬라이더.

/** 상자 바깥 div — 카드 없음 (선택 중이면 조작을 받지 않는다) */
export const bare = (interactive: boolean): CSSProperties => ({ pointerEvents: interactive ? "auto" : "none", fontFamily: theme.font.ui, color: theme.color.ink, paddingBottom: 2 });

/** 가운데 정렬, 줄 바꿈 되는 알약 단추 줄 (간격 8) */
export function Controls({ children, style, role, label }: { children: ReactNode; style?: CSSProperties; role?: string; label?: string }) {
  return <div role={role} aria-label={label} style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 8, marginTop: 6, ...style }}>{children}</div>;
}

/** 알약 단추 묶음 — 고른 것만 파랗게 */
export function Pills<T extends string | number>({ value, options, onChange, label, style }: { value: T; options: Array<{ v: T; label: ReactNode; title?: string }>; onChange: (v: T) => void; label?: string; style?: CSSProperties }) {
  return (
    <div role="group" aria-label={label} style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 8, marginTop: 6, ...style }}>
      {options.map((o) => (
        <button key={String(o.v)} type="button" title={o.title} aria-pressed={o.v === value} onClick={() => onChange(o.v)} style={o.v === value ? onBtn : btn}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** 작은 가운데 숫자 읽기 (12.5px) — 설명이 아니라 측정값이라 늘 보인다 */
export function Readout({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div style={{ textAlign: "center", fontSize: 12.5, color: theme.color.ink, marginTop: 4, wordBreak: "keep-all", lineHeight: 1.45, ...style }}>{children}</div>;
}

/** 읽기 안의 숫자 */
export function Num({ children, color }: { children: ReactNode; color?: string }) {
  return <span style={{ fontFamily: MONO, fontVariantNumeric: "tabular-nums", color: color ?? theme.color.ink }}>{children}</span>;
}

/** figureKit 슬라이더 묶음 — 가운데, 폭 제한. 선택 중(interactive=false)엔 inert로 잠근다 */
export function SliderBox({ children, interactive, width }: { children: ReactNode; interactive: boolean; width: number }) {
  return (
    <div inert={!interactive} style={{ display: "grid", gap: 4, width: Math.min(width, 420), margin: "6px auto 0" }}>
      {children}
    </div>
  );
}

/** 그림 안 작은 글씨 (상자 없음) */
export const overlayText: CSSProperties = { fontSize: 12, fill: theme.color.asymptote, fontFamily: MONO };
