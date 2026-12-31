import { useMemo, useState } from "react";
import type { ExerciseSummary } from "../../api/client";
import { CloseIcon, SearchIcon } from "../../components/Icons";
import { BottomSheet, Button, EmptyState, ExerciseRow } from "../../components/ui";
import { matchesExerciseQuery, MOVEMENT_FAMILIES } from "../../utils/exerciseLabels";

export interface ExercisePickerSheetProps {
  open: boolean;
  title?: string;
  exercises: readonly ExerciseSummary[];
  onClose: () => void;
  onPick: (exercise: ExerciseSummary) => void;
}

export function ExercisePickerSheet({
  open,
  title = "Add Exercise",
  exercises,
  onClose,
  onPick,
}: ExercisePickerSheetProps) {
  const [query, setQuery] = useState("");
  const [selectedFamily, setSelectedFamily] = useState<string>("all");

  const filtered = useMemo(() => {
    return exercises.filter((ex) => {
      if (selectedFamily !== "all" && ex.movement_family !== selectedFamily) {
        return false;
      }
      return matchesExerciseQuery(ex, query);
    });
  }, [exercises, query, selectedFamily]);

  const handleClose = () => {
    setQuery("");
    setSelectedFamily("all");
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={handleClose} title={title}>
      <div className="flex flex-col gap-gutter-sm">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-on-surface-variant" />
          <input
            type="search"
            aria-label="Search exercises to add"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or alias..."
            className="min-h-11 w-full rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest pl-10 pr-11 text-body-lg text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
          />
          {query && (
            <Button
              variant="icon"
              size="md"
              aria-label="Clear picker search"
              onClick={() => setQuery("")}
              className="absolute right-0 top-1/2 -translate-y-1/2 text-dark-on-surface-variant"
            >
              <CloseIcon className="h-4 w-4" />
            </Button>
          )}
        </div>

        <div className="flex items-center gap-gutter-xs overflow-x-auto pb-1">
          <button
            type="button"
            aria-pressed={selectedFamily === "all"}
            onClick={() => setSelectedFamily("all")}
            className={[
              "min-h-11 shrink-0 rounded-full border px-gutter-md font-label text-label-sm whitespace-nowrap",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
              selectedFamily === "all"
                ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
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
                  "min-h-11 shrink-0 rounded-full border px-gutter-md font-label text-label-sm whitespace-nowrap",
                  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                  active
                    ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                    : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant",
                ].join(" ")}
              >
                {family.label}
              </button>
            );
          })}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="No exercises match"
            description="Try a different search term or movement family filter."
          />
        ) : (
          <div className="flex flex-col gap-gutter-xs">
            {filtered.map((exercise) => (
              <ExerciseRow
                key={exercise.id}
                exercise={exercise}
                onClick={() => {
                  onPick(exercise);
                  handleClose();
                }}
              />
            ))}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
