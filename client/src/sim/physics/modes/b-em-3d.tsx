import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Slider } from "../../../render/figureKit";
import { Note } from "../../notes";
import { tr } from "../../../i18n";
import { bar, fitCanvas, INK, MU0, MATH, MUTED, NEG, ORANGE, POS, readout, sci, sliders, stage, useLoop, useSize } from "../engines/b-kit";
import { axisVec, b3, bLines3, eLines3, HALF, MAG_LEN, MAG_R, newLive3, preset3, PRESETS3, solRings, step3, type Axis, type Line3, type Live3, type Obj3, type Preset3, type World3 } from "../engines/em3d";
import { useDeleteKey } from "../ui";
import { Btn, Line, Presets, Toggle, type SubProps } from "./b-em-ui";

/**
 * 전자기 3D — 상자(20 cm) 속 점전하 · 직선 도선 · 원형 고리 · 솔레노이드 · 막대자석 · 하전 입자.
 * 캔버스 2D 위 원근 투영 (WebGL 없음 → 상자를 여러 개 놓아도 GPU 문맥이 늘지 않는다).
 * 끌어 돌리기, 휠·두 손가락으로 확대, 물체를 끌면 화면과 나란한 면에서 움직인다.
 */

export interface S3State {
  items: Obj3[];
  E0: [number, number, number];
  B0: [number, number, number];
  yaw: number;
  pitch: number;
  zoom: number;
  eOn: boolean;
  bOn: boolean;
  /** 시간 빠르기 log10 */
  slow: number;
  /** 마지막으로 고른 예시 (설명 글) */
  ex?: string;
}

const P0 = preset3("dipole");
export const S3_DEFAULT: S3State = { items: P0.items, E0: P0.E0, B0: P0.B0, yaw: -0.6, pitch: 0.38, zoom: 1, eOn: true, bOn: true, slow: -2.3, ex: "dipole" };

const PRESET_NAME: Record<Preset3, [string, string]> = {
  dipole: ["전기 쌍극자", "Electric dipole"],
  like: ["같은 전하 둘", "Two like charges"],
  wire: ["직선 도선", "Straight wire"],
  loop: ["원형 전류 고리", "Current loop"],
  solenoid: ["솔레노이드", "Solenoid"],
  magnet: ["막대자석", "Bar magnet"],
  helix: ["균일 B 속 나선 운동", "Helix in uniform B"],
  exb: ["E×B 표류", "E×B drift"],
};

const EX_NOTE: Record<Preset3, [string, string]> = {
  dipole: ["3차원에서 보면 전기력선은 +에서 사방으로 나와 −로 들어가요. 평면 그림의 선은 이 입체 다발을 자른 단면입니다 (E = Σkq/r²).", "In 3D the lines leave + in every direction and end on −. The flat picture is just a slice through this bundle (E = Σkq/r²)."],
  like: ["같은 부호 두 전하: 선이 서로 밀려 가운데 면에는 선이 들어가지 못하고, 모두 무한대로 나갑니다.", "Two like charges: the lines push each other away from the middle plane and all run off to infinity."],
  wire: ["직선 전류 둘레의 자기력선은 도선을 감는 원, B = μ₀I/2πr. 오른손 엄지를 전류(화살표) 쪽으로 하면 네 손가락이 B 방향입니다.", "Around a straight current the lines are circles round the wire, B = μ₀I/2πr. Point your right thumb along the current (arrows) and your fingers curl along B."],
  loop: ["원형 고리의 자기력선은 고리 구멍을 지나 바깥으로 돌아오는 닫힌 고리예요. 축 위 세기 B = μ₀IR²/2(R²+z²)³ᐟ², 멀리서는 작은 막대자석과 같습니다.", "The field lines of a current loop thread the hole and close outside. On the axis B = μ₀IR²/2(R²+z²)³ᐟ²; far away it looks like a small bar magnet."],
  solenoid: ["고리를 촘촘히 쌓은 솔레노이드: 안은 곧고 고른 장 B ≈ μ₀nI, 바깥은 약하게 돌아 나와 막대자석과 같은 모양이 돼요.", "A solenoid stacks many loops: inside the field is straight and uniform, B ≈ μ₀nI, and outside it returns weakly — the same shape as a bar magnet."],
  magnet: ["막대자석 (빨강 N, 파랑 S): 선이 N에서 나와 S로 들어가고 자석 안에서 이어져 닫혀요 — 자기 홀극은 없다 (∇·B = 0).", "Bar magnet (red N, blue S): lines leave N, enter S and close up inside the magnet — there are no magnetic monopoles (∇·B = 0)."],
  helix: ["균일한 B 속 입자: B에 수직인 속도는 원운동(r = mv⊥/qB), 나란한 속도는 그대로 → 나선. 로런츠 힘은 일을 하지 않아 속력이 그대로예요.", "A charge in a uniform B: the velocity across B turns in a circle (r = mv⊥/qB) while the part along B is unchanged → a helix. The Lorentz force does no work, so the speed stays the same."],
  exb: ["E와 B가 수직이면 멈춰 있던 입자가 사이클로이드를 그리며 E×B 쪽으로 v = E/B로 표류해요. +와 −가 같은 쪽으로 갑니다.", "With E perpendicular to B, a particle starting at rest rolls along a cycloid and drifts along E×B at v = E/B — + and − drift the same way."],
};

const COPPER = "#B8732E";
const ECOL = "rgba(26,26,26,0.62)";
const BCOL = "rgba(124,58,237,0.62)";
const AX_NAME: Axis[] = ["x", "y", "z"];

type V3 = [number, number, number];

/** 카메라 — 돌린 각과 확대로 세계(m) → 화면(px) */
function camera(yaw: number, pitch: number, zoom: number, w: number, h: number) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const D = 0.62;
  const f = (Math.min(w, h) * 0.5 * D * zoom) / (HALF * 1.85);
  const proj = (x: number, y: number, z: number): [number, number, number] => {
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    const d = Math.max(0.05, D - z2);
    return [w / 2 + (f * x1) / d, h / 2 - (f * y2) / d, d];
  };
  const right: V3 = [cy, 0, sy];
  const up: V3 = [sp * sy, cp, -sp * cy];
  return { proj, f, right, up };
}

const inBox = (x: number, y: number, z: number) => Math.abs(x) <= HALF && Math.abs(y) <= HALF && Math.abs(z) <= HALF;
const clampBox = (v: number) => Math.max(-HALF * 0.92, Math.min(HALF * 0.92, v));

/** 고리 둘레 점 (중심 c, 축 ax, 반지름 R) */
function ring(cx: number, cy: number, cz: number, ax: Axis, R: number, n = 48): V3[] {
  const d = axisVec(ax);
  const u: V3 = ax === "x" ? [0, 1, 0] : [1, 0, 0];
  const v: V3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  const out: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (2 * Math.PI * i) / n;
    const c = Math.cos(t) * R;
    const s = Math.sin(t) * R;
    out.push([cx + u[0] * c + v[0] * s, cy + u[1] * c + v[1] * s, cz + u[2] * c + v[2] * s]);
  }
  return out;
}

function itemName(it: Obj3): string {
  switch (it.t) {
    case "q":
      return tr("점전하", "Point charge");
    case "wire":
      return tr("직선 도선", "Straight wire");
    case "loop":
      return tr("원형 고리", "Current loop");
    case "sol":
      return tr("솔레노이드", "Solenoid");
    case "mag":
      return tr("막대자석", "Bar magnet");
    case "p":
      return tr("하전 입자", "Charged particle");
  }
}

export default function EM3D({ interactive, st, set }: SubProps<S3State>): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const { w, h } = useSize(box);
  const [sel, setSel] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  /** 끄는 동안의 물체 (놓으면 저장) */
  const [work, setWork] = useState<Obj3[] | null>(null);
  const items = work ?? st.items;
  const cam = useRef({ yaw: st.yaw, pitch: st.pitch, zoom: st.zoom });
  const [, force] = useState(0);
  const redraw = () => force((n) => n + 1);
  const live = useRef<Live3>(newLive3({ items: st.items, E0: st.E0, B0: st.B0 }));

  // 저장 상태(되돌리기·예시)가 바뀌면 입자를 처음 자리로
  useEffect(() => {
    live.current = newLive3({ items: st.items, E0: st.E0, B0: st.B0 });
    cam.current = { yaw: st.yaw, pitch: st.pitch, zoom: st.zoom };
    redraw();
  }, [st.items, st.E0, st.B0, st.yaw, st.pitch, st.zoom]);

  // 장선 — 입자는 장을 만들지 않으니 물체·균일 장이 바뀔 때만 다시 계산
  const sources = items.filter((i) => i.t !== "p");
  const key = JSON.stringify([sources, st.E0, st.B0, st.eOn, st.bOn]);
  const lines = useMemo<Line3[]>(() => {
    const wd: World3 = { items: sources, E0: st.E0, B0: st.B0 };
    return [...(st.eOn ? eLines3(wd) : []), ...(st.bOn ? bLines3(wd) : [])];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key가 sources·장을 모두 담는다
  }, [key]);

  const world = (): World3 => ({ items, E0: st.E0, B0: st.B0 });
  const hasParticles = items.some((i) => i.t === "p");

  const frames = useRef(0);
  useLoop(playing && hasParticles, (dt) => {
    step3(world(), live.current, dt * 10 ** st.slow);
    draw();
    // 숫자 칸(|v|, r)도 따라가게 — 6프레임마다
    if (++frames.current % 6 === 0) redraw();
  });

  // ───── 그리기
  const draw = () => {
    const ctx = fitCanvas(cv.current, w, h);
    if (!ctx || !w || !h) return;
    const { proj, f } = camera(cam.current.yaw, cam.current.pitch, cam.current.zoom, w, h);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    // 상자 모서리 — 바닥은 조금 진하게
    const c = HALF;
    const corners: V3[] = [];
    for (const x of [-c, c]) for (const y of [-c, c]) for (const z of [-c, c]) corners.push([x, y, z]);
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++)
      for (let j = i + 1; j < 8; j++) {
        const a = corners[i]!;
        const b = corners[j]!;
        const diff = (a[0] !== b[0] ? 1 : 0) + (a[1] !== b[1] ? 1 : 0) + (a[2] !== b[2] ? 1 : 0);
        if (diff !== 1) continue;
        const pa = proj(...a);
        const pb = proj(...b);
        ctx.strokeStyle = a[1] < 0 && b[1] < 0 ? "#C9CDD4" : "#E3E5E9";
        ctx.beginPath();
        ctx.moveTo(pa[0], pa[1]);
        ctx.lineTo(pb[0], pb[1]);
        ctx.stroke();
      }
    // 바닥 모눈 (2 cm)
    ctx.strokeStyle = "#F1F2F4";
    ctx.beginPath();
    for (let g = -c + 0.02; g < c - 1e-9; g += 0.02) {
      let p = proj(g, -c, -c);
      let q = proj(g, -c, c);
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
      p = proj(-c, -c, g);
      q = proj(c, -c, g);
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
    }
    ctx.stroke();
    // 축 이름 (바닥 모서리)
    ctx.fillStyle = MUTED;
    ctx.font = `italic 12px ${MATH}`;
    const lx = proj(c * 1.12, -c, -c);
    const ly = proj(-c, c * 1.1, -c);
    const lz = proj(-c, -c, c * 1.12);
    ctx.fillText("x", lx[0] - 3, lx[1] + 4);
    ctx.fillText("y", ly[0] - 3, ly[1]);
    ctx.fillText("z", lz[0] - 3, lz[1] + 4);

    // 장선 — 상자 안 부분만, 화살촉은 화면 길이 70 px마다
    for (const l of lines) {
      ctx.strokeStyle = l.kind === "e" ? ECOL : BCOL;
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      let pen = false;
      let acc = 28;
      let prev: [number, number, number] | null = null;
      const heads: [number, number, number, number][] = [];
      for (let k = 0; k < l.n; k++) {
        const x = l.pts[3 * k]!;
        const y = l.pts[3 * k + 1]!;
        const z = l.pts[3 * k + 2]!;
        if (!inBox(x, y, z)) {
          pen = false;
          prev = null;
          continue;
        }
        const p = proj(x, y, z);
        if (!pen) ctx.moveTo(p[0], p[1]);
        else ctx.lineTo(p[0], p[1]);
        if (prev) {
          const dl = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
          acc += dl;
          if (acc > 70 && dl > 0.3) {
            acc = 0;
            heads.push([p[0], p[1], (p[0] - prev[0]) / dl, (p[1] - prev[1]) / dl]);
          }
        }
        pen = true;
        prev = p;
      }
      ctx.stroke();
      for (const [x, y, ux, uy] of heads) {
        ctx.beginPath();
        ctx.moveTo(x + ux * 4, y + uy * 4);
        ctx.lineTo(x - ux * 4 - uy * 3.4, y - uy * 4 + ux * 3.4);
        ctx.lineTo(x - ux * 4 + uy * 3.4, y - uy * 4 - ux * 3.4);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 물체 — 먼 것부터
    const order = items.map((it) => {
      const P = it.t === "p" ? live.current.ps.get(it.id)?.s : null;
      const pos: V3 = P ? [P[0]!, P[1]!, P[2]!] : [it.x, it.y, it.z];
      return { it, pos, d: proj(...pos)[2] };
    });
    order.sort((a, b) => b.d - a.d);
    for (const { it, pos } of order) {
      const isSel = it.id === sel;
      ctx.save();
      if (it.t === "q") {
        const p = proj(...pos);
        const r = Math.max(5, (0.006 * f) / p[2]) * (0.8 + 0.12 * Math.min(4, Math.abs(it.q)));
        const g = ctx.createRadialGradient(p[0] - r * 0.35, p[1] - r * 0.35, r * 0.1, p[0], p[1], r);
        const col = it.q >= 0 ? POS : NEG;
        g.addColorStop(0, "#fff");
        g.addColorStop(0.35, col);
        g.addColorStop(1, col);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.font = `bold ${Math.round(r * 1.2)}px ${MATH}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(it.q >= 0 ? "+" : "−", p[0], p[1] + 0.5);
        if (isSel) selRing(ctx, p[0], p[1], r + 4);
      } else if (it.t === "wire") {
        const d = axisVec(it.ax);
        const off = it.ax === "x" ? it.x : it.ax === "y" ? it.y : it.z;
        const a = proj(it.x + d[0] * (-c - off), it.y + d[1] * (-c - off), it.z + d[2] * (-c - off));
        const b = proj(it.x + d[0] * (c - off), it.y + d[1] * (c - off), it.z + d[2] * (c - off));
        ctx.strokeStyle = isSel ? "#8a4f17" : COPPER;
        ctx.lineWidth = isSel ? 4.5 : 3.2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
        // 전류 방향 화살 (도선 위 세 곳)
        const s = Math.sign(it.I) || 1;
        for (const t of [0.25, 0.5, 0.75]) {
          const p = proj(it.x + d[0] * ((t * 2 - 1) * c - off), it.y + d[1] * ((t * 2 - 1) * c - off), it.z + d[2] * ((t * 2 - 1) * c - off));
          const ux = ((b[0] - a[0]) * s) / Math.hypot(b[0] - a[0], b[1] - a[1]);
          const uy = ((b[1] - a[1]) * s) / Math.hypot(b[0] - a[0], b[1] - a[1]);
          ctx.fillStyle = ORANGE;
          ctx.beginPath();
          ctx.moveTo(p[0] + ux * 7, p[1] + uy * 7);
          ctx.lineTo(p[0] - ux * 5 - uy * 5, p[1] - uy * 5 + ux * 5);
          ctx.lineTo(p[0] - ux * 5 + uy * 5, p[1] - uy * 5 - ux * 5);
          ctx.closePath();
          ctx.fill();
        }
      } else if (it.t === "loop" || it.t === "sol") {
        const rings = it.t === "loop" ? [[it.x, it.y, it.z] as V3] : solRings(it);
        ctx.strokeStyle = isSel ? "#8a4f17" : COPPER;
        ctx.lineWidth = isSel ? 3.4 : 2.4;
        ctx.beginPath();
        if (it.t === "sol") {
          // 나선 한 줄로
          const d = axisVec(it.ax);
          const u: V3 = it.ax === "x" ? [0, 1, 0] : [1, 0, 0];
          const v: V3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
          const N = it.n * 40;
          for (let i = 0; i <= N; i++) {
            const s = -it.L / 2 + (it.L * i) / N;
            const t = (2 * Math.PI * it.n * i) / N;
            const cc = Math.cos(t) * it.R;
            const ss = Math.sin(t) * it.R;
            const p = proj(it.x + d[0] * s + u[0] * cc + v[0] * ss, it.y + d[1] * s + u[1] * cc + v[1] * ss, it.z + d[2] * s + u[2] * cc + v[2] * ss);
            if (i === 0) ctx.moveTo(p[0], p[1]);
            else ctx.lineTo(p[0], p[1]);
          }
        } else
          for (const r0 of rings) {
            const pts = ring(r0[0], r0[1], r0[2], it.ax, it.R);
            pts.forEach((q, i) => {
              const p = proj(...q);
              if (i === 0) ctx.moveTo(p[0], p[1]);
              else ctx.lineTo(p[0], p[1]);
            });
          }
        ctx.stroke();
        // 전류 방향: 고리 위 한 곳에 화살
        const pts = ring(rings[0]![0], rings[0]![1], rings[0]![2], it.ax, it.R, 48);
        const sgn = Math.sign(it.I) || 1;
        for (const i0 of [6, 30]) {
          const p = proj(...pts[i0]!);
          const q = proj(...pts[i0 + sgn]!);
          const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
          const ux = (q[0] - p[0]) / L;
          const uy = (q[1] - p[1]) / L;
          ctx.fillStyle = ORANGE;
          ctx.beginPath();
          ctx.moveTo(p[0] + ux * 7, p[1] + uy * 7);
          ctx.lineTo(p[0] - ux * 5 - uy * 5, p[1] - uy * 5 + ux * 5);
          ctx.lineTo(p[0] - ux * 5 + uy * 5, p[1] - uy * 5 - ux * 5);
          ctx.closePath();
          ctx.fill();
        }
      } else if (it.t === "mag") {
        const d = axisVec(it.ax);
        const hl = MAG_LEN / 2 + 0.004;
        const a = proj(it.x - d[0] * hl, it.y - d[1] * hl, it.z - d[2] * hl);
        const m = proj(it.x, it.y, it.z);
        const b = proj(it.x + d[0] * hl, it.y + d[1] * hl, it.z + d[2] * hl);
        const lw = Math.max(8, (2.2 * MAG_R * f) / m[2]);
        ctx.lineCap = "butt";
        ctx.lineWidth = lw;
        ctx.strokeStyle = NEG;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(m[0], m[1]);
        ctx.stroke();
        ctx.strokeStyle = POS;
        ctx.beginPath();
        ctx.moveTo(m[0], m[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
        ctx.fillStyle = "#fff";
        ctx.font = `bold 11px ${MATH}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("N", (m[0] + b[0] * 2) / 3, (m[1] + b[1] * 2) / 3);
        ctx.fillText("S", (m[0] + a[0] * 2) / 3, (m[1] + a[1] * 2) / 3);
        if (isSel) selRing(ctx, m[0], m[1], Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + 6);
      } else if (it.t === "p") {
        const L = live.current.ps.get(it.id);
        const col = it.q >= 0 ? ORANGE : NEG;
        if (L && L.trail.length > 3) {
          ctx.strokeStyle = it.q >= 0 ? "rgba(226,115,63,0.7)" : "rgba(47,109,181,0.7)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          for (let k = 0; k < L.trail.length; k += 3) {
            const p = proj(L.trail[k]!, L.trail[k + 1]!, L.trail[k + 2]!);
            if (k === 0) ctx.moveTo(p[0], p[1]);
            else ctx.lineTo(p[0], p[1]);
          }
          const p = proj(...pos);
          ctx.lineTo(p[0], p[1]);
          ctx.stroke();
        }
        const p = proj(...pos);
        // 바닥 그림자 — 깊이를 읽기 쉽게
        const sh = proj(pos[0], -c, pos[2]);
        ctx.fillStyle = "rgba(0,0,0,0.12)";
        ctx.beginPath();
        ctx.ellipse(sh[0], sh[1], 5, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
        const r = 5.5;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        // 처음 속도 (멈춰 있을 때)
        if (!playing && live.current.t === 0) {
          const v = Math.hypot(it.vx, it.vy, it.vz);
          if (v > 0) {
            const k = 0.03 / v;
            const q = proj(pos[0] + it.vx * k, pos[1] + it.vy * k, pos[2] + it.vz * k);
            ctx.strokeStyle = "#2563EB";
            ctx.fillStyle = "#2563EB";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(p[0], p[1]);
            ctx.lineTo(q[0], q[1]);
            ctx.stroke();
          }
        }
        if (isSel) selRing(ctx, p[0], p[1], r + 4);
      }
      ctx.restore();
    }
  };
  // 그림은 상태가 바뀔 때마다 다시 (재생 중에는 useLoop가)
  useEffect(() => {
    draw();
  });

  // ───── 고르기 · 끌기 · 돌리기
  const pick = (mx: number, my: number): number | null => {
    const { proj } = camera(cam.current.yaw, cam.current.pitch, cam.current.zoom, w, h);
    let best: number | null = null;
    let bd = 16;
    const near = (id: number, px: number, py: number) => {
      const d = Math.hypot(px - mx, py - my);
      if (d < bd) {
        bd = d;
        best = id;
      }
    };
    for (const it of items) {
      if (it.t === "p") {
        const s = live.current.ps.get(it.id)?.s;
        const p = s ? proj(s[0]!, s[1]!, s[2]!) : proj(it.x, it.y, it.z);
        near(it.id, p[0], p[1]);
      } else if (it.t === "wire") {
        const d = axisVec(it.ax);
        for (let t = -1; t <= 1; t += 0.1) {
          const p = proj(it.x + d[0] * (t * HALF - (it.ax === "x" ? it.x : 0)), it.y + d[1] * (t * HALF - (it.ax === "y" ? it.y : 0)), it.z + d[2] * (t * HALF - (it.ax === "z" ? it.z : 0)));
          near(it.id, p[0], p[1]);
        }
      } else if (it.t === "loop" || it.t === "sol") {
        const p = proj(it.x, it.y, it.z);
        near(it.id, p[0], p[1]);
        for (const q of ring(it.x, it.y, it.z, it.ax, it.R, 16)) {
          const pp = proj(...q);
          near(it.id, pp[0], pp[1]);
        }
      } else {
        const p = proj(it.x, it.y, it.z);
        near(it.id, p[0], p[1]);
      }
    }
    return best;
  };

  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ mode: "orbit" | "move" | "pinch"; id?: number; x: number; y: number; moved: boolean; d0?: number; z0?: number; base?: Obj3[] } | null>(null);
  const local = (e: RPointerEvent) => {
    const r = cv.current!.getBoundingClientRect();
    // 노트 확대에도 맞게 (CSS 크기 대비)
    return { x: ((e.clientX - r.left) * w) / (r.width || 1), y: ((e.clientY - r.top) * h) / (r.height || 1) };
  };
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = local(e);
    ptrs.current.set(e.pointerId, p);
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      drag.current = { mode: "pinch", x: 0, y: 0, moved: true, d0: Math.hypot(a!.x - b!.x, a!.y - b!.y), z0: cam.current.zoom };
      setWork(null);
      return;
    }
    const id = pick(p.x, p.y);
    setSel(id);
    // 재생 중 입자는 끌지 않는다 (처음 자리로 돌린 뒤 옮기기)
    const it = items.find((q) => q.id === id);
    if (id !== null && !(it?.t === "p" && live.current.t > 0)) drag.current = { mode: "move", id, x: p.x, y: p.y, moved: false, base: structuredClone(st.items) };
    else drag.current = { mode: "orbit", x: p.x, y: p.y, moved: false };
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    const g = drag.current;
    if (!g) return;
    const p = local(e);
    if (ptrs.current.has(e.pointerId)) ptrs.current.set(e.pointerId, p);
    if (g.mode === "pinch") {
      const [a, b] = [...ptrs.current.values()];
      if (!a || !b) return;
      cam.current.zoom = Math.max(0.5, Math.min(3, (g.z0! * Math.hypot(a.x - b.x, a.y - b.y)) / (g.d0 || 1)));
      draw();
      return;
    }
    const dx = p.x - g.x;
    const dy = p.y - g.y;
    if (!g.moved && Math.hypot(dx, dy) < 3) return;
    g.moved = true;
    if (g.mode === "orbit") {
      cam.current.yaw += dx * 0.009;
      cam.current.pitch = Math.max(-1.45, Math.min(1.45, cam.current.pitch + dy * 0.007));
      g.x = p.x;
      g.y = p.y;
      draw();
      return;
    }
    // 화면과 나란한 면에서 옮기기
    const { f, right, up, proj } = camera(cam.current.yaw, cam.current.pitch, cam.current.zoom, w, h);
    const base = g.base!.find((q) => q.id === g.id);
    if (!base) return;
    const depth = proj(base.x, base.y, base.z)[2];
    const k = depth / f;
    const nx = clampBox(base.x + (right[0] * dx - up[0] * dy) * k);
    const ny = clampBox(base.y + (right[1] * dx - up[1] * dy) * k);
    const nz = clampBox(base.z + (right[2] * dx - up[2] * dy) * k);
    const next = g.base!.map((q) => (q.id === g.id ? { ...q, x: nx, y: ny, z: nz } : q));
    if (base.t === "p") live.current = newLive3({ items: next, E0: st.E0, B0: st.B0 });
    setWork(next);
  };
  const onUp = (e: RPointerEvent<HTMLCanvasElement>) => {
    ptrs.current.delete(e.pointerId);
    const g = drag.current;
    if (!g) return;
    if (g.mode === "pinch") {
      if (ptrs.current.size === 0) {
        drag.current = null;
        set({ zoom: cam.current.zoom });
      }
      return;
    }
    drag.current = null;
    if (g.mode === "orbit") {
      // 시점은 되돌리기 칸을 따로 만들지 않고, 다음 저장에 함께 실린다
      if (g.moved) set({ yaw: cam.current.yaw, pitch: cam.current.pitch });
      return;
    }
    if (g.moved && work) {
      set({ items: work, yaw: cam.current.yaw, pitch: cam.current.pitch }, tr("옮기기", "Move"));
      setWork(null);
    }
  };

  // 휠 확대 — 상자 안에서만 (페이지가 같이 움직이지 않게 passive 아님)
  useEffect(() => {
    const c = cv.current;
    if (!c || !interactive) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      cam.current.zoom = Math.max(0.5, Math.min(3, cam.current.zoom * Math.exp(-e.deltaY * 0.0015)));
      draw();
      window.clearTimeout(wheelT.current);
      wheelT.current = window.setTimeout(() => set({ zoom: cam.current.zoom }), 250);
    };
    c.addEventListener("wheel", onWheel, { passive: false });
    return () => c.removeEventListener("wheel", onWheel);
  });
  const wheelT = useRef(0);
  useEffect(() => () => window.clearTimeout(wheelT.current), []);

  // ───── 바꾸기
  const selItem = items.find((q) => q.id === sel) ?? null;
  const save = (next: Obj3[], label: string) => set({ items: next, yaw: cam.current.yaw, pitch: cam.current.pitch, zoom: cam.current.zoom }, label);
  const remove = () => {
    if (!selItem) return;
    setSel(null);
    save(st.items.filter((q) => q.id !== selItem.id), tr("지우기", "Delete"));
  };
  useDeleteKey(box, () => interactive && !!selItem && !work, remove);
  const patchSel = (patch: Partial<Obj3>, done: boolean, label: string) => {
    if (!selItem) return;
    const next = st.items.map((q) => (q.id === selItem.id ? ({ ...q, ...patch } as Obj3) : q));
    if (done) {
      setWork(null);
      save(next, label);
    } else setWork(next);
  };
  const add = (k: string) => {
    const id = st.items.reduce((m, q) => Math.max(m, q.id), 0) + 1;
    // 겹치지 않게 조금씩 비켜 놓기
    const o = ((st.items.length % 5) - 2) * 0.02;
    const it: Obj3 | null =
      k === "q+" ? { t: "q", id, x: o, y: 0.03, z: 0, q: 2 }
      : k === "q-" ? { t: "q", id, x: o, y: -0.03, z: 0, q: -2 }
      : k === "wire" ? { t: "wire", id, x: o, y: 0, z: 0, ax: "y", I: 20 }
      : k === "loop" ? { t: "loop", id, x: 0, y: o, z: 0, ax: "y", R: 0.03, I: 30 }
      : k === "sol" ? { t: "sol", id, x: 0, y: o, z: 0, ax: "x", R: 0.022, L: 0.08, n: 8, I: 8 }
      : k === "mag" ? { t: "mag", id, x: o, y: 0.04, z: 0, ax: "x", s: 1 }
      : k === "p+" ? { t: "p", id, x: -0.06, y: o, z: 0, vx: 20, vy: 0, vz: 5, q: 1, m: 1 }
      : k === "p-" ? { t: "p", id, x: -0.06, y: o, z: 0, vx: 20, vy: 0, vz: 5, q: -1, m: 1 }
      : null;
    if (!it) return;
    setSel(id);
    save([...st.items, it], tr("놓기", "Add"));
  };
  const reset = () => {
    setPlaying(false);
    live.current = newLive3(world());
    redraw();
  };

  // ───── 읽기 칸
  const info = (() => {
    const L: ReactElement[] = [];
    const out = new Float64Array(3);
    if (selItem?.t === "wire") L.push(<Line key="w">I = {Math.abs(selItem.I)} A · B(2 cm) = {sci(((MU0 * Math.abs(selItem.I)) / (2 * Math.PI * 0.02)) * 1e3, 3)} mT</Line>);
    else if (selItem?.t === "loop") L.push(<Line key="l">{tr("B(중심)", "B(centre)")} = μ₀I/2R = {sci(((MU0 * Math.abs(selItem.I)) / (2 * selItem.R)) * 1e3, 3)} mT</Line>);
    else if (selItem?.t === "sol") {
      b3({ items: [selItem], E0: [0, 0, 0], B0: [0, 0, 0] }, selItem.x, selItem.y, selItem.z, out);
      const n = selItem.n / selItem.L;
      L.push(<Line key="s">{tr("B(안)", "B(inside)")} = {sci(Math.hypot(out[0]!, out[1]!, out[2]!) * 1e3, 3)} mT</Line>);
      L.push(<Line key="s2" dim>μ₀nI = {sci(MU0 * n * Math.abs(selItem.I) * 1e3, 3)} mT ({tr("무한히 길면", "if infinitely long")})</Line>);
    } else if (selItem?.t === "q") L.push(<Line key="q">q = {selItem.q} nC</Line>);
    else if (selItem?.t === "p" || (!selItem && hasParticles)) {
      const p = (selItem ?? items.find((q) => q.t === "p")) as Extract<Obj3, { t: "p" }>;
      const s = live.current.ps.get(p.id)?.s;
      if (s) {
        b3(world(), s[0]!, s[1]!, s[2]!, out);
        const B = Math.hypot(out[0]!, out[1]!, out[2]!);
        const v = Math.hypot(s[3]!, s[4]!, s[5]!);
        const vpar = B > 0 ? Math.abs(s[3]! * out[0]! + s[4]! * out[1]! + s[5]! * out[2]!) / B : 0;
        const vperp = Math.sqrt(Math.max(0, v * v - vpar * vpar));
        L.push(<Line key="v">|v| = {sci(v, 3)} m/s</Line>);
        if (B > 0) L.push(<Line key="r">r = mv⊥/|q|B = {sci(((p.m * 1e-15 * vperp) / (Math.abs(p.q) * 1e-9 * B)) * 100, 3)} cm</Line>);
        if (st.E0.some((x) => x !== 0) && B > 0) L.push(<Line key="d" dim>E/B = {sci(Math.hypot(...st.E0) / B, 3)} m/s</Line>);
      }
    }
    if (!L.length) return null;
    return <div style={readout}>{L}</div>;
  })();

  const exKey = (st.ex ?? "") as Preset3;
  const note = EX_NOTE[exKey] ?? (["끌어서 돌려 보고, 휠·두 손가락으로 확대해요. 물체를 끌면 화면과 나란한 면에서 움직입니다.", "Drag to orbit, wheel or pinch to zoom. Dragging an object moves it in the plane facing you."] as [string, string]);
  const slowLabel = `×${sci(10 ** st.slow, 2)}`;

  return (
    <>
      <div style={bar}>
        <Presets
          label={tr("예시 고르기", "Examples")}
          items={PRESETS3.map((k) => [k, tr(...PRESET_NAME[k])] as [string, string])}
          onPick={(k) => {
            const p = preset3(k as Preset3);
            setSel(null);
            setPlaying(false);
            setWork(null);
            set({ items: p.items, E0: p.E0, B0: p.B0, ex: k, eOn: true, bOn: true }, tr("예시 고르기", "Load example"));
          }}
        />
        <Presets
          label={tr("+ 놓기", "+ Add")}
          items={[
            ["q+", tr("+ 전하", "+ charge")],
            ["q-", tr("− 전하", "− charge")],
            ["wire", tr("직선 도선", "Straight wire")],
            ["loop", tr("원형 고리", "Current loop")],
            ["sol", tr("솔레노이드", "Solenoid")],
            ["mag", tr("막대자석", "Bar magnet")],
            ["p+", tr("+ 입자", "+ particle")],
            ["p-", tr("− 입자", "− particle")],
          ]}
          onPick={add}
        />
        {hasParticles && (
          <>
            <Btn onClick={() => setPlaying((v) => !v)} title={playing ? tr("멈춤", "Pause") : tr("재생", "Play")}>
              {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? tr("멈춤", "Pause") : tr("재생", "Play")}
            </Btn>
            <Btn onClick={reset} title={tr("처음으로", "Reset")}>
              <RotateCcw size={14} /> {tr("처음으로", "Reset")}
            </Btn>
          </>
        )}
        <Toggle on={st.eOn} onClick={() => set({ eOn: !st.eOn }, tr("전기력선", "Electric field lines"))}>{tr("전기력선", "E lines")}</Toggle>
        <Toggle on={st.bOn} onClick={() => set({ bOn: !st.bOn }, tr("자기력선", "Magnetic field lines"))}>{tr("자기력선", "B lines")}</Toggle>
        <Btn onClick={() => (setSel(null), setPlaying(false), set({ items: [], E0: [0, 0, 0], B0: [0, 0, 0], ex: undefined }, tr("모두 지우기", "Clear all")))} disabled={!st.items.length && !st.E0.some(Boolean) && !st.B0.some(Boolean)}>
          {tr("모두 지우기", "Clear all")}
        </Btn>
      </div>
      <div ref={box} style={stage}>
        <canvas
          ref={cv}
          data-own-pinch=""
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          style={{ display: "block", width: "100%", height: "100%", touchAction: "none", cursor: interactive ? "grab" : undefined, pointerEvents: interactive ? "auto" : "none" }}
        />
        {info}
        {selItem && (
          <div style={{ position: "absolute", right: 6, top: 6, display: "flex", gap: 6, alignItems: "center", fontSize: 12, color: INK }}>
            <span style={{ background: "rgba(255,255,255,0.8)", padding: "1px 4px", borderRadius: 4 }}>{itemName(selItem)}</span>
            {selItem.t !== "q" && selItem.t !== "p" && (
              <Btn
                title={tr("축 방향 바꾸기", "Change axis")}
                onClick={() => {
                  const ax = AX_NAME[(AX_NAME.indexOf((selItem as { ax: Axis }).ax) + 1) % 3]!;
                  patchSel({ ax } as Partial<Obj3>, true, tr("방향", "Axis"));
                }}
              >
                {tr("축", "Axis")} {(selItem as { ax: Axis }).ax}
              </Btn>
            )}
            <Btn onClick={remove} title={tr("지우기 (Delete)", "Delete (Delete key)")}>
              {tr("지우기", "Delete")}
            </Btn>
          </div>
        )}
      </div>
      <div style={sliders(2)}>
        {hasParticles && <Slider label="t" name={tr("시간 빠르기", "Time scale")} value={st.slow} min={-4} max={-1} step={0.1} show={slowLabel} onSlide={(v, done) => set({ slow: Math.round(v * 10) / 10 }, done ? tr("시간 빠르기", "Time scale") : undefined)} />}
        {hasParticles && (
          <Slider label="B" name={tr("균일한 B (위쪽)", "Uniform B (up)")} value={st.B0[1] * 1e3} min={-2} max={2} step={0.05} show={`${(st.B0[1] * 1e3).toFixed(2)} mT`} onSlide={(v, done) => set({ B0: [st.B0[0], v * 1e-3, st.B0[2]] }, done ? tr("균일한 B", "Uniform B") : undefined)} />
        )}
        {hasParticles && (
          <Slider label="E" name={tr("균일한 E (앞쪽)", "Uniform E (towards you)")} value={st.E0[2] * 1e3} min={-30} max={30} step={1} show={`${(st.E0[2] * 1e3).toFixed(0)} mV/m`} onSlide={(v, done) => set({ E0: [st.E0[0], st.E0[1], v * 1e-3] }, done ? tr("균일한 E", "Uniform E") : undefined)} />
        )}
        {(selItem?.t === "q" || selItem?.t === "p") && (
          <Slider label="q" name={tr("전하량", "Charge")} value={selItem.q} min={-5} max={5} step={0.5} show={`${selItem.q} nC`} onSlide={(v, done) => patchSel({ q: v === 0 ? 0.5 : v }, done, tr("전하량", "Charge"))} />
        )}
        {selItem?.t === "p" && (
          <Slider label="v" name={tr("처음 속력", "Initial speed")} value={Math.hypot(selItem.vx, selItem.vy, selItem.vz)} min={0} max={60} step={1} show={`${Math.round(Math.hypot(selItem.vx, selItem.vy, selItem.vz))} m/s`} onSlide={(v, done) => {
            const s0 = Math.hypot(selItem.vx, selItem.vy, selItem.vz);
            const k = s0 > 0 ? v / s0 : 0;
            patchSel(s0 > 0 ? { vx: selItem.vx * k, vy: selItem.vy * k, vz: selItem.vz * k } : { vx: v }, done, tr("속력", "Speed"));
          }} />
        )}
        {(selItem?.t === "wire" || selItem?.t === "loop" || selItem?.t === "sol") && (
          <Slider label="I" name={tr("전류", "Current")} value={selItem.I} min={-40} max={40} step={1} show={`${selItem.I} A`} onSlide={(v, done) => patchSel({ I: v }, done, tr("전류", "Current"))} />
        )}
        {(selItem?.t === "loop" || selItem?.t === "sol") && (
          <Slider label="R" name={tr("반지름", "Radius")} value={selItem.R * 100} min={1} max={6} step={0.1} show={`${(selItem.R * 100).toFixed(1)} cm`} onSlide={(v, done) => patchSel({ R: v / 100 }, done, tr("반지름", "Radius"))} />
        )}
        {selItem?.t === "sol" && <Slider label="n" name={tr("감은 수", "Turns")} value={selItem.n} min={2} max={24} step={1} show={`${selItem.n}`} onSlide={(v, done) => patchSel({ n: v }, done, tr("감은 수", "Turns"))} />}
        {selItem?.t === "mag" && <Slider label="m" name={tr("자석 세기", "Magnet strength")} value={selItem.s} min={-3} max={3} step={0.1} show={`×${selItem.s.toFixed(1)}`} onSlide={(v, done) => patchSel({ s: v }, done, tr("자석 세기", "Magnet strength"))} />}
      </div>
      <Note style={{ margin: 0 }}>
        {tr(...note)} {tr("끌어 돌리기 · 휠/두 손가락 확대 · 고른 것은 Delete 키로 지우기.", "Drag to orbit · wheel/pinch to zoom · Delete key removes the selection.")}
      </Note>
    </>
  );
}

function selRing(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.strokeStyle = "#2563EB";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}
