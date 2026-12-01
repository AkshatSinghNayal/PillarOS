import { useState } from "react";
import {
  Play,
  Pause,
  Check,
  SkipForward,
  Pencil,
  Copy,
  Trash2,
  GripVertical,
  Clock3,
} from "lucide-react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { toast } from "sonner";
import { useApi, useAction, field, numberField, minutes } from "../../lib/api";
import type {
  StudySession,
  SessionDraft,
  Pillar,
  Roadmap,
  Topic,
} from "../../lib/types";
import { useUser } from "../../app/context";
import {
  Modal,
  Submit,
  StatusBadge,
  PillarIcon,
  MarkdownEditor,
} from "../../components/ui";
import { useAutosave } from "../../hooks/useAutosave";
export function toDraft(s: StudySession, day = s.date): SessionDraft {
  return {
    pillar_id: s.pillar_id,
    roadmap_id: s.roadmap_id,
    topic_ids: s.topic_ids,
    title: s.title,
    date: day,
    start_time: s.start_time,
    planned_minutes: s.planned_minutes,
    priority: s.priority,
    remarks: s.remarks,
    position: s.position,
  };
}
export function SortableSession({
  session: s,
  pillar: p,
  onEdit,
  onStart,
  onPause,
  onComplete,
  onSkip,
  onDuplicate,
  onDelete,
}: {
  session: StudySession;
  pillar?: Pillar;
  onEdit: () => void;
  onStart: () => void;
  onPause: () => void;
  onComplete: () => void;
  onSkip: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({ id: s.id });
  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`session-row session-${s.status.toLowerCase()}`}
    >
      <button
        className="drag-handle"
        aria-label={`Reorder ${s.title}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical size={16} />
      </button>
      <div className="session-time">
        <strong>{s.start_time}</strong>
        <span>{s.planned_minutes} min</span>
      </div>
      <div
        className="session-color"
        style={{ background: p?.color ?? "var(--accent)" }}
      />
      <div className="session-info">
        <div>
          <span className="session-pillar" style={{ color: p?.color }}>
            {p?.title}
          </span>
          <StatusBadge status={s.status} />
        </div>
        <h3>{s.title}</h3>
        <p>
          {Math.round(s.actual_seconds / 60)}m focused · {s.topic_ids.length}{" "}
          linked topics
        </p>
      </div>
      <div className="session-buttons">
        {!["COMPLETED", "SKIPPED"].includes(s.status) && (
          <>
            {s.status === "IN_PROGRESS" ? (
              <button className="button small" onClick={onPause}>
                <Pause size={14} />
                Pause
              </button>
            ) : (
              <button className="button small" onClick={onStart}>
                <Play size={14} />
                {s.status === "PAUSED" ? "Resume" : "Start"}
              </button>
            )}
            <button
              className="icon-button"
              aria-label={`Complete ${s.title}`}
              onClick={onComplete}
            >
              <Check size={17} />
            </button>
            <button
              className="icon-button"
              aria-label={`Skip ${s.title}`}
              onClick={onSkip}
            >
              <SkipForward size={16} />
            </button>
          </>
        )}
        {s.status !== "COMPLETED" && (
          <button
            className="icon-button"
            aria-label={`Edit ${s.title}`}
            onClick={onEdit}
          >
            <Pencil size={15} />
          </button>
        )}
        <button
          className="icon-button"
          aria-label={`Duplicate ${s.title}`}
          onClick={onDuplicate}
        >
          <Copy size={15} />
        </button>
        {!s.actual_seconds && s.status !== "IN_PROGRESS" && (
          <button
            className="icon-button danger"
            aria-label={`Delete ${s.title}`}
            onClick={onDelete}
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </article>
  );
}
export function SessionEditor({
  session: s,
  day,
  onSaved,
}: {
  session: StudySession | SessionDraft | null;
  day: string;
  onSaved: () => void;
}) {
  const pillars = useApi<Pillar[]>("/pillars");
  const maps = useApi<Roadmap[]>("/roadmaps?limit=500");
  const topics = useApi<Topic[]>("/topics?limit=2000");
  const [pillar, setPillar] = useState(s?.pillar_id ?? "");
  const [roadmap, setRoadmap] = useState(s?.roadmap_id ?? "");
  const [linked, setLinked] = useState(s?.topic_ids ?? []);
  const [remarks, setRemarks] = useState(s?.remarks ?? "");
  const action = useAction();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const data = {
          title: field(f, "title"),
          pillar_id: pillar,
          roadmap_id: roadmap || null,
          topic_ids: linked,
          date: field(f, "date"),
          start_time: field(f, "start_time"),
          planned_minutes: numberField(f, "planned_minutes"),
          priority: field(f, "priority"),
          remarks,
          position: s?.position ?? 0,
        };
        const result = (await action.mutateAsync({
          path: s && "id" in s ? `/sessions/${s.id}` : "/sessions",
          method: s && "id" in s ? "PUT" : "POST",
          data,
        })) as StudySession;
        if (result.warnings?.length) toast.warning(result.warnings.join("\n"));
        onSaved();
      }}
    >
      <label>
        Session title
        <input
          name="title"
          required
          defaultValue={s?.title}
          maxLength={300}
          placeholder="What will you work on?"
        />
      </label>
      <div className="form-row">
        <label>
          Pillar
          <select
            required
            value={pillar}
            onChange={(e) => {
              setPillar(e.target.value);
              setRoadmap("");
              setLinked([]);
            }}
          >
            <option value="">Choose a pillar</option>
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
          Roadmap (optional)
          <select
            value={roadmap}
            onChange={(e) => {
              setRoadmap(e.target.value);
              setLinked([]);
            }}
          >
            <option value="">No specific roadmap</option>
            {maps.data
              ?.filter((r) => r.pillar_id === pillar)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
          </select>
        </label>
      </div>
      <div className="form-row">
        <label>
          Date
          <input
            name="date"
            type="date"
            required
            defaultValue={s?.date ?? day}
          />
        </label>
        <label>
          Starts at
          <input
            name="start_time"
            type="time"
            required
            defaultValue={s?.start_time ?? "09:00"}
          />
        </label>
        <label>
          Duration (min)
          <input
            name="planned_minutes"
            type="number"
            required
            min={1}
            max={720}
            defaultValue={s?.planned_minutes ?? 45}
          />
        </label>
      </div>
      <label>
        Priority
        <select name="priority" defaultValue={s?.priority ?? "medium"}>
          <option>low</option>
          <option>medium</option>
          <option>high</option>
        </select>
      </label>
      {pillar && (
        <fieldset className="topic-picker">
          <legend>Linked topics (optional)</legend>
          {topics.data
            ?.filter(
              (t) =>
                maps.data?.some(
                  (r) => r.id === t.roadmap_id && r.pillar_id === pillar,
                ) &&
                (!roadmap || t.roadmap_id === roadmap),
            )
            .map((t) => (
              <label className="check-label" key={t.id}>
                <input
                  type="checkbox"
                  checked={linked.includes(t.id)}
                  onChange={() =>
                    setLinked(
                      linked.includes(t.id)
                        ? linked.filter((id) => id !== t.id)
                        : [...linked, t.id],
                    )
                  }
                />
                {t.title}
                <StatusBadge status={t.status} />
              </label>
            ))}
        </fieldset>
      )}
      <MarkdownEditor value={remarks} onChange={setRemarks} rows={4} />
      <Submit pending={action.isPending}>
        {s && "id" in s ? "Save session" : "Schedule session"}
      </Submit>
    </form>
  );
}
export function CompleteSession({
  session: s,
  onClose,
}: {
  session: StudySession | null;
  onClose: () => void;
}) {
  const action = useAction();
  return (
    <Modal
      title="Finish your study session"
      description="Time and mastery are separate. Decide what you learned before completing."
      open={!!s}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      {s && (
        <form
          key={s.id}
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await action.mutateAsync({
              path: `/sessions/${s.id}/action`,
              data: {
                action: "complete",
                topic_status: field(f, "topic_status") || null,
                manual_minutes: numberField(f, "manual_minutes"),
                confirm_manual_time: f.has("confirm_manual_time"),
              },
            });
            onClose();
            toast.success("Session completed");
          }}
        >
          <div className="completion-time">
            <Clock3 size={20} />
            <strong>{minutes(s.actual_seconds / 60)}</strong>
            <span>recorded focused time</span>
          </div>
          {!s.actual_seconds && (
            <>
              <label>
                Confirm manual study time (optional minutes)
                <input
                  name="manual_minutes"
                  type="number"
                  min={0}
                  max={720}
                  defaultValue={0}
                />
              </label>
              <label className="check-label">
                <input name="confirm_manual_time" type="checkbox" />I confirm I
                actually studied for these minutes
              </label>
            </>
          )}
          <label>
            What should happen to linked topics?
            <select name="topic_status" defaultValue="">
              <option value="">Keep their current learning status</option>
              <option value="LEARNING">Leave them learning</option>
              <option value="REVISION_NEEDED">Add them to revision</option>
              <option value="MASTERED">Master all linked topics</option>
            </select>
          </label>
          <Submit pending={action.isPending}>Complete session</Submit>
        </form>
      )}
    </Modal>
  );
}
export function DailyRemarks({ day }: { day: string }) {
  const query = useApi<{ remarks: string }>(`/plans/${day}`);
  return query.data ? (
    <RemarksEditor key={day} day={day} initial={query.data.remarks} />
  ) : null;
}
function RemarksEditor({ day, initial }: { day: string; initial: string }) {
  const [value, setValue] = useState(initial);
  const autosave = useAutosave({
    path: `/plans/${day}`,
    method: "PUT",
    value: { remarks: value },
  });
  const status = autosave.status;
  return (
    <MarkdownEditor
      label="What worked? What needs another look?"
      rows={5}
      value={value}
      onChange={(v) => {
        setValue(v);
      }}
      saveStatus={status}
      onSave={() => void autosave.flush()}
    />
  );
}
export function SuggestionForm({
  day,
  onGenerate,
}: {
  day: string;
  onGenerate: (sessions: SessionDraft[]) => void;
}) {
  const user = useUser();
  const pillars = useApi<Pillar[]>("/pillars");
  const [selected, setSelected] = useState<string[]>([]);
  const action = useAction();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const result = (await action.mutateAsync({
          path: "/plans/suggest",
          data: {
            date: day,
            start_time: field(f, "start_time"),
            available_minutes: numberField(f, "available_minutes"),
            pillar_ids: selected,
            max_dsa_minutes: numberField(f, "max_dsa_minutes"),
            break_minutes: numberField(f, "break_minutes"),
            include_revisions: f.has("include_revisions"),
          },
        })) as { sessions: SessionDraft[]; message: string };
        onGenerate(result.sessions);
        toast.message(result.message);
      }}
    >
      <div className="form-row">
        <label>
          Available time (min)
          <input
            name="available_minutes"
            type="number"
            min={15}
            max={720}
            defaultValue={240}
          />
        </label>
        <label>
          Start time
          <input name="start_time" type="time" defaultValue="09:00" />
        </label>
      </div>
      <fieldset className="topic-picker">
        <legend>Include these pillars</legend>
        {pillars.data
          ?.filter((p) => !p.archived)
          .map((p) => (
            <label key={p.id} className="check-label">
              <input
                type="checkbox"
                checked={selected.includes(p.id)}
                onChange={() =>
                  setSelected(
                    selected.includes(p.id)
                      ? selected.filter((x) => x !== p.id)
                      : [...selected, p.id],
                  )
                }
              />
              <PillarIcon color={p.color} size={15} />
              {p.title}
              <span className="muted">{p.priority}</span>
            </label>
          ))}
      </fieldset>
      <div className="form-row">
        <label>
          DSA maximum (min)
          <input
            name="max_dsa_minutes"
            type="number"
            min={0}
            max={480}
            defaultValue={user.dsa_budget}
          />
        </label>
        <label>
          Break between blocks (min)
          <input
            name="break_minutes"
            type="number"
            min={0}
            max={60}
            defaultValue={10}
          />
        </label>
      </div>
      <label className="check-label">
        <input type="checkbox" name="include_revisions" defaultChecked />
        Prioritize due topic revisions
      </label>
      <Submit pending={action.isPending}>
        {selected.length
          ? "Generate suggestions"
          : "Select at least one pillar"}
      </Submit>
    </form>
  );
}
