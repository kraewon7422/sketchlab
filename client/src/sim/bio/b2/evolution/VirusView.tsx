import { Scissors } from "lucide-react";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { btn, Controls, fit2d, K, KeyRow, narrow, Note, Num, onBtn, PlayBtn, Readout, useOrbit, useTick, type ViewProps } from "../kit";
import { render, type Cam } from "../three";
import { CENTER_Y, coronaPrims, PHAGE_REST, PHAGE_T_END, phagePrims, towardCamera, ZOOM, type VirusKind, type VirusState } from "./virus";

/**
 * 바이러스 3D — 코로나바이러스(스파이크·외피·RNA)와 T4 박테리오파지(머리·꼬리·꼬리 섬유).
 *   끌어서 돌리기 (기록 안 함), 가만히 두면 천천히 돈다. 파지는 [감염] 재생으로 세포벽에 내려앉아 DNA를 넣는다.
 *   그리기는 three.ts의 캔버스 화가 알고리즘 (WebGL 문맥을 쓰지 않는다).
 */

export default function VirusView({ st, set, W, interactive }: ViewProps<VirusState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const nr = narrow(W);
  const kind: VirusKind = st.kind === "phage" ? "phage" : "corona";
  const H = Math.round(Math.min(W * (nr ? 0.95 : 0.62), 470));
  const { cam, handlers } = useOrbit({ yaw: 0.5, pitch: kind === "phage" ? 0.28 : 0.25 }, () => paint());
  const [play, setPlay] = useState(false);
  const tAnim = useRef(PHAGE_REST);

  const paint = () => {
    const c = cv.current;
    if (!c) return;
    const g = fit2d(c, W, H);
    if (!g) return;
    const view: Cam = { yaw: cam.current.yaw, pitch: cam.current.pitch, zoom: ZOOM[kind], persp: 0.06 };
    const ph = kind === "phage" ? phagePrims(tAnim.current, st.cut) : null;
    const prims = ph ? ph.main : coronaPrims(st.cut, towardCamera(view.yaw, view.pitch));
    const inside = ph ? ph.inside : [];
    // 세로 중심 맞추기
    if (CENTER_Y[kind]) for (const p of [...prims, ...inside]) shiftY(p, -CENTER_Y[kind]);
    const bg = g.createRadialGradient(W / 2, H * 0.45, 10, W / 2, H / 2, Math.max(W, H) * 0.7);
    bg.addColorStop(0, "#FFFFFF");
    bg.addColorStop(1, "#F1F4F8");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    // render는 캔버스를 지우고 그리므로 보조 캔버스에 그려 바탕 위에 덧씌운다
    const off = offscreen(c);
    const og = off.getContext("2d")!;
    og.setTransform(c.width / W, 0, 0, c.height / H, 0, 0);
    render(og, W, H, view, prims);
    g.drawImage(off, 0, 0, W, H);
    // 세포 안으로 들어간 DNA는 벽 너머로 비쳐 보이게 덧그린다
    if (inside.length) {
      render(og, W, H, view, inside);
      g.globalAlpha = 0.85;
      g.drawImage(off, 0, 0, W, H);
      g.globalAlpha = 1;
    }
    // 50 nm 막대
    const pxPerUnit = Math.min(W, H) / 2 / ZOOM[kind];
    const x0 = 14;
    const y0 = H - 14;
    g.strokeStyle = K.ink;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x0 + pxPerUnit, y0);
    g.stroke();
    g.fillStyle = K.ink;
    g.font = "11.5px 'Pretendard Variable', Pretendard, system-ui, sans-serif";
    g.fillText("50 nm", x0, y0 - 6);
  };
  useEffect(paint);

  useTick(true, root, (dt) => {
    if (play && kind === "phage") {
      tAnim.current += dt;
      if (tAnim.current >= PHAGE_T_END) {
        tAnim.current = PHAGE_T_END;
        setPlay(false);
      }
    }
    if (!cam.current.drag) {
      cam.current.yaw += dt * 0.25;
    }
    paint();
  });

  const pick = (v: VirusKind) => {
    if (v === kind) return;
    setPlay(false);
    tAnim.current = PHAGE_REST;
    set({ kind: v }, true, tr("바이러스 고르기", "Choose a virus"));
  };

  const items =
    kind === "corona"
      ? [
          { color: "#D9574A", label: tr("스파이크(S) 단백질", "Spike (S) protein"), dot: true },
          { color: "#E7B3A2", label: tr("지질 외피", "Lipid envelope"), dot: true },
          { color: "#B27F70", label: tr("M 단백질", "M protein"), dot: true },
          { color: "#E8B93A", label: tr("E 단백질", "E protein"), dot: true },
          ...(st.cut
            ? [
                { color: "#5A6FDB", label: tr("N 단백질", "N protein"), dot: true },
                { color: "#F2C14E", label: "RNA", dot: true },
              ]
            : []),
        ]
      : [
          { color: "#86AEDD", label: tr("머리 (단백질 껍질)", "Head (capsid)"), dot: true },
          { color: "#4F86CC", label: tr("꼬리 칼집", "Tail sheath"), dot: true },
          { color: "#4A6E9E", label: tr("꼬리 섬유", "Tail fibres"), dot: true },
          { color: "#F2C14E", label: "DNA", dot: true },
          { color: "#D7C7A3", label: tr("세균 세포벽", "Bacterial wall"), dot: true },
        ];

  return (
    <div ref={root}>
      <canvas
        ref={cv}
        {...(interactive ? handlers : {})}
        style={{ display: "block", width: W, height: H, borderRadius: 10, touchAction: "none", cursor: interactive ? "grab" : undefined }}
        role="img"
        aria-label={kind === "corona" ? tr("코로나바이러스 3차원 모형", "3D model of a coronavirus") : tr("T4 박테리오파지 3차원 모형", "3D model of a T4 bacteriophage")}
      />
      <KeyRow items={items} />
      <Readout>
        {kind === "corona" ? (
          <>
            {tr("지름 약 ", "Diameter ≈ ")}
            <Num>100 nm</Num>
            {tr(" · 스파이크 길이 약 ", " · spike length ≈ ")}
            <Num>20 nm</Num>
            <span style={{ whiteSpace: "nowrap" }}>{tr(" · RNA 약 3만 염기", " · RNA genome ~30 kb")}</span>
          </>
        ) : (
          <>
            {tr("길이 약 ", "Length ≈ ")}
            <Num>200 nm</Num>
            {tr(" · 머리 ", " · head ")}
            <Num>120 × 86 nm</Num>
            <span style={{ whiteSpace: "nowrap" }}>{tr(" · DNA 약 17만 염기쌍", " · DNA genome ~170 kbp")}</span>
          </>
        )}
      </Readout>
      <Controls>
        <button type="button" style={kind === "corona" ? onBtn : btn} aria-pressed={kind === "corona"} disabled={!interactive} onClick={() => pick("corona")}>
          {tr("코로나바이러스", "Coronavirus")}
        </button>
        <button type="button" style={kind === "phage" ? onBtn : btn} aria-pressed={kind === "phage"} disabled={!interactive} onClick={() => pick("phage")}>
          {tr("박테리오파지", "Bacteriophage")}
        </button>
        <button type="button" style={st.cut ? onBtn : btn} aria-pressed={st.cut} disabled={!interactive} onClick={() => set({ cut: !st.cut }, true, tr("단면 보기", "Cutaway"))}>
          <Scissors size={14} /> {tr("단면", "Cutaway")}
        </button>
        {kind === "phage" && (
          <PlayBtn
            on={play}
            disabled={!interactive}
            label={tr("감염", "Infect")}
            onClick={() => {
              if (!play && (tAnim.current >= PHAGE_T_END - 0.01 || tAnim.current === PHAGE_REST)) tAnim.current = 0;
              setPlay(!play);
            }}
          />
        )}
      </Controls>
      <Note>
        {kind === "corona"
          ? tr(
              "코로나바이러스는 지질막(외피)에 싸인 RNA 바이러스다. 곤봉 모양 스파이크(S) 단백질이 사람 세포의 ACE2 수용체에 붙어 들어가며, 백신 대부분이 이 스파이크를 표적으로 한다. 외피는 세포막에서 빌려 온 것이라 비누·알코올에 쉽게 부서진다. 단면을 켜면 N 단백질에 감긴 RNA가 보인다.",
              "A coronavirus is an RNA virus wrapped in a lipid envelope. Its club-shaped spike (S) proteins latch onto ACE2 receptors on human cells, and most vaccines target this spike. The envelope is borrowed from a cell membrane, so soap and alcohol break it easily. Turn on the cutaway to see the RNA wound around N proteins.",
            )
          : tr(
              "박테리오파지는 세균만 감염하는 바이러스다. T4는 꼬리 섬유로 대장균 표면을 더듬어 붙은 뒤, 꼬리 칼집을 수축시켜 속 관을 세포벽에 찔러 넣고 머리 속 DNA를 주입한다. 껍질(단백질)은 밖에 남는다 — 허시와 체이스(1952)가 DNA가 유전 물질임을 보인 실험의 바탕.",
              "A bacteriophage infects only bacteria. T4 feels the E. coli surface with its tail fibres, then contracts its tail sheath to drive the inner tube through the cell wall and inject the DNA packed in its head. The protein coat stays outside — the basis of Hershey and Chase's 1952 experiment showing that DNA is the genetic material.",
            )}
      </Note>
    </div>
  );
}

/** 한 프레임용 보조 캔버스 (render가 바탕을 지우므로 따로 그려 덧씌운다) */
const OFF = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
function offscreen(c: HTMLCanvasElement): HTMLCanvasElement {
  let o = OFF.get(c);
  if (!o) {
    o = document.createElement("canvas");
    OFF.set(c, o);
  }
  if (o.width !== c.width || o.height !== c.height) {
    o.width = c.width;
    o.height = c.height;
  }
  return o;
}

function shiftY(p: ReturnType<typeof coronaPrims>[number], dy: number) {
  if (p.k === "ball") p.p = [p.p[0], p.p[1] + dy, p.p[2]];
  else if (p.k === "rod") {
    p.a = [p.a[0], p.a[1] + dy, p.a[2]];
    p.b = [p.b[0], p.b[1] + dy, p.b[2]];
  } else p.pts = p.pts.map((q) => [q[0], q[1] + dy, q[2]]);
}

