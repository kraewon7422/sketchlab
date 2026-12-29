import { Bird, StepForward } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as RPE, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { Axes, btn, Controls, fit2d, K, KeyRow, localXY, makeScale, narrow, Note, Num, onBtn, pathOf, PlayBtn, Readout, ResetBtn, rng, Slide, SliderBox, useTick, type ViewProps } from "../kit";
import { barkTone, darkPheno, fitness, nextQ, qFromSurvivors, TONE_DARK, TONE_LIGHT, type MothState } from "./moth";

/**
 * 자연 선택 — 회색가지나방 공업 암화. 나무껍질이 그을수록 검은형이 덜 먹혀 늘어난다.
 * 그림: 나무껍질 위 나방 표본 40마리 (지금 q로 뽑음). 재생하면 세대마다 눈에 띄는 나방이 먹히고(빨간 테),
 *   다음 세대 q가 그래프에 쌓인다. "새가 되어 사냥"을 켜면 직접 톡 눌러 잡아먹고, 살아남은 나방으로 다음 세대.
 */

const N = 40;
const MAXG = 300;
const HUNT_SEC = 8;

interface Moth {
  x: number;
  y: number;
  a: number;
  dark: boolean;
  /** 0 = 살아 있음, >0 = 먹히는 중 (초) */
  eaten: number;
  doomed: boolean;
}

function sample(q: number, seed: number, gen: number, bg: number, pred: number): Moth[] {
  const r = rng(seed * 7919 + gen * 104729 + 17);
  const pd = darkPheno(q);
  const out: Moth[] = [];
  for (let i = 0; i < N; i++) {
    const dark = r() < pd;
    const w = fitness(dark ? TONE_DARK : TONE_LIGHT, bg, pred);
    out.push({ x: 0.05 + r() * 0.9, y: 0.08 + r() * 0.84, a: (r() - 0.5) * 0.7, dark, eaten: 0, doomed: r() > w });
  }
  return out;
}

const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i]! - v) * t));
const rgb = (c: number[], al = 1) => `rgba(${c[0]},${c[1]},${c[2]},${al})`;

function drawBark(g: CanvasRenderingContext2D, w: number, h: number, bg: number, seed: number) {
  const pale = [214, 208, 192];
  const soot = [52, 48, 45];
  const base = mix(pale, soot, bg);
  g.fillStyle = rgb(base);
  g.fillRect(0, 0, w, h);
  const r = rng(seed + 99);
  // 세로 껍질 결
  for (let i = 0; i < 70; i++) {
    const x = r() * w;
    const ww = 2 + r() * 7;
    const dk = r() < 0.5;
    g.fillStyle = rgb(dk ? mix(base, [20, 18, 16], 0.25) : mix(base, [255, 255, 255], 0.12), 0.55);
    g.beginPath();
    g.moveTo(x, 0);
    let xx = x;
    for (let y = 0; y <= h; y += 14) {
      xx += (r() - 0.5) * 3;
      g.lineTo(xx, y);
    }
    g.lineTo(xx + ww, h);
    for (let y = h; y >= 0; y -= 14) g.lineTo(x + ww + (r() - 0.5) * 2, y);
    g.closePath();
    g.fill();
  }
  // 지의류 (깨끗할수록 많이)
  const lich = 1 - bg;
  for (let i = 0; i < 90; i++) {
    const x = r() * w;
    const y = r() * h;
    const rr = 3 + r() * 11;
    g.fillStyle = `rgba(${170 + r() * 30},${185 + r() * 25},${150 + r() * 25},${0.5 * lich})`;
    g.beginPath();
    g.ellipse(x, y, rr, rr * (0.6 + r() * 0.5), r() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // 그을음 얼룩
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(15,14,13,${0.25 * bg})`;
    g.beginPath();
    g.ellipse(r() * w, r() * h, 6 + r() * 20, 3 + r() * 8, r() * 3, 0, Math.PI * 2);
    g.fill();
  }
}

function drawMoth(g: CanvasRenderingContext2D, m: Moth, w: number, h: number, s: number) {
  const x = m.x * w;
  const y = m.y * h;
  g.save();
  g.translate(x, y);
  g.rotate(m.a);
  const k = m.eaten > 0 ? Math.max(0, 1 - m.eaten / 0.6) : 1;
  g.globalAlpha = k;
  const wing = m.dark ? "#25221F" : "#E7E2D3";
  const edge = m.dark ? "#100E0C" : "#9C968A";
  // 날개 (삼각형 비슷한 두 장)
  for (const sx of [-1, 1]) {
    g.beginPath();
    g.moveTo(0, -s * 0.2);
    g.quadraticCurveTo(sx * s * 1.25, -s * 0.55, sx * s * 1.35, s * 0.35);
    g.quadraticCurveTo(sx * s * 0.6, s * 0.65, 0, s * 0.3);
    g.closePath();
    g.fillStyle = wing;
    g.fill();
    g.strokeStyle = edge;
    g.lineWidth = 0.6;
    g.stroke();
  }
  // 밝은형의 후추 무늬
  if (!m.dark) {
    g.fillStyle = "rgba(70,64,58,0.75)";
    const r = rng(Math.round(m.x * 1e5));
    for (let i = 0; i < 14; i++) {
      g.beginPath();
      g.arc((r() - 0.5) * s * 2.2, (r() - 0.3) * s * 0.75, 0.35 + r() * 0.45, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.fillStyle = m.dark ? "#0E0C0B" : "#6E675C";
  g.beginPath();
  g.ellipse(0, s * 0.05, s * 0.16, s * 0.48, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  if (m.eaten > 0) {
    g.strokeStyle = `rgba(220,38,38,${k})`;
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(x, y, s * 1.7, 0, Math.PI * 2);
    g.stroke();
  }
}

export default function MothView({ st, set, W, interactive }: ViewProps<MothState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const nr = narrow(W);
  const H = Math.round(Math.min(W * 0.42, 290));
  const ms = nr ? 7 : 9;
  const hist = st.hist.length ? st.hist : [0.03];
  const gen = hist.length - 1;
  const q = hist[gen]!;
  const [play, setPlay] = useState(false);
  const moths = useRef<Moth[]>([]);
  const phase = useRef(0); // 재생: 세대 안 시간 · 사냥: 남은 시간
  const [huntLeft, setHuntLeft] = useState(HUNT_SEC);
  const [huntOn, setHuntOn] = useState(false);
  const stRef = useRef(st);
  stRef.current = st;

  // 표본은 세대·시드·환경이 바뀔 때 다시 뽑는다
  const key = `${st.seed}|${gen}|${q.toFixed(5)}|${st.bg}|${st.pred}`;
  const sKey = useRef("");
  if (sKey.current !== key) {
    sKey.current = key;
    moths.current = sample(q, st.seed, gen, st.bg, st.pred);
    phase.current = 0;
  }

  const paint = () => {
    const c = cv.current;
    if (!c) return;
    const g = fit2d(c, W, H);
    if (!g) return;
    drawBark(g, W, H, st.bg, st.seed);
    for (const m of moths.current) if (m.eaten < 0.6) drawMoth(g, m, W, H, ms);
    if (huntOn) {
      g.fillStyle = "rgba(255,255,255,0.8)";
      g.fillRect(0, 0, W, 5);
      g.fillStyle = K.red;
      g.fillRect(0, 0, (W * huntLeft) / HUNT_SEC, 5);
    }
  };
  useEffect(paint);

  const advance = (nq: number, commit: boolean, label: string) => {
    const h = [...stRef.current.hist, nq];
    if (h.length > MAXG) h.splice(1, h.length - MAXG);
    set({ hist: h }, commit, label);
  };

  useTick(play || huntOn, root, (dt) => {
    if (huntOn) {
      const left = Math.max(0, huntLeft - dt);
      for (const m of moths.current) if (m.eaten > 0) m.eaten += dt;
      setHuntLeft(left);
      if (left <= 0) endHunt();
      else paint();
      return;
    }
    phase.current += dt;
    const p = phase.current;
    // 0.25초부터 먹힐 나방에 빨간 테
    if (p > 0.25) for (const m of moths.current) if (m.doomed) m.eaten = Math.max(m.eaten, p - 0.25 + 0.001);
    if (p > 0.95) {
      const s = stRef.current;
      const last = s.hist[s.hist.length - 1]!;
      if (s.hist.length >= MAXG) {
        setPlay(false);
        set({}, true, tr("세대 진행", "Run generations"));
        return;
      }
      advance(nextQ(last, s.bg, s.pred), false, "");
    } else paint();
  });

  const endHunt = () => {
    const ms0 = moths.current;
    const dAlive = ms0.filter((m) => m.dark && m.eaten === 0).length;
    const lAlive = ms0.filter((m) => !m.dark && m.eaten === 0).length;
    setHuntOn(false);
    setHuntLeft(HUNT_SEC);
    advance(qFromSurvivors(q, dAlive, lAlive), true, tr("사냥한 세대", "Hunted generation"));
  };

  const onTap = (e: RPE<HTMLCanvasElement>) => {
    if (!interactive || !st.hunt) return;
    const [x, y] = localXY(e, e.currentTarget, W, H);
    if (!huntOn) {
      setPlay(false);
      setHuntOn(true);
      setHuntLeft(HUNT_SEC);
    }
    let best = -1;
    let bd = (ms * 2.2) ** 2;
    moths.current.forEach((m, i) => {
      const d = (m.x * W - x) ** 2 + (m.y * H - y) ** 2;
      if (m.eaten === 0 && d < bd) {
        bd = d;
        best = i;
      }
    });
    if (best >= 0) {
      moths.current[best]!.eaten = 0.001;
      paint();
    }
  };

  // 그래프
  const PH = nr ? 150 : 170;
  const gMax = Math.max(30, Math.ceil(gen / 10) * 10);
  const s = makeScale({ x: 0, y: 0, w: W, h: PH }, { l: 40, r: 14, t: 16, b: 30 }, [0, gMax], [0, 1]);
  const pts = hist.map((v, i) => [s.x(i), s.y(v)] as [number, number]);
  const ptsP = hist.map((v, i) => [s.x(i), s.y(darkPheno(v))] as [number, number]);
  const xt = [0, gMax / 2, gMax].map((v) => [v, String(v)] as [number, string]);
  const yt = [0, 0.5, 1].map((v) => [v, `${v * 100}%`] as [number, string]);
  const label = (ko: string, en: string) => tr(ko, en);
  const darkCol = "#3F3A36";

  return (
    <div ref={root}>
      <canvas
        ref={cv}
        style={{ display: "block", width: W, height: H, borderRadius: 8, cursor: st.hunt && interactive ? "crosshair" : undefined, touchAction: st.hunt ? "none" : undefined }}
        onPointerDown={onTap}
        role="img"
        aria-label={tr("나무껍질 위의 회색가지나방", "Peppered moths resting on bark")}
      />
      <svg width={W} height={PH} style={{ display: "block", marginTop: 4 }}>
        <Axes s={s} xt={xt} yt={yt} xName={tr("세대", "generation")} />
        <path d={pathOf(ptsP)} fill="none" stroke={K.grey} strokeWidth={1.5} strokeDasharray="5 4" />
        <path d={pathOf(pts)} fill="none" stroke={K.orange} strokeWidth={2} />
        <circle cx={s.x(gen)} cy={s.y(q)} r={3.5} fill={K.orange} />
      </svg>
      <KeyRow
        items={[
          { color: K.orange, label: tr("검은형 대립유전자 C", "Dark allele C") },
          { color: K.grey, label: tr("검은 나방 비율", "Dark moths"), dash: true },
        ]}
      />
      <Readout>
        {tr("세대 ", "Generation ")}
        <Num>{gen}</Num>
        {tr(" · 검은 나방 ", " · dark moths ")}
        <Num color={darkCol}>{(darkPheno(q) * 100).toFixed(0)}%</Num>
        {" · C "}
        <Num color={K.orange}>{(q * 100).toFixed(1)}%</Num>
        {huntOn && (
          <>
            {tr(" · 남은 시간 ", " · time left ")}
            <Num color={K.red}>{huntLeft.toFixed(1)}s</Num>
          </>
        )}
      </Readout>
      <Controls>
        <PlayBtn
          on={play}
          disabled={!interactive || huntOn}
          label={tr("세대 진행", "Run")}
          onClick={() => {
            if (play) set({}, true, label("세대 진행", "Run generations"));
            setPlay(!play);
          }}
        />
        <button type="button" style={btn} disabled={!interactive || play || huntOn} onClick={() => advance(nextQ(q, st.bg, st.pred), true, label("한 세대", "One generation"))}>
          <StepForward size={14} /> {tr("한 세대", "1 gen")}
        </button>
        <button
          type="button"
          style={st.hunt ? onBtn : btn}
          aria-pressed={st.hunt}
          disabled={!interactive}
          onClick={() => {
            setPlay(false);
            if (huntOn) {
              setHuntOn(false);
              setHuntLeft(HUNT_SEC);
              moths.current = sample(q, st.seed, gen, st.bg, st.pred);
            }
            set({ hunt: !st.hunt }, true, label("새가 되어 사냥", "Hunt as a bird"));
          }}
        >
          <Bird size={14} /> {tr("새가 되어 사냥", "Hunt as a bird")}
        </button>
        <ResetBtn
          disabled={!interactive}
          onClick={() => {
            setPlay(false);
            setHuntOn(false);
            set({ hist: [hist[0]!], seed: st.seed + 1 }, true, label("처음부터", "Reset"));
          }}
        />
      </Controls>
      {huntOn && (
        <Controls>
          <button type="button" style={btn} onClick={endHunt}>
            {tr("사냥 끝 → 다음 세대", "Stop hunting → next generation")}
          </button>
        </Controls>
      )}
      <SliderBox interactive={interactive} width={W}>
        <Slide label={tr("매연", "Soot")} name={tr("나무껍질 그을음", "Soot on the bark")} value={st.bg} min={0} max={1} step={0.01} show={`${Math.round(st.bg * 100)}%`} onSlide={(v, d) => set({ bg: v }, d, label("환경 바꾸기", "Change bark"))} />
        <Slide label={tr("포식", "Birds")} name={tr("포식 압력", "Predation pressure")} value={st.pred} min={0} max={1} step={0.01} show={st.pred.toFixed(2)} onSlide={(v, d) => set({ pred: v }, d, label("포식 압력", "Predation pressure"))} />
        <Slide
          label="C₀"
          name={tr("처음 검은형 대립유전자 빈도", "Starting dark-allele frequency")}
          value={hist[0]!}
          min={0.01}
          max={0.99}
          step={0.01}
          show={`${Math.round(hist[0]! * 100)}%`}
          onSlide={(v, d) => {
            setPlay(false);
            set({ hist: [v] }, d, label("처음 빈도", "Starting frequency"));
          }}
        />
      </SliderBox>
      <Note>
        {tr(
          `껍질 밝기 ${(barkTone(st.bg) * 100).toFixed(0)}%. 나방 색은 한 유전자가 정하고, 검은형(C)이 밝은형(c)에 우성이다. 새는 껍질과 색이 다른 나방을 더 잘 찾아 먹는다(적합도 = 1 − 포식 × 색 차이). 영국 산업 혁명 때 매연으로 껍질이 검어지자 검은 나방이 98%까지 늘었고, 대기 정화법 이후 다시 줄었다. 열성인 밝은형은 Cc 속에 숨어 있어 완전히 사라지지 않는다.`,
          `Bark brightness ${(barkTone(st.bg) * 100).toFixed(0)}%. One gene sets the colour, and the dark form (C) is dominant over the pale form (c). Birds find moths that stand out from the bark more easily (fitness = 1 − predation × colour difference). When soot blackened British trees in the Industrial Revolution, dark moths rose to about 98%, then fell again after the Clean Air Acts. The recessive pale allele hides in Cc moths, so it never vanishes completely.`,
        )}
      </Note>
      {st.hunt && <Note>{tr("나방을 톡 눌러 잡아먹으세요. 8초가 지나면 살아남은 나방이 다음 세대를 낳습니다.", "Tap moths to eat them. After 8 seconds the survivors breed the next generation.")}</Note>}
    </div>
  );
}
