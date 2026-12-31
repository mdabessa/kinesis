import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("App bootstrap", () => {
  it("renders Kinesis header and healthy API status", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "ok",
          app: "Kinesis",
          version: "0.1.0",
          database: "ok",
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );

    render(<App />);

    expect(screen.getByRole("heading", { name: "Kinesis" })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText("v0.1.0")).toBeInTheDocument();
    });
    expect(screen.getAllByText("ok")).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Refresh Status" }),
    ).toHaveClass("min-h-12");
  });

  it("renders offline state and retries when health endpoint fails", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "ok",
            app: "Kinesis",
            version: "0.1.0",
            database: "ok",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      );

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Network down");
    });
    expect(screen.getByText("offline")).toBeInTheDocument();

    const retryBtn = screen.getByRole("button", { name: "Retry Connection" });
    expect(retryBtn).toHaveClass("min-h-12");
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText("v0.1.0")).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
