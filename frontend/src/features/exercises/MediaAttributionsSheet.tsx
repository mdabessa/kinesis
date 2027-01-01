import { useCallback, useEffect, useState } from "react";
import {
  fetchMediaAttributions,
  type MediaAttributionsResponse,
} from "../../api/client";
import { BottomSheet, Button, Card, Chip, EmptyState } from "../../components/ui";
import {
  formatLicenseLabel,
  formatMediaTypeLabel,
  getLicenseUrl,
} from "../../utils/exerciseMedia";

export interface MediaAttributionsSheetProps {
  open: boolean;
  publicMode?: boolean;
  onClose: () => void;
}

export function MediaAttributionsSheet({
  open,
  publicMode = false,
  onClose,
}: MediaAttributionsSheetProps) {
  const [data, setData] = useState<MediaAttributionsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAttributions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchMediaAttributions();
      setData(response);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load media attributions.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadAttributions();
  }, [open, loadAttributions]);

  const effectivePublicMode = data?.public_mode ?? publicMode;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Media Licenses & Credits"
      footer={
        <Button variant="secondary" size="md" fullWidth onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
          <Chip variant={effectivePublicMode ? "primary" : "secondary"}>
            {effectivePublicMode
              ? "Public Mode · Publishable Media Only"
              : "Personal Mode"}
          </Chip>
          {data && (
            <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
              {data.total_publishable_assets} publishable{" "}
              {data.total_publishable_assets === 1 ? "asset" : "assets"}
            </span>
          )}
        </div>

        <p className="text-body-md text-dark-on-surface-variant">
          Only media flagged <span className="font-mono text-mono-sm">publishable: true</span> with
          explicit license and attribution metadata is shown here and served in public mode.
        </p>

        {loading ? (
          <Card variant="low" className="py-gutter-lg text-center">
            <p className="font-mono text-mono-sm text-dark-on-surface-variant">
              Loading licenses & credits...
            </p>
          </Card>
        ) : error ? (
          <EmptyState
            title="Could not load credits"
            description={error}
            action={
              <Button
                variant="primary"
                size="md"
                fullWidth
                onClick={() => void loadAttributions()}
              >
                Retry
              </Button>
            }
          />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            title="No publishable media found"
            description="Seeded pose illustrations and attributed public-domain assets will appear here."
          />
        ) : (
          <div className="flex flex-col gap-gutter-sm">
            {data.items.map((item) => {
              const licenseLabel = formatLicenseLabel(item.license);
              const licenseUrl = getLicenseUrl(item.license);
              return (
                <Card
                  key={`${item.license}::${item.attribution}`}
                  variant="low"
                  className="flex flex-col gap-gutter-xs"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-gutter-xs">
                    <div className="font-label text-label-md text-dark-on-surface">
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
                        licenseLabel
                      )}
                    </div>
                    <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                      {item.asset_count} {item.asset_count === 1 ? "asset" : "assets"} ·{" "}
                      {item.exercise_count}{" "}
                      {item.exercise_count === 1 ? "exercise" : "exercises"}
                    </span>
                  </div>

                  <p className="text-body-md text-dark-on-surface">{item.attribution}</p>

                  <div className="flex flex-wrap gap-gutter-xs pt-0.5">
                    {item.media_types.map((mt) => (
                      <Chip key={mt} variant="default">
                        {formatMediaTypeLabel(mt)}
                      </Chip>
                    ))}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
