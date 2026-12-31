import type { Client } from "openapi-fetch";
import {
  ApiError,
  createApiClient,
  createSession,
  deleteSession,
  type RoutineRead,
  type SessionCreate,
  type SessionExerciseRead,
  type SessionRead,
  type SessionSetRead,
  type SessionSummary,
} from "../api/client";
import type { paths } from "../api/schema";
import { isRepMeasurement, isUnilateralMeasurement } from "../utils/sessionFormat";
import {
  generateClientId,
  type ActiveSessionDraft,
  type OfflineStore,
} from "./offlineDb";

export interface CompleteDraftOptions {
  endedAt: string;
  pausedDurationSeconds: number;
  notes: string;
}

export interface SyncQueueResult {
  synced: SessionRead[];
  deduplicated: number;
  remaining: number;
  failed: number;
}

export function buildOfflineSessionCreatePayload(
  draft: ActiveSessionDraft,
  options: CompleteDraftOptions,
): SessionCreate {
  return {
    routine_id: draft.session.routine_id,
    name: draft.session.name,
    started_at: draft.session.started_at,
    ended_at: options.endedAt,
    paused_duration_seconds: options.pausedDurationSeconds,
    notes: options.notes,
    external_source: "pwa_offline",
    external_id: draft.clientId,
    prefill_sets: false,
    exercises: draft.session.exercises.map((ex, exIdx) => ({
      exercise_id: ex.exercise_id,
      routine_exercise_id: ex.routine_exercise_id,
      section: ex.section,
      sort_order: exIdx,
      notes: ex.notes,
      sets: ex.sets.map((s, setIdx) => ({
        set_order: setIdx + 1,
        reps: s.reps,
        reps_other_side: s.reps_other_side,
        duration_seconds: s.duration_seconds,
        duration_other_side: s.duration_other_side,
        weight_kg: s.weight_kg,
        weight_other_side: s.weight_other_side,
        length_m: s.length_m,
        band_assistance: s.band_assistance,
        tempo: s.tempo,
        rpe: s.rpe,
        is_eccentric: s.is_eccentric,
        is_skipped: s.is_skipped,
        completed_at: s.completed_at,
      })),
    })),
  };
}

export function buildCompletedSummaryFromDraft(
  draft: ActiveSessionDraft,
  options: CompleteDraftOptions,
): SessionSummary {
  const startedMs = Date.parse(draft.session.started_at);
  const endedMs = Date.parse(options.endedAt);
  const activeDuration =
    !Number.isNaN(startedMs) && !Number.isNaN(endedMs)
      ? Math.max(0, Math.floor((endedMs - startedMs) / 1000) - options.pausedDurationSeconds)
      : 0;

  return {
    id: draft.session.id,
    routine_id: draft.session.routine_id,
    name: draft.session.name,
    started_at: draft.session.started_at,
    ended_at: options.endedAt,
    paused_duration_seconds: options.pausedDurationSeconds,
    active_duration_seconds: activeDuration,
    notes: options.notes,
    exercise_count: draft.session.exercise_count,
    total_sets: draft.session.total_sets,
    completed_sets: draft.session.completed_sets,
    is_completed: true,
  };
}

export function buildOfflineSessionFromRoutineOrAdHoc(options: {
  name: string;
  routine: RoutineRead | null;
  routineId: number | null;
}): ActiveSessionDraft {
  const nowIso = new Date().toISOString();
  const baseLocalId = -Math.max(1, Date.now());
  let nextNestedId = baseLocalId - 1;

  const exercises: SessionExerciseRead[] = (options.routine?.exercises ?? []).map(
    (re, idx) => {
      const seId = nextNestedId--;
      const repBased = isRepMeasurement(re.exercise.measurement_type);
      const unilateral = isUnilateralMeasurement(re.exercise.measurement_type);

      const sets: SessionSetRead[] = Array.from({ length: re.target_sets }, (_, setIdx) => ({
        id: nextNestedId--,
        set_order: setIdx + 1,
        reps: repBased ? re.target_reps : null,
        reps_other_side: repBased && unilateral ? re.target_reps : null,
        duration_seconds: repBased ? null : re.target_duration_seconds,
        duration_other_side:
          repBased ? null : unilateral ? re.target_duration_seconds : null,
        weight_kg: re.target_weight_kg,
        weight_other_side: null,
        length_m: null,
        band_assistance: null,
        tempo: null,
        rpe: null,
        is_eccentric: false,
        is_skipped: false,
        completed_at: null,
      }));

      return {
        id: seId,
        exercise_id: re.exercise_id,
        exercise: re.exercise,
        routine_exercise_id: re.id,
        section: re.section,
        sort_order: idx,
        notes: re.notes,
        sets,
      };
    },
  );

  const totalSets = exercises.reduce((sum, ex) => sum + ex.sets.length, 0);

  return {
    clientId: generateClientId(),
    serverSessionId: null,
    focusedIndex: 0,
    dirtyOffline: true,
    updatedAt: nowIso,
    session: {
      id: baseLocalId,
      routine_id: options.routine?.id ?? options.routineId,
      name: options.name,
      started_at: nowIso,
      ended_at: null,
      paused_duration_seconds: 0,
      active_duration_seconds: null,
      notes: "",
      exercise_count: exercises.length,
      total_sets: totalSets,
      completed_sets: 0,
      is_completed: false,
      exercises,
    },
  };
}

export async function syncQueuedSessions(
  store: OfflineStore,
  client: Client<paths> = createApiClient(),
): Promise<SyncQueueResult> {
  const queued = await store.listQueuedSessions();
  const synced: SessionRead[] = [];
  let deduplicated = 0;
  let failed = 0;

  for (const entry of queued) {
    try {
      const created = await createSession(entry.payload, client);
      synced.push(created);
      if (entry.serverSessionId !== null && entry.serverSessionId > 0) {
        await deleteSession(entry.serverSessionId, client).catch(() => {});
      }
      await store.removeQueuedSession(entry.clientId);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // Idempotent duplicate: session already persisted on server
        deduplicated += 1;
        if (entry.serverSessionId !== null && entry.serverSessionId > 0) {
          await deleteSession(entry.serverSessionId, client).catch(() => {});
        }
        await store.removeQueuedSession(entry.clientId);
      } else {
        failed += 1;
        await store.updateQueuedSession({
          ...entry,
          attempts: entry.attempts + 1,
          lastError: err instanceof Error ? err.message : "Sync failed",
        });
      }
    }
  }

  const remainingItems = await store.listQueuedSessions();
  return {
    synced,
    deduplicated,
    remaining: remainingItems.length,
    failed,
  };
}
