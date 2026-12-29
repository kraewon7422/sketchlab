import type { ReactElement } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { css } from "./gl";
import { FAMOUS, luminosity, MAIN_SEQ, starColor } from "./bodies";

/**
 * HR도 (헤르츠스프룽–러셀) — 가로 = 표면 온도(왼쪽이 뜨거움, 로그), 세로 = 광도 L/L☉ (로그).
 * 주계열 띠 · 거성 · 초거성 · 백색 왜성 영역, 같은 반지름 선(L = R²T⁴), 이름난 별, 지금 별(또는 성단 별들).
 */
export function HRDiagram({ width, T, L, dots, turnoff }: { width: number; T?: number; L?: number; dots?: Array<[number, number]>; turnoff?: number }): ReactElement {
  const W = Math.max(300, Math.min(width, 560));
  const H = Math.round(W * 0.66);
  const m = { l: 40, r: 10, t: 22, b: 30 };
  const lt0 = Math.log10(42000);
  const lt1 = Math.log10(2400);
  const X = (t: number) => m.l + ((lt0 - Math.log10(t)) / (lt0 - lt1)) * (W - m.l - m.r);
  const Y = (l: number) => m.t + ((6 - Math.log10(l)) / 10.5) * (H - m.t - m.b);
  const ms = MAIN_SEQ.map(([, t, r]) => [X(t), Y(luminosity(r, t))] as const);
  const msPath = ms.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const small = W < 420;
  const radii = [0.01, 1, 100];
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr("HR도", "HR diagram")} style={{ display: "block", margin: "0 auto", fontFamily: theme.font.ui }}>
      <defs>
        <linearGradient id="slHrBg" x1="0" y1="0" x2="1" y2="0">
          {[40000, 15000, 9000, 6500, 5500, 4500, 3500, 2600].map((t, i) => (
            <stop key={t} offset={i / 7} stopColor={css(starColor(t), 0.16)} />
          ))}
        </linearGradient>
        <clipPath id="slHrClip">
          <rect x={m.l} y={m.t} width={W - m.l - m.r} height={H - m.t - m.b} />
        </clipPath>
      </defs>
      <rect x={m.l} y={m.t} width={W - m.l - m.r} height={H - m.t - m.b} rx={6} fill="url(#slHrBg)" stroke="#E3E6EB" />
      {/* 같은 반지름 선 */}
      {radii.map((R) => {
        const p1 = [X(42000), Y(luminosity(R, 42000))];
        const p2 = [X(2400), Y(luminosity(R, 2400))];
        return (
          <g key={R}>
            <line x1={p1[0]} y1={p1[1]} x2={p2[0]} y2={p2[1]} stroke="#9CA3AF" strokeDasharray="3 4" strokeWidth={0.8} clipPath="url(#slHrClip)" />
          </g>
        );
      })}
      {/* 영역 */}
      <path d={msPath} fill="none" stroke="#2563EB" strokeOpacity={dots ? 0.12 : 0.25} strokeWidth={14} strokeLinecap="round" />
      {!dots && <path d={msPath} fill="none" stroke="#2563EB" strokeWidth={1.2} />}
      <ellipse cx={X(4300)} cy={Y(150)} rx={W * 0.1} ry={H * 0.08} fill="#F59E0B" fillOpacity={0.14} stroke="#F59E0B" strokeOpacity={0.4} />
      <rect x={X(30000)} y={Y(400000)} width={X(3200) - X(30000)} height={Y(20000) - Y(400000)} rx={10} fill="#EF4444" fillOpacity={0.08} stroke="#EF4444" strokeOpacity={0.3} />
      <ellipse cx={X(14000)} cy={Y(0.003)} rx={W * 0.09} ry={H * 0.06} fill="#64748B" fillOpacity={0.12} stroke="#64748B" strokeOpacity={0.35} />
      <text x={X(6800)} y={Y(0.03)} fontSize={10.5} fill="#1D4ED8" transform={`rotate(${small ? 28 : 24} ${X(6800)} ${Y(0.03)})`}>
        {tr("주계열", "main sequence")}
      </text>
      <text x={X(4300)} y={Y(150) + 4} fontSize={10.5} textAnchor="middle" fill="#B45309">
        {tr("거성", "giants")}
      </text>
      <text x={X(4200)} y={Y(400000) + 13} fontSize={10.5} textAnchor="middle" fill="#B91C1C">
        {tr("초거성", "supergiants")}
      </text>
      <text x={X(14000)} y={Y(0.003) + 4} fontSize={10.5} textAnchor="middle" fill="#334155">
        {tr("백색 왜성", "white dwarfs")}
      </text>
      {/* 성단 별들 */}
      <g clipPath="url(#slHrClip)">
        {dots?.map(([t, l], i) => (
          <circle key={i} cx={X(t)} cy={Y(l)} r={2.4} fill={css(starColor(t))} stroke="#0F172A" strokeOpacity={0.6} strokeWidth={0.5} />
        ))}
      </g>
      {turnoff && (
        <g>
          <line x1={X(turnoff) - 18} x2={X(turnoff) + 18} y1={Y(luminosity(0.95, turnoff))} y2={Y(luminosity(0.95, turnoff))} stroke="#DC2626" strokeWidth={1.2} />
          <text x={X(turnoff) + 20} y={Y(luminosity(0.95, turnoff)) + 4} fontSize={10} fill="#DC2626">
            {tr("전향점", "turnoff")}
          </text>
        </g>
      )}
      {/* 이름난 별 */}
      {!dots &&
        FAMOUS.map((s) => (
          <g key={s.en}>
            <circle cx={X(s.T)} cy={Y(s.L)} r={3} fill={css(starColor(s.T))} stroke="#0F172A" strokeWidth={0.6} />
            {(!small || ["Sun", "Betelgeuse", "Sirius B", "Proxima"].includes(s.en)) && (
              <text x={X(s.T) > W - 80 ? X(s.T) - 5 : X(s.T) + 5} y={Y(s.L) - 4} fontSize={10} fill="#374151" textAnchor={X(s.T) > W - 80 ? "end" : "start"}>
                {tr(s.ko, s.en)}
              </text>
            )}
          </g>
        ))}
      {T !== undefined && L !== undefined && (
        <g>
          <circle cx={X(T)} cy={Y(L)} r={7} fill={css(starColor(T))} stroke="#DC2626" strokeWidth={2} />
          <circle cx={X(T)} cy={Y(L)} r={11} fill="none" stroke="#DC2626" strokeOpacity={0.4} />
        </g>
      )}
      {/* 축 */}
      {["O", "B", "A", "F", "G", "K", "M"].map((s, i) => {
        const t = [36000, 18000, 9000, 6800, 5600, 4500, 3100][i]!;
        return (
          <text key={s} x={X(t)} y={m.t - 7} fontSize={11} fontWeight={700} textAnchor="middle" fill={css(starColor(t).map((c) => c * 0.7) as [number, number, number])}>
            {s}
          </text>
        );
      })}
      {[30000, 10000, 6000, 3000].map((t) => (
        <text key={t} x={X(t)} y={H - m.b + 13} fontSize={10} textAnchor="middle" fill="#6B7280">
          {t.toLocaleString("en-US")}
        </text>
      ))}
      <text x={(m.l + W - m.r) / 2} y={H - 4} fontSize={10.5} textAnchor="middle" fill="#6B7280">
        {tr("표면 온도 (K) ← 뜨거움", "Surface temperature (K) ← hotter")}
      </text>
      {[-4, -2, 0, 2, 4, 6].map((k) => (
        <text key={k} x={m.l - 4} y={Y(Math.pow(10, k)) + 4} fontSize={10} textAnchor="end" fill="#6B7280">
          {k === 0 ? "1" : `10${k < 0 ? "⁻" : ""}${["", "¹", "²", "³", "⁴", "⁵", "⁶"][Math.abs(k)]}`}
        </text>
      ))}
      <text x={11} y={(m.t + H - m.b) / 2} fontSize={10.5} fill="#6B7280" textAnchor="middle" transform={`rotate(-90 11 ${(m.t + H - m.b) / 2})`}>
        {tr("광도 (태양 = 1)", "Luminosity (Sun = 1)")}
      </text>
    </svg>
  );
}
