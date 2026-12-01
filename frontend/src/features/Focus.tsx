import { useAutosave } from "../hooks/useAutosave";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Play,
  Pause,
  Check,
  RotateCcw,
  Timer,
  Clock3,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { useApi, useAction, minutes } from "../lib/api";
import type { FocusState, Pillar, Topic, StudySession } from "../lib/types";
import {
  PageTitle,
  Loading,
  ErrorState,
  Empty,
  MarkdownEditor,
  PillarIcon,
  ProgressBar,
  Modal,
} from "../components/ui";
import { useUser } from "../app/context";
import { CompleteSession } from "./planner/SessionComponents";
interface TimerSettings {
  mode: "custom" | "pomodoro";
  duration: number;
  baseline: number;
  sessionId: string | null;
}
export default function Focus() {
  const user = useUser();
  const query = useApi<FocusState>("/focus", 5000);
  const pillars = useApi<Pillar[]>("/pillars");
  const topics = useApi<Topic[]>("/topics?limit=2000");
  const action = useAction();
  const storageKey = `pillaros-timer-ui-${user.id}`;
  const [timer, setTimer] = useState<TimerSettings>(() => {
    try {
      return (
        (JSON.parse(
          localStorage.getItem(storageKey) ?? "null",
        ) as TimerSettings) ?? {
          mode: "custom",
          duration: 45,
          baseline: 0,
          sessionId: null,
        }
      );
    } catch {
      return { mode: "custom", duration: 45, baseline: 0, sessionId: null };
    }
  });
  const [tick, setTick] = useState(Date.now());
  const [complete, setComplete] = useState<StudySession | null>(null);
  const [override, setOverride] = useState(false);
  const reached = useRef(false);
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(timer));
  }, [timer, storageKey]);
  const focus = query.data;
  const session = focus?.session;
  const active = !!focus?.active_since;
  const elapsed = session
    ? session.actual_seconds +
      (active ? Math.max(0, tick - query.dataUpdatedAt) / 1000 : 0)
    : 0;
  const baseline = timer.sessionId === session?.id ? timer.baseline : 0;
  const target = (timer.mode === "pomodoro" ? 25 : timer.duration) * 60;
  const remaining = Math.max(0, target - (elapsed - baseline));
  const pillar = pillars.data?.find((p) => p.id === session?.pillar_id);
  useEffect(() => {
    if (session && timer.sessionId !== session.id)
      setTimer((t) => ({
        ...t,
        sessionId: session.id,
        duration: session.planned_minutes,
        baseline: 0,
      }));
  }, [session?.id]);
  useEffect(() => {
    if (active && remaining === 0 && !reached.current && session) {
      reached.current = true;
      action.mutate(
        { path: `/sessions/${session.id}/action`, data: { action: "pause" } },
        {
          onSuccess: () =>
            toast.success(
              timer.mode === "pomodoro"
                ? "Pomodoro complete. Take a 5-minute break."
                : "Focus target reached. Take a moment to reflect.",
            ),
        },
      );
    }
    if (remaining > 0) reached.current = false;
  }, [remaining, active, session?.id]);
  const consumed =
    (focus?.dsa.consumed ?? 0) +
    (active && pillar?.is_dsa
      ? Math.max(0, tick - query.dataUpdatedAt) / 60000
      : 0);
  const budget = focus?.dsa.budget ?? user.dsa_budget;
  if (query.isLoading) return <Loading />;
  if (query.error) return <ErrorState error={query.error} />;
  async function resume(budget_override = false) {
    if (!session) return;
    if (remaining === 0) setTimer((t) => ({ ...t, baseline: elapsed }));
    action.mutate(
      {
        path: `/sessions/${session.id}/action`,
        data: { action: "resume", budget_override },
      },
      {
        onError: (e) => {
          if (e.message.includes("DSA budget")) setOverride(true);
        },
      },
    );
  }
  return (
    <>
      <PageTitle
        eyebrow="ONE THING AT A TIME"
        title="Make room for deep work."
        description="Your next step is the only one that needs your attention."
      />
      {!session ? (
        <div className="panel focus-empty">
          <Empty
            title="Choose what gets your attention"
            description="Start a study session from Today. Your timer and notes will stay with you, even after a reload."
            action="Choose a session"
            to="/today"
          />
        </div>
      ) : (
        <div className="focus-layout">
          <section className="panel focus-stage">
            <div className="focus-subject">
              <PillarIcon
                color={pillar?.color ?? user.accent}
                icon={pillar?.icon}
              />
              <span>{pillar?.title}</span>
              <span className={`badge ${active ? "accent" : ""}`}>
                {active ? "Focusing" : "Paused"}
              </span>
            </div>
            <h2>{session.title}</h2>
            <div className="segmented focus-mode">
              <button
                disabled={active}
                className={timer.mode === "custom" ? "selected" : ""}
                onClick={() =>
                  setTimer((t) => ({ ...t, mode: "custom", baseline: elapsed }))
                }
              >
                Custom timer
              </button>
              <button
                disabled={active}
                className={timer.mode === "pomodoro" ? "selected" : ""}
                onClick={() =>
                  setTimer((t) => ({
                    ...t,
                    mode: "pomodoro",
                    baseline: elapsed,
                  }))
                }
              >
                Pomodoro · 25 min
              </button>
            </div>
            <div
              className="timer-dial"
              style={
                {
                  "--timer-progress": `${Math.min(100, ((elapsed - baseline) / target) * 100)}%`,
                } as React.CSSProperties
              }
            >
              <div>
                <span className="timer-caption">
                  {active ? "STAY WITH IT" : "READY WHEN YOU ARE"}
                </span>
                <strong className="timer-digits" aria-live="off">
                  {String(Math.floor(remaining / 60)).padStart(2, "0")}
                  <span>:</span>
                  {String(Math.floor(remaining % 60)).padStart(2, "0")}
                </strong>
                <span className="muted">
                  {minutes(elapsed / 60)} focused this session
                </span>
              </div>
            </div>
            {timer.mode === "custom" && (
              <label className="timer-duration">
                Focus target
                <input
                  aria-label="Focus duration"
                  type="number"
                  min={1}
                  max={720}
                  disabled={active}
                  value={timer.duration}
                  onChange={(e) =>
                    setTimer((t) => ({
                      ...t,
                      duration: Math.min(
                        720,
                        Math.max(1, Number(e.target.value)),
                      ),
                      baseline: elapsed,
                    }))
                  }
                />
                minutes
              </label>
            )}
            <div className="focus-controls">
              {active ? (
                <button
                  className="button primary large"
                  disabled={action.isPending}
                  onClick={() =>
                    action.mutate({
                      path: `/sessions/${session.id}/action`,
                      data: { action: "pause" },
                    })
                  }
                >
                  <Pause size={18} />
                  Pause session
                </button>
              ) : (
                <button
                  className="button primary large"
                  disabled={action.isPending}
                  onClick={() => void resume()}
                >
                  <Play size={18} />
                  Resume focus
                </button>
              )}
              <button
                className="button large"
                onClick={() =>
                  setComplete({
                    ...session,
                    actual_seconds: Math.floor(elapsed),
                  })
                }
              >
                <Check size={18} />
                Finish
              </button>
            </div>
            <p className="focus-footnote">
              <Timer size={14} />
              Your timer is saved on the server. Paused time is never counted.
            </p>
          </section>
          <aside className="focus-aside">
            <section className="panel budget-card">
              <div className="panel-heading">
                <h3>DSA daily balance</h3>
                <Clock3 size={17} />
              </div>
              <strong>
                {Math.max(0, Math.round(budget - consumed))}
                <small> / {budget} minutes remaining</small>
              </strong>
              <ProgressBar value={(consumed / budget) * 100} />
              <p>{Math.round(consumed)} minutes consumed today</p>
              {consumed >= budget * 0.8 && (
                <div className="notice">
                  <AlertTriangle size={16} />
                  {consumed >= budget
                    ? "Budget reached. Consider moving to another pillar."
                    : "Approaching your DSA budget. Leave time for your other pillars."}
                </div>
              )}
              {session.budget_override && (
                <span className="badge">Budget override recorded</span>
              )}
            </section>
            <section className="panel">
              <div className="panel-heading">
                <h3>Linked topics</h3>
                <RotateCcw size={17} />
              </div>
              {session.topic_ids.length ? (
                session.topic_ids.map((id) => (
                  <div className="focus-topic" key={id}>
                    <span>
                      {topics.data?.find((t) => t.id === id)?.title ??
                        "Linked topic"}
                    </span>
                    <button
                      className="icon-button"
                      aria-label="Add topic to revision"
                      onClick={() =>
                        action.mutate(
                          { path: "/revisions", data: { topic_id: id } },
                          {
                            onSuccess: () => toast.success("Added to revision"),
                          },
                        )
                      }
                    >
                      <RotateCcw size={16} />
                    </button>
                  </div>
                ))
              ) : (
                <p className="muted">No topics linked to this session.</p>
              )}
            </section>
            <p className="focus-advice">
              A focused session is a success. Mastery comes with understanding,
              practice, and returning to what matters.
            </p>
          </aside>
          <section className="panel focus-notes">
            <div className="panel-heading">
              <h2>Capture a thought, keep your flow</h2>
            </div>
            <FocusNotes key={session.id} session={session} />
          </section>
        </div>
      )}
      <CompleteSession
        session={complete}
        onClose={() => {
          setComplete(null);
          void query.refetch();
        }}
      />
      <Modal
        title="Continue beyond the DSA budget?"
        open={override}
        onOpenChange={setOverride}
      >
        <p>
          Balance helps your whole preparation. Continuing records an explicit
          override for this session.
        </p>
        <button
          className="button primary"
          onClick={() => {
            void resume(true);
            setOverride(false);
          }}
        >
          Record override and continue
        </button>
      </Modal>
      <div className="focus-bottom">
        <Link to="/today">Return to Today</Link>
      </div>
    </>
  );
}
function FocusNotes({ session }: { session: StudySession }) {
  const [value, setValue] = useState(session.remarks);
  const autosave = useAutosave({
    path: `/sessions/${session.id}/remarks`,
    method: "PATCH",
    value: { remarks: value },
  });
  const status = autosave.status;
  return (
    <MarkdownEditor
      label="Session notes"
      value={value}
      onChange={(v) => {
        setValue(v);
      }}
      saveStatus={status}
      onSave={() => void autosave.flush()}
      rows={6}
    />
  );
}
