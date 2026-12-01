import { useState } from "react";
import {
  Download,
  Upload,
  ShieldCheck,
  FileJson,
  FileSpreadsheet,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { api, download } from "../lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { PageTitle, Modal } from "../components/ui";
interface RestorePreview {
  version: number;
  counts: Record<string, number>;
  message: string;
}
export default function Backup() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<RestorePreview | null>(null);
  const [prefs, setPrefs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cache = useQueryClient();
  async function select(file: File) {
    setFile(file);
    setError("");
    setBusy(true);
    try {
      const f = new FormData();
      f.append("file", file);
      setPreview(
        await api<RestorePreview>("/exports/restore/preview", "POST", f),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function restore() {
    if (!file) return;
    setBusy(true);
    try {
      const f = new FormData();
      f.append("file", file);
      f.append("restore_preferences", String(prefs));
      const result = await api<{
        created: number;
        skipped: number;
        message: string;
      }>("/exports/restore", "POST", f);
      toast.success(`${result.message}. ${result.created} records created.`);
      setPreview(null);
      await cache.invalidateQueries();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageTitle
        eyebrow="YOUR DATA SHOULD TRAVEL WITH YOU"
        title="Backup & export"
        description="Keep a copy of your work. Move your preparation with confidence."
      />
      <div className="backup-grid">
        <section className="panel backup-card">
          <span className="backup-icon">
            <FileJson size={28} />
          </span>
          <h2>A complete workspace backup</h2>
          <p>
            Roadmaps, learning progress, notes, plans, study history,
            assessments, revisions, and preferences in versioned JSON.
          </p>
          <button
            className="button primary"
            onClick={() =>
              void download("/exports/backup", "pillaros-backup-v1.json")
            }
          >
            <Download size={16} />
            Export workspace
          </button>
          <div className="backup-safe">
            <ShieldCheck size={16} />
            Passwords, tokens, and database secrets are never included.
          </div>
        </section>
        <section className="panel backup-card">
          <span className="backup-icon">
            <FileSpreadsheet size={28} />
          </span>
          <h2>Your study history, simply</h2>
          <p>
            A CSV report of actual focused study minutes by local date. Ready to
            inspect in any spreadsheet application.
          </p>
          <button
            className="button"
            onClick={() =>
              void download("/exports/study.csv", "pillaros-study.csv")
            }
          >
            <Download size={16} />
            Export study CSV
          </button>
        </section>
      </div>
      <section className="panel restore-card">
        <div>
          <h2>Restore a workspace backup</h2>
          <p>
            We’ll validate the file and show you what it contains before
            anything is saved. Existing records are preserved and repeated
            restores are deduplicated.
          </p>
        </div>
        <label className="button">
          <Upload size={16} />
          {busy ? "Validating…" : "Choose backup file"}
          <input
            type="file"
            accept=".json"
            className="sr-only"
            aria-label="Choose backup file"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void select(f);
            }}
          />
        </label>
      </section>
      {error && (
        <div className="error" role="alert">
          <AlertTriangle size={18} />
          {error}
        </div>
      )}
      <Modal
        title="Review your backup"
        open={!!preview}
        onOpenChange={(v) => {
          if (!v) setPreview(null);
        }}
        description="Restoration is atomic. Existing records remain unchanged; new records belong to your current account."
      >
        <p>
          {file?.name} · Backup format v{preview?.version}
        </p>
        <div className="restore-counts">
          {Object.entries(preview?.counts ?? {})
            .filter(([, count]) => count > 0)
            .map(([name, count]) => (
              <div key={name}>
                <span>{name.replaceAll("_", " ")}</span>
                <strong>{count}</strong>
              </div>
            ))}
        </div>
        <div className="notice">
          Active focus intervals restore as closed history, with their sessions
          paused.
        </div>
        <label className="check-label">
          <input
            type="checkbox"
            checked={prefs}
            onChange={(e) => setPrefs(e.target.checked)}
          />
          Also restore profile, theme, targets, and preferences
        </label>
        <button
          className="button primary"
          disabled={busy}
          onClick={() => void restore()}
        >
          {busy ? "Restoring…" : "Confirm restore"}
        </button>
      </Modal>
    </>
  );
}
