import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  RotateCcw,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Save,
} from "lucide-react";
import { toast } from "sonner";
import { api, useAction, dateLabel } from "../../lib/api";
import type { Attempt, Answer, Practical } from "../../lib/types";
import {
  PageTitle,
  MarkdownEditor,
  Markdown,
  Modal,
  ProgressBar,
  useDebounced,
} from "../../components/ui";
function answerFields(a: Answer) {
  return {
    body: a.body,
    rating: a.rating,
    bookmarked: a.bookmarked,
    skipped: a.skipped,
    remarks: a.remarks,
  };
}
export default function AttemptWorkspace({ attempt: a }: { attempt: Attempt }) {
  const [answers, setAnswers] = useState(a.answers);
  const latest = useRef(answers);
  latest.current = answers;
  const saved = useRef(
    new Map(a.answers.map((x) => [x.id, JSON.stringify(answerFields(x))])),
  );
  const saving = useRef<Promise<void> | null>(null);
  const [status, setStatus] = useState("Saved");
  const [index, setIndex] = useState(0);
  const [all, setAll] = useState(false);
  const [submitModal, setSubmitModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [remarks, setRemarks] = useState(a.remarks);
  const [reviseWeak, setReviseWeak] = useState(true);
  const cache = useQueryClient();
  const action = useAction();
  const debounced = useDebounced(answers, 650);
  const readonly = a.status === "SUBMITTED";
  const evaluating = a.status === "EVALUATING";
  const current = answers[index];
  const dirty = () =>
    latest.current.some(
      (answer) =>
        saved.current.get(answer.id) !== JSON.stringify(answerFields(answer)),
    );
  async function saveAll() {
    if (readonly) return;
    if (saving.current) {
      await saving.current;
      if (dirty()) return saveAll();
      return;
    }
    const work = async () => {
      setStatus("Saving…");
      for (const answer of latest.current) {
        const value = answerFields(answer);
        const fingerprint = JSON.stringify(value);
        if (saved.current.get(answer.id) === fingerprint) continue;
        const { rating, ...independent } = value;
        await api(
          `/attempts/${a.id}/answers/${answer.id}`,
          "PATCH",
          evaluating ? value : independent,
        );
        saved.current.set(answer.id, fingerprint);
      }
      setStatus(dirty() ? "Unsaved changes" : "Saved");
    };
    saving.current = work().finally(() => {
      saving.current = null;
    });
    return saving.current;
  }
  const saveOnExit = useRef(saveAll);
  saveOnExit.current = saveAll;
  useEffect(
    () => () => {
      void saveOnExit.current().catch((e: Error) => toast.error(e.message));
    },
    [],
  );
  useEffect(() => {
    if (dirty())
      void saveAll().catch((e) => {
        setStatus("Save failed — retry with Save progress");
        toast.error((e as Error).message);
      });
  }, [debounced]);
  useEffect(() => {
    function prevent(e: BeforeUnloadEvent) {
      if (dirty()) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, []);
  function update(id: string, patch: Partial<Answer>) {
    setStatus("Unsaved changes");
    setAnswers((values) =>
      values.map((x) => (x.id === id ? { ...x, ...patch } : x)),
    );
  }
  async function evaluate() {
    setBusy(true);
    try {
      await saveAll();
      await api(`/attempts/${a.id}/evaluate`, "POST");
      await cache.invalidateQueries();
      toast.message(
        "Independent answering complete. Evaluate each answer honestly.",
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    setBusy(true);
    try {
      await saveAll();
      await api(`/attempts/${a.id}/submit`, "POST", {
        revise_weak: reviseWeak,
        remarks,
      });
      setSubmitModal(false);
      await cache.invalidateQueries();
      toast.success("Assessment submitted. Your attempt is preserved.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const attempted = answers.filter((x) => x.body.trim() && !x.skipped).length;
  return (
    <>
      <Link
        to="/assessments"
        className="back-link"
        onClick={() => void saveAll()}
      >
        Assessments / Attempt from {dateLabel(a.started_at.slice(0, 10))}
      </Link>
      <PageTitle
        eyebrow={
          readonly
            ? "YOUR SELF-ASSESSMENT RESULTS"
            : evaluating
              ? "REFLECT ON YOUR ANSWERS"
              : "INDEPENDENT ANSWERING"
        }
        title={
          readonly
            ? "Every attempt is information."
            : evaluating
              ? "How well did you explain it?"
              : "Think it through. Make it yours."
        }
        description={
          readonly
            ? "Your answers and scores are preserved for comparison."
            : "Your written answers are autosaved. Take the time to reason independently."
        }
        actions={
          <>
            {!readonly && (
              <button
                className="button"
                disabled={busy}
                onClick={() =>
                  void saveAll()
                    .then(() => toast.success("Progress saved"))
                    .catch((e) => toast.error((e as Error).message))
                }
              >
                <Save size={16} />
                Save progress
              </button>
            )}
            {!readonly &&
              (evaluating ? (
                <button
                  className="button primary"
                  disabled={busy}
                  onClick={() => setSubmitModal(true)}
                >
                  Submit assessment
                </button>
              ) : (
                <button
                  className="button primary"
                  disabled={busy}
                  onClick={() => void evaluate()}
                >
                  Finish answering
                </button>
              ))}
          </>
        }
      />
      {readonly && (
        <div className="assessment-results">
          <div className="result-score">
            <strong>{a.summary.percentage}%</strong>
            <span className={a.summary.passed ? "success" : "warning"}>
              {a.summary.passed
                ? "Passing threshold reached"
                : "More practice will help"}
            </span>
            <span>
              {a.summary.earned} / {a.summary.maximum} oral marks
            </span>
          </div>
          <div className="result-metrics">
            {[
              ["Attempted", a.summary.attempted],
              ["Correct", a.summary.correct],
              ["Partial", a.summary.partial],
              ["Incorrect / unanswered", a.summary.incorrect],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <strong>{value}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
          <p>
            Practical score: {a.summary.practical_earned} /{" "}
            {a.summary.practical_maximum} · Oral and practical scores are kept
            separate.
          </p>
        </div>
      )}
      <div className="attempt-layout">
        <aside className="panel question-nav">
          <div className="panel-heading">
            <h3>Questions</h3>
            <span className="badge">
              {attempted}/{answers.length}
            </span>
          </div>
          <ProgressBar
            value={answers.length ? (attempted / answers.length) * 100 : 0}
          />
          <div className="question-grid">
            {answers.map((answer, i) => (
              <button
                key={answer.id}
                className={`${i === index ? "current" : ""} ${answer.body.trim() && !answer.skipped ? "answered" : ""} ${answer.bookmarked ? "bookmarked" : ""}`}
                onClick={() => {
                  setIndex(i);
                  setAll(false);
                }}
                aria-label={`Question ${i + 1}${answer.body.trim() ? ", answered" : ""}`}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <div className="question-nav-meta">
            <span>{readonly ? "Submitted" : status}</span>
            <span>
              {Math.floor(
                (Date.now() - new Date(a.started_at).getTime()) / 60000,
              )}
              m since started
            </span>
          </div>
          <button className="button" onClick={() => setAll(!all)}>
            {all ? "One at a time" : "View all questions"}
          </button>
          <p className="muted">
            {evaluating
              ? "Incorrect = 0 · Partial = half marks · Correct = full marks"
              : "Answer without consulting references. Self-evaluation comes next."}
          </p>
        </aside>
        <div className="attempt-content">
          {(all ? answers : current ? [current] : []).map((answer) => {
            const n = answers.indexOf(answer);
            return (
              <section className="panel question-card" key={answer.id}>
                <div className="panel-heading">
                  <span className="eyebrow">
                    QUESTION {n + 1} OF {answers.length}
                  </span>
                  <div className="actions">
                    <span className="badge">{answer.max_marks} marks</span>
                    <button
                      className={`icon-button ${answer.bookmarked ? "accent" : ""}`}
                      aria-label="Bookmark question"
                      disabled={readonly}
                      onClick={() =>
                        update(answer.id, { bookmarked: !answer.bookmarked })
                      }
                    >
                      <Bookmark size={17} />
                    </button>
                    {answer.question_id && (
                      <button
                        className="icon-button"
                        aria-label="Add question to revision"
                        onClick={() =>
                          action.mutate(
                            {
                              path: "/revisions",
                              data: { question_id: answer.question_id },
                            },
                            {
                              onSuccess: () =>
                                toast.success("Question added to revision"),
                            },
                          )
                        }
                      >
                        <RotateCcw size={17} />
                      </button>
                    )}
                  </div>
                </div>
                <Markdown>{answer.prompt}</Markdown>
                {readonly ? (
                  <div className="submitted-answer">
                    <span className="eyebrow">YOUR ANSWER</span>
                    <Markdown>{answer.body || "_Unanswered_"}</Markdown>
                    <span className="badge">
                      {["Incorrect", "Partial", "Correct"][answer.rating]} ·{" "}
                      {answer.body.trim() && !answer.skipped
                        ? (answer.max_marks * answer.rating) / 2
                        : 0}{" "}
                      / {answer.max_marks}
                    </span>
                    {answer.remarks && <Markdown>{answer.remarks}</Markdown>}
                  </div>
                ) : (
                  <>
                    <MarkdownEditor
                      label="Your written answer"
                      value={answer.body}
                      onChange={(body) =>
                        update(answer.id, { body, skipped: false })
                      }
                      rows={10}
                      saveStatus={status}
                    />
                    {evaluating && (
                      <div className="self-score">
                        <span>Your self-evaluation</span>
                        <div className="segmented">
                          {([0, 1, 2] as const).map((rating) => (
                            <button
                              key={rating}
                              className={
                                answer.rating === rating ? "selected" : ""
                              }
                              onClick={() => update(answer.id, { rating })}
                            >
                              {["Incorrect", "Partial", "Correct"][rating]} (
                              {(answer.max_marks * rating) / 2})
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <label>
                      Personal question remarks
                      <textarea
                        rows={2}
                        value={answer.remarks}
                        onChange={(e) =>
                          update(answer.id, { remarks: e.target.value })
                        }
                      />
                    </label>
                    <label className="check-label">
                      <input
                        type="checkbox"
                        checked={answer.skipped}
                        onChange={(e) =>
                          update(answer.id, { skipped: e.target.checked })
                        }
                      />
                      Skip this question (zero marks on submission)
                    </label>
                  </>
                )}
              </section>
            );
          })}
          {!all && answers.length > 0 && (
            <div className="question-pagination">
              <button
                className="button"
                disabled={index === 0}
                onClick={() => setIndex((i) => i - 1)}
              >
                <ChevronLeft size={16} />
                Previous
              </button>
              <span className="muted">
                Question {index + 1} of {answers.length}
              </span>
              <button
                className="button"
                disabled={index === answers.length - 1}
                onClick={() => setIndex((i) => i + 1)}
              >
                Next
                <ChevronRight size={16} />
              </button>
            </div>
          )}
          {a.practicals.length > 0 && (
            <div className="section-heading">
              <div>
                <h2>Practical assessment</h2>
                <p>
                  Implementation and oral understanding are scored separately.
                </p>
              </div>
            </div>
          )}
          {a.practicals.map((p) => (
            <PracticalEditor
              key={p.id}
              practical={p}
              attemptId={a.id}
              readonly={readonly}
            />
          ))}
          {readonly && a.remarks && (
            <section className="panel">
              <h3>Assessment remarks</h3>
              <Markdown>{a.remarks}</Markdown>
            </section>
          )}
        </div>
      </div>
      <Modal
        title="Submit your self-assessment?"
        open={submitModal}
        onOpenChange={setSubmitModal}
        description="Submitted answers and scores become read-only. You can take another attempt anytime."
      >
        <p>
          {attempted} of {answers.length} questions attempted. Unanswered or
          skipped questions receive zero marks.
        </p>
        <label className="check-label">
          <input
            type="checkbox"
            checked={reviseWeak}
            onChange={(e) => setReviseWeak(e.target.checked)}
          />
          Add incorrect and partial questions to revision
        </label>
        <MarkdownEditor
          label="Assessment remarks"
          value={remarks}
          onChange={setRemarks}
          rows={4}
        />
        <button
          className="button primary"
          disabled={busy}
          onClick={() => void submit()}
        >
          <CheckCircle2 size={16} />
          {busy ? "Submitting…" : "Confirm submission"}
        </button>
      </Modal>
    </>
  );
}
function PracticalEditor({
  practical: p,
  attemptId,
  readonly,
}: {
  practical: Practical;
  attemptId: string;
  readonly: boolean;
}) {
  const [marks, setMarks] = useState(p.earned_marks);
  const [url, setUrl] = useState(p.repository_url);
  const [notes, setNotes] = useState(p.notes);
  const [completed, setCompleted] = useState(p.completed);
  const [status, setStatus] = useState("Saved");
  const action = useAction();
  return (
    <section className="panel practical-card">
      <div className="panel-heading">
        <h3>{p.title}</h3>
        <span className="badge">{p.max_marks} marks</span>
      </div>
      <Markdown>{p.description}</Markdown>
      {p.acceptance_criteria.length > 0 && (
        <div>
          <h4>Acceptance criteria</h4>
          <ul>
            {p.acceptance_criteria.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
      {p.rubric.length > 0 && (
        <div className="rubric">
          {p.rubric.map((r, i) => (
            <div key={i}>
              <span>{String(r.category ?? r.title ?? "Criterion")}</span>
              <strong>{String(r.max_marks ?? "")} marks</strong>
            </div>
          ))}
        </div>
      )}
      {readonly ? (
        <>
          <p>
            {p.completed ? "Completed" : "Incomplete"} · {p.earned_marks} /{" "}
            {p.max_marks}
          </p>
          {p.repository_url && (
            <a
              href={p.repository_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Submitted repository
            </a>
          )}
          <Markdown>{p.notes}</Markdown>
        </>
      ) : (
        <>
          <div className="form-row">
            <label>
              Repository URL
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://github.com/…"
              />
            </label>
            <label>
              Self-assigned marks
              <input
                type="number"
                min={0}
                max={p.max_marks}
                value={marks}
                onChange={(e) => setMarks(Number(e.target.value))}
              />
            </label>
          </div>
          <MarkdownEditor
            label="Practical notes and evidence"
            value={notes}
            onChange={setNotes}
            rows={4}
          />
          <label className="check-label">
            <input
              type="checkbox"
              checked={completed}
              onChange={(e) => setCompleted(e.target.checked)}
            />
            Task completed
          </label>
          <div className="actions">
            <button
              className="button"
              disabled={action.isPending}
              onClick={() =>
                action.mutate(
                  {
                    path: `/attempts/${attemptId}/practicals/${p.id}`,
                    method: "PUT",
                    data: {
                      earned_marks: marks,
                      repository_url: url,
                      notes,
                      completed,
                    },
                  },
                  {
                    onSuccess: () => {
                      setStatus("Saved");
                      toast.success("Practical result saved");
                    },
                    onError: () => setStatus("Save failed"),
                  },
                )
              }
            >
              <Save size={15} />
              Save practical result
            </button>
            <span className="muted">{status}</span>
          </div>
        </>
      )}
    </section>
  );
}
