import { useEffect, useMemo, useRef, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { Note, useNotes } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { ACCENT, arrow, bar, fitCanvas, fix, INK, local, mathText, MUTED, ORANGE, readout, rgbCss, sliders, uiText, wavelengthRGB } from "../engines/b-kit";
import { brewster, filmColor, malusChain, thinFilmR } from "../engines/b-optics";
import { chip, controls, Stage, useStage, type SubProps } from "./b-quantum-kit";

/**
 * 파동 광학 두 가지 — 얇은 막 간섭(비누막·기름막·반사 방지 코팅)과 편광(말뤼스 법칙).
 */

// ───────────────────────────────────────── 얇은 막

export interface FilmP {
  kind: "soap" | "oil" | "coat";
  /** 막 두께 (nm) · 입사각 (도) */
  t: number;
  ang: number;
}
export const FILM0: FilmP = { kind: "soap", t: 380, ang: 0 };

const FILMS = {
  soap: { nf: 1.33, ns: 1.0, ko: "비누막 (공기 속)", en: "Soap film in air", top: "공기", bot: "공기", topEn: "air", botEn: "air" },
  oil: { nf: 1.47, ns: 1.33, ko: "물 위 기름막", en: "Oil on water", top: "공기", bot: "물", topEn: "air", botEn: "water" },
  coat: { nf: 1.38, ns: 1.52, ko: "렌즈 반사 방지 막", en: "Lens anti-reflection coating", top: "공기", bot: "유리", topEn: "air", botEn: "glass" },
} as const;
const T_MAX = 1200;

export function ThinFilm({ p, set, interactive }: SubProps<FilmP>): ReactElement {
  const notes = useNotes();
  const s = useStage();
  const F = FILMS[p.kind] ?? FILMS.soap;
  const th = (p.ang * Math.PI) / 180;
  // 두께 0~T_MAX 띠의 색 (값이 바뀔 때만)
  const strip = useMemo(() => {
    const n = 240;
    const raw: [number, number, number][] = [];
    let mx = 1e-6;
    for (let i = 0; i < n; i++) {
      const c = filmColor(((i + 0.5) / n) * T_MAX, F.nf, F.ns, th);
      raw.push(c);
      mx = Math.max(mx, c[0], c[1], c[2]);
    }
    // 가장 밝은 값 = 255로 펴고 감마 0.8 (색은 그대로, 밝기만 보기 좋게)
    return raw.map((c) => rgbCss([0, 1, 2].map((k) => Math.round(255 * Math.pow(c[k]! / mx, 0.8))) as [number, number, number]));
  }, [F.nf, F.ns, th]);
  const flips = (F.nf > 1 ? 1 : 0) + (F.ns > F.nf ? 1 : 0);
  const sinf = Math.sin(th) / F.nf;
  const cosf = Math.sqrt(1 - sinf * sinf);
  const opd = 2 * F.nf * p.t * cosf;

  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const L = 14;
    const R = w - 14;
    // 1) 두께 띠
    const sy = Math.min(h * 0.25, w < 520 ? 104 : 80);
    const sh = 30;
    const bw = (R - L) / strip.length;
    strip.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(L + i * bw, sy, bw + 0.6, sh);
    });
    const mx = L + (p.t / T_MAX) * (R - L);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx, sy - 6);
    ctx.lineTo(mx, sy + sh + 6);
    ctx.stroke();
    uiText(ctx, "0", L, sy + sh + 11, 9.5, MUTED, "left");
    uiText(ctx, `${T_MAX} nm`, R, sy + sh + 11, 9.5, MUTED, "right");
    uiText(ctx, tr("막 두께 →", "film thickness →"), (L + R) / 2, sy + sh + 11, 9.5, MUTED, "center");
    // 2) 아래: (넓으면) 단면 그림 + R(λ) 그래프
    const gy = sy + sh + 26;
    const gh = h - gy - 8;
    if (gh < 60) return;
    const wide = w > 520;
    let gx = L;
    if (wide) {
      const dw = Math.min(250, w * 0.36);
      const mid = gy + gh * 0.5;
      const ft = Math.max(26, Math.min(60, gh * 0.25));
      ctx.fillStyle = "rgba(147,197,253,0.35)";
      ctx.fillRect(L, mid, dw, ft);
      ctx.fillStyle = F.ns > 1.01 ? "rgba(203,213,225,0.45)" : "rgba(0,0,0,0)";
      ctx.fillRect(L, mid + ft, dw, gh * 0.5 - ft);
      ctx.strokeStyle = "#64748B";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(L, mid);
      ctx.lineTo(L + dw, mid);
      ctx.moveTo(L, mid + ft);
      ctx.lineTo(L + dw, mid + ft);
      ctx.stroke();
      uiText(ctx, `${tr(F.top, F.topEn)} n=1`, L + 2, mid - 10, 10, MUTED);
      uiText(ctx, `${tr("막", "film")} n=${F.nf}`, L + 2, mid + ft / 2, 10, INK);
      uiText(ctx, `${tr(F.bot, F.botEn)} n=${F.ns}`, L + 2, mid + ft + 12, 10, MUTED);
      // 광선: 들어옴 → 위 면 반사 (1) · 아래 면 반사 (2)
      const a = Math.max(0.12, th);
      const af = Math.asin(Math.sin(a) / F.nf);
      const x1 = L + dw * 0.42;
      const rise = Math.min(gh * 0.45, 70);
      const run = rise * Math.tan(a);
      const x2 = x1 + 2 * ft * Math.tan(af);
      ctx.strokeStyle = INK;
      ctx.fillStyle = INK;
      ctx.lineWidth = 1.5;
      arrow(ctx, x1 - run, mid - rise, x1, mid, 6);
      ctx.strokeStyle = ACCENT;
      ctx.fillStyle = ACCENT;
      arrow(ctx, x1, mid, x1 + run, mid - rise, 6);
      ctx.beginPath();
      ctx.moveTo(x1, mid);
      ctx.lineTo((x1 + x2) / 2, mid + ft);
      ctx.lineTo(x2, mid);
      ctx.stroke();
      ctx.strokeStyle = ORANGE;
      ctx.fillStyle = ORANGE;
      arrow(ctx, x2, mid, x2 + run, mid - rise, 6);
      mathText(ctx, "1", x1 + run + 4, mid - rise + 4, 12, ACCENT);
      mathText(ctx, "2", x2 + run + 4, mid - rise + 4, 12, ORANGE);
      mathText(ctx, "t", L + dw - 10, mid + ft / 2, 13, INK);
      gx = L + dw + 18;
    }
    // R(λ)
    const px = gx + 30;
    const pw = R - px - 4;
    const py = gy + 6;
    const ph = gh - 30;
    let rmax = 0.02;
    const Rs: number[] = [];
    for (let nm = 380; nm <= 720; nm += 2) {
      const r = thinFilmR(nm, p.t, F.nf, F.ns, 1, th);
      Rs.push(r);
      rmax = Math.max(rmax, r);
    }
    rmax = Math.ceil(rmax * 50) / 50;
    const X = (nm: number) => px + ((nm - 380) / 340) * pw;
    const Y = (r: number) => py + ph - (r / rmax) * ph;
    const c: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < Rs.length - 1; i++) {
      const nm = 380 + i * 2;
      ctx.fillStyle = rgbCss(wavelengthRGB(nm, c), 0.45);
      ctx.fillRect(X(nm), Y(Rs[i]!), X(nm + 2) - X(nm) + 0.5, py + ph - Y(Rs[i]!));
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px, py + ph);
    ctx.lineTo(px + pw, py + ph);
    ctx.stroke();
    ctx.beginPath();
    Rs.forEach((r, i) => (i ? ctx.lineTo(X(380 + i * 2), Y(r)) : ctx.moveTo(X(380), Y(r))));
    ctx.lineWidth = 1.6;
    ctx.stroke();
    for (const nm of [400, 500, 600, 700]) uiText(ctx, String(nm), X(nm), py + ph + 10, 9.5, MUTED, "center");
    uiText(ctx, "λ (nm)", px + pw, py + ph + 21, 9.5, MUTED, "right");
    uiText(ctx, `${fix(rmax * 100, 0)}%`, px - 4, py + 4, 9.5, MUTED, "right");
    uiText(ctx, "0", px - 4, py + ph, 9.5, MUTED, "right");
    mathText(ctx, "R", px + 6, py + 4, 13, INK);
  };
  useEffect(draw);

  const mid = flips === 1 ? "(m + ½)λ" : "mλ";
  return (
    <>
      <Stage s={s}>
        <div style={readout}>
          <div>
            2n<sub>f</sub>t cos θ<sub>f</sub> = {fix(opd, 0)} nm
          </div>
          <div>
            {tr("밝음", "bright")}: 2n<sub>f</sub>t cos θ<sub>f</sub> = {mid} · R(550) = {fix(thinFilmR(550, p.t, F.nf, F.ns, 1, th) * 100, 1)}%
          </div>
          {notes && <div style={{ color: MUTED, fontSize: 11.5 }}>{flips === 1 ? tr("반사 한 번만 반 파장 뒤집힘", "Only one reflection flips by half a wave") : tr("두 반사 모두 뒤집힘 → 서로 상쇄", "Both reflections flip → they cancel out")}</div>}
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          {(Object.keys(FILMS) as FilmP["kind"][]).map((k) => (
            <button key={k} type="button" style={chip(p.kind === k)} disabled={!interactive} onClick={() => set({ kind: k, t: k === "coat" ? 100 : p.t }, true, tr(FILMS[k].ko, FILMS[k].en))}>
              {tr(FILMS[k].ko, FILMS[k].en)}
            </button>
          ))}
        </div>
        <Note style={{ margin: 0 }}>{p.kind === "coat" ? tr("두께 = λ/4n 이면 두 반사파가 상쇄 → 렌즈가 덜 번쩍여요", "At thickness λ/4n the two reflections cancel → less glare on lenses") : tr("위·아래 면에서 반사된 두 빛이 간섭 → 두께마다 색이 달라요", "Light reflected from the top and bottom surfaces interferes → each thickness has its own colour")}</Note>
        {interactive && (
          <div style={sliders(2)}>
            <Slider label="t" name={tr("막 두께", "Film thickness")} value={p.t} min={0} max={T_MAX} step={5} show={`${p.t} nm`} onSlide={(v, d) => set({ t: v }, d, tr("막 두께", "Film thickness"))} />
            <Slider label="θ" name={tr("보는 각도", "Viewing angle")} value={p.ang} min={0} max={70} step={1} show={`${p.ang}°`} onSlide={(v, d) => set({ ang: v }, d, tr("보는 각도", "Viewing angle"))} />
          </div>
        )}
      </div>
    </>
  );
}

// ───────────────────────────────────────── 편광

export interface PolP {
  /** 편광판 각도 (도) */
  a1: number;
  a2: number;
  a3: number;
  /** 가운데 판 넣기 */
  three: boolean;
}
export const POL0: PolP = { a1: 0, a2: 90, a3: 45, three: false };

export function Polarizers({ p, set, interactive }: SubProps<PolP>): ReactElement {
  const notes = useNotes();
  const s = useStage();
  // 순서: 첫 판, (가운데), 마지막
  const angles = p.three ? [p.a1, p.a3, p.a2] : [p.a1, p.a2];
  const keys: ("a1" | "a2" | "a3")[] = p.three ? ["a1", "a3", "a2"] : ["a1", "a2"];
  const after = angles.map((_, i) => malusChain(angles.slice(0, i + 1)));
  const live = useRef<{ k: "a1" | "a2" | "a3"; v: number } | null>(null);

  const layout = () => {
    const { w, h } = s;
    const cy = h * 0.42;
    const r = Math.max(26, Math.min(h * 0.24, w / (angles.length * 3.4), 70));
    const xs = angles.map((_, i) => w * 0.16 + ((i + 1) * (w * 0.7)) / (angles.length + 1));
    return { w, h, cy, r, xs };
  };

  const draw = () => {
    const ctx = fitCanvas(s.cv.current, s.w, s.h);
    if (!ctx) return;
    const { w, h, cy, r, xs } = layout();
    ctx.clearRect(0, 0, w, h);
    // 빛줄기
    ctx.fillStyle = "rgba(250,204,21,0.18)";
    ctx.fillRect(10, cy - r * 0.35, w - 20, r * 0.7);
    // 편광 안 된 빛: 여러 방향 화살
    const x0 = w * 0.08;
    ctx.strokeStyle = "#CA8A04";
    ctx.fillStyle = "#CA8A04";
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 4;
      const l = r * 0.5;
      arrow(ctx, x0, cy, x0 + l * Math.cos(a), cy - l * Math.sin(a), 5);
      arrow(ctx, x0, cy, x0 - l * Math.cos(a), cy + l * Math.sin(a), 5);
    }
    uiText(ctx, tr("편광 안 된 빛", "unpolarized"), x0, cy + r + 16, 10.5, MUTED, "center");
    // 판들
    angles.forEach((deg, i) => {
      const x = xs[i]!;
      const a = (deg * Math.PI) / 180;
      ctx.fillStyle = "rgba(100,116,139,0.18)";
      ctx.strokeStyle = "#475569";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(x, cy, r * 0.42, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 투과축 (원근으로 납작하게: x 성분 × 0.42)
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x - 0.42 * r * 0.9 * Math.cos(a), cy + r * 0.9 * Math.sin(a));
      ctx.lineTo(x + 0.42 * r * 0.9 * Math.cos(a), cy - r * 0.9 * Math.sin(a));
      ctx.stroke();
      ctx.fillStyle = ACCENT;
      ctx.beginPath();
      ctx.arc(x + 0.42 * r * 0.9 * Math.cos(a), cy - r * 0.9 * Math.sin(a), 5, 0, Math.PI * 2);
      ctx.fill();
      mathText(ctx, `${Math.round(deg)}°`, x, cy - r - 12, 12.5, INK, "center", false);
      // 지난 뒤의 E 진동 (길이 ∝ √I)
      const nx = i + 1 < xs.length ? (x + xs[i + 1]!) / 2 : Math.min(w - 40, x + (w - x) * 0.45);
      const I = after[i]!;
      const l = r * 0.8 * Math.sqrt(I / 0.5);
      if (l > 1) {
        ctx.strokeStyle = ORANGE;
        ctx.fillStyle = ORANGE;
        ctx.lineWidth = 1.8;
        arrow(ctx, nx, cy, nx + 0.42 * l * Math.cos(a), cy - l * Math.sin(a), 5);
        arrow(ctx, nx, cy, nx - 0.42 * l * Math.cos(a), cy + l * Math.sin(a), 5);
      }
      uiText(ctx, `${fix(I * 100, 1)}%`, nx, cy + r + 16, 11, ORANGE, "center");
    });
    // 화면 (밝기)
    const last = after[after.length - 1]!;
    const sx = w - 22;
    ctx.fillStyle = `rgba(250,204,21,${Math.min(1, last * 2)})`;
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1;
    ctx.fillRect(sx - 6, cy - r, 12, 2 * r);
    ctx.strokeRect(sx - 6, cy - r, 12, 2 * r);
    // I(θ) 그래프 — 두 판 사이 각
    const gy = cy + r + 32;
    const gh = h - gy - 18;
    if (gh > 40) {
      const gx = Math.max(40, w * 0.2);
      const gw = w - gx - 30;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx, gy + gh);
      ctx.lineTo(gx + gw, gy + gh);
      ctx.stroke();
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let d = 0; d <= 180; d += 2) {
        const x = gx + (d / 180) * gw;
        const y = gy + gh - Math.cos((d * Math.PI) / 180) ** 2 * gh;
        if (d) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
      const dd = ((((p.a2 - p.a1) % 180) + 180) % 180) as number;
      if (!p.three) {
        ctx.fillStyle = ORANGE;
        ctx.beginPath();
        ctx.arc(gx + (dd / 180) * gw, gy + gh - Math.cos((dd * Math.PI) / 180) ** 2 * gh, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const d of [0, 90, 180]) uiText(ctx, `${d}°`, gx + (d / 180) * gw, gy + gh + 10, 9.5, MUTED, "center");
      mathText(ctx, "I/I₁ = cos²θ", gx + 6, gy + 6, 12, INK);
    }
  };
  useEffect(draw);

  // 판의 파란 점을 끌어 돌리기
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const q = local(e);
    const { cy, r, xs } = layout();
    let best = -1;
    let bd = 1e9;
    xs.forEach((x, i) => {
      const d = Math.abs(q.x - x) + (Math.abs(q.y - cy) > r * 1.1 ? 1e9 : 0);
      if (d < bd && d < r) {
        bd = d;
        best = i;
      }
    });
    if (best < 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    live.current = { k: keys[best]!, v: angles[best]! };
    turn(e, best);
  };
  const turn = (e: RPointerEvent<HTMLCanvasElement>, i: number) => {
    const q = local(e);
    const { cy, xs } = layout();
    // 납작한 원 → 각도 되돌리기
    let a = (Math.atan2(cy - q.y, (q.x - xs[i]!) / 0.42) * 180) / Math.PI;
    a = Math.round(((a % 180) + 180) % 180);
    live.current = { k: keys[i]!, v: a };
    set({ [keys[i]!]: a } as Partial<PolP>, false, tr("편광판 돌리기", "Turn polarizer"));
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    const L = live.current;
    if (!L) return;
    turn(e, keys.indexOf(L.k));
  };
  const onUp = () => {
    const L = live.current;
    live.current = null;
    if (L) set({ [L.k]: L.v } as Partial<PolP>, true, tr("편광판 돌리기", "Turn polarizer"));
  };

  const d12 = p.a2 - p.a1;
  const total = after[after.length - 1]!;
  return (
    <>
      <Stage s={s} interactive={interactive} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
        <div style={readout}>
          <div>{p.three ? <>I = ½I₀ cos²(θ₃−θ₁) cos²(θ₂−θ₃)</> : <>I = ½I₀ cos²(θ₂−θ₁) · θ₂−θ₁ = {Math.round(d12)}°</>}</div>
          <div>
            I/I₀ = {fix(total, 3)}
          </div>
          {notes && <div style={{ color: MUTED, fontSize: 11.5 }}>{tr("브루스터 각 (공기→유리)", "Brewster angle (air→glass)")}: tan θ_B = n → {fix((brewster(1, 1.5) * 180) / Math.PI, 1)}°</div>}
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <button type="button" style={chip(!p.three)} disabled={!interactive} onClick={() => set({ three: false }, true, tr("편광판 둘", "Two polarizers"))}>
            {tr("편광판 둘", "Two polarizers")}
          </button>
          <button type="button" style={chip(p.three)} disabled={!interactive} onClick={() => set({ three: true }, true, tr("가운데 판 넣기", "Insert middle polarizer"))}>
            {tr("가운데 판 넣기", "Insert a middle one")}
          </button>
        </div>
        <Note style={{ margin: 0 }}>{p.three ? tr("0°·90°로 막힌 빛 사이에 45° 판을 넣으면 오히려 ⅛이 지나가요", "Put a 45° sheet between crossed 0° and 90° sheets and ⅛ of the light gets through") : tr("판의 파란 점을 끌어 돌려요 · 90° 엇갈리면 빛이 막혀요", "Drag a sheet's blue dot to turn it · crossed at 90° blocks the light")}</Note>
        {interactive && (
          <div style={sliders(p.three ? 3 : 2)}>
            <Slider label="θ₁" name={tr("첫 편광판", "First polarizer")} value={p.a1} min={0} max={180} step={1} show={`${Math.round(p.a1)}°`} onSlide={(v, d) => set({ a1: v }, d, tr("편광판 각도", "Polarizer angle"))} />
            {p.three && <Slider label="θ₃" name={tr("가운데 편광판", "Middle polarizer")} value={p.a3} min={0} max={180} step={1} show={`${Math.round(p.a3)}°`} onSlide={(v, d) => set({ a3: v }, d, tr("편광판 각도", "Polarizer angle"))} />}
            <Slider label="θ₂" name={tr("마지막 편광판", "Last polarizer")} value={p.a2} min={0} max={180} step={1} show={`${Math.round(p.a2)}°`} onSlide={(v, d) => set({ a2: v }, d, tr("편광판 각도", "Polarizer angle"))} />
          </div>
        )}
      </div>
    </>
  );
}
