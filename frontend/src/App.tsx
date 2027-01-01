import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  createSession,
  duplicateRoutine,
  fetchAllExercises,
  fetchCurrentUser,
  fetchEquipmentProfiles,
  fetchHealth,
  fetchMasteryOverview,
  fetchRoutine,
  fetchRoutines,
  fetchSession,
  fetchSessions,
  updateRoutine,
  type EquipmentProfileRead,
  type ExerciseMasteryItem,
  type ExerciseMergeReport,
  type ExerciseRead,
  type ExerciseSummary,
  type HealthResponse,
  type MasteryOverviewResponse,
  type RoutineRead,
  type RoutineSummary,
  type SessionRead,
  type SessionSummary,
  type UserProfileRead,
} from "./api/client";
import { AppShell, Button, Card } from "./components/ui";
import { DataManagementView } from "./features/data/DataManagementView";
import { EquipmentProfilesSheet } from "./features/equipment/EquipmentProfilesSheet";
import { ExerciseDetailView } from "./features/exercises/ExerciseDetailView";
import { ExerciseLibraryView } from "./features/exercises/ExerciseLibraryView";
import { HistoryView } from "./features/history/HistoryView";
import { SessionDetailView } from "./features/history/SessionDetailView";
import { HomeView } from "./features/home/HomeView";
import { HealthDisclaimerView } from "./features/legal/HealthDisclaimerView";
import { PrivacyPolicyView } from "./features/legal/PrivacyPolicyView";
import { PublicLandingOnboardingView } from "./features/legal/PublicLandingOnboardingView";
import { SkillTreeView } from "./features/mastery/SkillTreeView";
import { ActiveWorkoutPlayer } from "./features/player/ActiveWorkoutPlayer";
import { RecoveryView } from "./features/recovery/RecoveryView";
import { RoutineEditorView } from "./features/routines/RoutineEditorView";
import { RoutinesListView } from "./features/routines/RoutinesListView";
import { useAppRoute, type AppRoute } from "./hooks/useAppRoute";
import { useOnlineStatus } from "./hooks/useOnlineStatus";
import { useWakeLock } from "./hooks/useWakeLock";
import { useWallClockCountdown } from "./hooks/useWallClockTimers";
import {
  generateClientId,
  getDefaultOfflineStore,
  type ActiveSessionDraft,
  type OfflineStore,
  type QueuedCompletedSession,
} from "./storage/offlineDb";
import {
  hasAcceptedCurrentDisclaimer,
  loadOnboardingState,
  markDisclaimerAccepted,
  type OnboardingState,
} from "./storage/onboardingState";
import {
  buildCompletedSummaryFromDraft,
  buildOfflineSessionCreatePayload,
  buildOfflineSessionFromRoutineOrAdHoc,
  syncQueuedSessions,
} from "./storage/offlineSync";
import { computeSessionElapsedSeconds } from "./utils/format";
import { triggerTimerAlert } from "./utils/timerAlerts";

function toSessionSummary(detail: SessionRead): SessionSummary {
  return {
    id: detail.id,
    routine_id: detail.routine_id,
    name: detail.name,
    started_at: detail.started_at,
    ended_at: detail.ended_at,
    paused_duration_seconds: detail.paused_duration_seconds,
    active_duration_seconds: detail.active_duration_seconds,
    notes: detail.notes,
    exercise_count: detail.exercise_count,
    total_sets: detail.total_sets,
    completed_sets: detail.completed_sets,
    is_completed: detail.is_completed,
  };
}

function toExerciseSummary(detail: ExerciseRead): ExerciseSummary {
  return {
    id: detail.id,
    slug: detail.slug,
    name: detail.name,
    aliases: detail.aliases,
    movement_family: detail.movement_family,
    measurement_type: detail.measurement_type,
    default_equipment: detail.default_equipment,
    difficulty: detail.difficulty,
    origin: detail.origin,
    owner_user_id: detail.owner_user_id,
  };
}

function toRoutineSummary(detail: RoutineRead): RoutineSummary {
  return {
    id: detail.id,
    name: detail.name,
    description: detail.description,
    scheduled_weekdays: detail.scheduled_weekdays,
    is_archived: detail.is_archived,
    exercise_count: detail.exercise_count,
    section_counts: detail.section_counts,
    required_equipment: detail.required_equipment ?? [],
    created_at: detail.created_at,
    updated_at: detail.updated_at,
  };
}

function sortExercises(items: ExerciseSummary[]): ExerciseSummary[] {
  return [...items].sort((a, b) => a.name.localeCompare(b.name));
}

function upsertRoutine(list: RoutineSummary[], summary: RoutineSummary): RoutineSummary[] {
  const exists = list.some((r) => r.id === summary.id);
  const next = exists ? list.map((r) => (r.id === summary.id ? summary : r)) : [...list, summary];
  return next.sort((a, b) => a.name.localeCompare(b.name));
}

function sortProfiles(items: EquipmentProfileRead[]): EquipmentProfileRead[] {
  return [...items].sort((a, b) => {
    if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export interface AppProps {
  offlineStore?: OfflineStore;
}

export function App({ offlineStore: injectedStore }: AppProps = {}) {
  const offlineStore = injectedStore ?? getDefaultOfflineStore();
  const {
    route,
    exerciseId,
    routineId,
    sessionId,
    activeTab,
    skillTreeFamily,
    navigate,
    navigateToExercise,
    navigateToSkillTree,
    navigateToNewRoutine,
    navigateToRoutine,
    navigateToSession,
    minimizePlayer,
  } = useAppRoute();
  const isOnline = useOnlineStatus();

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfileRead | null>(null);
  const [authError, setAuthError] = useState<{ status: 401 | 403; message: string } | null>(null);
  const [onboardingState, setOnboardingState] = useState<OnboardingState>(() =>
    loadOnboardingState(),
  );
  const legalReturnRouteRef = useRef<
    Exclude<AppRoute, "exercise_detail" | "routine_new" | "routine_detail" | "session_detail">
  >("home");
  const [routines, setRoutines] = useState<RoutineSummary[]>([]);
  const [includeArchivedRoutines, setIncludeArchivedRoutines] = useState(false);
  const [completedSessions, setCompletedSessions] = useState<SessionSummary[]>([]);
  const [completedSessionsTotal, setCompletedSessionsTotal] = useState(0);
  const [loadingMoreSessions, setLoadingMoreSessions] = useState(false);
  const [progressExerciseId, setProgressExerciseId] = useState<number | null>(null);
  const [activeSession, setActiveSession] = useState<SessionSummary | null>(null);
  const [activeSessionDetail, setActiveSessionDetail] = useState<SessionRead | null>(null);
  const [activeDraftMeta, setActiveDraftMeta] = useState<Omit<ActiveSessionDraft, "session"> | null>(
    null,
  );
  const activeDraftMetaRef = useRef<Omit<ActiveSessionDraft, "session"> | null>(null);
  const [queuedSessions, setQueuedSessions] = useState<QueuedCompletedSession[]>([]);
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingSession, setStartingSession] = useState(false);
  const [startingRoutineId, setStartingRoutineId] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const restTimer = useWallClockCountdown({
    onComplete: () => triggerTimerAlert({ sound: soundEnabledRef.current, vibrate: true }),
  });
  const wakeLock = useWakeLock(Boolean(activeSession) || restTimer.status === "running");

  const [exercises, setExercises] = useState<ExerciseSummary[]>([]);
  const [exercisesLoaded, setExercisesLoaded] = useState(false);
  const [exercisesLoading, setExercisesLoading] = useState(false);
  const [exercisesError, setExercisesError] = useState<string | null>(null);

  const [equipmentProfiles, setEquipmentProfiles] = useState<EquipmentProfileRead[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<number | null>(null);
  const [profilesSheetOpen, setProfilesSheetOpen] = useState(false);
  const profileInitializedRef = useRef(false);
  const [masteryOverview, setMasteryOverview] = useState<MasteryOverviewResponse | null>(null);

  const loadMastery = useCallback(async (profileId: number | null) => {
    const res = await fetchMasteryOverview({ equipment_profile_id: profileId }).catch(() => null);
    if (res && typeof res === "object" && "suggestions" in res && "items" in res) {
      setMasteryOverview(res);
    }
  }, []);

  const masteryByExerciseId = useMemo(() => {
    const map = new Map<number, ExerciseMasteryItem>();
    for (const item of masteryOverview?.items ?? []) {
      map.set(item.exercise_id, item);
    }
    return map;
  }, [masteryOverview]);

  const persistDraft = useCallback(
    async (draft: ActiveSessionDraft) => {
      const { session: _s, ...meta } = draft;
      void _s;
      activeDraftMetaRef.current = meta;
      setActiveDraftMeta(meta);
      await offlineStore.saveActiveDraft(draft).catch(() => {});
    },
    [offlineStore],
  );

  const loadDashboard = useCallback(
    async (withArchived: boolean = includeArchivedRoutines) => {
      setLoading(true);
      setError(null);
      setAuthError(null);
      try {
        const healthRes = await fetchHealth();
        setHealth(healthRes);

        const multiUser = Boolean(healthRes.auth_mode && healthRes.auth_mode !== "single_user");
        const [routinesRes, completedRes, activeRes, profilesRes, userRes] = await Promise.all([
          fetchRoutines({ include_archived: withArchived }),
          fetchSessions({ status: "completed", limit: 30 }),
          fetchSessions({ status: "active", limit: 1 }),
          fetchEquipmentProfiles().catch(() => ({ items: [] as EquipmentProfileRead[], total: 0 })),
          multiUser ? fetchCurrentUser() : Promise.resolve(null),
        ]);
        setCurrentUser(userRes);
        setRoutines(routinesRes.items);
        setCompletedSessions(completedRes.items);
        setCompletedSessionsTotal(completedRes.total);
        setEquipmentProfiles(sortProfiles(profilesRes.items));
        if (!profileInitializedRef.current) {
          profileInitializedRef.current = true;
          const defaultProfile = profilesRes.items.find((p) => p.is_default);
          if (defaultProfile) {
            setActiveProfileId(defaultProfile.id);
          }
        }

        const currentMeta = activeDraftMetaRef.current;
        const hasLocalOrDirtyDraft =
          currentMeta !== null &&
          (currentMeta.dirtyOffline || currentMeta.serverSessionId === null);

        if (!hasLocalOrDirtyDraft) {
          const live = activeRes.items[0] ?? null;
          setActiveSession(live);
          if (!live) {
            setActiveSessionDetail(null);
            activeDraftMetaRef.current = null;
            setActiveDraftMeta(null);
            await offlineStore.clearActiveDraft().catch(() => {});
          }
        }
        setNowMs(Date.now());
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          setAuthError({ status: err.status, message: err.message });
        } else {
          setError(err instanceof Error ? err.message : "Unable to reach API");
        }
      } finally {
        setLoading(false);
      }
    },
    [includeArchivedRoutines, offlineStore],
  );

  const loadRoutinesOnly = useCallback(async (withArchived: boolean) => {
    setError(null);
    try {
      const routinesRes = await fetchRoutines({ include_archived: withArchived });
      setRoutines(routinesRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load routines");
    }
  }, []);

  const loadExercises = useCallback(async () => {
    setExercisesLoading(true);
    setExercisesError(null);
    try {
      const items = await fetchAllExercises();
      setExercises(sortExercises(items));
      setExercisesLoaded(true);
    } catch (err) {
      setExercisesError(err instanceof Error ? err.message : "Unable to load exercises");
    } finally {
      setExercisesLoading(false);
    }
  }, []);

  const flushSyncQueue = useCallback(async () => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      const result = await syncQueuedSessions(offlineStore);
      const remaining = await offlineStore.listQueuedSessions();
      setQueuedSessions(remaining);
      if (result.synced.length > 0 || result.deduplicated > 0) {
        const completedRes = await fetchSessions({ status: "completed", limit: 30 }).catch(
          () => null,
        );
        if (completedRes) {
          setCompletedSessions(completedRes.items);
          setCompletedSessionsTotal(completedRes.total);
        }
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [offlineStore]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      offlineStore.loadActiveDraft().catch(() => null),
      offlineStore.listQueuedSessions().catch(() => []),
    ])
      .then(([savedDraft, savedQueue]) => {
        if (cancelled) return;
        setQueuedSessions(savedQueue);
        if (savedDraft) {
          const { session: savedSession, ...meta } = savedDraft;
          activeDraftMetaRef.current = meta;
          setActiveDraftMeta(meta);
          setActiveSession(toSessionSummary(savedSession));
          setActiveSessionDetail(savedSession);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setDraftHydrated(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [offlineStore]);

  useEffect(() => {
    if (!draftHydrated) return;
    void loadDashboard(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftHydrated]);

  useEffect(() => {
    if (!draftHydrated) return;
    void loadMastery(activeProfileId);
  }, [draftHydrated, activeProfileId, loadMastery]);

  useEffect(() => {
    if (draftHydrated && isOnline && queuedSessions.length > 0) {
      void flushSyncQueue();
    }
  }, [draftHydrated, isOnline, queuedSessions.length, flushSyncQueue]);

  useEffect(() => {
    if (
      (route === "exercises" ||
        route === "routine_new" ||
        route === "routine_detail" ||
        route === "player" ||
        route === "history" ||
        route === "data") &&
      !exercisesLoaded &&
      !exercisesLoading
    ) {
      void loadExercises();
    }
  }, [route, exercisesLoaded, exercisesLoading, loadExercises]);

  useEffect(() => {
    if (!activeSession || activeSession.id < 0) return;
    if (activeDraftMetaRef.current?.dirtyOffline) return;
    if (activeSessionDetail?.id === activeSession.id) return;
    let cancelled = false;
    fetchSession(activeSession.id)
      .then((detail) => {
        if (cancelled) return;
        setActiveSessionDetail(detail);
        void persistDraft({
          clientId: activeDraftMetaRef.current?.clientId ?? generateClientId(),
          serverSessionId: detail.id,
          session: detail,
          focusedIndex: activeDraftMetaRef.current?.focusedIndex ?? 0,
          dirtyOffline: false,
          updatedAt: new Date().toISOString(),
        });
      })
      .catch(() => {
        // Keep summary intact; user can retry or stay offline
      });
    return () => {
      cancelled = true;
    };
  }, [activeSession, activeSessionDetail?.id, persistDraft]);

  useEffect(() => {
    if (!activeSession) return;
    setNowMs(Date.now());
    const timerId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [activeSession]);

  const handleToggleIncludeArchived = useCallback(
    (next: boolean) => {
      setIncludeArchivedRoutines(next);
      if (next) {
        void loadRoutinesOnly(true);
      }
    },
    [loadRoutinesOnly],
  );

  const handleStartRoutine = useCallback(
    async (routine: RoutineSummary) => {
      setStartingSession(true);
      setStartingRoutineId(routine.id);
      setError(null);

      const startOffline = async () => {
        const cachedRoutine = await fetchRoutine(routine.id).catch(() => null);
        const draft = buildOfflineSessionFromRoutineOrAdHoc({
          name: routine.name,
          routine: cachedRoutine,
          routineId: routine.id,
        });
        await persistDraft(draft);
        setActiveSessionDetail(draft.session);
        setActiveSession(toSessionSummary(draft.session));
        setNowMs(Date.now());
        navigate("player");
      };

      try {
        if (!isOnline) {
          await startOffline();
          return;
        }
        const created = await createSession({
          routine_id: routine.id,
          name: routine.name,
          prefill_sets: true,
        });
        const draft: ActiveSessionDraft = {
          clientId: generateClientId(),
          serverSessionId: created.id,
          session: created,
          focusedIndex: 0,
          dirtyOffline: false,
          updatedAt: new Date().toISOString(),
        };
        await persistDraft(draft);
        setActiveSessionDetail(created);
        setActiveSession(toSessionSummary(created));
        setNowMs(Date.now());
        navigate("player");
      } catch (err) {
        if (!(err instanceof ApiError)) {
          await startOffline();
        } else {
          setError(err.message);
        }
      } finally {
        setStartingSession(false);
        setStartingRoutineId(null);
      }
    },
    [isOnline, navigate, persistDraft],
  );

  const handleStartAdHoc = useCallback(async () => {
    setStartingSession(true);
    setError(null);

    const startOffline = async () => {
      const draft = buildOfflineSessionFromRoutineOrAdHoc({
        name: "Ad-hoc Session",
        routine: null,
        routineId: null,
      });
      await persistDraft(draft);
      setActiveSessionDetail(draft.session);
      setActiveSession(toSessionSummary(draft.session));
      setNowMs(Date.now());
      navigate("player");
    };

    try {
      if (!isOnline) {
        await startOffline();
        return;
      }
      const created = await createSession({
        name: "Ad-hoc Session",
        prefill_sets: false,
      });
      const draft: ActiveSessionDraft = {
        clientId: generateClientId(),
        serverSessionId: created.id,
        session: created,
        focusedIndex: 0,
        dirtyOffline: false,
        updatedAt: new Date().toISOString(),
      };
      await persistDraft(draft);
      setActiveSessionDetail(created);
      setActiveSession(toSessionSummary(created));
      setNowMs(Date.now());
      navigate("player");
    } catch (err) {
      if (!(err instanceof ApiError)) {
        await startOffline();
      } else {
        setError(err.message);
      }
    } finally {
      setStartingSession(false);
    }
  }, [isOnline, navigate, persistDraft]);

  const handleDuplicateRoutine = useCallback(async (routine: RoutineSummary) => {
    const copy = await duplicateRoutine(routine.id);
    setRoutines((prev) => upsertRoutine(prev, toRoutineSummary(copy)));
  }, []);

  const handleToggleArchiveRoutine = useCallback(async (routine: RoutineSummary) => {
    const updated = await updateRoutine(routine.id, { is_archived: !routine.is_archived });
    setRoutines((prev) => upsertRoutine(prev, toRoutineSummary(updated)));
  }, []);

  const handleRoutineSaved = useCallback(
    (saved: RoutineRead) => {
      setRoutines((prev) => upsertRoutine(prev, toRoutineSummary(saved)));
      navigate("routines");
    },
    [navigate],
  );

  const handleRoutineDuplicated = useCallback(
    (copy: RoutineRead) => {
      setRoutines((prev) => upsertRoutine(prev, toRoutineSummary(copy)));
      navigateToRoutine(copy.id);
    },
    [navigateToRoutine],
  );

  const handleRoutineDeleted = useCallback(
    (deletedId: number) => {
      setRoutines((prev) => prev.filter((r) => r.id !== deletedId));
      navigate("routines");
    },
    [navigate],
  );

  const handleExerciseCreated = useCallback((created: ExerciseRead) => {
    setExercises((prev) => sortExercises([...prev, toExerciseSummary(created)]));
    setExercisesLoaded(true);
  }, []);

  const handleExerciseUpdated = useCallback((updated: ExerciseRead) => {
    const summary = toExerciseSummary(updated);
    setExercises((prev) => {
      const exists = prev.some((item) => item.id === summary.id);
      if (!exists) return prev;
      return sortExercises(prev.map((item) => (item.id === summary.id ? summary : item)));
    });
  }, []);

  const handleLoadMoreSessions = useCallback(async () => {
    setLoadingMoreSessions(true);
    try {
      const res = await fetchSessions({
        status: "completed",
        limit: 30,
        offset: completedSessions.length,
      });
      setCompletedSessions((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        const extra = res.items.filter((s) => !seen.has(s.id));
        return [...prev, ...extra];
      });
      setCompletedSessionsTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load more sessions");
    } finally {
      setLoadingMoreSessions(false);
    }
  }, [completedSessions.length]);

  const handleOpenExerciseHistory = useCallback(
    (id: number) => {
      setProgressExerciseId(id);
      navigate("history");
    },
    [navigate],
  );

  const handleSessionDeletedFromHistory = useCallback(
    (deletedId: number) => {
      setCompletedSessions((prev) => prev.filter((s) => s.id !== deletedId));
      setCompletedSessionsTotal((prev) => Math.max(0, prev - 1));
      navigate("history");
    },
    [navigate],
  );

  const handleDataMutated = useCallback(async () => {
    await Promise.all([
      loadDashboard(includeArchivedRoutines),
      loadExercises(),
      loadMastery(activeProfileId),
    ]);
  }, [includeArchivedRoutines, loadDashboard, loadExercises, loadMastery, activeProfileId]);

  const handleExerciseDeleted = useCallback(
    (deletedId: number) => {
      setExercises((prev) => prev.filter((item) => item.id !== deletedId));
      navigate("exercises");
    },
    [navigate],
  );

  const handleExerciseMerged = useCallback(
    async (report: ExerciseMergeReport) => {
      await handleDataMutated();
      navigateToExercise(report.target_exercise.id);
    },
    [handleDataMutated, navigateToExercise],
  );

  const handleProfileSaved = useCallback((saved: EquipmentProfileRead) => {
    setEquipmentProfiles((prev) => {
      const normalized = saved.is_default
        ? prev.map((p) => (p.id === saved.id ? saved : { ...p, is_default: false }))
        : prev.map((p) => (p.id === saved.id ? saved : p));
      const exists = prev.some((p) => p.id === saved.id);
      return sortProfiles(exists ? normalized : [...normalized, saved]);
    });
  }, []);

  const handleProfileDeleted = useCallback((deletedId: number) => {
    setEquipmentProfiles((prev) => prev.filter((p) => p.id !== deletedId));
    setActiveProfileId((prev) => (prev === deletedId ? null : prev));
  }, []);

  const elapsedSeconds = activeSession
    ? computeSessionElapsedSeconds(
        activeSession.started_at,
        activeSession.paused_duration_seconds,
        nowMs,
      )
    : 0;

  const handleSessionChange = useCallback(
    (updated: SessionRead, options?: { dirtyOffline?: boolean }) => {
      setActiveSessionDetail(updated);
      setActiveSession(toSessionSummary(updated));
      const prev = activeDraftMetaRef.current;
      void persistDraft({
        clientId: prev?.clientId ?? generateClientId(),
        serverSessionId:
          prev?.serverSessionId ?? (updated.id > 0 ? updated.id : null),
        session: updated,
        focusedIndex: prev?.focusedIndex ?? 0,
        dirtyOffline: Boolean(prev?.dirtyOffline || options?.dirtyOffline),
        updatedAt: new Date().toISOString(),
      });
    },
    [persistDraft],
  );

  const handleFocusedIndexChange = useCallback(
    (index: number) => {
      if (!activeSessionDetail) return;
      const prev = activeDraftMetaRef.current;
      void persistDraft({
        clientId: prev?.clientId ?? generateClientId(),
        serverSessionId:
          prev?.serverSessionId ??
          (activeSessionDetail.id > 0 ? activeSessionDetail.id : null),
        session: activeSessionDetail,
        focusedIndex: index,
        dirtyOffline: Boolean(prev?.dirtyOffline),
        updatedAt: new Date().toISOString(),
      });
    },
    [activeSessionDetail, persistDraft],
  );

  const handleSessionCompleted = useCallback(
    (completed: SessionRead) => {
      restTimer.skip();
      setActiveSession(null);
      setActiveSessionDetail(null);
      activeDraftMetaRef.current = null;
      setActiveDraftMeta(null);
      void offlineStore.clearActiveDraft().catch(() => {});
      setCompletedSessions((prev) => [toSessionSummary(completed), ...prev]);
      void loadMastery(activeProfileId);
      navigate("home");
    },
    [navigate, offlineStore, restTimer, loadMastery, activeProfileId],
  );

  const handleSessionDiscarded = useCallback(() => {
    restTimer.skip();
    setActiveSession(null);
    setActiveSessionDetail(null);
    activeDraftMetaRef.current = null;
    setActiveDraftMeta(null);
    void offlineStore.clearActiveDraft().catch(() => {});
    navigate("home");
  }, [navigate, offlineStore, restTimer]);

  const handleQueueOfflineComplete = useCallback(
    async (options: { endedAt: string; pausedDurationSeconds: number; notes: string }) => {
      if (!activeSessionDetail) return;
      const prev = activeDraftMetaRef.current;
      const draft: ActiveSessionDraft = {
        clientId: prev?.clientId ?? generateClientId(),
        serverSessionId:
          prev?.serverSessionId ??
          (activeSessionDetail.id > 0 ? activeSessionDetail.id : null),
        session: activeSessionDetail,
        focusedIndex: prev?.focusedIndex ?? 0,
        dirtyOffline: true,
        updatedAt: options.endedAt,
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
      await offlineStore.enqueueCompletedSession(entry);
      await offlineStore.clearActiveDraft();
      const nextQueue = await offlineStore.listQueuedSessions();
      setQueuedSessions(nextQueue);
      setCompletedSessions((prevList) => [entry.summary, ...prevList]);
      restTimer.skip();
      setActiveSession(null);
      setActiveSessionDetail(null);
      activeDraftMetaRef.current = null;
      setActiveDraftMeta(null);
      navigate("home");
    },
    [activeSessionDetail, navigate, offlineStore, restTimer],
  );

  if (route === "player" && activeSession) {
    return (
      <ActiveWorkoutPlayer
        session={activeSession}
        sessionDetail={activeSessionDetail}
        exercises={exercises}
        elapsedSeconds={elapsedSeconds}
        isOnline={isOnline}
        isOfflineDraft={Boolean(activeDraftMeta?.dirtyOffline || activeSession.id < 0)}
        initialFocusedIndex={activeDraftMeta?.focusedIndex ?? 0}
        onFocusedIndexChange={handleFocusedIndexChange}
        restTimer={restTimer}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((prev) => !prev)}
        wakeLockActive={wakeLock.locked}
        onMinimize={minimizePlayer}
        onSessionChange={handleSessionChange}
        onSessionCompleted={handleSessionCompleted}
        onSessionDiscarded={handleSessionDiscarded}
        onQueueOfflineComplete={handleQueueOfflineComplete}
      />
    );
  }

  const currentExerciseName =
    activeSessionDetail?.exercises.find((item) =>
      item.sets.some((s) => s.completed_at === null && !s.is_skipped),
    )?.exercise.name ??
    activeSessionDetail?.exercises[0]?.exercise.name ??
    null;

  const miniBarProps = activeSession
    ? {
        sessionTitle: activeSession.name,
        currentExercise: currentExerciseName,
        elapsedSeconds,
        restRemainingSeconds:
          restTimer.status === "running" || restTimer.status === "paused"
            ? restTimer.remainingSeconds
            : null,
        onExpand: () => navigate("player"),
      }
    : null;

  const activeRoutines = routines.filter((r) => !r.is_archived);
  const publicMode = Boolean(health?.public_mode);
  const disclaimerAccepted = hasAcceptedCurrentDisclaimer(onboardingState);

  const captureLegalReturnRoute = () => {
    if (
      route !== "disclaimer" &&
      route !== "privacy" &&
      route !== "exercise_detail" &&
      route !== "routine_new" &&
      route !== "routine_detail" &&
      route !== "session_detail"
    ) {
      legalReturnRouteRef.current = route;
    }
  };

  const openDisclaimer = () => {
    captureLegalReturnRoute();
    navigate("disclaimer");
  };

  const openPrivacy = () => {
    captureLegalReturnRoute();
    navigate("privacy");
  };

  const returnFromLegal = () => {
    navigate(legalReturnRouteRef.current);
  };

  const handleAcknowledgeDisclaimer = () => {
    const next = markDisclaimerAccepted(onboardingState.selectedPresetName);
    setOnboardingState(next);
  };

  const handleOnboardingComplete = ({
    createdProfile,
    presetName = null,
  }: {
    createdProfile?: EquipmentProfileRead | null;
    presetName?: string | null;
  }) => {
    const next = markDisclaimerAccepted(presetName);
    setOnboardingState(next);
    if (createdProfile) {
      handleProfileSaved(createdProfile);
      setActiveProfileId(createdProfile.id);
    }
    navigate("home");
  };

  if (route === "disclaimer") {
    return (
      <HealthDisclaimerView
        accepted={disclaimerAccepted}
        acceptedAt={onboardingState.disclaimerAcceptedAt}
        onAcknowledge={handleAcknowledgeDisclaimer}
        onOpenPrivacy={openPrivacy}
        onBack={returnFromLegal}
      />
    );
  }

  if (route === "privacy") {
    return (
      <PrivacyPolicyView
        publicMode={publicMode}
        onOpenDisclaimer={openDisclaimer}
        onBack={returnFromLegal}
      />
    );
  }

  if (authError) {
    if (authError.status === 401 && publicMode) {
      return (
        <PublicLandingOnboardingView
          publicMode
          unauthenticated
          onOpenDisclaimer={openDisclaimer}
          onOpenPrivacy={openPrivacy}
          onSignIn={() => window.location.reload()}
          onComplete={() => window.location.reload()}
        />
      );
    }
    const isUnauthorized = authError.status === 401;
    return (
      <main className="flex min-h-screen items-center justify-center bg-dark-surface px-gutter-md text-dark-on-surface">
        <Card variant="default" className="flex w-full max-w-md flex-col gap-gutter-md text-center">
          <h1 className="font-display text-headline-lg text-dark-on-surface">
            {isUnauthorized ? "Sign in required" : "Access denied"}
          </h1>
          <p className="text-body-md text-dark-on-surface-variant">{authError.message}</p>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => window.location.reload()}
          >
            Reload / Sign In
          </Button>
          <div className="flex items-center justify-center gap-gutter-md pt-1">
            <button
              type="button"
              onClick={openDisclaimer}
              className="font-label text-label-sm text-dark-on-surface-variant hover:text-dark-primary hover:underline"
            >
              Health Disclaimer
            </button>
            <button
              type="button"
              onClick={openPrivacy}
              className="font-label text-label-sm text-dark-on-surface-variant hover:text-dark-primary hover:underline"
            >
              Privacy Policy
            </button>
          </div>
        </Card>
      </main>
    );
  }

  if (route === "welcome" || (publicMode && !loading && !disclaimerAccepted)) {
    return (
      <PublicLandingOnboardingView
        publicMode={publicMode}
        alreadyCompleted={disclaimerAccepted}
        existingProfileNames={equipmentProfiles.map((p) => p.name)}
        onOpenDisclaimer={openDisclaimer}
        onOpenPrivacy={openPrivacy}
        onComplete={handleOnboardingComplete}
      />
    );
  }

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={(tab) => navigate(tab)}
      isOnline={isOnline}
      pendingSyncCount={queuedSessions.length}
      syncing={syncing}
      onSyncNow={() => void flushSyncQueue()}
      activeSession={miniBarProps}
    >
      {route === "routines" ? (
        <RoutinesListView
          routines={routines}
          includeArchived={includeArchivedRoutines}
          loading={loading}
          error={error}
          startingRoutineId={startingRoutineId}
          equipmentProfiles={equipmentProfiles}
          activeProfileId={activeProfileId}
          onSelectProfile={setActiveProfileId}
          onManageProfiles={() => setProfilesSheetOpen(true)}
          onToggleIncludeArchived={handleToggleIncludeArchived}
          onRetry={() => void loadRoutinesOnly(includeArchivedRoutines)}
          onCreateNew={navigateToNewRoutine}
          onOpenRoutine={navigateToRoutine}
          onStartRoutine={(routine) => void handleStartRoutine(routine)}
          onDuplicateRoutine={handleDuplicateRoutine}
          onToggleArchiveRoutine={handleToggleArchiveRoutine}
        />
      ) : route === "routine_new" ? (
        <RoutineEditorView
          routineId={null}
          exercises={exercises}
          onBack={() => navigate("routines")}
          onSaved={handleRoutineSaved}
          onDuplicated={handleRoutineDuplicated}
          onDeleted={handleRoutineDeleted}
          onStartRoutine={(routine) => void handleStartRoutine(routine)}
        />
      ) : route === "routine_detail" && routineId !== null ? (
        <RoutineEditorView
          routineId={routineId}
          exercises={exercises}
          onBack={() => navigate("routines")}
          onSaved={handleRoutineSaved}
          onDuplicated={handleRoutineDuplicated}
          onDeleted={handleRoutineDeleted}
          onStartRoutine={(routine) => void handleStartRoutine(routine)}
        />
      ) : route === "exercises" ? (
        <ExerciseLibraryView
          exercises={exercises}
          loading={exercisesLoading}
          error={exercisesError}
          equipmentProfiles={equipmentProfiles}
          activeProfileId={activeProfileId}
          masteryByExerciseId={masteryByExerciseId}
          publicMode={publicMode}
          onSelectProfile={setActiveProfileId}
          onManageProfiles={() => setProfilesSheetOpen(true)}
          onRetry={() => void loadExercises()}
          onSelectExercise={navigateToExercise}
          onExerciseCreated={handleExerciseCreated}
          onOpenSkillTree={() => navigateToSkillTree()}
        />
      ) : route === "skill_tree" ? (
        <SkillTreeView
          initialFamily={skillTreeFamily}
          equipmentProfiles={equipmentProfiles}
          activeProfileId={activeProfileId}
          onSelectProfile={setActiveProfileId}
          onManageProfiles={() => setProfilesSheetOpen(true)}
          onBack={() => navigate("exercises")}
          onSelectExercise={navigateToExercise}
        />
      ) : route === "exercise_detail" && exerciseId !== null ? (
        <ExerciseDetailView
          exerciseId={exerciseId}
          activeProfileId={activeProfileId}
          allExercises={exercises}
          publicMode={publicMode}
          onBack={() => navigate("exercises")}
          onSelectExercise={navigateToExercise}
          onOpenSkillTree={(family) => navigateToSkillTree(family)}
          onOpenHistory={() => handleOpenExerciseHistory(exerciseId)}
          onExerciseUpdated={handleExerciseUpdated}
          onExerciseDeleted={handleExerciseDeleted}
          onExerciseMerged={handleExerciseMerged}
        />
      ) : route === "history" ? (
        <HistoryView
          sessions={completedSessions}
          totalSessions={completedSessionsTotal}
          loading={loading}
          loadingMore={loadingMoreSessions}
          error={error}
          exercises={exercises}
          selectedExerciseId={progressExerciseId}
          onSelectExerciseId={setProgressExerciseId}
          onOpenSession={navigateToSession}
          onOpenDataImport={() => navigate("data")}
          onOpenRecovery={() => navigate("recovery")}
          onLoadMore={() => void handleLoadMoreSessions()}
          onRetry={() => void loadDashboard(includeArchivedRoutines)}
        />
      ) : route === "recovery" ? (
        <RecoveryView onBack={() => navigate("history")} />
      ) : route === "session_detail" && sessionId !== null ? (
        <SessionDetailView
          sessionId={sessionId}
          onBack={() => navigate("history")}
          onViewExerciseProgress={handleOpenExerciseHistory}
          onDeleted={handleSessionDeletedFromHistory}
        />
      ) : route === "data" ? (
        <DataManagementView
          exercises={exercises}
          publicMode={publicMode}
          currentUser={currentUser}
          onUserUpdated={setCurrentUser}
          onOpenDisclaimer={openDisclaimer}
          onOpenPrivacy={openPrivacy}
          onOpenWelcome={() => navigate("welcome")}
          onBack={() => navigate("history")}
          onDataMutated={handleDataMutated}
        />
      ) : (
        <HomeView
          routines={activeRoutines}
          completedSessions={completedSessions}
          activeSession={activeSession}
          health={health}
          currentUser={currentUser}
          loading={loading}
          error={error}
          startingSession={startingSession}
          progressionSuggestions={masteryOverview?.suggestions ?? []}
          onRetry={() => void loadDashboard(includeArchivedRoutines)}
          onStartRoutine={(routine) => void handleStartRoutine(routine)}
          onStartAdHoc={() => void handleStartAdHoc()}
          onResumeActive={() => navigate("player")}
          onOpenRoutines={() => navigate("routines")}
          onOpenHistory={() => navigate("history")}
          onOpenRecovery={() => navigate("recovery")}
          onOpenExercise={navigateToExercise}
          onOpenDisclaimer={openDisclaimer}
          onOpenPrivacy={openPrivacy}
        />
      )}

      <EquipmentProfilesSheet
        open={profilesSheetOpen}
        profiles={equipmentProfiles}
        activeProfileId={activeProfileId}
        onClose={() => setProfilesSheetOpen(false)}
        onSelectProfile={setActiveProfileId}
        onProfileSaved={handleProfileSaved}
        onProfileDeleted={handleProfileDeleted}
      />
    </AppShell>
  );
}

export default App;
