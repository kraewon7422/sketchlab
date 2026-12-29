import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../i18n";
import { SimVisible, useOnScreen } from "../physics/ui";
import { bare, useAutoHeight } from "../theorem/kit";
import { readState, type SimAppProps } from "../types";
import { CellView } from "./CellView";
import { CentralView } from "./CentralView";
import { CodonView } from "./CodonView";
import { DnaView } from "./DnaView";
import { GelView } from "./GelView";
import { HwView } from "./HwView";
import { MendelView } from "./MendelView";
import { ApView, MyelinView, SynapseView } from "./NeuronViews";
import { PcrView } from "./PcrView";
import { BIO_KEYS, DEFAULTS, keyOf, type BioKey, type BioState } from "./state";

/**
 * 생명과학 상자 — 상자 하나에 주제 하나 (DNA 나선 · 복제·전사·번역 · 코돈 번역기 · PCR · 전기 영동 · 멘델 · 하디–바인베르크 ·
 * 3D 세포 · 활동 전위 · 도약 전도 · 시냅스). 모양은 그림 객체와 같게: 카드 없음 · 그림 먼저 · 가운데 알약 · 설명은 <Note>.
 * 계산은 *.ts (bio.test.ts가 실제 값과 맞춰 본다). 출처는 각 계산 파일 머리말에.
 * 저장: data.state = BioState JSON. 예전 저장본에 없는 칸은 기본값으로 채운다 (칸을 더하기만 한다).
 */

function load(data: SimAppProps["data"]): BioState {
  const key = keyOf(data.preset);
  const base: BioState = { ...structuredClone(DEFAULTS), key };
  const s = readState(data, base);
  return {
    key: BIO_KEYS.includes(s.key) ? s.key : key,
    dna: { ...base.dna, ...s.dna, view: { ...base.dna.view, ...s.dna?.view } },
    cd: { ...base.cd, ...s.cd },
    co: { ...base.co, ...s.co },
    pcr: { ...base.pcr, ...s.pcr },
    gel: { ...base.gel, ...s.gel },
    me: { ...base.me, ...s.me },
    hw: { ...base.hw, ...s.hw },
    cell: { ...base.cell, ...s.cell, view: { ...base.cell.view, ...s.cell?.view } },
    ap: { ...base.ap, ...s.ap },
    my: { ...base.my, ...s.my },
    sy: { ...base.sy, ...s.sy },
  };
}

type Part = Exclude<keyof BioState, "key">;

export default function BioApp({ data, width, interactive, commit, setHeight }: SimAppProps): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  useAutoHeight(rootRef, setHeight);
  const onScreen = useOnScreen(rootRef);
  const W = Math.max(300, Math.round(width));
  const [st, setSt] = useState<BioState>(() => load(data));
  const stRef = useRef(st);
  stRef.current = st;
  const savedJson = useRef(data.state ?? "");
  useEffect(() => {
    const s = data.state ?? "";
    // 바깥(Undo 등)에서 바뀌면 따라간다 — 첫 변경을 되돌려 state가 비어도 처음 주제로
    if (s !== savedJson.current) {
      savedJson.current = s;
      setSt(load(data));
    }
  }, [data]);

  const put = (next: BioState, done: boolean, label: string) => {
    stRef.current = next;
    setSt(next);
    if (!done) return;
    const json = JSON.stringify(next);
    if (json === savedJson.current) return;
    savedJson.current = json;
    commit({ state: json }, label);
  };
  const patch = <K extends Part>(key: K, p: Partial<BioState[K]>, done: boolean, label: string) => {
    const cur = stRef.current;
    put({ ...cur, [key]: { ...cur[key], ...p } }, done, label);
  };
  const go = (k: BioKey) => put({ ...stRef.current, key: k }, true, tr("주제 바꾸기", "Switch topic"));

  const v = <K extends Part>(key: K) => ({ W, interactive, st: st[key], set: (p: Partial<BioState[K]>, d: boolean, l: string) => patch(key, p, d, l), go, k: st.key });
  const k = st.key;
  return (
    <div ref={rootRef} style={{ ...bare(interactive), width: W }}>
      <SimVisible.Provider value={onScreen}>
        {k === "dna" && <DnaView {...v("dna")} />}
        {(k === "replication" || k === "transcription" || k === "translation") && <CentralView {...v("cd")} />}
        {k === "codon" && <CodonView {...v("co")} />}
        {k === "pcr" && <PcrView {...v("pcr")} />}
        {k === "gel" && <GelView {...v("gel")} />}
        {k === "mendel" && <MendelView {...v("me")} />}
        {k === "hw" && <HwView {...v("hw")} />}
        {(k === "animalcell" || k === "plantcell" || k === "bacterium") && <CellView {...v("cell")} />}
        {k === "ap" && <ApView {...v("ap")} />}
        {k === "myelin" && <MyelinView {...v("my")} />}
        {k === "synapse" && <SynapseView {...v("sy")} />}
      </SimVisible.Provider>
    </div>
  );
}
