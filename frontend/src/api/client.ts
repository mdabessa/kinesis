import createClient, { type Client } from "openapi-fetch";
import type { components, paths } from "./schema";

export type HealthResponse = components["schemas"]["HealthResponse"];
export type RoutineListResponse = components["schemas"]["RoutineListResponse"];
export type RoutineSummary = components["schemas"]["RoutineSummary"];
export type SessionListResponse = components["schemas"]["SessionListResponse"];
export type SessionSummary = components["schemas"]["SessionSummary"];
export type SessionRead = components["schemas"]["SessionRead"];
export type SessionCreate = components["schemas"]["SessionCreate"];

export function createApiClient(
  baseUrl: string = typeof window !== "undefined" ? window.location.origin : "",
): Client<paths> {
  return createClient<paths>({ baseUrl });
}

function formatError(errorPayload: unknown, status: number): string {
  if (errorPayload && typeof errorPayload === "object") {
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
  throw new Error(`Health check failed: ${formatError(errPayload, result.response.status)}`);
}

export async function fetchRoutines(
  params: { include_archived?: boolean; weekday?: number | null } = {},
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
  throw new Error(`Failed to load sessions: ${formatError(errPayload, result.response.status)}`);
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
  throw new Error(`Failed to start session: ${formatError(errPayload, result.response.status)}`);
}
