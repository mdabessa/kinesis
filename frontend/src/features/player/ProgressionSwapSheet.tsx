import { useEffect, useMemo, useState } from "react";
import {
  fetchExerciseRelations,
  type ExerciseRelationsResponse,
  type ExerciseSummary,
} from "../../api/client";
import { CloseIcon, SearchIcon } from "../../components/Icons";
import { BottomSheet, Button, Card, ExerciseRow } from "../../components/ui";
import { matchesExerciseQuery } from "../../utils/exerciseLabels";

export interface ProgressionSwapSheetProps {
  open: boolean;
  currentExercise: ExerciseSummary | null;
  allExercises: readonly ExerciseSummary[];
  onClose: () => void;
  onSwap: (target: ExerciseSummary) => Promise<void>;
}

export function ProgressionSwapSheet({
  open,
  currentExercise,
  allExercises,
  onClose,
  onSwap,
}: ProgressionSwapSheetProps) {
  const [relations, setRelations] = useState<ExerciseRelationsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [swapping, setSwapping] = useState(false);

  useEffect(() => {
    if (!open || !currentExercise) return;
    let cancelled = false;
    setLoading(true);
    setQuery("");
    fetchExerciseRelations(currentExercise.id)
      .then((res) => {
        if (!cancelled) setRelations(res);
      })
      .catch(() => {
        if (!cancelled) setRelations(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, currentExercise]);

  const searchResults = useMemo(() => {
    if (!currentExercise || !query.trim()) return [];
    return allExercises
      .filter((ex) => ex.id !== currentExercise.id && matchesExerciseQuery(ex, query))
      .slice(0, 12);
  }, [allExercises, currentExercise, query]);

  if (!open || !currentExercise) return null;

  const handleSelect = async (target: ExerciseSummary) => {
    setSwapping(true);
    try {
      await onSwap(target);
      onClose();
    } finally {
      setSwapping(false);
    }
  };

  const groups = [
    { label: "Regressions (Easier)", items: relations?.regressions ?? [] },
    { label: "Progressions (Harder)", items: relations?.progressions ?? [] },
    { label: "Variations", items: relations?.variations ?? [] },
  ].filter((g) => g.items.length > 0);

  return (
    <BottomSheet open onClose={onClose} title="Swap progression">
      <div className="flex flex-col gap-gutter-md">
        <p className="text-body-md text-dark-on-surface-variant">
          Swaps <strong>{currentExercise.name}</strong> in today&apos;s session only — your
          routine template is never modified.
        </p>

        <div className="relative">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dark-on-surface-variant" />
          <input
            type="search"
            aria-label="Search any exercise to swap"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search any exercise..."
            className="min-h-12 w-full rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest pl-10 pr-12 text-body-lg text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
          />
          {query && (
            <Button
              variant="icon"
              size="lg"
              aria-label="Clear swap search"
              onClick={() => setQuery("")}
              className="absolute right-0 top-1/2 -translate-y-1/2 text-dark-on-surface-variant"
            >
              <CloseIcon className="h-4 w-4" />
            </Button>
          )}
        </div>

        {query.trim() ? (
          searchResults.length > 0 ? (
            <div className="flex flex-col gap-gutter-xs">
              {searchResults.map((ex) => (
                <ExerciseRow
                  key={ex.id}
                  exercise={ex}
                  onClick={() => void handleSelect(ex)}
                  className={swapping ? "pointer-events-none opacity-60" : ""}
                />
              ))}
            </div>
          ) : (
            <Card variant="low">
              <p className="text-body-md text-dark-on-surface-variant">
                No exercises match &ldquo;{query}&rdquo;.
              </p>
            </Card>
          )
        ) : loading ? (
          <Card variant="low" className="text-center">
            <p className="font-mono text-mono-sm text-dark-on-surface-variant">
              Loading progressions...
            </p>
          </Card>
        ) : groups.length > 0 ? (
          <div className="flex flex-col gap-gutter-md">
            {groups.map((group) => (
              <div key={group.label} className="flex flex-col gap-gutter-xs">
                <div className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
                  {group.label}
                </div>
                {group.items.map((rel) => (
                  <ExerciseRow
                    key={rel.id}
                    exercise={rel.exercise}
                    onClick={() => void handleSelect(rel.exercise)}
                    className={swapping ? "pointer-events-none opacity-60" : ""}
                  />
                ))}
              </div>
            ))}
          </div>
        ) : (
          <Card variant="low">
            <p className="text-body-md text-dark-on-surface-variant">
              No linked progressions found. Use the search box above to swap to any exercise.
            </p>
          </Card>
        )}
      </div>
    </BottomSheet>
  );
}
