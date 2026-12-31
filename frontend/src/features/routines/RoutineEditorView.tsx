import { useCallback, useEffect, useRef, useState } from "react";
import {
  createRoutine,
  deleteRoutine,
  duplicateRoutine,
  fetchRoutine,
  updateRoutine,
  type ExerciseSummary,
  type RoutineExerciseInput,
  type RoutineRead,
  type RoutineSummary,
  type WorkoutSection,
} from "../../api/client";
import {
  ArchiveIcon,
  ArrowLeftIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CopyIcon,
  EditIcon,
  PlayIcon,
  PlusIcon,
  TrashIcon,
} from "../../components/Icons";
import { BottomSheet, Button, Card, Chip, EmptyState, SectionHeader } from "../../components/ui";
import { formatMeasurementType } from "../../utils/exerciseLabels";
import {
  defaultTargetsForExercise,
  formatPrescription,
  WEEKDAY_OPTIONS,
  WORKOUT_SECTIONS,
} from "../../utils/routineFormat";
import { ExercisePickerSheet } from "./ExercisePickerSheet";
import {
  RoutineExerciseTargetSheet,
  type DraftRoutineExercise,
} from "./RoutineExerciseTargetSheet";

export interface RoutineEditorViewProps {
  routineId: number | null;
  exercises: readonly ExerciseSummary[];
  onBack: () => void;
  onSaved: (saved: RoutineRead) => void;
  onDuplicated: (copy: RoutineRead) => void;
  onDeleted: (deletedId: number) => void;
  onStartRoutine: (routine: RoutineSummary) => void;
}

function toRoutineSummary(detail: RoutineRead): RoutineSummary {
  return {
    id: detail.id,
    name: detail.name,
    description: detail.description,
    scheduled_weekdays: detail.scheduled_weekdays,
    is_archived: detail.is_archived,
    exercise_count: detail.exercise_count,
    section_counts: detail.section_counts,
    required_equipment: detail.required_equipment ?? [],
    created_at: detail.created_at,
    updated_at: detail.updated_at,
  };
}

export function RoutineEditorView({
  routineId,
  exercises,
  onBack,
  onSaved,
  onDuplicated,
  onDeleted,
  onStartRoutine,
}: RoutineEditorViewProps) {
  const nextKeyRef = useRef(1);
  const allocateKey = () => {
    const key = `draft-${nextKeyRef.current}`;
    nextKeyRef.current += 1;
    return key;
  };

  const [loadedRoutine, setLoadedRoutine] = useState<RoutineRead | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [isArchived, setIsArchived] = useState(false);
  const [items, setItems] = useState<DraftRoutineExercise[]>([]);

  const [loading, setLoading] = useState(routineId !== null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [pickerSection, setPickerSection] = useState<WorkoutSection | null>(null);
  const [editingItem, setEditingItem] = useState<DraftRoutineExercise | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const hydrateFromRoutine = useCallback((routine: RoutineRead) => {
    setLoadedRoutine(routine);
    setName(routine.name);
    setDescription(routine.description);
    setWeekdays(routine.scheduled_weekdays);
    setIsArchived(routine.is_archived);
    setItems(
      routine.exercises.map((item) => ({
        localKey: allocateKey(),
        exercise_id: item.exercise_id,
        exercise: item.exercise,
        section: item.section,
        target_sets: item.target_sets,
        target_reps: item.target_reps,
        target_duration_seconds: item.target_duration_seconds,
        target_weight_kg: item.target_weight_kg,
        target_rest_seconds: item.target_rest_seconds,
        equipment_override: item.equipment_override,
        notes: item.notes,
      })),
    );
  }, []);

  useEffect(() => {
    if (routineId === null) {
      setLoadedRoutine(null);
      setName("");
      setDescription("");
      setWeekdays([]);
      setIsArchived(false);
      setItems([]);
      setLoading(false);
      setLoadError(null);
      setSaveError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setSaveError(null);
    fetchRoutine(routineId)
      .then((detail) => {
        if (cancelled) return;
        hydrateFromRoutine(detail);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : "Failed to load routine.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [routineId, hydrateFromRoutine]);

  const toggleWeekday = (day: number) => {
    setWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b),
    );
  };

  const handleAddExercise = (exercise: ExerciseSummary) => {
    if (!pickerSection) return;
    const defaults = defaultTargetsForExercise(exercise);
    const next: DraftRoutineExercise = {
      localKey: allocateKey(),
      exercise_id: exercise.id,
      exercise,
      section: pickerSection,
      ...defaults,
      equipment_override: null,
      notes: "",
    };
    setItems((prev) => [...prev, next]);
  };

  const moveItemInSection = (section: WorkoutSection, localKey: string, delta: -1 | 1) => {
    setItems((prev) => {
      const sectionItems = prev.filter((item) => item.section === section);
      const index = sectionItems.findIndex((item) => item.localKey === localKey);
      const swapIndex = index + delta;
      if (index < 0 || swapIndex < 0 || swapIndex >= sectionItems.length) {
        return prev;
      }
      const reordered = [...sectionItems];
      const moved = reordered[index]!;
      reordered[index] = reordered[swapIndex]!;
      reordered[swapIndex] = moved;

      let cursor = 0;
      return prev.map((item) => (item.section === section ? reordered[cursor++]! : item));
    });
  };

  const handleRemoveItem = (localKey: string) => {
    setItems((prev) => prev.filter((item) => item.localKey !== localKey));
  };

  const handleUpdateDraftItem = (updated: DraftRoutineExercise) => {
    setItems((prev) => prev.map((item) => (item.localKey === updated.localKey ? updated : item)));
  };

  const buildExercisePayload = (): RoutineExerciseInput[] => {
    const result: RoutineExerciseInput[] = [];
    for (const sec of WORKOUT_SECTIONS) {
      const sectionItems = items.filter((item) => item.section === sec.value);
      sectionItems.forEach((item, index) => {
        result.push({
          exercise_id: item.exercise_id,
          section: sec.value,
          sort_order: index,
          target_sets: item.target_sets,
          target_reps: item.target_reps,
          target_duration_seconds: item.target_duration_seconds,
          target_weight_kg: item.target_weight_kg,
          target_rest_seconds: item.target_rest_seconds,
          equipment_override: item.equipment_override,
          notes: item.notes,
        });
      });
    }
    return result;
  };

  const handleSave = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setSaveError("Routine name is required.");
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      const exercisePayload = buildExercisePayload();
      let saved: RoutineRead;
      if (routineId === null) {
        saved = await createRoutine({
          name: trimmedName,
          description: description.trim(),
          scheduled_weekdays: weekdays,
          exercises: exercisePayload,
        });
      } else {
        saved = await updateRoutine(routineId, {
          name: trimmedName,
          description: description.trim(),
          scheduled_weekdays: weekdays,
          is_archived: isArchived,
          exercises: exercisePayload,
        });
      }
      hydrateFromRoutine(saved);
      onSaved(saved);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save routine.");
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    if (routineId === null) return;
    setSaving(true);
    setSaveError(null);
    try {
      const copy = await duplicateRoutine(routineId);
      onDuplicated(copy);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to duplicate routine.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async () => {
    if (routineId === null) return;
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await updateRoutine(routineId, { is_archived: !isArchived });
      hydrateFromRoutine(updated);
      onSaved(updated);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to update archive status.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (routineId === null) return;
    setDeleting(true);
    setSaveError(null);
    try {
      await deleteRoutine(routineId);
      setDeleteConfirmOpen(false);
      onDeleted(routineId);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to delete routine.");
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col">
        <header className="mb-gutter-md flex items-center gap-gutter-xs border-b border-dark-outline-variant pb-gutter-sm">
          <Button variant="icon" size="md" aria-label="Back to Routines" onClick={onBack}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <span className="font-mono text-mono-sm text-dark-on-surface-variant">Loading...</span>
        </header>
        <Card variant="low" className="py-gutter-xl text-center">
          <p className="font-mono text-mono-sm text-dark-on-surface-variant">
            Loading routine...
          </p>
        </Card>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex flex-col">
        <header className="mb-gutter-md flex items-center gap-gutter-xs border-b border-dark-outline-variant pb-gutter-sm">
          <Button variant="icon" size="md" aria-label="Back to Routines" onClick={onBack}>
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <h1 className="font-display text-headline-md text-dark-on-surface">Routine</h1>
        </header>
        <EmptyState
          title="Could not load routine"
          description={loadError}
          action={
            <Button variant="secondary" size="md" fullWidth onClick={onBack}>
              Back to Routines
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <header className="mb-gutter-md flex items-center justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-sm">
        <div className="flex min-w-0 items-center gap-gutter-xs">
          <Button
            variant="icon"
            size="md"
            aria-label="Back to Routines"
            onClick={onBack}
            className="shrink-0"
          >
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <div className="flex min-w-0 items-center gap-gutter-xs">
            <h1 className="truncate font-display text-headline-md text-dark-on-surface">
              {routineId === null ? "New Routine" : "Edit Routine"}
            </h1>
            {isArchived && <Chip variant="placeholder">Archived</Chip>}
          </div>
        </div>

        {routineId !== null && (
          <div className="flex shrink-0 items-center gap-0.5">
            <Button
              variant="icon"
              size="md"
              aria-label="Duplicate routine"
              disabled={saving}
              onClick={() => void handleDuplicate()}
            >
              <CopyIcon className="h-4 w-4" />
            </Button>
            <Button
              variant="icon"
              size="md"
              aria-label={isArchived ? "Restore routine" : "Archive routine"}
              disabled={saving}
              onClick={() => void handleToggleArchive()}
            >
              <ArchiveIcon className="h-4 w-4" />
            </Button>
            <Button
              variant="icon"
              size="md"
              aria-label="Delete routine"
              disabled={saving}
              onClick={() => setDeleteConfirmOpen(true)}
              className="text-dark-error"
            >
              <TrashIcon className="h-4 w-4" />
            </Button>
          </div>
        )}
      </header>

      {saveError && (
        <div
          role="alert"
          className="mb-gutter-md rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
        >
          {saveError}
        </div>
      )}

      <Card variant="default" className="flex flex-col gap-gutter-md">
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Routine Name
          </span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Upper Pull & Dips"
            className="min-h-11 rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md text-body-lg text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Description (optional)
          </span>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short focus or notes"
            className="min-h-11 rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md text-body-md text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
          />
        </label>

        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Scheduled Weekdays
          </span>
          <div className="flex flex-wrap gap-gutter-xs">
            {WEEKDAY_OPTIONS.map((day) => {
              const active = weekdays.includes(day.value);
              return (
                <button
                  key={day.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleWeekday(day.value)}
                  className={[
                    "min-h-11 rounded-full border px-gutter-md font-label text-label-sm transition-colors duration-tap-feedback ease-tap-feedback",
                    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                    active
                      ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                      : "border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface-variant",
                  ].join(" ")}
                >
                  {day.label}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {WORKOUT_SECTIONS.map((sec) => {
        const sectionItems = items.filter((item) => item.section === sec.value);
        return (
          <section key={sec.value}>
            <SectionHeader
              title={sec.label}
              count={sectionItems.length}
              action={
                <Button
                  variant="ghost"
                  size="md"
                  aria-label={`Add to ${sec.label}`}
                  onClick={() => setPickerSection(sec.value)}
                >
                  <PlusIcon className="h-4 w-4" />
                  Add
                </Button>
              }
            />

            {sectionItems.length === 0 ? (
              <Card variant="low" className="py-gutter-md">
                <p className="text-body-md text-dark-on-surface-variant">
                  No exercises in {sec.label.toLowerCase()} yet.
                </p>
              </Card>
            ) : (
              <div className="flex flex-col gap-gutter-xs">
                {sectionItems.map((item, idx) => (
                  <Card
                    key={item.localKey}
                    variant="default"
                    className="flex flex-col gap-gutter-xs p-gutter-md"
                  >
                    <div className="flex items-start justify-between gap-gutter-sm">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-title text-title-md text-dark-on-surface">
                          {item.exercise.name}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-gutter-xs">
                          <Chip variant="secondary">
                            {formatMeasurementType(item.exercise.measurement_type)}
                          </Chip>
                          <span className="font-mono text-mono-sm text-dark-primary tabular-nums">
                            {formatPrescription({
                              target_sets: item.target_sets,
                              target_reps: item.target_reps,
                              target_duration_seconds: item.target_duration_seconds,
                              target_weight_kg: item.target_weight_kg,
                              target_rest_seconds: item.target_rest_seconds,
                              measurement_type: item.exercise.measurement_type,
                            })}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-0.5 border-t border-dark-outline-variant/60 pt-gutter-xs">
                      <Button
                        variant="icon"
                        size="md"
                        aria-label={`Move ${item.exercise.name} up`}
                        disabled={idx === 0}
                        onClick={() => moveItemInSection(sec.value, item.localKey, -1)}
                      >
                        <ChevronUpIcon className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="icon"
                        size="md"
                        aria-label={`Move ${item.exercise.name} down`}
                        disabled={idx === sectionItems.length - 1}
                        onClick={() => moveItemInSection(sec.value, item.localKey, 1)}
                      >
                        <ChevronDownIcon className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="icon"
                        size="md"
                        aria-label={`Edit ${item.exercise.name} targets`}
                        onClick={() => setEditingItem(item)}
                      >
                        <EditIcon className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="icon"
                        size="md"
                        aria-label={`Remove ${item.exercise.name}`}
                        onClick={() => handleRemoveItem(item.localKey)}
                        className="text-dark-on-surface-variant hover:text-dark-error"
                      >
                        <TrashIcon className="h-4 w-4" />
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>
        );
      })}

      <div className="mt-section flex flex-col gap-gutter-sm">
        <Button
          variant="primary"
          size="lg"
          fullWidth
          disabled={saving}
          onClick={() => void handleSave()}
        >
          {saving ? "Saving..." : "Save Routine"}
        </Button>

        {loadedRoutine && !isArchived && (
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            disabled={saving}
            onClick={() => onStartRoutine(toRoutineSummary(loadedRoutine))}
          >
            <PlayIcon className="h-4 w-4" />
            Start Session
          </Button>
        )}
      </div>

      <ExercisePickerSheet
        open={pickerSection !== null}
        title={
          pickerSection
            ? `Add to ${WORKOUT_SECTIONS.find((s) => s.value === pickerSection)?.label ?? pickerSection}`
            : "Add Exercise"
        }
        exercises={exercises}
        onClose={() => setPickerSection(null)}
        onPick={handleAddExercise}
      />

      <RoutineExerciseTargetSheet
        item={editingItem}
        onClose={() => setEditingItem(null)}
        onSave={handleUpdateDraftItem}
      />

      <BottomSheet
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        title="Delete Routine"
        footer={
          <div className="flex flex-col gap-gutter-sm">
            <Button
              variant="destructive"
              size="lg"
              fullWidth
              disabled={deleting}
              onClick={() => void handleDelete()}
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
        <p className="text-body-md text-dark-on-surface">
          Delete <strong>{name || "this routine"}</strong>? Past workout sessions created from
          this routine will be preserved in your history.
        </p>
      </BottomSheet>
    </div>
  );
}
