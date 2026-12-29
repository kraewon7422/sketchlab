import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Cloud,
  Download,
  FilePlus2,
  FileText,
  Folder as FolderIcon,
  FolderInput,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  List,
  Menu,
  MoreVertical,
  NotebookText,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { LangToggle } from "./LangToggle";
import { getLang, tr } from "../i18n";
import { theme } from "../render/theme";
import {
  FOLDER_COLORS,
  folderCount,
  folderPath,
  foldersIn,
  libraryStore,
  notesIn,
  useLibrary,
  type Folder,
  type NoteMeta,
  type Section,
  type Sort,
} from "../store/library";
import { createFolder, createNote, deleteFolder, deleteNotesForever, moveNotes, openNote, renameNote, restoreNotes, setFavorite, trashNotes, updateFolder } from "../store/noteActions";
import { useLayoutMode } from "./layoutMode";
import { backupNow, backupOverdue, chooseBackupFolder, downloadFullBackup, folderBackupSupported, useBackup } from "../store/autoBackup";
import { driveAvailable } from "../sync/drive";
import { connect, disconnect, syncNow, syncSoon, useSync } from "../sync/sync";
import { deleteAllData } from "../store/wipeData";

/**
 * 노트 보관함 — 삼성노트 PC 폴더 화면처럼.
 *   왼쪽: 모든 노트 · 즐겨찾기 · 휴지통 · 폴더 나무 (폰에서는 ☰로 여닫는 서랍)
 *   위:   노트 작성 · PDF 가져오기 · 노트 파일 가져오기 · 편집 · 보기 방식 · 검색 · 정렬
 *   본문: 색 탭 폴더 카드 → 노트 카드 (표지 미리보기 · 이름 · 수정 날짜)
 */

const BG = "#F4F5F7";
const fmtDate = (t: number) => {
  const d = new Date(t);
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  if (getLang() === "en") return d.toLocaleDateString("en-US", sameYear ? { month: "short", day: "numeric" } : { year: "numeric", month: "short", day: "numeric" });
  return sameYear ? `${d.getMonth() + 1}월 ${d.getDate()}일` : `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
};
const clamp2: CSSProperties = { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", wordBreak: "keep-all", overflowWrap: "anywhere" };

export function Library(): ReactElement {
  const data = useLibrary((s) => s);
  const mode = useLayoutMode();
  const wide = mode !== "compact";
  const [section, setSection] = useState<Section>({ kind: "all" });
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [drawer, setDrawer] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<
    | { kind: "folder"; folder?: Folder; parentId: string | null }
    | { kind: "rename"; note: NoteMeta }
    | { kind: "move"; ids: string[] }
    | { kind: "confirm"; text: string; action: () => void }
    | null
  >(null);
  const pdfRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);
  // 보관함을 열 때 (로그인해 두었으면) 클라우드와 맞춘다
  const ready = data.ready;
  useEffect(() => {
    if (ready) syncSoon(400);
  }, [ready]);
  // 칸을 바꾸면 고르기 풀기
  useEffect(() => {
    setPicked(new Set());
    setEditing(false);
  }, [section]);

  const notes = useMemo(() => notesIn(data, section, query), [data, section, query]);
  const folders = useMemo(() => (query ? [] : foldersIn(data, section)), [data, section, query]);
  const folderNow = section.kind === "folder" ? data.folders.find((f) => f.id === section.id) : undefined;
  const currentFolderId = section.kind === "folder" ? section.id : null;
  const live = data.notes.filter((n) => !n.trashedAt);

  const title =
    section.kind === "all"
      ? tr("모든 노트", "All notes")
      : section.kind === "favorites"
        ? tr("즐겨찾기", "Favorites")
        : section.kind === "trash"
          ? tr("휴지통", "Trash")
          : section.kind === "folders"
            ? tr("폴더", "Folders")
            : (folderNow?.name ?? tr("폴더", "Folder"));

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setToast(e instanceof Error ? e.message : tr("하지 못했어요", "Something went wrong"));
    } finally {
      setBusy(null);
    }
  };

  const newNote = () =>
    void run(tr("노트를 만드는 중…", "Creating note…"), async () => {
      const id = await createNote(`${tr("새 노트", "New note")} ${fmtDate(Date.now())}`, currentFolderId);
      await openNote(id);
    });

  const importPdf = (file: File) =>
    void run(tr("PDF를 여는 중…", "Opening PDF…"), async () => {
      const { importPdfAsNote } = await import("./importPdf");
      const id = await importPdfAsNote(file, currentFolderId, (d, t) => setBusy(tr(`PDF 쪽 넣는 중… ${d}/${t}`, `Adding PDF pages… ${d}/${t}`)));
      await openNote(id);
    });

  const importFile = (file: File) =>
    void run(tr("노트를 가져오는 중…", "Importing note…"), async () => {
      const { importNoteFile } = await import("../store/noteFile");
      await importNoteFile(file, file.name.replace(/\.(sketchlab|json|zip)$/i, ""), currentFolderId);
      setToast(tr(`"${file.name}"을(를) 새 노트로 가져왔어요`, `Imported "${file.name}" as a new note`));
    });

  const exportNotes = (ids: readonly string[]) =>
    void run(tr("내보내는 중…", "Exporting…"), async () => {
      const { buildNoteZip, noteFileName } = await import("../store/noteFile");
      for (const id of ids) {
        const f = await buildNoteZip(id);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(f.blob);
        a.download = noteFileName(f.title);
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      }
      setToast(
        ids.length > 1
          ? tr(`노트 ${ids.length}권을 파일로 저장했어요`, `Saved ${ids.length} notes as files`)
          : tr("노트를 파일로 저장했어요 · 다른 기기에서 '가져오기'로 열어요", "Saved the note as a file · Open it on another device with Import"),
      );
    });

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const pickedIds = [...picked];

  const go = (s: Section) => {
    setSection(s);
    setDrawer(false);
  };

  const sidebar = (
    <Sidebar
      section={section}
      onGo={go}
      onNewFolder={(parentId) => setDialog({ kind: "folder", parentId })}
      counts={{ all: live.length, fav: live.filter((n) => n.favorite).length, trash: data.notes.length - live.length }}
    />
  );

  return (
    <div style={{ height: "100dvh", display: "flex", background: BG, color: theme.color.ink, fontFamily: theme.font.ui, overflow: "hidden", touchAction: "auto" }}>
      {wide && <aside style={{ width: 252, flex: "0 0 auto", borderRight: `1px solid ${theme.color.sub}`, background: "#FAFAFB", overflowY: "auto" }}>{sidebar}</aside>}
      {!wide && drawer && (
        <div style={{ position: "fixed", inset: 0, zIndex: 40 }} onClick={() => setDrawer(false)}>
          <div style={{ position: "absolute", inset: 0, background: "rgba(26,26,26,0.28)" }} />
          <aside className="sl-pop" onClick={(e) => e.stopPropagation()} style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: "min(300px, 84vw)", background: "#FAFAFB", overflowY: "auto", boxShadow: "8px 0 28px rgba(26,26,26,0.18)" }}>
            {sidebar}
          </aside>
        </div>
      )}

      <section style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        {/* 위 막대 */}
        <header style={{ display: "flex", alignItems: "center", gap: theme.space[2], padding: `calc(${theme.space[3]}px + env(safe-area-inset-top)) ${theme.space[4]}px ${theme.space[2]}px`, flexWrap: "wrap" }}>
          {!wide && (
            <IconBtn label={tr("메뉴", "Menu")} onClick={() => setDrawer(true)}>
              <Menu size={20} />
            </IconBtn>
          )}
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, flex: "1 1 120px", minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</h1>
          <label style={{ display: "flex", alignItems: "center", gap: 6, height: 38, padding: "0 12px", borderRadius: 999, background: "#E9EBEF", flex: "1 1 160px", maxWidth: 280, minWidth: 0 }}>
            <Search size={16} color={theme.color.asymptote} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr("검색", "Search")}
              aria-label={tr("노트 검색", "Search notes")}
              style={{ flex: 1, minWidth: 0, border: "none", background: "transparent", outline: "none", fontSize: 14, color: theme.color.ink }}
            />
            {query && (
              <button type="button" aria-label={tr("검색어 지우기", "Clear search")} onClick={() => setQuery("")} style={{ border: "none", background: "transparent", padding: 0, display: "grid", cursor: "pointer" }}>
                <X size={15} />
              </button>
            )}
          </label>
          <LangToggle />
        </header>
        {/* 단추가 많으면 줄을 바꿔 다 보이게 (폰에서도 옆으로 숨지 않게) */}
        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 4, padding: `0 ${theme.space[3]}px ${theme.space[3]}px`, flex: "0 0 auto" }}>
          {section.kind !== "trash" && (
            <>
              <ActionBtn icon={<FilePlus2 size={17} />} label={tr("노트 작성", "New note")} onClick={newNote} primary />
              <ActionBtn icon={<FileText size={17} />} label={tr("PDF 가져오기", "Import PDF")} onClick={() => pdfRef.current?.click()} />
              <ActionBtn icon={<Upload size={17} />} label={tr("노트 파일 가져오기", "Import note file")} onClick={() => fileRef.current?.click()} />
              {(section.kind === "folders" || section.kind === "folder") && <ActionBtn icon={<FolderPlus size={17} />} label={tr("새 폴더", "New folder")} onClick={() => setDialog({ kind: "folder", parentId: currentFolderId })} />}
            </>
          )}
          <ActionBtn icon={<CheckSquare size={17} />} label={editing ? tr("편집 끝", "Done") : tr("편집", "Select")} onClick={() => (setEditing((e) => !e), setPicked(new Set()))} active={editing} />
          <ActionBtn
            icon={data.view === "grid" ? <List size={17} /> : <LayoutGrid size={17} />}
            label={data.view === "grid" ? tr("목록으로", "List view") : tr("바둑판으로", "Grid view")}
            onClick={() => libraryStore.getState().setData({ view: data.view === "grid" ? "list" : "grid" })}
          />
          <input ref={pdfRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => (e.target.files?.[0] && importPdf(e.target.files[0]), (e.target.value = ""))} />
          <input ref={fileRef} type="file" accept=".sketchlab,.zip,.json,application/json,application/zip" hidden onChange={(e) => (e.target.files?.[0] && importFile(e.target.files[0]), (e.target.value = ""))} />
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: `${theme.space[2]}px ${theme.space[4]}px calc(${theme.space[6] * 2}px + env(safe-area-inset-bottom))`, borderTop: `1px solid ${theme.color.sub}` }}>
          <BackupReminder hasNotes={live.length > 0} />
          {/* 폴더 경로 */}
          {folderNow && (
            <nav aria-label={tr("폴더 경로", "Folder path")} style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 2, fontSize: 13, color: theme.color.asymptote, margin: `${theme.space[1]}px 0 ${theme.space[3]}px` }}>
              <button type="button" onClick={() => setSection({ kind: "folders" })} style={crumb}>
                {tr("폴더", "Folders")}
              </button>
              {folderPath(data.folders, folderNow.id).map((f) => (
                <span key={f.id} style={{ display: "inline-flex", alignItems: "center", gap: 2, minWidth: 0 }}>
                  <ChevronRight size={14} />
                  <button type="button" onClick={() => setSection({ kind: "folder", id: f.id })} style={{ ...crumb, color: f.id === folderNow.id ? theme.color.ink : theme.color.asymptote }}>
                    {f.name}
                  </button>
                </span>
              ))}
              <span style={{ flex: 1 }} />
              <button type="button" onClick={() => setDialog({ kind: "folder", folder: folderNow, parentId: folderNow.parentId })} style={{ ...crumb, color: theme.color.accent }}>
                {tr("폴더 이름·색 바꾸기", "Rename or recolor")}
              </button>
            </nav>
          )}

          {/* 폴더 카드 */}
          {folders.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))", gap: theme.space[3], marginBottom: theme.space[5] }}>
              {folders.map((f) => (
                <FolderCard key={f.id} folder={f} count={folderCount(data, f.id)} onOpen={() => setSection({ kind: "folder", id: f.id })} />
              ))}
            </div>
          )}

          {/* 정렬 */}
          <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 6, margin: `0 0 ${theme.space[2]}px`, fontSize: 13, color: theme.color.asymptote }}>
            <select
              aria-label={tr("정렬", "Sort")}
              value={data.sort}
              onChange={(e) => libraryStore.getState().setData({ sort: e.target.value as Sort })}
              style={{ border: "none", background: "transparent", fontSize: 13, color: theme.color.asymptote, cursor: "pointer" }}
            >
              <option value="updated">{tr("수정 날짜 순", "Date modified")}</option>
              <option value="created">{tr("만든 날짜 순", "Date created")}</option>
              <option value="title">{tr("이름 순", "Name")}</option>
            </select>
            <IconBtn label={data.sortDesc ? tr("내림차순", "Descending") : tr("오름차순", "Ascending")} onClick={() => libraryStore.getState().setData({ sortDesc: !data.sortDesc })} small>
              {data.sortDesc ? <ArrowDown size={16} /> : <ArrowUp size={16} />}
            </IconBtn>
          </div>

          {notes.length === 0 ? (
            <Empty section={section} query={query} />
          ) : data.view === "grid" ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: `${theme.space[5]}px ${theme.space[4]}px` }}>
              {notes.map((n) => (
                <NoteCard
                  key={n.id}
                  note={n}
                  editing={editing}
                  picked={picked.has(n.id)}
                  onOpen={() => (editing ? toggle(n.id) : n.trashedAt ? setToast(tr("휴지통의 노트는 되살린 뒤에 열 수 있어요", "Restore this note from the trash to open it")) : void run(tr("노트를 여는 중…", "Opening note…"), () => openNote(n.id)))}
                  menu={noteMenu(n)}
                />
              ))}
            </div>
          ) : (
            <div style={{ display: "grid", gap: 2 }}>
              {notes.map((n) => (
                <NoteRow
                  key={n.id}
                  note={n}
                  folder={data.folders.find((f) => f.id === n.folderId)}
                  editing={editing}
                  picked={picked.has(n.id)}
                  onOpen={() => (editing ? toggle(n.id) : n.trashedAt ? setToast(tr("휴지통의 노트는 되살린 뒤에 열 수 있어요", "Restore this note from the trash to open it")) : void run(tr("노트를 여는 중…", "Opening note…"), () => openNote(n.id)))}
                  menu={noteMenu(n)}
                />
              ))}
            </div>
          )}
        </div>

        {/* 편집: 고른 노트에 한꺼번에 */}
        {editing && (
          <div className="sl-sheet-up" style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 4, padding: `${theme.space[2]}px ${theme.space[3]}px calc(${theme.space[2]}px + env(safe-area-inset-bottom))`, borderTop: `1px solid ${theme.color.sub}`, background: theme.color.bg }}>
            <span style={{ fontSize: 14, whiteSpace: "nowrap", padding: "0 8px" }}>{tr(`${picked.size}개 고름`, `${picked.size} selected`)}</span>
            <ActionBtn icon={<CheckSquare size={17} />} label={picked.size === notes.length ? tr("모두 풀기", "Deselect all") : tr("모두 고르기", "Select all")} onClick={() => setPicked(picked.size === notes.length ? new Set() : new Set(notes.map((n) => n.id)))} />
            {section.kind === "trash" ? (
              <>
                <ActionBtn icon={<RotateCcw size={17} />} label={tr("되살리기", "Restore")} disabled={!picked.size} onClick={() => (restoreNotes(pickedIds), setPicked(new Set()))} />
                <ActionBtn
                  icon={<Trash2 size={17} />}
                  label={tr("영구 삭제", "Delete forever")}
                  danger
                  disabled={!picked.size}
                  onClick={() => setDialog({ kind: "confirm", text: tr(`노트 ${picked.size}권을 영구 삭제할까요? 되돌릴 수 없어요.`, `Delete ${picked.size === 1 ? "1 note" : `${picked.size} notes`} forever? This can't be undone.`), action: () => void run(tr("지우는 중…", "Deleting…"), async () => (await deleteNotesForever(pickedIds), setPicked(new Set()))) })}
                />
              </>
            ) : (
              <>
                <ActionBtn icon={<Star size={17} />} label={tr("즐겨찾기", "Favorite")} disabled={!picked.size} onClick={() => setFavorite(pickedIds, !pickedIds.every((id) => data.notes.find((n) => n.id === id)?.favorite))} />
                <ActionBtn icon={<FolderInput size={17} />} label={tr("이동", "Move")} disabled={!picked.size} onClick={() => setDialog({ kind: "move", ids: pickedIds })} />
                <ActionBtn icon={<Download size={17} />} label={tr("내보내기", "Export")} disabled={!picked.size} onClick={() => exportNotes(pickedIds)} />
                <ActionBtn icon={<Trash2 size={17} />} label={tr("휴지통", "Trash")} danger disabled={!picked.size} onClick={() => (trashNotes(pickedIds), setPicked(new Set()), setToast(tr("휴지통으로 옮겼어요 · 휴지통에서 되살릴 수 있어요", "Moved to Trash · You can restore it from there")))} />
              </>
            )}
          </div>
        )}
      </section>

      {dialog?.kind === "folder" && (
        <FolderDialog
          folder={dialog.folder}
          folders={data.folders}
          parentId={dialog.parentId}
          onClose={() => setDialog(null)}
          onSave={(name, color, parentId) => {
            if (dialog.folder) updateFolder(dialog.folder.id, { name, color, parentId });
            else createFolder(name, parentId, color);
            setDialog(null);
          }}
          onDelete={
            dialog.folder
              ? () => {
                  const f = dialog.folder as Folder;
                  setDialog({
                    kind: "confirm",
                    text: tr(`"${f.name}" 폴더를 지울까요? 안의 노트는 지우지 않고 한 칸 위로 옮겨요.`, `Delete the folder "${f.name}"? The notes inside won't be deleted; they move up one level.`),
                    action: () => {
                      deleteFolder(f.id);
                      setSection(f.parentId ? { kind: "folder", id: f.parentId } : { kind: "folders" });
                    },
                  });
                }
              : undefined
          }
        />
      )}
      {dialog?.kind === "rename" && (
        <Modal title={tr("노트 이름", "Note name")} onClose={() => setDialog(null)}>
          <NameForm initial={dialog.note.title} onSave={(t) => (renameNote(dialog.note.id, t), setDialog(null))} />
        </Modal>
      )}
      {dialog?.kind === "move" && (
        <Modal title={tr("어느 폴더로 옮길까요?", "Move to which folder?")} onClose={() => setDialog(null)}>
          <FolderPicker
            folders={data.folders}
            onPick={(fid) => {
              moveNotes(dialog.ids, fid);
              setDialog(null);
              setPicked(new Set());
              setToast(fid ? tr(`"${data.folders.find((f) => f.id === fid)?.name}" 폴더로 옮겼어요`, `Moved to "${data.folders.find((f) => f.id === fid)?.name}"`) : tr("폴더 밖으로 옮겼어요", "Moved out of the folder"));
            }}
          />
        </Modal>
      )}
      {dialog?.kind === "confirm" && (
        <Modal title={tr("확인", "Confirm")} onClose={() => setDialog(null)}>
          <p style={{ margin: `0 0 ${theme.space[4]}px`, fontSize: 14, lineHeight: 1.6 }}>{dialog.text}</p>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" onClick={() => setDialog(null)} style={pill(false)}>
              {tr("취소", "Cancel")}
            </button>
            <button type="button" onClick={() => (dialog.action(), setDialog(null))} style={{ ...pill(true), background: theme.color.danger }}>
              {tr("지우기", "Delete")}
            </button>
          </div>
        </Modal>
      )}

      {(busy || toast) && (
        <div role="status" className="sl-pop" style={{ position: "fixed", left: "50%", bottom: `calc(${theme.space[6] * 2}px + env(safe-area-inset-bottom))`, transform: "translateX(-50%)", maxWidth: "min(92vw, 520px)", padding: "10px 16px", borderRadius: 12, background: "rgba(26,26,26,0.88)", color: "#fff", fontSize: 14, textAlign: "center", zIndex: 60, wordBreak: "keep-all" }}>
          {busy ?? toast}
        </div>
      )}
    </div>
  );

  function noteMenu(n: NoteMeta): Array<[string, () => void, boolean?]> {
    if (n.trashedAt)
      return [
        [tr("되살리기", "Restore"), () => restoreNotes([n.id])],
        [tr("영구 삭제", "Delete forever"), () => setDialog({ kind: "confirm", text: tr(`"${n.title}"을(를) 영구 삭제할까요? 되돌릴 수 없어요.`, `Delete "${n.title}" forever? This can't be undone.`), action: () => void run(tr("지우는 중…", "Deleting…"), () => deleteNotesForever([n.id])) }), true],
      ];
    return [
      [tr("이름 바꾸기", "Rename"), () => setDialog({ kind: "rename", note: n })],
      [n.favorite ? tr("즐겨찾기 빼기", "Remove from favorites") : tr("즐겨찾기", "Add to favorites"), () => setFavorite([n.id], !n.favorite)],
      [tr("폴더로 옮기기", "Move to folder"), () => setDialog({ kind: "move", ids: [n.id] })],
      [tr("파일로 내보내기", "Export as file"), () => exportNotes([n.id])],
      [tr("휴지통으로", "Move to Trash"), () => (trashNotes([n.id]), setToast(tr("휴지통으로 옮겼어요 · 휴지통에서 되살릴 수 있어요", "Moved to Trash · You can restore it from there"))), true],
    ];
  }
}

// ─────────────────────────────────────────────────────────── 왼쪽 목록

function Sidebar({ section, onGo, onNewFolder, counts }: { section: Section; onGo: (s: Section) => void; onNewFolder: (parentId: string | null) => void; counts: { all: number; fav: number; trash: number } }): ReactElement {
  const folders = useLibrary((s) => s.folders);
  const notes = useLibrary((s) => s.notes);
  const [open, setOpen] = useState<Set<string>>(() => new Set(folders.filter((f) => !f.parentId).map((f) => f.id)));
  const [storage, setStorage] = useState<{ used: number; quota: number; persisted: boolean } | null>(null);
  useEffect(() => {
    void (async () => {
      const est = await navigator.storage?.estimate?.().catch(() => undefined);
      const persisted = (await navigator.storage?.persisted?.().catch(() => false)) ?? false;
      if (est) setStorage({ used: est.usage ?? 0, quota: est.quota ?? 0, persisted });
    })();
  }, [notes.length]);

  const row = (s: Section, label: string, icon: ReactNode, count: number, depth = 0, extra?: ReactNode) => {
    const on = JSON.stringify(s) === JSON.stringify(section);
    return (
      <div key={JSON.stringify(s)} style={{ display: "flex", alignItems: "center", paddingLeft: 8 + depth * 14, borderRadius: 10, background: on ? "#E6ECFB" : "transparent" }}>
        {extra ?? <span style={{ width: 20 }} />}
        <button
          type="button"
          onClick={() => onGo(s)}
          style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, height: 42, padding: "0 10px 0 4px", border: "none", background: "transparent", color: on ? theme.color.accent : theme.color.ink, fontSize: 14.5, fontWeight: on ? 600 : 400, cursor: "pointer", textAlign: "left" }}
        >
          {icon}
          <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
          <span style={{ fontSize: 12.5, color: theme.color.asymptote, fontVariantNumeric: "tabular-nums" }}>{count}</span>
        </button>
      </div>
    );
  };

  const tree = (parentId: string | null, depth: number): ReactNode[] =>
    folders
      .filter((f) => f.parentId === parentId)
      .flatMap((f) => {
        const kids = folders.some((c) => c.parentId === f.id);
        const isOpen = open.has(f.id);
        const chevron = kids ? (
          <button
            type="button"
            aria-label={isOpen ? tr("접기", "Collapse") : tr("펼치기", "Expand")}
            onClick={() =>
              setOpen((o) => {
                const n = new Set(o);
                if (n.has(f.id)) n.delete(f.id);
                else n.add(f.id);
                return n;
              })
            }
            style={{ width: 20, height: 28, padding: 0, display: "grid", placeItems: "center", border: "none", background: "transparent", color: theme.color.asymptote, cursor: "pointer" }}
          >
            {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>
        ) : undefined;
        return [row({ kind: "folder", id: f.id }, f.name, <FolderIcon size={18} color={f.color} fill={`${f.color}22`} />, folderCount({ notes, folders }, f.id), depth, chevron), ...(isOpen ? tree(f.id, depth + 1) : [])];
      });

  const mb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}GB` : `${Math.max(0.1, n / 1e6).toFixed(1)}MB`);
  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "100%", padding: `calc(${theme.space[3]}px + env(safe-area-inset-top)) ${theme.space[2]}px ${theme.space[3]}px` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 12px 14px", fontSize: 17, fontWeight: 700 }}>
        <NotebookText size={20} color={theme.color.accent} /> SketchLab
      </div>
      {row({ kind: "all" }, tr("모든 노트", "All notes"), <NotebookText size={18} />, counts.all)}
      {row({ kind: "favorites" }, tr("즐겨찾기", "Favorites"), <Star size={18} />, counts.fav)}
      {row({ kind: "trash" }, tr("휴지통", "Trash"), <Trash2 size={18} />, counts.trash)}
      <div style={{ height: 1, background: theme.color.sub, margin: "10px 8px" }} />
      {row({ kind: "folders" }, tr("폴더", "Folders"), <FolderIcon size={18} />, folders.length)}
      {tree(null, 1)}
      <button type="button" onClick={() => onNewFolder(section.kind === "folder" ? section.id : null)} style={{ display: "flex", alignItems: "center", gap: 8, height: 38, margin: "4px 8px", padding: "0 10px", border: `1px dashed ${theme.color.sub}`, borderRadius: 10, background: "transparent", color: theme.color.accent, fontSize: 13.5, cursor: "pointer" }}>
        <FolderPlus size={16} /> {tr("새 폴더", "New folder")}
      </button>
      <span style={{ flex: 1 }} />
      <SyncBox />
      <BackupBox />
      {storage && (
        <div style={{ margin: "12px 8px 0", padding: 12, borderRadius: 12, background: "#EEF0F4", fontSize: 12.5, lineHeight: 1.5, color: theme.color.asymptote, wordBreak: "keep-all" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: theme.color.ink, fontWeight: 600 }}>
            <HardDrive size={15} /> {tr("이 기기의 노트 저장소", "Storage on this device")}
          </div>
          <div>
            {tr(`${mb(storage.used)} 사용 · 남은 공간 약 ${mb(Math.max(0, storage.quota - storage.used))}`, `${mb(storage.used)} used · About ${mb(Math.max(0, storage.quota - storage.used))} free`)}
          </div>
          {storage.persisted ? (
            <div style={{ color: theme.color.accent }}>{tr("영구 보관 켜짐 — 저장 공간이 부족해도 지워지지 않아요", "Persistent storage is on — notes won't be cleared when space runs low")}</div>
          ) : (
            <>
            <div>{tr("영구 보관을 켜면 기기 공간이 부족해도 노트가 저절로 지워지지 않아요", "Turn on persistent storage so your notes aren't cleared automatically when the device runs low on space")}</div>
            <button
              type="button"
              onClick={() => void navigator.storage?.persist?.().then((ok) => setStorage((s) => (s ? { ...s, persisted: ok } : s)))}
              style={{ marginTop: 6, padding: "6px 10px", border: `1px solid ${theme.color.accent}`, borderRadius: 8, background: theme.color.bg, color: theme.color.accent, fontSize: 12.5, cursor: "pointer" }}
            >
              {tr("영구 보관 켜기", "Turn on persistent storage")}
            </button>
            </>
          )}
        </div>
      )}
      <WipeBox />
    </div>
  );
}

/**
 * 내 데이터 모두 지우기 — 이 기기의 노트·사진·설정, (고르면) Drive 앱 폴더까지.
 * 되돌릴 수 없으니 "지우기"를 직접 써야 단추가 켜진다.
 */
function WipeBox(): ReactElement {
  const status = useSync((s) => s.status);
  const connected = driveAvailable() && status !== "off";
  const [open, setOpen] = useState(false);
  const [drive, setDrive] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = typed.trim().toLowerCase() === tr("지우기", "delete") && !busy;
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await deleteAllData({ drive: connected && drive });
      // 다른 탭이 열려 있으면 그 탭을 닫아야 마저 지워진다
      if (r.blocked) setError(tr("다른 SketchLab 탭(또는 설치한 앱 창)을 모두 닫으면 마저 지워져요", "Close every other SketchLab tab (or installed app window) to finish deleting"));
      else window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("지우지 못했어요", "Couldn't delete"));
      setBusy(false);
    }
  };
  const danger = "#C0392B";
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} style={{ margin: "10px 8px 0", padding: "6px 10px", border: "none", background: "transparent", color: theme.color.asymptote, fontSize: 12.5, textDecoration: "underline", cursor: "pointer", textAlign: "left" }}>
        {tr("내 데이터 모두 지우기", "Delete all my data")}
      </button>
    );
  return (
    <div role="dialog" aria-label={tr("내 데이터 모두 지우기", "Delete all my data")} style={{ margin: "12px 8px 0", padding: 12, borderRadius: 12, border: `1px solid ${danger}`, background: "#FDF1EF", fontSize: 12.5, lineHeight: 1.5, color: theme.color.ink, wordBreak: "keep-all" }}>
      <div style={{ fontWeight: 700, color: danger }}>{tr("내 데이터 모두 지우기", "Delete all my data")}</div>
      <div style={{ marginTop: 4 }}>{tr("이 기기의 모든 노트·쪽·사진·PDF와 펜·AI 설정(키 포함), Drive 연결 정보가 지워져요. 되돌릴 수 없어요 — 먼저 백업해 두세요.", "This deletes every note, page, photo and PDF on this device, your pen and AI settings (including keys), and your Drive connection. It can't be undone — back up first.")}</div>
      {connected && (
        <label style={{ display: "flex", gap: 6, alignItems: "flex-start", marginTop: 6, cursor: "pointer" }}>
          <input type="checkbox" checked={drive} onChange={(e) => setDrive(e.target.checked)} style={{ marginTop: 3 }} />
          <span>{tr("Google Drive에 저장된 SketchLab 노트도 지우기 (앱 전용 폴더만 — 다른 Drive 파일은 앱이 볼 수도 없어요)", "Also delete SketchLab notes in Google Drive (only the app's own folder — the app can't even see your other Drive files)")}</span>
        </label>
      )}
      <div style={{ marginTop: 6 }}>
        {tr("계속하려면 ", "Type ")}
        <b>{tr("지우기", "delete")}</b>
        {tr("라고 써 주세요", " to continue")}
      </div>
      <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={tr("확인 글자", "Confirmation text")} placeholder={tr("지우기", "delete")} style={{ marginTop: 4, width: "100%", boxSizing: "border-box", padding: "6px 8px", border: `1px solid ${theme.color.sub}`, borderRadius: 8, fontSize: 13 }} />
      {error && <div style={{ marginTop: 6, color: danger }}>{error}</div>}
      <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
        <button type="button" disabled={!ok} onClick={() => void run()} style={{ padding: "6px 10px", border: "none", borderRadius: 8, background: danger, color: "#fff", fontSize: 12.5, cursor: ok ? "pointer" : "default", opacity: ok ? 1 : 0.4 }}>
          {busy ? tr("지우는 중…", "Deleting…") : tr("모두 지우기", "Delete everything")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            setTyped("");
            setError(null);
          }}
          style={{ padding: "6px 10px", border: `1px solid ${theme.color.sub}`, borderRadius: 8, background: theme.color.bg, color: theme.color.ink, fontSize: 12.5, cursor: "pointer" }}
        >
          {tr("취소", "Cancel")}
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────── 카드

function FolderCard({ folder, count, onOpen }: { folder: Folder; count: number; onOpen: () => void }): ReactElement {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={tr(`폴더 ${folder.name}`, `Folder ${folder.name}`)}
      style={{ position: "relative", height: 84, padding: "10px 12px", border: "none", borderRadius: 14, background: theme.color.bg, boxShadow: "0 1px 3px rgba(26,26,26,0.10)", textAlign: "left", cursor: "pointer", overflow: "hidden" }}
    >
      <span style={{ position: "absolute", top: 0, right: 12, width: 42, height: 6, borderRadius: "0 0 6px 6px", background: folder.color }} />
      <span style={{ display: "block", fontSize: 12, color: theme.color.asymptote }}>{count}</span>
      <span style={{ display: "block", marginTop: 8, fontSize: 14, fontWeight: 600, color: theme.color.ink, ...clamp2 }}>{folder.name}</span>
    </button>
  );
}

function CardMenu({ items }: { items: Array<[string, () => void, boolean?]> }): ReactElement {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, [open]);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      <IconBtn label={tr("더 보기", "More")} onClick={() => setOpen((o) => !o)} small>
        <MoreVertical size={16} />
      </IconBtn>
      {open && (
        <div className="sl-pop" role="menu" style={{ position: "absolute", right: 0, top: "100%", zIndex: 20, minWidth: 150, padding: 4, borderRadius: 12, background: theme.color.bg, boxShadow: "0 8px 28px rgba(26,26,26,0.18)", border: `1px solid ${theme.color.sub}` }}>
          {items.map(([label, fn, danger]) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                fn();
              }}
              style={{ display: "block", width: "100%", padding: "9px 12px", border: "none", borderRadius: 8, background: "transparent", textAlign: "left", fontSize: 14, color: danger ? theme.color.danger : theme.color.ink, whiteSpace: "nowrap", cursor: "pointer" }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Check({ on }: { on: boolean }): ReactElement {
  return (
    <span aria-hidden style={{ width: 22, height: 22, borderRadius: "50%", display: "grid", placeItems: "center", background: on ? theme.color.accent : "rgba(255,255,255,0.92)", border: `2px solid ${on ? theme.color.accent : theme.color.sub}`, color: "#fff", fontSize: 13, fontWeight: 700 }}>
      {on ? "✓" : ""}
    </span>
  );
}

function Cover({ note, height }: { note: NoteMeta; height?: number }): ReactElement {
  return (
    <span style={{ display: "block", width: "100%", aspectRatio: height ? undefined : "3 / 4", height, borderRadius: 10, overflow: "hidden", background: "#FFFFFF", boxShadow: "0 1px 4px rgba(26,26,26,0.12)", border: `1px solid ${theme.color.sub}` }}>
      {note.cover ? <img src={note.cover} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top", display: "block" }} /> : null}
    </span>
  );
}

function NoteCard({ note, editing, picked, onOpen, menu }: { note: NoteMeta; editing: boolean; picked: boolean; onOpen: () => void; menu: Array<[string, () => void, boolean?]> }): ReactElement {
  return (
    <div style={{ display: "grid", gap: 6, minWidth: 0, alignContent: "start" }}>
      <button type="button" aria-label={tr(`노트 ${note.title} 열기`, `Open note ${note.title}`)} onClick={onOpen} style={{ position: "relative", padding: 0, border: "none", background: "transparent", cursor: "pointer", outline: picked ? `3px solid ${theme.color.accent}` : "none", borderRadius: 12 }}>
        <Cover note={note} />
        {editing && (
          <span style={{ position: "absolute", top: 8, left: 8 }}>
            <Check on={picked} />
          </span>
        )}
        {note.favorite && !editing && <Star size={16} fill="#FFC233" color="#FFC233" style={{ position: "absolute", top: 8, right: 8 }} />}
      </button>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 2, minWidth: 0 }}>
        <div style={{ flex: 1, minWidth: 0, paddingLeft: 2 }}>
          <div style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35, ...clamp2 }}>{note.title}</div>
          <div style={{ marginTop: 2, fontSize: 12, color: theme.color.asymptote }}>{fmtDate(note.updatedAt)}</div>
        </div>
        {!editing && <CardMenu items={menu} />}
      </div>
    </div>
  );
}

function NoteRow({ note, folder, editing, picked, onOpen, menu }: { note: NoteMeta; folder: Folder | undefined; editing: boolean; picked: boolean; onOpen: () => void; menu: Array<[string, () => void, boolean?]> }): ReactElement {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", borderRadius: 12, background: picked ? "#E6ECFB" : theme.color.bg }}>
      <button type="button" aria-label={tr(`노트 ${note.title} 열기`, `Open note ${note.title}`)} onClick={onOpen} style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 12, padding: 0, border: "none", background: "transparent", textAlign: "left", cursor: "pointer" }}>
        {editing && <Check on={picked} />}
        <span style={{ width: 40, flex: "0 0 auto" }}>
          <Cover note={note} height={52} />
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 14.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {note.favorite && <Star size={13} fill="#FFC233" color="#FFC233" style={{ marginRight: 4, verticalAlign: -1 }} />}
            {note.title}
          </span>
          <span style={{ display: "block", fontSize: 12, color: theme.color.asymptote, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {fmtDate(note.updatedAt)} · {tr(`${note.pageCount ?? 1}쪽`, (note.pageCount ?? 1) === 1 ? "1 page" : `${note.pageCount} pages`)}{folder ? ` · ${folder.name}` : ""}
          </span>
        </span>
      </button>
      {!editing && <CardMenu items={menu} />}
    </div>
  );
}

function Empty({ section, query }: { section: Section; query: string }): ReactElement {
  const text = query
    ? tr(`"${query}"(이)라는 노트가 없어요`, `No notes match "${query}"`)
    : section.kind === "trash"
      ? tr("휴지통이 비었어요", "Trash is empty")
      : section.kind === "favorites"
        ? tr("즐겨찾기한 노트가 없어요 · 노트의 ⋮에서 즐겨찾기", "No favorites yet · Use a note's ⋮ menu to add one")
        : tr("노트가 없어요 · 위의 '노트 작성'으로 시작하세요", "No notes yet · Tap New note above to start");
  return <p style={{ margin: "48px 0", textAlign: "center", color: theme.color.asymptote, fontSize: 14, wordBreak: "keep-all" }}>{text}</p>;
}

// ─────────────────────────────────────────────────────────── 창

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }): ReactElement {
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 50, display: "grid", placeItems: "center", padding: 16 }} onClick={onClose}>
      <div style={{ position: "absolute", inset: 0, background: "rgba(26,26,26,0.3)" }} />
      <div role="dialog" aria-label={title} className="sl-pop" onClick={(e) => e.stopPropagation()} style={{ position: "relative", width: "min(420px, 100%)", maxHeight: "80dvh", overflowY: "auto", padding: 20, borderRadius: 18, background: theme.color.bg, boxShadow: "0 16px 48px rgba(26,26,26,0.24)", boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "center", marginBottom: 14 }}>
          <strong style={{ flex: 1, fontSize: 16 }}>{title}</strong>
          <IconBtn label={tr("닫기", "Close")} onClick={onClose} small>
            <X size={17} />
          </IconBtn>
        </div>
        {children}
      </div>
    </div>
  );
}

function NameForm({ initial, onSave }: { initial: string; onSave: (name: string) => void }): ReactElement {
  const [v, setV] = useState(initial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(v);
      }}
      style={{ display: "grid", gap: 12 }}
    >
      <input autoFocus value={v} onChange={(e) => setV(e.target.value)} aria-label={tr("이름", "Name")} maxLength={80} style={field} onFocus={(e) => e.currentTarget.select()} />
      <button type="submit" style={{ ...pill(true), justifySelf: "end" }}>
        {tr("저장", "Save")}
      </button>
    </form>
  );
}

function FolderDialog({
  folder,
  folders,
  parentId,
  onClose,
  onSave,
  onDelete,
}: {
  folder?: Folder | undefined;
  folders: readonly Folder[];
  parentId: string | null;
  onClose: () => void;
  onSave: (name: string, color: string, parentId: string | null) => void;
  onDelete?: (() => void) | undefined;
}): ReactElement {
  const [name, setName] = useState(folder?.name ?? "");
  const [color, setColor] = useState(folder?.color ?? FOLDER_COLORS[folders.length % FOLDER_COLORS.length] ?? "#4C7CF0");
  const parent = parentId ? folders.find((f) => f.id === parentId) : undefined;
  return (
    <Modal title={folder ? tr("폴더 바꾸기", "Edit folder") : parent ? tr(`"${parent.name}" 안에 새 폴더`, `New folder in "${parent.name}"`) : tr("새 폴더", "New folder")} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(name, color, parentId);
        }}
        style={{ display: "grid", gap: 14 }}
      >
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("폴더 이름 (예: 수학 1학기 중간고사)", "Folder name (e.g. Math midterm)")} aria-label={tr("폴더 이름", "Folder name")} maxLength={40} style={field} />
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }} aria-label={tr("폴더 색", "Folder color")}>
          {FOLDER_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={tr(`색 ${c}`, `Color ${c}`)}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              style={{ width: 30, height: 30, borderRadius: "50%", border: "none", background: c, boxShadow: color === c ? `0 0 0 2px #fff, 0 0 0 4px ${theme.color.accent}` : "none", cursor: "pointer" }}
            />
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {onDelete && (
            <button type="button" onClick={onDelete} style={{ ...pill(false), color: theme.color.danger }}>
              {tr("폴더 지우기", "Delete folder")}
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button type="submit" style={pill(true)}>
            {folder ? tr("저장", "Save") : tr("만들기", "Create")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function FolderPicker({ folders, onPick }: { folders: readonly Folder[]; onPick: (id: string | null) => void }): ReactElement {
  const rows = (parentId: string | null, depth: number): ReactNode[] =>
    folders
      .filter((f) => f.parentId === parentId)
      .flatMap((f) => [
        <button key={f.id} type="button" onClick={() => onPick(f.id)} style={{ ...pickRow, paddingLeft: 12 + depth * 18 }}>
          <FolderIcon size={18} color={f.color} fill={`${f.color}22`} />
          <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{f.name}</span>
        </button>,
        ...rows(f.id, depth + 1),
      ]);
  return (
    <div style={{ display: "grid", gap: 2 }}>
      <button type="button" onClick={() => onPick(null)} style={pickRow}>
        <NotebookText size={18} />
        <span>{tr("폴더 없음 (맨 위)", "No folder (top level)")}</span>
      </button>
      {rows(null, 0)}
      {folders.length === 0 && <p style={{ margin: "8px 4px", fontSize: 13, color: theme.color.asymptote }}>{tr("아직 폴더가 없어요 · 왼쪽 목록의 '새 폴더'로 만드세요", "No folders yet · Create one with New folder in the sidebar")}</p>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────── 작은 단추들

function IconBtn({ label, onClick, children, small = false }: { label: string; onClick: () => void; children: ReactNode; small?: boolean }): ReactElement {
  const s = small ? 32 : 40;
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} style={{ width: s, height: s, flex: "0 0 auto", display: "grid", placeItems: "center", border: "none", borderRadius: 10, background: "transparent", color: theme.color.ink, cursor: "pointer" }}>
      {children}
    </button>
  );
}

function ActionBtn({ icon, label, onClick, primary = false, active = false, danger = false, disabled = false }: { icon: ReactNode; label: string; onClick: () => void; primary?: boolean; active?: boolean; danger?: boolean; disabled?: boolean }): ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        flex: "0 0 auto",
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        height: 36,
        padding: "0 12px",
        border: primary ? "none" : `1px solid ${active ? theme.color.accent : "transparent"}`,
        borderRadius: 999,
        background: primary ? theme.color.accent : active ? "#E6ECFB" : "transparent",
        color: primary ? "#fff" : danger ? theme.color.danger : active ? theme.color.accent : theme.color.ink,
        fontSize: 13.5,
        fontWeight: primary ? 600 : 500,
        whiteSpace: "nowrap",
        opacity: disabled ? 0.4 : 1,
        cursor: disabled ? "default" : "pointer",
      }}
    >
      {icon}
      {label}
    </button>
  );
}

const crumb: CSSProperties = { border: "none", background: "transparent", padding: "2px 4px", fontSize: 13, color: theme.color.asymptote, cursor: "pointer", maxWidth: 180, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
const field: CSSProperties = { width: "100%", height: 42, boxSizing: "border-box", padding: "0 12px", border: `1px solid ${theme.color.sub}`, borderRadius: 10, fontSize: 15, outline: "none" };
const pickRow: CSSProperties = { display: "flex", alignItems: "center", gap: 10, height: 40, padding: "0 12px", border: "none", borderRadius: 10, background: "transparent", fontSize: 14, color: theme.color.ink, textAlign: "left", cursor: "pointer" };
const pill = (primary: boolean): CSSProperties => ({ height: 38, padding: "0 16px", border: primary ? "none" : `1px solid ${theme.color.sub}`, borderRadius: 999, background: primary ? theme.color.accent : theme.color.bg, color: primary ? "#fff" : theme.color.ink, fontSize: 14, fontWeight: 600, cursor: "pointer" });

// ─────────────────────────────────────────────────────────── 자동 백업

const agoText = (t: number) => {
  if (!t) return tr("아직 없음", "never");
  const m = Math.round((Date.now() - t) / 60000);
  const h = Math.round(m / 60);
  const d = Math.round(m / 1440);
  if (m < 1) return tr("방금", "just now");
  if (m < 60) return tr(`${m}분 전`, `${m} min ago`);
  if (m < 1440) return tr(`${h}시간 전`, h === 1 ? "1 hour ago" : `${h} hours ago`);
  return tr(`${d}일 전`, d === 1 ? "1 day ago" : `${d} days ago`);
};

/** 왼쪽 목록 아래: 백업 폴더(된다면) 또는 전체 백업 받기 */
function BackupBox(): ReactElement {
  const lastAt = useBackup((s) => s.lastAt);
  const folder = useBackup((s) => s.folderName);
  const needsPermission = useBackup((s) => s.needsPermission);
  const status = useBackup((s) => s.status);
  const [busy, setBusy] = useState(false);
  const go = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  const small = { marginTop: 6, marginRight: 6, padding: "6px 10px", border: `1px solid ${theme.color.accent}`, borderRadius: 8, background: theme.color.bg, color: theme.color.accent, fontSize: 12.5, cursor: busy ? "default" : "pointer", opacity: busy ? 0.5 : 1 } as const;
  return (
    <div style={{ margin: "12px 8px 0", padding: 12, borderRadius: 12, background: "#EEF0F4", fontSize: 12.5, lineHeight: 1.5, color: theme.color.asymptote, wordBreak: "keep-all" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, color: theme.color.ink, fontWeight: 600 }}>
        <Download size={15} /> {tr("자동 백업", "Auto backup")}
      </div>
      {folderBackupSupported() ? (
        folder ? (
          <>
            <div style={{ overflowWrap: "anywhere" }}>
              {tr(`폴더 "${folder}" · 마지막 ${agoText(lastAt)}`, `Folder "${folder}" · Last backup ${agoText(lastAt)}`)}
            </div>
            <div>{tr("노트를 닫을 때마다 바뀐 노트를 저절로 저장해요", "Changed notes are saved automatically whenever you close a note")}</div>
            {needsPermission ? (
              <button type="button" disabled={busy} onClick={() => void go(() => backupNow(true))} style={small}>
                {tr("백업 폴더 다시 허락", "Allow backup folder again")}
              </button>
            ) : (
              <button type="button" disabled={busy} onClick={() => void go(() => backupNow(true))} style={small}>
                {tr("지금 백업", "Back up now")}
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => void go(chooseBackupFolder)} style={small}>
              {tr("폴더 바꾸기", "Change folder")}
            </button>
          </>
        ) : (
          <>
            <div>{tr("폴더를 골라 두면 노트를 닫을 때마다 저절로 백업해요 (드라이브 폴더를 고르면 클라우드까지)", "Pick a folder and notes back up automatically whenever you close one (pick a cloud-synced folder to back up to the cloud too)")}</div>
            <button type="button" disabled={busy} onClick={() => void go(chooseBackupFolder)} style={small}>
              {tr("백업 폴더 고르기", "Choose backup folder")}
            </button>
          </>
        )
      ) : (
        <>
          <div>{tr(`마지막 백업 ${agoText(lastAt)} · 받은 파일을 드라이브·클라우드에 두세요`, `Last backup ${agoText(lastAt)} · Keep the downloaded file on a drive or in the cloud`)}</div>
          <button type="button" disabled={busy} onClick={() => void go(downloadFullBackup)} style={small}>
            {tr("모든 노트 백업 받기", "Download backup of all notes")}
          </button>
        </>
      )}
      {status && <div style={{ marginTop: 4, color: theme.color.accent }}>{status}</div>}
    </div>
  );
}

/** 마지막 백업이 7일 넘었으면 보관함 위에 한 줄 (이번에 닫으면 다시 열 때까지 안 보임) */
function BackupReminder({ hasNotes }: { hasNotes: boolean }): ReactElement | null {
  const lastAt = useBackup((s) => s.lastAt);
  const folder = useBackup((s) => s.folderName);
  const needsPermission = useBackup((s) => s.needsPermission);
  const [hidden, setHidden] = useState(false);
  if (hidden || !backupOverdue(lastAt, hasNotes) || (folder && !needsPermission)) return null;
  return (
    <div role="status" className="sl-pop" style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, margin: `0 0 ${theme.space[3]}px`, padding: "10px 12px", borderRadius: 12, background: "#FFF6E0", color: "#7A5200", fontSize: 13.5, wordBreak: "keep-all" }}>
      <span style={{ flex: "1 1 200px" }}>
        {lastAt ? tr(`마지막 백업이 ${agoText(lastAt)}이에요.`, `Your last backup was ${agoText(lastAt)}.`) : tr("아직 백업한 적이 없어요.", "You haven't backed up yet.")}
        {tr(" 기기 저장소만 믿지 말고 백업해 두세요.", " Don't rely on device storage alone — make a backup.")}
      </span>
      <button
        type="button"
        onClick={() => void (folder ? backupNow(true) : folderBackupSupported() ? chooseBackupFolder() : downloadFullBackup())}
        style={{ padding: "6px 12px", border: "none", borderRadius: 999, background: "#7A5200", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}
      >
        {tr("지금 백업", "Back up now")}
      </button>
      <button type="button" aria-label={tr("닫기", "Close")} onClick={() => setHidden(true)} style={{ border: "none", background: "transparent", color: "#7A5200", cursor: "pointer", display: "grid" }}>
        <X size={16} />
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────── 동기화 (사용자 자신의 Google Drive)

/** 왼쪽 목록 아래: 여러 기기에서 같은 노트 — Google Drive에 연결 → 상태·지금 동기화·연결 끊기 */
function SyncBox(): ReactElement | null {
  const name = useSync((s) => s.name);
  const status = useSync((s) => s.status);
  const message = useSync((s) => s.message);
  const lastAt = useSync((s) => s.lastAt);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // 이 빌드에 Google 앱 ID가 없으면 (개발 중 등) 칸을 보이지 않는다
  if (!driveAvailable()) return null;
  const small = { marginTop: 6, marginRight: 6, padding: "6px 10px", border: `1px solid ${theme.color.accent}`, borderRadius: 8, background: theme.color.bg, color: theme.color.accent, fontSize: 12.5, cursor: busy ? "default" : "pointer", opacity: busy ? 0.5 : 1, whiteSpace: "nowrap" } as const;
  const go = async (fn: () => Promise<string | null | void>) => {
    setBusy(true);
    setNote(null);
    try {
      const r = await fn();
      if (r) setNote(r);
    } finally {
      setBusy(false);
    }
  };

  let body: ReactNode;
  if (status === "off") {
    body = (
      <>
        <div>{tr("내 Google Drive에 노트를 보관하면 태블릿·PC 어디서나 같은 노트를 써요. 노트는 Drive의 앱 전용 폴더에만 저장되고, 다른 사람(앱 만든 사람 포함)은 볼 수 없어요", "Keep your notes in your own Google Drive to use them on any tablet or PC. They're stored only in the app's private Drive folder, and no one else (not even the app's developer) can see them")}</div>
        <button type="button" disabled={busy} onClick={() => void go(connect)} style={{ ...small, background: theme.color.accent, color: "#fff" }}>
          {tr("Google Drive에 연결", "Connect Google Drive")}
        </button>
      </>
    );
  } else if (status === "reconnect") {
    body = (
      <>
        {name && <div style={{ overflowWrap: "anywhere" }}>{name}</div>}
        <div>{tr("동기화하려면 한 번 눌러 주세요 (Google 연결은 한 시간마다 새로 받아요)", "Tap once to sync (the Google connection renews every hour)")}</div>
        <div style={{ display: "flex", flexWrap: "wrap" }}>
          <button type="button" disabled={busy} onClick={() => void go(connect)} style={{ ...small, background: theme.color.accent, color: "#fff" }}>
            {tr("다시 연결", "Reconnect")}
          </button>
          <button type="button" disabled={busy} onClick={() => void go(disconnect)} style={{ ...small, borderColor: theme.color.sub, color: theme.color.asymptote }}>
            {tr("연결 끊기", "Disconnect")}
          </button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        {name && <div style={{ overflowWrap: "anywhere" }}>{tr(`${name}의 Google Drive`, `${name}'s Google Drive`)}</div>}
        <div>
          {status === "syncing" ? tr("동기화하는 중…", "Syncing…") : status === "error" ? "" : tr(`마지막 동기화 ${agoText(lastAt)}`, `Last synced ${agoText(lastAt)}`)}
          {message && status !== "syncing" && status !== "error" ? ` · ${message}` : ""}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap" }}>
          <button type="button" disabled={busy || status === "syncing"} onClick={() => void go(syncNow)} style={small}>
            {tr("지금 동기화", "Sync now")}
          </button>
          <button type="button" disabled={busy} onClick={() => void go(disconnect)} style={{ ...small, borderColor: theme.color.sub, color: theme.color.asymptote }}>
            {tr("연결 끊기", "Disconnect")}
          </button>
        </div>
      </>
    );
  }

  return (
    <div style={{ margin: "12px 8px 0", padding: 12, borderRadius: 12, background: "#EEF0F4", fontSize: 12.5, lineHeight: 1.5, color: theme.color.asymptote, wordBreak: "keep-all" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, color: theme.color.ink, fontWeight: 600 }}>
        <Cloud size={15} /> {tr("동기화", "Sync")}
      </div>
      {body}
      {(note || status === "error") && <div style={{ marginTop: 4, color: status === "error" && !note ? theme.color.danger : theme.color.accent, overflowWrap: "anywhere" }}>{note ?? message}</div>}
    </div>
  );
}
