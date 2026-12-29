import katex from "katex";
import "katex/dist/katex.min.css";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { theme } from "../../render/theme";

/**
 * 물리 샌드박스 공용 부품 — 알약 단추 · 구간 고르기 · 슬라이더 · 스위치 · 수식 · 화살표 · 재생 고리.
 * 모양은 render/figureKit의 단추와 같은 말투(흰 바탕 · 얇은 잉크 선 · 파란 강조)를 따른다.
 * pointerEvents는 넣지 않는다 — 상자 뿌리가 interactive에 따라 한 번에 켜고 끈다.
 */

export const C = {
  ink: theme.color.ink,
  accent: theme.color.accent,
  orange: "#E2733F",
  green: theme.color.ok,
  red: theme.color.danger,
  muted: theme.color.asymptote,
  line: "#E3E6EB",
  grid: "#F0F2F5",
  panel: "#F7F8FA",
  sub: theme.color.sub,
} as const;

export const SERIF = "KaTeX_Main, 'Times New Roman', serif";

/** 숫자 → 글자 (빼기는 진짜 빼기 기호) */
export function fmt(v: number, d = 2): string {
  if (!Number.isFinite(v)) return "—";
  return v.toFixed(d).replace("-", "−");
}

/** 큰 수·작은 수는 10의 거듭제곱으로 */
export function sci(v: number, d = 2): string {
  if (!Number.isFinite(v)) return "—";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e-2 && a < 1e5) return fmt(v, a >= 100 ? 0 : d);
  const e = Math.floor(Math.log10(a));
  const m = v / 10 ** e;
  const sup = String(e).replace("-", "⁻").replace(/\d/g, (c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)] ?? c);
  return `${fmt(m, d)}×10${sup}`;
}

export const pill: CSSProperties = {
  minHeight: 28,
  padding: "2px 10px",
  border: `1px solid ${C.sub}`,
  borderRadius: 999,
  background: theme.color.bg,
  color: C.ink,
  fontSize: 12.5,
  fontFamily: "inherit",
  cursor: "pointer",
  whiteSpace: "nowrap",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 4,
  lineHeight: 1.2,
};
export const pillOn: CSSProperties = { ...pill, background: C.accent, color: "#fff", border: `1px solid ${C.accent}` };

export function Pill({ on, onClick, children, title, disabled, style }: { on?: boolean; onClick: () => void; children: ReactNode; title?: string; disabled?: boolean; style?: CSSProperties }) {
  return (
    <button type="button" title={title} aria-label={title} aria-pressed={on} disabled={disabled} onClick={onClick} style={{ ...(on ? pillOn : pill), opacity: disabled ? 0.4 : 1, ...style }}>
      {children}
    </button>
  );
}

/** 여러 개 중 하나 — 붙어 있는 알약 묶음 */
export function Seg<K extends string>({ value, options, onChange, size = "m" }: { value: K; options: Array<{ key: K; label: ReactNode; title?: string }>; onChange: (k: K) => void; size?: "s" | "m" }) {
  return (
    <span role="radiogroup" style={{ display: "inline-flex", border: `1px solid ${C.sub}`, borderRadius: 999, padding: 2, gap: 2, background: "#fff", flexWrap: "wrap" }}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={on}
            title={o.title}
            onClick={() => onChange(o.key)}
            style={{
              border: "none",
              borderRadius: 999,
              padding: size === "s" ? "2px 8px" : "3px 10px",
              minHeight: size === "s" ? 22 : 24,
              fontSize: size === "s" ? 12 : 12.5,
              fontFamily: "inherit",
              background: on ? C.accent : "transparent",
              color: on ? "#fff" : C.ink,
              cursor: "pointer",
              whiteSpace: "nowrap",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            {o.label}
          </button>
        );
      })}
    </span>
  );
}

/** 이름 · 슬라이더 · 값 — 끄는 동안 onChange(v,false), 놓으면 onChange(v,true) */
export function Range({ label, name, value, min, max, step, show, onChange, width = 190 }: { label: ReactNode; name: string; value: number; min: number; max: number; step: number; show: string; onChange: (v: number, done: boolean) => void; width?: number }) {
  const end = (e: { currentTarget: HTMLInputElement }) => onChange(Number(e.currentTarget.value), true);
  return (
    <label style={{ display: "inline-grid", gridTemplateColumns: "auto 1fr auto", gap: 6, alignItems: "center", width, fontSize: 12.5, color: C.ink, marginRight: 8 }}>
      <span style={{ fontFamily: SERIF, fontStyle: "italic", whiteSpace: "nowrap" }}>{label}</span>
      <input
        type="range"
        aria-label={name}
        title={name}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value), false)}
        onPointerUp={end}
        onKeyUp={end}
        style={{ width: "100%", minWidth: 50, accentColor: C.accent, touchAction: "pan-x" }}
      />
      <span style={{ fontFamily: SERIF, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", minWidth: 44 }}>{show}</span>
    </label>
  );
}

/** 숫자 칸 — 입력 중엔 그대로 두고, Enter·칸 벗어날 때 한 번 onCommit (잘못된 값은 되돌림) */
export function Num({ label, name, value, unit, step = 0.1, min, max, digits = 2, onCommit, width = 58 }: { label: ReactNode; name: string; value: number; unit?: string; step?: number; min?: number; max?: number; digits?: number; onCommit: (v: number) => void; width?: number }) {
  const shown = Number.isFinite(value) ? String(Number(value.toFixed(digits))) : "";
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text === null) return;
    const v = Number(text.replace("−", "-"));
    setText(null);
    if (!Number.isFinite(v) || text.trim() === "") return;
    onCommit(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v)));
  };
  return (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12.5, color: C.ink, whiteSpace: "nowrap", marginRight: 6 }}>
      <span style={{ fontFamily: SERIF, fontStyle: "italic" }}>{label}</span>
      <input
        type="number"
        inputMode="decimal"
        aria-label={name}
        title={name}
        step={step}
        min={min}
        max={max}
        value={text ?? shown}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") commit();
          else if (e.key === "Escape") setText(null);
        }}
        style={{ width, height: 24, boxSizing: "border-box", padding: "0 5px", border: `1px solid ${C.sub}`, borderRadius: 6, fontFamily: SERIF, fontSize: 12.5, color: C.ink, background: "#fff", fontVariantNumeric: "tabular-nums" }}
      />
      {unit && <span style={{ fontFamily: SERIF, color: C.muted }}>{unit}</span>}
    </label>
  );
}

/** 켜고 끄는 작은 스위치 */
export function Toggle({ on, onChange, children, title }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode; title?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} title={title} onClick={() => onChange(!on)} style={{ ...pill, gap: 6, paddingLeft: 6 }}>
      <span style={{ width: 22, height: 13, borderRadius: 7, background: on ? C.accent : C.sub, position: "relative", transition: `background ${theme.motion.fast}ms` }}>
        <span style={{ position: "absolute", top: 2, left: on ? 11 : 2, width: 9, height: 9, borderRadius: 5, background: "#fff", transition: `left ${theme.motion.fast}ms ${theme.motion.easeOut}` }} />
      </span>
      {children}
    </button>
  );
}

/** 고르기 상자 (프리셋) */
export function Pick<K extends string>({ value, options, onChange, name }: { value: K | ""; options: Array<{ key: K; label: string }>; onChange: (k: K) => void; name: string }) {
  return (
    <select
      aria-label={name}
      title={name}
      value={value}
      onChange={(e) => onChange(e.target.value as K)}
      style={{ ...pill, appearance: "none", paddingRight: 24, backgroundImage: `linear-gradient(45deg, transparent 50%, ${C.muted} 50%), linear-gradient(135deg, ${C.muted} 50%, transparent 50%)`, backgroundPosition: "calc(100% - 13px) 55%, calc(100% - 8px) 55%", backgroundSize: "5px 5px", backgroundRepeat: "no-repeat" }}
    >
      {value === "" && <option value="">{name}</option>}
      {options.map((o) => (
        <option key={o.key} value={o.key}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** KaTeX 수식 (한 줄) */
export function Tex({ tex, size = 13, display = false }: { tex: string; size?: number; display?: boolean }) {
  const html = useMemo(() => katex.renderToString(tex, { throwOnError: false, displayMode: display }), [tex, display]);
  return <span style={{ fontSize: size }} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** 줄 — 단추 묶음 한 줄 */
export function Row({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div data-export-skip style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, ...style }}>
      {children}
    </div>
  );
}

/** SVG 화살표 (끝에 촉) */
export function Arrow({ x1, y1, x2, y2, color, width = 1.8, label, labelSide = 1 }: { x1: number; y1: number; x2: number; y2: number; color: string; width?: number; label?: string; labelSide?: number }) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const L = Math.hypot(dx, dy);
  if (L < 2) return null;
  const ux = dx / L;
  const uy = dy / L;
  const h = Math.min(9, L * 0.45);
  const bx = x2 - ux * h;
  const by = y2 - uy * h;
  const s = h * 0.42;
  return (
    <g>
      <line x1={x1} y1={y1} x2={bx} y2={by} stroke={color} strokeWidth={width} strokeLinecap="round" />
      <path d={`M${x2},${y2}L${bx - uy * s},${by + ux * s}L${bx + uy * s},${by - ux * s}Z`} fill={color} />
      {label && (
        <text x={x2 + ux * 6 - uy * 9 * labelSide} y={y2 + uy * 6 + ux * 9 * labelSide + 4} fontSize={11.5} fontFamily={SERIF} fill={color} textAnchor={ux > 0.3 ? "start" : ux < -0.3 ? "end" : "middle"} paintOrder="stroke" stroke="#fff" strokeWidth={3}>
          {label}
        </text>
      )}
    </g>
  );
}

/**
 * 재생 고리 — active일 때만 rAF로 tick(dt초)을 부른다. 화면에서 빠지면(unmount) 멈춘다.
 * tick은 매번 새 함수여도 된다 (ref로 최신 것을 부른다).
 */
export function useLoop(active: boolean, tick: (dt: number) => void): void {
  const ref = useRef(tick);
  ref.current = tick;
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let last = performance.now();
    const go = (now: number) => {
      // 첫 프레임의 rAF 시각은 effect에서 잰 performance.now()보다 이를 수 있다 → 음수 dt 방지
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = Math.max(last, now);
      ref.current(dt);
      raf = requestAnimationFrame(go);
    };
    raf = requestAnimationFrame(go);
    return () => cancelAnimationFrame(raf);
  }, [active]);
}

/** 캔버스를 화면 배율에 맞춰 선명하게 (CSS 크기 w×h) */
export function fitCanvas(c: HTMLCanvasElement, w: number, h: number, extra = 1): CanvasRenderingContext2D | null {
  const k = Math.min(3, (window.devicePixelRatio || 1) * extra);
  const W = Math.max(1, Math.round(w * k));
  const H = Math.max(1, Math.round(h * k));
  if (c.width !== W || c.height !== H) {
    c.width = W;
    c.height = H;
  }
  const ctx = c.getContext("2d");
  ctx?.setTransform(k, 0, 0, k, 0, 0);
  return ctx;
}

/** 작은 정보 판 (그림 위 모서리) */
export function Panel({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ position: "absolute", background: "rgba(255,255,255,0.9)", border: `1px solid ${C.line}`, borderRadius: 8, padding: "5px 8px", fontSize: 11.5, lineHeight: 1.45, color: C.ink, pointerEvents: "none", fontVariantNumeric: "tabular-nums", ...style }}>
      {children}
    </div>
  );
}

/** 요소의 CSS 크기 (확대·축소 변환과 무관한 레이아웃 크기) */
export function useElementSize(ref: RefObject<HTMLElement | null>): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => setSize((s) => (Math.abs(s.w - el.clientWidth) < 1 && Math.abs(s.h - el.clientHeight) < 1 ? s : { w: el.clientWidth, h: el.clientHeight }));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/** 화면 좌표 → 요소 안 CSS 좌표 (캔버스가 확대돼 있어도 맞게) */
export function localPoint(el: Element, clientX: number, clientY: number, cssW: number): [number, number] {
  const r = el.getBoundingClientRect();
  const k = r.width > 0 && cssW > 0 ? r.width / cssW : 1;
  return [(clientX - r.left) / k, (clientY - r.top) / k];
}
