import { useMemo, useState } from "react";
import type {
  EquipmentProfileRead,
  ExerciseMasteryItem,
  ExerciseOrigin,
  ExerciseRead,
  ExerciseSummary,
} from "../../api/client";
import { CloseIcon, ExercisesIcon, GitBranchIcon, PlusIcon, SearchIcon } from "../../components/Icons";
import { Button, Card, EmptyState, ExerciseRow } from "../../components/ui";
import { exerciseFitsProfile } from "../../utils/equipmentFilter";
import {
  matchesExerciseQuery,
  MOVEMENT_FAMILIES,
  QUICK_EQUIPMENT_FILTERS,
} from "../../utils/exerciseLabels";
import { EquipmentProfileBar } from "../equipment/EquipmentProfileBar";
import { CustomExerciseSheet } from "./CustomExerciseSheet";

export interface ExerciseLibraryViewProps {
  exercises: readonly ExerciseSummary[];
  loading: boolean;
  error: string | null;
  equipmentProfiles?: readonly EquipmentProfileRead[];
  activeProfileId?: number | null;
  masteryByExerciseId?: ReadonlyMap<number, ExerciseMasteryItem>;
  publicMode?: boolean;
  onSelectProfile?: (id: number | null) => void;
  onManageProfiles?: () => void;
  onRetry: () => void;
  onSelectExercise: (id: number) => void;
  onExerciseCreated: (created: ExerciseRead) => void;
  onOpenSkillTree?: () => void;
}

export function ExerciseLibraryView({
  exercises,
  loading,
  error,
  equipmentProfiles = [],
  activeProfileId = null,
  masteryByExerciseId,
  publicMode = false,
  onSelectProfile,
  onManageProfiles,
  onRetry,
  onSelectExercise,
  onExerciseCreated,
  onOpenSkillTree,
}: ExerciseLibraryViewProps) {
  const [query, setQuery] = useState("");
  const [selectedFamily, setSelectedFamily] = useState<string>("all");
  const [selectedEquipment, setSelectedEquipment] = useState<string | null>(null);
  const [selectedOrigin, setSelectedOrigin] = useState<ExerciseOrigin | null>(null);
  const [masteredOnly, setMasteredOnly] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const activeProfile = useMemo(
    () => equipmentProfiles.find((p) => p.id === activeProfileId) ?? null,
    [equipmentProfiles, activeProfileId],
  );

  const hasActiveFilters =
    query.trim().length > 0 ||
    selectedFamily !== "all" ||
    selectedEquipment !== null ||
    selectedOrigin !== null ||
    masteredOnly ||
    activeProfile !== null;

  const filteredExercises = useMemo(() => {
    return exercises.filter((ex) => {
      if (!exerciseFitsProfile(ex, activeProfile)) {
        return false;
      }
      if (selectedFamily !== "all" && ex.movement_family !== selectedFamily) {
        return false;
      }
      if (selectedEquipment && !ex.default_equipment.includes(selectedEquipment)) {
        return false;
      }
      if (selectedOrigin && ex.origin !== selectedOrigin) {
        return false;
      }
      if (masteredOnly && masteryByExerciseId?.get(ex.id)?.status !== "mastered") {
        return false;
      }
      return matchesExerciseQuery(ex, query);
    });
  }, [
    exercises,
    activeProfile,
    query,
    selectedFamily,
    selectedEquipment,
    selectedOrigin,
    masteredOnly,
    masteryByExerciseId,
  ]);

  const clearFilters = () => {
    setQuery("");
    setSelectedFamily("all");
    setSelectedEquipment(null);
    setSelectedOrigin(null);
    setMasteredOnly(false);
    onSelectProfile?.(null);
  };

  return (
    <div className="flex flex-col">
      <header className="mb-gutter-md flex items-center justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-md">
        <div className="min-w-0">
          <div className="flex items-center gap-gutter-sm">
            <h1 className="font-display text-headline-lg text-dark-on-surface">
              Exercises
            </h1>
            <span className="inline-flex min-w-6 items-center justify-center rounded-full border border-dark-outline-variant bg-dark-surface-container-highest px-gutter-sm font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
              {hasActiveFilters ? `${filteredExercises.length}/${exercises.length}` : exercises.length}
            </span>
          </div>
          <p className="mt-0.5 text-body-md text-dark-on-surface-variant">
            Catalog, aliases &amp; progressions
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-gutter-xs">
          {onOpenSkillTree && (
            <Button
              variant="secondary"
              size="md"
              onClick={onOpenSkillTree}
              className="shrink-0"
            >
              <GitBranchIcon className="h-4 w-4" />
              Skill Tree
            </Button>
          )}
          <Button
            variant="primary"
            size="md"
            onClick={() => setCreateOpen(true)}
            className="shrink-0"
          >
            <PlusIcon className="h-4 w-4" />
            New Custom
          </Button>
        </div>
      </header>

      {onManageProfiles && (
        <EquipmentProfileBar
          profiles={equipmentProfiles}
          activeProfileId={activeProfileId}
          onSelectProfile={(id) => onSelectProfile?.(id)}
          onManageProfiles={onManageProfiles}
        />
      )}

      <div className="relative mb-gutter-sm">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-on-surface-variant" />
        <input
          type="search"
          aria-label="Search exercises"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, slug, or alias..."
          className="min-h-11 w-full rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest pl-10 pr-11 text-body-lg text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
        />
        {query && (
          <Button
            variant="icon"
            size="md"
            aria-label="Clear search"
            onClick={() => setQuery("")}
            className="absolute right-0 top-1/2 -translate-y-1/2 text-dark-on-surface-variant"
          >
            <CloseIcon className="h-4 w-4" />
          </Button>
        )}
      </div>

      <div
        aria-label="Movement family filters"
        className="mb-gutter-xs flex items-center gap-gutter-xs overflow-x-auto pb-1"
      >
        <button
          type="button"
          aria-pressed={selectedFamily === "all"}
          onClick={() => setSelectedFamily("all")}
          className={[
            "min-h-11 shrink-0 rounded-full border px-gutter-md font-label text-label-sm transition-colors duration-tap-feedback ease-tap-feedback whitespace-nowrap",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
            selectedFamily === "all"
              ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
              : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant hover:text-dark-on-surface",
          ].join(" ")}
        >
          All
        </button>
        {MOVEMENT_FAMILIES.map((family) => {
          const active = selectedFamily === family.value;
          return (
            <button
              key={family.value}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedFamily(family.value)}
              className={[
                "min-h-11 shrink-0 rounded-full border px-gutter-md font-label text-label-sm transition-colors duration-tap-feedback ease-tap-feedback whitespace-nowrap",
                "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                active
                  ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                  : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant hover:text-dark-on-surface",
              ].join(" ")}
            >
              {family.label}
            </button>
          );
        })}
      </div>

      <div
        aria-label="Equipment and origin filters"
        className="mb-gutter-md flex items-center gap-gutter-xs overflow-x-auto pb-1"
      >
        {QUICK_EQUIPMENT_FILTERS.map((eq) => {
          const active = selectedEquipment === eq.value;
          return (
            <button
              key={eq.value}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedEquipment(active ? null : eq.value)}
              className={[
                "min-h-11 shrink-0 rounded-full border px-gutter-md font-label text-label-sm transition-colors duration-tap-feedback ease-tap-feedback whitespace-nowrap",
                "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                active
                  ? "border-dark-secondary/60 bg-dark-secondary-container text-dark-on-secondary-container"
                  : "border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface-variant hover:text-dark-on-surface",
              ].join(" ")}
            >
              {eq.label}
            </button>
          );
        })}

        <button
          type="button"
          aria-pressed={selectedOrigin === "imported_placeholder"}
          onClick={() =>
            setSelectedOrigin((prev) =>
              prev === "imported_placeholder" ? null : "imported_placeholder",
            )
          }
          className={[
            "min-h-11 shrink-0 rounded-full border px-gutter-md font-label text-label-sm transition-colors duration-tap-feedback ease-tap-feedback whitespace-nowrap",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
            selectedOrigin === "imported_placeholder"
              ? "border-dark-tertiary/60 bg-dark-tertiary-container text-dark-on-tertiary-container"
              : "border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface-variant hover:text-dark-on-surface",
          ].join(" ")}
        >
          Placeholders
        </button>

        <button
          type="button"
          aria-pressed={selectedOrigin === "user_custom"}
          onClick={() =>
            setSelectedOrigin((prev) => (prev === "user_custom" ? null : "user_custom"))
          }
          className={[
            "min-h-11 shrink-0 rounded-full border px-gutter-md font-label text-label-sm transition-colors duration-tap-feedback ease-tap-feedback whitespace-nowrap",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
            selectedOrigin === "user_custom"
              ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
              : "border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface-variant hover:text-dark-on-surface",
          ].join(" ")}
        >
          Custom
        </button>

        {masteryByExerciseId && (
          <button
            type="button"
            aria-pressed={masteredOnly}
            onClick={() => setMasteredOnly((prev) => !prev)}
            className={[
              "min-h-11 shrink-0 rounded-full border px-gutter-md font-label text-label-sm transition-colors duration-tap-feedback ease-tap-feedback whitespace-nowrap",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
              masteredOnly
                ? "border-pr-gold bg-pr-gold text-on-pr-gold"
                : "border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface-variant hover:text-dark-on-surface",
            ].join(" ")}
          >
            Mastered
          </button>
        )}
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

      {loading && exercises.length === 0 ? (
        <Card variant="low" className="py-gutter-xl text-center">
          <p className="font-mono text-mono-sm text-dark-on-surface-variant">
            Loading exercises...
          </p>
        </Card>
      ) : filteredExercises.length === 0 ? (
        <EmptyState
          icon={<ExercisesIcon className="h-5 w-5" />}
          title={hasActiveFilters ? "No matching exercises" : "No exercises loaded"}
          description={
            hasActiveFilters
              ? "Try another search term or clear your active filters."
              : "Seed the catalog or create a custom exercise to get started."
          }
          action={
            hasActiveFilters ? (
              <Button variant="secondary" size="md" fullWidth onClick={clearFilters}>
                Clear filters
              </Button>
            ) : (
              <Button
                variant="primary"
                size="md"
                fullWidth
                onClick={() => setCreateOpen(true)}
              >
                New Custom Exercise
              </Button>
            )
          }
        />
      ) : (
        <div className="flex flex-col gap-gutter-sm" aria-label="Exercise list">
          {filteredExercises.map((exercise) => (
            <ExerciseRow
              key={exercise.id}
              exercise={exercise}
              masteryStatus={masteryByExerciseId?.get(exercise.id)?.status}
              onClick={() => onSelectExercise(exercise.id)}
            />
          ))}
        </div>
      )}

      <CustomExerciseSheet
        open={createOpen}
        publicMode={publicMode}
        onClose={() => setCreateOpen(false)}
        onSaved={onExerciseCreated}
      />
    </div>
  );
}
