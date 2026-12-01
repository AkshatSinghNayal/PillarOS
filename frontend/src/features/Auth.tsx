import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Layers, BookOpen, Clock3, Check } from "lucide-react";
import { api } from "../lib/api";
import type { User } from "../lib/types";
import { Submit } from "../components/ui";
const schema = z.object({
  email: z.email(),
  password: z.string().min(10, "Use at least 10 characters").max(128),
  display_name: z.string().max(100),
});
type Values = z.infer<typeof schema>;
export default function Auth() {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState("");
  const cache = useQueryClient();
  const {
    register: input,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "", display_name: "" },
  });
  return (
    <div className="auth-page">
      <section className="auth-story">
        <div className="brand">
          <span className="brand-mark">
            <Layers size={22} />
          </span>
          PillarOS
        </div>
        <div>
          <div className="eyebrow">YOUR ENGINEERING WORKSPACE</div>
          <h1>
            Build. Learn.
            <br />
            <span>Become.</span>
          </h1>
          <p>Turn everything you want to learn into the work you do today.</p>
          <div className="auth-benefits">
            <span>
              <BookOpen size={18} /> Your roadmaps, thoughtfully organized.
            </span>
            <span>
              <Clock3 size={18} /> A little focus. Meaningful progress.
            </span>
            <span>
              <Check size={18} /> Prepared, one topic at a time.
            </span>
          </div>
        </div>
        <span className="muted">
          Made for the work behind your next chapter.
        </span>
      </section>
      <section className="auth-form">
        <div className="auth-card">
          <span className="eyebrow">BUILD YOUR FOUNDATION</span>
          <h2>{register ? "Create your workspace" : "Welcome back"}</h2>
          <p>
            {register
              ? "A private space for your preparation."
              : "Pick up where you left off."}
          </p>
          <form
            onSubmit={handleSubmit(async (values) => {
              setError("");
              try {
                const user = await api<User>(
                  "/auth/" + (register ? "register" : "login"),
                  "POST",
                  register
                    ? { ...values, timezone: "Asia/Kolkata" }
                    : { email: values.email, password: values.password },
                );
                cache.setQueryData(["me"], user);
                await cache.invalidateQueries();
              } catch (e) {
                setError((e as Error).message);
              }
            })}
          >
            {register && (
              <label>
                Display name
                <input
                  {...input("display_name")}
                  required
                  autoComplete="name"
                  placeholder="How should we call you?"
                />
                {errors.display_name && (
                  <small className="danger">
                    {errors.display_name.message}
                  </small>
                )}
              </label>
            )}
            <label>
              Email address
              <input
                {...input("email")}
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
              />
              {errors.email && (
                <small className="danger">{errors.email.message}</small>
              )}
            </label>
            <label>
              Password
              <input
                {...input("password")}
                type="password"
                autoComplete={register ? "new-password" : "current-password"}
                placeholder="At least 10 characters"
              />
              {errors.password && (
                <small className="danger">{errors.password.message}</small>
              )}
            </label>
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
            <Submit pending={isSubmitting}>
              {register ? "Create account" : "Sign in"}
            </Submit>
          </form>
          <p className="auth-switch">
            {register ? "Already have an account?" : "New to PillarOS?"}{" "}
            <button
              className="text-button"
              onClick={() => {
                setRegister(!register);
                setError("");
              }}
            >
              {register ? "Sign in" : "Create an account"}
            </button>
          </p>
          <div className="auth-footnote">
            Your progress stays yours. No AI subscription required.
          </div>
        </div>
      </section>
    </div>
  );
}
