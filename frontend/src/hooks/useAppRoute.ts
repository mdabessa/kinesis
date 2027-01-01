import { useCallback, useEffect, useState } from "react";
import type { TopLevelTab } from "../components/ui/BottomNav";

export type AppRoute =
  | TopLevelTab
  | "exercise_detail"
  | "skill_tree"
  | "recovery"
  | "routine_new"
  | "routine_detail"
  | "session_detail"
  | "data"
  | "welcome"
  | "disclaimer"
  | "privacy"
  | "player";

interface ParsedLocation {
  route: AppRoute;
  exerciseId: number | null;
  routineId: number | null;
  sessionId: number | null;
}

const ROUTE_PATHS: Record<
  Exclude<AppRoute, "exercise_detail" | "routine_new" | "routine_detail" | "session_detail">,
  string
> = {
  home: "/",
  routines: "/routines",
  exercises: "/exercises",
  skill_tree: "/exercises/tree",
  recovery: "/recovery",
  history: "/history",
  data: "/data",
  welcome: "/welcome",
  disclaimer: "/legal/disclaimer",
  privacy: "/legal/privacy",
  player: "/session",
};

function parseLocation(pathname: string): ParsedLocation {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (normalized === "/exercises/tree") {
    return { route: "skill_tree", exerciseId: null, routineId: null, sessionId: null };
  }
  if (normalized === "/recovery") {
    return { route: "recovery", exerciseId: null, routineId: null, sessionId: null };
  }
  const exerciseMatch = /^\/exercises\/(\d+)$/.exec(normalized);
  if (exerciseMatch && exerciseMatch[1]) {
    return {
      route: "exercise_detail",
      exerciseId: Number(exerciseMatch[1]),
      routineId: null,
      sessionId: null,
    };
  }
  if (normalized === "/routines/new") {
    return { route: "routine_new", exerciseId: null, routineId: null, sessionId: null };
  }
  const routineMatch = /^\/routines\/(\d+)$/.exec(normalized);
  if (routineMatch && routineMatch[1]) {
    return {
      route: "routine_detail",
      exerciseId: null,
      routineId: Number(routineMatch[1]),
      sessionId: null,
    };
  }
  const sessionMatch = /^\/history\/(\d+)$/.exec(normalized);
  if (sessionMatch && sessionMatch[1]) {
    return {
      route: "session_detail",
      exerciseId: null,
      routineId: null,
      sessionId: Number(sessionMatch[1]),
    };
  }
  switch (normalized) {
    case "/routines":
      return { route: "routines", exerciseId: null, routineId: null, sessionId: null };
    case "/exercises":
      return { route: "exercises", exerciseId: null, routineId: null, sessionId: null };
    case "/history":
      return { route: "history", exerciseId: null, routineId: null, sessionId: null };
    case "/data":
      return { route: "data", exerciseId: null, routineId: null, sessionId: null };
    case "/welcome":
      return { route: "welcome", exerciseId: null, routineId: null, sessionId: null };
    case "/legal/disclaimer":
      return { route: "disclaimer", exerciseId: null, routineId: null, sessionId: null };
    case "/legal/privacy":
      return { route: "privacy", exerciseId: null, routineId: null, sessionId: null };
    case "/session":
      return { route: "player", exerciseId: null, routineId: null, sessionId: null };
    default:
      return { route: "home", exerciseId: null, routineId: null, sessionId: null };
  }
}

export function routeToTab(route: AppRoute): TopLevelTab {
  if (route === "data" || route === "session_detail" || route === "recovery") return "history";
  if (route === "exercise_detail" || route === "skill_tree") return "exercises";
  if (route === "routine_new" || route === "routine_detail") return "routines";
  if (route === "player" || route === "welcome" || route === "disclaimer" || route === "privacy") {
    return "home";
  }
  return route;
}

export function useAppRoute() {
  const [location, setLocation] = useState<ParsedLocation>(() =>
    typeof window !== "undefined"
      ? parseLocation(window.location.pathname)
      : { route: "home", exerciseId: null, routineId: null, sessionId: null },
  );
  const [lastTab, setLastTab] = useState<TopLevelTab>(() => {
    const initial =
      typeof window !== "undefined"
        ? parseLocation(window.location.pathname)
        : {
            route: "home" as AppRoute,
            exerciseId: null,
            routineId: null,
            sessionId: null,
          };
    return routeToTab(initial.route);
  });
  const [skillTreeFamily, setSkillTreeFamily] = useState<string>("push");

  useEffect(() => {
    const handlePopState = () => {
      const next = parseLocation(window.location.pathname);
      setLocation(next);
      if (next.route !== "player") {
        setLastTab(routeToTab(next.route));
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navigate = useCallback(
    (
      next: Exclude<
        AppRoute,
        "exercise_detail" | "routine_new" | "routine_detail" | "session_detail"
      >,
    ) => {
      setLocation({ route: next, exerciseId: null, routineId: null, sessionId: null });
      if (next !== "player") {
        setLastTab(routeToTab(next));
      }
      const targetPath = ROUTE_PATHS[next];
      if (typeof window !== "undefined" && window.location.pathname !== targetPath) {
        window.history.pushState({}, "", targetPath);
      }
    },
    [],
  );

  const navigateToExercise = useCallback((exerciseId: number) => {
    setLocation({ route: "exercise_detail", exerciseId, routineId: null, sessionId: null });
    setLastTab("exercises");
    const targetPath = `/exercises/${exerciseId}`;
    if (typeof window !== "undefined" && window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
  }, []);

  const navigateToSkillTree = useCallback((family?: string | null) => {
    if (family && family.trim()) {
      setSkillTreeFamily(family.trim().toLowerCase());
    }
    setLocation({ route: "skill_tree", exerciseId: null, routineId: null, sessionId: null });
    setLastTab("exercises");
    if (typeof window !== "undefined" && window.location.pathname !== "/exercises/tree") {
      window.history.pushState({}, "", "/exercises/tree");
    }
  }, []);

  const navigateToNewRoutine = useCallback(() => {
    setLocation({ route: "routine_new", exerciseId: null, routineId: null, sessionId: null });
    setLastTab("routines");
    if (typeof window !== "undefined" && window.location.pathname !== "/routines/new") {
      window.history.pushState({}, "", "/routines/new");
    }
  }, []);

  const navigateToRoutine = useCallback((routineId: number) => {
    setLocation({ route: "routine_detail", exerciseId: null, routineId, sessionId: null });
    setLastTab("routines");
    const targetPath = `/routines/${routineId}`;
    if (typeof window !== "undefined" && window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
  }, []);

  const navigateToSession = useCallback((sessionId: number) => {
    setLocation({ route: "session_detail", exerciseId: null, routineId: null, sessionId });
    setLastTab("history");
    const targetPath = `/history/${sessionId}`;
    if (typeof window !== "undefined" && window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
  }, []);

  const minimizePlayer = useCallback(() => {
    setLocation({ route: lastTab, exerciseId: null, routineId: null, sessionId: null });
    const targetPath = ROUTE_PATHS[lastTab];
    if (typeof window !== "undefined" && window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
  }, [lastTab]);

  return {
    route: location.route,
    exerciseId: location.exerciseId,
    routineId: location.routineId,
    sessionId: location.sessionId,
    activeTab: location.route === "player" ? lastTab : routeToTab(location.route),
    skillTreeFamily,
    navigate,
    navigateToExercise,
    navigateToSkillTree,
    navigateToNewRoutine,
    navigateToRoutine,
    navigateToSession,
    minimizePlayer,
  };
}
