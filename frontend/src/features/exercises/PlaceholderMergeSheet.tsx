import { useEffect, useMemo, useState } from "react";
import {
  mergePlaceholderExercise,
  type ExerciseMergeReport,
  type ExerciseSummary,
} from "../../api/client";
import { CloseIcon, SearchIcon } from "../../components/Icons";
import { BottomSheet, Button, Card, Chip } from "../../components/ui";
import {
  formatMeasurementType,
  formatMovementFamily,
  matchesExerciseQuery,
} from "../../utils/exerciseLabels";

export interface PlaceholderMergeSheetProps {
  open: boolean;
  source: ExerciseSummary | null;
  exercises: readonly ExerciseSummary[];
  onClose: () => void;
  onMerged: (report: ExerciseMergeReport) => Promise<void> | void;
}

export function PlaceholderMergeSheet({
  open,
  source,
  exercises,
  onClose,
  onMerged,
}: PlaceholderMergeSheetProps) {
  const [query, setQuery] = useState("");
  const [selectedTarget, setSelectedTarget] = useState<ExerciseSummary | null>(null);
  const [addAlias, setAddAlias] = useState(true);
  const [preview, setPreview] = useState<ExerciseMergeReport | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelectedTarget(null);
    setAddAlias(true);
    setPreview(null);
    setPreviewLoading(false);
    setCommitting(false);
    setError(null);
  }, [open, source?.id]);

  useEffect(() => {
    if (!open || !source || !selectedTarget) {
      setPreview(null);
      return;
    }

    let cancelled = false;
    setPreviewLoading(true);
    setError(null);
    mergePlaceholderExercise(source.id, {
      target_exercise_id: selectedTarget.id,
      add_alias: addAlias,
      dry_run: true,
    })
      .then((report) => {
        if (!cancelled) setPreview(report);
      })
      .catch((err) => {
        if (!cancelled) {
          setPreview(null);
          setError(err instanceof Error ? err.message : "Failed to preview merge.");
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, source, selectedTarget, addAlias]);

  const candidates = useMemo(() => {
    if (!source) return [];
    return exercises
      .filter((ex) => ex.id !== source.id && ex.origin !== "imported_placeholder")
      .filter((ex) => matchesExerciseQuery(ex, query));
  }, [exercises, source, query]);

  const handleConfirm = async () => {
    if (!source || !selectedTarget) return;
    setCommitting(true);
    setError(null);
    try {
      const report = await mergePlaceholderExercise(source.id, {
        target_exercise_id: selectedTarget.id,
        add_alias: addAlias,
        dry_run: false,
      });
      await onMerged(report);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to merge placeholder.");
    } finally {
      setCommitting(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Merge Placeholder"
      footer={
        selectedTarget ? (
          <div className="flex flex-col gap-gutter-xs">
            <Button
              variant="primary"
              size="lg"
              fullWidth
              disabled={!preview || previewLoading || committing}
              onClick={() => void handleConfirm()}
            >
              {committing ? "Merging..." : "Confirm Merge"}
            </Button>
            <Button
              variant="secondary"
              size="md"
              fullWidth
              disabled={committing}
              onClick={onClose}
            >
              Cancel
            </Button>
          </div>
        ) : undefined
      }
    >
      {source && (
        <div className="flex flex-col gap-gutter-md">
          <Card variant="low" className="flex flex-col gap-1 border-dark-tertiary/40">
            <div className="flex items-center gap-gutter-xs">
              <Chip variant="placeholder">imported_placeholder</Chip>
              <span className="font-mono text-mono-sm text-dark-on-surface-variant">
                Source
              </span>
            </div>
            <div className="font-headline text-title-md text-dark-on-surface">
              {source.name}
            </div>
          </Card>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
            >
              {error}
            </div>
          )}

          {!selectedTarget ? (
            <div className="flex flex-col gap-gutter-sm">
              <div className="relative">
                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-on-surface-variant" />
                <input
                  type="search"
                  aria-label="Search target exercise"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Pick canonical target exercise..."
                  className="min-h-11 w-full rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest pl-10 pr-11 text-body-lg text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
                />
                {query && (
                  <Button
                    variant="icon"
                    size="md"
                    aria-label="Clear target search"
                    onClick={() => setQuery("")}
                    className="absolute right-0 top-1/2 -translate-y-1/2 text-dark-on-surface-variant"
                  >
                    <CloseIcon className="h-4 w-4" />
                  </Button>
                )}
              </div>

              <div className="flex max-h-72 flex-col gap-gutter-xs overflow-y-auto">
                {candidates.length === 0 ? (
                  <p className="py-gutter-md text-center text-body-md text-dark-on-surface-variant">
                    No matching canonical exercises found.
                  </p>
                ) : (
                  candidates.map((target) => (
                    <button
                      key={target.id}
                      type="button"
                      onClick={() => setSelectedTarget(target)}
                      className="flex min-h-11 w-full flex-col gap-0.5 rounded-md border border-dark-outline-variant bg-dark-surface-container px-gutter-md py-gutter-sm text-left hover:border-dark-primary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
                    >
                      <span className="truncate font-headline text-title-md text-dark-on-surface">
                        {target.name}
                      </span>
                      <div className="flex flex-wrap items-center gap-gutter-xs font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                        {target.movement_family && (
                          <span>{formatMovementFamily(target.movement_family)}</span>
                        )}
                        <span>·</span>
                        <span>{formatMeasurementType(target.measurement_type)}</span>
                        <span>·</span>
                        <span>Lv {target.difficulty}</span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-md">
              <Card variant="focus" className="flex items-center justify-between gap-gutter-sm">
                <div className="min-w-0">
                  <div className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
                    Canonical Target
                  </div>
                  <div className="truncate font-headline text-title-md text-dark-on-surface">
                    {source.name} → {selectedTarget.name}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="md"
                  disabled={committing}
                  onClick={() => setSelectedTarget(null)}
                  className="shrink-0"
                >
                  Change target
                </Button>
              </Card>

              <button
                type="button"
                aria-pressed={addAlias}
                onClick={() => setAddAlias((prev) => !prev)}
                className={[
                  "flex min-h-11 w-full items-center justify-between gap-gutter-sm rounded-md border px-gutter-md py-gutter-xs text-left transition-colors duration-tap-feedback ease-tap-feedback",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                  addAlias
                    ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                    : "border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface-variant",
                ].join(" ")}
              >
                <span className="font-label text-label-sm">
                  Keep placeholder name as alias
                </span>
                <span className="font-mono text-mono-sm">{addAlias ? "On" : "Off"}</span>
              </button>

              {previewLoading ? (
                <Card variant="low" className="py-gutter-md text-center">
                  <p className="font-mono text-mono-sm text-dark-on-surface-variant">
                    Calculating merge impact...
                  </p>
                </Card>
              ) : preview ? (
                <Card variant="default" className="flex flex-col gap-gutter-xs">
                  <div className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
                    Dry-Run Preview
                  </div>
                  <div className="flex flex-col gap-1 font-mono text-mono-sm text-dark-on-surface tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-dark-on-surface-variant">Workout entries re-linked</span>
                      <span>{preview.relinked_session_exercises}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-dark-on-surface-variant">Routine entries re-linked</span>
                      <span>{preview.relinked_routine_exercises}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-dark-on-surface-variant">Media / links moved</span>
                      <span>{preview.moved_media}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-dark-on-surface-variant">Relations re-linked</span>
                      <span>{preview.relinked_relations}</span>
                    </div>
                    {preview.dropped_duplicate_relations > 0 && (
                      <div className="flex justify-between">
                        <span className="text-dark-on-surface-variant">Duplicate edges dropped</span>
                        <span>{preview.dropped_duplicate_relations}</span>
                      </div>
                    )}
                    <div className="flex justify-between gap-gutter-sm border-t border-dark-outline-variant/60 pt-1">
                      <span className="text-dark-on-surface-variant">Aliases added</span>
                      <span className="truncate text-right">
                        {preview.aliases_added.length > 0
                          ? preview.aliases_added.join(", ")
                          : "None"}
                      </span>
                    </div>
                  </div>
                  <p className="pt-1 text-body-sm text-dark-on-surface-variant">
                    The placeholder row will be removed after all history is safely re-linked.
                  </p>
                </Card>
              ) : null}
            </div>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
