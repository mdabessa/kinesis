import type { ExerciseMasteryItem } from "../../api/client";
import { ChevronRightIcon } from "../../components/Icons";
import { Button, Card, Chip } from "../../components/ui";
import {
  formatMasteryStatus,
  formatMasteryTarget,
  masteryChipVariant,
} from "../../utils/masteryFormat";

export interface MasteryCardProps {
  mastery: ExerciseMasteryItem;
  onSelectExercise: (id: number) => void;
}

export function MasteryCard({ mastery, onSelectExercise }: MasteryCardProps) {
  const { criteria, suggestion } = mastery;
  const isMastered = mastery.status === "mastered";

  return (
    <Card
      variant={isMastered ? "focus" : "default"}
      className={[
        "flex flex-col gap-gutter-sm",
        isMastered ? "border-pr-gold/60" : "",
      ].join(" ")}
    >
      <div className="flex items-start justify-between gap-gutter-sm">
        <div className="flex flex-wrap items-center gap-gutter-xs">
          <Chip variant={masteryChipVariant(mastery.status)}>
            {formatMasteryStatus(mastery.status)}
          </Chip>
          {criteria.tendon_protective && (
            <Chip variant="secondary">Tendon-safe</Chip>
          )}
        </div>
        <span className="shrink-0 font-mono text-mono-sm text-dark-on-surface tabular-nums">
          {mastery.qualifying_sessions}/{criteria.required_sessions} clean
        </span>
      </div>

      <div
        role="progressbar"
        aria-label="Mastery progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={mastery.progress_percent}
        className="h-2 w-full overflow-hidden rounded-full border border-dark-outline-variant bg-dark-surface-container-lowest"
      >
        <div
          className={[
            "h-full transition-[width] duration-tap-feedback ease-tap-feedback",
            isMastered ? "bg-pr-gold" : "bg-dark-primary",
          ].join(" ")}
          style={{ width: `${mastery.progress_percent}%` }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-gutter-sm font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
        <span>Target: {formatMasteryTarget(criteria)}</span>
        <span>·</span>
        <span>RPE ≤ {criteria.max_rpe}</span>
        {mastery.total_sessions > 0 && (
          <>
            <span>·</span>
            <span>{mastery.total_sessions} logged</span>
          </>
        )}
      </div>

      <p className="text-body-md text-dark-on-surface">{mastery.guidance}</p>

      {suggestion && (
        <div className="mt-1 flex flex-col gap-gutter-xs rounded-md border border-pr-gold/40 bg-dark-surface-container-low p-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <span className="font-label text-label-sm uppercase tracking-wider text-pr-gold">
              Auto-Progression Ready
            </span>
            <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
              Lv {suggestion.from_exercise.difficulty} → Lv {suggestion.to_exercise.difficulty}
            </span>
          </div>
          <p className="text-body-sm text-dark-on-surface-variant">
            {suggestion.safety_note}
          </p>
          <Button
            variant="secondary"
            size="md"
            fullWidth
            onClick={() => onSelectExercise(suggestion.to_exercise.id)}
            className="mt-1 justify-between"
          >
            <span className="truncate">Review {suggestion.to_exercise.name}</span>
            <ChevronRightIcon className="h-4 w-4 shrink-0" />
          </Button>
        </div>
      )}
    </Card>
  );
}
