import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ExerciseMediaRead } from "../../api/client";
import {
  buildStaticFallbackMedia,
  getStaticFallbackPath,
  isOfflineLocalMedia,
  isSafeMediaSrc,
} from "../../utils/exerciseMedia";
import { ExerciseMediaViewer } from "./ExerciseMediaViewer";

const SEEDED_PUSH_MEDIA: ExerciseMediaRead[] = [
  {
    id: 1,
    media_type: "svg_animation",
    url_or_path: "/media/poses/pushup-floor.svg",
    license: "CC0-1.0",
    attribution: "Kinesis Minimalist Pose Illustration",
    publishable: true,
    sort_order: 0,
  },
  {
    id: 2,
    media_type: "static_image",
    url_or_path: "/media/fallbacks/push.svg",
    license: "CC0-1.0",
    attribution: "Kinesis Public Domain Static Fallback",
    publishable: true,
    sort_order: 1,
  },
];

describe("exerciseMedia utilities", () => {
  it("resolves family-specific and general offline static fallback paths", () => {
    expect(getStaticFallbackPath("push")).toBe("/media/fallbacks/push.svg");
    expect(getStaticFallbackPath("SKILLS")).toBe("/media/fallbacks/skills.svg");
    expect(getStaticFallbackPath("unknown-family")).toBe("/media/fallbacks/general.svg");
    expect(getStaticFallbackPath(null)).toBe("/media/fallbacks/general.svg");

    const synthetic = buildStaticFallbackMedia("pull");
    expect(synthetic).toEqual({
      media_type: "static_image",
      url_or_path: "/media/fallbacks/pull.svg",
      license: "CC0-1.0",
      attribution: "Kinesis Public Domain Static Fallback",
      publishable: true,
    });
  });

  it("permits only safe local /media/ paths or http(s) URLs", () => {
    expect(isSafeMediaSrc("/media/poses/pushup-floor.svg")).toBe(true);
    expect(isSafeMediaSrc("/media/fallbacks/push.svg")).toBe(true);
    expect(isSafeMediaSrc("https://example.com/pose.png")).toBe(true);
    expect(isSafeMediaSrc("http://example.com/pose.jpg")).toBe(true);

    expect(isSafeMediaSrc("")).toBe(false);
    expect(isSafeMediaSrc("javascript:alert(1)")).toBe(false);
    expect(isSafeMediaSrc("data:image/svg+xml,<svg/>")).toBe(false);
    expect(isSafeMediaSrc("//evil.example/a.svg")).toBe(false);
    expect(isSafeMediaSrc("/media/../secret.svg")).toBe(false);
    expect(isSafeMediaSrc("/media/poses/evil.html")).toBe(false);

    expect(isOfflineLocalMedia("/media/poses/pushup-floor.svg")).toBe(true);
    expect(isOfflineLocalMedia("https://example.com/pose.png")).toBe(false);
  });
});

describe("ExerciseMediaViewer", () => {
  it("renders offline animated pose by default and toggles to static public-domain fallback", () => {
    render(
      <ExerciseMediaViewer
        exerciseName="Pushup"
        movementFamily="push"
        visualMedia={SEEDED_PUSH_MEDIA}
      />,
    );

    const img = screen.getByRole("img", { name: "Pushup — Animated Pose" });
    expect(img).toHaveAttribute("src", "/media/poses/pushup-floor.svg");
    expect(screen.getByText("Offline SVG")).toBeInTheDocument();
    expect(screen.getByText("CC0-1.0 · Kinesis Minimalist Pose Illustration")).toBeInTheDocument();

    const animatedBtn = screen.getByRole("button", { name: "Animated Pose" });
    const staticBtn = screen.getByRole("button", { name: "Static Fallback" });
    expect(animatedBtn).toHaveAttribute("aria-pressed", "true");
    expect(staticBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(staticBtn);
    expect(screen.getByRole("img", { name: "Pushup — Static Fallback" })).toHaveAttribute(
      "src",
      "/media/fallbacks/push.svg",
    );
    expect(staticBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("CC0-1.0 · Kinesis Public Domain Static Fallback")).toBeInTheDocument();
  });

  it("falls back automatically to the offline static family SVG when a remote image errors", () => {
    const remoteOnly: ExerciseMediaRead[] = [
      {
        id: 10,
        media_type: "static_image",
        url_or_path: "https://example.invalid/offline-unavailable.png",
        license: "CC0-1.0",
        attribution: "Public Domain Demo",
        publishable: true,
        sort_order: 0,
      },
    ];

    render(
      <ExerciseMediaViewer
        exerciseName="Ring Dip"
        movementFamily="push"
        visualMedia={remoteOnly}
      />,
    );

    const img = screen.getByRole("img", { name: "Ring Dip — Static Fallback" });
    expect(img).toHaveAttribute("src", "https://example.invalid/offline-unavailable.png");

    fireEvent.error(img);

    const fallbackImg = screen.getByRole("img", { name: "Ring Dip — Offline Fallback" });
    expect(fallbackImg).toHaveAttribute("src", "/media/fallbacks/push.svg");
    expect(screen.getByText("Offline Fallback")).toBeInTheDocument();
    expect(screen.getByText("Offline SVG")).toBeInTheDocument();
  });

  it("renders a movement-family static fallback when visualMedia is empty or unsafe", () => {
    const { rerender } = render(
      <ExerciseMediaViewer
        exerciseName="Custom Mobility Flow"
        movementFamily="mobility"
        visualMedia={[]}
      />,
    );

    expect(
      screen.getByRole("img", { name: "Custom Mobility Flow — Static Fallback" }),
    ).toHaveAttribute("src", "/media/fallbacks/mobility.svg");
    expect(screen.queryByRole("group", { name: "Illustration view mode" })).not.toBeInTheDocument();

    rerender(
      <ExerciseMediaViewer
        exerciseName="Unsafe Media Exercise"
        movementFamily={null}
        visualMedia={[
          {
            id: 42,
            media_type: "static_image",
            url_or_path: "javascript:alert(1)",
            license: "none",
            attribution: "bad",
            publishable: true,
            sort_order: 0,
          },
        ]}
      />,
    );

    expect(
      screen.getByRole("img", { name: "Unsafe Media Exercise — Static Fallback" }),
    ).toHaveAttribute("src", "/media/fallbacks/general.svg");
  });
});
