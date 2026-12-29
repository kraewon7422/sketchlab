import { FlaskConical, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { useDeleteKey } from "../../../physics/ui";
import { btn, Controls, fit2d, K, localXY, Note, Num, onBtn, PlayBtn, Readout, useTick, type ViewProps } from "../kit";
import { DISH, DRUGS, DT, incubate, INCUBATE, newPlate, stepPlate, zoneDiameters, type AgarState, type Plate } from "./agar";

/**
 * 세균 배양과 항생제 — 디스크 확산법. 배지를 톡 누르면 고른 약의 디스크를 놓고, 디스크를 누르면 고른다
 *   (Delete 키 · 휴지통 단추로 빼기). 디스크가 바뀌면 18시간 배양 결과를 바로 보이고, [배양]으로 처음부터 다시 본다.
 *   억제 띠 안의 작은 군집 = 내성 돌연변이.
 */

const HOURS_PER_SEC = 2.4;

function lawnImage(p: Plate, tex: Float32Array): ImageData {
  const n = p.n;
  const img = new ImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const o = i * 4;
    if (!p.inDish[i]) {
      img.data[o + 3] = 0;
      continue;
    }
    const b = Math.min(1, p.B[i]! * 1.05);
    const r = Math.min(1, p.R[i]! * 1.2);
    const t = tex[i]!;
    // 한천(노르스름 투명) → 잔디(크림색) · 내성 군집(살짝 분홍)
    let cr = 236;
    let cg = 220;
    let cb = 170;
    cr += (250 - cr) * b;
    cg += (247 - cg) * b;
    cb += (233 - cb) * b;
    cr += (238 - cr) * r;
    cg += (172 - cg) * r;
    cb += (160 - cb) * r;
    const k = 1 - 0.05 * t * Math.max(b, r);
    img.data[o] = cr * k;
    img.data[o + 1] = cg * k;
    img.data[o + 2] = cb * k;
    img.data[o + 3] = 255;
  }
  return img;
}

export default function AgarView({ st, set, W, interactive }: ViewProps<AgarState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const S = Math.min(W, 440);
  const mm = (S - 20) / DISH; // px per mm
  const ox = (S - DISH * mm) / 2;
  const discs = useMemo(() => st.discs ?? [], [st.discs]);
  const key = JSON.stringify([discs, st.mutants, st.seed]);
  const plate = useRef<Plate | null>(null);
  const plateKey = useRef("");
  if (plateKey.current !== key) {
    plateKey.current = key;
    plate.current = incubate(newPlate(discs, { mutants: st.mutants, seed: st.seed }));
  }
  const tex = useMemo(() => {
    const t = new Float32Array(DISH * DISH);
    let a = 12345;
    for (let i = 0; i < t.length; i++) {
      a = (a * 1103515245 + 12345) & 0x7fffffff;
      t[i] = a / 0x7fffffff;
    }
    return t;
  }, []);
  const [play, setPlay] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [, bump] = useState(0);
  const acc = useRef(0);
  const small = useRef<HTMLCanvasElement | null>(null);

  const paint = () => {
    const c = cv.current;
    const p = plate.current;
    if (!c || !p) return;
    const g = fit2d(c, S, S);
    if (!g) return;
    g.clearRect(0, 0, S, S);
    const cx = S / 2;
    const cy = S / 2;
    const R = (DISH / 2) * mm;
    // 그림자 + 접시 테
    g.fillStyle = "rgba(0,0,0,0.06)";
    g.beginPath();
    g.arc(cx + 2, cy + 4, R + 7, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#F4F6F8";
    g.strokeStyle = "#C9CED6";
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(cx, cy, R + 7, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // 배지
    const sc = (small.current ??= document.createElement("canvas"));
    sc.width = p.n;
    sc.height = p.n;
    sc.getContext("2d")!.putImageData(lawnImage(p, tex), 0, 0);
    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.clip();
    g.imageSmoothingEnabled = true;
    g.drawImage(sc, ox, ox, DISH * mm, DISH * mm);
    // 억제 띠 지름 (점선)
    if (p.t > 6) {
      const z = zoneDiameters(p);
      discs.forEach((d, i) => {
        g.strokeStyle = DRUGS[d.d]!.color;
        g.globalAlpha = 0.65;
        g.setLineDash([4, 4]);
        g.lineWidth = 1.2;
        g.beginPath();
        g.arc(ox + d.x * mm, ox + d.y * mm, (z[i]! / 2) * mm, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 1;
      });
    }
    g.restore();
    // 접시 안쪽 반짝임
    g.strokeStyle = "rgba(255,255,255,0.7)";
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cy, R - 3, Math.PI * 1.1, Math.PI * 1.45);
    g.stroke();
    // 디스크
    discs.forEach((d, i) => {
      const x = ox + d.x * mm;
      const y = ox + d.y * mm;
      const r = 3 * mm;
      g.fillStyle = "#FFFFFF";
      g.strokeStyle = sel === i ? K.blue : "#B9BEC6";
      g.lineWidth = sel === i ? 2.2 : 1;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = DRUGS[d.d]!.color;
      g.font = `600 ${Math.max(8, Math.min(11, r * 0.85))}px ui-monospace, Consolas, monospace`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(DRUGS[d.d]!.code, x, y + 0.5);
    });
    g.textAlign = "start";
    g.textBaseline = "alphabetic";
  };
  useEffect(paint);

  useTick(play, root, (dt) => {
    const p = plate.current!;
    acc.current += (dt * HOURS_PER_SEC) / DT;
    while (acc.current >= 1 && p.t < INCUBATE - 1e-9) {
      stepPlate(p);
      acc.current -= 1;
    }
    paint();
    bump((v) => v + 1);
    if (p.t >= INCUBATE - 1e-9) setPlay(false);
  });

  const remove = () => {
    if (sel == null) return;
    const next = discs.filter((_, i) => i !== sel);
    setSel(null);
    setPlay(false);
    set({ discs: next }, true, tr("디스크 빼기", "Remove disc"));
  };
  useDeleteKey(root, () => sel != null, remove);

  const onDown = (e: RPE<HTMLCanvasElement>) => {
    if (!interactive) return;
    const [px, py] = localXY(e, e.currentTarget, S, S);
    const x = (px - ox) / mm;
    const y = (py - ox) / mm;
    const hit = discs.findIndex((d) => (d.x - x) ** 2 + (d.y - y) ** 2 < 5 ** 2);
    if (hit >= 0) {
      setSel(hit === sel ? null : hit);
      return;
    }
    const cxm = DISH / 2;
    if ((x - cxm) ** 2 + (y - cxm) ** 2 > (DISH / 2 - 7) ** 2) {
      setSel(null);
      return;
    }
    if (discs.some((d) => (d.x - x) ** 2 + (d.y - y) ** 2 < 9 ** 2)) return;
    if (discs.length >= 8) return;
    setPlay(false);
    setSel(discs.length);
    set({ discs: [...discs, { x: Math.round(x * 2) / 2, y: Math.round(y * 2) / 2, d: st.drug }] }, true, tr("디스크 놓기", "Place disc"));
  };

  const p = plate.current!;
  const zones = zoneDiameters(p);

  return (
    <div ref={root}>
      <canvas ref={cv} onPointerDown={onDown} style={{ display: "block", width: S, height: S, margin: "0 auto", cursor: interactive ? "pointer" : undefined }} role="img" aria-label={tr("항생제 디스크를 놓은 세균 배지", "Bacterial plate with antibiotic discs")} />
      <Readout>
        {tr("배양 ", "Incubated ")}
        <Num>{Math.round(p.t)}</Num>
        {tr("시간", " h")}
        {discs.length > 0 && p.t > 6 && (
          <>
            {tr(" · 억제 띠 지름 ", " · zone diameters ")}
            {discs.map((d, i) => (
              <span key={i} style={{ whiteSpace: "nowrap" }}>
                {i > 0 ? ", " : ""}
                <Num color={DRUGS[d.d]!.color}>
                  {DRUGS[d.d]!.code} {Math.round(zones[i]!)}
                </Num>
                {" mm"}
              </span>
            ))}
          </>
        )}
      </Readout>
      <Controls label={tr("놓을 약", "Drug to place")}>
        {DRUGS.map((d, i) => (
          <button key={d.code} type="button" aria-pressed={st.drug === i} style={st.drug === i ? onBtn : btn} disabled={!interactive} onClick={() => set({ drug: i }, true, tr("약 고르기", "Choose drug"))}>
            <span style={{ width: 9, height: 9, borderRadius: 9, background: st.drug === i ? "#fff" : d.color, display: "inline-block" }} />
            {tr(d.ko, d.en)}
          </button>
        ))}
      </Controls>
      <Controls>
        <PlayBtn
          on={play}
          disabled={!interactive}
          label={tr("배양", "Incubate")}
          onClick={() => {
            if (!play && plate.current!.t >= INCUBATE - 1e-9) {
              plate.current = newPlate(discs, { mutants: st.mutants, seed: st.seed });
              acc.current = 0;
            }
            setPlay(!play);
          }}
        />
        <button type="button" style={st.mutants ? onBtn : btn} aria-pressed={st.mutants} disabled={!interactive} onClick={() => set({ mutants: !st.mutants, seed: st.seed + 1 }, true, tr("내성 돌연변이", "Resistant mutants"))}>
          <FlaskConical size={14} /> {tr("내성 돌연변이", "Resistant mutants")}
        </button>
        {sel != null && (
          <button type="button" style={btn} disabled={!interactive} onClick={remove}>
            <Trash2 size={14} /> {tr("디스크 빼기", "Remove disc")}
          </button>
        )}
      </Controls>
      <Note>
        {tr(
          "배지에 세균을 고르게 바르고 항생제를 머금은 종이 디스크를 올리면, 약이 한천으로 퍼지며 농도가 최소 억제 농도(MIC)보다 높은 곳에서는 세균이 자라지 못해 투명한 띠가 생긴다. 띠가 넓을수록 그 약이 잘 듣는다(감수성). 띠 안에 생긴 작은 군집은 처음부터 섞여 있던 내성 돌연변이가 살아남아 자란 것 — 항생제를 쓰면 내성균이 선택되는 이유다. 확산 계수 ≈ 1.8 mm²/h, 배양 18시간.",
          "Spread bacteria evenly on agar and add paper discs soaked in antibiotic. The drug diffuses outward, and wherever its concentration beats the minimum inhibitory concentration (MIC) the bacteria cannot grow, leaving a clear ring. A wider ring means the drug works better (susceptible). Small colonies inside the ring are resistant mutants that were already present and survived — this is how antibiotics select for resistance. Diffusion ≈ 1.8 mm²/h, 18 hours of incubation.",
        )}
      </Note>
      <Note>{tr("배지를 톡 누르면 디스크를 놓고, 디스크를 누른 뒤 Delete 키로 뺍니다.", "Tap the plate to place a disc; tap a disc and press Delete to remove it.")}</Note>
    </div>
  );
}
