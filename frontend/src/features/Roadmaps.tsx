import { useAutosave } from "../hooks/useAutosave";
import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  Plus,
  Upload,
  BookOpen,
  ChevronRight,
  Clock3,
  Bookmark,
  RotateCcw,
  Trash2,
  Download,
  Pencil,
} from "lucide-react";
import { toast } from "sonner";
import {
  useApi,
  useCollection,
  useAction,
  field,
  numberField,
  download,
} from "../lib/api";
import type { Pillar, Roadmap, Topic, Status, Week, Day } from "../lib/types";
import {
  PageTitle,
  Loading,
  ErrorState,
  Empty,
  Modal,
  Submit,
  ProgressBar,
  PillarIcon,
  StatusBadge,
  Markdown,
  MarkdownEditor,
} from "../components/ui";
export default function Roadmaps() {
  const [params] = useSearchParams();
  const [pillar, setPillar] = useState(params.get("pillar") ?? "");
  const query = useCollection<Roadmap>(
    "/roadmaps" + (pillar ? "?pillar_id=" + pillar : ""),
  );
  const pillars = useApi<Pillar[]>("/pillars");
  const [create, setCreate] = useState(false);
  const action = useAction();
  return (
    <>
      <PageTitle
        eyebrow="A PATH FOR EVERY PILLAR"
        title="Your roadmaps"
        description="Structured learning, from the first concept to the final assessment."
        actions={
          <>
            <button className="button" onClick={() => setCreate(true)}>
              <Plus size={16} />
              New roadmap
            </button>
            <Link className="button primary" to="/import">
              <Upload size={16} />
              Import roadmap
            </Link>
          </>
        }
      />
      <div className="filter-bar">
        <select
          aria-label="Filter roadmaps by pillar"
          value={pillar}
          onChange={(e) => setPillar(e.target.value)}
        >
          <option value="">All pillars</option>
          {pillars.data?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        <span className="muted">Mastery is measured one topic at a time.</span>
      </div>
      {query.isLoading ? (
        <Loading />
      ) : query.error ? (
        <ErrorState error={query.error} />
      ) : query.data?.length ? (
        <div className="roadmap-grid">
          {query.data.map((r) => {
            const p = pillars.data?.find((p) => p.id === r.pillar_id);
            return (
              <Link
                key={r.id}
                to={`/roadmaps/${r.id}`}
                className="roadmap-card panel"
              >
                <div className="pillar-card-top">
                  <PillarIcon color={p?.color ?? "#818CF8"} icon={p?.icon} />
                  <span className="badge">{p?.title}</span>
                </div>
                <h2>{r.title}</h2>
                <p>
                  {r.description ||
                    "Your next chapter starts with the next topic."}
                </p>
                <div className="pillar-progress-label">
                  <span>
                    {r.progress.mastered} of {r.progress.total} topics mastered
                  </span>
                  <strong>{r.progress.percentage}%</strong>
                </div>
                <ProgressBar value={r.progress.percentage} color={p?.color} />
                <div className="roadmap-footer">
                  <span>
                    {r.progress.learning} learning ·{" "}
                    {r.progress.revision_needed} to revise
                  </span>
                  <ChevronRight size={17} />
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="panel">
          <Empty
            title="Bring your learning plan to life"
            description="Import your JSON, CSV, or structured Markdown roadmap. Your weeks, topics, and assessments stay connected."
            action="Import your first roadmap"
            to="/import"
          />
        </div>
      )}
      {query.hasNextPage && (
        <button
          className="button load-more"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Load more roadmaps
        </button>
      )}
      <Modal title="Create a roadmap" open={create} onOpenChange={setCreate}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await action.mutateAsync({
              path: "/roadmaps",
              data: {
                pillar_id: field(f, "pillar_id"),
                external_id: field(f, "external_id"),
                title: field(f, "title"),
                description: field(f, "description"),
              },
            });
            setCreate(false);
          }}
        >
          <label>
            Pillar
            <select name="pillar_id" required defaultValue={pillar}>
              <option value="">Select a pillar</option>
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
            Title
            <input name="title" required maxLength={300} />
          </label>
          <label>
            Stable external ID
            <input
              name="external_id"
              required
              maxLength={200}
              placeholder="e.g. python-backend-2026"
            />
          </label>
          <label>
            Description
            <textarea name="description" rows={3} />
          </label>
          <Submit pending={action.isPending}>Create roadmap</Submit>
        </form>
      </Modal>
    </>
  );
}
type HierarchyEditor = {
  kind: "week" | "day" | "topic";
  parent: string;
  number?: number;
  current?: Week | Day;
};
export function RoadmapDetail() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const query = useApi<Roadmap>(`/roadmaps/${id}`);
  const [selected, setSelected] = useState<string | null>(params.get("topic"));
  const [editor, setEditor] = useState<HierarchyEditor | null>(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [view, setView] = useState("tree");
  const action = useAction();
  useEffect(() => {
    if (params.get("topic")) setSelected(params.get("topic"));
  }, [params]);
  if (query.isLoading) return <Loading />;
  if (query.error) return <ErrorState error={query.error} />;
  const r = query.data;
  if (!r) return null;
  const allTopics =
    r.weeks?.flatMap((w) => w.days.flatMap((d) => d.topics)) ?? [];
  const topic = allTopics.find((t) => t.id === selected);
  return (
    <>
      <Link className="back-link" to="/roadmaps">
        Roadmaps / {r.title}
      </Link>
      <PageTitle
        eyebrow="YOUR LEARNING PATH"
        title={r.title}
        description={r.description}
        actions={
          <>
            <button
              className="icon-button"
              aria-label="Edit roadmap"
              onClick={() => setEditing(true)}
            >
              <Pencil size={17} />
            </button>
            <button
              className="icon-button"
              aria-label="Export roadmap"
              onClick={() =>
                void download(
                  `/exports/roadmaps/${id}`,
                  `${r.external_id}.json`,
                )
              }
            >
              <Download size={17} />
            </button>
            <button
              className="icon-button danger"
              aria-label="Delete roadmap"
              onClick={() => setDeleting(true)}
            >
              <Trash2 size={17} />
            </button>
            <button
              className="button primary"
              onClick={() =>
                setEditor({
                  kind: "week",
                  parent: r.id,
                  number: (r.weeks?.length ?? 0) + 1,
                })
              }
            >
              <Plus size={16} />
              Add week
            </button>
          </>
        }
      />
      <div className="roadmap-summary panel">
        <div>
          <strong>{r.progress.percentage}%</strong>
          <span>curriculum mastered</span>
        </div>
        <ProgressBar value={r.progress.percentage} />
        <div className="actions">
          <StatusBadge status="MASTERED" />
          {r.progress.mastered}
          <StatusBadge status="LEARNING" />
          {r.progress.learning}
          <StatusBadge status="REVISION_NEEDED" />
          {r.progress.revision_needed}
        </div>
      </div>
      {(r.objectives.length > 0 || r.prerequisites.length > 0) && (
        <details className="panel roadmap-objectives">
          <summary>Learning objectives & prerequisites</summary>
          <div className="two-columns">
            <div>
              <h3>Objectives</h3>
              <ul>
                {r.objectives.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Prerequisites</h3>
              <ul>
                {r.prerequisites.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          </div>
        </details>
      )}
      <div className="filter-bar">
        <span className="muted">
          {r.weeks?.length ?? 0} weeks · {r.progress.total} active topics
        </span>
        <div className="segmented">
          {["tree", "list", "cards"].map((v) => (
            <button
              key={v}
              className={view === v ? "selected" : ""}
              onClick={() => setView(v)}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      {!r.weeks?.length ? (
        <div className="panel">
          <Empty
            title="Start with your first week"
            description="Add a week, organize its days, and break each day into topics. Or import a ready-made curriculum."
          />
        </div>
      ) : view === "tree" ? (
        <div className="weeks">
          {r.weeks.map((w) => (
            <details key={w.id} className="week panel" open>
              <summary>
                <span className="week-marker">
                  W{String(w.number).padStart(2, "0")}
                </span>
                <span>
                  <strong>{w.title}</strong>
                  <small>
                    {w.progress.mastered}/{w.progress.total} topics mastered
                  </small>
                </span>
                <div className="week-progress">
                  <ProgressBar value={w.progress.percentage} />
                  <span>{w.progress.percentage}%</span>
                </div>
              </summary>
              <div className="week-body">
                <div className="actions hierarchy-actions">
                  <button
                    className="text-button"
                    onClick={() =>
                      setEditor({
                        kind: "day",
                        parent: w.id,
                        number: w.days.length + 1,
                      })
                    }
                  >
                    <Plus size={14} />
                    Add day
                  </button>
                  <button
                    className="text-button"
                    onClick={() =>
                      setEditor({ kind: "week", parent: r.id, current: w })
                    }
                  >
                    <Pencil size={13} />
                    Edit week
                  </button>
                  <Link className="text-button" to="/assessments">
                    Weekly assessments
                  </Link>
                </div>
                {w.days.map((d) => (
                  <details key={d.id} className="day" open>
                    <summary>
                      <span className="muted">DAY {d.number}</span>
                      <strong>{d.title}</strong>
                      <span className="count">
                        {d.progress.mastered}/{d.progress.total}
                      </span>
                    </summary>
                    <div className="topic-list">
                      {d.topics
                        .filter((t) => !t.archived)
                        .map((t) => (
                          <TopicRow
                            key={t.id}
                            topic={t}
                            onOpen={() => setSelected(t.id)}
                          />
                        ))}
                    </div>
                    <div className="actions hierarchy-actions">
                      <button
                        className="text-button"
                        onClick={() =>
                          setEditor({ kind: "topic", parent: d.id })
                        }
                      >
                        <Plus size={14} />
                        Add topic
                      </button>
                      <button
                        className="text-button"
                        onClick={() =>
                          setEditor({ kind: "day", parent: w.id, current: d })
                        }
                      >
                        <Pencil size={13} />
                        Edit day
                      </button>
                    </div>
                  </details>
                ))}
              </div>
            </details>
          ))}
        </div>
      ) : (
        <div
          className={view === "cards" ? "topic-card-grid" : "panel topic-list"}
        >
          {allTopics
            .filter((t) => !t.archived)
            .map((t) => (
              <TopicRow key={t.id} topic={t} onOpen={() => setSelected(t.id)} />
            ))}
        </div>
      )}
      <Modal
        title={topic?.title ?? "Topic"}
        open={!!topic}
        wide
        onOpenChange={(v) => {
          if (!v) {
            setSelected(null);
            setParams({});
          }
        }}
      >
        {topic && (
          <TopicDetail
            key={topic.id}
            topic={topic}
            onArchive={() => setSelected(null)}
          />
        )}
      </Modal>
      <Modal
        title={`${editor?.current ? "Edit" : "Add"} ${editor?.kind ?? ""}`}
        open={!!editor}
        onOpenChange={() => setEditor(null)}
      >
        {editor && (
          <HierarchyForm
            key={JSON.stringify(editor)}
            editor={editor}
            onSaved={() => setEditor(null)}
          />
        )}
      </Modal>
      <Modal title="Edit roadmap" open={editing} onOpenChange={setEditing}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await action.mutateAsync({
              path: `/roadmaps/${id}`,
              method: "PATCH",
              data: {
                pillar_id: r.pillar_id,
                external_id: r.external_id,
                title: field(f, "title"),
                description: field(f, "description"),
                objectives: r.objectives,
                prerequisites: r.prerequisites,
                source: r.source,
                estimated_minutes: r.estimated_minutes,
              },
            });
            setEditing(false);
          }}
        >
          <label>
            Title
            <input name="title" required defaultValue={r.title} />
          </label>
          <label>
            Description
            <textarea name="description" defaultValue={r.description} />
          </label>
          <Submit pending={action.isPending} />
        </form>
      </Modal>
      <Modal
        title="Delete roadmap?"
        open={deleting}
        onOpenChange={setDeleting}
        description="All weeks, topics, progress and assessment history in this roadmap will be permanently removed."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await action.mutateAsync({
              path: `/roadmaps/${id}`,
              method: "DELETE",
              data: {
                confirmation: field(
                  new FormData(e.currentTarget),
                  "confirmation",
                ),
              },
            });
            window.location.assign("/roadmaps");
          }}
        >
          <label>
            Type DELETE
            <input name="confirmation" required pattern="DELETE" />
          </label>
          <button className="button destructive">Delete permanently</button>
        </form>
      </Modal>
    </>
  );
}
function TopicRow({ topic: t, onOpen }: { topic: Topic; onOpen: () => void }) {
  return (
    <button className="topic-row" onClick={onOpen}>
      <span
        className={`topic-check ${t.status === "MASTERED" ? "checked" : ""}`}
      >
        {t.status === "MASTERED" ? "✓" : null}
      </span>
      <span>
        <strong>{t.title}</strong>
        {t.description && <small>{t.description}</small>}
      </span>
      <span className="topic-time">
        <Clock3 size={13} />
        {t.estimated_minutes}m
      </span>
      {t.bookmarked && <Bookmark size={14} className="accent" />}
      <StatusBadge status={t.status} />
      <ChevronRight size={15} />
    </button>
  );
}
function TopicDetail({
  topic: t,
  onArchive,
}: {
  topic: Topic;
  onArchive: () => void;
}) {
  const action = useAction();
  const [remarks, setRemarks] = useState(t.remarks);
  const autosave = useAutosave({
    path: `/topics/${t.id}`,
    method: "PATCH",
    value: { remarks: remarks },
  });
  const saveStatus = autosave.status;
  return (
    <div className="topic-detail">
      <div className="topic-detail-controls">
        <label>
          Learning status
          <select
            aria-label="Topic learning status"
            value={t.status}
            onChange={(e) =>
              action.mutate({
                path: `/topics/${t.id}`,
                method: "PATCH",
                data: { status: e.target.value as Status },
              })
            }
          >
            {["NOT_STARTED", "LEARNING", "REVISION_NEEDED", "MASTERED"].map(
              (s) => (
                <option key={s} value={s}>
                  {s.replaceAll("_", " ")}
                </option>
              ),
            )}
          </select>
        </label>
        <button
          className={`button ${t.bookmarked ? "accent" : ""}`}
          onClick={() =>
            action.mutate({
              path: `/topics/${t.id}`,
              method: "PATCH",
              data: { bookmarked: !t.bookmarked },
            })
          }
        >
          <Bookmark size={16} />
          {t.bookmarked ? "Bookmarked" : "Bookmark"}
        </button>
        <button
          className="button"
          onClick={() =>
            action.mutate(
              { path: "/revisions", data: { topic_id: t.id } },
              { onSuccess: () => toast.success("Added to revision queue") },
            )
          }
        >
          <RotateCcw size={16} />
          Add to revision
        </button>
      </div>
      <div className="topic-description">
        <Markdown>
          {t.description ||
            "_Add your own explanation in personal remarks below._"}
        </Markdown>
        <span className="badge">
          {t.estimated_minutes} minutes · {t.difficulty} difficulty
        </span>
      </div>
      {t.exercise && (
        <div className="exercise-box">
          <h3>Put it into practice</h3>
          <Markdown>{t.exercise}</Markdown>
        </div>
      )}
      {!!t.resources?.length && (
        <div>
          <h3>Learning resources</h3>
          <div className="resource-links">
            {t.resources.map((r) => (
              <a
                key={r.id}
                href={r.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <BookOpen size={16} />
                {r.title}
                <span>Open resource</span>
              </a>
            ))}
          </div>
        </div>
      )}
      <MarkdownEditor
        value={remarks}
        onChange={(v) => {
          setRemarks(v);
        }}
        saveStatus={saveStatus}
        onSave={() => void autosave.flush()}
      />
      <details>
        <summary>Edit topic content</summary>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await action.mutateAsync({
              path: `/topics/${t.id}`,
              method: "PATCH",
              data: {
                title: field(f, "title"),
                description: field(f, "description"),
                exercise: field(f, "exercise"),
                estimated_minutes: numberField(f, "estimated_minutes"),
                priority: field(f, "priority"),
                difficulty: field(f, "difficulty"),
              },
            });
            toast.success("Topic updated");
          }}
        >
          <label>
            Title
            <input name="title" defaultValue={t.title} required />
          </label>
          <label>
            Description
            <textarea name="description" defaultValue={t.description} />
          </label>
          <label>
            Exercise
            <textarea name="exercise" defaultValue={t.exercise} />
          </label>
          <div className="form-row">
            <label>
              Minutes
              <input
                name="estimated_minutes"
                type="number"
                min={1}
                max={1440}
                defaultValue={t.estimated_minutes}
              />
            </label>
            <label>
              Priority
              <select name="priority" defaultValue={t.priority}>
                {["low", "medium", "high"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Difficulty
              <select name="difficulty" defaultValue={t.difficulty}>
                {["low", "medium", "high"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </div>
          <Submit pending={action.isPending} />
        </form>
      </details>
      <button
        className="text-button muted"
        onClick={() =>
          action.mutate(
            {
              path: `/topics/${t.id}`,
              method: "PATCH",
              data: { archived: true },
            },
            { onSuccess: onArchive },
          )
        }
      >
        <Trash2 size={14} />
        Archive topic
      </button>
    </div>
  );
}
function HierarchyForm({
  editor: e,
  onSaved,
}: {
  editor: HierarchyEditor;
  onSaved: () => void;
}) {
  const action = useAction();
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const f = new FormData(event.currentTarget);
        const data =
          e.kind === "topic"
            ? {
                day_id: e.parent,
                external_id: field(f, "external_id"),
                title: field(f, "title"),
                description: field(f, "description"),
                estimated_minutes: numberField(f, "minutes"),
                exercise: field(f, "exercise"),
              }
            : {
                [e.kind === "week" ? "roadmap_id" : "week_id"]: e.parent,
                external_id: field(f, "external_id"),
                number: numberField(f, "number"),
                title: field(f, "title"),
              };
        await action.mutateAsync({
          path: `/${e.kind === "week" ? "weeks" : e.kind === "day" ? "days" : "topics"}${e.current ? "/" + e.current.id : ""}`,
          method: e.current ? "PUT" : "POST",
          data,
        });
        onSaved();
      }}
    >
      <label>
        Title
        <input
          name="title"
          required
          maxLength={300}
          defaultValue={e.current?.title}
        />
      </label>
      <label>
        Stable external ID
        <input
          name="external_id"
          required
          maxLength={200}
          defaultValue={
            e.current
              ? "external_id" in e.current
                ? String(e.current.external_id)
                : e.current.id
              : undefined
          }
          placeholder={`${e.kind}-unique-id`}
        />
      </label>
      {e.kind !== "topic" ? (
        <label>
          Number
          <input
            name="number"
            type="number"
            required
            min={1}
            max={1000}
            defaultValue={e.current?.number ?? e.number ?? 1}
          />
        </label>
      ) : (
        <>
          <label>
            Estimated minutes
            <input
              name="minutes"
              type="number"
              min={1}
              max={1440}
              defaultValue={45}
              required
            />
          </label>
          <label>
            Description
            <textarea name="description" />
          </label>
          <label>
            Practical exercise
            <textarea name="exercise" />
          </label>
        </>
      )}
      <Submit pending={action.isPending}>
        {e.current ? "Save changes" : `Add ${e.kind}`}
      </Submit>
    </form>
  );
}
