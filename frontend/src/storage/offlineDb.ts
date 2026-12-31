import type { SessionCreate, SessionRead, SessionSummary } from "../api/client";

export const OFFLINE_DB_NAME = "kinesis-offline";
export const OFFLINE_DB_VERSION = 1;
const STORE_ACTIVE_DRAFT = "active_draft";
const STORE_SYNC_QUEUE = "sync_queue";
const ACTIVE_DRAFT_KEY = "current";

export interface ActiveSessionDraft {
  clientId: string;
  serverSessionId: number | null;
  session: SessionRead;
  focusedIndex: number;
  dirtyOffline: boolean;
  updatedAt: string;
}

export interface QueuedCompletedSession {
  clientId: string;
  serverSessionId: number | null;
  payload: SessionCreate;
  summary: SessionSummary;
  queuedAt: string;
  attempts: number;
  lastError: string | null;
}

export interface OfflineStore {
  loadActiveDraft(): Promise<ActiveSessionDraft | null>;
  saveActiveDraft(draft: ActiveSessionDraft): Promise<void>;
  clearActiveDraft(): Promise<void>;
  listQueuedSessions(): Promise<QueuedCompletedSession[]>;
  enqueueCompletedSession(entry: QueuedCompletedSession): Promise<void>;
  removeQueuedSession(clientId: string): Promise<void>;
  updateQueuedSession(entry: QueuedCompletedSession): Promise<void>;
}

interface StoredDraftRecord {
  id: string;
  draft: ActiveSessionDraft;
}

export function generateClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const randomPart = Math.random().toString(16).slice(2, 10);
  return `offline-${Date.now()}-${randomPart}`;
}

function openOfflineDb(idbFactory: IDBFactory, dbName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = idbFactory.open(dbName, OFFLINE_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_ACTIVE_DRAFT)) {
        db.createObjectStore(STORE_ACTIVE_DRAFT, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
        db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: "clientId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB"));
  });
}

function runIdbTransaction<T>(
  idbFactory: IDBFactory,
  dbName: string,
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openOfflineDb(idbFactory, dbName).then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = executor(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
        tx.oncomplete = () => db.close?.();
        tx.onerror = () => {
          db.close?.();
          reject(tx.error ?? new Error("IndexedDB transaction failed"));
        };
      }),
  );
}

export function createIndexedDbStore(
  idbFactory: IDBFactory = indexedDB,
  dbName: string = OFFLINE_DB_NAME,
): OfflineStore {
  return {
    async loadActiveDraft(): Promise<ActiveSessionDraft | null> {
      const record = await runIdbTransaction<StoredDraftRecord | undefined>(
        idbFactory,
        dbName,
        STORE_ACTIVE_DRAFT,
        "readonly",
        (store) => store.get(ACTIVE_DRAFT_KEY) as IDBRequest<StoredDraftRecord | undefined>,
      );
      return record ? record.draft : null;
    },

    async saveActiveDraft(draft: ActiveSessionDraft): Promise<void> {
      await runIdbTransaction<IDBValidKey>(
        idbFactory,
        dbName,
        STORE_ACTIVE_DRAFT,
        "readwrite",
        (store) => store.put({ id: ACTIVE_DRAFT_KEY, draft }),
      );
    },

    async clearActiveDraft(): Promise<void> {
      await runIdbTransaction<undefined>(
        idbFactory,
        dbName,
        STORE_ACTIVE_DRAFT,
        "readwrite",
        (store) => store.delete(ACTIVE_DRAFT_KEY) as IDBRequest<undefined>,
      );
    },

    async listQueuedSessions(): Promise<QueuedCompletedSession[]> {
      const items = await runIdbTransaction<QueuedCompletedSession[]>(
        idbFactory,
        dbName,
        STORE_SYNC_QUEUE,
        "readonly",
        (store) => store.getAll() as IDBRequest<QueuedCompletedSession[]>,
      );
      return [...(items ?? [])].sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
    },

    async enqueueCompletedSession(entry: QueuedCompletedSession): Promise<void> {
      await runIdbTransaction<IDBValidKey>(
        idbFactory,
        dbName,
        STORE_SYNC_QUEUE,
        "readwrite",
        (store) => store.put(entry),
      );
    },

    async removeQueuedSession(clientId: string): Promise<void> {
      await runIdbTransaction<undefined>(
        idbFactory,
        dbName,
        STORE_SYNC_QUEUE,
        "readwrite",
        (store) => store.delete(clientId) as IDBRequest<undefined>,
      );
    },

    async updateQueuedSession(entry: QueuedCompletedSession): Promise<void> {
      await runIdbTransaction<IDBValidKey>(
        idbFactory,
        dbName,
        STORE_SYNC_QUEUE,
        "readwrite",
        (store) => store.put(entry),
      );
    },
  };
}

export function createMemoryOfflineStore(): OfflineStore {
  let activeDraft: ActiveSessionDraft | null = null;
  const queue = new Map<string, QueuedCompletedSession>();

  return {
    async loadActiveDraft() {
      return activeDraft ? structuredClone(activeDraft) : null;
    },
    async saveActiveDraft(draft) {
      activeDraft = structuredClone(draft);
    },
    async clearActiveDraft() {
      activeDraft = null;
    },
    async listQueuedSessions() {
      return [...queue.values()]
        .map((item) => structuredClone(item))
        .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
    },
    async enqueueCompletedSession(entry) {
      queue.set(entry.clientId, structuredClone(entry));
    },
    async removeQueuedSession(clientId) {
      queue.delete(clientId);
    },
    async updateQueuedSession(entry) {
      queue.set(entry.clientId, structuredClone(entry));
    },
  };
}

let defaultStoreSingleton: OfflineStore | null = null;

export function getDefaultOfflineStore(): OfflineStore {
  if (!defaultStoreSingleton) {
    defaultStoreSingleton =
      typeof indexedDB !== "undefined" ? createIndexedDbStore() : createMemoryOfflineStore();
  }
  return defaultStoreSingleton;
}

export function resetDefaultOfflineStoreForTests(): void {
  defaultStoreSingleton = null;
}
