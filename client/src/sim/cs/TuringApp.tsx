import { Pause, Play, Plus, RotateCcw, StepForward, Minus } from "lucide-react";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { Slider } from "../../render/figureKit";
import { Note } from "../notes";
import { bare, btn, Controls, grouped, LINE, MONO, Num, onBtn, ORANGE, Readout, SliderBox, useAutoHeight, useUnmount } from "../theorem/kit";
import { readState, type SimAppProps } from "../types";
import { parseStandard, Runner, TM_PRESETS, toStandard, type Machine, type Move, type Rule } from "./turing";

/**
 * 튜링 기계 · 바쁜 비버 상자.
 *   전이표(상태 × 기호 → 쓸 기호·움직임·다음 상태)를 직접 고치고, 테이프(양쪽으로 끝없이 늘어난다)와 머리를 본다.
 *   한 걸음 / 재생 / 멈춤 / 처음으로 · 속도는 초당 1걸음 ~ 5천만 걸음 (BB(5)도 몇 초 만에 끝까지).
 *   아래 시공간 그림: 가로 = 테이프, 세로 = 시간 (긴 실행은 걸음·칸을 줄여 담는다).
 *   기록(Undo 1단계)은 멈출 때·표를 고칠 때만 — 걸음 수(at)를 남기고, 다시 열면 그 걸음까지 다시 돌린다.
 * 모양은 그림 객체와 같게: 카드 없음 · 테이프와 시공간 그림 먼저 · 아래 가운데 알약 단추. 전이표는 [표 고치기]로 펼친다.
 */

interface TState {
  key: string;
  m: Machine;
  input: number[];
  /** 지금 걸음 수 */
  at: number;
  /** 속도: 초당 10^sp 걸음 */
  sp: number;
}

const presetFor = (key: string | undefined) => TM_PRESETS.find((p) => p.key === key) ?? (key === "bb" ? TM_PRESETS.find((p) => p.key === "bb4") : undefined) ?? TM_PRESETS[0]!;

function initial(preset: string | undefined): TState {
  const p = presetFor(preset);
  return { key: p.key, m: structuredClone(p.machine), input: [...p.input], at: 0, sp: p.key === "bb5" ? 7.7 : p.key.startsWith("bb") ? 1 : 0.6 };
}

// ── 시공간 그림: 줄마다 테이프 일부를 복사해 둔다 (넘치면 반으로 솎고 간격을 두 배로)
const CAP = 220;
interface Row4 {
  lo: number;
  cells: Int8Array;
  head: number;
}
class Diagram {
  rows: Row4[] = [];
  every = 1;
  next = 0;
  reset() {
    this.rows = [];
    this.every = 1;
    this.next = 0;
  }
  take(r: Runner) {
    const a = r.origin + r.lo;
    const b = r.origin + r.hi;
    this.rows.push({ lo: r.lo, cells: r.tape.slice(a, b + 1), head: r.head });
    if (this.rows.length > CAP) {
      this.rows = this.rows.filter((_, i) => i % 2 === 0);
      this.every *= 2;
    }
    this.next = r.steps + this.every;
  }
}

/** 기계를 n걸음 돌리며 그림 줄도 남긴다 (시간 예산 ms 안에서) */
function advance(r: Runner, d: Diagram, n: number, budgetMs: number): number {
  const t0 = performance.now();
  let done = 0;
  while (done < n && !r.halted) {
    if (r.steps >= d.next) d.take(r);
    const k = Math.min(n - done, Math.max(1, d.next - r.steps), 1 << 18);
    done += r.run(k);
    if (performance.now() - t0 > budgetMs) break;
  }
  if (r.halted && (d.rows.length === 0 || d.rows[d.rows.length - 1]!.head !== r.head || r.steps < d.next)) d.take(r);
  return done;
}

const CELL = 30;
const DIAG_H = 150;

export default function TuringApp({ data, width, interactive, commit, setHeight }: SimAppProps): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  useAutoHeight(rootRef, setHeight);
  const W = Math.max(320, Math.round(width));
  const [st, setSt] = useState<TState>(() => readState(data, initial(data.preset)));
  const stRef = useRef(st);
  stRef.current = st;
  const savedJson = useRef(data.state ?? "");
  const runner = useRef<Runner | null>(null);
  const diagram = useRef(new Diagram());
  const [, setTick] = useState(0);
  const [playing, setPlaying] = useState(false);
  const playRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  /** 처음부터 at 걸음까지 다시 */
  const rebuild = (s: TState) => {
    const r = new Runner(s.m, s.input);
    diagram.current.reset();
    // 그림 간격을 미리 정해 두면(전체 걸음 / CAP) 솎기가 적다
    const p = TM_PRESETS.find((x) => x.key === s.key);
    const total = p?.bb && toStandard(p.machine) === toStandard(s.m) ? p.bb.steps : 0;
    if (total > CAP) diagram.current.every = 2 ** Math.ceil(Math.log2(total / CAP));
    if (s.at > 0) advance(r, diagram.current, s.at, 4000);
    runner.current = r;
  };
  if (!runner.current) rebuild(st);

  // 바깥(Undo 등)에서 상태가 바뀌면 다시 만든다
  useEffect(() => {
    const s = data.state ?? "";
    // 첫 변경을 되돌리면 state가 비게 된다 — 그때도 처음 예시로 돌아가야 한다
    if (s !== savedJson.current) {
      savedJson.current = s;
      const next = readState(data, initial(data.preset));
      playRef.current = false;
      setPlaying(false);
      rebuild(next);
      setSt(next);
    }
  }, [data]);

  const save = (next: TState, label: string) => {
    const json = JSON.stringify(next);
    if (json === savedJson.current) return;
    savedJson.current = json;
    commit({ state: json }, label);
  };
  const stop = () => {
    if (!playRef.current) return;
    playRef.current = false;
    setPlaying(false);
    const r = runner.current;
    const next = { ...stRef.current, at: r ? r.steps : 0 };
    setSt(next);
    save(next, tr("튜링 기계 실행", "Turing machine run"));
  };
  useUnmount(stop);

  // ── 재생 고리
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let lastUi = 0;
    const loop = (now: number) => {
      const r = runner.current;
      if (!r || !playRef.current) return;
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
      last = now;
      acc += 10 ** stRef.current.sp * dt;
      const n = Math.floor(acc);
      if (n > 0) {
        const did = advance(r, diagram.current, n, 14);
        acc = did < n ? 0 : acc - n; // 시간이 모자라면 밀린 걸음은 버린다
      }
      const fast = stRef.current.sp > 2.3;
      if (!fast || now - lastUi > 90 || r.halted) {
        lastUi = now;
        setTick((t) => t + 1);
      }
      if (r.halted) {
        stop();
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const r = runner.current!;
  const m = st.m;
  const preset = TM_PRESETS.find((p) => p.key === st.key);
  const isPresetMachine = !!preset && toStandard(preset.machine) === toStandard(m) && JSON.stringify(preset.input) === JSON.stringify(st.input);
  const expect = isPresetMachine ? preset.bb : undefined;

  const play = () => {
    if (playing) {
      stop();
      return;
    }
    if (r.halted) return;
    playRef.current = true;
    setPlaying(true);
  };
  const step = () => {
    if (playing || r.halted) return;
    advance(r, diagram.current, 1, 50);
    const next = { ...st, at: r.steps };
    setSt(next);
    save(next, tr("한 걸음", "One step"));
  };
  const reset = () => {
    stop();
    const next = { ...stRef.current, at: 0 };
    rebuild(next);
    setSt(next);
    save(next, tr("처음으로", "Reset"));
  };
  /** 표·입력을 바꾸면 처음부터 */
  const edit = (patch: Partial<TState>, label: string) => {
    stop();
    const next = { ...stRef.current, ...patch, at: 0 };
    rebuild(next);
    setSt(next);
    save(next, label);
  };
  const loadPreset = (key: string) => {
    const next = { ...initial(key) };
    stop();
    rebuild(next);
    setSt(next);
    save(next, tr("튜링 기계 고르기", "Pick a machine"));
  };

  // ── 시공간 그림 그리기
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const rows = diagram.current.rows;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = W;
    const chh = DIAG_H;
    cv.width = Math.round(cw * dpr);
    cv.height = Math.round(chh * dpr);
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, cw, chh);
    if (rows.length === 0) return;
    let lo = Infinity;
    let hi = -Infinity;
    for (const row of rows) {
      lo = Math.min(lo, row.lo);
      hi = Math.max(hi, row.lo + row.cells.length - 1);
    }
    const span = Math.max(16, hi - lo + 1);
    const pad = (span - (hi - lo + 1)) / 2;
    const x0 = lo - pad;
    const rh = chh / Math.max(rows.length, 40);
    const img = ctx.createImageData(Math.round(cw * dpr), Math.round(chh * dpr));
    const IW = img.width;
    const IH = img.height;
    const sx = span / IW; // 화소 하나가 덮는 칸 수
    const ink = [37, 99, 235];
    const head = [226, 115, 63];
    rows.forEach((row, i) => {
      const y0 = Math.floor(i * rh * dpr);
      const y1 = Math.max(y0 + 1, Math.floor((i + 1) * rh * dpr));
      for (let px = 0; px < IW; px++) {
        const c0 = Math.floor(x0 + px * sx) - row.lo;
        const c1 = Math.max(c0 + 1, Math.floor(x0 + (px + 1) * sx) - row.lo);
        let on = 0;
        let cnt = 0;
        for (let c = Math.max(0, c0); c < Math.min(row.cells.length, c1); c++) {
          cnt++;
          if (row.cells[c]) on++;
        }
        const hpx = Math.floor((row.head - x0) / sx);
        let col: number[] | null = null;
        let a = 0;
        if (hpx === px || (sx < 1 && Math.abs(row.head - (x0 + px * sx)) < 0.5)) {
          col = head;
          a = 1;
        } else if (on > 0) {
          col = ink;
          a = 0.35 + 0.65 * (on / Math.max(1, cnt));
        }
        if (!col) continue;
        for (let y = y0; y < Math.min(y1, IH); y++) {
          const k = (y * IW + px) * 4;
          img.data[k] = Math.round(255 + (col[0]! - 255) * a);
          img.data[k + 1] = Math.round(255 + (col[1]! - 255) * a);
          img.data[k + 2] = Math.round(255 + (col[2]! - 255) * a);
          img.data[k + 3] = 255;
        }
      }
    });
    // 빈 칸(알파 0)은 종이색(흰색)으로
    for (let k = 0; k < img.data.length; k += 4)
      if (img.data[k + 3] === 0) {
        img.data[k] = 255;
        img.data[k + 1] = 255;
        img.data[k + 2] = 255;
        img.data[k + 3] = 255;
      }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.putImageData(img, 0, 0);
  });

  // ── 테이프 보기 (머리가 가운데)
  const nCells = Math.max(7, Math.floor(W / CELL) | 1);
  const half = (nCells - 1) >> 1;
  const sym = (v: number) => m.symbols[v] ?? "?";
  const stateName = (q: number) => (q < 0 ? "H" : (m.states[q] ?? "?"));
  const curSym = r.read(r.head);
  const haltMsg = r.halted
    ? r.stuck && m.rules[r.state]?.every((x) => x === null)
      ? tr(`멈춤 — 상태 ${stateName(r.state)}`, `Halted — state ${stateName(r.state)}`)
      : r.stuck
        ? tr(`멈춤 — (${stateName(r.state)}, ${sym(curSym)}) 규칙 없음`, `Halted — no rule for (${stateName(r.state)}, ${sym(curSym)})`)
        : tr("멈춤 (H)", "Halted (H)")
    : null;
  const ones = r.ones();
  const ok = expect && r.halted && r.steps === expect.steps && ones === expect.ones;

  // ── 전이표 고치기
  const setRule = (q: number, s: number, rule: Rule | null) => {
    const rules = m.rules.map((row) => [...row]);
    rules[q]![s] = rule;
    edit({ m: { ...m, rules } }, tr("전이표 고치기", "Edit table"));
  };
  const addState = () => {
    if (m.states.length >= 12) return;
    const name = String.fromCharCode(65 + m.states.length);
    edit({ m: { ...m, states: [...m.states, m.states.includes(name) ? `q${m.states.length}` : name], rules: [...m.rules.map((x) => [...x]), m.symbols.map(() => null)] } }, tr("상태 더하기", "Add state"));
  };
  const removeState = () => {
    if (m.states.length <= 1) return;
    const last = m.states.length - 1;
    const rules = m.rules.slice(0, last).map((row) => row.map((x) => (x && x.next === last ? { ...x, next: -1 } : x)));
    edit({ m: { ...m, states: m.states.slice(0, last), rules } }, tr("상태 빼기", "Remove state"));
  };
  const addSymbol = () => {
    if (m.symbols.length >= 6) return;
    const cand = ["0", "1", "2", "3", "a", "b", "x", "y"].find((c) => !m.symbols.includes(c)) ?? String(m.symbols.length);
    edit({ m: { ...m, symbols: [...m.symbols, cand], rules: m.rules.map((row) => [...row, null]) } }, tr("기호 더하기", "Add symbol"));
  };
  const removeSymbol = () => {
    if (m.symbols.length <= 2) return;
    const last = m.symbols.length - 1;
    edit({ m: { ...m, symbols: m.symbols.slice(0, last), rules: m.rules.map((row) => row.slice(0, last).map((x) => (x && x.write === last ? { ...x, write: 0 } : x))) }, input: st.input.map((v) => (v === last ? 0 : v)) }, tr("기호 빼기", "Remove symbol"));
  };
  const [inputText, setInputText] = useState<string | null>(null);
  const inputShown = inputText ?? st.input.map(sym).join("");
  const [stdText, setStdText] = useState<string | null>(null);
  /** 전이표 펼치기 — 화면 상태만 (저장 안 함) */
  const [showTable, setShowTable] = useState(false);
  const two = m.symbols.length === 2;

  const sel: React.CSSProperties = { font: `13px ${MONO}`, border: `1px solid ${LINE}`, borderRadius: 6, background: "#fff", color: theme.color.ink, padding: "1px 2px", minWidth: 0 };
  const speedShow = (() => {
    const v = 10 ** st.sp;
    return v >= 1e6 ? `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M/s` : v >= 1000 ? `${(v / 1000).toFixed(v >= 1e4 ? 0 : 1)}k/s` : `${v < 10 ? v.toFixed(1) : Math.round(v)}/s`;
  })();

  const bbLabel = (k: string) => (k === "bb3" ? "BB(3) S" : k === "bb3s" ? "BB(3) Σ" : `BB(${k.slice(2)})`);
  const cellTd: React.CSSProperties = { padding: "3px 4px", textAlign: "center", whiteSpace: "nowrap" };

  return (
    <div ref={rootRef} style={{ ...bare(interactive), width: W }}>
      {/* 테이프 — 머리가 가운데 */}
      <div style={{ position: "relative", height: CELL + 30, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: "50%", top: 2, transform: `translateX(${-CELL / 2 - half * CELL}px)`, display: "flex" }}>
          {Array.from({ length: nCells }, (_, i) => {
            const pos = r.head - half + i;
            const v = r.read(pos);
            const isHead = i === half;
            const visited = pos >= r.lo && pos <= r.hi;
            return (
              <div
                key={pos}
                style={{
                  width: CELL,
                  height: CELL,
                  boxSizing: "border-box",
                  border: `1px solid ${isHead ? ORANGE : theme.color.sub}`,
                  marginLeft: i ? -1 : 0,
                  background: v ? (isHead ? "#FDEBDD" : "#E8EFFD") : visited ? "#fff" : "#FBFBFC",
                  display: "grid",
                  placeItems: "center",
                  font: `15px ${MONO}`,
                  color: v ? theme.color.ink : theme.color.asymptote,
                  position: "relative",
                  zIndex: isHead ? 1 : 0,
                  transition: st.sp < 1.2 ? "background 120ms" : undefined,
                }}
              >
                {sym(v) === "_" ? "" : sym(v)}
              </div>
            );
          })}
        </div>
        <div style={{ position: "absolute", left: "50%", top: CELL + 4, transform: "translateX(-50%)", display: "grid", justifyItems: "center", pointerEvents: "none" }}>
          <svg width={12} height={7} viewBox="0 0 14 8" aria-hidden>
            <path d="M7 0 L14 8 L0 8 Z" fill={ORANGE} />
          </svg>
          <span style={{ fontSize: 12, fontWeight: 650, color: ORANGE, fontFamily: MONO, whiteSpace: "nowrap", lineHeight: 1.2 }}>{r.halted && !r.stuck ? "H" : stateName(r.state)}</span>
        </div>
      </div>

      {/* 시공간 그림 — 가로: 테이프, 세로: 시간 */}
      <canvas ref={canvasRef} style={{ width: W, height: DIAG_H, borderRadius: 6, display: "block", marginTop: 4 }} aria-label={tr("시공간 그림", "Space-time diagram")} />
      {expect && (
        <div style={{ height: 3, borderRadius: 3, background: LINE, overflow: "hidden", margin: "6px auto 0", width: Math.min(W, 320) }}>
          <div style={{ width: `${Math.min(100, (r.steps / expect.steps) * 100)}%`, height: "100%", background: r.halted ? theme.color.ok : theme.color.accent, transition: "width 90ms linear" }} />
        </div>
      )}

      <Readout>
        {tr("걸음 ", "Steps ")}
        <Num>{grouped(r.steps)}</Num>
        {expect && <span style={{ color: theme.color.asymptote }}>{` / ${grouped(expect.steps)}`}</span>}
        {two ? tr(" · 1의 개수 ", " · ones ") : tr(" · 빈칸 아닌 칸 ", " · non-blank ")}
        <Num>{grouped(ones)}</Num>
        {tr(" · 테이프 ", " · tape ")}
        <Num>{grouped(r.hi - r.lo + 1)}</Num>
        {ok && <b style={{ color: theme.color.ok }}> ✓</b>}
      </Readout>
      {haltMsg && <Readout style={{ color: theme.color.ok, fontWeight: 600, marginTop: 2 }}>{haltMsg}</Readout>}

      <Controls>
        <button type="button" onClick={play} disabled={r.halted} style={{ ...(playing ? onBtn : btn), opacity: r.halted ? 0.45 : 1 }} aria-label={playing ? tr("멈추기", "Pause") : tr("재생", "Run")}>
          {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? tr("멈추기", "Pause") : tr("재생", "Run")}
        </button>
        <button type="button" onClick={step} disabled={playing || r.halted} style={{ ...btn, opacity: playing || r.halted ? 0.45 : 1 }}>
          <StepForward size={14} /> {tr("한 걸음", "Step")}
        </button>
        <button type="button" onClick={reset} style={btn}>
          <RotateCcw size={14} /> {tr("처음으로", "Reset")}
        </button>
        <button type="button" aria-pressed={showTable} onClick={() => setShowTable(!showTable)} style={showTable ? onBtn : btn}>
          {tr("표 고치기", "Edit table")}
        </button>
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slider
          label="v"
          name={tr("속도 (초당 걸음)", "Speed (steps per second)")}
          value={st.sp}
          min={0}
          max={7.7}
          step={0.1}
          show={speedShow}
          onSlide={(v, done) => {
            const next = { ...stRef.current, sp: v };
            setSt(next);
            if (done && !playRef.current) save({ ...next, at: r.steps }, tr("속도", "Speed"));
          }}
        />
      </SliderBox>
      {/* 기계 고르기 — 예제 · 바쁜 비버 */}
      <Controls role="group" label={tr("기계 고르기", "Pick a machine")}>
        {TM_PRESETS.map((p) => (
          <button key={p.key} type="button" title={tr(p.ko, p.en)} aria-pressed={p.key === st.key} onClick={() => loadPreset(p.key)} style={p.key === st.key ? onBtn : btn}>
            {p.bb ? bbLabel(p.key) : tr(p.ko, p.en).replace(/\s*\(.*\)$/, "")}
          </button>
        ))}
      </Controls>

      <Note>
        {preset && isPresetMachine ? tr(preset.noteKo, preset.noteEn) : tr("직접 고친 기계", "Edited machine")}
        <br />
        {tr("아래 그림: 가로 = 테이프, 세로 = 시간 ↓", "Diagram: across = tape, down = time")}
        {diagram.current.every > 1 && tr(` · 한 줄 = ${grouped(diagram.current.every)}걸음`, ` · one row = ${grouped(diagram.current.every)} steps`)}
      </Note>

      {/* 전이표 — [표 고치기]로 펼친다 */}
      {showTable && (
        <div inert={!interactive} style={{ display: "grid", gap: 6, marginTop: 10 }}>
          <Controls style={{ marginTop: 0, fontSize: 12.5, color: theme.color.asymptote }}>
            <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
              {tr("상태", "States")}
              <button type="button" style={{ ...btn, padding: 0 }} onClick={removeState} aria-label={tr("상태 빼기", "Remove state")} disabled={m.states.length <= 1}>
                <Minus size={13} />
              </button>
              <b style={{ color: theme.color.ink, minWidth: 12, textAlign: "center" }}>{m.states.length}</b>
              <button type="button" style={{ ...btn, padding: 0 }} onClick={addState} aria-label={tr("상태 더하기", "Add state")} disabled={m.states.length >= 12}>
                <Plus size={13} />
              </button>
            </span>
            <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
              {tr("기호", "Symbols")}
              <button type="button" style={{ ...btn, padding: 0 }} onClick={removeSymbol} aria-label={tr("기호 빼기", "Remove symbol")} disabled={m.symbols.length <= 2}>
                <Minus size={13} />
              </button>
              <b style={{ color: theme.color.ink, minWidth: 12, textAlign: "center" }}>{m.symbols.length}</b>
              <button type="button" style={{ ...btn, padding: 0 }} onClick={addSymbol} aria-label={tr("기호 더하기", "Add symbol")} disabled={m.symbols.length >= 6}>
                <Plus size={13} />
              </button>
            </span>
          </Controls>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", margin: "0 auto", fontSize: 12.5 }}>
              <thead>
                <tr>
                  <th style={{ padding: "4px 8px", fontWeight: 400, color: theme.color.asymptote, whiteSpace: "nowrap" }} aria-label={tr("상태 · 읽은 기호", "state · read")} />
                  {m.symbols.map((s, j) => (
                    <th key={j} style={{ padding: "4px 6px", fontFamily: MONO, fontWeight: 600 }}>
                      {s}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {m.states.map((q, i) => (
                  <tr key={i} style={{ borderTop: `1px solid ${LINE}` }}>
                    <td style={{ padding: "4px 8px", fontFamily: MONO, fontWeight: 650, color: !r.halted && r.state === i ? ORANGE : theme.color.ink, whiteSpace: "nowrap" }}>{q}</td>
                    {m.symbols.map((_, j) => {
                      const rule = m.rules[i]?.[j] ?? null;
                      const active = !r.halted && r.state === i && curSym === j;
                      return (
                        <td key={j} style={{ ...cellTd, background: active ? "#FDEBDD" : undefined }}>
                          {rule ? (
                            <span style={{ display: "inline-flex", gap: 2 }}>
                              <select aria-label={tr("쓸 기호", "Write")} value={rule.write} style={sel} onChange={(e) => setRule(i, j, { ...rule, write: Number(e.target.value) })}>
                                {m.symbols.map((s2, k) => (
                                  <option key={k} value={k}>
                                    {s2}
                                  </option>
                                ))}
                              </select>
                              <select aria-label={tr("움직임", "Move")} value={rule.move} style={sel} onChange={(e) => setRule(i, j, { ...rule, move: e.target.value as Move })}>
                                <option value="L">L</option>
                                <option value="R">R</option>
                                <option value="N">N</option>
                              </select>
                              <select aria-label={tr("다음 상태", "Next state")} value={rule.next} style={{ ...sel, color: rule.next < 0 ? theme.color.ok : theme.color.ink }} onChange={(e) => setRule(i, j, { ...rule, next: Number(e.target.value) })}>
                                {m.states.map((s2, k) => (
                                  <option key={k} value={k}>
                                    {s2}
                                  </option>
                                ))}
                                <option value={-1}>H</option>
                              </select>
                              <button type="button" aria-label={tr("규칙 지우기", "Clear rule")} onClick={() => setRule(i, j, null)} style={{ border: "none", background: "transparent", color: theme.color.asymptote, cursor: "pointer", padding: "0 2px", font: "inherit" }}>
                                ×
                              </button>
                            </span>
                          ) : (
                            <button type="button" onClick={() => setRule(i, j, { write: j, move: "R", next: i })} style={{ ...btn, minHeight: 24, padding: "0 8px", color: theme.color.asymptote }}>
                              {tr("멈춤 +", "halt +")}
                            </button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Note>{tr("칸마다: 쓸 기호 · 움직임(L/R/N) · 다음 상태 (H = 멈춤)", "Each cell: write · move (L/R/N) · next state (H = halt)")}</Note>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: theme.color.asymptote, width: Math.min(W, 420), margin: "0 auto" }}>
            <span style={{ whiteSpace: "nowrap" }}>{tr("입력", "Input")}</span>
            <input
              value={inputShown}
              aria-label={tr("입력 테이프", "Input tape")}
              onChange={(e) => setInputText(e.target.value)}
              onBlur={() => {
                if (inputText === null) return;
                const arr = [...inputText].slice(0, 400).map((c) => Math.max(0, m.symbols.indexOf(c === " " ? m.symbols[0]! : c)));
                setInputText(null);
                edit({ input: arr }, tr("입력 바꾸기", "Change input"));
              }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              placeholder={tr("(빈 테이프)", "(blank tape)")}
              style={{ flex: 1, minWidth: 0, font: `13px ${MONO}`, padding: "4px 10px", border: `1px solid ${theme.color.sub}`, borderRadius: 999, background: theme.color.bg, color: theme.color.ink }}
            />
          </label>
          {two && (
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: theme.color.asymptote, width: Math.min(W, 420), margin: "0 auto" }}>
              <span style={{ whiteSpace: "nowrap" }}>{tr("표준 표기", "Standard")}</span>
              <input
                value={stdText ?? toStandard(m)}
                aria-label={tr("표준 표기 (bbchallenge 형식)", "Standard text format (bbchallenge)")}
                onChange={(e) => setStdText(e.target.value)}
                onBlur={() => {
                  if (stdText === null) return;
                  const t = stdText.trim();
                  setStdText(null);
                  if (/^([01-][LRN-][A-Z-]){2}(_([01-][LRN-][A-Z-]){2}){0,11}$/.test(t)) edit({ m: parseStandard(t), input: [] }, tr("표준 표기로 불러오기", "Load standard text"));
                }}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                style={{ flex: 1, minWidth: 0, font: `12.5px ${MONO}`, padding: "4px 10px", border: `1px solid ${theme.color.sub}`, borderRadius: 999, background: theme.color.bg, color: theme.color.ink }}
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
}
