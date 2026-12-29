import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import type { RespState } from "./state";
import { K, narrow, Note, Num, Pills, PlayBtn, Readout, ResetBtn, TogglePill, Controls, useTick, type ViewProps } from "../kit";
import { stages, tally } from "./respiration";

/**
 * 세포 호흡 — 해당 과정(세포질) → 피루브산 산화 → TCA 회로 → 전자 전달계(미토콘드리아).
 * 진행 u(0…단계 수)를 재생하거나 단계를 눌러 옮긴다. 장부는 respiration.ts (시험 있음).
 * 재생 중 u는 앱 안에서만 바뀌고 멈출 때 한 번 기록한다.
 */


const CYTO = "#F6F8FB";
const MATRIX = "#FFF4EC";
const IMS = "#FDE9DC";
const C_BEAD = "#3F3F46";

const txt = (size = 11, fill: string = K.ink, weight = 400) => ({ fontSize: size, fill, fontWeight: weight, paintOrder: "stroke" as const, stroke: "#fff", strokeWidth: 3 });

function beads(n: number, x: number, y: number, key: string, r = 4.2) {
  return Array.from({ length: n }, (_, i) => <circle key={`${key}${i}`} cx={x + (i - (n - 1) / 2) * (r * 2.3)} cy={y} r={r} fill={C_BEAD} />);
}

function Bubble({ x, y, label, o = 1 }: { x: number; y: number; label: string; o?: number }) {
  return (
    <g opacity={o}>
      <circle cx={x} cy={y} r={11} fill="#fff" stroke={K.grey} />
      <text x={x} y={y + 3.5} textAnchor="middle" style={{ fontSize: 9, fill: K.ink }}>
        {label}
      </text>
    </g>
  );
}

function Diagram({ W, st, u, t }: { W: number; st: RespState; u: number; t: number }) {
  const nar = narrow(W);
  const H = nar ? 390 : 310;
  // 영역
  const cyto = nar ? { x: 0, y: 0, w: W, h: 128 } : { x: 0, y: 0, w: W * 0.32, h: H };
  const mito = nar ? { x: 6, y: 140, w: W - 12, h: H - 148 } : { x: W * 0.34, y: 14, w: W * 0.66 - 8, h: H - 28 };
  const k0 = Math.max(0, Math.min(1, u)); // 해당 과정 진행
  const k1 = Math.max(0, Math.min(1, u - 1));
  const k2 = Math.max(0, Math.min(1, u - 2));
  const on = (i: number) => u > i && u <= i + 1;
  // 해당 과정 그림
  const gx = nar ? W * 0.3 : cyto.w / 2;
  const gy0 = nar ? 46 : 52;
  const gy1 = nar ? 96 : 150;
  const split = k0 * (nar ? 0 : 1);
  const pyrY = gy0 + (gy1 - gy0) * k0;
  const ferm = !st.o2;
  const glucose =
    k0 < 0.5 ? (
      <g>{beads(6, gx, gy0 + (gy1 - gy0) * k0 * 0.5, "g")}</g>
    ) : (
      <g>
        {beads(3, gx - 22 - split * 6, pyrY, "p1")}
        {beads(3, gx + 22 + split * 6, pyrY, "p2")}
      </g>
    );
  // 미토콘드리아
  const mcx = mito.x + mito.w / 2;
  const mcy = mito.y + mito.h / 2;
  const rx = mito.w / 2;
  const ry = mito.h / 2;
  const inner = (() => {
    // 주름진 내막 (크리스타)
    const n = 120;
    const pts: string[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const wob = 1 - 0.1 - 0.06 * Math.max(0, Math.sin(a * 9));
      pts.push(`${(mcx + Math.cos(a) * rx * wob).toFixed(1)},${(mcy + Math.sin(a) * ry * wob).toFixed(1)}`);
    }
    return `M${pts.join("L")}Z`;
  })();
  // TCA 회로
  const tcx = nar ? mcx + rx * 0.1 : mcx + rx * 0.08;
  const tcy = mcy - ry * 0.12;
  const tr0 = Math.min(rx * 0.26, ry * 0.36, 52);
  const linkX = mito.x + rx * 0.42;
  const linkY = tcy - tr0 * 0.2;
  // 전자 전달계 (아래 내막 쪽)
  const ey = mcy + ry * 0.62;
  const ex0 = mcx - rx * 0.52;
  const ex1 = mcx + rx * 0.5;
  const cx = [0, 1, 2, 3, 4].map((i) => ex0 + ((ex1 - ex0) * i) / 4);
  const names = ["I", "II", "III", "IV", "ATP"];
  const cols = [K.blue, K.teal, K.purple, K.green, K.pink];
  const eu = (t * 0.6) % 1;
  const eDot = on(3) ? (eu < 0.33 ? cx[0]! + (cx[2]! - cx[0]!) * (eu / 0.33) : eu < 0.66 ? cx[2]! + (cx[3]! - cx[2]!) * ((eu - 0.33) / 0.33) : null) : null;
  return (
    <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("세포 호흡 과정", "Cellular respiration")}>
      <rect x={cyto.x} y={cyto.y} width={cyto.w} height={cyto.h} fill={CYTO} rx={12} />
      <text x={cyto.x + 8} y={cyto.y + 16} style={{ fontSize: 10.5, fill: K.grey }}>
        {tr("세포질", "Cytoplasm")}
      </text>
      {/* 해당 과정 */}
      <g opacity={u <= 1 || ferm ? 1 : 0.55}>
        <text x={gx} y={gy0 - 12} textAnchor="middle" style={txt(11, K.ink, 600)}>
          {tr("포도당 (6C)", "Glucose (6C)")}
        </text>
        <line x1={gx} x2={gx} y1={gy0 + 8} y2={gy1 - 10} stroke={K.grey} strokeDasharray="3 3" />
        {glucose}
        <text x={gx} y={gy1 + 22} textAnchor="middle" style={txt(11, K.ink, 600)}>
          {tr("피루브산 (3C) ×2", "Pyruvate (3C) ×2")}
        </text>
        {k0 > 0.3 && (
          <text x={nar ? gx + 52 : gx} y={nar ? gy0 + 24 : (gy0 + gy1) / 2 + 4} textAnchor={nar ? "start" : "middle"} style={txt(10.5, K.orange, 600)}>
            +2 ATP · +2 NADH
          </text>
        )}
      </g>
      {/* 발효 */}
      {ferm && (
        <g opacity={u > 1 ? 1 : 0.25}>
          {(() => {
            const fx = nar ? W * 0.68 : gx;
            const fy = nar ? 60 : gy1 + 80;
            const k = k1;
            return (
              <>
                {!nar && <line x1={gx} x2={gx} y1={gy1 + 30} y2={fy - 18} stroke={K.ink} markerEnd="url(#rsA)" />}
                {nar && <line x1={gx + 60} x2={fx - 54} y1={gy1} y2={fy} stroke={K.ink} markerEnd="url(#rsA)" />}
                <text x={fx} y={fy} textAnchor="middle" style={txt(11.5, K.purple, 650)}>
                  {st.ferment === "lactate" ? tr("젖산 ×2", "Lactate ×2") : tr("에탄올 + CO₂ ×2", "Ethanol + CO₂ ×2")}
                </text>
                <text x={fx} y={fy + 16} textAnchor="middle" style={txt(10.5, K.grey)}>
                  {tr("NADH → NAD⁺ (재사용)", "NADH → NAD⁺ (recycled)")}
                </text>
                {st.ferment === "ethanol" && k > 0 && k < 1 && <Bubble x={fx + 50} y={fy - 14 - k * 20} label="CO₂" o={1 - k} />}
              </>
            );
          })()}
        </g>
      )}
      <defs>
        <marker id="rsA" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={K.ink} />
        </marker>
      </defs>
      {/* 미토콘드리아 */}
      <g opacity={ferm ? 0.3 : 1}>
        <ellipse cx={mcx} cy={mcy} rx={rx} ry={ry} fill={IMS} stroke={K.orange} strokeWidth={1.6} />
        <path d={inner} fill={MATRIX} stroke={K.orange} strokeWidth={1.2} />
        <text x={mcx} y={mito.y + 13} textAnchor="middle" style={{ fontSize: 10.5, fill: K.grey }}>
          {tr("미토콘드리아", "Mitochondrion")}
        </text>
        {/* 피루브산 → 아세틸 CoA */}
        {!ferm && (
          <line x1={nar ? gx : cyto.w - 6} y1={nar ? gy1 + 30 : gy1} x2={nar ? linkX : linkX - 26} y2={nar ? linkY - 12 : linkY} stroke={K.ink} markerEnd="url(#rsA)" strokeOpacity={0.6} />
        )}
        <g opacity={on(1) || u > 2 ? 1 : 0.45}>
          {k1 < 0.6 ? beads(3, linkX, linkY, "l", 3.8) : beads(2, linkX, linkY, "a", 3.8)}
          <text x={linkX} y={linkY + 18} textAnchor="middle" style={txt(10.5, K.ink)}>
            {k1 < 0.6 ? tr("피루브산", "Pyruvate") : tr("아세틸 CoA", "Acetyl-CoA")}
          </text>
          {on(1) && k1 > 0.5 && <Bubble x={linkX + 8} y={linkY - 18 - (k1 - 0.5) * 30} label="CO₂" o={1.4 - k1} />}
        </g>
        {/* TCA 회로 */}
        <g opacity={on(2) || u > 3 ? 1 : 0.45}>
          <circle cx={tcx} cy={tcy} r={tr0} fill="none" stroke={K.orange} strokeWidth={2} strokeOpacity={0.5} />
          <text x={tcx} y={tcy + 4} textAnchor="middle" style={txt(nar ? 10.5 : 11.5, K.orange, 650)}>
            TCA
          </text>
          {!nar && (
            <>
              <text x={tcx} y={tcy - tr0 - 6} textAnchor="middle" style={txt(10, K.grey)}>
                {tr("시트르산 (6C)", "Citrate (6C)")}
              </text>
              <text x={tcx - tr0 * 0.72 - 4} y={tcy + tr0 * 0.72 + 12} textAnchor="end" style={txt(10, K.grey)}>
                {tr("옥살아세트산 (4C)", "Oxaloacetate (4C)")}
              </text>
            </>
          )}
          {on(2) &&
            [0, 1].map((i) => {
              const a = -Math.PI / 2 + (k2 * 2 + i * 0.5) * Math.PI * 2;
              return <circle key={i} cx={tcx + Math.cos(a) * tr0} cy={tcy + Math.sin(a) * tr0} r={4.2} fill={C_BEAD} />;
            })}
          {on(2) && <Bubble x={tcx + tr0 + 16} y={tcy - 10 - ((k2 * 4) % 1) * 24} label="CO₂" o={1 - ((k2 * 4) % 1)} />}
          {u > 2.2 && (
            <text x={tcx} y={tcy + tr0 + 16} textAnchor="middle" style={txt(10.5, K.orange, 600)}>
              {nar ? "NADH · FADH₂ · ATP" : "NADH ×6 · FADH₂ ×2 · ATP ×2"}
            </text>
          )}
        </g>
        {/* 전자 전달계 */}
        <g opacity={on(3) || u >= 4 ? 1 : 0.45}>
          <line x1={ex0 - 18} x2={ex1 + 18} y1={ey} y2={ey} stroke={K.orange} strokeWidth={6} strokeOpacity={0.25} />
          {cx.map((x, i) => (
            <g key={i}>
              <rect x={x - (nar ? 12 : 15)} y={ey - 14} width={nar ? 24 : 30} height={28} rx={7} fill="#fff" stroke={cols[i]} strokeWidth={1.4} />
              <text x={x} y={ey + 4} textAnchor="middle" style={{ fontSize: nar ? 9 : 10.5, fill: cols[i], fontWeight: 650 }}>
                {names[i]}
              </text>
            </g>
          ))}
          {eDot !== null && <circle cx={eDot} cy={ey - 20} r={4} fill="#F2B705" />}
          {on(3) &&
            [0, 2, 3].map((i, j) => {
              const k = (t * 0.8 + j / 3) % 1;
              return (
                <text key={i} x={cx[i]! + 6} y={ey - 18 + k * 40} style={{ fontSize: 9.5, fill: K.red, fontWeight: 600 }} opacity={1 - k}>
                  H⁺
                </text>
              );
            })}
          {on(3) && (
            <text x={cx[4]! + 6} y={ey + 22 - ((t * 0.8) % 1) * 40} style={{ fontSize: 9.5, fill: K.red, fontWeight: 600 }}>
              H⁺
            </text>
          )}
          {/* 막 사이 공간에 쌓인 H⁺ (전자 전달계가 퍼 올린 만큼) */}
          {Array.from({ length: Math.round(Math.max(0, Math.min(1, u - 3)) * 9) }, (_, i) => {
            const a = Math.PI * (0.12 + (i / 9) * 0.76);
            return (
              <text key={`ims${i}`} x={mcx + Math.cos(a) * rx * 0.95 - 6} y={mcy + Math.sin(a) * ry * 0.95 + 3} style={{ fontSize: 9.5, fill: K.red, fontWeight: 600 }}>
                H⁺
              </text>
            );
          })}
          <text x={cx[3]!} y={ey + 28} textAnchor="middle" style={txt(10, K.green)}>
            {"O₂→H₂O"}
          </text>
        </g>
      </g>
      {ferm && (
        <text x={mcx} y={mcy + 4} textAnchor="middle" style={txt(13, K.red, 650)}>
          {tr("O₂ 없음", "No O₂")}
        </text>
      )}
    </svg>
  );
}

export default function RespirationView({ st, set, W, interactive }: ViewProps<RespState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const list = stages(st.o2, st.shuttle, st.ferment);
  const n = list.length;
  const [u, setU] = useState(st.u);
  const [t, setT] = useState(0);
  const uRef = useRef(u);
  uRef.current = u;
  useEffect(() => setU(Math.min(st.u, n)), [st.u, n]);
  useTick(true, root, (dt) => {
    setT((x) => x + dt);
    if (!st.play) return;
    const nu = Math.min(n, uRef.current + dt * 0.3);
    uRef.current = nu;
    setU(nu);
    if (nu >= n) set({ play: false, u: n }, true, tr("세포 호흡 재생", "Play respiration"));
  });
  const tl = tally(list, u);
  const cur = Math.min(n - 1, Math.floor(u));
  const r = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? Math.round(v) : v.toFixed(1));
  return (
    <div ref={root}>
      <Diagram W={W} st={st} u={u} t={t} />
      <Pills
        label={tr("단계", "Stage")}
        value={u <= 0 ? -1 : cur}
        onChange={(i) => set({ u: i + 1, play: false }, true, tr("단계 고르기", "Pick stage"))}
        options={list.map((s, i) => ({ v: i, label: `${i + 1}. ${tr(s.ko, s.en)}` }))}
      />
      <Readout style={{ fontSize: 13 }}>
        {"ATP "}
        <Num color={K.orange}>{r(tl.atp)}</Num>
        {" · NADH "}
        <Num color={K.blue}>{r(tl.nadh)}</Num>
        {st.o2 && (
          <>
            {" · FADH₂ "}
            <Num color={K.teal}>{r(tl.fadh2)}</Num>
          </>
        )}
        {" · CO₂ "}
        <Num>{r(tl.co2)}</Num>
        {st.o2 && (
          <>
            {" · O₂ "}
            <Num>{r(tl.o2)}</Num>
          </>
        )}
      </Readout>
      <Controls>
        <PlayBtn
          on={st.play}
          disabled={!interactive}
          onClick={() => (st.play ? set({ play: false, u: uRef.current }, true, tr("멈추기", "Pause")) : set({ play: true, u: uRef.current >= n ? 0 : uRef.current }, true, tr("재생", "Play")))}
        />
        <ResetBtn disabled={!interactive} onClick={() => set({ u: 0, play: false }, true, tr("처음부터", "Reset"))} />
        <TogglePill on={st.o2} onClick={() => set({ o2: !st.o2, u: 0, play: true }, true, tr("산소 바꾸기", "Toggle oxygen"))}>
          {st.o2 ? tr("산소 있음", "With O₂") : tr("산소 없음", "No O₂")}
        </TogglePill>
        {st.o2 ? (
          <TogglePill on={st.shuttle === "g3p"} onClick={() => set({ shuttle: st.shuttle === "malate" ? "g3p" : "malate" }, true, tr("셔틀 바꾸기", "Change shuttle"))} title={tr("해당 과정 NADH를 미토콘드리아로 옮기는 셔틀", "Shuttle that carries glycolytic NADH into the mitochondrion")}>
            {st.shuttle === "malate" ? tr("말산 셔틀", "Malate shuttle") : tr("G3P 셔틀", "G3P shuttle")}
          </TogglePill>
        ) : (
          <TogglePill on={st.ferment === "ethanol"} onClick={() => set({ ferment: st.ferment === "lactate" ? "ethanol" : "lactate" }, true, tr("발효 바꾸기", "Change fermentation"))}>
            {st.ferment === "lactate" ? tr("젖산 발효", "Lactic acid") : tr("알코올 발효", "Alcoholic")}
          </TogglePill>
        )}
      </Controls>
      <Note>
        {st.o2
          ? tr(
              "포도당 1개는 해당 과정에서 피루브산 2개로 쪼개지고, 미토콘드리아에서 CO₂ 6개로 완전히 분해된다. 이때 나온 NADH·FADH₂의 전자가 전자 전달계를 지나며 H⁺를 막 사이 공간으로 퍼 올리고, H⁺가 ATP 합성효소로 돌아오며 ATP 대부분을 만든다. 마지막 전자 받개는 O₂ (→ H₂O). 합계 약 30–32 ATP.",
              "Glycolysis splits one glucose into two pyruvates; the mitochondrion then breaks them down completely to 6 CO₂. Electrons from NADH and FADH₂ pass down the electron transport chain, pumping H⁺ into the intermembrane space, and H⁺ flowing back through ATP synthase makes most of the ATP. O₂ is the final electron acceptor (→ H₂O). About 30–32 ATP in total.",
            )
          : tr(
              "산소가 없으면 전자 전달계가 멈춘다. 해당 과정을 계속하려면 NAD⁺가 필요해서, 피루브산이 NADH의 전자를 받아 젖산(근육·젖산균) 또는 에탄올+CO₂(효모)가 된다. ATP는 해당 과정의 2개뿐이다.",
              "Without oxygen the electron transport chain stops. Glycolysis still needs NAD⁺, so pyruvate takes the electrons from NADH and becomes lactate (muscle, lactic acid bacteria) or ethanol + CO₂ (yeast). Only glycolysis's 2 ATP are made.",
            )}
      </Note>
    </div>
  );
}
