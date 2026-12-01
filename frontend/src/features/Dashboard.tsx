import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Clock3,
  Target,
  Layers,
  RotateCcw,
  Plus,
  SlidersHorizontal,
  ChevronUp,
  ChevronDown,
  BookOpen,
  TrendingUp,
  CheckCircle2,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { motion } from "motion/react";
import {
  useApi,
  useAction,
  minutes,
  dateLabel,
  addDays,
  localToday,
} from "../lib/api";
import type { Dashboard as Stats, Pillar } from "../lib/types";
import { useUser } from "../app/context";
import {
  PageTitle,
  Empty,
  Loading,
  ErrorState,
  ProgressBar,
  PillarIcon,
  Modal,
} from "../components/ui";
const widgetNames: Record<string, string> = {
  stats: "At a glance",
  activity: "Study activity",
  pillars: "Learning pillars",
  weekly: "Planned vs. focused",
  distribution: "Focus & mastery balance",
  assessments: "Assessment performance",
  revisions: "Revision workload",
};
const allWidgets = Object.keys(widgetNames);
export default function Dashboard({
  analytics = false,
}: {
  analytics?: boolean;
}) {
  const user = useUser();
  const cache = useQueryClient();
  const [pillar, setPillar] = useState("");
  const [range, setRange] = useState(28);
  const [customize, setCustomize] = useState(false);
  const [layout, setLayoutDraft] = useState({
    order: user.preferences.dashboard_order ?? allWidgets,
    hidden: user.preferences.hidden_widgets ?? [],
  });
  useEffect(() => {
    if (!customize)
      setLayoutDraft({
        order: user.preferences.dashboard_order ?? allWidgets,
        hidden: user.preferences.hidden_widgets ?? [],
      });
  }, [user.preferences, customize]);
  const data = useApi<Stats>(
    `/dashboard?start=${addDays(localToday(user.timezone), -range + 1)}${pillar ? "&pillar_id=" + pillar : ""}`,
    30000,
  );
  const pillars = useApi<Pillar[]>("/pillars");
  const action = useAction();
  if (data.isLoading) return <Loading />;
  if (data.error) return <ErrorState error={data.error} />;
  const d = data.data;
  if (!d) return null;
  const order = customize
    ? layout.order
    : (user.preferences.dashboard_order ?? allWidgets);
  const hidden = customize
    ? layout.hidden
    : (user.preferences.hidden_widgets ?? []);
  const setLayout = (next: string[], hide = hidden) => {
    setLayoutDraft({ order: next, hidden: hide });
    const previous = user;
    const preferences = {
      ...user.preferences,
      dashboard_order: next,
      hidden_widgets: hide,
    };
    cache.setQueryData(["me"], { ...user, preferences });
    action.mutate(
      { path: "/preferences", method: "PUT", data: preferences },
      {
        onError: () => {
          cache.setQueryData(["me"], previous);
          setLayoutDraft({
            order: previous.preferences.dashboard_order ?? allWidgets,
            hidden: previous.preferences.hidden_widgets ?? [],
          });
        },
      },
    );
  };
  const widgets: Record<string, React.ReactNode> = {
    stats: (
      <div className="stats-grid">
        <Stat
          label="Curriculum progress"
          value={`${d.progress.percentage}%`}
          sub={`${d.progress.mastered} of ${d.progress.total} topics mastered`}
          icon={<Target size={18} />}
          progress={d.progress.percentage}
        />
        <Stat
          label="Focused this week"
          value={minutes(d.weekly_minutes)}
          sub={`of ${minutes(d.weekly_target)} weekly target`}
          icon={<Clock3 size={18} />}
          progress={(d.weekly_minutes / d.weekly_target) * 100}
        />
        <Stat
          label="Currently learning"
          value={String(d.progress.learning)}
          sub={`${d.progress.revision_needed} topics need revision`}
          icon={<BookOpen size={18} />}
        />
        <Stat
          label="Due for revision"
          value={String(d.due_revisions)}
          sub={
            d.overdue_revisions
              ? `${d.overdue_revisions} overdue · make some time today`
              : "Keep your knowledge within reach"
          }
          icon={<RotateCcw size={18} />}
        />
      </div>
    ),
    activity: (
      <section className="panel activity-panel">
        <div className="panel-heading">
          <div>
            <h2>Consistency builds confidence</h2>
            <p>Your actual focused study time, day by day.</p>
          </div>
          <span className="badge">
            {minutes(d.total_minutes)} in this period
          </span>
        </div>
        <div className="activity-layout">
          <div className="activity-summary">
            <strong>
              {d.daily.filter((day) => day.actual > 0).length}
              <span> active days</span>
            </strong>
            <p>Every session is a step forward.</p>
            <div className="heat-legend">
              Less{" "}
              {[0, 1, 2, 3, 4].map((i) => (
                <span key={i} className={`heat-cell heat-${i}`} />
              ))}{" "}
              More
            </div>
          </div>
          <div className="heatmap" aria-label="Study activity heatmap">
            {d.daily.map((day) => (
              <div
                key={day.date}
                title={`${dateLabel(day.date)}: ${minutes(day.actual)}`}
                className={`heat-cell heat-${day.actual === 0 ? 0 : Math.min(4, Math.ceil(day.actual / 60))}`}
              >
                <span className="sr-only">
                  {day.date}: {day.actual} minutes
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="activity-caption">
          <span>{dateLabel(d.start)}</span>
          <span>{dateLabel(d.end)}</span>
        </div>
      </section>
    ),
    pillars: (
      <section>
        <div className="section-heading">
          <div>
            <h2>
              Your learning pillars{" "}
              <span className="count">{d.pillars.length}</span>
            </h2>
            <p>Independent subjects. One connected preparation.</p>
          </div>
          <Link className="text-button" to="/pillars">
            Manage pillars
          </Link>
        </div>
        {d.pillars.length ? (
          <div className="pillar-grid">
            {d.pillars.map((p) => (
              <PillarCard key={p.id} pillar={p} />
            ))}
          </div>
        ) : (
          <div className="panel">
            <Empty
              title="A strong foundation starts here"
              description="Create your first pillar or import a learning roadmap to start tracking your preparation."
              action="Import a roadmap"
              to="/import"
            />
          </div>
        )}
      </section>
    ),
    weekly: (
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Planned vs. focused</h2>
            <p>Intent meets execution. Only recorded time counts.</p>
          </div>
          <div className="chart-legend">
            <span className="legend-square planned" />
            Planned
            <span className="legend-square actual" />
            Focused
          </div>
        </div>
        {d.daily.some((day) => day.actual || day.planned) ? (
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.daily.slice(-14)} barGap={3}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={dateLabel}
                  axisLine={false}
                  tickLine={false}
                  fontSize={12}
                  minTickGap={24}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  fontSize={12}
                  unit="m"
                />
                <Tooltip
                  contentStyle={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                  }}
                  labelFormatter={(v) => dateLabel(String(v))}
                />
                <Bar
                  dataKey="planned"
                  name="Planned minutes"
                  fill="var(--chart-muted)"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  dataKey="actual"
                  name="Focused minutes"
                  fill="var(--accent)"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty
            title="Your first focused hour is ahead"
            description="Plan a session in Today, then start the focus timer. Your study history will appear here."
            action="Plan your day"
            to="/today"
          />
        )}
      </section>
    ),
    distribution: (
      <div className="analytics-pair">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Study time by pillar</h2>
              <p>Actual focused minutes in this period.</p>
            </div>
          </div>
          {d.pillars.some((p) => (p.minutes ?? 0) > 0) ? (
            <div className="chart" style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  layout="vertical"
                  data={d.pillars.filter((p) => (p.minutes ?? 0) > 0)}
                  margin={{ left: 5, right: 15 }}
                >
                  <XAxis type="number" unit="m" fontSize={11} />
                  <YAxis
                    type="category"
                    dataKey="title"
                    width={105}
                    fontSize={11}
                    tickFormatter={(s: string) =>
                      s.length > 16 ? s.slice(0, 15) + "…" : s
                    }
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--surface)",
                      border: "1px solid var(--border)",
                    }}
                  />
                  <Bar
                    dataKey="minutes"
                    name="Focused minutes"
                    fill="var(--accent)"
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty
              title="Give each pillar its time"
              description="Recorded focus sessions reveal how you distribute your study time."
            />
          )}
        </section>
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Topic status distribution</h2>
              <p>Understanding has more than one stage.</p>
            </div>
          </div>
          {d.progress.total ? (
            <>
              <div className="chart" style={{ height: 180 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={[
                        { name: "Not started", value: d.progress.not_started },
                        { name: "Learning", value: d.progress.learning },
                        {
                          name: "Needs revision",
                          value: d.progress.revision_needed,
                        },
                        { name: "Mastered", value: d.progress.mastered },
                      ].filter((v) => v.value)}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={73}
                      paddingAngle={3}
                    >
                      {[
                        {
                          name: "Not started",
                          value: d.progress.not_started,
                          color: "var(--chart-muted)",
                        },
                        {
                          name: "Learning",
                          value: d.progress.learning,
                          color: "var(--accent)",
                        },
                        {
                          name: "Needs revision",
                          value: d.progress.revision_needed,
                          color: "var(--warning)",
                        },
                        {
                          name: "Mastered",
                          value: d.progress.mastered,
                          color: "var(--success)",
                        },
                      ]
                        .filter((v) => v.value)
                        .map((v) => (
                          <Cell
                            key={v.name}
                            fill={v.color}
                            stroke="var(--surface)"
                          />
                        ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: "var(--surface)",
                        border: "1px solid var(--border)",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="status-legend">
                <span>{d.progress.not_started} not started</span>
                <span>{d.progress.learning} learning</span>
                <span>{d.progress.revision_needed} to revise</span>
                <span>{d.progress.mastered} mastered</span>
              </div>
            </>
          ) : (
            <Empty
              title="One topic at a time"
              description="Import a curriculum to see your learning status distribution."
            />
          )}
        </section>
      </div>
    ),
    assessments: (
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Assessment performance</h2>
            <p>Self-assessed interview readiness across attempts.</p>
          </div>
          <Link className="text-button" to="/assessments">
            {d.pending_assessments} pending
          </Link>
        </div>
        {d.scores.length ? (
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={d.scores}>
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(s) => dateLabel(String(s).slice(0, 10))}
                  fontSize={12}
                />
                <YAxis domain={[0, 100]} unit="%" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="percentage"
                  name="Score"
                  stroke="var(--accent)"
                  strokeWidth={2}
                  dot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty
            title="Understand what you know"
            description="Complete a weekly assessment to see your score trends and find the topics worth revisiting."
            action="View assessments"
            to="/assessments"
          />
        )}
      </section>
    ),
    revisions: (
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Keep it fresh</h2>
            <p>Your revision workload over the next two weeks.</p>
          </div>
          <RotateCcw size={18} className="muted" />
        </div>
        {d.revision_workload.some((x) => x.count) ? (
          <div className="revision-bars">
            {d.revision_workload.map((day) => (
              <div key={day.date}>
                <strong>{day.count || ""}</strong>
                <div
                  style={{
                    height: `${Math.max(4, (day.count / Math.max(...d.revision_workload.map((x) => x.count))) * 80)}px`,
                  }}
                />
                <small>{dateLabel(day.date)}</small>
              </div>
            ))}
          </div>
        ) : (
          <p className="panel-empty-text">
            No revisions scheduled. Add any topic or assessment question to your
            revision queue.
          </p>
        )}
        <div className="panel-bottom">
          <span>Default intervals · 1 / 3 / 7 / 15 / 30 days</span>
          <Link to="/revisions" className="text-button">
            Open queue
          </Link>
        </div>
      </section>
    ),
  };
  return (
    <>
      <PageTitle
        eyebrow={
          analytics
            ? "UNDERSTAND YOUR PREPARATION"
            : new Date()
                .toLocaleDateString("en-IN", {
                  timeZone: user.timezone,
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })
                .toUpperCase()
        }
        title={
          analytics
            ? "Your progress, in perspective"
            : `Welcome back, ${user.display_name.split(" ")[0]}.`
        }
        description={
          analytics
            ? "Real work. Honest metrics. A clearer way forward."
            : "A little more focused. A little better prepared."
        }
        actions={
          <>
            {!analytics && (
              <button className="button" onClick={() => setCustomize(true)}>
                <SlidersHorizontal size={16} />
                Customize
              </button>
            )}
            <Link className="button primary" to="/today">
              <Plus size={16} />
              Plan your day
            </Link>
          </>
        }
      />
      <div className="filter-bar">
        <div className="segmented">
          {[7, 28, 84].map((n) => (
            <button
              key={n}
              className={range === n ? "selected" : ""}
              onClick={() => setRange(n)}
            >
              {n === 7
                ? "This week"
                : n === 28
                  ? "Last 4 weeks"
                  : "Last 12 weeks"}
            </button>
          ))}
        </div>
        <select
          aria-label="Filter by pillar"
          value={pillar}
          onChange={(e) => setPillar(e.target.value)}
        >
          <option value="">All pillars</option>
          {pillars.data
            ?.filter((p) => !p.archived)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
        </select>
        <span className="filter-note">All times in {user.timezone}</span>
      </div>
      <div className="dashboard-sections">
        {(analytics ? allWidgets : order)
          .filter((w) => analytics || !hidden.includes(w))
          .map((w, i) => (
            <motion.div
              key={w}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.035, duration: 0.2 }}
            >
              {widgets[w]}
            </motion.div>
          ))}
      </div>
      {analytics && (
        <div className="stats-grid extra-stats">
          <Stat
            label="Session completion"
            value={
              d.session_count
                ? `${Math.round((d.completed_sessions / d.session_count) * 100)}%`
                : "—"
            }
            sub={`${d.completed_sessions} of ${d.session_count} sessions completed`}
            icon={<CheckCircle2 size={18} />}
          />
          <Stat
            label="Revision success"
            value={
              d.revision_success_rate === null
                ? "—"
                : `${d.revision_success_rate}%`
            }
            sub="Good or easy feedback across reviews"
            icon={<TrendingUp size={18} />}
          />
          <Stat
            label="Today’s focused time"
            value={minutes(d.today_minutes)}
            sub={`Daily target ${minutes(d.daily_target)}`}
            icon={<Clock3 size={18} />}
          />
          <Stat
            label="Lifetime focus"
            value={minutes(d.lifetime_minutes)}
            sub="Recorded intervals and confirmed manual time"
            icon={<Layers size={18} />}
          />
        </div>
      )}
      <Modal
        title="Make room for what matters"
        description="Choose and reorder the widgets in your overview."
        open={customize}
        onOpenChange={setCustomize}
      >
        {order.map((w, i) => (
          <div className="widget-setting" key={w}>
            <label className="check-label">
              <input
                type="checkbox"
                checked={!hidden.includes(w)}
                disabled={action.isPending}
                onChange={() =>
                  setLayout(
                    order,
                    hidden.includes(w)
                      ? hidden.filter((x) => x !== w)
                      : [...hidden, w],
                  )
                }
              />
              {widgetNames[w]}
            </label>
            <div className="actions">
              <button
                className="icon-button"
                aria-label={`Move ${widgetNames[w]} up`}
                disabled={i === 0 || action.isPending}
                onClick={() => {
                  const next = [...order];
                  [next[i - 1], next[i]] = [next[i], next[i - 1]];
                  setLayout(next);
                }}
              >
                <ChevronUp size={16} />
              </button>
              <button
                className="icon-button"
                aria-label={`Move ${widgetNames[w]} down`}
                disabled={i === order.length - 1 || action.isPending}
                onClick={() => {
                  const next = [...order];
                  [next[i], next[i + 1]] = [next[i + 1], next[i]];
                  setLayout(next);
                }}
              >
                <ChevronDown size={16} />
              </button>
            </div>
          </div>
        ))}
        <button className="button" onClick={() => setLayout(allWidgets, [])}>
          Reset layout
        </button>
      </Modal>
    </>
  );
}
function Stat({
  label,
  value,
  sub,
  icon,
  progress,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
  progress?: number;
}) {
  return (
    <div className="stat-card">
      <div className="stat-label">
        {label}
        <span>{icon}</span>
      </div>
      <strong className="stat-value">{value}</strong>
      <p>{sub}</p>
      {progress !== undefined && <ProgressBar value={progress} />}
    </div>
  );
}
export function PillarCard({ pillar: p }: { pillar: Pillar }) {
  return (
    <article className="pillar-card">
      <div className="pillar-card-top">
        <PillarIcon color={p.color} icon={p.icon} />
        <span className={`priority priority-${p.priority}`}>
          {p.priority} priority
        </span>
      </div>
      <Link to={`/roadmaps?pillar=${p.id}`} className="pillar-card-title">
        {p.title}
      </Link>
      <div className="pillar-progress-label">
        <span>
          {p.progress.mastered} / {p.progress.total} topics mastered
        </span>
        <strong>{p.progress.percentage}%</strong>
      </div>
      <ProgressBar value={p.progress.percentage} color={p.color} />
      <div className="pillar-card-meta">
        <span>
          <Clock3 size={14} />
          {minutes(p.minutes ?? 0)} focused
        </span>
        <span>{minutes(p.weekly_target)} / week</span>
      </div>
      {p.active_week && (
        <p className="active-week-label">
          Week {p.active_week.number} · {p.active_week.title}
        </p>
      )}
      <div className="pillar-statuses">
        <span>{p.progress.learning} learning</span>
        <span>{p.progress.revision_needed} to revise</span>
        <Link to={`/roadmaps?pillar=${p.id}`}>Continue learning</Link>
      </div>
    </article>
  );
}
