import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiClient, type SessionRead } from "../api/client";
import {
  createIndexedDbStore,
  createMemoryOfflineStore,
  type ActiveSessionDraft,
  type QueuedCompletedSession,
} from "./offlineDb";
import {
  buildCompletedSummaryFromDraft,
  buildOfflineSessionCreatePayload,
  syncQueuedSessions,
} from "./offlineSync";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createFakeIdbFactory(): IDBFactory {
  const stores = new Map<string, Map<string, unknown>>();
  const keyPaths = new Map<string, string>();

  function makeReq<T>(run: () => T) {
    const req: {
      result: T | undefined;
      error: Error | null;
      onsuccess: ((ev: Event) => void) | null;
      onerror: ((ev: Event) => void) | null;
    } = {
      result: undefined,
      error: null,
      onsuccess: null,
      onerror: null,
    };
    queueMicrotask(() => {
      try {
        req.result = run();
        req.onsuccess?.(new Event("success"));
      } catch (err) {
        req.error = err instanceof Error ? err : new Error(String(err));
        req.onerror?.(new Event("error"));
      }
    });
    return req as unknown as IDBRequest<T>;
  }

  const fakeDb = {
    objectStoreNames: {
      contains: (name: string) => stores.has(name),
    },
    createObjectStore: (name: string, opts?: { keyPath?: string }) => {
      stores.set(name, new Map());
      if (opts?.keyPath) keyPaths.set(name, opts.keyPath);
      return {} as IDBObjectStore;
    },
    transaction: (storeName: string) => {
      const tx: {
        oncomplete: (() => void) | null;
        onerror: (() => void) | null;
        error: Error | null;
        objectStore: (name: string) => IDBObjectStore;
      } = {
        oncomplete: null,
        onerror: null,
        error: null,
        objectStore: () => {
          const map = stores.get(storeName)!;
          const keyPath = keyPaths.get(storeName) ?? "id";
          return {
            get: (key: string) => makeReq(() => map.get(key)),
            getAll: () => makeReq(() => [...map.values()]),
            put: (value: Record<string, unknown>) =>
              makeReq(() => {
                const key = String(value[keyPath]);
                map.set(key, structuredClone(value));
                queueMicrotask(() => tx.oncomplete?.());
                return key;
              }),
            delete: (key: string) =>
              makeReq(() => {
                map.delete(key);
                queueMicrotask(() => tx.oncomplete?.());
                return undefined;
              }),
          } as unknown as IDBObjectStore;
        },
      };
      return tx as unknown as IDBTransaction;
    },
    close: vi.fn(),
  } as unknown as IDBDatabase;

  return {
    open: () => {
      const openReq: {
        result: IDBDatabase;
        error: Error | null;
        onupgradeneeded: (() => void) | null;
        onsuccess: (() => void) | null;
        onerror: (() => void) | null;
      } = {
        result: fakeDb,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      };
      queueMicrotask(() => {
        if (stores.size === 0) {
          openReq.onupgradeneeded?.();
        }
        openReq.onsuccess?.();
      });
      return openReq as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;
}

function makeDraft(): ActiveSessionDraft {
  const session: SessionRead = {
    id: -100,
    routine_id: 5,
    name: "Park Push",
    started_at: "2026-12-30T10:00:00Z",
    ended_at: null,
    paused_duration_seconds: 15,
    active_duration_seconds: null,
    notes: "",
    exercise_count: 1,
    total_sets: 1,
    completed_sets: 1,
    is_completed: false,
    exercises: [
      {
        id: -101,
        exercise_id: 1,
        exercise: {
          id: 1,
          slug: "archer-pushup",
          name: "Archer Pushup",
          aliases: [],
          movement_family: "push",
          measurement_type: "reps_unilateral",
          default_equipment: ["floor"],
          difficulty: 6,
          origin: "system",
          owner_user_id: null,
        },
        routine_exercise_id: null,
        section: "main",
        sort_order: 0,
        notes: "",
        sets: [
          {
            id: -102,
            set_order: 1,
            reps: 10,
            reps_other_side: 10,
            duration_seconds: null,
            duration_other_side: null,
            weight_kg: 6,
            weight_other_side: null,
            length_m: null,
            band_assistance: null,
            tempo: null,
            rpe: 8,
            is_eccentric: false,
            is_skipped: false,
            completed_at: "2026-12-30T10:15:00Z",
          },
        ],
      },
    ],
  };

  return {
    clientId: "client-uuid-123",
    serverSessionId: 77,
    session,
    focusedIndex: 0,
    dirtyOffline: true,
    updatedAt: "2026-12-30T10:15:00Z",
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createIndexedDbStore", () => {
  it("persists and clears active drafts and sync queue entries", async () => {
    const store = createIndexedDbStore(createFakeIdbFactory(), "test-db");
    const draft = makeDraft();

    expect(await store.loadActiveDraft()).toBeNull();
    await store.saveActiveDraft(draft);
    const loaded = await store.loadActiveDraft();
    expect(loaded?.clientId).toBe("client-uuid-123");
    expect(loaded?.session.exercises[0]?.sets[0]?.weight_kg).toBe(6);

    await store.clearActiveDraft();
    expect(await store.loadActiveDraft()).toBeNull();

    const options = {
      endedAt: "2026-12-30T10:45:00Z",
      pausedDurationSeconds: 15,
      notes: "Offline complete",
    };
    const entry: QueuedCompletedSession = {
      clientId: draft.clientId,
      serverSessionId: draft.serverSessionId,
      payload: buildOfflineSessionCreatePayload(draft, options),
      summary: buildCompletedSummaryFromDraft(draft, options),
      queuedAt: options.endedAt,
      attempts: 0,
      lastError: null,
    };

    await store.enqueueCompletedSession(entry);
    expect(await store.listQueuedSessions()).toHaveLength(1);

    await store.updateQueuedSession({ ...entry, attempts: 1, lastError: "timeout" });
    expect((await store.listQueuedSessions())[0]?.attempts).toBe(1);

    await store.removeQueuedSession(entry.clientId);
    expect(await store.listQueuedSessions()).toHaveLength(0);
  });
});

describe("syncQueuedSessions", () => {
  it("syncs queued session with external_id, cleans up stale server stub, and handles 409 idempotently", async () => {
    const store = createMemoryOfflineStore();
    const draft = makeDraft();
    const options = {
      endedAt: "2026-12-30T10:45:00Z",
      pausedDurationSeconds: 15,
      notes: "Synced offline",
    };
    const entry: QueuedCompletedSession = {
      clientId: draft.clientId,
      serverSessionId: 77,
      payload: buildOfflineSessionCreatePayload(draft, options),
      summary: buildCompletedSummaryFromDraft(draft, options),
      queuedAt: options.endedAt,
      attempts: 0,
      lastError: null,
    };

    await store.enqueueCompletedSession(entry);

    const calls: { url: string; method: string; body: Record<string, unknown> | null }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = input instanceof Request ? input.method : "GET";
      const body =
        input instanceof Request && method === "POST"
          ? ((await input.json()) as Record<string, unknown>)
          : null;
      calls.push({ url, method, body });

      if (method === "POST") {
        return jsonResponse({ ...draft.session, id: 200, is_completed: true }, 201);
      }
      if (method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return jsonResponse({}, 404);
    });

    const client = createApiClient("http://localhost");
    const result = await syncQueuedSessions(store, client);

    expect(result.synced).toHaveLength(1);
    expect(result.remaining).toBe(0);
    expect(calls[0]?.body?.["external_source"]).toBe("pwa_offline");
    expect(calls[0]?.body?.["external_id"]).toBe("client-uuid-123");
    expect(calls.some((c) => c.method === "DELETE" && c.url.includes("/sessions/77"))).toBe(true);

    // Re-enqueue same item and return 409 Conflict -> treated as idempotent success
    await store.enqueueCompletedSession(entry);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const method = input instanceof Request ? input.method : "GET";
      if (method === "POST") {
        return jsonResponse({ detail: "Session already exists" }, 409);
      }
      return new Response(null, { status: 204 });
    });

    const dupResult = await syncQueuedSessions(store, client);
    expect(dupResult.deduplicated).toBe(1);
    expect(dupResult.remaining).toBe(0);
    expect(dupResult.failed).toBe(0);
  });

  it("retains failed items in queue and increments attempt count on network error", async () => {
    const store = createMemoryOfflineStore();
    const draft = makeDraft();
    const options = {
      endedAt: "2026-12-30T10:45:00Z",
      pausedDurationSeconds: 0,
      notes: "",
    };
    await store.enqueueCompletedSession({
      clientId: draft.clientId,
      serverSessionId: null,
      payload: buildOfflineSessionCreatePayload(draft, options),
      summary: buildCompletedSummaryFromDraft(draft, options),
      queuedAt: options.endedAt,
      attempts: 0,
      lastError: null,
    });

    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Offline"));

    const client = createApiClient("http://localhost");
    const result = await syncQueuedSessions(store, client);
    expect(result.failed).toBe(1);
    expect(result.remaining).toBe(1);

    const remaining = await store.listQueuedSessions();
    expect(remaining[0]?.attempts).toBe(1);
    expect(remaining[0]?.lastError).toContain("Offline");
  });
});
