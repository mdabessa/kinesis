import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExerciseSummary } from "../../api/client";
import { DataManagementView } from "./DataManagementView";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const EXERCISES: ExerciseSummary[] = [
  {
    id: 1,
    slug: "archer-pushup",
    name: "Archer Pushup",
    aliases: ["Flexão arqueiro"],
    movement_family: "push",
    measurement_type: "reps_unilateral",
    default_equipment: ["floor"],
    difficulty: 6,
    origin: "system",
    owner_user_id: null,
  },
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("DataManagementView", () => {
  it("runs Calistree dry-run preview, maps unmapped exercise, and commits import", async () => {
    const onDataMutated = vi.fn().mockResolvedValue(undefined);
    const payloads: Record<string, unknown>[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (input instanceof Request) {
        const body = (await input.json()) as Record<string, unknown>;
        payloads.push(body);
        const isDry = Boolean(body["dry_run"]);
        return jsonResponse({
          dry_run: isDry,
          sessions_total: 2,
          sessions_imported: 2,
          sessions_skipped_duplicate: 0,
          sessions_skipped_empty: 0,
          exercises_mapped: isDry ? 1 : 2,
          placeholders_created: isDry ? 1 : 0,
          sets_imported: 6,
          empty_exercise_items_skipped: 3,
          mapped_exercises: [],
          unmapped_exercises: isDry
            ? [
                {
                  source_name: "Flexão arqueiro",
                  inferred_measurement_type: "reps_unilateral",
                  session_count: 2,
                },
              ]
            : [],
          warnings: isDry ? ["1 unmapped exercise will become imported_placeholder"] : [],
        });
      }
      return jsonResponse({});
    });

    render(
      <DataManagementView
        exercises={EXERCISES}
        onBack={vi.fn()}
        onDataMutated={onDataMutated}
      />,
    );

    const fileInput = screen.getByLabelText("Choose Calistree JSON file");
    const sample = new File(
      [JSON.stringify({ sessions: [{ startingTime: 1700000000, sessionContent: [] }] })],
      "calistree.json",
      { type: "application/json" },
    );
    fireEvent.change(fileInput, { target: { files: [sample] } });

    await waitFor(() => {
      expect(screen.getByText("calistree.json")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Preview Import (Dry Run)" }));

    await waitFor(() => {
      expect(screen.getByText("Dry-Run Preview")).toBeInTheDocument();
    });
    expect(payloads[0]?.["dry_run"]).toBe(true);
    expect(screen.getByText("Flexão arqueiro")).toBeInTheDocument();
    expect(screen.getByText("imported_placeholder")).toBeInTheDocument();
    expect(screen.getByText(/1 unmapped exercise/)).toBeInTheDocument();

    // Map unmapped exercise to archer-pushup
    fireEvent.click(screen.getByRole("button", { name: "Map Flexão arqueiro" }));
    const picker = screen.getByRole("dialog", { name: 'Map "Flexão arqueiro"' });
    fireEvent.click(within(picker).getByRole("button", { name: /Archer Pushup/ }));
    expect(screen.getByText("→ archer-pushup")).toBeInTheDocument();

    // Commit import
    fireEvent.click(screen.getByRole("button", { name: "Confirm & Import" }));
    await waitFor(() => {
      expect(screen.getByText("Import Complete")).toBeInTheDocument();
    });
    expect(payloads[1]?.["dry_run"]).toBe(false);
    expect(payloads[1]?.["exercise_mapping"]).toEqual({
      "Flexão arqueiro": "archer-pushup",
    });
    expect(onDataMutated).toHaveBeenCalledTimes(1);
  });

  it("shows inline error for malformed JSON without calling API", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(
      <DataManagementView
        exercises={EXERCISES}
        onBack={vi.fn()}
        onDataMutated={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    const fileInput = screen.getByLabelText("Choose Calistree JSON file");
    const badFile = new File(["{not valid json"], "broken.json", { type: "application/json" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Invalid JSON file");
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("downloads Kinesis backup JSON and runs dry-run + commit restore", async () => {
    const onDataMutated = vi.fn().mockResolvedValue(undefined);
    const createObjectUrl = vi.fn().mockReturnValue("blob:kinesis-backup");
    const revokeObjectUrl = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectUrl });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectUrl });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const restoreBodies: Record<string, unknown>[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = input instanceof Request ? input.method : "GET";

      if (url.includes("/api/v1/backup/export")) {
        return jsonResponse({
          schema_version: 1,
          app: "Kinesis",
          exported_at: "2026-12-31T00:00:00Z",
          equipment_profiles: [],
          exercises: [{ slug: "custom-ex", name: "Custom" }],
          relations: [],
          routines: [{ name: "Upper Pull" }],
          sessions: [{ name: "Pull Day", started_at: "2026-12-30T10:00:00Z" }],
        });
      }
      if (url.includes("/api/v1/backup/import") && method === "POST" && input instanceof Request) {
        const body = (await input.json()) as Record<string, unknown>;
        restoreBodies.push(body);
        const isDry = Boolean(body["dry_run"]);
        return jsonResponse({
          dry_run: isDry,
          schema_version: 1,
          equipment_profiles_created: 0,
          equipment_profiles_skipped: 0,
          exercises_created: 1,
          exercises_skipped: 0,
          media_created: 0,
          media_skipped: 0,
          relations_created: 0,
          relations_skipped: 0,
          routines_created: 1,
          routines_skipped: 0,
          sessions_created: 2,
          sessions_skipped: 1,
          sets_created: 8,
          warnings: [],
        });
      }
      return jsonResponse({});
    });

    render(
      <DataManagementView
        exercises={EXERCISES}
        onBack={vi.fn()}
        onDataMutated={onDataMutated}
      />,
    );

    // Export download
    fireEvent.click(screen.getByRole("button", { name: "Download Backup JSON" }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        "Backup downloaded · 1 sessions · 1 routines · 1 exercises",
      );
    });
    expect(createObjectUrl).toHaveBeenCalledTimes(1);

    // Upload backup JSON -> preview -> confirm restore
    const backupInput = screen.getByLabelText("Choose Kinesis backup JSON file");
    const backupFile = new File(
      [
        JSON.stringify({
          schema_version: 1,
          app: "Kinesis",
          exported_at: "2026-12-31T00:00:00Z",
          sessions: [],
        }),
      ],
      "kinesis-backup-v1.json",
      { type: "application/json" },
    );
    fireEvent.change(backupInput, { target: { files: [backupFile] } });

    await waitFor(() => {
      expect(screen.getByText("kinesis-backup-v1.json")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Preview Restore (Dry Run)" }));
    await waitFor(() => {
      expect(screen.getByText("Dry-Run Preview")).toBeInTheDocument();
    });
    expect(restoreBodies[0]?.["dry_run"]).toBe(true);
    expect(screen.getByLabelText("Backup restore metrics")).toHaveTextContent("2");

    fireEvent.click(screen.getByRole("button", { name: "Confirm & Restore Backup" }));
    await waitFor(() => {
      expect(screen.getByText("Restore Complete")).toBeInTheDocument();
    });
    expect(restoreBodies[1]?.["dry_run"]).toBe(false);
    expect(onDataMutated).toHaveBeenCalledTimes(1);
  });
});
