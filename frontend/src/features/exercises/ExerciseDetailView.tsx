import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  addExerciseMedia,
  deleteExercise,
  deleteExerciseMedia,
  fetchExercise,
  fetchExerciseHistory,
  fetchExerciseMastery,
  fetchExerciseRelations,
  type ExerciseHistoryResponse,
  type ExerciseMasteryItem,
  type ExerciseMergeReport,
  type ExerciseRead,
  type ExerciseRelationItem,
  type ExerciseRelationsResponse,
  type ExerciseSummary,
} from "../../api/client";
import {
  ArrowLeftIcon,
  EditIcon,
  ExternalLinkIcon,
  LinkIcon,
  PlusIcon,
  TrashIcon,
} from "../../components/Icons";
import {
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  ExerciseRow,
  MetricStrip,
  ProgressionStrip,
  SectionHeader,
} from "../../components/ui";
import {
  formatEquipment,
  formatMeasurementType,
  formatMovementFamily,
  isSafeHttpUrl,
} from "../../utils/exerciseLabels";
import { MasteryCard } from "../mastery/MasteryCard";
import { CustomExerciseSheet } from "./CustomExerciseSheet";
import { PlaceholderMergeSheet } from "./PlaceholderMergeSheet";

export interface ExerciseDetailViewProps {
  exerciseId: number;
  activeProfileId?: number | null;
  allExercises?: readonly ExerciseSummary[];
  onBack: () => void;
  onSelectExercise: (id: number) => void;
  onOpenSkillTree?: (family?: string | null) => void;
  onOpenHistory: () => void;
  onExerciseUpdated: (updated: ExerciseRead) => void;
  onExerciseDeleted: (deletedId: number) => void;
  onExerciseMerged?: (report: ExerciseMergeReport) => Promise<void> | void;
}

export function ExerciseDetailView({
  exerciseId,
  activeProfileId = null,
  allExercises,
  onBack,
  onSelectExercise,
  onOpenSkillTree,
  onOpenHistory,
  onExerciseUpdated,
  onExerciseDeleted,
  onExerciseMerged,
}: ExerciseDetailViewProps) {
  const [exercise, setExercise] = useState<ExerciseRead | null>(null);
  const [relations, setRelations] = useState<ExerciseRelationsResponse | null>(null);
  const [history, setHistory] = useState<ExerciseHistoryResponse | null>(null);
  const [mastery, setMastery] = useState<ExerciseMasteryItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [showRefForm, setShowRefForm] = useState(false);
  const [refUrl, setRefUrl] = useState("");
  const [refLabel, setRefLabel] = useState("");
  const [refSubmitting, setRefSubmitting] = useState(false);
  const [refError, setRefError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detailRes, relationsRes, historyRes, masteryRes] = await Promise.all([
        fetchExercise(exerciseId),
        fetchExerciseRelations(exerciseId),
        fetchExerciseHistory(exerciseId, { limit: 1 }).catch(() => null),
        fetchExerciseMastery(exerciseId, { equipment_profile_id: activeProfileId }).catch(
          () => null,
        ),
      ]);
      setExercise(detailRes);
      setRelations(relationsRes);
      setHistory(historyRes);
      setMastery(
        masteryRes && typeof masteryRes === "object" && "status" in masteryRes && "criteria" in masteryRes
          ? masteryRes
          : null,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load exercise.");
    } finally {
      setLoading(false);
    }
  }, [exerciseId, activeProfileId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setShowRefForm(false);
    setRefUrl("");
    setRefLabel("");
    setRefError(null);
    setDeleteConfirmOpen(false);
    setDeleteError(null);

    Promise.all([
      fetchExercise(exerciseId),
      fetchExerciseRelations(exerciseId),
      fetchExerciseHistory(exerciseId, { limit: 1 }).catch(() => null),
      fetchExerciseMastery(exerciseId, { equipment_profile_id: activeProfileId }).catch(
        () => null,
      ),
    ])
      .then(([detailRes, relationsRes, historyRes, masteryRes]) => {
        if (cancelled) return;
        setExercise(detailRes);
        setRelations(relationsRes);
        setHistory(historyRes);
        setMastery(
          masteryRes && typeof masteryRes === "object" && "status" in masteryRes && "criteria" in masteryRes
            ? masteryRes
            : null,
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load exercise.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [exerciseId]);

  const handleAddReference = async (event: FormEvent) => {
    event.preventDefault();
    if (!exercise) return;
    const trimmedUrl = refUrl.trim();
    if (!isSafeHttpUrl(trimmedUrl)) {
      setRefError("Reference link must start with http:// or https://.");
      return;
    }

    setRefSubmitting(true);
    setRefError(null);
    try {
      const created = await addExerciseMedia(exercise.id, {
        media_type: "youtube_ref",
        url_or_path: trimmedUrl,
        attribution: refLabel.trim(),
        license: "personal_reference",
        publishable: false,
        sort_order: exercise.media.length,
      });
      const updated: ExerciseRead = {
        ...exercise,
        media: [...exercise.media, created],
      };
      setExercise(updated);
      onExerciseUpdated(updated);
      setRefUrl("");
      setRefLabel("");
      setShowRefForm(false);
    } catch (err) {
      setRefError(err instanceof Error ? err.message : "Failed to add reference link.");
    } finally {
      setRefSubmitting(false);
    }
  };

  const handleRemoveReference = async (mediaId: number) => {
    if (!exercise) return;
    setRefError(null);
    try {
      await deleteExerciseMedia(exercise.id, mediaId);
      const updated: ExerciseRead = {
        ...exercise,
        media: exercise.media.filter((item) => item.id !== mediaId),
      };
      setExercise(updated);
      onExerciseUpdated(updated);
    } catch (err) {
      setRefError(err instanceof Error ? err.message : "Failed to remove reference link.");
    }
  };

  const handleDeleteExercise = async () => {
    if (!exercise) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteExercise(exercise.id);
      setDeleteConfirmOpen(false);
      onExerciseDeleted(exercise.id);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Failed to delete exercise.");
    } finally {
      setDeleting(false);
    }
  };

  if (loading && !exercise) {
    return (
      <div className="flex flex-col">
        <header className="mb-gutter-md flex items-center gap-gutter-xs border-b border-dark-outline-variant pb-gutter-sm">
          <Button variant="icon" size="md" aria-label="Back to Exercises" onClick={onBack}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <span className="font-mono text-mono-sm text-dark-on-surface-variant">
            Loading...
          </span>
        </header>
        <Card variant="low" className="py-gutter-xl text-center">
          <p className="font-mono text-mono-sm text-dark-on-surface-variant">
            Loading exercise details...
          </p>
        </Card>
      </div>
    );
  }

  if (error || !exercise) {
    return (
      <div className="flex flex-col">
        <header className="mb-gutter-md flex items-center gap-gutter-xs border-b border-dark-outline-variant pb-gutter-sm">
          <Button variant="icon" size="md" aria-label="Back to Exercises" onClick={onBack}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <h1 className="font-display text-headline-md text-dark-on-surface">Exercise</h1>
        </header>
        <EmptyState
          title="Could not load exercise"
          description={error ?? "Exercise not found."}
          action={
            <div className="flex flex-col gap-gutter-sm">
              <Button variant="primary" size="md" fullWidth onClick={() => void loadDetail()}>
                Retry
              </Button>
              <Button variant="secondary" size="md" fullWidth onClick={onBack}>
                Back to Exercises
              </Button>
            </div>
          }
        />
      </div>
    );
  }

  const isOwned = exercise.owner_user_id !== null;
  const visualMedia = exercise.media.filter(
    (m) => m.media_type !== "youtube_ref" && m.publishable,
  );
  const personalRefs = exercise.media.filter(
    (m) => m.media_type === "youtube_ref" || !m.publishable,
  );

  const regressions = relations?.regressions ?? [];
  const progressions = relations?.progressions ?? [];
  const variations = relations?.variations ?? [];
  const prerequisites = relations?.prerequisites ?? [];
  const hasAnyRelation =
    regressions.length > 0 ||
    progressions.length > 0 ||
    variations.length > 0 ||
    prerequisites.length > 0;

  return (
    <div className="flex flex-col">
      <header className="mb-gutter-md flex items-start justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-sm">
        <div className="flex min-w-0 items-start gap-gutter-xs">
          <Button
            variant="icon"
            size="md"
            aria-label="Back to Exercises"
            onClick={onBack}
            className="shrink-0"
          >
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <div className="min-w-0 pt-1">
            <h1 className="font-display text-headline-md text-dark-on-surface break-words">
              {exercise.name}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-gutter-xs">
              {exercise.origin === "imported_placeholder" ? (
                <Chip variant="placeholder">imported_placeholder</Chip>
              ) : exercise.origin === "user_custom" ? (
                <Chip variant="primary">Custom</Chip>
              ) : (
                <Chip variant="default">System</Chip>
              )}
              <Chip variant="secondary">
                {formatMeasurementType(exercise.measurement_type)}
              </Chip>
              <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                Lv {exercise.difficulty}/10
              </span>
            </div>
          </div>
        </div>

        {isOwned && (
          <div className="flex shrink-0 items-center gap-0.5">
            <Button
              variant="icon"
              size="md"
              aria-label="Edit exercise"
              onClick={() => setEditOpen(true)}
            >
              <EditIcon className="h-4 w-4" />
            </Button>
            <Button
              variant="icon"
              size="md"
              aria-label="Delete exercise"
              onClick={() => {
                setDeleteError(null);
                setDeleteConfirmOpen(true);
              }}
              className="text-dark-error"
            >
              <TrashIcon className="h-4 w-4" />
            </Button>
          </div>
        )}
      </header>

      {exercise.origin === "imported_placeholder" && allExercises && onExerciseMerged && (
        <Card
          variant="low"
          className="mb-gutter-md flex flex-col gap-gutter-sm border-dark-tertiary/50"
        >
          <div>
            <div className="font-label text-label-sm uppercase tracking-wider text-dark-tertiary">
              Imported Placeholder
            </div>
            <p className="mt-0.5 text-body-md text-dark-on-surface">
              Re-link this exercise&apos;s workout history, routines, and links into a canonical
              movement and remove the placeholder cleanly.
            </p>
          </div>
          <Button
            variant="secondary"
            size="md"
            fullWidth
            onClick={() => setMergeOpen(true)}
          >
            Merge into Canonical
          </Button>
        </Card>
      )}

      <Card variant="default" className="flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-xs">
          {exercise.movement_family && (
            <Chip variant="default">{formatMovementFamily(exercise.movement_family)}</Chip>
          )}
          {exercise.default_equipment.map((eq) => (
            <Chip key={eq} variant="default">
              {formatEquipment(eq)}
            </Chip>
          ))}
        </div>

        {exercise.description && (
          <p className="text-body-md text-dark-on-surface">{exercise.description}</p>
        )}

        {exercise.aliases.length > 0 && (
          <div className="text-body-md text-dark-on-surface-variant">
            <span className="font-label text-label-sm uppercase tracking-wider">Aliases: </span>
            {exercise.aliases.join(", ")}
          </div>
        )}

        {(exercise.primary_muscles.length > 0 ||
          exercise.secondary_muscles.length > 0 ||
          exercise.joints.length > 0) && (
          <div className="flex flex-wrap gap-gutter-xs border-t border-dark-outline-variant/60 pt-gutter-sm">
            {exercise.primary_muscles.map((muscle) => (
              <Chip key={`p-${muscle}`} variant="primary">
                {muscle}
              </Chip>
            ))}
            {exercise.secondary_muscles.map((muscle) => (
              <Chip key={`s-${muscle}`} variant="default">
                {muscle}
              </Chip>
            ))}
            {exercise.joints.map((joint) => (
              <Chip key={`j-${joint}`} variant="secondary">
                {joint}
              </Chip>
            ))}
          </div>
        )}
      </Card>

      <SectionHeader
        title="Media & Personal References"
        action={
          <Button
            variant="ghost"
            size="md"
            onClick={() => {
              setRefError(null);
              setShowRefForm((prev) => !prev);
            }}
          >
            <PlusIcon className="h-4 w-4" />
            Add link
          </Button>
        }
      />

      <Card variant="default" className="flex flex-col gap-gutter-md">
        {visualMedia.length > 0 ? (
          <div className="flex flex-col gap-gutter-sm">
            {visualMedia.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-1 rounded-md border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md"
              >
                {item.media_type === "static_image" && isSafeHttpUrl(item.url_or_path) ? (
                  <img
                    src={item.url_or_path}
                    alt={item.attribution || exercise.name}
                    className="max-h-48 w-full rounded-sm object-contain"
                  />
                ) : (
                  <span className="font-mono text-mono-sm text-dark-on-surface">
                    {item.url_or_path}
                  </span>
                )}
                {(item.license || item.attribution) && (
                  <span className="text-label-sm text-dark-on-surface-variant">
                    {[item.license, item.attribution].filter(Boolean).join(" · ")}
                  </span>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-dark-outline-variant bg-dark-surface-container-low px-gutter-lg py-gutter-lg text-center">
            <span className="font-label text-label-md text-dark-on-surface-variant">
              Visual demo slot
            </span>
            <span className="mt-0.5 text-label-sm text-dark-outline">
              Offline SVG/public-domain pose illustrations arrive in T-030.
            </span>
          </div>
        )}

        {refError && (
          <div
            role="alert"
            className="rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
          >
            {refError}
          </div>
        )}

        {showRefForm && (
          <form
            onSubmit={(e) => void handleAddReference(e)}
            className="flex flex-col gap-gutter-sm rounded-md border border-dark-outline-variant bg-dark-surface-container-low p-gutter-md"
          >
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
                Reference URL
              </span>
              <input
                type="url"
                value={refUrl}
                onChange={(e) => setRefUrl(e.target.value)}
                placeholder="https://youtube.com/watch?v=..."
                required
                className="min-h-11 rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md text-body-md text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
                Label / Note (optional)
              </span>
              <input
                type="text"
                value={refLabel}
                onChange={(e) => setRefLabel(e.target.value)}
                placeholder="e.g., Scapula setup tutorial"
                className="min-h-11 rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md text-body-md text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
              />
            </label>
            <p className="text-label-sm text-dark-on-surface-variant">
              Not publishable — stays private to your account.
            </p>
            <div className="flex items-center gap-gutter-sm">
              <Button type="submit" variant="primary" size="md" disabled={refSubmitting}>
                {refSubmitting ? "Saving..." : "Save Reference"}
              </Button>
              <Button
                variant="ghost"
                size="md"
                onClick={() => {
                  setShowRefForm(false);
                  setRefError(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}

        {personalRefs.length > 0 && (
          <div className="flex flex-col gap-gutter-sm">
            {personalRefs.map((ref) => {
              const safe = isSafeHttpUrl(ref.url_or_path);
              const label = ref.attribution || ref.url_or_path;
              return (
                <div
                  key={ref.id}
                  className="flex items-center justify-between gap-gutter-sm rounded-md border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md py-gutter-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center gap-gutter-xs">
                      <LinkIcon className="h-3.5 w-3.5 shrink-0 text-dark-secondary" />
                      <Chip variant="placeholder">Personal ref · Not publishable</Chip>
                    </div>
                    {safe ? (
                      <a
                        href={ref.url_or_path}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-full items-center gap-1 text-body-md text-dark-primary hover:underline"
                      >
                        <span className="truncate">{label}</span>
                        <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" />
                      </a>
                    ) : (
                      <span className="block truncate text-body-md text-dark-on-surface-variant">
                        {label}
                      </span>
                    )}
                  </div>
                  <Button
                    variant="icon"
                    size="md"
                    aria-label="Remove reference link"
                    onClick={() => void handleRemoveReference(ref.id)}
                    className="shrink-0 text-dark-on-surface-variant hover:text-dark-error"
                  >
                    <TrashIcon className="h-4 w-4" />
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <SectionHeader title="Form Cues" count={exercise.form_cues.length} />
      {exercise.form_cues.length > 0 ? (
        <Card variant="default">
          <ol className="flex flex-col gap-gutter-sm">
            {exercise.form_cues.map((cue, index) => (
              <li key={`${index}-${cue}`} className="flex items-start gap-gutter-sm">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-dark-primary/60 bg-dark-primary-container font-mono text-mono-sm text-dark-on-primary-container tabular-nums">
                  {index + 1}
                </span>
                <span className="pt-0.5 text-body-md text-dark-on-surface">{cue}</span>
              </li>
            ))}
          </ol>
        </Card>
      ) : (
        <Card variant="low">
          <p className="text-body-md text-dark-on-surface-variant">
            No form cues added yet.
          </p>
        </Card>
      )}

      {mastery && (
        <>
          <SectionHeader title="Mastery & Progression" />
          <MasteryCard mastery={mastery} onSelectExercise={onSelectExercise} />
        </>
      )}

      <SectionHeader
        title="Progressions & Regressions"
        action={
          onOpenSkillTree ? (
            <button
              type="button"
              onClick={() => onOpenSkillTree(exercise.movement_family)}
              className="font-label text-label-sm text-dark-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
            >
              Skill Tree
            </button>
          ) : undefined
        }
      />
      {hasAnyRelation ? (
        <div className="flex flex-col gap-gutter-md">
          <ProgressionStrip
            currentName={exercise.name}
            regressions={regressions.map((item) => item.exercise)}
            progressions={progressions.map((item) => item.exercise)}
            onSelectExercise={onSelectExercise}
          />

          <RelationGroup
            title="Regressions"
            items={regressions}
            onSelectExercise={onSelectExercise}
          />
          <RelationGroup
            title="Progressions"
            items={progressions}
            onSelectExercise={onSelectExercise}
          />
          <RelationGroup
            title="Variations"
            items={variations}
            onSelectExercise={onSelectExercise}
          />
          <RelationGroup
            title="Prerequisites"
            items={prerequisites}
            onSelectExercise={onSelectExercise}
          />
        </div>
      ) : (
        <Card variant="low">
          <p className="text-body-md text-dark-on-surface-variant">
            No linked progressions or regressions yet.
          </p>
        </Card>
      )}

      <SectionHeader
        title="Performance & History"
        action={
          <button
            type="button"
            onClick={onOpenHistory}
            className="font-label text-label-sm text-dark-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
          >
            View History
          </button>
        }
      />

      {history && history.total > 0 ? (
        <MetricStrip
          ariaLabel="Exercise personal bests"
          items={[
            { label: "Logged", value: history.total, tone: "primary" },
            {
              label:
                history.best_duration_seconds !== null && history.best_reps === null
                  ? "Best Hold"
                  : "Best Reps",
              value:
                history.best_duration_seconds !== null && history.best_reps === null
                  ? `${history.best_duration_seconds}s`
                  : (history.best_reps ?? "—"),
              tone: "pr",
            },
            {
              label: "Best Load",
              value: history.best_weight_kg !== null ? `+${history.best_weight_kg} kg` : "BW",
              tone: "secondary",
            },
          ]}
        />
      ) : (
        <Card variant="low">
          <p className="text-body-md text-dark-on-surface-variant">
            No logged sets for this exercise yet.
          </p>
        </Card>
      )}

      <CustomExerciseSheet
        open={editOpen}
        initialExercise={exercise}
        onClose={() => setEditOpen(false)}
        onSaved={(updated) => {
          setExercise(updated);
          onExerciseUpdated(updated);
        }}
      />

      {allExercises && onExerciseMerged && (
        <PlaceholderMergeSheet
          open={mergeOpen}
          source={exercise}
          exercises={allExercises}
          onClose={() => setMergeOpen(false)}
          onMerged={onExerciseMerged}
        />
      )}

      <BottomSheet
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        title="Delete Exercise"
        footer={
          <div className="flex flex-col gap-gutter-sm">
            <Button
              variant="destructive"
              size="lg"
              fullWidth
              disabled={deleting}
              onClick={() => void handleDeleteExercise()}
            >
              {deleting ? "Deleting..." : "Confirm Delete"}
            </Button>
            <Button
              variant="secondary"
              size="md"
              fullWidth
              disabled={deleting}
              onClick={() => setDeleteConfirmOpen(false)}
            >
              Cancel
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-gutter-sm">
          <p className="text-body-md text-dark-on-surface">
            Delete <strong>{exercise.name}</strong>? Exercises referenced by routines or
            past sessions cannot be deleted.
          </p>
          {deleteError && (
            <div
              role="alert"
              className="rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
            >
              {deleteError}
            </div>
          )}
        </div>
      </BottomSheet>
    </div>
  );
}

function RelationGroup({
  title,
  items,
  onSelectExercise,
}: {
  title: string;
  items: readonly ExerciseRelationItem[];
  onSelectExercise: (id: number) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-gutter-xs">
      <div className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
        {title}
      </div>
      <div className="flex flex-col gap-gutter-xs">
        {items.map((item) => (
          <ExerciseRow
            key={item.id}
            exercise={item.exercise}
            onClick={() => onSelectExercise(item.exercise.id)}
          />
        ))}
      </div>
    </div>
  );
}
