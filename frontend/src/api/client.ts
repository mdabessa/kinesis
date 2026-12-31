import createClient, { type Client } from "openapi-fetch";
import type { components, paths } from "./schema";

export type HealthResponse = components["schemas"]["HealthResponse"];

export function createApiClient(
  baseUrl: string = typeof window !== "undefined" ? window.location.origin : "",
): Client<paths> {
  return createClient<paths>({ baseUrl });
}

export async function fetchHealth(
  client: Client<paths> = createApiClient(),
): Promise<HealthResponse> {
  const result = await client.GET("/api/v1/health");
  if (result.data) {
    return result.data;
  }
  const errPayload: unknown = result.error;
  const message =
    errPayload && typeof errPayload === "object"
      ? JSON.stringify(errPayload)
      : `HTTP ${result.response.status}`;
  throw new Error(`Health check failed: ${message}`);
}
