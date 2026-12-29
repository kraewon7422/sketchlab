import type { ReactElement } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { cellEdges, type Enso } from "./geo";

/**
 * 지구 아래 단면 그림 두 가지 (SVG)
 *   CellPanel — 남극에서 북극까지 자른 대기 대순환: 세포(해들리·페렐·극) · 고압·저압대 · 지표 바람 이름
 *   EnsoPanel — 적도 태평양 단면: 워커 순환 · 무역풍 · 따뜻한 물과 수온약층 기울기 · 페루 앞바다 용승
 * 흐르는 점선(애니메이션)은 CSS로 — 화면 밖이면 브라우저가 알아서 쉰다.
 */

const INK = theme.color.ink;
const MUTED = "#6B7280";
const DASH_CSS = "@keyframes slEarthFlow{to{stroke-dashoffset:-24}}";

function Flow({ d, color, width = 2, speed = 1.4 }: { d: string; color: string; width?: number; speed?: number }) {
  return (
    <>
      <path d={d} fill="none" stroke={color} strokeOpacity={0.22} strokeWidth={width + 3} strokeLinejoin="round" />
      <path d={d} fill="none" stroke={color} strokeWidth={width} strokeDasharray="7 5" strokeLinecap="round" strokeLinejoin="round" style={{ animation: `slEarthFlow ${speed}s linear infinite` }} />
    </>
  );
}

function arrowHead(x: number, y: number, dir: 1 | -1, color: string, s = 5) {
  return <path d={`M${x},${y} l${-dir * s * 1.5},${-s} v${2 * s} z`} fill={color} />;
}

export function CellPanel({ width, itcz, n, seasonKo, seasonEn }: { width: number; itcz: number; n: number; seasonKo: string; seasonEn: string }): ReactElement {
  const W = Math.max(300, width);
  const narrow = W < 460;
  const H = narrow ? 168 : 178;
  const L = 14;
  const R = W - 14;
  const X = (lat: number) => L + ((lat + 90) / 180) * (R - L);
  const top = 22;
  const ground = H - 46;
  const { north, south } = cellEdges(itcz, n);
  const cells: Array<{ a: number; b: number; direct: boolean; k: number; nh: boolean }> = [];
  for (let k = 0; k < n; k++) {
    cells.push({ a: north[k]!, b: north[k + 1]!, direct: k % 2 === 0, k, nh: true });
    cells.push({ a: south[k]!, b: south[k + 1]!, direct: k % 2 === 0, k, nh: false });
  }
  const names3 = narrow ? [tr("해들리", "Hadley"), tr("페렐", "Ferrel"), tr("극", "Polar")] : [tr("해들리 순환", "Hadley cell"), tr("페렐 순환", "Ferrel cell"), tr("극 순환", "Polar cell")];
  const winds3 = (nh: boolean) => (narrow ? [tr("무역풍", "trades"), tr("편서풍", "westerlies"), tr("극동풍", "easterlies")] : [nh ? tr("북동 무역풍", "NE trades") : tr("남동 무역풍", "SE trades"), tr("편서풍", "westerlies"), tr("극동풍", "polar easterlies")]);
  // 경계마다 고·저압 — 지표 바람이 모이면 상승(저압), 흩어지면 하강(고압)
  const edges: Array<{ lat: number; low: boolean }> = [{ lat: itcz, low: true }];
  for (let k = 1; k <= n; k++) {
    const low = k % 2 === 0;
    edges.push({ lat: north[k]!, low }, { lat: south[k]!, low });
  }
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr("대기 대순환 단면", "Cross-section of the global circulation")} style={{ display: "block", margin: "0 auto", fontFamily: theme.font.ui }}>
      <style>{DASH_CSS}</style>
      <defs>
        <linearGradient id="slAtmSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#EEF4FF" />
          <stop offset="1" stopColor="#F8FBFF" />
        </linearGradient>
      </defs>
      <rect x={L} y={top - 6} width={R - L} height={ground - top + 6} rx={8} fill="url(#slAtmSky)" />
      <line x1={L} x2={R} y1={ground} y2={ground} stroke={INK} strokeWidth={1.2} />
      <text x={L + 4} y={top + 4} fontSize={10.5} fill={MUTED}>
        {tr("대류권 (약 10 km)", "troposphere (~10 km)")}
      </text>
      <text x={R - 4} y={top + 4} fontSize={10.5} fill={MUTED} textAnchor="end">
        {tr(seasonKo, seasonEn)}
      </text>
      {cells.map((c) => {
        const xa = X(c.a);
        const xb = X(c.b);
        const lo = Math.min(xa, xb) + 5;
        const hi = Math.max(xa, xb) - 5;
        const y0 = top + 14;
        const y1 = ground - 8;
        const r = Math.min(14, (hi - lo) / 3);
        // 지표 흐름: 직접 순환은 극 쪽 → 적도 쪽(ITCZ 쪽)으로
        const toEq = c.direct;
        const eqX = xa;
        const poleX = xb;
        const from = toEq ? poleX : eqX;
        const to = toEq ? eqX : poleX;
        const sgn = to > from ? 1 : -1;
        const fx = from - sgn * 5;
        const tx = to + sgn * 5;
        const d = `M${fx},${y1} L${tx - sgn * r},${y1} Q${tx},${y1} ${tx},${y1 - r} L${tx},${y0 + r} Q${tx},${y0} ${tx - sgn * r},${y0} L${fx + sgn * r},${y0} Q${fx},${y0} ${fx},${y0 + r} L${fx},${y1 - r} Q${fx},${y1} ${fx + sgn * r},${y1}`;
        const color = c.direct ? (c.k === 0 ? "#E2733F" : "#3B82F6") : "#8B5CF6";
        const name = n === 3 ? names3[c.k]! : c.direct ? tr("직접", "direct") : tr("간접", "indirect");
        const wname = n === 3 ? winds3(c.nh)[c.k]! : "";
        const mid = (xa + xb) / 2;
        const show = Math.abs(xb - xa) > (narrow ? 40 : 54);
        return (
          <g key={`${c.nh}${c.k}`}>
            <Flow d={d} color={color} speed={1.6} />
            {show && (
              <text x={mid} y={(y0 + y1) / 2 + 4} fontSize={narrow ? 10 : 11} textAnchor="middle" fill={color} fontWeight={600}>
                {name}
              </text>
            )}
            {show && wname && (
              <text x={mid} y={ground + 13} fontSize={narrow ? 9.5 : 10.5} textAnchor="middle" fill={INK}>
                {wname}
              </text>
            )}
          </g>
        );
      })}
      {edges.map((e, i) => {
        const x = X(e.lat);
        return (
          <g key={i}>
            <text x={x} y={ground - 1 + 26} fontSize={11} textAnchor="middle" fontWeight={700} fill={e.low ? "#DC2626" : "#2563EB"}>
              {e.low ? tr("저", "L") : tr("고", "H")}
            </text>
          </g>
        );
      })}
      {/* 열대 수렴대 표시 */}
      <line x1={X(itcz)} x2={X(itcz)} y1={top} y2={ground} stroke="#DC2626" strokeDasharray="2 3" strokeWidth={1} />
      <text x={X(itcz)} y={H - 4} fontSize={10} textAnchor="middle" fill="#DC2626">
        {tr("열대 수렴대", "ITCZ")}
      </text>
      <text x={L} y={H - 4} fontSize={10} fill={MUTED}>
        90°S
      </text>
      <text x={R} y={H - 4} fontSize={10} fill={MUTED} textAnchor="end">
        90°N
      </text>
    </svg>
  );
}

export function EnsoPanel({ width, enso }: { width: number; enso: Enso }): ReactElement {
  const W = Math.max(300, width);
  const narrow = W < 460;
  const H = narrow ? 200 : 214;
  const L = 12;
  const R = W - 12;
  const X = (f: number) => L + f * (R - L);
  const sea = 108;
  // 수온약층 깊이 (서·동), 해수면 기울기, 상승 기류 위치, 무역풍 세기
  const cfg = enso === 1 ? { tw: 150, te: 140, tilt: 2, rise: 0.56, sink: 0.12, trade: 0.35, up: 0.25 } : enso === -1 ? { tw: 182, te: 116, tilt: 8, rise: 0.14, sink: 0.82, trade: 1.5, up: 1.4 } : { tw: 172, te: 124, tilt: 5, rise: 0.2, sink: 0.84, trade: 1, up: 1 };
  const yW = sea - cfg.tilt;
  const yE = sea + cfg.tilt * 0.4;
  const surf = `M${X(0)},${yW} L${X(1)},${yE}`;
  const thermo = `M${X(0)},${cfg.tw} C${X(0.4)},${cfg.tw} ${X(0.6)},${cfg.te} ${X(1)},${cfg.te}`;
  const warm = `M${X(0)},${yW} L${X(1)},${yE} L${X(1)},${cfg.te} C${X(0.6)},${cfg.te} ${X(0.4)},${cfg.tw} ${X(0)},${cfg.tw} Z`;
  const xr = X(cfg.rise);
  const xs = X(cfg.sink);
  const top = 30;
  const lo = sea - 34;
  const dir = xs > xr ? 1 : -1;
  // 워커 순환: 따뜻한 곳에서 오르고, 위에서 반대편으로, 차가운 곳에서 내려와, 바다 위를 무역풍으로 돌아온다
  const walker = `M${xs},${lo} L${xr + dir * 14},${lo} Q${xr},${lo} ${xr},${lo - 14} L${xr},${top + 14} Q${xr},${top} ${xr + dir * 14},${top} L${xs - dir * 14},${top} Q${xs},${top} ${xs},${top + 14} L${xs},${lo - 14} Q${xs},${lo} ${xs - dir * 14},${lo}`;
  const cloud = (cx: number, s: number) => (
    <g transform={`translate(${cx},${top - 6}) scale(${s})`}>
      <ellipse cx={-9} cy={2} rx={10} ry={7} fill="#CBD5E1" />
      <ellipse cx={4} cy={-2} rx={12} ry={9} fill="#E2E8F0" />
      <ellipse cx={14} cy={3} rx={8} ry={6} fill="#CBD5E1" />
      {[-8, 0, 8].map((dx) => (
        <line key={dx} x1={dx} y1={10} x2={dx - 3} y2={18} stroke="#3B82F6" strokeWidth={1.4} strokeLinecap="round" />
      ))}
    </g>
  );
  const tradeW = 1.2 + 1.6 * cfg.trade;
  const upX = X(0.93);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr("적도 태평양 단면", "Equatorial Pacific cross-section")} style={{ display: "block", margin: "0 auto", fontFamily: theme.font.ui }}>
      <style>{DASH_CSS}</style>
      <defs>
        <linearGradient id="slEnsoWarm" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#F97316" stopOpacity={0.85} />
          <stop offset="1" stopColor={enso === 1 ? "#FB923C" : "#FDBA74"} stopOpacity={enso === -1 ? 0.35 : 0.7} />
        </linearGradient>
        <linearGradient id="slEnsoCold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#93C5FD" />
          <stop offset="1" stopColor="#1E40AF" />
        </linearGradient>
      </defs>
      <rect x={L} y={top - 22} width={R - L} height={sea - top + 22} fill="#F4F8FF" rx={6} />
      <path d={`M${X(0)},${yW} L${X(1)},${yE} L${X(1)},${H - 18} L${X(0)},${H - 18} Z`} fill="url(#slEnsoCold)" />
      <path d={warm} fill="url(#slEnsoWarm)" />
      <path d={thermo} fill="none" stroke="#1E3A8A" strokeWidth={1.5} strokeDasharray="5 3" />
      <path d={surf} stroke="#0F172A" strokeWidth={1.2} />
      {/* 땅: 왼쪽 인도네시아, 오른쪽 남아메리카 */}
      <path d={`M${L},${sea - 6} l18,-4 l6,8 l0,${H - 18 - sea} l-24,0 z`} fill="#A3B18A" />
      <path d={`M${R},${sea - 16} l-14,6 l-6,10 l0,${H - 18 - sea + 2} l20,0 z`} fill="#A3B18A" />
      {cloud(xr, enso === -1 ? 1.15 : enso === 1 ? 1 : 1.05)}
      <Flow d={walker} color="#6366F1" width={1.6 + 0.5 * cfg.trade} speed={2.2 / Math.max(0.5, cfg.trade)} />
      {/* 무역풍 화살 (동 → 서) */}
      <line x1={X(0.78)} x2={X(0.78) - (narrow ? 60 : 90) * cfg.trade} y1={sea - 9} y2={sea - 9} stroke="#0EA5E9" strokeWidth={tradeW} strokeLinecap="round" />
      {arrowHead(X(0.78) - (narrow ? 60 : 90) * cfg.trade - 2, sea - 9, -1, "#0EA5E9", 3 + tradeW)}
      <text x={X(0.78) - ((narrow ? 60 : 90) * cfg.trade) / 2} y={sea - 15} fontSize={10.5} fill="#0369A1" textAnchor="middle">
        {tr("무역풍", "trade winds")}
      </text>
      {/* 용승 */}
      {cfg.up > 0.3 && (
        <g>
          <Flow d={`M${upX},${H - 26} L${upX},${sea + 6}`} color="#1D4ED8" width={1 + cfg.up} speed={1.8 / cfg.up} />
          {arrowHead(upX, sea + 4, 1, "#1D4ED8", 3)}
        </g>
      )}
      <text x={upX - 6} y={H - 26} fontSize={10.5} fill="#fff" textAnchor="end" fontWeight={600}>
        {cfg.up > 0.3 ? tr("용승", "upwelling") : tr("용승 약함", "weak upwelling")}
      </text>
      <text x={X(0.22)} y={(yW + cfg.tw) / 2 + 4} fontSize={10.5} fill="#7C2D12" textAnchor="middle" fontWeight={600}>
        {tr("따뜻한 물", "warm water")}
      </text>
      <text x={X(0.5)} y={(cfg.tw + cfg.te) / 2 + 16} fontSize={10.5} fill="#E0E7FF" textAnchor="middle">
        {tr("수온 약층", "thermocline")}
      </text>
      <text x={L + 2} y={H - 4} fontSize={10.5} fill={MUTED}>
        {tr("인도네시아 (서)", "Indonesia (W)")}
      </text>
      <text x={R - 2} y={H - 4} fontSize={10.5} fill={MUTED} textAnchor="end">
        {tr("(동) 페루", "(E) Peru")}
      </text>
      <text x={xr + dir * 7} y={(top + lo) / 2 + 4} fontSize={10.5} fill="#4338CA" textAnchor={dir > 0 ? "start" : "end"}>
        {tr("상승", "rising")}
      </text>
      <text x={(xr + xs) / 2} y={top - 4} fontSize={10.5} fill="#4338CA" textAnchor="middle">
        {tr("워커 순환", "Walker circulation")}
      </text>
    </svg>
  );
}
