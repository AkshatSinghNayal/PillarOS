import { it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Auth from "../src/features/Auth";
it("validates the password before sending registration", async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Auth />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Create an account" }));
  fireEvent.change(screen.getByLabelText("Display name"), {
    target: { value: "Student" },
  });
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "student@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "short" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  expect(
    await screen.findByText("Use at least 10 characters"),
  ).toBeInTheDocument();
});
