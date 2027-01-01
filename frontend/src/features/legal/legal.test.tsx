import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../App";
import { createMemoryOfflineStore } from "../../storage/offlineDb";
import {
  clearOnboardingState,
  DISCLAIMER_VERSION,
  hasAcceptedCurrentDisclaimer,
  loadOnboardingState,
  markDisclaimerAccepted,
} from "../../storage/onboardingState";
import { HealthDisclaimerView } from "./HealthDisclaimerView";
import { PrivacyPolicyView } from "./PrivacyPolicyView";
import { PublicLandingOnboardingView } from "./PublicLandingOnboardingView";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockAppFetch(options: {
  publicMode: boolean;
  authMode?: string;
  authMeStatus?: number;
}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url =
      typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
    const method = input instanceof Request ? input.method : "GET";

    if (url.includes("/api/v1/health")) {
      return jsonResponse({
        status: "ok",
        app: "Kinesis",
        version: "0.1.0",
        database: "ok",
        public_mode: options.publicMode,
        auth_mode: options.authMode ?? "single_user",
      });
    }
    if (url.includes("/api/v1/auth/me")) {
      if (options.authMeStatus && options.authMeStatus >= 400) {
        return jsonResponse({ detail: "Sign in required" }, options.authMeStatus);
      }
      return jsonResponse({
        id: 1,
        email: "athlete@example.com",
        display_name: "Athlete",
        auth_mode: options.authMode ?? "single_user",
        multi_user: (options.authMode ?? "single_user") !== "single_user",
        created_at: "2026-12-31T00:00:00Z",
      });
    }
    if (url.includes("/api/v1/equipment-profiles") && method === "POST") {
      return jsonResponse(
        {
          id: 99,
          name: "Home Parallettes",
          equipment: ["floor", "parallettes", "pullup_bar"],
          is_default: true,
          created_at: "2026-12-31T00:00:00Z",
        },
        201,
      );
    }
    if (
      url.includes("/api/v1/equipment-profiles") ||
      url.includes("/api/v1/routines") ||
      url.includes("/api/v1/sessions")
    ) {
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
}

beforeEach(() => {
  clearOnboardingState();
  window.history.pushState({}, "", "/");
});

afterEach(() => {
  vi.restoreAllMocks();
  clearOnboardingState();
  window.history.pushState({}, "", "/");
});

describe("onboardingState", () => {
  it("persists, validates version, and clears disclaimer acknowledgment", () => {
    const initial = loadOnboardingState();
    expect(hasAcceptedCurrentDisclaimer(initial)).toBe(false);

    const saved = markDisclaimerAccepted("Home Parallettes");
    expect(saved.completed).toBe(true);
    expect(saved.disclaimerVersion).toBe(DISCLAIMER_VERSION);
    expect(saved.selectedPresetName).toBe("Home Parallettes");
    expect(hasAcceptedCurrentDisclaimer(loadOnboardingState())).toBe(true);

    clearOnboardingState();
    expect(hasAcceptedCurrentDisclaimer(loadOnboardingState())).toBe(false);
  });
});

describe("Legal views", () => {
  it("renders HealthDisclaimerView sections and triggers callbacks", () => {
    const onAcknowledge = vi.fn();
    const onOpenPrivacy = vi.fn();
    const onBack = vi.fn();

    render(
      <HealthDisclaimerView
        accepted={false}
        onAcknowledge={onAcknowledge}
        onOpenPrivacy={onOpenPrivacy}
        onBack={onBack}
      />,
    );

    expect(screen.getByRole("heading", { name: "Health & Injury Disclaimer" })).toBeInTheDocument();
    expect(screen.getByText(`v${DISCLAIMER_VERSION}`)).toBeInTheDocument();
    expect(screen.getByText("Not Medical Advice")).toBeInTheDocument();
    expect(screen.getByText("Assumption of Risk & Injury Liability")).toBeInTheDocument();
    expect(
      screen.getByText("Limits of Automated Progression & Recovery Heuristics"),
    ).toBeInTheDocument();
    expect(screen.getByText("No Warranty")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Acknowledge Disclaimer" }));
    fireEvent.click(screen.getByRole("button", { name: "Read Privacy Policy" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Back" })[0]!);
    expect(onAcknowledge).toHaveBeenCalledTimes(1);
    expect(onOpenPrivacy).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("renders PrivacyPolicyView sections and triggers callbacks", () => {
    const onOpenDisclaimer = vi.fn();
    const onBack = vi.fn();

    render(
      <PrivacyPolicyView
        publicMode
        onOpenDisclaimer={onOpenDisclaimer}
        onBack={onBack}
      />,
    );

    expect(screen.getByRole("heading", { name: "Privacy Policy" })).toBeInTheDocument();
    expect(screen.getByText("No Ads · No Trackers")).toBeInTheDocument();
    expect(screen.getByText("Local Browser Storage")).toBeInTheDocument();
    expect(screen.getByText("Authentication & Passwords")).toBeInTheDocument();
    expect(screen.getByText("Data Export & Deletion")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Read Health Disclaimer" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Back" })[0]!);
    expect(onOpenDisclaimer).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe("PublicLandingOnboardingView", () => {
  it("requires disclaimer acceptance, creates selected starter profile, and completes", async () => {
    const onComplete = vi.fn();
    let capturedBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (input instanceof Request && input.method === "POST") {
        capturedBody = (await input.json()) as Record<string, unknown>;
        return jsonResponse(
          {
            id: 42,
            name: "Home Parallettes",
            equipment: ["floor", "parallettes", "pullup_bar"],
            is_default: true,
            created_at: "2026-12-31T00:00:00Z",
          },
          201,
        );
      }
      return jsonResponse({}, 404);
    });

    render(
      <PublicLandingOnboardingView
        publicMode
        onOpenDisclaimer={vi.fn()}
        onOpenPrivacy={vi.fn()}
        onComplete={onComplete}
      />,
    );

    const startButton = screen.getByRole("button", { name: "Start Training" });
    expect(startButton).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Home Parallettes" }));
    fireEvent.click(screen.getByRole("checkbox"));
    expect(startButton).toBeEnabled();

    fireEvent.click(startButton);

    await waitFor(() => {
      expect(onComplete).toHaveBeenCalledWith(
        expect.objectContaining({
          presetName: "Home Parallettes",
          createdProfile: expect.objectContaining({ id: 42, name: "Home Parallettes" }),
        }),
      );
    });
    expect(capturedBody).toEqual({
      name: "Home Parallettes",
      equipment: ["floor", "parallettes", "pullup_bar"],
      is_default: true,
    });
  });

  it("shows unauthenticated public landing with sign-in and legal links", () => {
    const onOpenDisclaimer = vi.fn();
    const onOpenPrivacy = vi.fn();
    const onSignIn = vi.fn();

    render(
      <PublicLandingOnboardingView
        publicMode
        unauthenticated
        onOpenDisclaimer={onOpenDisclaimer}
        onOpenPrivacy={onOpenPrivacy}
        onSignIn={onSignIn}
        onComplete={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Sign In to Start Training" }));
    fireEvent.click(screen.getByRole("button", { name: "Health Disclaimer" }));
    fireEvent.click(screen.getByRole("button", { name: "Privacy Policy" }));
    expect(onSignIn).toHaveBeenCalledTimes(1);
    expect(onOpenDisclaimer).toHaveBeenCalledTimes(1);
    expect(onOpenPrivacy).toHaveBeenCalledTimes(1);
  });
});

describe("App public landing & legal integration", () => {
  it("gates public mode first visit behind onboarding, persists acceptance, and skips on remount", async () => {
    mockAppFetch({ publicMode: true });

    const { unmount } = render(<App offlineStore={createMemoryOfflineStore()} />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Start Training" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Start Training" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Kinesis" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Disclaimer" })).toBeInTheDocument();
    });
    expect(hasAcceptedCurrentDisclaimer(loadOnboardingState())).toBe(true);
    unmount();

    // Remounting opens directly to Home without re-gating
    render(<App offlineStore={createMemoryOfflineStore()} />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Privacy" })).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "Start Training" })).not.toBeInTheDocument();
  });

  it("shows unauthenticated public landing on 401 in public mode and lets visitors open Privacy Policy", async () => {
    mockAppFetch({ publicMode: true, authMode: "cloudflare_access", authMeStatus: 401 });

    render(<App offlineStore={createMemoryOfflineStore()} />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sign In to Start Training" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Privacy Policy" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Privacy Policy" })).toBeInTheDocument();
    });
  });

  it("opens Disclaimer and Privacy from Home footer in personal mode and returns to Home", async () => {
    mockAppFetch({ publicMode: false });

    render(<App offlineStore={createMemoryOfflineStore()} />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Disclaimer" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Disclaimer" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Health & Injury Disclaimer" })).toBeInTheDocument();
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Back" })[0]!);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Privacy" })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Privacy" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Privacy Policy" })).toBeInTheDocument();
    });
  });
});
