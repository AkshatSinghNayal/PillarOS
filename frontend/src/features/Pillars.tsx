import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Plus,
  Pencil,
  Archive,
  Trash2,
  ChevronUp,
  ChevronDown,
  BookOpen,
} from "lucide-react";
import { useApi, useAction, field, numberField } from "../lib/api";
import type { Pillar } from "../lib/types";
import {
  PageTitle,
  Empty,
  Loading,
  ErrorState,
  Modal,
  Submit,
  PillarIcon,
  ProgressBar,
  MarkdownEditor,
} from "../components/ui";
export default function Pillars() {
  const query = useApi<Pillar[]>("/pillars");
  const action = useAction();
  const [editing, setEditing] = useState<Pillar | null | undefined>();
  const [deleting, setDeleting] = useState<Pillar | null>(null);
  const [archived, setArchived] = useState(false);
  if (query.isLoading) return <Loading />;
  if (query.error) return <ErrorState error={query.error} />;
  const pillars = query.data ?? [];
  async function move(p: Pillar, delta: number) {
    const index = pillars.findIndex((x) => x.id === p.id);
    const other = pillars[index + delta];
    if (!other) return;
    await action.mutateAsync({
      path: `/pillars/${p.id}`,
      method: "PATCH",
      data: { ...pillarInput(p), position: index + delta },
    });
    await action.mutateAsync({
      path: `/pillars/${other.id}`,
      method: "PATCH",
      data: { ...pillarInput(other), position: index },
    });
  }
  return (
    <>
      <PageTitle
        eyebrow="YOUR FOUNDATION"
        title="Learning pillars"
        description="Give every subject its own space, priority, and pace."
        actions={
          <button className="button primary" onClick={() => setEditing(null)}>
            <Plus size={16} />
            New pillar
          </button>
        }
      />
      <div className="filter-bar">
        <div className="segmented">
          <button
            className={!archived ? "selected" : ""}
            onClick={() => setArchived(false)}
          >
            Active ({pillars.filter((p) => !p.archived).length})
          </button>
          <button
            className={archived ? "selected" : ""}
            onClick={() => setArchived(true)}
          >
            Archived ({pillars.filter((p) => p.archived).length})
          </button>
        </div>
        <span className="filter-note">
          Use the chevrons to arrange your priorities.
        </span>
      </div>
      {pillars.filter((p) => p.archived === archived).length ? (
        <div className="pillar-grid">
          {pillars
            .filter((p) => p.archived === archived)
            .map((p) => (
              <article className="pillar-card" key={p.id}>
                <div className="pillar-card-top">
                  <PillarIcon color={p.color} icon={p.icon} />
                  <div className="actions">
                    <button
                      className="icon-button"
                      aria-label={`Move ${p.title} up`}
                      disabled={pillars.indexOf(p) === 0 || action.isPending}
                      onClick={() => void move(p, -1)}
                    >
                      <ChevronUp size={16} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label={`Move ${p.title} down`}
                      disabled={
                        pillars.indexOf(p) === pillars.length - 1 ||
                        action.isPending
                      }
                      onClick={() => void move(p, 1)}
                    >
                      <ChevronDown size={16} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label={`Edit ${p.title}`}
                      onClick={() => setEditing(p)}
                    >
                      <Pencil size={15} />
                    </button>
                  </div>
                </div>
                <h2>{p.title}</h2>
                <div className="pillar-progress-label">
                  <span>
                    {p.progress.mastered}/{p.progress.total} topics mastered
                  </span>
                  <strong>{p.progress.percentage}%</strong>
                </div>
                <ProgressBar value={p.progress.percentage} color={p.color} />
                <div className="pillar-card-meta">
                  <span>{p.priority} priority</span>
                  <span>{p.weekly_target} min / week</span>
                </div>
                <div className="pillar-statuses">
                  <Link className="text-button" to={`/roadmaps?pillar=${p.id}`}>
                    <BookOpen size={14} />
                    View roadmaps
                  </Link>
                  <div className="actions">
                    <button
                      className="icon-button"
                      aria-label={
                        p.archived ? "Restore pillar" : "Archive pillar"
                      }
                      onClick={() =>
                        action.mutate({
                          path: `/pillars/${p.id}`,
                          method: "PATCH",
                          data: { ...pillarInput(p), archived: !p.archived },
                        })
                      }
                    >
                      <Archive size={15} />
                    </button>
                    <button
                      className="icon-button danger"
                      aria-label={`Delete ${p.title}`}
                      onClick={() => setDeleting(p)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
        </div>
      ) : (
        <div className="panel">
          <Empty
            title={
              archived ? "Nothing archived" : "Make space for your learning"
            }
            description="Create any subject or skill you want to work on. Pillars are entirely yours to organize."
          />
        </div>
      )}
      <Modal
        title={editing ? "Edit pillar" : "Create a pillar"}
        open={editing !== undefined}
        onOpenChange={(v) => {
          if (!v) setEditing(undefined);
        }}
      >
        {editing !== undefined && (
          <PillarForm
            key={editing?.id ?? "new"}
            pillar={editing}
            onSaved={() => setEditing(undefined)}
          />
        )}
      </Modal>
      <Modal
        title="Delete this pillar?"
        open={!!deleting}
        onOpenChange={() => setDeleting(null)}
        description="This permanently deletes the pillar and its roadmaps, study history, notes linked through curriculum, and assessments."
      >
        <p>
          Type <strong>DELETE</strong> to permanently remove {deleting?.title}.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!deleting) return;
            await action.mutateAsync({
              path: `/pillars/${deleting.id}`,
              method: "DELETE",
              data: {
                confirmation: field(
                  new FormData(e.currentTarget),
                  "confirmation",
                ),
              },
            });
            setDeleting(null);
          }}
        >
          <input
            name="confirmation"
            aria-label="Deletion confirmation"
            pattern="DELETE"
            required
            placeholder="DELETE"
          />
          <button className="button destructive" disabled={action.isPending}>
            Delete permanently
          </button>
        </form>
      </Modal>
    </>
  );
}
export function pillarInput(p: Pillar) {
  return {
    title: p.title,
    color: p.color,
    icon: p.icon,
    priority: p.priority,
    weekly_target: p.weekly_target,
    position: p.position,
    archived: p.archived,
    is_dsa: p.is_dsa,
    remarks: p.remarks,
  };
}
function PillarForm({
  pillar: p,
  onSaved,
}: {
  pillar: Pillar | null;
  onSaved: () => void;
}) {
  const action = useAction();
  const [remarks, setRemarks] = useState(p?.remarks ?? "");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        await action.mutateAsync({
          path: p ? `/pillars/${p.id}` : "/pillars",
          method: p ? "PATCH" : "POST",
          data: {
            title: field(f, "title"),
            color: field(f, "color"),
            icon: field(f, "icon"),
            priority: field(f, "priority"),
            weekly_target: numberField(f, "weekly_target"),
            position: p?.position ?? 0,
            archived: p?.archived ?? false,
            is_dsa: f.has("is_dsa"),
            remarks,
          },
        });
        onSaved();
      }}
    >
      <label>
        Pillar name
        <input
          name="title"
          required
          maxLength={200}
          defaultValue={p?.title}
          placeholder="e.g. Backend Engineering"
        />
      </label>
      <div className="form-row">
        <label>
          Color
          <input
            type="color"
            name="color"
            defaultValue={p?.color ?? "#818CF8"}
          />
        </label>
        <label>
          Icon or emoji
          <input
            name="icon"
            maxLength={40}
            defaultValue={p?.icon ?? "Layers"}
            placeholder="e.g. 🐍"
          />
        </label>
      </div>
      <div className="form-row">
        <label>
          Priority
          <select name="priority" defaultValue={p?.priority ?? "medium"}>
            <option>low</option>
            <option>medium</option>
            <option>high</option>
          </select>
        </label>
        <label>
          Weekly target (minutes)
          <input
            name="weekly_target"
            type="number"
            min={0}
            max={10080}
            defaultValue={p?.weekly_target ?? 120}
          />
        </label>
      </div>
      <label className="check-label">
        <input type="checkbox" name="is_dsa" defaultChecked={p?.is_dsa} />
        Apply the daily DSA time budget to this pillar
      </label>
      <MarkdownEditor value={remarks} onChange={setRemarks} rows={4} />
      <div className="form-footer">
        <Submit pending={action.isPending}>
          {p ? "Save pillar" : "Create pillar"}
        </Submit>
      </div>
    </form>
  );
}
