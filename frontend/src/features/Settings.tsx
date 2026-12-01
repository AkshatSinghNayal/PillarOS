import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Settings as SettingsIcon,
  UserRound,
  Palette,
  Clock3,
  Shield,
  Trash2,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { useAction, field, numberField } from "../lib/api";
import { useUser } from "../app/context";
import { PageTitle, Submit, Modal } from "../components/ui";
export default function Settings({ profile = false }: { profile?: boolean }) {
  const user = useUser();
  const action = useAction();
  const cache = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <PageTitle
        eyebrow="YOUR WORKSPACE, YOUR WAY"
        title={profile ? "Your profile" : "Workspace settings"}
        description="Find the rhythm, appearance, and targets that work for you."
      />
      <div className="settings-layout">
        <section className="panel settings-panel">
          <div className="panel-heading">
            <div className="heading-icon">
              <UserRound size={19} />
              <h2>Profile & study preferences</h2>
            </div>
          </div>
          <form
            key={JSON.stringify([
              user.display_name,
              user.theme,
              user.timezone,
              user.accent,
              user.daily_target,
              user.weekly_target,
              user.dsa_budget,
            ])}
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              await action.mutateAsync({
                path: "/users/me",
                method: "PATCH",
                data: {
                  display_name: field(f, "display_name"),
                  timezone: field(f, "timezone"),
                  theme: field(f, "theme"),
                  accent: field(f, "accent"),
                  daily_target: numberField(f, "daily_target"),
                  weekly_target: numberField(f, "weekly_target"),
                  dsa_budget: numberField(f, "dsa_budget"),
                },
              });
              toast.success("Your preferences are saved");
            }}
          >
            <div className="form-row">
              <label>
                Display name
                <input
                  name="display_name"
                  required
                  defaultValue={user.display_name}
                  maxLength={100}
                />
              </label>
              <label>
                Email
                <input value={user.email} disabled readOnly />
              </label>
            </div>
            <label>
              Timezone
              <input
                name="timezone"
                required
                defaultValue={user.timezone}
                list="timezones"
              />
              <datalist id="timezones">
                <option>Asia/Kolkata</option>
                <option>UTC</option>
                <option>Europe/London</option>
                <option>America/New_York</option>
                <option>America/Los_Angeles</option>
                <option>Asia/Singapore</option>
              </datalist>
              <small>
                Your analytics, daily plans, and revision dates use this
                timezone.
              </small>
            </label>
            <div className="settings-divider">
              <Palette size={17} />
              <h3>Appearance</h3>
            </div>
            <div className="form-row">
              <label>
                Theme
                <select name="theme" defaultValue={user.theme}>
                  <option value="dark">Premium dark</option>
                  <option value="light">Clean light</option>
                  <option value="system">Follow system</option>
                </select>
              </label>
              <label>
                Accent color
                <input name="accent" type="color" defaultValue={user.accent} />
              </label>
            </div>
            <div className="settings-divider">
              <Clock3 size={17} />
              <h3>Make time intentionally</h3>
            </div>
            <div className="form-row">
              <label>
                Daily target (min)
                <input
                  name="daily_target"
                  type="number"
                  min={15}
                  max={1440}
                  defaultValue={user.daily_target}
                />
              </label>
              <label>
                Weekly target (min)
                <input
                  name="weekly_target"
                  type="number"
                  min={15}
                  max={10080}
                  defaultValue={user.weekly_target}
                />
              </label>
              <label>
                Daily DSA budget (min)
                <input
                  name="dsa_budget"
                  type="number"
                  min={5}
                  max={480}
                  defaultValue={user.dsa_budget}
                />
              </label>
            </div>
            <div className="form-footer">
              <Submit pending={action.isPending} />
            </div>
          </form>
        </section>
        <section className="panel settings-panel">
          <div className="panel-heading">
            <div className="heading-icon">
              <RotateCcw size={19} />
              <h2>Revision schedule</h2>
            </div>
          </div>
          <p>
            Intervals are calculated from the latest review. Your feedback
            controls how quickly each topic advances.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const intervals = field(
                new FormData(e.currentTarget),
                "intervals",
              )
                .split(",")
                .map((x) => Number(x.trim()));
              await action.mutateAsync({
                path: "/preferences",
                method: "PUT",
                data: { ...user.preferences, revision_intervals: intervals },
              });
              toast.success("Revision intervals updated");
            }}
          >
            <label>
              Intervals in days (comma separated)
              <input
                name="intervals"
                required
                defaultValue={(
                  user.preferences.revision_intervals ?? [1, 3, 7, 15, 30]
                ).join(", ")}
                placeholder="1, 3, 7, 15, 30"
              />
            </label>
            <Submit pending={action.isPending}>Save revision schedule</Submit>
          </form>
        </section>
        <section className="panel settings-panel">
          <div className="panel-heading">
            <div className="heading-icon">
              <SettingsIcon size={19} />
              <h2>Schedule templates</h2>
            </div>
          </div>
          {user.preferences.templates?.length ? (
            user.preferences.templates.map((t) => (
              <div className="widget-setting" key={t.id}>
                <span>
                  {t.title}
                  <small className="muted">
                    {" "}
                    · {t.sessions.length} sessions
                  </small>
                </span>
                <button
                  className="icon-button danger"
                  aria-label={`Remove template ${t.title}`}
                  onClick={() =>
                    action.mutate({
                      path: "/preferences",
                      method: "PUT",
                      data: {
                        ...user.preferences,
                        templates: user.preferences.templates?.filter(
                          (x) => x.id !== t.id,
                        ),
                      },
                    })
                  }
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))
          ) : (
            <p className="muted">
              Save a planned day as a template in Today to reuse your schedule.
            </p>
          )}
        </section>
        <section className="panel settings-panel">
          <div className="panel-heading">
            <div className="heading-icon">
              <Shield size={19} />
              <h2>Account security</h2>
            </div>
          </div>
          <p>Changing your password signs out all other devices.</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = new FormData(form);
              await action.mutateAsync({
                path: "/users/password",
                data: {
                  current_password: field(f, "current_password"),
                  new_password: field(f, "new_password"),
                },
              });
              form.reset();
              toast.success(
                "Password updated; other sessions have been signed out",
              );
            }}
          >
            <label>
              Current password
              <input
                name="current_password"
                type="password"
                required
                autoComplete="current-password"
              />
            </label>
            <label>
              New password
              <input
                name="new_password"
                type="password"
                required
                minLength={10}
                maxLength={128}
                autoComplete="new-password"
              />
            </label>
            <Submit pending={action.isPending}>Change password</Submit>
          </form>
        </section>
        <section className="panel danger-zone">
          <h2>Delete account</h2>
          <p>
            Permanently remove your account and all associated preparation data.
            Export a backup first if you want to keep it.
          </p>
          <button
            className="button destructive"
            onClick={() => setDeleting(true)}
          >
            Delete my account
          </button>
        </section>
      </div>
      <Modal
        title="Permanently delete your account?"
        open={deleting}
        onOpenChange={setDeleting}
        description="This cannot be undone. All curriculum, study history, notes and assessment attempts will be deleted."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            await action.mutateAsync({
              path: "/users/me",
              method: "DELETE",
              data: {
                password: field(f, "password"),
                confirmation: field(f, "confirmation"),
              },
            });
            cache.clear();
            window.location.assign("/");
          }}
        >
          <label>
            Confirm password
            <input
              name="password"
              type="password"
              required
              autoComplete="current-password"
            />
          </label>
          <label>
            Type DELETE MY ACCOUNT
            <input name="confirmation" required pattern="DELETE MY ACCOUNT" />
          </label>
          <button className="button destructive" disabled={action.isPending}>
            Delete everything permanently
          </button>
        </form>
      </Modal>
    </>
  );
}
