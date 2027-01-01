import { ArrowLeftIcon } from "../../components/Icons";
import { Button, Card, Chip } from "../../components/ui";
import { DISCLAIMER_VERSION } from "../../storage/onboardingState";

export interface HealthDisclaimerViewProps {
  accepted: boolean;
  acceptedAt?: string | null;
  onAcknowledge?: () => void;
  onOpenPrivacy: () => void;
  onBack: () => void;
}

const DISCLAIMER_SECTIONS = [
  {
    title: "Not Medical Advice",
    body: "Kinesis is a personal workout logging and planning tool. Nothing in this app—including exercise cues, movement progressions, or recovery metrics—constitutes medical advice, physical therapy, diagnosis, or personalized coaching.",
  },
  {
    title: "Assumption of Risk & Injury Liability",
    body: "Bodyweight strength training, gymnastics skills, parallettes/bar work, and weighted calisthenics carry inherent risks of muscle, tendon, ligament, joint, or fall-related injury. Consult a qualified healthcare professional before starting, modifying, or intensifying your training program.",
  },
  {
    title: "Limits of Automated Progression & Recovery Heuristics",
    body: "Mastery checks, auto-progression suggestions, and weekly volume/readiness indicators are simple rule-based estimates derived from logged sets and RPE. They cannot observe live joint alignment, pain, connective-tissue fatigue, or recovery outside the app. Stop any exercise immediately if you feel sharp joint pain, numbness, or dizziness.",
  },
  {
    title: "No Warranty",
    body: "Kinesis is provided \"as is\" without warranties of any kind, express or implied, regarding fitness outcomes, accuracy of estimated readiness, or injury prevention. You assume full responsibility for exercise selection, loading, and safe training environments.",
  },
];

export function HealthDisclaimerView({
  accepted,
  acceptedAt = null,
  onAcknowledge,
  onOpenPrivacy,
  onBack,
}: HealthDisclaimerViewProps) {
  const formattedAccepted = acceptedAt
    ? (() => {
        const parsed = Date.parse(acceptedAt);
        return Number.isNaN(parsed) ? null : new Date(parsed).toLocaleDateString();
      })()
    : null;

  return (
    <div className="flex min-h-screen justify-center bg-dark-surface text-dark-on-surface">
      <main className="flex w-full max-w-md flex-col px-page-margin pb-gutter-xl pt-gutter-lg">
        <header className="mb-gutter-md flex items-start gap-gutter-xs border-b border-dark-outline-variant pb-gutter-md">
          <Button
            variant="icon"
            size="md"
            aria-label="Back"
            onClick={onBack}
            className="shrink-0"
          >
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <div className="min-w-0 pt-0.5">
            <h1 className="font-display text-headline-lg text-dark-on-surface">
              Health &amp; Injury Disclaimer
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-gutter-xs">
              <Chip variant="secondary" className="font-mono text-mono-sm">
                v{DISCLAIMER_VERSION}
              </Chip>
              {accepted && (
                <Chip variant="primary">
                  {formattedAccepted ? `Acknowledged · ${formattedAccepted}` : "Acknowledged"}
                </Chip>
              )}
            </div>
          </div>
        </header>

        <div className="flex flex-col gap-gutter-sm">
          {DISCLAIMER_SECTIONS.map((section) => (
            <Card key={section.title} variant="default" className="flex flex-col gap-1.5">
              <h2 className="font-headline text-title-md text-dark-on-surface">
                {section.title}
              </h2>
              <p className="text-body-md text-dark-on-surface-variant">{section.body}</p>
            </Card>
          ))}
        </div>

        <footer className="mt-gutter-lg flex flex-col gap-gutter-sm">
          {!accepted && onAcknowledge && (
            <Button variant="primary" size="lg" fullWidth onClick={onAcknowledge}>
              Acknowledge Disclaimer
            </Button>
          )}
          <Button variant="secondary" size="lg" fullWidth onClick={onOpenPrivacy}>
            Read Privacy Policy
          </Button>
          <Button variant="ghost" size="lg" fullWidth onClick={onBack}>
            Back
          </Button>
        </footer>
      </main>
    </div>
  );
}
