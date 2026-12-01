import AttemptWorkspace from "./assessments/AttemptWorkspace";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ClipboardCheck, Play, History, ChevronRight } from "lucide-react";
import { useApi, useAction } from "../lib/api";
import type { Assessment, Attempt } from "../lib/types";
import { PageTitle, Loading, ErrorState, Empty, Modal } from "../components/ui";
export default function Assessments() {
  const query = useApi<Assessment[]>("/assessments");
  const action = useAction();
  const navigate = useNavigate();
  const [history, setHistory] = useState<Assessment | null>(null);
  async function start(a: Assessment, weak_from?: string) {
    const result = (await action.mutateAsync({
      path: `/assessments/${a.id}/attempts`,
      data: { weak_from },
    })) as Attempt;
    navigate(`/assessments/attempt/${result.id}`);
  }
  return (
    <>
      <PageTitle
        eyebrow="TURN KNOWLEDGE INTO CONFIDENCE"
        title="Weekly assessments"
        description="Answer independently. Evaluate honestly. Know what to revisit."
      />
      <div className="notice assessment-notice">
        <ClipboardCheck size={18} />
        <span>
          These are independent self-assessments. Scores reflect your own
          evaluation, and unanswered questions count as zero.
        </span>
      </div>
      {query.isLoading ? (
        <Loading />
      ) : query.error ? (
        <ErrorState error={query.error} />
      ) : query.data?.length ? (
        <div className="assessment-grid">
          {query.data.map((a) => {
            const pending = a.attempts.find((t) => t.status !== "SUBMITTED");
            const previous = a.attempts.find((t) => t.status === "SUBMITTED");
            return (
              <article className="panel assessment-card" key={a.id}>
                <div className="pillar-card-top">
                  <span className="pillar-icon">
                    <ClipboardCheck size={22} />
                  </span>
                  <span className="badge">Pass at {a.passing_percentage}%</span>
                </div>
                <h2>{a.title}</h2>
                <p>
                  {a.objectives ||
                    "Recall, explain, and apply what you learned this week."}
                </p>
                <div className="assessment-meta">
                  <span>{a.question_count} interview questions</span>
                  <span>{a.practical_count} practical tasks</span>
                </div>
                {previous && (
                  <div className="assessment-last">
                    <span>Last attempt</span>
                    <strong
                      className={
                        previous.summary.passed ? "success" : "warning"
                      }
                    >
                      {previous.summary.percentage}%
                    </strong>
                    <span>
                      {previous.summary.passed ? "Passed" : "Keep practising"}
                    </span>
                  </div>
                )}
                <div className="assessment-card-actions">
                  {pending ? (
                    <Link
                      className="button primary"
                      to={`/assessments/attempt/${pending.id}`}
                    >
                      <Play size={15} />
                      Resume attempt
                    </Link>
                  ) : (
                    <button
                      className="button primary"
                      disabled={action.isPending}
                      onClick={() => void start(a)}
                    >
                      <Play size={15} />
                      {previous ? "Retake assessment" : "Start assessment"}
                    </button>
                  )}
                  <button
                    className="icon-button"
                    aria-label={`Attempt history for ${a.title}`}
                    onClick={() => setHistory(a)}
                  >
                    <History size={17} />
                  </button>
                  {previous && (
                    <button
                      className="text-button"
                      disabled={action.isPending}
                      onClick={() => void start(a, previous.id)}
                    >
                      Retry weak questions
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="panel">
          <Empty
            title="Ready for a knowledge check?"
            description="Import a roadmap with weekly interview questions and practical tasks. Your assessments will appear here, ready to start."
            action="Import a roadmap"
            to="/import"
          />
        </div>
      )}
      <Modal
        title={history?.title ?? "Attempt history"}
        open={!!history}
        onOpenChange={() => setHistory(null)}
        description="Every submitted attempt preserves its original questions, marks and written answers."
      >
        {history?.attempts.length ? (
          <div className="attempt-history">
            {history.attempts.map((a, i) => (
              <Link
                to={`/assessments/attempt/${a.id}`}
                key={a.id}
                onClick={() => setHistory(null)}
              >
                <span className="history-number">
                  {history.attempts.length - i}
                </span>
                <span>
                  <strong>
                    {a.status === "SUBMITTED"
                      ? `${a.summary.percentage}% · ${a.summary.earned}/${a.summary.maximum} marks`
                      : "In progress"}
                  </strong>
                  <small>
                    {new Date(a.started_at).toLocaleString()} ·{" "}
                    {a.status.toLowerCase()}
                  </small>
                </span>
                <ChevronRight size={17} />
              </Link>
            ))}
          </div>
        ) : (
          <p className="muted">No attempts yet.</p>
        )}
      </Modal>
    </>
  );
}
export function AttemptPage() {
  const { id } = useParams();
  const query = useApi<Attempt>(`/attempts/${id}`);
  return query.isLoading ? (
    <Loading />
  ) : query.error ? (
    <ErrorState error={query.error} />
  ) : query.data ? (
    <AttemptWorkspace key={query.data.id} attempt={query.data} />
  ) : null;
}
