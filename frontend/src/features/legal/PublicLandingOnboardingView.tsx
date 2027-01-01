import { useState } from "react";
import { createEquipmentProfile, type EquipmentProfileRead } from "../../api/client";
import { ActivityIcon, GitBranchIcon, PlayIcon } from "../../components/Icons";
import { Button, Card, Chip } from "../../components/ui";

interface StarterPreset {
  name: string;
  label: string;
  equipment: string[] | null;
}

const STARTER_PRESETS: readonly StarterPreset[] = [
  { name: "", label: "None / Set up later", equipment: null },
  { name: "Floor Only", label: "Floor Only", equipment: ["floor"] },
  {
    name: "Home Parallettes",
    label: "Home Parallettes",
    equipment: ["floor", "parallettes", "pullup_bar"],
  },
  {
    name: "Park Bar & Dips",
    label: "Park Bar & Dips",
    equipment: ["floor", "pullup_bar", "parallel_bars"],
  },
];

export interface PublicLandingOnboardingViewProps {
  publicMode: boolean;
  unauthenticated?: boolean;
  alreadyCompleted?: boolean;
  existingProfileNames?: readonly string[];
  onOpenDisclaimer: () => void;
  onOpenPrivacy: () => void;
  onSignIn?: () => void;
  onComplete: (options: {
    createdProfile?: EquipmentProfileRead | null;
    presetName?: string | null;
  }) => void;
}

export function PublicLandingOnboardingView({
  publicMode,
  unauthenticated = false,
  alreadyCompleted = false,
  existingProfileNames = [],
  onOpenDisclaimer,
  onOpenPrivacy,
  onSignIn,
  onComplete,
}: PublicLandingOnboardingViewProps) {
  const [selectedPreset, setSelectedPreset] = useState<string>("");
  const [disclaimerChecked, setDisclaimerChecked] = useState<boolean>(alreadyCompleted);
  const [submitting, setSubmitting] = useState(false);

  const handleContinue = async () => {
    if (!disclaimerChecked || submitting) return;
    setSubmitting(true);
    let createdProfile: EquipmentProfileRead | null = null;
    const preset = STARTER_PRESETS.find((item) => item.name === selectedPreset);
    const presetName = preset && preset.equipment ? preset.name : null;

    if (preset && preset.equipment) {
      const exists = existingProfileNames.some(
        (name) => name.trim().toLowerCase() === preset.name.toLowerCase(),
      );
      if (!exists) {
        try {
          createdProfile = await createEquipmentProfile({
            name: preset.name,
            equipment: preset.equipment,
            is_default: true,
          });
        } catch {
          // Non-blocking: user can configure equipment profiles anytime later.
          createdProfile = null;
        }
      }
    }

    setSubmitting(false);
    onComplete({ createdProfile, presetName });
  };

  return (
    <div className="flex min-h-screen justify-center bg-dark-surface text-dark-on-surface">
      <main className="flex w-full max-w-md flex-col gap-gutter-md px-page-margin pb-gutter-xl pt-gutter-xl">
        <header className="flex flex-col gap-gutter-xs border-b border-dark-outline-variant pb-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-xs">
            <Chip variant="secondary">Offline-First PWA</Chip>
            {publicMode && <Chip variant="primary">Public Mode</Chip>}
          </div>
          <h1 className="font-display text-display-lg-mobile text-dark-on-surface">
            Kinesis
          </h1>
          <p className="text-body-lg text-dark-on-surface-variant">
            Calisthenics &amp; Bodyweight Tracker
          </p>
        </header>

        <section className="flex flex-col gap-gutter-sm" aria-label="Highlights">
          <Card variant="default" className="flex items-start gap-gutter-sm">
            <GitBranchIcon className="mt-0.5 h-5 w-5 shrink-0 text-dark-primary" />
            <div>
              <h2 className="font-headline text-title-md text-dark-on-surface">
                Progression Graph &amp; Skill Tree
              </h2>
              <p className="text-body-md text-dark-on-surface-variant">
                Follow regressions, progressions, and tendon-safe mastery checks across every movement branch.
              </p>
            </div>
          </Card>

          <Card variant="default" className="flex items-start gap-gutter-sm">
            <PlayIcon className="mt-0.5 h-5 w-5 shrink-0 text-dark-secondary" />
            <div>
              <h2 className="font-headline text-title-md text-dark-on-surface">
                Chalk-Hand Workout Player
              </h2>
              <p className="text-body-md text-dark-on-surface-variant">
                48px tap targets, wall-clock rest &amp; hold timers, and offline IndexedDB drafts built for parks and gyms.
              </p>
            </div>
          </Card>

          <Card variant="default" className="flex items-start gap-gutter-sm">
            <ActivityIcon className="mt-0.5 h-5 w-5 shrink-0 text-dark-pr-gold" />
            <div>
              <h2 className="font-headline text-title-md text-dark-on-surface">
                Privacy-First &amp; Portable
              </h2>
              <p className="text-body-md text-dark-on-surface-variant">
                Bundled CC0 offline SVG poses, zero trackers, and schema-versioned JSON backup &amp; export.
              </p>
            </div>
          </Card>
        </section>

        {unauthenticated ? (
          <Card variant="focus" className="flex flex-col gap-gutter-sm">
            <p className="text-body-md text-dark-on-surface">
              Sign in through your identity provider to start tracking workouts and sync your routines.
            </p>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={onSignIn ?? (() => window.location.reload())}
            >
              Sign In to Start Training
            </Button>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <Button variant="secondary" size="md" fullWidth onClick={onOpenDisclaimer}>
                Health Disclaimer
              </Button>
              <Button variant="secondary" size="md" fullWidth onClick={onOpenPrivacy}>
                Privacy Policy
              </Button>
            </div>
          </Card>
        ) : (
          <>
            <Card variant="default" className="flex flex-col gap-gutter-sm">
              <div>
                <h2 className="font-headline text-title-md text-dark-on-surface">
                  Starter Equipment Setup
                </h2>
                <p className="text-body-md text-dark-on-surface-variant">
                  Filter exercises and routines to the gear you have today (optional).
                </p>
              </div>
              <div className="grid grid-cols-2 gap-gutter-xs" role="group" aria-label="Starter equipment presets">
                {STARTER_PRESETS.map((preset) => {
                  const active = selectedPreset === preset.name;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedPreset(preset.name)}
                      className={[
                        "min-h-12 rounded-md border px-gutter-sm text-center font-label text-label-md transition-colors duration-tap-feedback ease-tap-feedback",
                        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                        active
                          ? "border-dark-primary bg-dark-primary-container text-dark-on-primary-container"
                          : "border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface-variant hover:bg-dark-surface-container-high hover:text-dark-on-surface",
                      ].join(" ")}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </Card>

            <Card variant="focus" className="flex flex-col gap-gutter-sm">
              <div>
                <h2 className="font-headline text-title-md text-dark-on-surface">
                  Health &amp; Safety Acknowledgment
                </h2>
                <p className="mt-1 text-body-md text-dark-on-surface-variant">
                  Calisthenics and weighted training carry injury risk. Kinesis is not medical advice.
                </p>
              </div>

              <div className="flex flex-wrap gap-gutter-sm">
                <button
                  type="button"
                  onClick={onOpenDisclaimer}
                  className="font-label text-label-sm text-dark-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
                >
                  Health &amp; Injury Disclaimer
                </button>
                <span className="text-dark-outline">·</span>
                <button
                  type="button"
                  onClick={onOpenPrivacy}
                  className="font-label text-label-sm text-dark-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
                >
                  Privacy Policy
                </button>
              </div>

              <label className="flex min-h-12 cursor-pointer items-center gap-gutter-sm rounded-md border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md py-gutter-xs">
                <input
                  type="checkbox"
                  checked={disclaimerChecked}
                  onChange={(e) => setDisclaimerChecked(e.target.checked)}
                  className="h-5 w-5 shrink-0 accent-dark-primary"
                />
                <span className="text-body-md text-dark-on-surface">
                  I understand and accept the Health &amp; Injury Disclaimer
                </span>
              </label>

              <Button
                variant="primary"
                size="lg"
                fullWidth
                disabled={!disclaimerChecked || submitting}
                onClick={() => void handleContinue()}
              >
                {submitting
                  ? "Setting up..."
                  : alreadyCompleted
                    ? "Continue to App"
                    : "Start Training"}
              </Button>
            </Card>
          </>
        )}
      </main>
    </div>
  );
}
