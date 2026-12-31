import { useMemo, useState } from "react";
import type { EquipmentProfileRead, RoutineSummary } from "../../api/client";
import {
  ArchiveIcon,
  CopyIcon,
  EditIcon,
  PlayIcon,
  PlusIcon,
  RoutinesIcon,
} from "../../components/Icons";
import { Button, Card, Chip, EmptyState } from "../../components/ui";
import { routineFitsProfile } from "../../utils/equipmentFilter";
import { formatEquipment } from "../../utils/exerciseLabels";
import { formatWeekdays } from "../../utils/format";
import { WEEKDAY_OPTIONS } from "../../utils/routineFormat";
import { EquipmentProfileBar } from "../equipment/EquipmentProfileBar";

export interface RoutinesListViewProps {
  routines: readonly RoutineSummary[];
  includeArchived: boolean;
  loading: boolean;
  error: string | null;
  startingRoutineId: number | null;
  equipmentProfiles?: readonly EquipmentProfileRead[];
  activeProfileId?: number | null;
  onSelectProfile?: (id: number | null) => void;
  onManageProfiles?: () => void;
  onToggleIncludeArchived: (next: boolean) => void;
  onRetry: () => void;
  onCreateNew: () => void;
  onOpenRoutine: (id: number) => void;
  onStartRoutine: (routine: RoutineSummary) => void;
  onDuplicateRoutine: (routine: RoutineSummary) => Promise<void>;
  onToggleArchiveRoutine: (routine: RoutineSummary) => Promise<void>;
}

export function RoutinesListView({
  routines,
  includeArchived,
  loading,
  error,
  startingRoutineId,
  equipmentProfiles = [],
  activeProfileId = null,
  onSelectProfile,
  onManageProfiles,
  onToggleIncludeArchived,
  onRetry,
  onCreateNew,
  onOpenRoutine,
  onStartRoutine,
  onDuplicateRoutine,
  onToggleArchiveRoutine,
}: RoutinesListViewProps) {
  const [selectedWeekday, setSelectedWeekday] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const activeProfile = useMemo(
    () => equipmentProfiles.find((p) => p.id === activeProfileId) ?? null,
    [equipmentProfiles, activeProfileId],
  );

  const visibleRoutines = useMemo(() => {
    return routines.filter((routine) => {
      if (!includeArchived && routine.is_archived) return false;
      if (selectedWeekday !== null && !routine.scheduled_weekdays.includes(selectedWeekday)) {
        return false;
      }
      if (!routineFitsProfile(routine, activeProfile)) {
        return false;
      }
      return true;
    });
  }, [routines, includeArchived, selectedWeekday, activeProfile]);

  const runAction = async (id: number, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col">
      <header className="mb-gutter-md flex items-center justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-md">
        <div className="min-w-0">
          <div className="flex items-center gap-gutter-sm">
            <h1 className="font-display text-headline-lg text-dark-on-surface">Routines</h1>
            <span className="inline-flex min-w-6 items-center justify-center rounded-full border border-dark-outline-variant bg-dark-surface-container-highest px-gutter-sm font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
              {visibleRoutines.length}
            </span>
          </div>
          <p className="mt-0.5 text-body-md text-dark-on-surface-variant">
            Templates &amp; weekly schedule
          </p>
        </div>

        <Button variant="primary" size="md" onClick={onCreateNew} className="shrink-0">
          <PlusIcon className="h-4 w-4" />
          New Routine
        </Button>
      </header>

      {onManageProfiles && (
        <EquipmentProfileBar
          profiles={equipmentProfiles}
          activeProfileId={activeProfileId}
          onSelectProfile={(id) => onSelectProfile?.(id)}
          onManageProfiles={onManageProfiles}
        />
      )}

      <div
        aria-label="Weekday and archive filters"
        className="mb-gutter-md flex items-center gap-gutter-xs overflow-x-auto pb-1"
      >
        <button
          type="button"
          aria-pressed={selectedWeekday === null}
          onClick={() => setSelectedWeekday(null)}
          className={[
            "min-h-11 shrink-0 rounded-full border px-gutter-md font-label text-label-sm whitespace-nowrap",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
            selectedWeekday === null
              ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
              : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
          ].join(" ")}
        >
          All
        </button>
        {WEEKDAY_OPTIONS.map((day) => {
          const active = selectedWeekday === day.value;
          return (
            <button
              key={day.value}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedWeekday(active ? null : day.value)}
              className={[
                "min-h-11 shrink-0 rounded-full border px-gutter-md font-label text-label-sm whitespace-nowrap",
                "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                active
                  ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                  : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
              ].join(" ")}
            >
              {day.label}
            </button>
          );
        })}

        <button
          type="button"
          aria-pressed={includeArchived}
          onClick={() => onToggleIncludeArchived(!includeArchived)}
          className={[
            "min-h-11 shrink-0 rounded-full border px-gutter-md font-label text-label-sm whitespace-nowrap",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
            includeArchived
              ? "border-dark-tertiary/60 bg-dark-tertiary-container text-dark-on-tertiary-container"
              : "border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface-variant",
          ].join(" ")}
        >
          Archived
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-gutter-md flex items-center justify-between gap-gutter-sm rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
        >
          <span className="min-w-0 truncate">{error}</span>
          <Button variant="secondary" size="md" onClick={onRetry} className="shrink-0">
            Retry
          </Button>
        </div>
      )}

      {loading && routines.length === 0 ? (
        <Card variant="low" className="py-gutter-xl text-center">
          <p className="font-mono text-mono-sm text-dark-on-surface-variant">
            Loading routines...
          </p>
        </Card>
      ) : visibleRoutines.length === 0 ? (
        <EmptyState
          icon={<RoutinesIcon className="h-5 w-5" />}
          title={
            activeProfile !== null
              ? `No routines match ${activeProfile.name}`
              : selectedWeekday !== null
                ? "No routines on this day"
                : "No routines yet"
          }
          description={
            activeProfile !== null
              ? "Try switching to All gear or adding equipment to your active profile."
              : selectedWeekday !== null
                ? "Select another weekday or create a routine scheduled for this day."
                : "Build a structured warm-up, main, and cooldown routine to reuse every week."
          }
          action={
            activeProfile !== null ? (
              <Button
                variant="secondary"
                size="md"
                fullWidth
                onClick={() => {
                  setSelectedWeekday(null);
                  onSelectProfile?.(null);
                }}
              >
                Show all equipment
              </Button>
            ) : selectedWeekday !== null ? (
              <Button
                variant="secondary"
                size="md"
                fullWidth
                onClick={() => setSelectedWeekday(null)}
              >
                Show all days
              </Button>
            ) : (
              <Button variant="primary" size="md" fullWidth onClick={onCreateNew}>
                New Routine
              </Button>
            )
          }
        />
      ) : (
        <div className="flex flex-col gap-gutter-sm" aria-label="Routines list">
          {visibleRoutines.map((routine) => {
            const warmupCount = routine.section_counts["warmup"] ?? 0;
            const mainCount = routine.section_counts["main"] ?? 0;
            const cooldownCount = routine.section_counts["cooldown"] ?? 0;
            const isBusy = busyId === routine.id;
            const isStarting = startingRoutineId === routine.id;

            return (
              <Card key={routine.id} variant="default" className="flex flex-col gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => onOpenRoutine(routine.id)}
                  className="flex w-full flex-col gap-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary rounded-sm"
                >
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <h2 className="truncate font-headline text-title-lg text-dark-on-surface">
                      {routine.name}
                    </h2>
                    {routine.is_archived && <Chip variant="placeholder">Archived</Chip>}
                  </div>
                  <div className="flex flex-wrap items-center gap-gutter-xs">
                    <Chip variant={routine.scheduled_weekdays.length > 0 ? "secondary" : "default"}>
                      {formatWeekdays(routine.scheduled_weekdays)}
                    </Chip>
                    <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                      {routine.exercise_count}{" "}
                      {routine.exercise_count === 1 ? "exercise" : "exercises"}
                    </span>
                  </div>
                  <div className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                    Warm-up {warmupCount} · Main {mainCount} · Cooldown {cooldownCount}
                  </div>
                  {(routine.required_equipment ?? []).length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {(routine.required_equipment ?? []).map((eq) => (
                        <Chip key={eq} variant="default">
                          {formatEquipment(eq)}
                        </Chip>
                      ))}
                    </div>
                  )}
                </button>

                <div className="flex items-center justify-between gap-gutter-sm border-t border-dark-outline-variant/60 pt-gutter-sm">
                  <div className="flex items-center gap-gutter-xs">
                    {!routine.is_archived && (
                      <Button
                        variant="primary"
                        size="md"
                        disabled={isStarting || isBusy}
                        onClick={() => onStartRoutine(routine)}
                      >
                        <PlayIcon className="h-3.5 w-3.5" />
                        {isStarting ? "Starting..." : "Start Session"}
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => onOpenRoutine(routine.id)}
                    >
                      <EditIcon className="h-4 w-4" />
                      Edit
                    </Button>
                  </div>

                  <div className="flex items-center gap-0.5">
                    <Button
                      variant="icon"
                      size="md"
                      aria-label={`Duplicate ${routine.name}`}
                      disabled={isBusy}
                      onClick={() => void runAction(routine.id, () => onDuplicateRoutine(routine))}
                    >
                      <CopyIcon className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="icon"
                      size="md"
                      aria-label={
                        routine.is_archived
                          ? `Restore ${routine.name}`
                          : `Archive ${routine.name}`
                      }
                      disabled={isBusy}
                      onClick={() =>
                        void runAction(routine.id, () => onToggleArchiveRoutine(routine))
                      }
                    >
                      <ArchiveIcon className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
