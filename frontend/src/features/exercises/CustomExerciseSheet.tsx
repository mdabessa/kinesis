import { useEffect, useState, type FormEvent } from "react";
import {
  createExercise,
  updateExercise,
  type ExerciseRead,
  type MeasurementType,
} from "../../api/client";
import { MinusIcon, PlusIcon } from "../../components/Icons";
import { BottomSheet, Button } from "../../components/ui";
import {
  EQUIPMENT_OPTIONS,
  isSafeHttpUrl,
  MEASUREMENT_OPTIONS,
  MOVEMENT_FAMILIES,
} from "../../utils/exerciseLabels";

export interface CustomExerciseSheetProps {
  open: boolean;
  initialExercise?: ExerciseRead | null;
  publicMode?: boolean;
  onClose: () => void;
  onSaved: (exercise: ExerciseRead) => void;
}

export function CustomExerciseSheet({
  open,
  initialExercise = null,
  publicMode = false,
  onClose,
  onSaved,
}: CustomExerciseSheetProps) {
  const isEditing = initialExercise !== null;

  const [name, setName] = useState("");
  const [aliasesText, setAliasesText] = useState("");
  const [movementFamily, setMovementFamily] = useState<string>("push");
  const [measurementType, setMeasurementType] = useState<MeasurementType>("reps");
  const [difficulty, setDifficulty] = useState(3);
  const [equipment, setEquipment] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [cuesText, setCuesText] = useState("");
  const [referenceUrl, setReferenceUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialExercise) {
      setName(initialExercise.name);
      setAliasesText(initialExercise.aliases.join(", "));
      setMovementFamily(initialExercise.movement_family ?? "");
      setMeasurementType(initialExercise.measurement_type);
      setDifficulty(initialExercise.difficulty);
      setEquipment(initialExercise.default_equipment);
      setDescription(initialExercise.description);
      setCuesText(initialExercise.form_cues.join("\n"));
      setReferenceUrl("");
    } else {
      setName("");
      setAliasesText("");
      setMovementFamily("push");
      setMeasurementType("reps");
      setDifficulty(3);
      setEquipment([]);
      setDescription("");
      setCuesText("");
      setReferenceUrl("");
    }
    setError(null);
    setSubmitting(false);
  }, [open, initialExercise]);

  const toggleEquipment = (code: string) => {
    setEquipment((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  };

  const handleSubmit = async (event?: FormEvent) => {
    if (event) event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Exercise name is required.");
      return;
    }

    const trimmedRefUrl = publicMode ? "" : referenceUrl.trim();
    if (!isEditing && !publicMode && trimmedRefUrl && !isSafeHttpUrl(trimmedRefUrl)) {
      setError("Reference link must start with http:// or https://.");
      return;
    }

    const aliases = aliasesText
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    const formCues = cuesText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    setSubmitting(true);
    setError(null);
    try {
      let saved: ExerciseRead;
      if (initialExercise) {
        saved = await updateExercise(initialExercise.id, {
          name: trimmedName,
          aliases,
          movement_family: movementFamily || null,
          measurement_type: measurementType,
          difficulty,
          default_equipment: equipment,
          description: description.trim(),
          form_cues: formCues,
        });
      } else {
        saved = await createExercise({
          name: trimmedName,
          aliases,
          movement_family: movementFamily || null,
          measurement_type: measurementType,
          difficulty,
          default_equipment: equipment,
          description: description.trim(),
          form_cues: formCues,
          primary_muscles: [],
          secondary_muscles: [],
          joints: [],
          media: trimmedRefUrl
            ? [
                {
                  media_type: "youtube_ref",
                  url_or_path: trimmedRefUrl,
                  license: "personal_reference",
                  attribution: "",
                  publishable: false,
                  sort_order: 0,
                },
              ]
            : [],
        });
      }
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save exercise.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isEditing ? "Edit Exercise" : "New Custom Exercise"}
      footer={
        <Button
          variant="primary"
          size="lg"
          fullWidth
          disabled={submitting}
          onClick={() => void handleSubmit()}
        >
          {submitting
            ? "Saving..."
            : isEditing
              ? "Save Changes"
              : "Create Exercise"}
        </Button>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-gutter-md">
        {error && (
          <div
            role="alert"
            className="rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
          >
            {error}
          </div>
        )}

        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Name
          </span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Flexão inclinada"
            required
            className="min-h-11 rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md text-body-lg text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Aliases (comma-separated)
          </span>
          <input
            type="text"
            value={aliasesText}
            onChange={(e) => setAliasesText(e.target.value)}
            placeholder="e.g., Incline pushup, Hands-elevated pushup"
            className="min-h-11 rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md text-body-lg text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
          />
        </label>

        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Movement Family
          </span>
          <div className="flex flex-wrap gap-gutter-xs">
            {MOVEMENT_FAMILIES.map((family) => {
              const active = movementFamily === family.value;
              return (
                <button
                  key={family.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMovementFamily(active ? "" : family.value)}
                  className={[
                    "min-h-11 rounded-full border px-gutter-md font-label text-label-sm transition-colors duration-tap-feedback ease-tap-feedback",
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
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Measurement
          </span>
          <div className="flex flex-wrap gap-gutter-xs">
            {MEASUREMENT_OPTIONS.map((option) => {
              const active = measurementType === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMeasurementType(option.value)}
                  className={[
                    "min-h-11 rounded-full border px-gutter-md font-label text-label-sm transition-colors duration-tap-feedback ease-tap-feedback",
                    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                    active
                      ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                      : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant hover:text-dark-on-surface",
                  ].join(" ")}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-gutter-md rounded-md border border-dark-outline-variant bg-dark-surface-container p-gutter-md">
          <div>
            <div className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
              Difficulty
            </div>
            <div className="font-mono text-mono-md text-dark-on-surface tabular-nums">
              Level {difficulty} / 10
            </div>
          </div>
          <div className="flex items-center gap-gutter-sm">
            <Button
              variant="secondary"
              size="md"
              aria-label="Decrease difficulty"
              disabled={difficulty <= 1}
              onClick={() => setDifficulty((prev) => Math.max(1, prev - 1))}
              className="min-w-11 px-0"
            >
              <MinusIcon className="h-4 w-4" />
            </Button>
            <Button
              variant="secondary"
              size="md"
              aria-label="Increase difficulty"
              disabled={difficulty >= 10}
              onClick={() => setDifficulty((prev) => Math.min(10, prev + 1))}
              className="min-w-11 px-0"
            >
              <PlusIcon className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Default Equipment
          </span>
          <div className="flex flex-wrap gap-gutter-xs">
            {EQUIPMENT_OPTIONS.map((item) => {
              const active = equipment.includes(item.value);
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleEquipment(item.value)}
                  className={[
                    "min-h-11 rounded-full border px-gutter-md font-label text-label-sm transition-colors duration-tap-feedback ease-tap-feedback",
                    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                    active
                      ? "border-dark-secondary/60 bg-dark-secondary-container text-dark-on-secondary-container"
                      : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant hover:text-dark-on-surface",
                  ].join(" ")}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Description (optional)
          </span>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief summary of the movement"
            className="rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md py-gutter-sm text-body-md text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
            Form Cues (one per line)
          </span>
          <textarea
            rows={3}
            value={cuesText}
            onChange={(e) => setCuesText(e.target.value)}
            placeholder={"Keep core braced\nControl the lowering phase"}
            className="rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md py-gutter-sm text-body-md text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
          />
        </label>

        {!isEditing && !publicMode && (
          <div className="flex flex-col gap-1">
            <label
              htmlFor="custom-exercise-ref-url"
              className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant"
            >
              Personal Reference Link (YouTube / URL)
            </label>
            <input
              id="custom-exercise-ref-url"
              type="url"
              aria-describedby="custom-exercise-ref-help"
              value={referenceUrl}
              onChange={(e) => setReferenceUrl(e.target.value)}
              placeholder="https://youtube.com/watch?v=..."
              className="min-h-11 rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md text-body-md text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
            />
            <span
              id="custom-exercise-ref-help"
              className="text-label-sm text-dark-on-surface-variant"
            >
              Saved as personal-only (publishable: false), excluded from public mode.
            </span>
          </div>
        )}
      </form>
    </BottomSheet>
  );
}
