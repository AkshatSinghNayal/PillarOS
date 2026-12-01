import { useState } from "react";
import { useUser } from "../app/context";
import { RotateCcw, CheckCircle2, History, CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { useApi, useAction, dateLabel } from "../lib/api";
import type { Revision, RevisionEvent, Topic } from "../lib/types";
import {
  PageTitle,
  Loading,
  ErrorState,
  Empty,
  Modal,
  MarkdownEditor,
  Markdown,
} from "../components/ui";
export default function Revisions() {
  const user = useUser();
  const query = useApi<Revision[]>("/revisions");
  const [filter, setFilter] = useState("due");
  const [review, setReview] = useState<Revision | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  if (query.isLoading) return <Loading />;
  if (query.error) return <ErrorState error={query.error} />;
  const all = query.data ?? [];
  const items = all.filter((r) =>
    filter === "due"
      ? r.active && r.days_until <= 0
      : filter === "upcoming"
        ? r.active && r.days_until > 0
        : filter === "weak"
          ? r.active && ["Forgot", "Difficult"].includes(r.difficulty)
          : filter === "reviewed"
            ? r.review_count > 0
            : !r.active,
  );
  return (
    <>
      <PageTitle
        eyebrow="MAKE KNOWLEDGE LAST"
        title="Your revision queue"
        description="Come back to the right things, at the right time."
        actions={
          <span className="badge">
            <RotateCcw size={14} />
            {(user.preferences.revision_intervals ?? [1, 3, 7, 15, 30]).join(
              " · ",
            )}{" "}
            days
          </span>
        }
      />
      <div className="revision-summary">
        <div>
          <strong>
            {all.filter((r) => r.active && r.days_until < 0).length}
          </strong>
          <span>Overdue</span>
        </div>
        <div>
          <strong>
            {all.filter((r) => r.active && r.days_until === 0).length}
          </strong>
          <span>Due today</span>
        </div>
        <div>
          <strong>
            {all.filter((r) => r.active && r.days_until > 0).length}
          </strong>
          <span>Upcoming</span>
        </div>
        <div>
          <strong>{all.reduce((n, r) => n + r.review_count, 0)}</strong>
          <span>Reviews completed</span>
        </div>
      </div>
      <div className="filter-bar">
        <div className="segmented">
          {[
            ["due", "Due & overdue"],
            ["upcoming", "Upcoming"],
            ["weak", "Weakest"],
            ["reviewed", "Recently reviewed"],
            ["retired", "Retired"],
          ].map(([value, label]) => (
            <button
              key={value}
              className={filter === value ? "selected" : ""}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="panel">
        {items.length ? (
          <div className="revision-list">
            {items.map((r) => (
              <article key={r.id}>
                <span
                  className={`revision-symbol ${r.days_until < 0 ? "overdue" : ""}`}
                >
                  <RotateCcw size={19} />
                </span>
                <div className="revision-content">
                  <h3>{r.title}</h3>
                  <div className="revision-meta">
                    <span>{r.topic_id ? "Topic" : "Interview question"}</span>
                    <span>Stage {r.stage + 1}</span>
                    <span>{r.review_count} reviews</span>
                    <span className={r.days_until < 0 ? "danger" : ""}>
                      {r.active
                        ? r.days_until < 0
                          ? `${-r.days_until} days overdue`
                          : r.days_until === 0
                            ? "Due today"
                            : `Due ${dateLabel(r.next_due)}`
                        : "Retired"}
                    </span>
                  </div>
                </div>
                <button
                  className="icon-button"
                  aria-label={`Review history for ${r.title}`}
                  onClick={() => setHistory(r.id)}
                >
                  <History size={17} />
                </button>
                {r.active && (
                  <button className="button" onClick={() => setReview(r)}>
                    Review
                  </button>
                )}
              </article>
            ))}
          </div>
        ) : (
          <Empty
            title={
              filter === "due" ? "You’re all caught up" : "Nothing here yet"
            }
            description="Add a topic or assessment question to revision. Your review history and upcoming workload will appear here."
            action="Explore roadmaps"
            to="/roadmaps"
          />
        )}
      </div>
      <Modal
        title={review?.title ?? "Review"}
        open={!!review}
        onOpenChange={() => setReview(null)}
        description="Recall the concept independently before choosing how well you remembered it."
        wide
      >
        {review && (
          <ReviewForm
            key={review.id}
            revision={review}
            onDone={() => setReview(null)}
          />
        )}
      </Modal>
      <Modal
        title="Revision history"
        open={!!history}
        onOpenChange={() => setHistory(null)}
      >
        {history && <RevisionHistory id={history} />}
      </Modal>
    </>
  );
}
function ReviewForm({
  revision: r,
  onDone,
}: {
  revision: Revision;
  onDone: () => void;
}) {
  const user = useUser();
  const [remarks, setRemarks] = useState(r.remarks);
  const [retire, setRetire] = useState(false);
  const action = useAction();
  const topics = useApi<Topic[]>("/topics?limit=2000");
  const topic = topics.data?.find((t) => t.id === r.topic_id);
  return (
    <div className="review-form">
      {topic && (
        <details>
          <summary>Show topic context after recall</summary>
          <Markdown>{topic.description + "\n\n" + topic.exercise}</Markdown>
        </details>
      )}
      <div className="notice">
        <CalendarDays size={17} />
        <span>
          Currently at stage {r.stage + 1}. Next dates are calculated from today
          in your timezone.
        </span>
      </div>
      <MarkdownEditor
        value={remarks}
        onChange={setRemarks}
        label="What felt difficult?"
        rows={5}
      />
      {r.stage >=
        (user.preferences.revision_intervals ?? [1, 3, 7, 15, 30]).length -
          1 && (
        <label className="check-label">
          <input
            type="checkbox"
            checked={retire}
            onChange={(e) => setRetire(e.target.checked)}
          />
          Retire after this final-stage review
        </label>
      )}
      <div className="review-feedback">
        {[
          ["Forgot", "Start again"],
          ["Difficult", "Repeat stage"],
          ["Good", "Advance one"],
          ["Easy", "Advance two"],
        ].map(([feedback, label]) => (
          <button
            className={`feedback feedback-${feedback.toLowerCase()}`}
            disabled={action.isPending}
            key={feedback}
            onClick={() =>
              action.mutate(
                {
                  path: `/revisions/${r.id}/review`,
                  data: { feedback, remarks, retire },
                },
                {
                  onSuccess: () => {
                    toast.success("Review recorded");
                    onDone();
                  },
                },
              )
            }
          >
            <strong>{feedback}</strong>
            <small>{label}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
function RevisionHistory({ id }: { id: string }) {
  const query = useApi<RevisionEvent[]>(`/revisions/${id}/history`);
  return query.isLoading ? (
    <Loading />
  ) : (
    <div className="history-list">
      {query.data?.length ? (
        query.data.map((e) => (
          <div key={e.id}>
            <CheckCircle2 size={18} />
            <span>
              <strong>{e.feedback}</strong>
              <small>{new Date(e.created_at).toLocaleString()}</small>
            </span>
            <span>
              Stage {e.stage + 1} · Due {dateLabel(e.next_due)}
            </span>
          </div>
        ))
      ) : (
        <p className="muted">This item has not been reviewed yet.</p>
      )}
    </div>
  );
}
