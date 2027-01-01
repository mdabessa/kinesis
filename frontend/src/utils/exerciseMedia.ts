import type { ExerciseMediaRead, MediaType } from "../api/client";
import { isSafeHttpUrl } from "./exerciseLabels";

const KNOWN_FALLBACK_FAMILIES = new Set([
  "push",
  "pull",
  "legs",
  "core",
  "skills",
  "cardio",
  "mobility",
]);

export interface FallbackMediaAsset {
  media_type: "static_image";
  url_or_path: string;
  license: string;
  attribution: string;
  publishable: true;
}

/** Resolve the offline CC0-1.0 public-domain static fallback SVG for a movement family. */
export function getStaticFallbackPath(movementFamily: string | null | undefined): string {
  const normalized = (movementFamily ?? "").trim().toLowerCase();
  if (KNOWN_FALLBACK_FAMILIES.has(normalized)) {
    return `/media/fallbacks/${normalized}.svg`;
  }
  return "/media/fallbacks/general.svg";
}

/** Build a synthetic offline static fallback media descriptor for exercises without media rows. */
export function buildStaticFallbackMedia(
  movementFamily: string | null | undefined,
): FallbackMediaAsset {
  return {
    media_type: "static_image",
    url_or_path: getStaticFallbackPath(movementFamily),
    license: "CC0-1.0",
    attribution: "Kinesis Public Domain Static Fallback",
    publishable: true,
  };
}

/**
 * Permit only bundled local `/media/...` paths (without traversal) or `http(s)://` URLs.
 * Blocks `javascript:`, `data:`, protocol-relative `//`, and path traversal segments.
 */
export function isSafeMediaSrc(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/media/")) {
    if (trimmed.startsWith("//") || trimmed.includes("..") || trimmed.includes("\\")) {
      return false;
    }
    return /^\/media\/[a-zA-Z0-9/_-]+\.(?:svg|png|jpe?g|webp|gif|mp4|webm)$/.test(trimmed);
  }
  return isSafeHttpUrl(trimmed);
}

export function isOfflineLocalMedia(urlOrPath: string): boolean {
  return urlOrPath.trim().startsWith("/media/");
}

export function isPublishableMedia(
  item: Pick<
    ExerciseMediaRead,
    "media_type" | "url_or_path" | "license" | "attribution" | "publishable"
  >,
): boolean {
  return (
    Boolean(item.publishable) &&
    item.media_type !== "youtube_ref" &&
    item.license.trim().length > 0 &&
    item.attribution.trim().length > 0 &&
    isSafeMediaSrc(item.url_or_path)
  );
}

export function isRenderableVisualMedia(
  item: Pick<
    ExerciseMediaRead,
    "media_type" | "url_or_path" | "license" | "attribution" | "publishable"
  >,
): boolean {
  if (item.media_type !== "svg_animation" && item.media_type !== "static_image") {
    return false;
  }
  return isPublishableMedia(item);
}

export function formatLicenseLabel(license: string): string {
  const trimmed = license.trim();
  switch (trimmed) {
    case "CC0-1.0":
      return "CC0 1.0 (Public Domain)";
    case "CC-BY-4.0":
      return "CC BY 4.0";
    case "CC-BY-SA-4.0":
      return "CC BY-SA 4.0";
    case "MIT":
      return "MIT License";
    case "Public Domain":
      return "Public Domain";
    default:
      return trimmed;
  }
}

export function getLicenseUrl(license: string): string | null {
  switch (license.trim()) {
    case "CC0-1.0":
      return "https://creativecommons.org/publicdomain/zero/1.0/";
    case "CC-BY-4.0":
      return "https://creativecommons.org/licenses/by/4.0/";
    case "CC-BY-SA-4.0":
      return "https://creativecommons.org/licenses/by-sa/4.0/";
    case "MIT":
      return "https://opensource.org/license/mit";
    default:
      return null;
  }
}

export function formatMediaTypeLabel(mediaType: MediaType): string {
  switch (mediaType) {
    case "svg_animation":
      return "Animated Pose";
    case "static_image":
      return "Static Fallback";
    case "lottie":
      return "Motion Demo";
    case "video_loop":
      return "Video Loop";
    case "youtube_ref":
      return "Personal Ref";
  }
}
