import { ArrowLeftIcon } from "../../components/Icons";
import { Button, Card, Chip } from "../../components/ui";

export interface PrivacyPolicyViewProps {
  publicMode?: boolean;
  onOpenDisclaimer: () => void;
  onBack: () => void;
}

export function PrivacyPolicyView({
  publicMode = false,
  onOpenDisclaimer,
  onBack,
}: PrivacyPolicyViewProps) {
  const sections = [
    {
      title: "Data Stored",
      body: "Kinesis stores only the data needed to run your training log: your account email and display name, equipment profiles, routines, workout sessions and sets, custom or imported exercises, and any personal notes you enter.",
    },
    {
      title: "Local Browser Storage",
      body: "To stay reliable offline at parks and gyms, active workout drafts and pending completed sessions are saved locally in your browser's IndexedDB. Onboarding completion and health disclaimer acknowledgment are stored in localStorage on your device.",
    },
    {
      title: "Authentication & Passwords",
      body: "In multi-user mode, sign-in is handled by your configured edge or identity provider (such as Cloudflare Access or OIDC). Kinesis never collects, processes, or stores account passwords.",
    },
    {
      title: "Media & Zero Third-Party Tracking",
      body: publicMode
        ? "Kinesis contains no advertising pixels, analytics SDKs, or behavioral trackers. In public mode, only publishable assets with license and attribution metadata are served, and private external video reference links are disabled."
        : "Kinesis contains no advertising pixels, analytics SDKs, or behavioral trackers. Built-in pose illustrations are bundled locally as offline SVGs. Personal reference links you add stay scoped to your account and are excluded when public mode is enabled.",
    },
    {
      title: "Data Export & Deletion",
      body: "You can export a complete schema-versioned JSON backup of your training data anytime from Data & Import. Routines, workout sessions, equipment profiles, and custom exercises can be deleted directly inside the app.",
    },
  ];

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
              Privacy Policy
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-gutter-xs">
              <Chip variant="primary">No Ads · No Trackers</Chip>
              {publicMode && <Chip variant="secondary">Public Mode</Chip>}
            </div>
          </div>
        </header>

        <div className="flex flex-col gap-gutter-sm">
          {sections.map((section) => (
            <Card key={section.title} variant="default" className="flex flex-col gap-1.5">
              <h2 className="font-headline text-title-md text-dark-on-surface">
                {section.title}
              </h2>
              <p className="text-body-md text-dark-on-surface-variant">{section.body}</p>
            </Card>
          ))}
        </div>

        <footer className="mt-gutter-lg flex flex-col gap-gutter-sm">
          <Button variant="secondary" size="lg" fullWidth onClick={onOpenDisclaimer}>
            Read Health Disclaimer
          </Button>
          <Button variant="ghost" size="lg" fullWidth onClick={onBack}>
            Back
          </Button>
        </footer>
      </main>
    </div>
  );
}
