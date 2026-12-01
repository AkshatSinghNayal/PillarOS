import {
  toDraft,
  SortableSession,
  SessionEditor,
  CompleteSession,
  DailyRemarks,
  SuggestionForm,
} from "./planner/SessionComponents";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Plus,
  CalendarDays,
  Clock3,
  Check,
  Trash2,
  WandSparkles,
  ChevronLeft,
  ChevronRight,
  Bookmark,
  RotateCcw,
} from "lucide-react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
  arrayMove,
} from "@dnd-kit/sortable";
import { toast } from "sonner";
import {
  api,
  useApi,
  useAction,
  field,
  localToday,
  minutes,
  addDays,
  dateLabel,
} from "../lib/api";
import type {
  StudySession,
  SessionDraft,
  Pillar,
  Dashboard,
  Revision,
  FocusState,
} from "../lib/types";
import { useUser } from "../app/context";
import {
  PageTitle,
  Modal,
  Submit,
  Empty,
  Loading,
  StatusBadge,
  ProgressBar,
} from "../components/ui";
export default function Planner({ today = false }: { today?: boolean }) {
  const user = useUser();
  const [day, setDay] = useState(localToday(user.timezone));
  const [view, setView] = useState(today ? "timeline" : "week");
  const [editing, setEditing] = useState<
    StudySession | SessionDraft | null | undefined
  >();
  const [generating, setGenerating] = useState(false);
  const [templateModal, setTemplateModal] = useState(false);
  const [drafts, setDrafts] = useState<SessionDraft[] | null>(null);
  const [complete, setComplete] = useState<StudySession | null>(null);
  const [deleteSession, setDeleteSession] = useState<StudySession | null>(null);
  const [override, setOverride] = useState<StudySession | null>(null);
  const weekStart = addDays(
    day,
    -((new Date(day + "T12:00:00").getDay() + 6) % 7),
  );
  const start = view === "week" ? weekStart : day;
  const end = view === "week" ? addDays(weekStart, 6) : day;
  const sessions = useApi<StudySession[]>(
    `/sessions?start=${start}&end=${end}`,
    15000,
  );
  const pillars = useApi<Pillar[]>("/pillars");
  const stats = useApi<Dashboard>("/dashboard", 30000);
  const focus = useApi<FocusState>("/focus", 15000);
  const revisions = useApi<Revision[]>("/revisions");
  const action = useAction();
  const navigate = useNavigate();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  async function startSession(s: StudySession, budget_override = false) {
    try {
      await api(`/sessions/${s.id}/action`, "POST", {
        action: s.status === "PAUSED" ? "resume" : "start",
        budget_override,
      });
      navigate("/focus");
    } catch (e) {
      if ((e as Error).message.includes("DSA budget")) setOverride(s);
      else toast.error((e as Error).message);
    }
  }
  const daySessions = sessions.data?.filter((s) => s.date === day) ?? [];
  const planned = daySessions
    .filter((s) => s.status !== "SKIPPED")
    .reduce((n, s) => n + s.planned_minutes, 0);
  const completed = daySessions.filter((s) => s.status === "COMPLETED").length;
  const dsaAllocated = daySessions
    .filter(
      (s) =>
        s.status !== "SKIPPED" &&
        pillars.data?.some((p) => p.id === s.pillar_id && p.is_dsa),
    )
    .reduce((n, s) => n + s.planned_minutes, 0);
  async function sort(event: DragEndEvent) {
    if (!event.over || event.active.id === event.over.id || !sessions.data)
      return;
    const data = sessions.data;
    const sorted = arrayMove(
      data,
      data.findIndex((s) => s.id === event.active.id),
      data.findIndex((s) => s.id === event.over?.id),
    );
    action.mutate({
      path: "/sessions/reorder",
      data: { ids: sorted.map((s) => s.id) },
    });
  }
  return (
    <>
      <PageTitle
        eyebrow={
          today ? "YOUR DAILY COMMAND CENTER" : "MAKE TIME FOR WHAT MATTERS"
        }
        title={today ? "A good day starts with a plan." : "Your study planner"}
        description={new Date(day + "T12:00:00").toLocaleDateString("en-IN", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        })}
        actions={
          <>
            <button className="button" onClick={() => setGenerating(true)}>
              <WandSparkles size={16} />
              Suggest a plan
            </button>
            <button className="button primary" onClick={() => setEditing(null)}>
              <Plus size={16} />
              Add session
            </button>
          </>
        }
      />
      {today && (
        <div className="today-stats">
          <div>
            <span>
              <Clock3 size={16} />
              Daily target
            </span>
            <strong>{minutes(user.daily_target)}</strong>
            <ProgressBar
              value={
                ((stats.data?.today_minutes ?? 0) / user.daily_target) * 100
              }
            />
          </div>
          <div>
            <span>
              <CalendarDays size={16} />
              Planned
            </span>
            <strong>{minutes(planned)}</strong>
            <small>{daySessions.length} sessions</small>
          </div>
          <div>
            <span>
              <Clock3 size={16} />
              Focused today
            </span>
            <strong>{minutes(stats.data?.today_minutes ?? 0)}</strong>
            <small>Actual time recorded</small>
          </div>
          <div>
            <span>
              <Check size={16} />
              Completed
            </span>
            <strong>
              {completed}
              <small> / {daySessions.length}</small>
            </strong>
            <small>{daySessions.length - completed} remaining</small>
          </div>
          <div>
            <span>
              <RotateCcw size={16} />
              Due revisions
            </span>
            <strong>{stats.data?.due_revisions ?? 0}</strong>
            <small>
              {stats.data?.pending_assessments ?? 0} pending assessments
            </small>
          </div>
        </div>
      )}
      <div className="planner-layout">
        <div className="planner-main">
          <div className="filter-bar planner-toolbar">
            <div className="actions">
              <button
                className="icon-button"
                aria-label="Previous date"
                onClick={() => setDay(addDays(day, view === "week" ? -7 : -1))}
              >
                <ChevronLeft size={17} />
              </button>
              <input
                aria-label="Plan date"
                type="date"
                value={day}
                onChange={(e) => {
                  if (e.target.value) setDay(e.target.value);
                }}
              />
              <button
                className="icon-button"
                aria-label="Next date"
                onClick={() => setDay(addDays(day, view === "week" ? 7 : 1))}
              >
                <ChevronRight size={17} />
              </button>
              <button
                className="text-button"
                onClick={() => setDay(localToday(user.timezone))}
              >
                Today
              </button>
            </div>
            <div className="segmented">
              {["timeline", "list", "week"].map((v) => (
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
          {sessions.isLoading ? (
            <Loading />
          ) : sessions.error ? (
            <div className="error">{sessions.error.message}</div>
          ) : view === "week" ? (
            <div className="weekly-calendar">
              {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map(
                (d) => (
                  <section
                    key={d}
                    className={
                      d === localToday(user.timezone)
                        ? "calendar-day current"
                        : "calendar-day"
                    }
                  >
                    <button
                      className="calendar-date"
                      onClick={() => {
                        setDay(d);
                        setView("timeline");
                      }}
                    >
                      <span>
                        {new Date(d + "T12:00:00").toLocaleDateString("en-IN", {
                          weekday: "short",
                        })}
                      </span>
                      <strong>{new Date(d + "T12:00:00").getDate()}</strong>
                    </button>
                    {sessions.data
                      ?.filter((s) => s.date === d)
                      .map((s) => (
                        <button
                          key={s.id}
                          className="calendar-session"
                          style={{
                            borderLeftColor: pillars.data?.find(
                              (p) => p.id === s.pillar_id,
                            )?.color,
                          }}
                          onClick={() => {
                            setDay(d);
                            setEditing(s);
                          }}
                        >
                          <small>
                            {s.start_time} · {s.planned_minutes}m
                          </small>
                          <strong>{s.title}</strong>
                          <StatusBadge status={s.status} />
                        </button>
                      ))}
                    <button
                      className="calendar-add"
                      aria-label={`Add session on ${d}`}
                      onClick={() => {
                        setDay(d);
                        setEditing(null);
                      }}
                    >
                      <Plus size={16} />
                    </button>
                  </section>
                ),
              )}
            </div>
          ) : daySessions.length ? (
            <DndContext
              sensors={sensors}
              accessibility={{
                announcements: {
                  onDragStart: ({ active }) =>
                    `Picked up ${daySessions.find((s) => s.id === active.id)?.title ?? "study session"}. Use arrow keys to move.`,
                  onDragOver: ({ active, over }) =>
                    over
                      ? `Moving ${daySessions.find((s) => s.id === active.id)?.title ?? "session"} to ${daySessions.find((s) => s.id === over.id)?.title ?? "new position"}.`
                      : undefined,
                  onDragEnd: ({ active }) =>
                    `Placed ${daySessions.find((s) => s.id === active.id)?.title ?? "study session"}.`,
                  onDragCancel: () => `Reordering cancelled.`,
                },
              }}
              collisionDetection={closestCenter}
              onDragEnd={(e) => void sort(e)}
            >
              <SortableContext
                items={daySessions.map((s) => s.id)}
                strategy={verticalListSortingStrategy}
              >
                <div
                  className={`session-list ${view === "timeline" ? "timeline" : ""}`}
                >
                  {daySessions.map((s) => (
                    <SortableSession
                      key={s.id}
                      session={s}
                      pillar={pillars.data?.find((p) => p.id === s.pillar_id)}
                      onEdit={() => setEditing(s)}
                      onStart={() => void startSession(s)}
                      onPause={() =>
                        action.mutate({
                          path: `/sessions/${s.id}/action`,
                          data: { action: "pause" },
                        })
                      }
                      onComplete={() => setComplete(s)}
                      onSkip={() =>
                        action.mutate({
                          path: `/sessions/${s.id}/action`,
                          data: { action: "skip" },
                        })
                      }
                      onDuplicate={() => setEditing(toDraft(s, day))}
                      onDelete={() => setDeleteSession(s)}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          ) : (
            <div className="panel">
              <Empty
                title="A little structure. A lot of possibility."
                description="Add a study session with its own start time and duration, or let your pending topics suggest a realistic plan."
              />
              <div className="empty-actions">
                <button
                  className="button primary"
                  onClick={() => setEditing(null)}
                >
                  <Plus size={16} />
                  Add first session
                </button>
                <button className="button" onClick={() => setGenerating(true)}>
                  Suggest a plan
                </button>
              </div>
            </div>
          )}
          <section className="daily-notes panel">
            <div className="panel-heading">
              <h2>Daily reflections</h2>
              <span className="muted">{dateLabel(day)}</span>
            </div>
            <DailyRemarks key={day} day={day} />
          </section>
        </div>
        <aside className="planner-aside">
          <div className="panel budget-card">
            <div className="panel-heading">
              <h3>Keep your day balanced</h3>
              <Clock3 size={17} />
            </div>
            <p>DSA is one pillar, not your whole preparation.</p>
            <strong>
              {user.dsa_budget} <small>minutes daily DSA budget</small>
            </strong>
            <span className="muted">
              {dsaAllocated} minutes allocated ·{" "}
              {Math.round(focus.data?.dsa.consumed ?? 0)} minutes consumed ·{" "}
              {Math.round(focus.data?.dsa.remaining ?? user.dsa_budget)} minutes
              remaining today.
            </span>
          </div>
          <div className="panel">
            <div className="panel-heading">
              <h3>Due for a refresh</h3>
              <RotateCcw size={17} />
            </div>
            {revisions.data
              ?.filter((r) => r.active && r.days_until <= 0)
              .slice(0, 4)
              .map((r) => (
                <a className="due-topic" key={r.id} href="/revisions">
                  {r.title}
                  <small>
                    {r.days_until < 0
                      ? `${-r.days_until} days overdue`
                      : "Due today"}
                  </small>
                </a>
              ))}
            {!revisions.data?.some((r) => r.active && r.days_until <= 0) && (
              <p className="muted">
                All clear. Your next revisions will appear here.
              </p>
            )}
          </div>
          <div className="panel">
            <div className="panel-heading">
              <h3>Your templates</h3>
              <Bookmark size={17} />
            </div>
            <p>Reuse a rhythm that works for you.</p>
            {user.preferences.templates?.map((t) => (
              <button
                className="template-item"
                key={t.id}
                onClick={() =>
                  setDrafts(t.sessions.map((s) => ({ ...s, date: day })))
                }
              >
                {t.title}
                <small>
                  {t.sessions.length} sessions · Review before saving
                </small>
              </button>
            ))}
            <button
              className="button"
              disabled={!daySessions.length}
              onClick={() => setTemplateModal(true)}
            >
              Save this day as a template
            </button>
          </div>
        </aside>
      </div>
      <Modal
        title={
          editing && "id" in editing
            ? "Edit or reschedule session"
            : "Plan a study session"
        }
        open={editing !== undefined}
        onOpenChange={(v) => {
          if (!v) setEditing(undefined);
        }}
        wide
      >
        {editing !== undefined && (
          <SessionEditor
            key={editing && "id" in editing ? editing.id : day}
            session={editing}
            day={day}
            onSaved={() => setEditing(undefined)}
          />
        )}
      </Modal>
      <Modal
        title="A realistic plan for your day"
        description="Deterministic suggestions based on pending topics, priorities, revision dates and weekly targets."
        open={generating}
        onOpenChange={setGenerating}
        wide
      >
        <SuggestionForm
          day={day}
          onGenerate={(s) => {
            setDrafts(s);
            setGenerating(false);
          }}
        />
      </Modal>
      <Modal
        title="Review your suggested schedule"
        description="Adjust every block before saving. Breaks are left open between sessions."
        open={drafts !== null}
        onOpenChange={(v) => {
          if (!v) setDrafts(null);
        }}
        wide
      >
        {drafts && (
          <>
            <div className="suggestion-list">
              {drafts.length ? (
                drafts.map((s, i) => (
                  <div className="suggestion-row" key={i}>
                    <input
                      aria-label={`Session ${i + 1} start time`}
                      type="time"
                      value={s.start_time}
                      onChange={(e) =>
                        setDrafts(
                          drafts.map((x, j) =>
                            j === i ? { ...x, start_time: e.target.value } : x,
                          ),
                        )
                      }
                    />
                    <input
                      aria-label={`Session ${i + 1} title`}
                      value={s.title}
                      onChange={(e) =>
                        setDrafts(
                          drafts.map((x, j) =>
                            j === i ? { ...x, title: e.target.value } : x,
                          ),
                        )
                      }
                    />
                    <input
                      aria-label={`Session ${i + 1} duration`}
                      type="number"
                      min={1}
                      max={720}
                      value={s.planned_minutes}
                      onChange={(e) =>
                        setDrafts(
                          drafts.map((x, j) =>
                            j === i
                              ? {
                                  ...x,
                                  planned_minutes: Number(e.target.value),
                                }
                              : x,
                          ),
                        )
                      }
                    />
                    <span>min</span>
                    <button
                      className="icon-button danger"
                      aria-label="Remove suggestion"
                      onClick={() =>
                        setDrafts(drafts.filter((_, j) => j !== i))
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))
              ) : (
                <p>
                  No pending topics fit this time. Try more time or different
                  pillars.
                </p>
              )}
            </div>
            <button
              className="button primary"
              disabled={!drafts.length || action.isPending}
              onClick={() =>
                action.mutate(
                  { path: "/sessions/batch", data: { sessions: drafts } },
                  {
                    onSuccess: (result) => {
                      const warnings = (result as StudySession[]).flatMap(
                        (s) => s.warnings ?? [],
                      );
                      if (warnings.length)
                        toast.warning([...new Set(warnings)].join("\n"));
                      setDrafts(null);
                      toast.success("Your study plan is saved");
                    },
                  },
                )
              }
            >
              Save {drafts.length} sessions
            </button>
          </>
        )}
      </Modal>
      <CompleteSession session={complete} onClose={() => setComplete(null)} />
      <Modal
        title="Delete planned session?"
        open={!!deleteSession}
        onOpenChange={() => setDeleteSession(null)}
        description="Only sessions without recorded study time can be deleted."
      >
        <p>Remove “{deleteSession?.title}” from your plan?</p>
        <button
          className="button destructive"
          disabled={action.isPending}
          onClick={() => {
            if (deleteSession)
              action.mutate(
                { path: `/sessions/${deleteSession.id}`, method: "DELETE" },
                { onSuccess: () => setDeleteSession(null) },
              );
          }}
        >
          Delete session
        </button>
      </Modal>
      <Modal
        title="Daily DSA budget reached"
        open={!!override}
        onOpenChange={() => setOverride(null)}
      >
        <p>
          Consider moving to another pillar. Continuing will record an explicit
          budget override.
        </p>
        <button
          className="button primary"
          onClick={() => {
            if (override) void startSession(override, true);
            setOverride(null);
          }}
        >
          Override and start session
        </button>
      </Modal>
      <Modal
        title="Save a schedule template"
        open={templateModal}
        onOpenChange={setTemplateModal}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const title = field(new FormData(e.currentTarget), "title");
            await action.mutateAsync({
              path: "/preferences",
              method: "PUT",
              data: {
                ...user.preferences,
                templates: [
                  ...(user.preferences.templates ?? []),
                  {
                    id: crypto.randomUUID(),
                    title,
                    sessions: daySessions.map((s) => toDraft(s, day)),
                  },
                ],
              },
            });
            setTemplateModal(false);
          }}
        >
          <label>
            Template name
            <input
              name="title"
              required
              maxLength={100}
              placeholder="My balanced study day"
            />
          </label>
          <Submit pending={action.isPending}>Save template</Submit>
        </form>
      </Modal>
    </>
  );
}
