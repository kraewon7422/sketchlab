import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { Slider } from "../../../render/figureKit";
import { tr } from "../../../i18n";
import { Note } from "../../notes";
import { contour, eField, electricLines } from "../engines/b-em";
import { useDeleteKey } from "../ui";
import { bar, fitCanvas, INK, KE, local, mathText, NEG, ORANGE, POS, readout, sci, stage, uiText, useSize } from "../engines/b-kit";
import { Btn, Line, Presets, strokeLines, Toggle, type SubProps } from "./b-em-ui";

/**
 * 전기장 — 점전하를 놓고 끌면 전기력선·등전위선·벡터장·전위 색이 바로 바뀐다. 시험 전하 q₀로 E·V·F를 잰다.
 * 위치는 캔버스 가운데 기준 px (1 px = 1 mm), 전하량은 nC.
 */

export interface PQ {
  x: number;
  y: number;
  q: number;
}
export interface EState {
  charges: PQ[];
  lines: boolean;
  equi: boolean;
  vec: boolean;
  heat: boolean;
  probe: { x: number; y: number } | null;
  /** 마지막으로 고른 예시 (설명 글) — 없으면 쌍극자 */
  ex?: string;
}

/** 예시마다 무엇이 보이고 어떤 법칙인지 */
const EX_NOTE: Record<string, [string, string]> = {
  dipole: ["+에서 나온 선이 모두 −로 들어가요. 선이 촘촘할수록 전기장이 세고(E = Σkq/r²), 점선 등전위선은 전기력선과 늘 직각입니다.", "Every line leaving + ends on −. Denser lines mean a stronger field (E = Σkq/r²), and the dashed equipotentials always cross the lines at right angles."],
  like: ["같은 부호 두 전하: 선이 서로 밀려나 가운데에 E = 0인 점이 생기고, 모든 선이 멀리(무한대)로 나갑니다.", "Two like charges: the lines push each other apart, leaving a point with E = 0 in the middle, and every line runs off to infinity."],
  unequal: ["+4와 −1: 선의 수는 전하량에 비례(가우스 법칙)해서 −로는 ¼만 들어가고 나머지는 멀리 나가요.", "+4 and −1: the number of lines is proportional to charge (Gauss's law), so only a quarter end on −; the rest run off to infinity."],
  plates: ["평행판 사이는 선이 곧고 고르게 늘어서 E가 거의 일정해요(E = σ/ε₀). 판 끝에서는 장이 바깥으로 휩니다(가장자리 효과).", "Between the plates the lines are straight and evenly spaced, so E is nearly uniform (E = σ/ε₀); at the edges the field bulges out (fringing)."],
  quad: ["사중극자: 가운데는 E = 0이고, 멀어지면 쌍극자보다도 빨리(1/r⁴) 약해집니다.", "Quadrupole: E = 0 at the centre, and far away it fades even faster than a dipole (1/r⁴)."],
  one: ["점전하 하나: 선이 사방으로 고르게 퍼져 E = kq/r², 등전위선은 동심원(V = kq/r).", "A single charge: lines spread evenly in all directions, E = kq/r², and the equipotentials are circles (V = kq/r)."],
};
export const E_DEFAULT: EState = {
  charges: [
    { x: -90, y: 0, q: 2 },
    { x: 90, y: 0, q: -2 },
  ],
  lines: true,
  equi: true,
  vec: false,
  heat: true,
  probe: null,
};

const MM = 1e-3; // 1 px = 1 mm
const NC = 1e-9;
const Q0 = 1; // 시험 전하 nC
const E0 = 2e4; // 화살표 기준 세기 V/m
const LEVELS = [45, 90, 180, 360, 720, 1440, 2880]; // 등전위 V
const CELL = 5;

const rOf = (q: number) => 9 + 2.2 * Math.sqrt(Math.abs(q));

function preset(k: string): PQ[] {
  switch (k) {
    case "like":
      return [
        { x: -80, y: 0, q: 2 },
        { x: 80, y: 0, q: 2 },
      ];
    case "plates": {
      const out: PQ[] = [];
      for (let i = -4; i <= 4; i++) {
        out.push({ x: i * 24, y: -60, q: 1 });
        out.push({ x: i * 24, y: 60, q: -1 });
      }
      return out;
    }
    case "quad":
      return [
        { x: -70, y: -70, q: 2 },
        { x: 70, y: -70, q: -2 },
        { x: 70, y: 70, q: 2 },
        { x: -70, y: 70, q: -2 },
      ];
    case "one":
      return [{ x: 0, y: 0, q: 2 }];
    case "unequal":
      return [
        { x: -70, y: 0, q: 4 },
        { x: 70, y: 0, q: -1 },
      ];
    default:
      return E_DEFAULT.charges.map((c) => ({ ...c }));
  }
}

export default function Electric({ interactive, st, set }: SubProps<EState>): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const { w, h } = useSize(box);
  const [sel, setSel] = useState(-1);
  /** 끄는 중의 모습 (놓으면 저장) */
  const live = useRef<EState>(st);
  const drag = useRef<{ kind: "c" | "p"; i: number; dx: number; dy: number; moved: boolean } | null>(null);
  const raf = useRef(0);
  // 화면 밖 버퍼들 (크기 바뀔 때만 새로)
  const buf = useRef<{ gw: number; gh: number; g: Float32Array; seg: Float32Array; img: ImageData | null; off: HTMLCanvasElement | null; ch: Float64Array; e: Float64Array }>({ gw: 0, gh: 0, g: new Float32Array(0), seg: new Float32Array(0), img: null, off: null, ch: new Float64Array(0), e: new Float64Array(2) });
  const [probeRead, setProbeRead] = useState<{ E: number; V: number } | null>(null);

  const draw = useCallback(() => {
    const ctx = fitCanvas(cv.current, w, h);
    if (!ctx) return;
    const s = live.current;
    const cx = w / 2;
    const cy = h / 2;
    const B = buf.current;
    const n = s.charges.length;
    if (B.ch.length < 3 * n) B.ch = new Float64Array(3 * n + 12);
    // 계산은 SI (m, C)
    for (let i = 0; i < n; i++) {
      const c = s.charges[i]!;
      B.ch[3 * i] = (cx + c.x) * MM;
      B.ch[3 * i + 1] = (cy + c.y) * MM;
      B.ch[3 * i + 2] = c.q * NC;
    }
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);

    // 전위 격자
    const gw = Math.ceil(w / CELL) + 1;
    const gh = Math.ceil(h / CELL) + 1;
    if (B.gw !== gw || B.gh !== gh) {
      B.gw = gw;
      B.gh = gh;
      B.g = new Float32Array(gw * gh);
      B.seg = new Float32Array(gw * gh * 8);
      B.off = document.createElement("canvas");
      B.off.width = gw;
      B.off.height = gh;
      B.img = B.off.getContext("2d")?.createImageData(gw, gh) ?? null;
    }
    if (s.heat || s.equi) for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) B.g[j * gw + i] = eField(B.ch, n, i * CELL * MM, j * CELL * MM, B.e, 4 * MM);

    if (s.heat && B.img && B.off) {
      const d = B.img.data;
      for (let k = 0; k < gw * gh; k++) {
        const t = Math.tanh(B.g[k]! / 700);
        const p = t > 0;
        d[4 * k] = p ? 214 : 47;
        d[4 * k + 1] = p ? 69 : 109;
        d[4 * k + 2] = p ? 69 : 181;
        d[4 * k + 3] = Math.round(255 * 0.2 * Math.abs(t));
      }
      B.off.getContext("2d")?.putImageData(B.img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(B.off, 0, 0, gw, gh, 0, 0, gw * CELL, gh * CELL);
    }

    if (s.equi) {
      ctx.save();
      ctx.strokeStyle = "rgba(90,98,112,0.55)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      const both = s.charges.some((c) => c.q > 0) && s.charges.some((c) => c.q < 0);
      const lv = both ? [0, ...LEVELS, ...LEVELS.map((v) => -v)] : [...LEVELS, ...LEVELS.map((v) => -v)];
      for (const L of lv) {
        const m = contour(B.g, gw, gh, L, B.seg);
        for (let k = 0; k < m; k++) {
          ctx.moveTo(B.seg[4 * k]! * CELL, B.seg[4 * k + 1]! * CELL);
          ctx.lineTo(B.seg[4 * k + 2]! * CELL, B.seg[4 * k + 3]! * CELL);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    if (s.vec) {
      const sp = 34;
      ctx.lineWidth = 1.1;
      for (let y = sp / 2; y < h; y += sp)
        for (let x = sp / 2; x < w; x += sp) {
          eField(B.ch, n, x * MM, y * MM, B.e, 4 * MM);
          const E = Math.hypot(B.e[0]!, B.e[1]!);
          if (!(E > 0)) continue;
          const k = Math.min(1, Math.pow(E / E0, 0.35));
          const L = 5 + 12 * k;
          const ux = B.e[0]! / E;
          const uy = B.e[1]! / E;
          ctx.strokeStyle = ctx.fillStyle = `rgba(75,85,99,${0.3 + 0.6 * k})`;
          const x1 = x - (ux * L) / 2;
          const y1 = y - (uy * L) / 2;
          const x2 = x + (ux * L) / 2;
          const y2 = y + (uy * L) / 2;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(x2 - 4 * ux + 2.6 * uy, y2 - 4 * uy - 2.6 * ux);
          ctx.lineTo(x2 - 4 * ux - 2.6 * uy, y2 - 4 * uy + 2.6 * ux);
          ctx.fill();
        }
    }

    if (s.lines && n > 0) {
      // 모양만 필요하니 화면 px·nC 그대로
      const px = new Float64Array(3 * n);
      let rc = 12;
      for (let i = 0; i < n; i++) {
        const c = s.charges[i]!;
        px[3 * i] = cx + c.x;
        px[3 * i + 1] = cy + c.y;
        px[3 * i + 2] = c.q;
        rc = Math.min(rc, rOf(c.q));
      }
      strokeLines(ctx, electricLines(px, n, 6, rc, [0, 0, w, h], 2.5), w, h, "rgba(26,26,26,0.82)", 1.2, 90);
    }

    // 전하
    s.charges.forEach((c, i) => {
      const x = cx + c.x;
      const y = cy + c.y;
      const r = rOf(c.q);
      const col = c.q > 0 ? POS : c.q < 0 ? NEG : "#9CA3AF";
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.18)";
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 1.5;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fill();
      ctx.restore();
      const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, 0, x - r * 0.4, y - r * 0.45, r * 0.9);
      g.addColorStop(0, "rgba(255,255,255,0.45)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - r * 0.45, y);
      ctx.lineTo(x + r * 0.45, y);
      if (c.q > 0) {
        ctx.moveTo(x, y - r * 0.45);
        ctx.lineTo(x, y + r * 0.45);
      }
      ctx.stroke();
      if (i === sel) {
        ctx.strokeStyle = "#2563EB";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(x, y, r + 5, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });

    // 시험 전하
    if (s.probe) {
      const x = cx + s.probe.x;
      const y = cy + s.probe.y;
      const V = eField(B.ch, n, x * MM, y * MM, B.e, 4 * MM);
      const E = Math.hypot(B.e[0]!, B.e[1]!);
      if (E > 0) {
        const L = 14 + 50 * Math.min(1, Math.pow(E / E0, 0.35));
        ctx.strokeStyle = ctx.fillStyle = ORANGE;
        ctx.lineWidth = 2.2;
        const x2 = x + (B.e[0]! / E) * L;
        const y2 = y + (B.e[1]! / E) * L;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        const a = Math.atan2(y2 - y, x2 - x);
        ctx.beginPath();
        ctx.moveTo(x2 + 2 * Math.cos(a), y2 + 2 * Math.sin(a));
        ctx.lineTo(x2 - 8 * Math.cos(a - 0.4), y2 - 8 * Math.sin(a - 0.4));
        ctx.lineTo(x2 - 8 * Math.cos(a + 0.4), y2 - 8 * Math.sin(a + 0.4));
        ctx.fill();
        mathText(ctx, "F", x2 + 10 * Math.cos(a), y2 + 10 * Math.sin(a), 15, ORANGE, "center");
      }
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = ORANGE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
      mathText(ctx, "q₀", x + 10, y + 13, 13, INK);
      if (!probeRead || Math.abs(probeRead.E - E) > 1e-6 * E || probeRead.V !== V) setProbeRead({ E, V });
    }

    // 축척 (5 cm)
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(w - 66, h - 14);
    ctx.lineTo(w - 16, h - 14);
    ctx.moveTo(w - 66, h - 18);
    ctx.lineTo(w - 66, h - 10);
    ctx.moveTo(w - 16, h - 18);
    ctx.lineTo(w - 16, h - 10);
    ctx.stroke();
    uiText(ctx, "5 cm", w - 41, h - 25, 11, INK, "center");
  }, [w, h, sel, probeRead]);

  // 상태가 바뀌면 (끄는 중이 아닐 때) 그대로 그린다
  useEffect(() => {
    if (!drag.current) live.current = st;
    draw();
  }, [st, draw]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const redraw = () => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(draw);
  };

  const hitCharge = (x: number, y: number) => {
    const s = live.current;
    for (let i = s.charges.length - 1; i >= 0; i--) {
      const c = s.charges[i]!;
      if (Math.hypot(x - c.x, y - c.y) < rOf(c.q) + 6) return i;
    }
    return -1;
  };
  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const p = local(e);
    const x = p.x - w / 2;
    const y = p.y - h / 2;
    const s = live.current;
    if (s.probe && Math.hypot(x - s.probe.x, y - s.probe.y) < 14) {
      drag.current = { kind: "p", i: 0, dx: s.probe.x - x, dy: s.probe.y - y, moved: false };
    } else {
      const i = hitCharge(x, y);
      setSel(i);
      if (i < 0) return;
      const c = s.charges[i]!;
      drag.current = { kind: "c", i, dx: c.x - x, dy: c.y - y, moved: false };
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = local(e);
    const x = Math.max(-w / 2 + 8, Math.min(w / 2 - 8, p.x - w / 2 + d.dx));
    const y = Math.max(-h / 2 + 8, Math.min(h / 2 - 8, p.y - h / 2 + d.dy));
    d.moved = true;
    const s = live.current;
    live.current = d.kind === "p" ? { ...s, probe: { x, y } } : { ...s, charges: s.charges.map((c, i) => (i === d.i ? { ...c, x, y } : c)) };
    redraw();
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    const s = live.current;
    if (d.kind === "p") set({ probe: s.probe }, tr("시험 전하 옮기기", "Move test charge"));
    else set({ charges: s.charges }, tr("전하 옮기기", "Move charge"));
  };

  const add = (q: number) => {
    const cs = st.charges;
    let best = { x: 0, y: 0 };
    search: for (let r = 0; r < Math.max(w, h); r += 30)
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * 2 * Math.PI + r * 0.01;
        const x = Math.round(r * Math.cos(a));
        const y = Math.round(r * Math.sin(a) * 0.7);
        if (Math.abs(x) > w / 2 - 24 || Math.abs(y) > h / 2 - 24) continue;
        if (cs.every((c) => Math.hypot(c.x - x, c.y - y) > 60)) {
          best = { x, y };
          break search;
        }
      }
    set({ charges: [...cs, { ...best, q }] }, q > 0 ? tr("양전하 추가", "Add positive charge") : tr("음전하 추가", "Add negative charge"));
    setSel(cs.length);
  };
  const remove = () => {
    if (sel < 0) return;
    set({ charges: st.charges.filter((_, i) => i !== sel) }, tr("전하 지우기", "Delete charge"));
    setSel(-1);
  };
  // Delete / Backspace: 고른 전하 지우기 (상자 자체는 그대로)
  useDeleteKey(box, () => interactive && sel >= 0 && sel < st.charges.length, remove);
  const selQ = sel >= 0 ? st.charges[sel] : undefined;
  const qText = (q: number) => `${q > 0 ? "+" : q < 0 ? "−" : ""}${Math.abs(q).toFixed(1)} nC`;

  return (
    <>
      <div ref={box} style={stage}>
        <canvas
          ref={cv}
          aria-label={tr("전기장 그림 — 전하를 끌어 옮길 수 있어요", "Electric field view — drag the charges")}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none", pointerEvents: interactive ? "auto" : "none", cursor: interactive ? "pointer" : undefined }}
        />
        <div style={readout}>
          {st.probe && probeRead ? (
            <>
              <Line>E = {sci(probeRead.E)} V/m</Line>
              <Line>V = {sci(probeRead.V)} V</Line>
              <Line>F = q₀E = {sci(probeRead.E * Q0 * 1e-9)} N</Line>
              <Line note>q₀ = +{Q0} nC · E = Σ kq/r²</Line>
            </>
          ) : selQ ? (
            <>
              <Line>q = {qText(selQ.q)}</Line>
              <Line dim>
                k = {sci(KE, 3)} N·m²/C²
              </Line>
            </>
          ) : (
            <Line note>{tr("전하를 끌어 옮기기", "Drag a charge")}</Line>
          )}
        </div>
      </div>
      <div style={bar}>
        <Btn onClick={() => add(1)} disabled={!interactive}>
          <b style={{ color: POS }}>+</b> {tr("양전하", "Positive")}
        </Btn>
        <Btn onClick={() => add(-1)} disabled={!interactive}>
          <b style={{ color: NEG }}>−</b> {tr("음전하", "Negative")}
        </Btn>
        <Toggle on={!!st.probe} onClick={() => set({ probe: st.probe ? null : { x: 0, y: -Math.min(110, h / 2 - 30) } }, tr("시험 전하", "Test charge"))}>
          {tr("시험 전하 q₀", "Test charge q₀")}
        </Toggle>
        <Btn onClick={remove} disabled={sel < 0}>
          {tr("지우기", "Delete")}
        </Btn>
        <Presets
          label={tr("예시", "Examples")}
          items={[
            ["dipole", tr("쌍극자", "Dipole")],
            ["like", tr("같은 부호 두 전하", "Two like charges")],
            ["unequal", tr("크기가 다른 두 전하", "Unequal charges")],
            ["plates", tr("평행판 축전기", "Parallel plates")],
            ["quad", tr("사중극자", "Quadrupole")],
            ["one", tr("점전하 하나", "Single charge")],
          ]}
          onPick={(k) => {
            setSel(-1);
            set({ charges: preset(k), ex: k }, tr("예시 고르기", "Load example"));
          }}
        />
      </div>
      <div style={bar}>
        <Toggle on={st.lines} onClick={() => set({ lines: !st.lines }, tr("전기력선", "Field lines"))}>
          {tr("전기력선", "Field lines")}
        </Toggle>
        <Toggle on={st.equi} onClick={() => set({ equi: !st.equi }, tr("등전위선", "Equipotentials"))}>
          {tr("등전위선", "Equipotentials")}
        </Toggle>
        <Toggle on={st.vec} onClick={() => set({ vec: !st.vec }, tr("벡터장", "Vector field"))}>
          {tr("벡터장", "Vectors")}
        </Toggle>
        <Toggle on={st.heat} onClick={() => set({ heat: !st.heat }, tr("전위 색", "Potential map"))}>
          {tr("전위 색", "Potential map")}
        </Toggle>
      </div>
      <div style={{ minHeight: 28, display: "flex", alignItems: "center" }}>
        {selQ ? (
          <Slider
            label="q"
            name={tr("전하량", "Charge")}
            value={selQ.q}
            min={-5}
            max={5}
            step={0.5}
            show={qText(selQ.q)}
            onSlide={(v, done) => set({ charges: st.charges.map((c, i) => (i === sel ? { ...c, q: v } : c)) }, done ? tr("전하량", "Charge") : undefined)}
          />
        ) : (
          <Note style={{ margin: 0 }}>
            {tr(...(EX_NOTE[st.ex ?? "dipole"] ?? EX_NOTE.dipole!))} {tr("전하를 누르면 크기 바꾸기 · Delete 키로 지우기.", "Tap a charge to resize it · Delete key removes it.")}
          </Note>
        )}
      </div>
    </>
  );
}
