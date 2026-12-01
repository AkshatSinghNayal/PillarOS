import { useState } from "react";
import {
  Plus,
  Search,
  BookOpen,
  Bookmark,
  Check,
  ExternalLink,
  Trash2,
  Pencil,
} from "lucide-react";
import {
  useApi,
  useCollection,
  useAction,
  field,
  numberField,
} from "../lib/api";
import type { Resource, Pillar, Topic, Roadmap } from "../lib/types";
import {
  PageTitle,
  Loading,
  Empty,
  Modal,
  Submit,
  MarkdownEditor,
  useDebounced,
} from "../components/ui";
export default function Resources() {
  const [search, setSearch] = useState("");
  const q = useDebounced(search, 250);
  const [pillar, setPillar] = useState("");
  const [type, setType] = useState("");
  const [completed, setCompleted] = useState("");
  const [editing, setEditing] = useState<Resource | null | undefined>();
  const [deleting, setDeleting] = useState<Resource | null>(null);
  const [remarks, setRemarks] = useState("");
  const query = useCollection<Resource>(
    `/resources?limit=1000&q=${encodeURIComponent(q)}${pillar ? "&pillar_id=" + pillar : ""}${type ? "&type=" + type : ""}${completed ? "&completed=" + completed : ""}`,
  );
  const pillars = useApi<Pillar[]>("/pillars");
  const topics = useApi<Topic[]>("/topics?limit=2000");
  const maps = useApi<Roadmap[]>("/roadmaps?limit=500");
  const [formPillar, setFormPillar] = useState("");
  const action = useAction();
  return (
    <>
      <PageTitle
        eyebrow="GOOD SOURCES, WITHIN REACH"
        title="Resource library"
        description="Your documentation, articles, and practice material. All in one place."
        actions={
          <button
            className="button primary"
            onClick={() => {
              setEditing(null);
              setRemarks("");
              setFormPillar("");
            }}
          >
            <Plus size={16} />
            Add resource
          </button>
        }
      />
      <div className="filter-bar resource-filters">
        <div className="search-input">
          <Search size={17} />
          <input
            aria-label="Search resources"
            value={search}
            placeholder="Find a resource…"
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          aria-label="Filter resources by pillar"
          value={pillar}
          onChange={(e) => setPillar(e.target.value)}
        >
          <option value="">All pillars</option>
          {pillars.data?.map((p) => (
            <option value={p.id} key={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        <select
          aria-label="Resource type"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">All types</option>
          {[
            "documentation",
            "video",
            "article",
            "book",
            "course",
            "exercise",
            "repository",
          ].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select
          aria-label="Completion filter"
          value={completed}
          onChange={(e) => setCompleted(e.target.value)}
        >
          <option value="">Any progress</option>
          <option value="false">Incomplete</option>
          <option value="true">Completed</option>
        </select>
      </div>
      {query.isLoading ? (
        <Loading />
      ) : query.error ? (
        <div className="error">{query.error.message}</div>
      ) : query.data?.length ? (
        <div className="resource-grid">
          {query.data.map((r) => (
            <article key={r.id} className="panel resource-card">
              <div className="pillar-card-top">
                <span className="pillar-icon">
                  <BookOpen size={20} />
                </span>
                <span className="badge">{r.type}</span>
                <button
                  className={`icon-button ${r.bookmarked ? "accent" : ""}`}
                  aria-label={`Bookmark ${r.title}`}
                  onClick={() =>
                    action.mutate({
                      path: `/resources/${r.id}`,
                      method: "PATCH",
                      data: { bookmarked: !r.bookmarked },
                    })
                  }
                >
                  <Bookmark size={16} />
                </button>
              </div>
              <a
                className="resource-title"
                href={r.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {r.title}
                <ExternalLink size={15} />
              </a>
              <p className="resource-domain">{new URL(r.url).hostname}</p>
              <span className="muted">
                {pillars.data?.find((p) => p.id === r.pillar_id)?.title}
              </span>
              {r.remarks && (
                <p className="resource-remark">{r.remarks.slice(0, 180)}</p>
              )}
              <div className="resource-footer">
                <button
                  className={`button small ${r.completed ? "success" : ""}`}
                  onClick={() =>
                    action.mutate({
                      path: `/resources/${r.id}`,
                      method: "PATCH",
                      data: { completed: !r.completed },
                    })
                  }
                >
                  <Check size={14} />
                  {r.completed ? "Completed" : "Mark complete"}
                </button>
                <button
                  className="icon-button"
                  aria-label="Edit resource remarks"
                  onClick={() => {
                    setEditing(r);
                    setRemarks(r.remarks);
                    setFormPillar(r.pillar_id);
                  }}
                >
                  <Pencil size={15} />
                </button>
                <button
                  className="icon-button danger"
                  aria-label="Delete resource"
                  onClick={() => setDeleting(r)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="panel">
          <Empty
            title="A library that grows with you"
            description="Resources from imported topics appear here automatically. Add your own trusted references anytime."
          />
        </div>
      )}
      {query.hasNextPage && (
        <button
          className="button load-more"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Load more resources
        </button>
      )}
      <Modal
        title={editing ? "Resource remarks" : "Add a learning resource"}
        open={editing !== undefined}
        onOpenChange={(v) => {
          if (!v) setEditing(undefined);
        }}
      >
        {editing !== undefined && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              await action.mutateAsync({
                path: editing ? `/resources/${editing.id}` : "/resources",
                method: editing ? "PATCH" : "POST",
                data: editing
                  ? { remarks }
                  : {
                      title: field(f, "title"),
                      url: field(f, "url"),
                      pillar_id: formPillar,
                      topic_id: field(f, "topic_id") || null,
                      type: field(f, "type"),
                      estimated_minutes: numberField(f, "estimated_minutes"),
                      remarks,
                    },
              });
              setEditing(undefined);
            }}
          >
            {!editing && (
              <>
                <label>
                  Title
                  <input name="title" required maxLength={300} />
                </label>
                <label>
                  URL
                  <input
                    type="url"
                    name="url"
                    required
                    placeholder="https://…"
                    maxLength={4000}
                  />
                </label>
                <div className="form-row">
                  <label>
                    Pillar
                    <select
                      required
                      value={formPillar}
                      onChange={(e) => setFormPillar(e.target.value)}
                    >
                      <option value="">Select pillar</option>
                      {pillars.data
                        ?.filter((p) => !p.archived)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Type
                    <select name="type">
                      {[
                        "documentation",
                        "video",
                        "article",
                        "book",
                        "course",
                        "exercise",
                        "repository",
                      ].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="form-row">
                  <label>
                    Linked topic
                    <select name="topic_id">
                      <option value="">None</option>
                      {topics.data
                        ?.filter((t) =>
                          maps.data?.some(
                            (r) =>
                              r.id === t.roadmap_id &&
                              r.pillar_id === formPillar,
                          ),
                        )
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.title}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Estimated duration (min)
                    <input
                      name="estimated_minutes"
                      type="number"
                      min={0}
                      defaultValue={0}
                    />
                  </label>
                </div>
              </>
            )}
            <MarkdownEditor value={remarks} onChange={setRemarks} rows={5} />
            <Submit pending={action.isPending}>
              {editing ? "Save remarks" : "Add resource"}
            </Submit>
          </form>
        )}
      </Modal>
      <Modal
        title="Remove resource?"
        open={!!deleting}
        onOpenChange={() => setDeleting(null)}
        description="This removes the resource and its completion record from your library."
      >
        <p>Remove “{deleting?.title}”?</p>
        <button
          className="button destructive"
          onClick={() => {
            if (deleting)
              action.mutate(
                { path: `/resources/${deleting.id}`, method: "DELETE" },
                { onSuccess: () => setDeleting(null) },
              );
          }}
        >
          Remove resource
        </button>
      </Modal>
    </>
  );
}
