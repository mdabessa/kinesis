import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import {
  exportKinesisBackup,
  importCalistree,
  importKinesisBackup,
  updateCurrentUser,
  type AuthMode,
  type CalistreeExportPayload,
  type CalistreeImportReport,
  type ExerciseMergeReport,
  type ExerciseSummary,
  type KinesisBackupImportReport,
  type KinesisBackupPayload,
  type UserProfileRead,
} from "../../api/client";
import { DownloadIcon, UploadIcon } from "../../components/Icons";
import { Button, Card, Chip, MetricStrip, SectionHeader } from "../../components/ui";
import { formatMeasurementType } from "../../utils/exerciseLabels";
import {
  buildBackupFilename,
  downloadJsonFile,
  readJsonFile,
} from "../../utils/fileHelpers";
import { MediaAttributionsSheet } from "../exercises/MediaAttributionsSheet";
import { PlaceholderMergeSheet } from "../exercises/PlaceholderMergeSheet";
import { ExercisePickerSheet } from "../routines/ExercisePickerSheet";

export interface DataManagementViewProps {
  exercises: readonly ExerciseSummary[];
  publicMode?: boolean;
  currentUser?: UserProfileRead | null;
  onUserUpdated?: (user: UserProfileRead) => void;
  onOpenDisclaimer?: () => void;
  onOpenPrivacy?: () => void;
  onOpenWelcome?: () => void;
  onBack: () => void;
  onDataMutated: () => Promise<void>;
}

function formatAuthModeLabel(mode: AuthMode): string {
  switch (mode) {
    case "cloudflare_access":
      return "Cloudflare Access";
    case "oidc_proxy":
      return "OIDC Proxy";
    case "oidc":
      return "OIDC";
    case "single_user":
      return "Single User";
  }
}

function isCalistreePayload(value: unknown): value is CalistreeExportPayload {
  return (
    value !== null &&
    typeof value === "object" &&
    "sessions" in value &&
    Array.isArray(value.sessions)
  );
}

function isBackupPayload(value: unknown): value is KinesisBackupPayload {
  return (
    value !== null &&
    typeof value === "object" &&
    "schema_version" in value &&
    typeof value.schema_version === "number" &&
    "sessions" in value &&
    Array.isArray(value.sessions)
  );
}

export function DataManagementView({
  exercises,
  publicMode = false,
  currentUser = null,
  onUserUpdated,
  onOpenDisclaimer,
  onOpenPrivacy,
  onOpenWelcome,
  onBack,
  onDataMutated,
}: DataManagementViewProps) {
  // Account profile state
  const [displayNameDraft, setDisplayNameDraft] = useState(currentUser?.display_name ?? "");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayNameDraft(currentUser?.display_name ?? "");
  }, [currentUser?.display_name]);

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault();
    const cleaned = displayNameDraft.trim();
    if (!cleaned) {
      setProfileError("Display name is required.");
      return;
    }
    setProfileBusy(true);
    setProfileError(null);
    setProfileMessage(null);
    try {
      const updated = await updateCurrentUser({ display_name: cleaned });
      onUserUpdated?.(updated);
      setProfileMessage("Display name saved.");
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Failed to update display name.");
    } finally {
      setProfileBusy(false);
    }
  };
  // Calistree import state
  const [calistreeFileName, setCalistreeFileName] = useState<string | null>(null);
  const [calistreePayload, setCalistreePayload] = useState<CalistreeExportPayload | null>(null);
  const [skipEmptyExercises, setSkipEmptyExercises] = useState(true);
  const [skipEmptySessions, setSkipEmptySessions] = useState(true);
  const [exerciseMapping, setExerciseMapping] = useState<Record<string, string>>({});
  const [mappingTargetName, setMappingTargetName] = useState<string | null>(null);
  const [calistreeReport, setCalistreeReport] = useState<CalistreeImportReport | null>(null);
  const [calistreeBusy, setCalistreeBusy] = useState(false);
  const [calistreeError, setCalistreeError] = useState<string | null>(null);

  // Kinesis backup export/restore state
  const [exportBusy, setExportBusy] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const [backupFileName, setBackupFileName] = useState<string | null>(null);
  const [backupPayload, setBackupPayload] = useState<KinesisBackupPayload | null>(null);
  const [backupReport, setBackupReport] = useState<KinesisBackupImportReport | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);

  // Placeholder merge/cleanup state
  const [mergeSource, setMergeSource] = useState<ExerciseSummary | null>(null);
  const [mergeMessage, setMergeMessage] = useState<string | null>(null);
  const [attributionsOpen, setAttributionsOpen] = useState(false);
  const placeholders = exercises.filter((ex) => ex.origin === "imported_placeholder");

  const handlePlaceholderMerged = async (report: ExerciseMergeReport) => {
    setMergeMessage(
      `Merged "${report.source_exercise.name}" into "${report.target_exercise.name}" (${report.relinked_session_exercises} workouts re-linked).`,
    );
    setMergeSource(null);
    await onDataMutated();
  };

  const handleCalistreeFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setCalistreeError(null);
    setCalistreeReport(null);
    setExerciseMapping({});

    try {
      const parsed = await readJsonFile(file);
      if (!isCalistreePayload(parsed)) {
        setCalistreeFileName(null);
        setCalistreePayload(null);
        setCalistreeError('Selected file is not a Calistree export (missing "sessions" array).');
        return;
      }
      setCalistreeFileName(file.name);
      setCalistreePayload(parsed);
    } catch (err) {
      setCalistreeFileName(null);
      setCalistreePayload(null);
      setCalistreeError(err instanceof Error ? err.message : "Failed to read file.");
    }
  };

  const runCalistreeImport = async (dryRun: boolean) => {
    if (!calistreePayload) return;
    setCalistreeBusy(true);
    setCalistreeError(null);
    try {
      const report = await importCalistree({
        payload: calistreePayload,
        dry_run: dryRun,
        skip_empty_exercises: skipEmptyExercises,
        skip_empty_sessions: skipEmptySessions,
        exercise_mapping: exerciseMapping,
      });
      setCalistreeReport(report);
      if (!dryRun) {
        await onDataMutated();
      }
    } catch (err) {
      setCalistreeError(err instanceof Error ? err.message : "Calistree import failed.");
    } finally {
      setCalistreeBusy(false);
    }
  };

  const handleExportBackup = async () => {
    setExportBusy(true);
    setExportError(null);
    setExportMessage(null);
    try {
      const payload = await exportKinesisBackup(false);
      const filename = buildBackupFilename(payload.schema_version);
      downloadJsonFile(payload, filename);
      const sessionsCount = payload.sessions?.length ?? 0;
      const routinesCount = payload.routines?.length ?? 0;
      const exercisesCount = payload.exercises?.length ?? 0;
      setExportMessage(
        `Backup downloaded · ${sessionsCount} sessions · ${routinesCount} routines · ${exercisesCount} exercises`,
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Backup export failed.");
    } finally {
      setExportBusy(false);
    }
  };

  const handleBackupFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBackupError(null);
    setBackupReport(null);

    try {
      const parsed = await readJsonFile(file);
      if (!isBackupPayload(parsed)) {
        setBackupFileName(null);
        setBackupPayload(null);
        setBackupError(
          'Selected file is not a valid Kinesis backup (missing "schema_version" or "sessions").',
        );
        return;
      }
      setBackupFileName(file.name);
      setBackupPayload(parsed);
    } catch (err) {
      setBackupFileName(null);
      setBackupPayload(null);
      setBackupError(err instanceof Error ? err.message : "Failed to read backup file.");
    }
  };

  const runBackupRestore = async (dryRun: boolean) => {
    if (!backupPayload) return;
    setBackupBusy(true);
    setBackupError(null);
    try {
      const report = await importKinesisBackup({
        payload: backupPayload,
        dry_run: dryRun,
      });
      setBackupReport(report);
      if (!dryRun) {
        await onDataMutated();
      }
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : "Backup restore failed.");
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className="flex flex-col">
      <header className="mb-gutter-md flex items-start justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-md">
        <div className="min-w-0">
          <h1 className="font-display text-headline-lg text-dark-on-surface">
            Data &amp; Import
          </h1>
          <p className="mt-0.5 text-body-md text-dark-on-surface-variant">
            Calistree import &amp; Kinesis backups
          </p>
        </div>

        <Button variant="secondary" size="md" onClick={onBack} className="shrink-0">
          Back to History
        </Button>
      </header>

      {currentUser && (
        <>
          <SectionHeader title="Account" className="mt-0" />
          <Card variant="default" className="mb-gutter-md flex flex-col gap-gutter-sm">
            <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
              <div className="min-w-0">
                <div className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
                  Signed in as
                </div>
                <div className="break-all text-body-md text-dark-on-surface">
                  {currentUser.email}
                </div>
              </div>
              <Chip variant={currentUser.multi_user ? "primary" : "secondary"}>
                {formatAuthModeLabel(currentUser.auth_mode)}
              </Chip>
            </div>

            <form
              onSubmit={(e) => void handleSaveProfile(e)}
              className="flex flex-col gap-gutter-sm border-t border-dark-outline-variant/60 pt-gutter-sm"
            >
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
                  Display Name
                </span>
                <input
                  type="text"
                  value={displayNameDraft}
                  onChange={(e) => setDisplayNameDraft(e.target.value)}
                  maxLength={120}
                  required
                  className="min-h-11 rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md text-body-md text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
                />
              </label>

              {profileError && (
                <div
                  role="alert"
                  className="rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
                >
                  {profileError}
                </div>
              )}
              {profileMessage && (
                <p className="text-label-sm text-dark-primary">{profileMessage}</p>
              )}

              <Button type="submit" variant="secondary" size="md" disabled={profileBusy}>
                {profileBusy ? "Saving..." : "Save Name"}
              </Button>
            </form>
          </Card>
        </>
      )}

      <SectionHeader title="Calistree JSON Import" className={currentUser ? undefined : "mt-0"} />
      <Card variant="default" className="flex flex-col gap-gutter-md">
        <p className="text-body-md text-dark-on-surface-variant">
          Upload a Calistree session export to preview mapped exercises, review unmapped
          placeholders, and import idempotently.
        </p>

        <div className="flex flex-col gap-gutter-xs">
          <label
            htmlFor="calistree-file-input"
            className="flex min-h-11 cursor-pointer items-center justify-center gap-gutter-sm rounded-md border border-dark-outline-variant bg-dark-surface-container-high px-gutter-md font-label text-label-md text-dark-on-surface hover:bg-dark-surface-bright"
          >
            <UploadIcon className="h-4 w-4" />
            <span>{calistreeFileName ? "Change Calistree JSON" : "Choose Calistree JSON"}</span>
          </label>
          <input
            id="calistree-file-input"
            type="file"
            accept=".json,application/json"
            aria-label="Choose Calistree JSON file"
            onChange={(e) => void handleCalistreeFileChange(e)}
            className="sr-only"
          />
          <span className="truncate font-mono text-mono-sm text-dark-on-surface-variant">
            {calistreeFileName ?? "No file selected"}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-gutter-xs">
          <button
            type="button"
            aria-pressed={skipEmptyExercises}
            onClick={() => setSkipEmptyExercises((prev) => !prev)}
            className={[
              "min-h-11 rounded-md border px-gutter-sm font-label text-label-sm",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
              skipEmptyExercises
                ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                : "border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface-variant",
            ].join(" ")}
          >
            Skip empty exercises
          </button>
          <button
            type="button"
            aria-pressed={skipEmptySessions}
            onClick={() => setSkipEmptySessions((prev) => !prev)}
            className={[
              "min-h-11 rounded-md border px-gutter-sm font-label text-label-sm",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
              skipEmptySessions
                ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                : "border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface-variant",
            ].join(" ")}
          >
            Skip empty sessions
          </button>
        </div>

        {calistreeError && (
          <div
            role="alert"
            className="rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
          >
            {calistreeError}
          </div>
        )}

        <Button
          variant="primary"
          size="lg"
          fullWidth
          disabled={!calistreePayload || calistreeBusy}
          onClick={() => void runCalistreeImport(true)}
        >
          <UploadIcon className="h-4 w-4" />
          {calistreeBusy ? "Running..." : "Preview Import (Dry Run)"}
        </Button>

        {calistreeReport && (
          <div className="flex flex-col gap-gutter-md border-t border-dark-outline-variant pt-gutter-md">
            <div className="flex items-center justify-between">
              <Chip variant={calistreeReport.dry_run ? "secondary" : "primary"} uppercase>
                {calistreeReport.dry_run ? "Dry-Run Preview" : "Import Complete"}
              </Chip>
              <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                {calistreeReport.exercises_mapped} mapped
              </span>
            </div>

            <MetricStrip
              ariaLabel="Calistree import metrics"
              items={[
                { label: "Sessions", value: calistreeReport.sessions_imported, tone: "primary" },
                { label: "Sets", value: calistreeReport.sets_imported },
                {
                  label: "Placeholders",
                  value: calistreeReport.placeholders_created,
                  tone: calistreeReport.placeholders_created > 0 ? "pr" : "default",
                },
              ]}
            />

            <p className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
              Total: {calistreeReport.sessions_total} · Duplicates skipped:{" "}
              {calistreeReport.sessions_skipped_duplicate} · Empty items skipped:{" "}
              {calistreeReport.empty_exercise_items_skipped}
            </p>

            {calistreeReport.unmapped_exercises.length > 0 && (
              <div className="flex flex-col gap-gutter-xs">
                <div className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
                  Unmapped Exercises ({calistreeReport.unmapped_exercises.length})
                </div>
                {calistreeReport.unmapped_exercises.map((item) => {
                  const mappedSlug = exerciseMapping[item.source_name];
                  return (
                    <div
                      key={item.source_name}
                      className="flex items-center justify-between gap-gutter-sm rounded-md border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md py-gutter-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-title text-title-md text-dark-on-surface">
                          {item.source_name}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-gutter-xs">
                          <Chip variant="placeholder">imported_placeholder</Chip>
                          <span className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                            {formatMeasurementType(item.inferred_measurement_type)} ·{" "}
                            {item.session_count}s
                          </span>
                          {mappedSlug && (
                            <Chip variant="primary">→ {mappedSlug}</Chip>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="secondary"
                          size="md"
                          aria-label={`Map ${item.source_name}`}
                          onClick={() => setMappingTargetName(item.source_name)}
                        >
                          Map
                        </Button>
                        {mappedSlug && (
                          <Button
                            variant="ghost"
                            size="md"
                            aria-label={`Clear mapping for ${item.source_name}`}
                            onClick={() =>
                              setExerciseMapping((prev) => {
                                const next = { ...prev };
                                delete next[item.source_name];
                                return next;
                              })
                            }
                          >
                            Clear
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {calistreeReport.warnings.length > 0 && (
              <div className="flex flex-col gap-1 rounded-md border border-dark-tertiary/40 bg-dark-tertiary-container/40 p-gutter-md">
                <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-tertiary-container">
                  Warnings
                </span>
                <ul className="list-disc pl-4 text-body-md text-dark-on-tertiary-container">
                  {calistreeReport.warnings.map((w, idx) => (
                    <li key={`${idx}-${w}`}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {calistreeReport.dry_run && (
              <Button
                variant="primary"
                size="lg"
                fullWidth
                disabled={calistreeBusy}
                onClick={() => void runCalistreeImport(false)}
              >
                {calistreeBusy ? "Importing..." : "Confirm & Import"}
              </Button>
            )}
          </div>
        )}
      </Card>

      <SectionHeader title="Placeholder Cleanup" count={placeholders.length} />
      <Card variant="default" className="flex flex-col gap-gutter-sm">
        {mergeMessage && (
          <div
            role="status"
            className="rounded-md border border-dark-primary/40 bg-dark-primary-container/40 px-gutter-md py-gutter-sm text-body-md text-dark-on-primary-container"
          >
            {mergeMessage}
          </div>
        )}

        {placeholders.length === 0 ? (
          <p className="text-body-md text-dark-on-surface-variant">
            No imported placeholders remaining — your catalog is clean.
          </p>
        ) : (
          <div className="flex flex-col gap-gutter-xs">
            <p className="text-body-md text-dark-on-surface-variant">
              Merge imported placeholders into canonical exercises to unify workout history and
              auto-map future imports via aliases.
            </p>
            {placeholders.map((placeholder) => (
              <div
                key={placeholder.id}
                className="flex items-center justify-between gap-gutter-sm rounded-md border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md py-gutter-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-headline text-title-md text-dark-on-surface">
                    {placeholder.name}
                  </div>
                  <div className="font-mono text-mono-sm text-dark-on-surface-variant">
                    {formatMeasurementType(placeholder.measurement_type)}
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="md"
                  aria-label={`Merge ${placeholder.name}`}
                  onClick={() => setMergeSource(placeholder)}
                  className="shrink-0"
                >
                  Merge
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <SectionHeader title="Kinesis Backup & Restore" />
      <Card variant="default" className="flex flex-col gap-gutter-md">
        <p className="text-body-md text-dark-on-surface-variant">
          Download a schema-versioned JSON snapshot of all routines, custom/placeholder exercises,
          relations, sessions, and sets, or restore from a previous backup.
        </p>

        <Button
          variant="primary"
          size="lg"
          fullWidth
          disabled={exportBusy}
          onClick={() => void handleExportBackup()}
        >
          <DownloadIcon className="h-4 w-4" />
          {exportBusy ? "Exporting..." : "Download Backup JSON"}
        </Button>

        {exportMessage && (
          <div
            role="status"
            className="rounded-md border border-dark-primary/40 bg-dark-primary-container/40 px-gutter-md py-gutter-sm font-mono text-mono-sm text-dark-on-primary-container tabular-nums"
          >
            {exportMessage}
          </div>
        )}

        {exportError && (
          <div
            role="alert"
            className="rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
          >
            {exportError}
          </div>
        )}

        <div className="flex flex-col gap-gutter-sm border-t border-dark-outline-variant pt-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <label
              htmlFor="backup-file-input"
              className="flex min-h-11 cursor-pointer items-center justify-center gap-gutter-sm rounded-md border border-dark-outline-variant bg-dark-surface-container-high px-gutter-md font-label text-label-md text-dark-on-surface hover:bg-dark-surface-bright"
            >
              <UploadIcon className="h-4 w-4" />
              <span>{backupFileName ? "Change Backup JSON" : "Choose Backup JSON"}</span>
            </label>
            <input
              id="backup-file-input"
              type="file"
              accept=".json,application/json"
              aria-label="Choose Kinesis backup JSON file"
              onChange={(e) => void handleBackupFileChange(e)}
              className="sr-only"
            />
            <span className="truncate font-mono text-mono-sm text-dark-on-surface-variant">
              {backupFileName ?? "No backup file selected"}
            </span>
          </div>

          {backupError && (
            <div
              role="alert"
              className="rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
            >
              {backupError}
            </div>
          )}

          <Button
            variant="secondary"
            size="lg"
            fullWidth
            disabled={!backupPayload || backupBusy}
            onClick={() => void runBackupRestore(true)}
          >
            {backupBusy ? "Checking..." : "Preview Restore (Dry Run)"}
          </Button>

          {backupReport && (
            <div className="flex flex-col gap-gutter-md border-t border-dark-outline-variant/60 pt-gutter-md">
              <div className="flex items-center justify-between">
                <Chip variant={backupReport.dry_run ? "secondary" : "primary"} uppercase>
                  {backupReport.dry_run ? "Dry-Run Preview" : "Restore Complete"}
                </Chip>
                <Chip variant="default" className="font-mono text-mono-sm">
                  v{backupReport.schema_version}
                </Chip>
              </div>

              <MetricStrip
                ariaLabel="Backup restore metrics"
                items={[
                  { label: "Sessions", value: backupReport.sessions_created, tone: "primary" },
                  { label: "Routines", value: backupReport.routines_created },
                  { label: "Exercises", value: backupReport.exercises_created, tone: "secondary" },
                ]}
              />

              <p className="font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                Sets: {backupReport.sets_created} · Relations: {backupReport.relations_created} ·
                Media: {backupReport.media_created} · Skipped duplicates:{" "}
                {backupReport.sessions_skipped +
                  backupReport.routines_skipped +
                  backupReport.exercises_skipped}
              </p>

              {backupReport.warnings.length > 0 && (
                <div className="flex flex-col gap-1 rounded-md border border-dark-tertiary/40 bg-dark-tertiary-container/40 p-gutter-md">
                  <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-tertiary-container">
                    Warnings
                  </span>
                  <ul className="list-disc pl-4 text-body-md text-dark-on-tertiary-container">
                    {backupReport.warnings.map((w, idx) => (
                      <li key={`${idx}-${w}`}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {backupReport.dry_run && (
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={backupBusy}
                  onClick={() => void runBackupRestore(false)}
                >
                  {backupBusy ? "Restoring..." : "Confirm & Restore Backup"}
                </Button>
              )}
            </div>
          )}
        </div>
      </Card>

      <SectionHeader title="Media Licenses & Attributions" />
      <Card variant="default" className="mb-gutter-md flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
          <p className="text-body-md text-dark-on-surface-variant">
            Inspect license and attribution credits for all publishable exercise media.
          </p>
          <Chip variant={publicMode ? "primary" : "secondary"}>
            {publicMode ? "Public Mode" : "Personal Mode"}
          </Chip>
        </div>
        <Button
          variant="secondary"
          size="md"
          fullWidth
          onClick={() => setAttributionsOpen(true)}
        >
          View Licenses & Credits
        </Button>
      </Card>

      {(onOpenDisclaimer || onOpenPrivacy || onOpenWelcome) && (
        <>
          <SectionHeader title="Legal & Onboarding" />
          <Card variant="default" className="mb-gutter-md flex flex-col gap-gutter-sm">
            {onOpenDisclaimer && (
              <Button variant="secondary" size="md" fullWidth onClick={onOpenDisclaimer}>
                Health &amp; Injury Disclaimer
              </Button>
            )}
            {onOpenPrivacy && (
              <Button variant="secondary" size="md" fullWidth onClick={onOpenPrivacy}>
                Privacy Policy
              </Button>
            )}
            {onOpenWelcome && (
              <Button variant="ghost" size="md" fullWidth onClick={onOpenWelcome}>
                Welcome &amp; Onboarding
              </Button>
            )}
          </Card>
        </>
      )}

      <ExercisePickerSheet
        open={mappingTargetName !== null}
        title={mappingTargetName ? `Map "${mappingTargetName}"` : "Map Exercise"}
        exercises={exercises}
        onClose={() => setMappingTargetName(null)}
        onPick={(target) => {
          if (!mappingTargetName) return;
          setExerciseMapping((prev) => ({ ...prev, [mappingTargetName]: target.slug }));
          setMappingTargetName(null);
        }}
      />

      <PlaceholderMergeSheet
        open={mergeSource !== null}
        source={mergeSource}
        exercises={exercises}
        onClose={() => setMergeSource(null)}
        onMerged={handlePlaceholderMerged}
      />

      <MediaAttributionsSheet
        open={attributionsOpen}
        publicMode={publicMode}
        onClose={() => setAttributionsOpen(false)}
      />
    </div>
  );
}
