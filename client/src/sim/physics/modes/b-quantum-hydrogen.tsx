import { useEffect, useMemo, useRef, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { Note, useNotes } from "../../notes";
import { ACCENT, bar, fitCanvas, fix, INK, mathText, MUTED, ORANGE, readout, uiText } from "../engines/b-kit";
import { BOHR_A, hEnergy, lineNm, meanR, orbitalName, radial, sliceExtent, sliceGrid } from "../engines/b-hydrogen";
import { chip, controls, Stage, useStage, type SubProps } from "./b-quantum-kit";

/**
 * 수소 원자 — ψₙₗₘ 단면 (파랑 +, 주황 −, 진할수록 |ψ| 큼) 과 지름 확률 P(r) = r²R².
 *   격자 140×140에서 한 번만 계산해 작은 캔버스에 담고, 부드럽게 늘려 그린다 (값이 바뀔 때만).
 */

export interface HydP {
  n: number;
  l: number;
  m: number;
  plane: "xz" | "xy";
}
export const HYD0: HydP = { n: 2, l: 1, m: 0, plane: "xz" };

const RES = 140;

/** 값 바로잡기 (저장된 것이 이상해도) */
function fixQ(p: HydP): HydP {
  const n = Math.max(1, Math.min(4, Math.round(p.n) || 1));
  const l = Math.max(0, Math.min(n - 1, Math.round(p.l) || 0));
  const m = Math.max(-l, Math.min(l, Math.round(p.m) || 0));
  return { n, l, m, plane: p.plane === "xy" ? "xy" : "xz" };
}

export default function Hydrogen({ p: raw, set, interactive }: SubProps<HydP>): ReactElement {
  const notes = useNotes();
  const p = fixQ(raw);
  const s = useStage();
  const ext = sliceExtent(p.n);
  const grid = useMemo(() => sliceGrid(p.n, p.l, p.m, p.plane, RES, ext), [p.n, p.l, p.m, p.plane, ext]);
  // 작은 캔버스에 색을 칠해 둔다
  const img = useRef<HTMLCanvasElement | null>(null);
  const painted = useMemo(() => {
    if (typeof document === "undefined") return null;
    const c = img.current ?? document.createElement("canvas");
    img.current = c;
    c.width = RES;
    c.height = RES;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const id = ctx.createImageData(RES, RES);
    const d = id.data;
    const inv = grid.max > 0 ? 1 / grid.max : 0;
    for (let k = 0; k < RES * RES; k++) {
      const v = grid.v[k]! * inv;
      // |ψ|를 조금 펴서 바깥 고리도 보이게
      const a = Math.pow(Math.abs(v), 0.7);
      const [r, g, b] = v >= 0 ? [37, 99, 235] : [226, 115, 63];
      d[k * 4] = Math.round(255 + (r - 255) * a);
      d[k * 4 + 1] = Math.round(255 + (g - 255) * a);
      d[k * 4 + 2] = Math.round(255 + (b - 255) * a);
      d[k * 4 + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
    return c;
  }, [grid]);

  const rMax = ext * 1.15;
  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const side = w >= h * 1.45;
    const sq = side ? Math.min(h - 16, w * 0.55) : Math.max(100, Math.min(w - 24, h - 96));
    const sx = side ? Math.max(8, w * 0.04) : (w - sq) / 2;
    const sy = side ? (h - sq) / 2 : 6;
    // 단면
    if (painted) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(painted, sx, sy, sq, sq);
    }
    ctx.strokeStyle = "rgba(17,24,39,0.18)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx + sq / 2, sy);
    ctx.lineTo(sx + sq / 2, sy + sq);
    ctx.moveTo(sx, sy + sq / 2);
    ctx.lineTo(sx + sq, sy + sq / 2);
    ctx.stroke();
    mathText(ctx, "x", sx + sq - 8, sy + sq / 2 - 9, 12, MUTED);
    mathText(ctx, p.plane === "xz" ? "z" : "y", sx + sq / 2 + 6, sy + 9, 12, MUTED);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(sx + sq / 2, sy + sq / 2, 2, 0, Math.PI * 2);
    ctx.fill();
    // 눈금 막대: 1 nm (또는 0.5 nm)
    const pxPerA = sq / (2 * ext * BOHR_A);
    const barA = pxPerA * 10 > sq * 0.45 ? 5 : 10;
    const bl = barA * pxPerA;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx + 8, sy + sq - 10);
    ctx.lineTo(sx + 8 + bl, sy + sq - 10);
    ctx.stroke();
    uiText(ctx, `${fix(barA / 10, 1)} nm`, sx + 8 + bl / 2, sy + sq - 20, 10, INK, "center");
    // 지름 확률 P(r) = r²R²
    const gx = side ? sx + sq + 18 : 12;
    const gy = side ? sy + 8 : sy + sq + 10;
    const gw = side ? w - gx - 12 : w - 24;
    const gh = side ? Math.min(sq * 0.6, h - 40) : h - gy - 18;
    if (gw < 60 || gh < 36) return;
    let pm = 0;
    const N = 240;
    const P = new Float64Array(N + 1);
    for (let i = 0; i <= N; i++) {
      const r = (i / N) * rMax;
      P[i] = r * r * radial(p.n, p.l, r) ** 2;
      pm = Math.max(pm, P[i]!);
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx, gy + gh + 0.5);
    ctx.lineTo(gx + gw, gy + gh + 0.5);
    ctx.moveTo(gx + 0.5, gy + gh);
    ctx.lineTo(gx + 0.5, gy);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(gx, gy + gh);
    for (let i = 0; i <= N; i++) ctx.lineTo(gx + (i / N) * gw, gy + gh - (P[i]! / pm) * (gh - 6));
    ctx.lineTo(gx + gw, gy + gh);
    ctx.closePath();
    ctx.fillStyle = "rgba(37,99,235,0.15)";
    ctx.fill();
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // ⟨r⟩
    const mr = meanR(p.n, p.l);
    const mx = gx + (mr / rMax) * gw;
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = ORANGE;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(mx, gy + gh);
    ctx.lineTo(mx, gy + 4);
    ctx.stroke();
    ctx.setLineDash([]);
    mathText(ctx, "⟨r⟩", mx + 4, gy + 8, 12, ORANGE);
    mathText(ctx, "P(r) = r²R²", gx + 6, gy + 2, 12, INK);
    uiText(ctx, `r (nm) → ${fix((rMax * BOHR_A) / 10, 1)}`, gx + gw, gy + gh + 11, 9.5, MUTED, "right");
  };
  useEffect(draw);

  const pick = (q: Partial<HydP>, label: string) => {
    const nx = fixQ({ ...p, ...q });
    // m < 0 궤도(sin mφ)는 xz 평면에서 0이라 xy로, m = 0은 z축이 보이게 xz로
    if (q.m !== undefined || q.l !== undefined || q.n !== undefined) nx.plane = nx.m < 0 ? "xy" : nx.l > 0 && nx.m === 0 ? "xz" : nx.plane;
    set(nx, true, label);
  };
  const E = hEnergy(p.n);
  const ms = Array.from({ length: 2 * p.l + 1 }, (_, i) => i - p.l);
  return (
    <>
      <Stage s={s}>
        <div style={{ ...readout, maxWidth: "48%" }}>
          <div style={{ fontWeight: 600 }}>{orbitalName(p.n, p.l, p.m)}</div>
          <div>
            Eₙ = −13.6/n² = {fix(E, 2)} eV
          </div>
          <div>
            ⟨r⟩ = {fix((meanR(p.n, p.l) * BOHR_A) / 10, 3)} nm
          </div>
          <div style={{ color: MUTED, fontSize: 11.5 }}>
            {tr("마디", "nodes")}: {tr("지름", "radial")} {p.n - p.l - 1} · {tr("각", "angular")} {p.l}
          </div>
          {notes && p.n > 1 && (
            <div style={{ color: MUTED, fontSize: 11.5 }}>
              n={p.n}→{p.n - 1}: λ = {fix(lineNm(p.n - 1, p.n), 0)} nm
            </div>
          )}
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          {[1, 2, 3, 4].map((n) => (
            <button key={n} type="button" style={chip(p.n === n)} disabled={!interactive} onClick={() => pick({ n }, tr("주양자수", "Principal number"))}>
              n={n}
            </button>
          ))}
          <span style={{ width: 4 }} />
          {Array.from({ length: p.n }, (_, l) => (
            <button key={l} type="button" style={chip(p.l === l)} disabled={!interactive} onClick={() => pick({ l, m: 0 }, tr("궤도 모양", "Orbital shape"))}>
              {"spdf"[l]}
            </button>
          ))}
        </div>
        {p.l > 0 && (
          <div style={bar}>
            {ms.map((m) => (
              <button key={m} type="button" style={chip(p.m === m)} disabled={!interactive} onClick={() => pick({ m }, tr("궤도 방향", "Orbital orientation"))}>
                {orbitalName(p.n, p.l, m).slice(1)}
              </button>
            ))}
            <span style={{ width: 4 }} />
            <button type="button" style={chip(p.plane === "xz")} disabled={!interactive} onClick={() => set({ ...p, plane: "xz" }, true, tr("단면", "Slice"))}>
              {tr("xz 단면", "xz slice")}
            </button>
            <button type="button" style={chip(p.plane === "xy")} disabled={!interactive} onClick={() => set({ ...p, plane: "xy" }, true, tr("단면", "Slice"))}>
              {tr("xy 단면", "xy slice")}
            </button>
          </div>
        )}
        <Note style={{ margin: 0 }}>{tr("파랑 +, 주황 − (파동함수 부호) · 진할수록 전자가 있을 확률이 커요", "Blue +, orange − (sign of ψ) · darker = electron more likely")}</Note>
      </div>
    </>
  );
}
