import { useState } from "react";
import { useAutosave } from "../hooks/useAutosave";
import { useSearchParams } from "react-router-dom";
import { Plus, Search, Pin, Trash2, NotebookPen } from "lucide-react";
import { useCollection, useAction } from "../lib/api";
import type { Note } from "../lib/types";
import {
  PageTitle,
  MarkdownEditor,
  useDebounced,
  Modal,
  Empty,
  Loading,
} from "../components/ui";
export default function Notes() {
  const [params] = useSearchParams();
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search, 250);
  const query = useCollection<Note>(
    "/notes?q=" + encodeURIComponent(debounced),
  );
  const [selected, setSelected] = useState<string | null>(params.get("note"));
  const [deleting, setDeleting] = useState<Note | null>(null);
  const action = useAction();
  const note = query.data?.find((n) => n.id === selected);
  return (
    <>
      <PageTitle
        eyebrow="YOUR UNDERSTANDING, IN YOUR WORDS"
        title="Notes & reflections"
        description="Capture the explanation that finally made it click."
        actions={
          <button
            className="button primary"
            disabled={action.isPending}
            onClick={() =>
              action.mutate(
                { path: "/notes", data: { title: "Untitled note", body: "" } },
                { onSuccess: (r) => setSelected((r as Note).id) },
              )
            }
          >
            <Plus size={16} />
            New note
          </button>
        }
      />
      <div className="notes-layout panel">
        <aside className="notes-sidebar">
          <div className="search-input">
            <Search size={17} />
            <input
              aria-label="Search notes"
              placeholder="Search your notes…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {query.isLoading ? (
            <Loading />
          ) : query.data?.length ? (
            query.data.map((n) => (
              <button
                className={`note-list-item ${n.id === selected ? "selected" : ""}`}
                key={n.id}
                onClick={() => setSelected(n.id)}
              >
                <div>
                  <NotebookPen size={16} />
                  <strong>{n.title}</strong>
                  {n.pinned && <Pin size={14} />}
                </div>
                <p>
                  {n.body.replace(/[#*`>]/g, "").slice(0, 80) ||
                    "Your next thought goes here…"}
                </p>
                <small>{new Date(n.updated_at).toLocaleDateString()}</small>
              </button>
            ))
          ) : (
            <p className="panel-empty-text">No notes found.</p>
          )}
          {query.hasNextPage && (
            <button
              className="button load-more"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              Load more notes
            </button>
          )}
        </aside>
        <div className="note-main">
          {note ? (
            <NoteEditor
              key={note.id}
              note={note}
              onDelete={() => setDeleting(note)}
              onRefresh={() => void query.refetch()}
            />
          ) : (
            <Empty
              title="A place to think on paper"
              description="Select a note or start a new one. Markdown lets your thoughts have structure."
            />
          )}
        </div>
      </div>
      <Modal
        title="Delete this note?"
        open={!!deleting}
        onOpenChange={() => setDeleting(null)}
        description="This permanently removes the note from your private workspace."
      >
        <p>Delete “{deleting?.title}”?</p>
        <button
          className="button destructive"
          disabled={action.isPending}
          onClick={() => {
            if (deleting)
              action.mutate(
                { path: `/notes/${deleting.id}`, method: "DELETE" },
                {
                  onSuccess: () => {
                    setDeleting(null);
                    setSelected(null);
                  },
                },
              );
          }}
        >
          Delete note
        </button>
      </Modal>
    </>
  );
}
function NoteEditor({
  note: n,
  onDelete,
  onRefresh,
}: {
  note: Note;
  onDelete: () => void;
  onRefresh: () => void;
}) {
  const [title, setTitle] = useState(n.title);
  const [body, setBody] = useState(n.body);
  const [pinned, setPinned] = useState(n.pinned);
  const autosave = useAutosave({
    path: `/notes/${n.id}`,
    method: "PUT",
    value: {
      title: title.trim() || "Untitled note",
      body,
      pinned,
      target_type: n.target_type,
      target_id: n.target_id,
    },
    onSaved: onRefresh,
  });
  const status = autosave.status;
  const lastUpdated = autosave.savedAt ?? n.updated_at;
  return (
    <>
      <div className="note-toolbar">
        <span className="muted" role="status">
          {status} · Updated {new Date(lastUpdated).toLocaleString()}
        </span>
        <div className="actions">
          <button
            className={`icon-button ${pinned ? "accent" : ""}`}
            aria-label="Pin note"
            onClick={() => {
              setPinned(!pinned);
            }}
          >
            <Pin size={17} />
          </button>
          <button
            className="icon-button danger"
            aria-label="Delete note"
            onClick={onDelete}
          >
            <Trash2 size={17} />
          </button>
        </div>
      </div>
      <input
        className="note-title-input"
        aria-label="Note title"
        maxLength={300}
        value={title}
        onChange={(e) => {
          setTitle(e.target.value);
        }}
        onBlur={() => {
          if (!title.trim()) setTitle("Untitled note");
        }}
      />
      <MarkdownEditor
        label="Note content"
        value={body}
        onChange={(v) => {
          setBody(v);
        }}
        rows={22}
        saveStatus={status}
      />
      <button className="button" onClick={() => void autosave.flush()}>
        Save now
      </button>
    </>
  );
}
