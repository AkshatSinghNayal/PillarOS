import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { Markdown, MarkdownEditor } from "../src/components/ui";
import { useState } from "react";
describe("safe Markdown", () => {
  it("disables embedded executable HTML", () => {
    const { container } = render(
      <Markdown>
        {
          "<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n## Safe heading"
        }
      </Markdown>,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Safe heading" }),
    ).toBeInTheDocument();
  });
  it("rejects JavaScript link schemes and protects external windows", () => {
    render(
      <Markdown>
        {"[Unsafe](javascript:alert%281%29)\n\n[Docs](https://example.com)"}
      </Markdown>,
    );
    const unsafe = screen.getByText("Unsafe");
    expect(unsafe.getAttribute("href") ?? "").not.toMatch(/^javascript:/);
    expect(screen.getByRole("link", { name: "Docs" })).toHaveAttribute(
      "rel",
      "noopener noreferrer",
    );
  });
  it("renders GFM tables and checkboxes", () => {
    const { container } = render(
      <Markdown>
        {
          "| Subject | Status |\n| --- | --- |\n| OS | Learning |\n\n- [x] Read processes"
        }
      </Markdown>,
    );
    expect(container.querySelector("table")).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).toBeChecked();
  });
  it("supports edit, split and preview without losing text", () => {
    function Editor() {
      const [text, setText] = useState("## Notes");
      return <MarkdownEditor value={text} onChange={setText} />;
    }
    render(<Editor />);
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "## My explanation" },
    });
    fireEvent.click(screen.getByRole("button", { name: "split", exact: true }));
    expect(
      screen.getByRole("heading", { name: "My explanation" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("## My explanation");
    fireEvent.click(
      screen.getByRole("button", { name: "preview", exact: true }),
    );
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "edit", exact: true }));
    expect(screen.getByRole("textbox")).toHaveValue("## My explanation");
  });
});
