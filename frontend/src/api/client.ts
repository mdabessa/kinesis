import createClient, { type Client } from "openapi-fetch";
import type { components, paths } from "./schema";

export type HealthResponse = components["schemas"]["HealthResponse"];
export type AuthMode = components["schemas"]["AuthMode"];
export type UserProfileRead = components["schemas"]["UserProfileRead"];
export type UserProfileUpdate = components["schemas"]["UserProfileUpdate"];
export type EquipmentProfileRead = components["schemas"]["EquipmentProfileRead"];
export type EquipmentProfileCreate = components["schemas"]["EquipmentProfileCreate"];
export type EquipmentProfileUpdate = components["schemas"]["EquipmentProfileUpdate"];
export type EquipmentProfileListResponse = components["schemas"]["EquipmentProfileListResponse"];
export type RoutineListResponse = components["schemas"]["RoutineListResponse"];
export type RoutineSummary = components["schemas"]["RoutineSummary"];
export type RoutineRead = components["schemas"]["RoutineRead"];
export type RoutineCreate = components["schemas"]["RoutineCreate"];
export type RoutineUpdate = components["schemas"]["RoutineUpdate"];
export type RoutineExerciseInput = components["schemas"]["RoutineExerciseInput"];
export type RoutineExerciseRead = components["schemas"]["RoutineExerciseRead"];
export type WorkoutSection = components["schemas"]["WorkoutSection"];
export type SessionListResponse = components["schemas"]["SessionListResponse"];
export type SessionSummary = components["schemas"]["SessionSummary"];
export type SessionRead = components["schemas"]["SessionRead"];
export type SessionCreate = components["schemas"]["SessionCreate"];
export type SessionUpdate = components["schemas"]["SessionUpdate"];
export type SessionCompleteRequest = components["schemas"]["SessionCompleteRequest"];
export type SessionExerciseRead = components["schemas"]["SessionExerciseRead"];
export type SessionExerciseCreate = components["schemas"]["SessionExerciseCreate"];
export type SessionExerciseUpdate = components["schemas"]["SessionExerciseUpdate"];
export type SessionSetRead = components["schemas"]["SessionSetRead"];
export type SessionSetCreate = components["schemas"]["SessionSetCreate"];
export type SessionSetUpdate = components["schemas"]["SessionSetUpdate"];
export type LastPerformedResponse = components["schemas"]["LastPerformedResponse"];
export type ExerciseHistoryEntry = components["schemas"]["ExerciseHistoryEntry"];
export type ExerciseSummary = components["schemas"]["ExerciseSummary"];
export type ExerciseRead = components["schemas"]["ExerciseRead"];
export type ExerciseListResponse = components["schemas"]["ExerciseListResponse"];
export type ExerciseCreate = components["schemas"]["ExerciseCreate"];
export type ExerciseUpdate = components["schemas"]["ExerciseUpdate"];
export type ExerciseMediaCreate = components["schemas"]["ExerciseMediaCreate"];
export type ExerciseMediaRead = components["schemas"]["ExerciseMediaRead"];
export type MediaAttributionItem = components["schemas"]["MediaAttributionItem"];
export type MediaAttributionsResponse = components["schemas"]["MediaAttributionsResponse"];
export type ExerciseMergeRequest = components["schemas"]["ExerciseMergeRequest"];
export type ExerciseMergeReport = components["schemas"]["ExerciseMergeReport"];
export type ExerciseRelationsResponse = components["schemas"]["ExerciseRelationsResponse"];
export type ExerciseRelationItem = components["schemas"]["ExerciseRelationItem"];
export type ExerciseHistoryResponse = components["schemas"]["ExerciseHistoryResponse"];
export type MasteryStatus = components["schemas"]["MasteryStatus"];
export type MasteryCriteria = components["schemas"]["MasteryCriteria"];
export type ProgressionSuggestion = components["schemas"]["ProgressionSuggestion"];
export type ExerciseMasteryItem = components["schemas"]["ExerciseMasteryItem"];
export type MasterySummaryCounts = components["schemas"]["MasterySummaryCounts"];
export type MasteryOverviewResponse = components["schemas"]["MasteryOverviewResponse"];
export type SkillTreeEdge = components["schemas"]["SkillTreeEdge"];
export type SkillTreeResponse = components["schemas"]["SkillTreeResponse"];
export type RecoveryStatus = components["schemas"]["RecoveryStatus"];
export type MuscleVolumeItem = components["schemas"]["MuscleVolumeItem"];
export type JointRecoveryItem = components["schemas"]["JointRecoveryItem"];
export type RecoveryOverviewSummary = components["schemas"]["RecoveryOverviewSummary"];
export type WeeklyRecoveryResponse = components["schemas"]["WeeklyRecoveryResponse"];
export type MeasurementType = components["schemas"]["MeasurementType"];
export type ExerciseOrigin = components["schemas"]["ExerciseOrigin"];
export type MediaType = components["schemas"]["MediaType"];
export type CalistreeExportPayload = components["schemas"]["CalistreeExportPayload"];
export type CalistreeImportRequest = components["schemas"]["CalistreeImportRequest"];
export type CalistreeImportReport = components["schemas"]["CalistreeImportReport"];
export type CalistreeMappedExercise = components["schemas"]["CalistreeMappedExercise"];
export type CalistreeUnmappedExercise = components["schemas"]["CalistreeUnmappedExercise"];
export type KinesisBackupPayload = components["schemas"]["KinesisBackupPayload"];
export type KinesisBackupImportRequest = components["schemas"]["KinesisBackupImportRequest"];
export type KinesisBackupImportReport = components["schemas"]["KinesisBackupImportReport"];

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function createApiClient(
  baseUrl: string = typeof window !== "undefined" ? window.location.origin : "",
): Client<paths> {
  return createClient<paths>({ baseUrl });
}

function formatError(errorPayload: unknown, status: number): string {
  if (errorPayload && typeof errorPayload === "object") {
    if ("detail" in errorPayload && typeof errorPayload.detail === "string") {
      return errorPayload.detail;
    }
    return JSON.stringify(errorPayload);
  }
  return `HTTP ${status}`;
}

export async function fetchHealth(
  client: Client<paths> = createApiClient(),
): Promise<HealthResponse> {
  const result = await client.GET("/api/v1/health");
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Health check failed: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function fetchCurrentUser(
  client: Client<paths> = createApiClient(),
): Promise<UserProfileRead> {
  const result = await client.GET("/api/v1/auth/me");
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to load user profile: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function updateCurrentUser(
  body: UserProfileUpdate,
  client: Client<paths> = createApiClient(),
): Promise<UserProfileRead> {
  const result = await client.PATCH("/api/v1/auth/me", { body });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to update user profile: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function fetchEquipmentProfiles(
  client: Client<paths> = createApiClient(),
): Promise<EquipmentProfileListResponse> {
  const result = await client.GET("/api/v1/equipment-profiles");
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to load equipment profiles: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function createEquipmentProfile(
  body: EquipmentProfileCreate,
  client: Client<paths> = createApiClient(),
): Promise<EquipmentProfileRead> {
  const result = await client.POST("/api/v1/equipment-profiles", { body });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to create equipment profile: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function updateEquipmentProfile(
  profileId: number,
  body: EquipmentProfileUpdate,
  client: Client<paths> = createApiClient(),
): Promise<EquipmentProfileRead> {
  const result = await client.PATCH("/api/v1/equipment-profiles/{profile_id}", {
    params: { path: { profile_id: profileId } },
    body,
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to update equipment profile: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function deleteEquipmentProfile(
  profileId: number,
  client: Client<paths> = createApiClient(),
): Promise<void> {
  const result = await client.DELETE("/api/v1/equipment-profiles/{profile_id}", {
    params: { path: { profile_id: profileId } },
  });
  if (result.response.ok) {
    return;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to delete equipment profile: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function fetchRoutines(
  params: {
    include_archived?: boolean;
    weekday?: number | null;
    equipment_profile_id?: number | null;
  } = {},
  client: Client<paths> = createApiClient(),
): Promise<RoutineListResponse> {
  const result = await client.GET("/api/v1/routines", {
    params: { query: params },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new Error(`Failed to load routines: ${formatError(errPayload, result.response.status)}`);
}

export async function fetchRoutine(
  routineId: number,
  client: Client<paths> = createApiClient(),
): Promise<RoutineRead> {
  const result = await client.GET("/api/v1/routines/{routine_id}", {
    params: { path: { routine_id: routineId } },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new Error(`Failed to load routine: ${formatError(errPayload, result.response.status)}`);
}

export async function createRoutine(
  body: RoutineCreate,
  client: Client<paths> = createApiClient(),
): Promise<RoutineRead> {
  const result = await client.POST("/api/v1/routines", { body });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new Error(`Failed to create routine: ${formatError(errPayload, result.response.status)}`);
}

export async function updateRoutine(
  routineId: number,
  body: RoutineUpdate,
  client: Client<paths> = createApiClient(),
): Promise<RoutineRead> {
  const result = await client.PATCH("/api/v1/routines/{routine_id}", {
    params: { path: { routine_id: routineId } },
    body,
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new Error(`Failed to update routine: ${formatError(errPayload, result.response.status)}`);
}

export async function duplicateRoutine(
  routineId: number,
  name?: string | null,
  client: Client<paths> = createApiClient(),
): Promise<RoutineRead> {
  const result = await client.POST("/api/v1/routines/{routine_id}/duplicate", {
    params: { path: { routine_id: routineId } },
    body: name ? { name } : null,
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new Error(
    `Failed to duplicate routine: ${formatError(errPayload, result.response.status)}`,
  );
}

export async function deleteRoutine(
  routineId: number,
  client: Client<paths> = createApiClient(),
): Promise<void> {
  const result = await client.DELETE("/api/v1/routines/{routine_id}", {
    params: { path: { routine_id: routineId } },
  });
  if (result.response.ok) {
    return;
  }
  const errPayload: unknown = result.error;
  throw new Error(`Failed to delete routine: ${formatError(errPayload, result.response.status)}`);
}

export async function fetchSessions(
  params: {
    routine_id?: number | null;
    status?: ("active" | "completed") | null;
    date_from?: string | null;
    date_to?: string | null;
    limit?: number;
    offset?: number;
  } = {},
  client: Client<paths> = createApiClient(),
): Promise<SessionListResponse> {
  const result = await client.GET("/api/v1/sessions", {
    params: { query: params },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to load sessions: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function createSession(
  body: Partial<SessionCreate>,
  client: Client<paths> = createApiClient(),
): Promise<SessionRead> {
  const result = await client.POST("/api/v1/sessions", {
    body: {
      paused_duration_seconds: 0,
      notes: "",
      prefill_sets: true,
      ...body,
    },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to start session: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function fetchSession(
  sessionId: number,
  client: Client<paths> = createApiClient(),
): Promise<SessionRead> {
  const result = await client.GET("/api/v1/sessions/{session_id}", {
    params: { path: { session_id: sessionId } },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to load session: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function updateSession(
  sessionId: number,
  body: SessionUpdate,
  client: Client<paths> = createApiClient(),
): Promise<SessionRead> {
  const result = await client.PATCH("/api/v1/sessions/{session_id}", {
    params: { path: { session_id: sessionId } },
    body,
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to update session: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function completeSession(
  sessionId: number,
  body?: SessionCompleteRequest | null,
  client: Client<paths> = createApiClient(),
): Promise<SessionRead> {
  const result = await client.POST("/api/v1/sessions/{session_id}/complete", {
    params: { path: { session_id: sessionId } },
    body: body ?? null,
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to complete session: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function deleteSession(
  sessionId: number,
  client: Client<paths> = createApiClient(),
): Promise<void> {
  const result = await client.DELETE("/api/v1/sessions/{session_id}", {
    params: { path: { session_id: sessionId } },
  });
  if (result.response.ok) {
    return;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to delete session: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function addSessionExercise(
  sessionId: number,
  body: SessionExerciseCreate,
  client: Client<paths> = createApiClient(),
): Promise<SessionExerciseRead> {
  const result = await client.POST("/api/v1/sessions/{session_id}/exercises", {
    params: { path: { session_id: sessionId } },
    body,
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to add exercise: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function updateSessionExercise(
  sessionId: number,
  sessionExerciseId: number,
  body: SessionExerciseUpdate,
  client: Client<paths> = createApiClient(),
): Promise<SessionExerciseRead> {
  const result = await client.PATCH(
    "/api/v1/sessions/{session_id}/exercises/{session_exercise_id}",
    {
      params: { path: { session_id: sessionId, session_exercise_id: sessionExerciseId } },
      body,
    },
  );
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to swap exercise: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function deleteSessionExercise(
  sessionId: number,
  sessionExerciseId: number,
  client: Client<paths> = createApiClient(),
): Promise<void> {
  const result = await client.DELETE(
    "/api/v1/sessions/{session_id}/exercises/{session_exercise_id}",
    {
      params: { path: { session_id: sessionId, session_exercise_id: sessionExerciseId } },
    },
  );
  if (result.response.ok) {
    return;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to remove exercise: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function addSessionSet(
  sessionId: number,
  sessionExerciseId: number,
  body: Partial<SessionSetCreate>,
  client: Client<paths> = createApiClient(),
): Promise<SessionSetRead> {
  const result = await client.POST(
    "/api/v1/sessions/{session_id}/exercises/{session_exercise_id}/sets",
    {
      params: { path: { session_id: sessionId, session_exercise_id: sessionExerciseId } },
      body: {
        is_eccentric: false,
        is_skipped: false,
        ...body,
      },
    },
  );
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to add set: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function updateSessionSet(
  sessionId: number,
  sessionExerciseId: number,
  setId: number,
  body: SessionSetUpdate,
  client: Client<paths> = createApiClient(),
): Promise<SessionSetRead> {
  const result = await client.PATCH(
    "/api/v1/sessions/{session_id}/exercises/{session_exercise_id}/sets/{set_id}",
    {
      params: {
        path: {
          session_id: sessionId,
          session_exercise_id: sessionExerciseId,
          set_id: setId,
        },
      },
      body,
    },
  );
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to update set: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function deleteSessionSet(
  sessionId: number,
  sessionExerciseId: number,
  setId: number,
  client: Client<paths> = createApiClient(),
): Promise<void> {
  const result = await client.DELETE(
    "/api/v1/sessions/{session_id}/exercises/{session_exercise_id}/sets/{set_id}",
    {
      params: {
        path: {
          session_id: sessionId,
          session_exercise_id: sessionExerciseId,
          set_id: setId,
        },
      },
    },
  );
  if (result.response.ok) {
    return;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to delete set: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function fetchLastPerformed(
  exerciseId: number,
  excludeSessionId?: number | null,
  client: Client<paths> = createApiClient(),
): Promise<LastPerformedResponse> {
  const result = await client.GET("/api/v1/exercises/{exercise_id}/last-performed", {
    params: {
      path: { exercise_id: exerciseId },
      query: excludeSessionId ? { exclude_session_id: excludeSessionId } : {},
    },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new Error(
    `Failed to load last performed: ${formatError(errPayload, result.response.status)}`,
  );
}

export async function fetchExercises(
  params: {
    q?: string | null;
    movement_family?: string | null;
    equipment?: string | null;
    equipment_profile_id?: number | null;
    origin?: ExerciseOrigin | null;
    measurement_type?: MeasurementType | null;
    min_difficulty?: number | null;
    max_difficulty?: number | null;
    limit?: number;
    offset?: number;
  } = {},
  client: Client<paths> = createApiClient(),
): Promise<ExerciseListResponse> {
  const result = await client.GET("/api/v1/exercises", {
    params: { query: params },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new Error(`Failed to load exercises: ${formatError(errPayload, result.response.status)}`);
}

export async function fetchAllExercises(
  client: Client<paths> = createApiClient(),
): Promise<ExerciseSummary[]> {
  const pageSize = 200;
  const first = await fetchExercises({ limit: pageSize, offset: 0 }, client);
  const all = [...first.items];
  let offset = first.items.length;

  while (offset < first.total && first.items.length > 0) {
    const page = await fetchExercises({ limit: pageSize, offset }, client);
    if (page.items.length === 0) break;
    all.push(...page.items);
    offset += page.items.length;
  }

  return all;
}

export async function fetchExercise(
  exerciseId: number,
  params: { publishable_only?: boolean } = {},
  client: Client<paths> = createApiClient(),
): Promise<ExerciseRead> {
  const result = await client.GET("/api/v1/exercises/{exercise_id}", {
    params: {
      path: { exercise_id: exerciseId },
      query: Object.keys(params).length > 0 ? params : undefined,
    },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new Error(`Failed to load exercise: ${formatError(errPayload, result.response.status)}`);
}

export async function fetchMediaAttributions(
  client: Client<paths> = createApiClient(),
): Promise<MediaAttributionsResponse> {
  const result = await client.GET("/api/v1/media/attributions");
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to load media attributions: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function createExercise(
  body: ExerciseCreate,
  client: Client<paths> = createApiClient(),
): Promise<ExerciseRead> {
  const result = await client.POST("/api/v1/exercises", { body });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new Error(`Failed to create exercise: ${formatError(errPayload, result.response.status)}`);
}

export async function updateExercise(
  exerciseId: number,
  body: ExerciseUpdate,
  client: Client<paths> = createApiClient(),
): Promise<ExerciseRead> {
  const result = await client.PATCH("/api/v1/exercises/{exercise_id}", {
    params: { path: { exercise_id: exerciseId } },
    body,
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new Error(`Failed to update exercise: ${formatError(errPayload, result.response.status)}`);
}

export async function deleteExercise(
  exerciseId: number,
  client: Client<paths> = createApiClient(),
): Promise<void> {
  const result = await client.DELETE("/api/v1/exercises/{exercise_id}", {
    params: { path: { exercise_id: exerciseId } },
  });
  if (result.response.ok) {
    return;
  }
  const errPayload: unknown = result.error;
  throw new Error(`Failed to delete exercise: ${formatError(errPayload, result.response.status)}`);
}

export async function fetchExerciseRelations(
  exerciseId: number,
  client: Client<paths> = createApiClient(),
): Promise<ExerciseRelationsResponse> {
  const result = await client.GET("/api/v1/exercises/{exercise_id}/relations", {
    params: { path: { exercise_id: exerciseId } },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new Error(
    `Failed to load exercise relations: ${formatError(errPayload, result.response.status)}`,
  );
}

export async function addExerciseMedia(
  exerciseId: number,
  body: ExerciseMediaCreate,
  client: Client<paths> = createApiClient(),
): Promise<ExerciseMediaRead> {
  const result = await client.POST("/api/v1/exercises/{exercise_id}/media", {
    params: { path: { exercise_id: exerciseId } },
    body,
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new Error(
    `Failed to add reference link: ${formatError(errPayload, result.response.status)}`,
  );
}

export async function deleteExerciseMedia(
  exerciseId: number,
  mediaId: number,
  client: Client<paths> = createApiClient(),
): Promise<void> {
  const result = await client.DELETE("/api/v1/exercises/{exercise_id}/media/{media_id}", {
    params: { path: { exercise_id: exerciseId, media_id: mediaId } },
  });
  if (result.response.ok) {
    return;
  }
  const errPayload: unknown = result.error;
  throw new Error(
    `Failed to remove reference link: ${formatError(errPayload, result.response.status)}`,
  );
}

export async function mergePlaceholderExercise(
  exerciseId: number,
  body: ExerciseMergeRequest,
  client: Client<paths> = createApiClient(),
): Promise<ExerciseMergeReport> {
  const result = await client.POST("/api/v1/exercises/{exercise_id}/merge", {
    params: { path: { exercise_id: exerciseId } },
    body,
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to merge placeholder: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function fetchExerciseHistory(
  exerciseId: number,
  params: { limit?: number } = {},
  client: Client<paths> = createApiClient(),
): Promise<ExerciseHistoryResponse> {
  const result = await client.GET("/api/v1/exercises/{exercise_id}/history", {
    params: { path: { exercise_id: exerciseId }, query: params },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to load exercise history: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function fetchMasteryOverview(
  params: {
    movement_family?: string | null;
    status?: MasteryStatus | null;
    equipment_profile_id?: number | null;
  } = {},
  client: Client<paths> = createApiClient(),
): Promise<MasteryOverviewResponse> {
  const result = await client.GET("/api/v1/mastery", {
    params: { query: params },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to load mastery overview: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function fetchExerciseMastery(
  exerciseId: number,
  params: { equipment_profile_id?: number | null } = {},
  client: Client<paths> = createApiClient(),
): Promise<ExerciseMasteryItem> {
  const result = await client.GET("/api/v1/exercises/{exercise_id}/mastery", {
    params: { path: { exercise_id: exerciseId }, query: params },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to load exercise mastery: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function fetchSkillTree(
  params: { movement_family?: string | null; equipment_profile_id?: number | null } = {},
  client: Client<paths> = createApiClient(),
): Promise<SkillTreeResponse> {
  const result = await client.GET("/api/v1/mastery/skill-tree", {
    params: { query: params },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to load skill tree: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function fetchWeeklyRecovery(
  params: { days?: number; as_of?: string | null } = {},
  client: Client<paths> = createApiClient(),
): Promise<WeeklyRecoveryResponse> {
  const result = await client.GET("/api/v1/recovery/weekly", {
    params: { query: params },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to load weekly recovery: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function importCalistree(
  body: CalistreeImportRequest,
  client: Client<paths> = createApiClient(),
): Promise<CalistreeImportReport> {
  const result = await client.POST("/api/v1/imports/calistree", { body });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to import Calistree export: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function exportKinesisBackup(
  download: boolean = false,
  client: Client<paths> = createApiClient(),
): Promise<KinesisBackupPayload> {
  const result = await client.GET("/api/v1/backup/export", {
    params: { query: { download } },
  });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to export backup: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}

export async function importKinesisBackup(
  body: KinesisBackupImportRequest,
  client: Client<paths> = createApiClient(),
): Promise<KinesisBackupImportReport> {
  const result = await client.POST("/api/v1/backup/import", { body });
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  throw new ApiError(
    `Failed to restore backup: ${formatError(errPayload, result.response.status)}`,
    result.response.status,
  );
}
