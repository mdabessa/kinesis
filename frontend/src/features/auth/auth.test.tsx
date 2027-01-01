import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import type { UserProfileRead } from "../../api/client";
import { createMemoryOfflineStore } from "../../storage/offlineDb";
import { DataManagementView } from "../data/DataManagementView";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const ALICE_PROFILE: UserProfileRead = {
  id: 7,
  email: "alice@example.com",
  display_name: "Alice",
  auth_mode: "cloudflare_access",
  multi_user: true,
  created_at: "2026-12-31T00:00:00Z",
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Multi-user auth UI", () => {
  it("renders Account card in DataManagementView and saves updated display name", async () => {
    const onUserUpdated = vi.fn();
    let patchBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (input instanceof Request && input.method === "PATCH") {
        patchBody = (await input.json()) as Record<string, unknown>;
        return jsonResponse({ ...ALICE_PROFILE, display_name: "Alice Calisthenics" });
      }
      return jsonResponse({}, 404);
    });

    render(
      <DataManagementView
        exercises={[]}
        currentUser={ALICE_PROFILE}
        onUserUpdated={onUserUpdated}
        onBack={vi.fn()}
        onDataMutated={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByText("alice@example.com")).toBeInTheDocument();
    expect(screen.getByText("Cloudflare Access")).toBeInTheDocument();

    const input = screen.getByLabelText("Display Name");
    fireEvent.change(input, { target: { value: "Alice Calisthenics" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Name" }));

    await waitFor(() => {
      expect(onUserUpdated).toHaveBeenCalledWith(
        expect.objectContaining({ display_name: "Alice Calisthenics" }),
      );
    });
    expect(patchBody).toEqual({ display_name: "Alice Calisthenics" });
    expect(screen.getByText("Display name saved.")).toBeInTheDocument();
  });

  it("loads /api/v1/auth/me in multi-user mode and displays user chip on Home", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      if (url.includes("/api/v1/health")) {
        return jsonResponse({
          status: "ok",
          app: "Kinesis",
          version: "0.1.0",
          database: "ok",
          public_mode: false,
          auth_mode: "cloudflare_access",
        });
      }
      if (url.includes("/api/v1/auth/me")) {
        return jsonResponse(ALICE_PROFILE);
      }
      if (url.includes("/api/v1/routines") || url.includes("/api/v1/sessions") || url.includes("/api/v1/equipment-profiles")) {
        return jsonResponse({ items: [], total: 0 });
      }
      if (url.includes("/api/v1/mastery")) {
        return jsonResponse({
          summary: {
            mastered_count: 0,
            working_on_count: 0,
            available_count: 0,
            locked_count: 0,
            total_exercises: 0,
          },
          suggestions: [],
          items: [],
        });
      }
      return jsonResponse({});
    });

    render(<App offlineStore={createMemoryOfflineStore()} />);

    await waitFor(() => {
      expect(screen.getByTestId("home-user-chip")).toHaveTextContent("Alice");
    });
  });

  it("shows Sign in required on 401 and Access denied on 403", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      if (url.includes("/api/v1/health")) {
        return jsonResponse({
          status: "ok",
          app: "Kinesis",
          version: "0.1.0",
          database: "ok",
          public_mode: false,
          auth_mode: "cloudflare_access",
        });
      }
      if (url.includes("/api/v1/auth/me")) {
        return jsonResponse({ detail: "Missing authenticated email identity" }, 401);
      }
      return jsonResponse({ items: [], total: 0 });
    });

    const { unmount } = render(<App offlineStore={createMemoryOfflineStore()} />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Sign in required" })).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Reload / Sign In" })).toBeInTheDocument();
    unmount();

    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
      if (url.includes("/api/v1/health")) {
        return jsonResponse({
          status: "ok",
          app: "Kinesis",
          version: "0.1.0",
          database: "ok",
          public_mode: false,
          auth_mode: "cloudflare_access",
        });
      }
      if (url.includes("/api/v1/auth/me")) {
        return jsonResponse({ detail: "Account is not authorized" }, 403);
      }
      return jsonResponse({ items: [], total: 0 });
    });

    render(<App offlineStore={createMemoryOfflineStore()} />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    });
  });
});
