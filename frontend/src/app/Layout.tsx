import { useEffect } from "react";
import {
  NavLink,
  Outlet,
  useLocation,
  Link,
  useNavigate,
} from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Layers,
  LayoutDashboard,
  Sun,
  CalendarDays,
  BookOpen,
  ClipboardCheck,
  RotateCcw,
  Library,
  NotebookPen,
  Timer,
  ChartNoAxesCombined,
  Upload,
  Settings,
  Archive,
  LogOut,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  Moon,
  X,
  UserRound,
  ChevronRight,
} from "lucide-react";
import { useUI } from "../stores/ui";
import { api, useApi, useAction } from "../lib/api";
import { useUser } from "./context";
import type {
  Dashboard,
  FocusState,
  Topic,
  Note,
  Resource,
} from "../lib/types";
import { Modal, StatusBadge, useDebounced } from "../components/ui";
import { useState } from "react";
const nav = [
  { to: "/", title: "Overview", icon: LayoutDashboard },
  { to: "/today", title: "Today", icon: Sun },
  { to: "/planner", title: "Planner", icon: CalendarDays },
  { to: "/pillars", title: "Pillars", icon: Layers },
  { to: "/roadmaps", title: "Roadmaps", icon: BookOpen },
  { to: "/assessments", title: "Assessments", icon: ClipboardCheck },
  { to: "/revisions", title: "Revision Queue", icon: RotateCcw },
  { to: "/resources", title: "Resources", icon: Library },
  { to: "/notes", title: "Notes", icon: NotebookPen },
  { to: "/focus", title: "Focus Mode", icon: Timer },
  { to: "/analytics", title: "Analytics", icon: ChartNoAxesCombined },
];
export default function Layout() {
  const user = useUser();
  const ui = useUI();
  const location = useLocation();
  const cache = useQueryClient();
  const action = useAction();
  const stats = useApi<Dashboard>("/dashboard", 30000);
  const focus = useApi<FocusState>("/focus", 15000);
  useEffect(() => {
    ui.setMobile(false);
  }, [location.pathname]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        ui.setSearch(!useUI.getState().searchOpen);
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);
  const activeTitle =
    nav.find((n) =>
      n.to === "/"
        ? location.pathname === "/"
        : location.pathname.startsWith(n.to),
    )?.title ??
    (location.pathname === "/import"
      ? "Import Roadmap"
      : location.pathname === "/backup"
        ? "Backup and Export"
        : "Settings");
  return (
    <div className={`workspace ${ui.collapsed ? "is-collapsed" : ""}`}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {ui.mobileOpen && (
        <button
          className="mobile-backdrop"
          aria-label="Close navigation"
          onClick={() => ui.setMobile(false)}
        />
      )}
      <aside className={`sidebar ${ui.mobileOpen ? "mobile-open" : ""}`}>
        <Link className="brand" to="/">
          <span className="brand-mark">
            <Layers size={21} />
          </span>
          <span className="brand-text">
            PillarOS<span className="brand-version">WORKSPACE</span>
          </span>
        </Link>
        <button className="sidebar-search" onClick={() => ui.setSearch(true)}>
          <Search size={16} />
          <span>Search workspace</span>
          <kbd>⌘ K</kbd>
        </button>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === "/"}
              className={({ isActive }) =>
                `nav-item ${isActive ? "active" : ""}`
              }
              title={n.title}
            >
              <n.icon size={18} />
              <span>{n.title}</span>
              {n.to === "/revisions" && !!stats.data?.due_revisions && (
                <b className="nav-counter">{stats.data.due_revisions}</b>
              )}
              {n.to === "/assessments" && !!stats.data?.pending_assessments && (
                <b className="nav-counter">{stats.data.pending_assessments}</b>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="nav-label system-label">SYSTEM</div>
        <nav>
          <NavLink className="nav-item" to="/import">
            <Upload size={18} />
            <span>Import Roadmap</span>
          </NavLink>
          <NavLink className="nav-item" to="/settings">
            <Settings size={18} />
            <span>Settings</span>
          </NavLink>
          <NavLink className="nav-item" to="/backup">
            <Archive size={18} />
            <span>Backup and Export</span>
          </NavLink>
        </nav>
        <div className="sidebar-footer">
          <Link className="profile-link" to="/profile">
            <span className="avatar">
              {user.display_name[0]?.toUpperCase()}
            </span>
            <span>
              <strong>{user.display_name}</strong>
              <small>Personal workspace</small>
            </span>
          </Link>
          <button
            className="icon-button"
            title="Sign out"
            aria-label="Sign out"
            onClick={async () => {
              await api("/auth/logout", "POST");
              cache.clear();
              window.location.assign("/");
            }}
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>
      <div className="workspace-main">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button desktop-collapse"
              aria-label="Toggle sidebar"
              onClick={ui.toggle}
            >
              {ui.collapsed ? (
                <PanelLeftOpen size={18} />
              ) : (
                <PanelLeftClose size={18} />
              )}
            </button>
            <button
              className="icon-button mobile-menu"
              aria-label="Open navigation"
              onClick={() => ui.setMobile(true)}
            >
              <Menu size={20} />
            </button>
            <span>Workspace</span>
            <ChevronRight size={13} />
            <strong>{activeTitle}</strong>
          </div>
          <div className="actions">
            {focus.data?.active_since && (
              <Link className="live-focus" to="/focus">
                <span className="live-dot" />
                Focus in progress
              </Link>
            )}
            <span className="topbar-tag">Build. Learn. Become.</span>
            <button
              className="icon-button"
              aria-label="Toggle color theme"
              onClick={() =>
                action.mutate({
                  path: "/users/me",
                  method: "PATCH",
                  data: {
                    display_name: user.display_name,
                    timezone: user.timezone,
                    theme:
                      document.documentElement.dataset.theme === "dark"
                        ? "light"
                        : "dark",
                    accent: user.accent,
                    daily_target: user.daily_target,
                    weekly_target: user.weekly_target,
                    dsa_budget: user.dsa_budget,
                  },
                })
              }
            >
              {document.documentElement.dataset.theme === "dark" ? (
                <Sun size={18} />
              ) : (
                <Moon size={18} />
              )}
            </button>
            <Link
              className="icon-button"
              to="/profile"
              aria-label="User profile"
            >
              <UserRound size={18} />
            </Link>
          </div>
        </header>
        <main id="main">
          <Outlet />
        </main>
        <footer className="workspace-footer">
          <span>PillarOS</span>
          <span>Small steps. Strong foundations.</span>
        </footer>
      </div>
      <GlobalSearch />
    </div>
  );
}
function GlobalSearch() {
  const { searchOpen, setSearch } = useUI();
  const [text, setText] = useState("");
  const search = useDebounced(text, 200);
  const topics = useApi<Topic[]>(
    "/topics?limit=8&q=" + encodeURIComponent(search),
  );
  const notes = useApi<Note[]>(
    "/notes?limit=4&q=" + encodeURIComponent(search),
  );
  const resources = useApi<Resource[]>(
    "/resources?limit=4&q=" + encodeURIComponent(search),
  );
  const navigate = useNavigate();
  return (
    <Modal
      title="Search workspace"
      open={searchOpen}
      onOpenChange={setSearch}
      description="Find topics, notes and learning resources."
    >
      <div className="search-input">
        <Search size={18} />
        <input
          aria-label="Search"
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Search your preparation…"
        />
        {text && (
          <button
            className="icon-button"
            onClick={() => setText("")}
            aria-label="Clear search"
          >
            <X size={16} />
          </button>
        )}
      </div>
      <div className="search-results">
        {topics.data?.map((t) => (
          <button
            key={t.id}
            onClick={() => {
              navigate(`/roadmaps/${t.roadmap_id}?topic=${t.id}`);
              setSearch(false);
            }}
          >
            <BookOpen size={17} />
            <span>
              {t.title}
              <small>Topic</small>
            </span>
            <StatusBadge status={t.status} />
          </button>
        ))}
        {notes.data?.map((n) => (
          <button
            key={n.id}
            onClick={() => {
              navigate(`/notes?note=${n.id}`);
              setSearch(false);
            }}
          >
            <NotebookPen size={17} />
            <span>
              {n.title}
              <small>Note</small>
            </span>
          </button>
        ))}
        {resources.data?.map((r) => (
          <a key={r.id} href={r.url} target="_blank" rel="noopener noreferrer">
            <Library size={17} />
            <span>
              {r.title}
              <small>Resource</small>
            </span>
          </a>
        ))}
        {!topics.data?.length &&
          !notes.data?.length &&
          !resources.data?.length && (
            <p className="muted">No matching items. Try another phrase.</p>
          )}
      </div>
    </Modal>
  );
}
