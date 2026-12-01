import { UserContext } from "../app/context";
import { readableAccent } from "../lib/colors";
import { type ReactNode, useContext, useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  X,
  Layers,
  Inbox,
  LoaderCircle,
  Code,
  Server,
  Database,
  Boxes,
  Cpu,
  Network,
  Workflow,
  Cloud,
  Braces,
  Briefcase,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Link } from "react-router-dom";
export function Modal({
  title,
  description,
  open,
  onOpenChange,
  children,
  wide = false,
}: {
  title: string;
  description?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content className={`modal ${wide ? "modal-wide" : ""}`}>
          <div className="modal-heading">
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              <Dialog.Description>
                {description ?? "Changes are saved to your private workspace."}
              </Dialog.Description>
            </div>
            <Dialog.Close className="icon-button" aria-label="Close dialog">
              <X size={18} />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function PageTitle({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="actions">{actions}</div>
    </div>
  );
}
export function Empty({
  title,
  description,
  action,
  to,
}: {
  title: string;
  description: string;
  action?: string;
  to?: string;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Inbox size={26} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action && to && (
        <Link className="button primary" to={to}>
          {action}
        </Link>
      )}
    </div>
  );
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <LoaderCircle size={22} className="spin" />
      <span>Loading your workspace…</span>
      <div className="skeleton" />
      <div className="skeleton" />
    </div>
  );
}
export function ErrorState({ error }: { error: Error }) {
  return (
    <div className="error" role="alert">
      {error.message}
      <button onClick={() => window.location.reload()}>Reload workspace</button>
    </div>
  );
}
export function ProgressBar({
  value,
  color,
}: {
  value: number;
  color?: string;
}) {
  return (
    <div
      className="progress-track"
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div style={{ width: `${Math.min(100, value)}%`, background: color }} />
    </div>
  );
}
export function PillarIcon({
  color,
  icon,
  size = 20,
}: {
  color: string;
  icon?: string;
  size?: number;
}) {
  const icons = {
    Layers,
    Code,
    Server,
    Database,
    Boxes,
    Cpu,
    Network,
    Workflow,
    Cloud,
    Braces,
    Briefcase,
  };
  const Icon = icons[icon as keyof typeof icons] ?? Layers;
  const user = useContext(UserContext);
  const dark =
    user?.theme === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : user?.theme !== "light";
  return (
    <span
      className="pillar-icon"
      style={{ color: readableAccent(color, dark), background: `${color}14` }}
    >
      {icon && /[^\x00-\x7F]/.test(icon) ? (
        <span>{icon}</span>
      ) : (
        <Icon size={size} />
      )}
    </span>
  );
}
export const statusLabels: Record<string, string> = {
  NOT_STARTED: "Not started",
  LEARNING: "Learning",
  REVISION_NEEDED: "Needs revision",
  MASTERED: "Mastered",
  PLANNED: "Planned",
  IN_PROGRESS: "In progress",
  PAUSED: "Paused",
  COMPLETED: "Completed",
  SKIPPED: "Skipped",
  RESCHEDULED: "Rescheduled",
};
export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`badge status-${status.toLowerCase()}`}>
      {statusLabels[status] ?? status}
    </span>
  );
}
export function Markdown({ children }: { children: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
export function MarkdownEditor({
  value,
  onChange,
  label = "Personal remarks",
  rows = 8,
  saveStatus,
  onSave,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  rows?: number;
  saveStatus?: string;
  onSave?: () => void;
}) {
  const [mode, setMode] = useState<"edit" | "preview" | "split">("edit");
  return (
    <div className="markdown-editor">
      <div className="editor-toolbar">
        <span>{label}</span>
        <div className="segmented">
          {(["edit", "split", "preview"] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={mode === m ? "selected" : ""}
              onClick={() => setMode(m)}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className={mode === "split" ? "editor-split" : ""}>
        {mode !== "preview" && (
          <textarea
            aria-label={label}
            rows={rows}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Write in Markdown…"
          />
        )}
        {mode !== "edit" && (
          <Markdown>{value || "_Your preview appears here._"}</Markdown>
        )}
      </div>
      <div className="editor-footer">
        <span>Markdown supported · HTML disabled</span>
        <span role="status">
          {saveStatus}
          {onSave && (
            <button
              type="button"
              className="text-button autosave-button"
              onClick={onSave}
            >
              Save now
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
export function useDebounced<T>(value: T, delay = 700) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}
export function Submit({
  pending,
  children = "Save changes",
}: {
  pending: boolean;
  children?: ReactNode;
}) {
  return (
    <button type="submit" className="button primary" disabled={pending}>
      {pending && <LoaderCircle size={16} className="spin" />}
      {children}
    </button>
  );
}
