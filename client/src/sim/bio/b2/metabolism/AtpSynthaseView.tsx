import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import type { AtpState } from "./state";
import { Controls, fit2d, K, narrow, Note, Num, Pills, PlayBtn, Readout, Slide, SliderBox, useOrbit, useTick, type ViewProps } from "../kit";
import { render, rotate, type Cam, type Prim, type V3 } from "../three";
import { protonsPerAtp, synthaseCount } from "./respiration";

/**
 * ATP 합성효소 3차원 — H⁺가 막 사이 공간(아래)에서 a 소단위의 반쪽 통로로 들어와 c 고리를 한 칸씩 돌리고
 * 기질(위)로 빠져나간다. 고리와 함께 도는 γ 축이 F₁ 머리의 β 소단위 3개 모양을 차례로 바꿔 ATP를 만든다
 * (결합 변화 기작: Boyer 1997, Annu Rev Biochem 66:717 · 회전 관찰: Noji et al. 1997, Nature 386:299).
 * 캔버스 화가 알고리즘(three.ts) — WebGL 문맥을 쓰지 않는다. 끌면 돌려 볼 수 있다 (기록 안 함).
 */


const ALPHA_C = "#E8879A";
const BETA_C = "#F2B44C";
const GAMMA_C = "#6D5BD0";
const C_RING = "#2BB3A3";
const STATOR = "#7C8B9A";
const LIPID = "#D9CDA0";
const H_C = "#E0402F";
const ATP_C = "#F59E0B";

interface Ion {
  /** 0: 아래에서 다가옴, 1: 고리에 실려 돎, 2: 위로 나감 */
  ph: 0 | 1 | 2;
  k: number;
  a: number;
  x: number;
  z: number;
}

export default function AtpSynthaseView({ st, set, W, interactive }: ViewProps<AtpState>): ReactElement {
  const nar = narrow(W);
  const H = nar ? 340 : 420;
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const ang = useRef(0);
  const ions = useRef<Ion[]>([]);
  const pops = useRef<Array<{ i: number; k: number }>>([]);
  const lastAtp = useRef(0);
  const [count, setCount] = useState({ atp: 0, h: 0 });
  const { cam, handlers } = useOrbit({ yaw: 0.5, pitch: 0.2 });
  const lipids = useRef<V3[]>([]);
  if (lipids.current.length === 0) {
    for (let x = -3.4; x <= 3.4; x += 0.42)
      for (let z = -3.4; z <= 3.4; z += 0.42) {
        const r = Math.hypot(x, z);
        if (r > 2.05 && r < 3.5) lipids.current.push([x, 0, z]);
      }
  }

  const draw = () => {
    const c = canvas.current;
    if (!c) return;
    const g = fit2d(c, W, H);
    if (!g) return;
    const camv: Cam = { yaw: cam.current.yaw, pitch: cam.current.pitch, zoom: nar ? 4.3 : 4.1, persp: 0.06 };
    const P: Prim[] = [];
    const th = ang.current;
    const ringR = 1.0;
    const yC = -1.15; // 막 중심 높이를 아래로 (머리가 화면 가운데 오도록)
    // 막 (지질 머리 두 층)
    for (const [x, , z] of lipids.current) {
      // 앞쪽 막을 잘라 내어 c 고리가 보이게 (보는 방향에 따라 따라간다)
      const q = rotate([x, yC, z], camv);
      if (q[2] > 0.9 && Math.abs(q[0]) < 2.2) continue;
      P.push({ k: "ball", p: [x, yC + 0.62, z], r: 0.19, c: LIPID, a: 0.85 });
      P.push({ k: "ball", p: [x, yC - 0.62, z], r: 0.19, c: LIPID, a: 0.85 });
      P.push({ k: "rod", a: [x, yC + 0.45, z], b: [x, yC - 0.45, z], r: 0.035, c: "#C9B97F", alpha: 0.6 });
    }
    // c 고리
    for (let i = 0; i < st.c; i++) {
      const a = th + (i * 2 * Math.PI) / st.c;
      const x = Math.cos(a) * ringR;
      const z = Math.sin(a) * ringR;
      P.push({ k: "rod", a: [x, yC - 0.7, z], b: [x, yC + 0.7, z], r: 0.17, c: i % 2 ? C_RING : "#4FC7B8" });
      P.push({ k: "rod", a: [x * 0.72, yC - 0.6, z * 0.72], b: [x * 0.72, yC + 0.6, z * 0.72], r: 0.13, c: "#2A9D8F" });
    }
    // a 소단위 (고정) + b 줄기 + δ
    const aA = 0; // a 소단위 각도 (x+ 쪽)
    P.push({ k: "ball", p: [Math.cos(aA) * 1.55, yC + 0.25, Math.sin(aA) * 1.55], r: 0.42, c: STATOR });
    P.push({ k: "ball", p: [Math.cos(aA) * 1.55, yC - 0.35, Math.sin(aA) * 1.55], r: 0.4, c: STATOR });
    P.push({ k: "rod", a: [1.6, yC + 0.6, 0], b: [1.55, yC + 3.4, 0.1], r: 0.1, c: STATOR });
    P.push({ k: "rod", a: [1.55, yC + 3.4, 0.1], b: [0.5, yC + 4.05, 0.1], r: 0.1, c: STATOR });
    P.push({ k: "ball", p: [0.25, yC + 4.05, 0], r: 0.32, c: STATOR });
    // γ 축 (조금 휘어 돌아가는 게 보이게) + ε
    const gx = Math.cos(th) * 0.16;
    const gz = Math.sin(th) * 0.16;
    P.push({ k: "rod", a: [0, yC + 0.75, 0], b: [gx, yC + 2.2, gz], r: 0.16, c: GAMMA_C });
    P.push({ k: "rod", a: [gx, yC + 2.2, gz], b: [gx * 0.3, yC + 3.4, gz * 0.3], r: 0.13, c: GAMMA_C });
    P.push({ k: "ball", p: [Math.cos(th + 1.2) * 0.35, yC + 0.95, Math.sin(th + 1.2) * 0.35], r: 0.25, c: "#9B8CE6" });
    // F₁ 머리 α₃β₃ — β 세 개는 γ 각도에 따라 열림(O)·느슨(L)·꽉(T) 모양이 바뀐다
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      const isB = i % 2 === 0;
      let rr = 0.78;
      let yy = yC + 2.85;
      if (isB) {
        const rel = (((a - th) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        const open = 0.5 + 0.5 * Math.cos(rel); // γ가 붙은 β는 열린다
        rr += open * 0.16;
        yy += open * 0.05;
      }
      P.push({ k: "ball", p: [Math.cos(a) * rr, yy, Math.sin(a) * rr], r: 0.56, c: isB ? BETA_C : ALPHA_C });
      P.push({ k: "ball", p: [Math.cos(a) * rr * 0.8, yy + 0.5, Math.sin(a) * rr * 0.8], r: 0.4, c: isB ? BETA_C : ALPHA_C });
    }
    // 새 ATP (β에서 튀어나와 사라진다)
    for (const p of pops.current) {
      const a = (p.i * 2 * Math.PI) / 3 + Math.PI / 6;
      const r = 1.3 + p.k * 1.4;
      P.push({ k: "ball", p: [Math.cos(a) * r, yC + 3.2 + p.k * 0.6, Math.sin(a) * r], r: 0.2, c: ATP_C, a: 1 - p.k });
      P.push({ k: "ball", p: [Math.cos(a) * (r + 0.28), yC + 3.25 + p.k * 0.6, Math.sin(a) * (r + 0.28)], r: 0.14, c: ATP_C, a: 1 - p.k });
    }
    // H⁺
    for (const io of ions.current) {
      let p: V3;
      if (io.ph === 0) p = [1.35 + io.x * (1 - io.k), yC - 2.2 + io.k * 1.6, io.z * (1 - io.k)];
      else if (io.ph === 1) p = [Math.cos(io.a) * (ringR + 0.22), yC - 0.1, Math.sin(io.a) * (ringR + 0.22)];
      else p = [1.35 + io.x * io.k, yC + 0.65 + io.k * 1.6, io.z * io.k + 0.4];
      P.push({ k: "ball", p, r: 0.14, c: H_C, a: io.ph === 2 ? 1 - io.k : 1 });
    }
    render(g, W, H, camv, P);
    // 이름 (화면 왼쪽, 겹치지 않게 고정 자리)
    g.font = "11px 'Pretendard Variable', system-ui, sans-serif";
    g.fillStyle = K.grey;
    g.fillText(tr("기질 (H⁺ 적음)", "Matrix (low H⁺)"), 10, 18);
    g.fillText(tr("막 사이 공간 (H⁺ 많음)", "Intermembrane space (high H⁺)"), 10, H - 10);
    // F₁ · F₀ 이름 — 모형 옆에 붙여 (시점을 돌려도 따라간다)
    const sc = Math.min(W, H) / 2 / camv.zoom;
    const at = (p: V3): [number, number] => {
      const q = rotate(p, camv);
      const k = 1 / (1 - q[2] * camv.persp);
      return [W / 2 + q[0] * sc * k, H / 2 - q[1] * sc * k];
    };
    g.fillStyle = K.ink;
    g.font = "600 12.5px 'Pretendard Variable', system-ui, sans-serif";
    const f1 = at([0, yC + 3.0, 0]);
    const f0 = at([0, yC, 0]);
    const lx = Math.min(W - 30, W / 2 + sc * 3.7);
    g.strokeStyle = K.grey;
    g.lineWidth = 0.8;
    for (const [p, name] of [
      [f1, "F₁"],
      [f0, "F₀"],
    ] as const) {
      g.beginPath();
      g.moveTo(p[0] + sc * 1.4, p[1]);
      g.lineTo(lx - 4, p[1]);
      g.stroke();
      g.fillText(name, lx, p[1] + 4);
    }
  };

  useTick(true, root, (dt) => {
    if (!cam.current.drag && !cam.current.touched) cam.current.yaw += dt * 0.15;
    if (st.play && st.pmf > 0.02) {
      const w = st.pmf * 3.2; // rad/s
      const before = ang.current;
      ang.current += w * dt;
      // c 한 칸 돌 때마다 H⁺ 하나가 들어온다
      const step = (2 * Math.PI) / st.c;
      if (Math.floor(ang.current / step) > Math.floor(before / step)) {
        const r = Math.random();
        ions.current.push({ ph: 0, k: 0, a: 0, x: 0.6 + r * 0.5, z: (r - 0.5) * 1.2 });
      }
      for (const io of ions.current) {
        if (io.ph === 0) {
          io.k += dt * 2.2;
          if (io.k >= 1) {
            io.ph = 1;
            io.a = ang.current + 0.1;
            io.k = 0;
          }
        } else if (io.ph === 1) {
          io.a += w * dt;
          io.k += (w * dt) / (2 * Math.PI * 0.92);
          if (io.k >= 1) {
            io.ph = 2;
            io.k = 0;
          }
        } else io.k += dt * 1.5;
      }
      ions.current = ions.current.filter((io) => !(io.ph === 2 && io.k >= 1));
      const cnt = synthaseCount(ang.current, st.c);
      if (cnt.atp > lastAtp.current) {
        pops.current.push({ i: cnt.atp % 3, k: 0 });
        lastAtp.current = cnt.atp;
      }
      setCount((o) => (o.atp !== cnt.atp || o.h !== cnt.h ? cnt : o));
    }
    for (const p of pops.current) p.k += dt * 0.9;
    pops.current = pops.current.filter((p) => p.k < 1);
    draw();
  });
  useEffect(draw);

  return (
    <div ref={root}>
      <canvas ref={canvas} style={{ width: W, height: H, display: "block", touchAction: "none", cursor: interactive ? "grab" : undefined }} {...(interactive ? handlers : {})} aria-label={tr("ATP 합성효소 3차원 모형 (끌어서 돌리기)", "3D ATP synthase (drag to rotate)")} />
      <Readout>
        {"H⁺ "}
        <Num color={K.red}>{count.h}</Num>
        {" · ATP "}
        <Num color={K.orange}>{count.atp}</Num>
        {" · "}
        {tr("H⁺/ATP ", "H⁺/ATP ")}
        <Num>{protonsPerAtp(st.c).toFixed(1)}</Num>
      </Readout>
      <Controls>
        <PlayBtn on={st.play} disabled={!interactive} onClick={() => set({ play: !st.play }, true, st.play ? tr("멈추기", "Pause") : tr("재생", "Play"))} />
      </Controls>
      <Pills
        label={tr("c 고리", "c-ring")}
        value={st.c}
        onChange={(v) => set({ c: v }, true, tr("c 고리 바꾸기", "Change c-ring"))}
        options={[
          { v: 8, label: tr("사람 (c₈)", "Human (c₈)") },
          { v: 10, label: tr("효모 (c₁₀)", "Yeast (c₁₀)") },
        ]}
      />
      <SliderBox interactive={interactive} width={W}>
        <Slide label="Δp" name={tr("H⁺ 농도 기울기", "Proton gradient")} value={st.pmf} min={0} max={1} step={0.01} show={`${Math.round(st.pmf * 100)}%`} onSlide={(v, d) => set({ pmf: v }, d, tr("H⁺ 농도 기울기", "Proton gradient"))} />
      </SliderBox>
      <Note>
        {tr(
          "전자 전달계가 퍼 올린 H⁺가 농도 기울기를 따라 F₀의 c 고리를 지나며 고리와 γ 축을 돌린다 (분자 모터). γ가 한 바퀴 돌면 F₁의 β 소단위 3개가 차례로 모양을 바꿔 ADP + Pᵢ → ATP를 3번 만든다. 사람 미토콘드리아의 c 고리는 8칸이라 ATP 1개에 H⁺ 약 2.7개가 든다. 기울기가 없으면 멈춘다.",
          "Protons pumped by the electron transport chain flow down their gradient through the F₀ c-ring, turning the ring and the γ shaft (a molecular motor). One full turn of γ makes the three β subunits of F₁ change shape in turn, making ADP + Pᵢ → ATP three times. Human mitochondria have an 8-subunit c-ring, so each ATP costs about 2.7 H⁺. No gradient, no rotation.",
        )}
      </Note>
    </div>
  );
}
