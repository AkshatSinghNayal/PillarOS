import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { useAutosave } from "../src/hooks/useAutosave";
const request = vi.hoisted(() => vi.fn());
vi.mock("../src/lib/api", () => ({ api: request }));
function Editor() {
  const [body, setBody] = useState("");
  const { status, flush } = useAutosave({
    path: "/notes/one",
    method: "PUT",
    value: { body },
  });
  return (
    <>
      <input
        aria-label="Draft"
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      <span role="status">{status}</span>
      <button onClick={() => void flush()}>Save now</button>
    </>
  );
}
beforeEach(() => {
  vi.useFakeTimers();
  request.mockReset();
  request.mockResolvedValue({});
});
afterEach(() => vi.useRealTimers());
describe("autosave preserves edits", () => {
  it("flushes the most recent keystroke when navigating away before debounce", async () => {
    const view = render(<Editor />);
    fireEvent.change(screen.getByLabelText("Draft"), {
      target: { value: "Last keystroke" },
    });
    view.unmount();
    await act(async () => {});
    expect(request).toHaveBeenCalledWith("/notes/one", "PUT", {
      body: "Last keystroke",
    });
  });
  it("serializes an edit made while an older request is in flight", async () => {
    let release: () => void = () => {};
    request.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    render(<Editor />);
    fireEvent.change(screen.getByLabelText("Draft"), {
      target: { value: "First" },
    });
    await act(async () => {
      vi.advanceTimersByTime(700);
    });
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText("Draft"), {
      target: { value: "Newest" },
    });
    await act(async () => {
      release();
      await Promise.resolve();
    });
    expect(request).toHaveBeenLastCalledWith("/notes/one", "PUT", {
      body: "Newest",
    });
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
  });
  it("shows failed saves and allows explicit retry", async () => {
    request.mockRejectedValueOnce(new Error("Offline"));
    render(<Editor />);
    fireEvent.change(screen.getByLabelText("Draft"), {
      target: { value: "Keep this" },
    });
    await act(async () => {
      vi.advanceTimersByTime(700);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Save failed");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save now" }));
    });
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
  });
});
