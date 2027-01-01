import { useEffect, useMemo, useState } from "react";
import type { ExerciseMediaRead } from "../../api/client";
import { Chip } from "../../components/ui";
import {
  buildStaticFallbackMedia,
  formatLicenseLabel,
  formatMediaTypeLabel,
  getLicenseUrl,
  isOfflineLocalMedia,
  isRenderableVisualMedia,
} from "../../utils/exerciseMedia";

export interface ExerciseMediaViewerProps {
  exerciseName: string;
  movementFamily: string | null;
  visualMedia: readonly ExerciseMediaRead[];
  publicMode?: boolean;
}

export function ExerciseMediaViewer({
  exerciseName,
  movementFamily,
  visualMedia,
  publicMode = false,
}: ExerciseMediaViewerProps) {
  const renderable = useMemo(
    () =>
      [...visualMedia]
        .filter((item) => isRenderableVisualMedia(item))
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id),
    [visualMedia],
  );

  const fallbackAsset = useMemo(
    () => buildStaticFallbackMedia(movementFamily),
    [movementFamily],
  );

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [failedUrls, setFailedUrls] = useState<ReadonlySet<string>>(() => new Set());

  // Reset active media selection when navigating to a different exercise
  const mediaSignature = renderable.map((m) => `${m.id}:${m.url_or_path}`).join("|");
  useEffect(() => {
    setSelectedIndex(0);
    setFailedUrls(new Set());
  }, [exerciseName, movementFamily, mediaSignature]);

  const activeItem = renderable[selectedIndex] ?? null;
  const usingFallbackDueToError = activeItem !== null && failedUrls.has(activeItem.url_or_path);
  const isSyntheticFallback = activeItem === null || usingFallbackDueToError;

  const displayed = isSyntheticFallback ? fallbackAsset : activeItem;
  const isOffline = isOfflineLocalMedia(displayed.url_or_path);

  const badgeLabel = usingFallbackDueToError
    ? "Offline Fallback"
    : isSyntheticFallback
      ? "Static Fallback"
      : formatMediaTypeLabel(displayed.media_type);

  const licenseLabel = formatLicenseLabel(displayed.license);
  const licenseUrl = getLicenseUrl(displayed.license);
  const attributionText = displayed.attribution.trim();

  return (
    <div
      className="flex flex-col gap-gutter-sm rounded-md border border-dark-outline-variant bg-dark-surface-container-low p-gutter-sm"
      data-testid="exercise-media-viewer"
    >
      <div className="relative overflow-hidden rounded-sm border border-dark-outline-variant/80 bg-dark-surface">
        <img
          src={displayed.url_or_path}
          alt={`${exerciseName} — ${badgeLabel}`}
          loading="lazy"
          decoding="async"
          onError={() => {
            if (!isSyntheticFallback && activeItem) {
              setFailedUrls((prev) => {
                if (prev.has(activeItem.url_or_path)) return prev;
                const next = new Set(prev);
                next.add(activeItem.url_or_path);
                return next;
              });
            }
          }}
          className="aspect-[16/9] max-h-52 w-full bg-dark-surface object-contain"
        />
      </div>

      {renderable.length > 1 && (
        <div
          role="group"
          aria-label="Illustration view mode"
          className="grid grid-cols-2 gap-gutter-xs"
        >
          {renderable.map((item, idx) => {
            const active = idx === selectedIndex && !usingFallbackDueToError;
            const buttonLabel =
              item.media_type === "svg_animation"
                ? "Animated Pose"
                : item.media_type === "static_image"
                  ? item.url_or_path.startsWith("/media/fallbacks/")
                    ? "Static Fallback"
                    : "Static Image"
                  : formatMediaTypeLabel(item.media_type);
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedIndex(idx)}
                className={[
                  "min-h-11 rounded-md border px-gutter-sm font-label text-label-md transition-colors duration-tap-feedback ease-tap-feedback",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                  active
                    ? "border-dark-primary bg-dark-primary-container text-dark-on-primary-container"
                    : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant hover:bg-dark-surface-container-high hover:text-dark-on-surface",
                ].join(" ")}
              >
                {buttonLabel}
              </button>
            );
          })}
        </div>
      )}

      <div
        className="flex flex-col gap-gutter-xs px-0.5"
        data-testid="media-attribution"
      >
        <div className="flex flex-wrap items-center gap-gutter-xs">
          <Chip variant={displayed.media_type === "svg_animation" ? "primary" : "secondary"}>
            {badgeLabel}
          </Chip>
          {isOffline && <Chip variant="default">Offline SVG</Chip>}
          {publicMode && <Chip variant="secondary">Public-safe</Chip>}
        </div>
        {(licenseLabel || attributionText) && (
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-label-sm text-dark-on-surface-variant">
            {licenseLabel && (
              <span>
                <span className="uppercase tracking-wider">License: </span>
                {licenseUrl ? (
                  <a
                    href={licenseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-dark-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
                  >
                    {licenseLabel}
                  </a>
                ) : (
                  <span className="text-dark-on-surface">{licenseLabel}</span>
                )}
              </span>
            )}
            {attributionText && (
              <span className="break-words">
                <span className="uppercase tracking-wider">Attribution: </span>
                <span className="text-dark-on-surface">{attributionText}</span>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
