import type { ProgressionSuggestion } from "../../api/client";
import { ChevronRightIcon } from "../../components/Icons";
import { Button, Card, Chip, SectionHeader } from "../../components/ui";

export interface ProgressionSuggestionsSectionProps {
  suggestions: readonly ProgressionSuggestion[];
  onOpenExercise: (id: number) => void;
}

export function ProgressionSuggestionsSection({
  suggestions,
  onOpenExercise,
}: ProgressionSuggestionsSectionProps) {
  if (suggestions.length === 0) {
    return null;
  }

  const visible = suggestions.slice(0, 3);

  return (
    <section aria-label="Progression suggestions">
      <SectionHeader title="Ready to Progress" count={suggestions.length} />
      <div className="flex flex-col gap-gutter-sm">
        {visible.map((suggestion) => (
          <Card
            key={`${suggestion.from_exercise.id}-${suggestion.to_exercise.id}`}
            variant="default"
            className="flex flex-col gap-gutter-sm border-pr-gold/40"
          >
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-xs">
                <Chip variant="pr" uppercase>
                  Ready
                </Chip>
                {suggestion.tendon_protective && (
                  <Chip variant="secondary">Tendon-safe</Chip>
                )}
              </div>
              <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                Lv {suggestion.from_exercise.difficulty} → Lv {suggestion.to_exercise.difficulty}
              </span>
            </div>

            <div className="min-w-0">
              <div className="truncate font-headline text-title-md text-dark-on-surface">
                {suggestion.from_exercise.name} → {suggestion.to_exercise.name}
              </div>
              <div className="mt-0.5 font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                {suggestion.qualifying_sessions}/{suggestion.required_sessions} clean · RPE ≤{" "}
                {suggestion.max_rpe}
              </div>
            </div>

            <p className="text-body-sm text-dark-on-surface-variant">
              {suggestion.safety_note}
            </p>

            <Button
              variant="secondary"
              size="md"
              fullWidth
              onClick={() => onOpenExercise(suggestion.to_exercise.id)}
              className="justify-between"
            >
              <span className="truncate">Review {suggestion.to_exercise.name}</span>
              <ChevronRightIcon className="h-4 w-4 shrink-0" />
            </Button>
          </Card>
        ))}
      </div>
    </section>
  );
}
