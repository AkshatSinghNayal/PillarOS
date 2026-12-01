import { useState } from "react";
import { Layers, Check } from "lucide-react";
import { api } from "../lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { User } from "../lib/types";
export const defaults = [
  ["Job Applications and Interview Preparation", "#94A3B8", "Briefcase"],
  ["Python Programming", "#60A5FA", "Code"],
  ["Backend Engineering", "#818CF8", "Server"],
  ["Database Management and SQL", "#FBBF24", "Database"],
  ["Object-Oriented Programming and Low-Level Design", "#F472B6", "Boxes"],
  ["Operating Systems", "#38BDF8", "Cpu"],
  ["Computer Networks", "#2DD4BF", "Network"],
  ["High-Level System Design", "#FB923C", "Workflow"],
  ["Cloud Computing and DevOps", "#A78BFA", "Cloud"],
  ["Data Structures and Algorithms", "#34D399", "Braces"],
];
export default function Onboarding({ user }: { user: User }) {
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [timezone, setTimezone] = useState(user.timezone);
  const cache = useQueryClient();
  async function finish() {
    setBusy(true);
    try {
      for (const [position, index] of selected.entries()) {
        const p = defaults[index];
        await api("/pillars", "POST", {
          title: p[0],
          color: p[1],
          icon: p[2],
          position,
          is_dsa: index === 9,
        });
      }
      await api("/users/me", "PATCH", {
        display_name: user.display_name,
        timezone,
        theme: user.theme,
        accent: user.accent,
        daily_target: user.daily_target,
        weekly_target: user.weekly_target,
        dsa_budget: user.dsa_budget,
      });
      await api("/preferences", "PUT", {
        ...user.preferences,
        onboarding_complete: true,
      });
      await cache.invalidateQueries();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="onboarding">
      <div className="brand">
        <span className="brand-mark">
          <Layers />
        </span>
        PillarOS
      </div>
      <div className="eyebrow">MAKE IT YOURS</div>
      <h1>What are you building toward?</h1>
      <p>
        Choose your learning pillars. You can add, change, or archive them
        anytime.
      </p>
      <div className="onboard-grid">
        {defaults.map((p, i) => (
          <button
            key={p[0]}
            className={`onboard-option ${selected.includes(i) ? "chosen" : ""}`}
            disabled={busy}
            onClick={() =>
              setSelected((s) =>
                s.includes(i) ? s.filter((n) => n !== i) : [...s, i],
              )
            }
          >
            <Layers size={21} color={p[1]} />
            <span>{p[0]}</span>
            {selected.includes(i) && <Check size={18} />}
          </button>
        ))}
      </div>
      <label>
        Study timezone
        <input
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          list="zones"
        />
        <datalist id="zones">
          <option>Asia/Kolkata</option>
          <option>UTC</option>
          <option>America/New_York</option>
          <option>Europe/London</option>
        </datalist>
      </label>
      <div className="actions">
        <button
          className="button primary"
          disabled={busy}
          onClick={() => void finish()}
        >
          {busy
            ? "Creating workspace…"
            : selected.length
              ? `Continue with ${selected.length} pillars`
              : "Start with an empty workspace"}
        </button>
      </div>
    </div>
  );
}
