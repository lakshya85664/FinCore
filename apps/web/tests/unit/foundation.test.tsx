import { describe, expect, it } from "vitest";

import {
  render,
  screen,
} from "@testing-library/react";

import Home from "@/app/page";

describe("FinCore frontend foundation", () => {
  it("renders the application name", () => {
    render(<Home />);

    expect(
      screen.getByText("FinCore", { exact: true })
    ).toBeInTheDocument();
  });

  it("renders the financial platform heading", () => {
    render(<Home />);

    expect(
      screen.getByRole("heading", {
        name: "Financial Intelligence Platform",
      })
    ).toBeInTheDocument();
  });

  it("displays the simulation environment", () => {
    render(<Home />);

    expect(
      screen.getByText("Simulation", { exact: true })
    ).toBeInTheDocument();
  });

  it("displays the frontend readiness indicator", () => {
    render(<Home />);

    expect(
      screen.getByText("Frontend Ready")
    ).toBeInTheDocument();
  });
});