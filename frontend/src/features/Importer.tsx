import { useState } from "react";
import {
  Upload,
  FileJson,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Download,
  FolderOpen,
} from "lucide-react";
import { toast } from "sonner";
import { api, useApi, download } from "../lib/api";
import type { Pillar, ImportSummary, ImportBatch } from "../lib/types";
import { PageTitle } from "../components/ui";
interface Preview {
  summary: ImportSummary;
  document: {
    curricula: {
      pillar: { title: string };
      roadmap: {
        title: string;
        weeks: {
          id: string;
          number: number;
          title: string;
          days: {
            id: string;
            title: string;
            topics: { id: string; title: string; estimated_minutes: number }[];
          }[];
        }[];
      };
    }[];
  };
}
export default function Importer() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState("create");
  const [pillar, setPillar] = useState("");
  const [result, setResult] = useState<ImportSummary | null>(null);
  const pillars = useApi<Pillar[]>("/pillars");
  const history = useApi<ImportBatch[]>("/imports");
  async function choose(file: File) {
    setFile(file);
    setPreview(null);
    setResult(null);
    setError("");
    if (file.size > 2 * 1024 * 1024) {
      setError("Choose a file smaller than 2 MiB.");
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const p = await api<Preview>("/imports/preview", "POST", form);
      setPreview(p);
      setMode(p.summary.conflicts.length ? "merge" : "create");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("mode", mode);
      if (pillar) form.append("pillar_id", pillar);
      const r = await api<ImportSummary>("/imports/confirm", "POST", form);
      setResult(r);
      setPreview(null);
      await history.refetch();
      await pillars.refetch();
      toast.success("Roadmap imported successfully");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageTitle
        eyebrow="YOUR CURRICULUM, CONNECTED"
        title="Import a roadmap"
        description="Bring the plan you already have. Spend your time learning, not entering data."
      />
      <div className="import-layout">
        <div className="import-main">
          <label
            className={`upload-zone ${busy ? "busy" : ""}`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f && !busy) void choose(f);
            }}
          >
            <span className="upload-icon">
              <Upload size={28} />
            </span>
            <h2>
              {busy
                ? "Validating your roadmap…"
                : file
                  ? file.name
                  : "Drop your roadmap here"}
            </h2>
            <p>or choose a file from your computer</p>
            <span className="format-badges">
              <span>JSON</span>
              <span>CSV</span>
              <span>Markdown</span>
              <small>Up to 2 MiB</small>
            </span>
            <input
              aria-label="Upload roadmap file"
              type="file"
              accept=".json,.csv,.md,.markdown"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void choose(f);
              }}
            />
          </label>
          {error && (
            <div className="error" role="alert">
              <AlertTriangle size={18} />
              <pre>{error}</pre>
            </div>
          )}
          {result && (
            <div className="success-panel">
              <CheckCircle2 size={26} />
              <div>
                <h2>Your roadmap is ready</h2>
                <p>
                  {result.created_topics} topics created ·{" "}
                  {result.updated_topics} updated · {result.skipped_roadmaps}{" "}
                  roadmaps skipped
                </p>
                <a className="button primary" href="/roadmaps">
                  Open roadmaps
                </a>
              </div>
            </div>
          )}
          {preview && (
            <section className="panel import-preview">
              <div className="panel-heading">
                <div>
                  <h2>Review your import</h2>
                  <p>Nothing has been saved yet.</p>
                </div>
                <span className="badge">Schema v1</span>
              </div>
              <div className="import-counts">
                {(
                  ["pillars", "weeks", "days", "topics", "questions"] as const
                ).map((k) => (
                  <div key={k}>
                    <strong>{preview.summary[k]}</strong>
                    <span>{k}</span>
                  </div>
                ))}
              </div>
              {!!preview.summary.conflicts.length && (
                <div className="notice">
                  <AlertTriangle size={17} />
                  <span>
                    {preview.summary.conflicts.length} roadmap IDs already
                    exist. Select how to handle them. Your learning progress and
                    notes are preserved.
                  </span>
                </div>
              )}
              <div className="form-row">
                <label>
                  Import mode
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                  >
                    <option value="create">Create new roadmaps</option>
                    <option value="merge">Merge — add missing content</option>
                    <option value="update">Update matching content</option>
                    <option value="skip">Skip existing roadmaps</option>
                  </select>
                </label>
                {preview.document.curricula.length === 1 && (
                  <label>
                    Destination pillar
                    <select
                      value={pillar}
                      onChange={(e) => setPillar(e.target.value)}
                    >
                      <option value="">Use the pillar in the file</option>
                      {pillars.data
                        ?.filter((p) => !p.archived)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </div>
              <div className="preview-tree">
                {preview.document.curricula.map((c, i) => (
                  <div key={i}>
                    <h3>
                      <FolderOpen size={17} />
                      {c.pillar.title} / {c.roadmap.title}
                    </h3>
                    {c.roadmap.weeks.map((w) => (
                      <details key={w.id}>
                        <summary>
                          Week {w.number} · {w.title}{" "}
                          <small>
                            ({w.days.reduce((n, d) => n + d.topics.length, 0)}{" "}
                            topics)
                          </small>
                        </summary>
                        {w.days.map((d) => (
                          <div key={d.id} className="preview-day">
                            <strong>{d.title}</strong>
                            {d.topics.map((t) => (
                              <span key={t.id}>
                                {t.title}
                                <small>
                                  {t.estimated_minutes}m · {t.id}
                                </small>
                              </span>
                            ))}
                          </div>
                        ))}
                      </details>
                    ))}
                  </div>
                ))}
              </div>
              <button
                className="button primary"
                disabled={
                  busy ||
                  (mode === "create" && !!preview.summary.conflicts.length)
                }
                onClick={() => void confirm()}
              >
                <Upload size={16} />
                Confirm import
              </button>
            </section>
          )}
          <section className="panel">
            <div className="panel-heading">
              <h2>Import history</h2>
            </div>
            {history.data?.length ? (
              <div className="import-history">
                {history.data.map((b) => (
                  <div key={b.id}>
                    <FileText size={18} />
                    <span>
                      <strong>{b.filename}</strong>
                      <small>
                        {new Date(b.created_at).toLocaleString()} · {b.mode}
                      </small>
                    </span>
                    <span>{b.summary.topics} topics</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="panel-empty-text">
                Your imports will be recorded here.
              </p>
            )}
          </section>
        </div>
        <aside className="import-guide panel">
          <h2>A good file goes a long way</h2>
          <p>
            Use a structured curriculum with stable IDs. Download a sample to
            see exactly what works.
          </p>
          <div className="sample-list">
            {[
              ["roadmap.json", "Canonical JSON", FileJson],
              ["roadmap.csv", "Topic CSV", FileText],
              ["assessment.csv", "Assessment CSV", FileText],
              ["roadmap.md", "Structured Markdown", FileText],
            ].map(([name, label, Icon]) => {
              const I = Icon as typeof FileText;
              return (
                <button
                  key={String(name)}
                  onClick={() =>
                    void download("/imports/examples/" + name, String(name))
                  }
                >
                  <I size={18} />
                  <span>{String(label)}</span>
                  <Download size={15} />
                </button>
              );
            })}
          </div>
          <h3>How updates work</h3>
          <p>
            Stable topic IDs connect your new content to existing progress.
            Updates retain personal remarks, revision schedules, and assessment
            history.
          </p>
          <h3>Markdown structure</h3>
          <pre>
            # Pillar name{"\n"}## Week 1 — Title{"\n"}### Day 1 — Title{"\n"}- [
            ] Topic title{"\n"}#### Resources{"\n"}- [Title](https://…){"\n"}
            #### Assessment{"\n"}1. Interview question
          </pre>
          <small>
            PDF and arbitrary document parsing are outside the supported import
            grammar.
          </small>
        </aside>
      </div>
    </>
  );
}
