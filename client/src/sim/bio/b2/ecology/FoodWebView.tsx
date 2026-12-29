import { type ReactElement } from "react";
import { getLang, tr } from "../../../../i18n";
import { Controls, FONT, K, KeyRow, narrow, Note, Num, Readout, ResetBtn, Slide, SliderBox, type ViewProps } from "../kit";
import { cascade, pyramid, SPECIES, type Fate } from "./foodweb";
import type { FoodWebState } from "./state";

const E1 = 10000; // 생산자가 고정한 에너지 (kJ)

const FATE_COLOR: Record<Fate, string> = { removed: K.grey, extinct: K.red, up: K.green, down: K.orange, ok: K.line };
const LEVEL_NAME: Array<[string, string]> = [
  ["생산자", "Producers"],
  ["1차 소비자", "Primary consumers"],
  ["2차 소비자", "Secondary consumers"],
  ["3차 소비자", "Tertiary consumers"],
];
const LEVEL_COLOR = [K.leaf, K.gold, K.orange, K.red];

export default function FoodWebView({ st, set, W, interactive }: ViewProps<FoodWebState>): ReactElement {
  const nar = narrow(W);
  const fate = cascade(st.removed);
  const rowH = nar ? 78 : 86;
  const H = rowH * 4 + 8;
  const en = getLang() === "en";
  // 자리: 위가 최상위 포식자
  const pos: Record<string, [number, number]> = {};
  for (let lv = 1; lv <= 4; lv++) {
    const row = SPECIES.filter((s) => s.level === lv);
    const y = 8 + (4 - lv) * rowH + 30;
    row.forEach((s, i) => {
      const gap = W / row.length;
      pos[s.id] = [gap * (i + 0.5), y];
    });
  }
  const R = nar ? 19 : 22;
  const toggle = (id: string) => {
    if (!interactive) return;
    const has = st.removed.includes(id);
    const sp = SPECIES.find((s) => s.id === id)!;
    const name = en ? sp.en : sp.ko;
    set({ removed: has ? st.removed.filter((x) => x !== id) : [...st.removed, id] }, true, has ? tr(`${name} 되살리기`, `Restore ${name.toLowerCase()}`) : tr(`${name} 없애기`, `Remove ${name.toLowerCase()}`));
  };
  const gone = (id: string) => fate[id] === "removed" || fate[id] === "extinct";

  // 피라미드
  const E = pyramid(E1, st.eff);
  const alive = [1, 2, 3, 4].map((lv) => SPECIES.some((s) => s.level === lv && !gone(s.id)));
  const pH = nar ? 150 : 140;
  const barH = (pH - 10) / 4;
  const maxW = Math.min(W - 20, nar ? W - 20 : 460);
  const minW = nar ? 150 : 170;
  const lmin = Math.log10(E1 * Math.pow(0.05, 3));
  const lmax = Math.log10(E1);
  const bw = (e: number) => minW + ((maxW - minW) * (Math.log10(e) - lmin)) / (lmax - lmin);
  const fmtE = (v: number) => (v >= 100 ? Math.round(v).toLocaleString("en-US") : v >= 1 ? v.toFixed(1) : v.toFixed(2));

  const extinctN = SPECIES.filter((s) => fate[s.id] === "extinct").length;
  return (
    <div>
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("먹이 그물", "Food web")}>
        <defs>
          <marker id="fw-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,1 L9,5 L0,9 Z" fill={K.grey} />
          </marker>
        </defs>
        {[1, 2, 3, 4].map((lv) => (
          <rect key={lv} x={0} y={8 + (4 - lv) * rowH} width={W} height={rowH - 4} rx={10} fill={LEVEL_COLOR[lv - 1]} fillOpacity={0.05} />
        ))}
        {SPECIES.flatMap((s) =>
          s.eats.map((f) => {
            const [x1, y1] = pos[f]!;
            const [x2, y2] = pos[s.id]!;
            const dx = x2 - x1;
            const dy = y2 - y1;
            const L = Math.hypot(dx, dy) || 1;
            const ax = x1 + (dx / L) * (R + 2);
            const ay = y1 + (dy / L) * (R + 2);
            const bx = x2 - (dx / L) * (R + 4);
            const by = y2 - (dy / L) * (R + 4);
            const dead = gone(f) || gone(s.id);
            // 같은 줄끼리는 위로 휘게 (가운데 종을 가로지르지 않게)
            const same = Math.abs(dy) < 1;
            const mx = (ax + bx) / 2;
            const my = (ay + by) / 2 - (same ? rowH * 0.42 : 0);
            const d = same ? `M${x1},${y1 - R} Q${mx},${my - R} ${x2 - (dx > 0 ? 6 : -6)},${y2 - R - 2}` : `M${ax},${ay} L${bx},${by}`;
            return <path key={`${f}-${s.id}`} d={d} fill="none" stroke={dead ? K.line : K.grey} strokeWidth={1} strokeDasharray={dead ? "3 3" : undefined} strokeOpacity={dead ? 1 : 0.7} markerEnd={dead ? undefined : "url(#fw-arr)"} />;
          }),
        )}
        {SPECIES.map((s) => {
          const [x, y] = pos[s.id]!;
          const f = fate[s.id]!;
          const g = f === "removed" || f === "extinct";
          return (
            <g key={s.id} onClick={() => toggle(s.id)} style={{ cursor: interactive ? "pointer" : undefined }} role="button" aria-label={en ? s.en : s.ko} aria-pressed={f === "removed"}>
              <circle cx={x} cy={y} r={R} fill="#fff" stroke={FATE_COLOR[f]} strokeWidth={f === "ok" ? 1 : 2.2} />
              <text x={x} y={y + (nar ? 6 : 7)} textAnchor="middle" style={{ fontSize: nar ? 18 : 21, opacity: g ? 0.25 : 1 }}>
                {s.emoji}
              </text>
              {f === "removed" && <path d={`M${x - R * 0.6},${y - R * 0.6}L${x + R * 0.6},${y + R * 0.6}M${x + R * 0.6},${y - R * 0.6}L${x - R * 0.6},${y + R * 0.6}`} stroke={K.grey} strokeWidth={2} />}
              {(f === "up" || f === "down") && (
                <g>
                  <circle cx={x + R * 0.8} cy={y - R * 0.75} r={8} fill={FATE_COLOR[f]} />
                  <path d={f === "up" ? `M${x + R * 0.8},${y - R * 0.75 - 4.5}L${x + R * 0.8 - 4},${y - R * 0.75 + 1}M${x + R * 0.8},${y - R * 0.75 - 4.5}L${x + R * 0.8 + 4},${y - R * 0.75 + 1}M${x + R * 0.8},${y - R * 0.75 - 4.5}L${x + R * 0.8},${y - R * 0.75 + 4.5}` : `M${x + R * 0.8},${y - R * 0.75 + 4.5}L${x + R * 0.8 - 4},${y - R * 0.75 - 1}M${x + R * 0.8},${y - R * 0.75 + 4.5}L${x + R * 0.8 + 4},${y - R * 0.75 - 1}M${x + R * 0.8},${y - R * 0.75 + 4.5}L${x + R * 0.8},${y - R * 0.75 - 4.5}`} stroke="#fff" strokeWidth={1.8} strokeLinecap="round" fill="none" />
                </g>
              )}
              <text x={x} y={y + R + 13} textAnchor="middle" stroke="#fff" strokeWidth={3.5} paintOrder="stroke" style={{ fontSize: nar ? 11 : 12, fill: g ? K.grey : K.ink, fontFamily: FONT, textDecoration: f === "extinct" ? "line-through" : undefined }}>
                {en ? s.en : s.ko}
              </text>
            </g>
          );
        })}
      </svg>
      <KeyRow
        items={[
          { color: K.grey, label: tr("없앤 종", "Removed"), dot: true },
          { color: K.red, label: tr("굶어 사라짐", "Starved out"), dot: true },
          { color: K.green, label: tr("↑ 늘어남", "↑ Increases"), dot: true },
          { color: K.orange, label: tr("↓ 줄어듦", "↓ Decreases"), dot: true },
        ]}
      />
      <svg width={W} height={pH} style={{ display: "block", marginTop: 8 }} role="img" aria-label={tr("에너지 피라미드", "Energy pyramid")}>
        {E.map((e, i) => {
          const w = bw(e);
          const y = pH - (i + 1) * barH - 2;
          const name = LEVEL_NAME[i]!;
          const label = `${en ? name[1] : name[0]} ${fmtE(e)} kJ`;
          return (
            <g key={i}>
              <rect x={(W - w) / 2} y={y} width={w} height={barH - 3} rx={4} fill={LEVEL_COLOR[i]} fillOpacity={alive[i] ? 0.22 : 0.06} stroke={LEVEL_COLOR[i]} strokeOpacity={alive[i] ? 0.9 : 0.3} strokeDasharray={alive[i] ? undefined : "4 3"} />
              <text x={W / 2} y={y + barH / 2 + 2.5} textAnchor="middle" style={{ fontSize: 11.5, fill: alive[i] ? K.ink : K.grey, fontFamily: FONT }}>
                {label}
              </text>
            </g>
          );
        })}
      </svg>
      <Readout>
        {tr("없앤 종 ", "Removed ")}
        <Num>{st.removed.length}</Num>
        {tr(" · 함께 사라진 종 ", " · starved out ")}
        <Num color={extinctN ? K.red : undefined}>{extinctN}</Num>
        {tr(" · 전달 효율 ", " · transfer efficiency ")}
        <Num>{Math.round(st.eff * 100)}%</Num>
      </Readout>
      <Controls>
        <ResetBtn disabled={!interactive || st.removed.length === 0} label={tr("모두 되살리기", "Restore all")} onClick={() => set({ removed: [] }, true, tr("모두 되살리기", "Restore all"))} />
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slide label={tr("효율", "eff.")} name={tr("에너지 전달 효율", "Energy transfer efficiency")} value={st.eff} min={0.05} max={0.2} step={0.01} show={`${Math.round(st.eff * 100)}%`} onSlide={(v, d) => set({ eff: v }, d, tr("전달 효율", "Transfer efficiency"))} />
      </SliderBox>
      <Note>
        {tr(
          "화살표는 에너지가 흐르는 방향(먹히는 쪽 → 먹는 쪽). 종을 톡 치면 없애고 다시 치면 되살린다. 먹이가 모두 사라진 종은 굶어 사라지고(빨강), 천적을 잃은 종은 늘어난다(초록). 먹이 그물이 복잡할수록 한 종이 빠져도 덜 무너진다. 영양 단계를 하나 오를 때마다 에너지는 약 10 %만 남는다 — 나머지는 호흡 열과 배설·사체로 빠져나간다. 막대 폭은 로그 눈금.",
          "Arrows point the way energy flows (eaten → eater). Tap a species to remove it, tap again to bring it back. Species left with no food starve out (red); prey that lose a predator increase (green). A richer web loses less when one species goes. Only about 10 % of the energy passes up each trophic level — the rest is lost as heat from respiration, waste and dead matter. Bar widths are on a log scale.",
        )}
      </Note>
    </div>
  );
}
