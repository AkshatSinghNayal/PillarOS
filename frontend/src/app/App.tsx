import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { api, ApiError } from "../lib/api";
import { readableAccent, accentForeground } from "../lib/colors";
import type { User } from "../lib/types";
import { Loading, ErrorState } from "../components/ui";
import { UserContext } from "./context";
import Layout from "./Layout";
import Auth from "../features/Auth";
import Onboarding from "../features/Onboarding";
const Dashboard = lazy(() => import("../features/Dashboard"));
const Pillars = lazy(() => import("../features/Pillars"));
const Roadmaps = lazy(() => import("../features/Roadmaps"));
const RoadmapDetail = lazy(() =>
  import("../features/Roadmaps").then((m) => ({ default: m.RoadmapDetail })),
);
const Importer = lazy(() => import("../features/Importer"));
const Planner = lazy(() => import("../features/Planner"));
const Focus = lazy(() => import("../features/Focus"));
const Assessments = lazy(() => import("../features/Assessments"));
const Attempt = lazy(() =>
  import("../features/Assessments").then((m) => ({ default: m.AttemptPage })),
);
const Revisions = lazy(() => import("../features/Revisions"));
const Notes = lazy(() => import("../features/Notes"));
const Resources = lazy(() => import("../features/Resources"));
const Settings = lazy(() => import("../features/Settings"));
const Backup = lazy(() => import("../features/Backup"));
export default function App() {
  const [resolvedTheme, setResolvedTheme] = useState<"dark" | "light">("dark");
  const query = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api<User>("/users/me");
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    retry: false,
    refetchOnWindowFocus: true,
  });
  const user = query.data;
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme =
        user?.theme === "system"
          ? media.matches
            ? "dark"
            : "light"
          : (user?.theme ?? "dark");
      const dark = document.documentElement.dataset.theme === "dark";
      setResolvedTheme(dark ? "dark" : "light");
      const accent = readableAccent(
        user?.accent ?? (dark ? "#818CF8" : "#4F46E5"),
        dark,
      );
      document.documentElement.style.setProperty("--accent", accent);
      document.documentElement.style.setProperty(
        "--accent-foreground",
        accentForeground(accent),
      );
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [user?.theme, user?.accent]);
  return (
    <>
      <BrowserRouter>
        {query.isLoading ? (
          <Loading />
        ) : query.error ? (
          <div className="app-error">
            <h1>PillarOS</h1>
            <ErrorState error={query.error} />
            <p>Start the backend and apply migrations, then reload.</p>
          </div>
        ) : !user ? (
          <Auth />
        ) : !user.preferences.onboarding_complete ? (
          <Onboarding user={user} />
        ) : (
          <UserContext.Provider value={user}>
            <Suspense fallback={<Loading />}>
              <Routes>
                <Route element={<Layout />}>
                  <Route index element={<Dashboard />} />
                  <Route path="today" element={<Planner key="today" today />} />
                  <Route path="planner" element={<Planner key="planner" />} />
                  <Route path="pillars" element={<Pillars />} />
                  <Route path="roadmaps" element={<Roadmaps />} />
                  <Route path="roadmaps/:id" element={<RoadmapDetail />} />
                  <Route path="import" element={<Importer />} />
                  <Route path="focus" element={<Focus />} />
                  <Route path="assessments" element={<Assessments />} />
                  <Route path="assessments/attempt/:id" element={<Attempt />} />
                  <Route path="revisions" element={<Revisions />} />
                  <Route path="notes" element={<Notes />} />
                  <Route path="resources" element={<Resources />} />
                  <Route path="analytics" element={<Dashboard analytics />} />
                  <Route path="settings" element={<Settings />} />
                  <Route path="profile" element={<Settings profile />} />
                  <Route path="backup" element={<Backup />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
              </Routes>
            </Suspense>
          </UserContext.Provider>
        )}
      </BrowserRouter>
      <Toaster
        theme={resolvedTheme}
        position="bottom-right"
        closeButton
        richColors
      />
    </>
  );
}
