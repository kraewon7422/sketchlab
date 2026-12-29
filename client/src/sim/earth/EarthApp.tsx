import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from "react";
import { getLang, tr } from "../../i18n";
import { theme } from "../../render/theme";
import { useOnScreen } from "../physics/ui";
import { Note } from "../notes";
import { btn, onBtn, Pills, Readout, Slide, useAutoHeight } from "../theorem/kit";
import { readState, type SimAppProps } from "../types";
import { useDocVisible, useOrbit } from "../astro/useOrbit";
import type { Cam } from "../astro/gl";
import { cellCount, dailyInsolation, dayLength, dayToDate, declination, EARTH, energyBalance, itczLat, noonAltitude, perihelionDay, SEOUL, sunAltitude, sunPosition, YEAR, type Enso } from "./geo";
import { CellPanel, EnsoPanel } from "./Panels";
import { createEarthRenderer, pickLatLon, type EarthRenderer, type Frame, type Label } from "./render";

/**
 * 3D 지구 — 실제 대륙(Natural Earth)과 높이(ETOPO1)로 만든 지구본.
 *   자전·공전(따로 빠르기), 자전축 기울기, 이심률·근일점(밀란코비치), 태양 빛, 알베도·온실 효과,
 *   대기 대순환(세포·바람 입자), 표층 해류·심층 순환, 엘니뇨·라니냐, 기온 지도, 구름, 조석, 해저 지형.
 *   지구를 톡 누르면 그곳의 남중 고도·낮 길이를 읽는다.
 *   재생 중엔 앱 안에서만 바꾸고, 멈추거나 조작을 끝낼 때 한 번 기록 (Undo 1단계).
 */

type Panel = "time" | "orbit" | "climate";

interface ES {
  view: "globe" | "orbit";
  day: number;
  hour: number;
  /** 자전 빠르기 (시간/초) · 공전 빠르기 (일/초) */
  rot: number;
  rev: number;
  playing: boolean;
  tilt: number;
  e: number;
  peri: number;
  periodH: number;
  sun: number;
  albedo: number;
  eps: number;
  relief: number;
  atm: boolean;
  ocean: boolean;
  deep: boolean;
  ensoOn: boolean;
  enso: Enso;
  clouds: boolean;
  temp: boolean;
  grid: boolean;
  tide: boolean;
  bathy: boolean;
  place: { lat: number; lon: number; name?: string };
  cam: Cam;
  ocam: Cam;
  panel: Panel;
}

const CAM0: Cam = { yaw: -0.55, pitch: 0.28, dist: 3.5 };
const OCAM0: Cam = { yaw: 0.6, pitch: 0.55, dist: 7.4 };

function today(): { day: number; hour: number } {
  const d = new Date();
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  const day = Math.min(364, Math.floor((d.getTime() - start) / 86400000));
  return { day, hour: d.getUTCHours() + d.getUTCMinutes() / 60 };
}

function initial(preset: string | undefined): ES {
  const t = today();
  const base: ES = {
    view: "globe",
    day: t.day,
    hour: t.hour,
    rot: 1,
    rev: 0,
    playing: true,
    tilt: EARTH.tilt,
    e: EARTH.e,
    peri: EARTH.peri,
    periodH: 24,
    sun: 1,
    albedo: 0.3,
    eps: 0.78,
    relief: 30,
    atm: false,
    ocean: false,
    deep: false,
    ensoOn: false,
    enso: 1,
    clouds: true,
    temp: false,
    grid: false,
    tide: false,
    bathy: false,
    place: { ...SEOUL, name: "seoul" },
    cam: { ...CAM0 },
    ocam: { ...OCAM0 },
    panel: "time",
  };
  switch (preset) {
    case "atm":
      return { ...base, atm: true, clouds: false };
    case "ocean":
      return { ...base, ocean: true, clouds: false };
    case "thermohaline":
      return { ...base, ocean: true, deep: true, clouds: false, cam: { yaw: -0.2, pitch: -0.25, dist: 3.5 } };
    case "enso":
      // 태평양이 낮 쪽 가운데 오도록: 서경 150°가 정오인 시각
      return { ...base, ensoOn: true, enso: 1, clouds: false, rot: 0, hour: 20.3, cam: { yaw: 0, pitch: ensoPitch(base.day), dist: 3.1 } };
    case "seasons":
      return { ...base, view: "orbit", rot: 4, rev: 6, panel: "orbit", clouds: false };
    case "climate":
      return { ...base, temp: true, clouds: false, panel: "climate" };
    case "tides":
      return { ...base, tide: true, clouds: false, rot: 2, cam: { yaw: 0.4, pitch: 1.15, dist: 8.5 } };
    default:
      return base;
  }
}

/** 적도가 화면 가운데 오도록 카메라를 태양 적위만큼 올린다 (적도 태평양 보기) */
function ensoPitch(day: number, o: { e: number; peri: number; tilt: number } = EARTH): number {
  return (-declination(sunPosition(day, o).lam, o.tilt) * Math.PI) / 180;
}

/** 저장할 때 재생 중 표시는 빼고 */
const persist = (s: ES) => JSON.stringify({ ...s, playing: false });

const pad2 = (n: number) => String(Math.floor(n)).padStart(2, "0");
const fmtDeg = (v: number, d = 1) => `${v.toFixed(d)}°`.replace("-", "−");
const fmtLat = (lat: number) => (getLang() === "ko" ? `${lat >= 0 ? "북위" : "남위"} ${Math.abs(lat).toFixed(1)}°` : `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? "N" : "S"}`);
const fmtLon = (lon: number) => {
  const L = ((((lon + 180) % 360) + 360) % 360) - 180;
  return getLang() === "ko" ? `${L >= 0 ? "동경" : "서경"} ${Math.abs(L).toFixed(1)}°` : `${Math.abs(L).toFixed(1)}°${L >= 0 ? "E" : "W"}`;
};
const fmtHours = (h: number) => {
  const H = Math.floor(h);
  const M = Math.round((h - H) * 60);
  const [hh, mm] = M === 60 ? [H + 1, 0] : [H, M];
  return tr(`${hh}시간 ${mm}분`, `${hh} h ${mm} min`);
};
const fmtDate = (day: number) => {
  const { m, d } = dayToDate(day);
  return getLang() === "ko" ? `${m}월 ${d}일` : `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${d}`;
};

function season(lat: number, decl: number): [string, string] {
  const s = decl * Math.sign(lat || 1);
  if (Math.abs(decl) < 4) return ["춘·추분 무렵", "near an equinox"];
  return s > 0 ? ["북반구 여름", "northern summer"] : ["북반구 겨울", "northern winter"];
}

export default function EarthApp({ data, width, interactive, commit, setHeight }: SimAppProps): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  useAutoHeight(rootRef, setHeight);
  const hostRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const load = () => {
    const d = initial(data.preset);
    const s = readState<ES>(data, d);
    return { ...s, playing: data.state ? false : d.playing, place: s.place ?? d.place, cam: { ...CAM0, ...s.cam }, ocam: { ...OCAM0, ...s.ocam } };
  };
  const S = useRef<ES>(load());
  const savedJson = useRef(data.state ?? "");
  const [, setVer] = useState(0);
  const refresh = () => setVer((v) => v + 1);
  const [err, setErr] = useState<string | null>(null);
  const dirty = useRef(true);
  const moving = useRef(0);
  const renderer = useRef<EarthRenderer | null>(null);
  const onScreen = useOnScreen(rootRef);
  const docVis = useDocVisible();

  const W = Math.max(300, Math.round(width));
  const H = Math.round(Math.min(Math.max(W * 0.72, 300), 620));

  useEffect(() => {
    const s = data.state ?? "";
    if (s !== savedJson.current) {
      S.current = { ...load(), playing: false };
      savedJson.current = s;
      dirty.current = true;
      refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const save = (label: string) => {
    const json = persist(S.current);
    if (json === savedJson.current) return;
    savedJson.current = json;
    commit({ state: json }, label);
  };

  // ── WebGL: 한 번 만들고, 상자가 사라지면 놓아 준다
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const cv = document.createElement("canvas");
    cv.style.cssText = "display:block;width:100%;height:100%;border-radius:12px";
    host.prepend(cv);
    const r = createEarthRenderer(cv, () => {
      dirty.current = true;
    });
    if (typeof r === "string") {
      setErr(r === "nogl" ? tr("이 브라우저는 WebGL2를 지원하지 않아 3D 지구를 그릴 수 없어요.", "This browser has no WebGL2, so the 3D Earth can't be drawn.") : `${tr("셰이더 오류", "Shader error")}: ${r}`);
      return () => cv.remove();
    }
    renderer.current = r;
    return () => {
      renderer.current = null;
      r.dispose();
      cv.remove();
    };
  }, []);

  // ── 그리기 고리 — 화면에 보일 때만
  const sizeRef = useRef({ W, H });
  sizeRef.current = { W, H };
  useEffect(() => {
    if (!onScreen) return;
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    const t0 = performance.now();
    const pool: HTMLSpanElement[] = [];
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const r = renderer.current;
      if (!r || !docVis.current) return;
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      const s = S.current;
      if (s.playing) {
        s.hour += s.rot * dt;
        if (s.hour >= 24) s.hour -= 24;
        s.day += s.rev * dt;
        if (s.day >= YEAR) s.day -= YEAR;
        if (now - lastUi > 200) {
          lastUi = now;
          refresh();
        }
      }
      const { W: w, H: h } = sizeRef.current;
      const animated = s.playing || s.atm || s.ocean || s.ensoOn || s.clouds || s.view === "orbit" || now - moving.current < 200;
      if (!animated && !dirty.current) return;
      dirty.current = false;
      const f: Frame = { ...s, Tmean: energyBalance(1361 * s.sun, s.albedo, s.eps).Ts - 273.15 };
      const labels = r.draw(f, w, h, dt, (now - t0) / 1000);
      placeLabels(labels, pool);
    };
    const placeLabels = (labels: Label[], pool: HTMLSpanElement[]) => {
      const host = labelRef.current;
      if (!host) return;
      const ko = getLang() === "ko";
      labels.forEach((l, i) => {
        let el = pool[i];
        if (!el) {
          el = document.createElement("span");
          el.style.cssText = "position:absolute;left:0;top:0;white-space:nowrap;pointer-events:none;text-shadow:0 1px 3px rgba(0,0,0,0.9),0 0 2px rgba(0,0,0,0.8);will-change:transform";
          host.appendChild(el);
          pool[i] = el;
        }
        const [a, b] = l.text.split("|");
        const txt = ko ? a! : (b ?? a!);
        if (el.textContent !== txt) el.textContent = txt;
        el.style.display = "block";
        el.style.color = l.color;
        el.style.fontSize = l.weight === 0 ? "10.5px" : l.weight === 2 ? "15px" : "11.5px";
        el.style.fontWeight = l.weight >= 1 ? "600" : "500";
        el.style.transform = `translate(${Math.round(l.x)}px,${Math.round(l.y)}px) translate(-50%,-50%)`;
      });
      for (let i = labels.length; i < pool.length; i++) pool[i]!.style.display = "none";
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      for (const el of pool) el.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onScreen]);

  useEffect(() => {
    dirty.current = true;
  }, [W, H]);

  const touch = () => {
    dirty.current = true;
    moving.current = performance.now();
  };
  const set = (patch: Partial<ES>, label: string | null) => {
    Object.assign(S.current, patch);
    touch();
    refresh();
    if (label) save(label);
  };

  const s = S.current;
  const camRef = useRef<Cam>(s.cam);
  camRef.current = s.view === "globe" ? s.cam : s.ocam;
  const orbit = useOrbit({
    host: hostRef,
    cam: camRef,
    interactive,
    minDist: s.view === "globe" ? 1.5 : 2.2,
    maxDist: s.view === "globe" ? 9 : 16,
    onMove: touch,
    onEnd: () => save(tr("지구 시점", "Earth view")),
    onTap: (x, y) => {
      const p = pickLatLon({ ...S.current, Tmean: 15 }, W, H, x, y);
      if (p) set({ place: { lat: p.lat, lon: p.lon } }, tr("장소 고르기", "Pick a place"));
    },
  });

  // ── 읽기 값
  const sp = sunPosition(s.day, { e: s.e, peri: s.peri });
  const decl = declination(sp.lam, s.tilt);
  const { lat, lon } = s.place;
  const solarHour = (((s.hour + lon / 15) % 24) + 24) % 24;
  const eb = energyBalance(1361 * s.sun, s.albedo, s.eps);
  const vOrb = 29.78 * Math.sqrt(2 / sp.r - 1); // km/s, vis-viva (a = 1 AU)
  const declLag = declination(sunPosition(s.day - 30, { e: s.e, peri: s.peri }).lam, s.tilt);
  const itcz = itczLat(declLag);
  const nCells = cellCount(s.periodH);
  const placeName = s.place.name === "seoul" ? tr("서울", "Seoul") : tr("고른 곳", "Picked place");
  const [seaKo, seaEn] = season(1, decl);

  const toggle = (k: "atm" | "ocean" | "ensoOn" | "temp" | "clouds" | "grid" | "tide" | "bathy", name: string) => {
    const on = !s[k];
    const patch: Partial<ES> = { [k]: on };
    if (k === "ensoOn" && on) Object.assign(patch, { cam: { ...s.cam, yaw: 0, pitch: ensoPitch(s.day, s), dist: Math.min(s.cam.dist, 3.3) }, view: "globe", hour: 20.3, rot: 0, temp: false });
    if (k === "tide" && on && s.cam.pitch < 0.9) patch.cam = { ...s.cam, yaw: 0.4, pitch: 1.15, dist: Math.max(s.cam.dist, 8) };
    if (k === "temp" && on) patch.ensoOn = false;
    if ((k === "atm" || k === "ocean" || k === "tide") && on) patch.view = "globe";
    set(patch, `${name} ${on ? tr("켜기", "on") : tr("끄기", "off")}`);
  };
  const layer = (k: "atm" | "ocean" | "ensoOn" | "temp" | "clouds" | "grid" | "tide" | "bathy", ko: string, en: string) => (
    <button key={k} type="button" aria-pressed={s[k]} onClick={() => toggle(k, tr(ko, en))} style={s[k] ? onBtn : btn}>
      {tr(ko, en)}
    </button>
  );
  const row: CSSProperties = { display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 6, padding: "0 8px" };
  const sliderBox: CSSProperties = { display: "grid", gridTemplateColumns: W >= 560 ? "1fr 1fr" : "1fr", columnGap: 18, rowGap: 4, width: "100%", maxWidth: W >= 560 ? 600 : 400, justifySelf: "center", boxSizing: "border-box", padding: "0 8px" };
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  const sl = (key: keyof ES, label: string, name: string, min: number, max: number, step: number, show: (v: number) => string, saveName: string) => (
    <Slide
      key={key}
      label={label}
      name={name}
      value={s[key] as number}
      min={min}
      max={max}
      step={step}
      show={show(s[key] as number)}
      onSlide={(v, done) => set({ [key]: v } as Partial<ES>, done ? saveName : null)}
    />
  );

  const legend =
    s.view === "globe" && (s.temp || s.ensoOn) ? (
      <div style={{ position: "absolute", left: 10, bottom: 8, display: "flex", alignItems: "center", gap: 6, fontSize: 10.5, color: "#E5E7EB", pointerEvents: "none", textShadow: "0 1px 2px #000" }}>
        <span>{s.temp ? "−40" : "21"}</span>
        <i
          style={{
            display: "inline-block",
            width: 92,
            height: 7,
            borderRadius: 4,
            background: s.temp ? "linear-gradient(90deg,#401a80,#2659d9,#99dbf5,#8cd16b,#fae059,#f27326,#ad121a)" : "linear-gradient(90deg,#1f4dcc,#73d9e6,#fad959,#d91f1f)",
          }}
        />
        <span>{s.temp ? "+40 °C" : "30 °C"}</span>
        <span style={{ marginLeft: 4 }}>{s.temp ? tr("기온 (모형)", "temperature (model)") : tr("해수면 온도", "sea-surface temp.")}</span>
      </div>
    ) : null;

  return (
    <div ref={rootRef} style={{ width: W, display: "grid", gap: 8, pointerEvents: interactive ? "auto" : "none", fontFamily: theme.font.ui, color: theme.color.ink }}>
      <div
        ref={hostRef}
        role="img"
        aria-label={tr("3D 지구 — 끌어서 돌리기, 톡 눌러 장소 고르기", "3D Earth — drag to orbit, tap to pick a place")}
        {...orbit}
        style={{ position: "relative", width: W, height: H, background: "#05070d", borderRadius: 12, overflow: "hidden", touchAction: "none", cursor: interactive ? "grab" : undefined }}
      >
        <div ref={labelRef} style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }} />
        {err && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 24, textAlign: "center", fontSize: 13, color: "#D1D5DB", wordBreak: "keep-all" }}>{err}</div>}
        <div style={{ position: "absolute", right: 10, top: 8, fontSize: 11.5, color: "#CBD5E1", textAlign: "right", pointerEvents: "none", textShadow: "0 1px 2px #000", lineHeight: 1.4 }}>
          {fmtDate(s.day)} · {tr("세계시", "UTC")} {pad2(s.hour)}:{pad2((s.hour % 1) * 60)}
          <br />
          {tr("태양 적위", "Sun dec.")} {fmtDeg(decl)}
        </div>
        {legend}
      </div>

      <div style={row}>
        <Pills
          value={s.view}
          label={tr("보기", "View")}
          style={{ marginTop: 0 }}
          options={[
            { v: "globe", label: tr("지구본", "Globe") },
            { v: "orbit", label: tr("공전 궤도", "Orbit") },
          ]}
          onChange={(v) => set({ view: v }, tr("보기 바꾸기", "Change view"))}
        />
        <button type="button" onClick={() => set({ playing: !s.playing }, s.playing ? tr("지구 멈춤", "Pause Earth") : null)} style={s.playing ? onBtn : btn} aria-label={s.playing ? tr("멈추기", "Pause") : tr("재생", "Play")}>
          {s.playing ? <Pause size={14} /> : <Play size={14} />} {s.playing ? tr("멈추기", "Pause") : tr("재생", "Play")}
        </button>
        <button
          type="button"
          style={btn}
          onClick={() => {
            const d = initial(data.preset);
            set({ ...d, playing: s.playing }, tr("3D 지구 처음으로", "Reset 3D Earth"));
          }}
        >
          <RotateCcw size={14} /> {tr("처음으로", "Reset")}
        </button>
      </div>
      <div style={row} role="group" aria-label={tr("겹쳐 보기", "Layers")}>
        {layer("atm", "대기 순환", "Winds")}
        {layer("ocean", "해류", "Currents")}
        {layer("ensoOn", "엘니뇨", "El Niño")}
        {layer("temp", "기온", "Temperature")}
        {layer("clouds", "구름", "Clouds")}
        {layer("grid", "경위선", "Grid")}
        {layer("tide", "달·조석", "Moon & tides")}
        {layer("bathy", "해저 지형", "Sea floor")}
      </div>
      {s.ocean && (
        <Pills
          value={s.deep ? 1 : 0}
          label={tr("해류 종류", "Current type")}
          style={{ marginTop: 0 }}
          options={[
            { v: 0, label: tr("표층 해류", "Surface currents") },
            { v: 1, label: tr("심층 순환", "Deep circulation") },
          ]}
          onChange={(v) => set({ deep: v === 1 }, tr("해류 종류", "Current type"))}
        />
      )}
      {s.ensoOn && (
        <Pills
          value={s.enso}
          label={tr("엘니뇨·라니냐", "El Niño / La Niña")}
          style={{ marginTop: 0 }}
          options={[
            { v: 0 as Enso, label: tr("평년", "Normal") },
            { v: 1 as Enso, label: tr("엘니뇨", "El Niño") },
            { v: -1 as Enso, label: tr("라니냐", "La Niña") },
          ]}
          onChange={(v) => set({ enso: v }, tr("엘니뇨·라니냐", "El Niño / La Niña"))}
        />
      )}

      <Readout style={{ marginTop: 0, padding: "0 8px" }}>
        <b>{placeName}</b> {fmtLat(lat)} {fmtLon(lon)}
        <br />
        {tr("남중 고도", "Noon sun altitude")} <b>{fmtDeg(noonAltitude(lat, decl))}</b> · {tr("낮 길이", "Day length")} <b>{fmtHours(dayLength(lat, decl))}</b> · {tr("지금 태양 고도", "Sun now")} <b>{fmtDeg(sunAltitude(lat, decl, solarHour), 0)}</b>
        <br />
        {s.view === "orbit" ? (
          <>
            {tr("태양까지", "Sun distance")} <b>{sp.r.toFixed(4)} AU</b> · {tr("공전 속력", "Orbital speed")} <b>{vOrb.toFixed(2)} km/s</b> · {tr("근일점", "Perihelion")} {fmtDate(perihelionDay({ e: s.e, peri: s.peri }))}
          </>
        ) : (
          <>
            {tr("하루 평균 일사량", "Daily insolation")} <b>{Math.round(dailyInsolation(lat, decl, 1361 * s.sun, sp.r))} W/m²</b> · {tr("지구 평균", "Global mean")} <b>{(eb.Ts - 273.15).toFixed(1).replace("-", "−")} °C</b>
          </>
        )}
        {s.tide && s.view === "globe" && (
          <>
            <br />
            {(() => {
              const el = ((((s.day + s.hour / 24 - 17.83) / 29.530589) % 1) + 1) % 1;
              const spring = Math.abs(Math.cos(2 * Math.PI * el)) > 0.7;
              return spring ? tr("달·해·지구가 한 줄 → 사리 (조차 큼)", "Sun, Moon, Earth in line → spring tide (big range)") : Math.abs(Math.cos(2 * Math.PI * el)) < 0.35 ? tr("달과 해가 직각 → 조금 (조차 작음)", "Sun and Moon at right angles → neap tide (small range)") : tr("사리와 조금 사이", "Between spring and neap tide");
            })()}
          </>
        )}
      </Readout>

      {s.atm && s.view === "globe" && <CellPanel width={W - 16} itcz={itcz} n={nCells} seasonKo={seaKo} seasonEn={seaEn} />}
      {s.ensoOn && s.view === "globe" && <EnsoPanel width={W - 16} enso={s.enso} />}
      {s.ensoOn && s.view === "globe" && (
        <Readout style={{ marginTop: 0, padding: "0 8px", color: "#374151" }}>
          {s.enso === 1
            ? tr("동태평양이 따뜻해짐 · 페루·에콰도르 폭우, 인도네시아·호주 가뭄", "Eastern Pacific warms · heavy rain in Peru and Ecuador, drought in Indonesia and Australia")
            : s.enso === -1
              ? tr("동태평양이 더 차가워짐 · 인도네시아·호주 폭우, 페루 가뭄", "Eastern Pacific cools further · heavy rain in Indonesia and Australia, drought in Peru")
              : tr("서태평양 따뜻·동태평양 차가움 · 무역풍이 따뜻한 물을 서쪽으로", "Warm west, cool east · trade winds pile warm water in the west")}
        </Readout>
      )}

      <Pills
        value={s.panel}
        label={tr("조절", "Controls")}
        style={{ marginTop: 2 }}
        options={[
          { v: "time" as Panel, label: tr("시간", "Time") },
          { v: "orbit" as Panel, label: tr("자전·공전", "Spin & orbit") },
          { v: "climate" as Panel, label: tr("기후", "Climate") },
        ]}
        onChange={(v) => set({ panel: v }, null)}
      />
      <div style={sliderBox} inert={!interactive}>
        {s.panel === "time" && (
          <>
            {sl("day", "📅", tr("날짜", "Date"), 0, 364, 1, (v) => fmtDate(v), tr("날짜", "Date"))}
            {sl("hour", "🕒", tr("세계시", "UTC time"), 0, 23.99, 0.05, (v) => `${pad2(v)}:${pad2((v % 1) * 60)}`, tr("시각", "Time"))}
            {sl("rot", tr("자전", "spin"), tr("자전 빠르기 (시간/초)", "Spin speed (hours per second)"), 0, 12, 0.25, (v) => (v === 0 ? tr("멈춤", "off") : `${v}h/s`), tr("자전 빠르기", "Spin speed"))}
            {sl("rev", tr("공전", "orbit"), tr("공전 빠르기 (일/초)", "Orbit speed (days per second)"), 0, 30, 0.5, (v) => (v === 0 ? tr("멈춤", "off") : `${v}d/s`), tr("공전 빠르기", "Orbit speed"))}
          </>
        )}
        {s.panel === "orbit" && (
          <>
            {sl("tilt", tr("기울기", "tilt"), tr("자전축 기울기", "Axial tilt"), 0, 90, 0.5, (v) => fmtDeg(v), tr("자전축 기울기", "Axial tilt"))}
            {sl("e", "e", tr("공전 궤도 이심률", "Orbital eccentricity"), 0, 0.6, 0.001, (v) => v.toFixed(3), tr("이심률", "Eccentricity"))}
            {sl("peri", tr("근일점", "perih."), tr("근일점 방향 (세차)", "Perihelion direction (precession)"), 0, 359, 1, (v) => `${Math.round(v)}°`, tr("근일점 방향", "Perihelion direction"))}
            {sl("periodH", tr("하루", "day"), tr("자전 주기 (대기 순환 모형)", "Rotation period (circulation model)"), 6, 240, 1, (v) => `${Math.round(v)} h`, tr("자전 주기", "Rotation period"))}
            {sl("relief", tr("높이", "relief"), tr("지형 높이 과장", "Terrain exaggeration"), 0, 60, 1, (v) => (v === 0 ? tr("평평", "flat") : `×${Math.round(v)}`), tr("지형 과장", "Terrain exaggeration"))}
          </>
        )}
        {s.panel === "climate" && (
          <>
            {sl("sun", tr("햇빛", "sun"), tr("태양 빛 세기", "Sunlight strength"), 0.5, 1.5, 0.01, pct, tr("태양 빛", "Sunlight"))}
            {sl("albedo", "α", tr("반사율 (알베도)", "Albedo"), 0.05, 0.9, 0.01, (v) => v.toFixed(2), tr("알베도", "Albedo"))}
            {sl("eps", "ε", tr("온실 효과 (대기 적외선 흡수율)", "Greenhouse (infrared absorptivity)"), 0, 1, 0.01, (v) => v.toFixed(2), tr("온실 효과", "Greenhouse"))}
          </>
        )}
      </div>
      {s.panel === "climate" && (
        <Readout style={{ marginTop: 0 }}>
          {tr("복사 평형", "Radiative equilibrium")} <b>{(eb.Te - 273.15).toFixed(1).replace("-", "−")} °C</b> · {tr("지표 (온실 포함)", "Surface (with greenhouse)")} <b>{(eb.Ts - 273.15).toFixed(1).replace("-", "−")} °C</b>
        </Readout>
      )}
      {s.panel === "orbit" && (
        <Readout style={{ marginTop: 0 }}>
          {tr("반구당 대기 세포", "Cells per hemisphere")} <b>{nCells}</b> · {tr("회귀선", "Tropics")} <b>±{s.tilt.toFixed(1)}°</b> · {tr("극권", "Polar circles")} <b>±{(90 - s.tilt).toFixed(1)}°</b>
        </Readout>
      )}

      <Note>{tr("끌기 = 돌리기 · 휠(한 번 누른 뒤)·두 손가락 = 확대 · 지구를 톡 누르면 그곳의 남중 고도와 낮 길이", "Drag to orbit · wheel (after a click) or pinch to zoom · tap the globe to read that place's noon sun altitude and day length")}</Note>
      <Note>{tr("계절은 거리 때문이 아니라 자전축이 기울어서 생긴다: 여름 반구는 해가 높이 뜨고(남중 고도 = 90° − 위도 + 적위) 낮이 길다. 기울기를 0°로 하면 계절이 사라지고, 90°로 하면 극지방까지 한여름 백야가 된다.", "Seasons come from the tilted axis, not the distance: the summer hemisphere gets a high sun (noon altitude = 90° − latitude + declination) and long days. Set the tilt to 0° and seasons vanish; at 90° even the poles get a midsummer midnight sun.")}</Note>
      {s.view === "orbit" && <Note>{tr("케플러 제2법칙: 근일점(1월 초)에서 가장 빠르고(30.3 km/s) 원일점(7월 초)에서 가장 느리다(29.3 km/s). 그래서 북반구 겨울이 여름보다 약 5일 짧다. 이심률·근일점 방향·기울기가 수만 년 주기로 바뀌는 것이 밀란코비치 주기(빙하기의 리듬)다.", "Kepler's second law: fastest at perihelion (early January, 30.3 km/s) and slowest at aphelion (early July, 29.3 km/s), so northern winter is about 5 days shorter than summer. Slow cycles in eccentricity, perihelion direction and tilt are the Milankovitch cycles behind the ice ages.")}</Note>}
      {s.atm && s.view === "globe" && <Note>{tr("적도에서 데워진 공기가 올라가 열대 수렴대(저압·비)를 만들고, 위도 30° 부근에서 내려와 아열대 고압대(사막)를 만든다. 지표로 돌아오는 바람은 전향력 때문에 북반구에선 오른쪽, 남반구에선 왼쪽으로 꺾여 무역풍·편서풍·극동풍이 된다. 자전 주기를 바꾸면 세포 수가 달라진다 (단순 모형).", "Air heated at the equator rises at the ITCZ (low pressure, rain), sinks near 30° to form the subtropical highs (deserts), and returns along the surface. The Coriolis effect bends it right in the north and left in the south, giving the trades, westerlies and polar easterlies. Change the rotation period to see the number of cells change (simplified model).")}</Note>}
      {s.ocean && <Note>{s.deep ? tr("심층 순환: 그린란드 앞바다와 남극 주변에서 차갑고 짠 물이 가라앉아 바다 밑을 천천히 흐르고(약 1000년), 인도양·태평양에서 올라와 표층으로 돌아온다. 열과 탄소를 온 지구로 나른다.", "Deep circulation: cold, salty water sinks off Greenland and around Antarctica, creeps along the sea floor for about a thousand years, then rises in the Indian and Pacific oceans and returns at the surface, carrying heat and carbon around the planet.") : tr("빨강 = 난류(저위도 → 고위도), 파랑 = 한류. 무역풍과 편서풍이 아열대 순환(북반구 시계 방향, 남반구 반시계 방향)을 돌린다. 우리나라 동해에서는 동한 난류와 북한 한류가 만나 조경 수역(좋은 어장)을 만든다 — 가까이 확대해 보자.", "Red = warm currents (low → high latitude), blue = cold. The trades and westerlies drive the subtropical gyres (clockwise in the north, anticlockwise in the south). Zoom in on Korea: in the East Sea the East Korea Warm Current meets the North Korea Cold Current, making rich fishing grounds.")}</Note>}
      {s.ensoOn && <Note>{tr("엘니뇨: 무역풍이 약해져 서태평양의 따뜻한 물이 동쪽으로 퍼지고, 페루 앞바다 용승이 약해진다 (어획량 감소). 라니냐는 반대로 무역풍이 강해져 동태평양이 더 차가워진다. 2~7년마다 되풀이된다.", "El Niño: the trade winds weaken, warm water from the western Pacific spreads east and upwelling off Peru weakens (fewer fish). La Niña is the opposite: stronger trades and an even colder eastern Pacific. They recur every 2–7 years.")}</Note>}
      {s.temp && <Note>{tr("기온 지도는 위도별 일사량으로 계산한 에너지 균형 모형(부디코)이다: 육지는 계절 변화가 크고 바다는 작다(비열 차이). 높은 곳은 1 km마다 6.5 °C 낮다.", "The temperature map is a simple energy-balance model (Budyko) driven by insolation at each latitude: land swings with the seasons more than the sea (heat capacity), and it gets 6.5 °C colder per km of height.")}</Note>}
      {s.tide && <Note>{tr("달의 인력 차이(기조력) 때문에 달 쪽과 그 반대쪽 바다가 함께 부풀어, 하루에 만조가 두 번 온다. 해·달·지구가 한 줄이면 사리, 직각이면 조금. (부푼 정도는 크게 과장)", "The difference in the Moon's pull (tidal force) raises bulges on the near side and the far side, so most coasts get two high tides a day. Sun–Moon–Earth in line gives spring tides; at right angles, neap tides. (Bulge greatly exaggerated.)")}</Note>}
      {s.panel === "climate" && <Note>{tr("복사 평형: 받는 햇빛 S(1−α)/4 = 내보내는 σT⁴. 대기가 없으면 약 −18 °C, 온실 기체가 지표 적외선을 흡수해 다시 내보내 평균 15 °C가 된다. 얼음이 녹아 알베도가 줄면 더 따뜻해진다 (양의 되먹임).", "Radiative balance: absorbed sunlight S(1−α)/4 equals emitted σT⁴. Without an atmosphere Earth would sit near −18 °C; greenhouse gases absorb and re-emit surface infrared, lifting the average to 15 °C. Melting ice lowers albedo and warms things further (positive feedback).")}</Note>}
      <Note style={{ fontSize: 11 }}>{tr("자료: 대륙 Natural Earth 1:110m (공공 영역) · 높이 NOAA ETOPO1 (공공 영역) · 상수 NASA Earth Fact Sheet. 시각은 태양시(균시차 무시).", "Data: coastlines Natural Earth 1:110m (public domain) · elevation NOAA ETOPO1 (public domain) · constants NASA Earth Fact Sheet. Time is solar time (equation of time ignored).")}</Note>
    </div>
  );
}
