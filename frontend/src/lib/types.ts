export type Status =
  "NOT_STARTED" | "LEARNING" | "REVISION_NEEDED" | "MASTERED";
export type Priority = "low" | "medium" | "high";
export interface Progress {
  total: number;
  mastered: number;
  learning: number;
  revision_needed: number;
  not_started: number;
  percentage: number;
}
export interface Preferences {
  dashboard_order?: string[];
  hidden_widgets?: string[];
  revision_intervals?: number[];
  templates?: Template[];
  onboarding_complete?: boolean;
}
export interface User {
  id: string;
  email: string;
  display_name: string;
  timezone: string;
  theme: "dark" | "light" | "system";
  accent: string;
  daily_target: number;
  weekly_target: number;
  dsa_budget: number;
  preferences: Preferences;
}
export interface Pillar {
  id: string;
  title: string;
  color: string;
  icon: string;
  priority: Priority;
  weekly_target: number;
  position: number;
  archived: boolean;
  is_dsa: boolean;
  remarks: string;
  progress: Progress;
  minutes?: number;
  active_week?: {
    id: string;
    number: number;
    title: string;
    roadmap_id: string;
  } | null;
}
export interface Roadmap {
  id: string;
  pillar_id: string;
  external_id: string;
  title: string;
  description: string;
  estimated_minutes: number;
  objectives: string[];
  prerequisites: string[];
  source: string;
  progress: Progress;
  weeks?: Week[];
}
export interface Week {
  id: string;
  number: number;
  title: string;
  progress: Progress;
  days: Day[];
}
export interface Day {
  id: string;
  number: number;
  title: string;
  progress: Progress;
  topics: Topic[];
}
export interface Topic {
  id: string;
  day_id: string;
  roadmap_id: string;
  title: string;
  description: string;
  estimated_minutes: number;
  priority: Priority;
  difficulty: Priority;
  exercise: string;
  remarks: string;
  status: Status;
  bookmarked: boolean;
  archived: boolean;
  resources?: Resource[];
}
export interface Resource {
  id: string;
  pillar_id: string;
  topic_id: string | null;
  title: string;
  url: string;
  type: string;
  estimated_minutes: number;
  remarks: string;
  bookmarked: boolean;
  completed: boolean;
}
export interface StudySession {
  id: string;
  pillar_id: string;
  roadmap_id: string | null;
  topic_ids: string[];
  title: string;
  date: string;
  start_time: string;
  planned_minutes: number;
  actual_seconds: number;
  priority: Priority;
  remarks: string;
  status:
    | "PLANNED"
    | "IN_PROGRESS"
    | "PAUSED"
    | "COMPLETED"
    | "SKIPPED"
    | "RESCHEDULED";
  position: number;
  budget_override: boolean;
  warnings?: string[];
}
export type SessionDraft = Omit<
  StudySession,
  "id" | "actual_seconds" | "status" | "budget_override"
>;
export interface Template {
  id: string;
  title: string;
  sessions: SessionDraft[];
}
export interface FocusState {
  session: StudySession | null;
  active_since: string | null;
  server_now: string;
  dsa: { budget: number; consumed: number; remaining: number };
}
export interface Note {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  updated_at: string;
  target_type: string | null;
  target_id: string | null;
}
export interface Revision {
  id: string;
  topic_id: string | null;
  question_id: string | null;
  title: string;
  stage: number;
  next_due: string;
  review_count: number;
  difficulty: string;
  remarks: string;
  active: boolean;
  days_until: number;
}
export interface RevisionEvent {
  id: string;
  feedback: string;
  stage: number;
  next_due: string;
  created_at: string;
}
export interface Assessment {
  id: string;
  title: string;
  objectives: string;
  passing_percentage: number;
  question_count: number;
  practical_count: number;
  attempts: Attempt[];
}
export interface Answer {
  id: string;
  question_id: string | null;
  prompt: string;
  max_marks: number;
  body: string;
  rating: 0 | 1 | 2;
  bookmarked: boolean;
  skipped: boolean;
  remarks: string;
}
export interface Practical {
  id: string;
  title: string;
  description: string;
  acceptance_criteria: string[];
  rubric: Record<string, unknown>[];
  max_marks: number;
  earned_marks: number;
  repository_url: string;
  notes: string;
  completed: boolean;
}
export interface Score {
  total: number;
  attempted: number;
  correct: number;
  partial: number;
  incorrect: number;
  earned: number;
  maximum: number;
  percentage: number;
  passed: boolean;
  practical_earned: number;
  practical_maximum: number;
}
export interface Attempt {
  id: string;
  assessment_id: string;
  status: "ANSWERING" | "EVALUATING" | "SUBMITTED";
  started_at: string;
  submitted_at: string | null;
  passing_percentage: number;
  remarks: string;
  answers: Answer[];
  practicals: Practical[];
  summary: Score;
}
export interface Dashboard {
  today: string;
  start: string;
  end: string;
  progress: Progress;
  today_minutes: number;
  total_minutes: number;
  lifetime_minutes: number;
  weekly_minutes: number;
  daily_target: number;
  weekly_target: number;
  due_revisions: number;
  overdue_revisions: number;
  pending_assessments: number;
  planned_minutes: number;
  completed_sessions: number;
  session_count: number;
  daily: { date: string; actual: number; planned: number }[];
  pillars: Pillar[];
  scores: (Score & { id: string; date: string })[];
  revision_workload: { date: string; count: number }[];
  revision_success_rate: number | null;
}
export interface ImportSummary {
  pillars: number;
  roadmaps: number;
  weeks: number;
  days: number;
  topics: number;
  questions: number;
  practical_tasks: number;
  conflicts: { roadmap: string; title: string; existing_id: string }[];
  created_topics?: number;
  updated_topics?: number;
  skipped_roadmaps?: number;
}
export interface ImportBatch {
  id: string;
  filename: string;
  mode: string;
  summary: ImportSummary;
  created_at: string;
}
