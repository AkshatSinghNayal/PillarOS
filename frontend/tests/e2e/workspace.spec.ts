import { test, expect } from "@playwright/test";
import path from "node:path";
const email = `browser-${Date.now()}@example.com`;
const password = "browser-test-password-123";
test("complete preparation workflow persists across reload and login", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Display name").fill("Browser Tester");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "What are you building toward?" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Start with an empty workspace" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Welcome back, Browser." }),
  ).toBeVisible();
  await expect(page.getByText("A strong foundation starts here")).toBeVisible();
  await page.getByRole("link", { name: "Import Roadmap", exact: true }).click();
  await page
    .getByLabel("Upload roadmap file")
    .setInputFiles(path.resolve("../examples/roadmap.json"));
  await expect(
    page.getByRole("heading", { name: "Review your import" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirm import" }).click();
  await expect(
    page.getByRole("heading", { name: "Your roadmap is ready" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Roadmaps", exact: true }).click();
  await page
    .getByRole("link", { name: /Operating Systems Master Roadmap/ })
    .click();
  await page.getByRole("button", { name: /Process lifecycle/ }).click();
  await page.getByLabel("Topic learning status").selectOption("LEARNING");
  await page
    .getByLabel("Personal remarks", { exact: true })
    .fill(
      "## My understanding\n\nA process has its own virtual address space.",
    );
  await expect(
    page.getByRole("status").filter({ hasText: "Saved" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add to revision", exact: true })
    .click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await page.getByRole("button", { name: "Add session", exact: true }).click();
  await page.getByLabel("Session title").fill("Understand process lifecycle");
  await page
    .getByRole("combobox", { name: "Pillar", exact: true })
    .selectOption({ label: "Operating Systems" });
  await page
    .getByRole("combobox", { name: "Roadmap (optional)", exact: true })
    .selectOption({ label: "Operating Systems Master Roadmap" });
  await page.getByRole("checkbox", { name: /Process lifecycle/ }).check();
  await page.getByRole("button", { name: "Schedule session" }).click();
  await expect(
    page.getByRole("heading", { name: "Understand process lifecycle" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Make room for deep work." }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Pause session", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Pause session", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Pause session", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Resume focus" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page
    .getByLabel("What should happen to linked topics?")
    .selectOption("MASTERED");
  await page
    .getByRole("button", { name: "Complete session", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Choose what gets your attention" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: /Assessments/ })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Start assessment", exact: true })
    .click();
  await page
    .getByLabel("Your written answer")
    .fill("A program is static code; a process is a running instance.");
  await page
    .getByRole("button", { name: "Finish answering", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "How well did you explain it?" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Correct (2)", exact: true }).click();
  await page
    .getByRole("button", { name: "Submit assessment", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirm submission", exact: true })
    .click();
  await expect(page.getByText("33.33%", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await page.getByLabel("Note title").fill("My process explanation");
  await page
    .getByLabel("Note content")
    .fill(
      "## What I learned\n\n- A process owns its state.\n- [x] Recall independently",
    );
  await page.getByRole("button", { name: "Save now" }).click();
  await page.reload();
  await page.getByRole("button", { name: /My process explanation/ }).click();
  await expect(page.getByLabel("Note content")).toHaveValue(
    /A process owns its state/,
  );
  await page
    .getByRole("link", { name: "Backup and Export", exact: true })
    .click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export workspace" }).click();
  expect((await download).suggestedFilename()).toBe("pillaros-backup-v1.json");
  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await expect(page.getByText("50%", { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: "test-results/workspace-desktop.png" });
  await page.screenshot({
    path: "test-results/workspace-dark.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Toggle color theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.screenshot({
    path: "test-results/workspace-light.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("button", { name: "Open navigation" }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.screenshot({
    path: "test-results/workspace-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome back", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome back, Browser." }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("planner, resources, revision, preferences and backup restore work together", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const registered = await page.request.post("/api/v1/auth/register", {
    data: {
      email: `tools-${Date.now()}@example.com`,
      password,
      display_name: "Workflow Tester",
    },
  });
  expect(registered.status()).toBe(201);
  const csrf = (await page.context().cookies()).find(
    (c) => c.name === "csrf",
  )!.value;
  const headers = { "X-CSRF-Token": csrf };
  expect(
    (
      await page.request.put("/api/v1/preferences", {
        headers,
        data: { onboarding_complete: true },
      })
    ).ok(),
  ).toBeTruthy();
  const fs = await import("node:fs/promises");
  const content = await fs.readFile(path.resolve("../examples/roadmap.json"));
  const imported = await page.request.post("/api/v1/imports/confirm", {
    headers,
    multipart: {
      file: {
        name: "roadmap.json",
        mimeType: "application/json",
        buffer: content,
      },
      mode: "create",
    },
  });
  expect(imported.ok()).toBeTruthy();
  const maps = await (await page.request.get("/api/v1/roadmaps")).json();
  const tree = await (
    await page.request.get("/api/v1/roadmaps/" + maps[0].id)
  ).json();
  const topic = tree.weeks[0].days[0].topics[0];
  const today = (await (await page.request.get("/api/v1/dashboard")).json())
    .today;
  const draft = {
    pillar_id: maps[0].pillar_id,
    roadmap_id: maps[0].id,
    topic_ids: [topic.id],
    title: "First focus block",
    date: today,
    start_time: "09:00",
    planned_minutes: 45,
  };
  expect(
    (
      await page.request.post("/api/v1/sessions/batch", {
        headers,
        data: {
          sessions: [
            draft,
            {
              ...draft,
              title: "Second focus block",
              start_time: "10:00",
              topic_ids: [],
            },
          ],
        },
      })
    ).ok(),
  ).toBeTruthy();
  await page.goto("/planner");
  await expect(
    page.getByRole("button", { name: /09:00.*First focus block/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /09:00.*First focus block/ }).click();
  await page.getByLabel("Session title").fill("Edited focus block");
  await page.getByRole("button", { name: "Save session", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /09:00.*Edited focus block/ }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Today", exact: true }).click();
  await page
    .getByRole("button", { name: "Save this day as a template" })
    .click();
  await page.getByLabel("Template name").fill("Balanced morning");
  await page
    .getByRole("button", { name: "Save template", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: /Balanced morning/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Reorder Edited focus block", exact: true })
    .focus();
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", {
      name: "Reorder Edited focus block",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowDown");
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Moving Edited focus block to Second focus block" }),
  ).toBeVisible();
  const reordered = page.waitForResponse(
    (r) =>
      r.url().includes("/sessions/reorder") && r.request().method() === "POST",
  );
  await page.keyboard.press("Space");
  expect((await reordered).ok()).toBeTruthy();
  await page
    .getByLabel("What worked? What needs another look?")
    .fill("## Reflect\n\nRemember the process state diagram.");
  await page.getByRole("link", { name: "Resources", exact: true }).click();
  await page
    .getByRole("button", { name: "Mark complete", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Completed", exact: true }),
  ).toBeVisible();
  const plan = await page.request.get("/api/v1/plans/" + today);
  expect((await plan.json()).remarks).toContain("process state diagram");
  await page.request.post("/api/v1/revisions", {
    headers,
    data: { topic_id: topic.id },
  });
  await page.getByRole("link", { name: "Revision Queue", exact: true }).click();
  await page.getByRole("button", { name: "Upcoming", exact: true }).click();
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: /Good Advance one/ }).click();
  const revision = (
    await (await page.request.get("/api/v1/revisions")).json()
  )[0];
  expect(revision.stage).toBe(1);
  await page.getByRole("link", { name: "Overview", exact: true }).click();
  await page.getByRole("button", { name: "Customize", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "Study activity", exact: true })
    .uncheck();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(
    page.getByRole("heading", { name: "Consistency builds confidence" }),
  ).not.toBeVisible();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByLabel("Daily target (min)", { exact: true }).fill("180");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  expect(
    (await (await page.request.get("/api/v1/users/me")).json()).daily_target,
  ).toBe(180);
  const backup = await (
    await page.request.get("/api/v1/exports/backup")
  ).body();
  await page
    .getByRole("link", { name: "Backup and Export", exact: true })
    .click();
  await page.getByLabel("Choose backup file").setInputFiles({
    name: "workspace.json",
    mimeType: "application/json",
    buffer: backup,
  });
  await expect(
    page.getByRole("heading", { name: "Review your backup" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Confirm restore", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Review your backup" }),
  ).not.toBeVisible();
  await page.getByRole("link", { name: "Analytics", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Your progress, in perspective" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
