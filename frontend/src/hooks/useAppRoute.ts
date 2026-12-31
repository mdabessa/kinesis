import { useCallback, useEffect, useState } from "react";
import type { TopLevelTab } from "../components/ui/BottomNav";

export type AppRoute =
  | TopLevelTab
  | "exercise_detail"
  | "routine_new"
  | "routine_detail"
  | "data"
  | "player";

interface ParsedLocation {
  route: AppRoute;
  exerciseId: number | null;
  routineId: number | null;
}

const ROUTE_PATHS: Record<
  Exclude<AppRoute, "exercise_detail" | "routine_new" | "routine_detail">,
  string
> = {
  home: "/",
  routines: "/routines",
  exercises: "/exercises",
  history: "/history",
  data: "/data",
  player: "/session",
};

function parseLocation(pathname: string): ParsedLocation {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  const exerciseMatch = /^\/exercises\/(\d+)$/.exec(normalized);
  if (exerciseMatch && exerciseMatch[1]) {
    return {
      route: "exercise_detail",
      exerciseId: Number(exerciseMatch[1]),
      routineId: null,
    };
  }
  if (normalized === "/routines/new") {
    return { route: "routine_new", exerciseId: null, routineId: null };
  }
  const routineMatch = /^\/routines\/(\d+)$/.exec(normalized);
  if (routineMatch && routineMatch[1]) {
    return {
      route: "routine_detail",
      exerciseId: null,
      routineId: Number(routineMatch[1]),
    };
  }
  switch (normalized) {
    case "/routines":
      return { route: "routines", exerciseId: null, routineId: null };
    case "/exercises":
      return { route: "exercises", exerciseId: null, routineId: null };
    case "/history":
      return { route: "history", exerciseId: null, routineId: null };
    case "/data":
      return { route: "data", exerciseId: null, routineId: null };
    case "/session":
      return { route: "player", exerciseId: null, routineId: null };
    default:
      return { route: "home", exerciseId: null, routineId: null };
  }
}

export function routeToTab(route: AppRoute): TopLevelTab {
  if (route === "data") return "history";
  if (route === "exercise_detail") return "exercises";
  if (route === "routine_new" || route === "routine_detail") return "routines";
  if (route === "player") return "home";
  return route;
}

export function useAppRoute() {
  const [location, setLocation] = useState<ParsedLocation>(() =>
    typeof window !== "undefined"
      ? parseLocation(window.location.pathname)
      : { route: "home", exerciseId: null, routineId: null },
  );
  const [lastTab, setLastTab] = useState<TopLevelTab>(() => {
    const initial =
      typeof window !== "undefined"
        ? parseLocation(window.location.pathname)
        : { route: "home" as AppRoute, exerciseId: null, routineId: null };
    return routeToTab(initial.route);
  });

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
    (next: Exclude<AppRoute, "exercise_detail" | "routine_new" | "routine_detail">) => {
      setLocation({ route: next, exerciseId: null, routineId: null });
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
    setLocation({ route: "exercise_detail", exerciseId, routineId: null });
    setLastTab("exercises");
    const targetPath = `/exercises/${exerciseId}`;
    if (typeof window !== "undefined" && window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
  }, []);

  const navigateToNewRoutine = useCallback(() => {
    setLocation({ route: "routine_new", exerciseId: null, routineId: null });
    setLastTab("routines");
    if (typeof window !== "undefined" && window.location.pathname !== "/routines/new") {
      window.history.pushState({}, "", "/routines/new");
    }
  }, []);

  const navigateToRoutine = useCallback((routineId: number) => {
    setLocation({ route: "routine_detail", exerciseId: null, routineId });
    setLastTab("routines");
    const targetPath = `/routines/${routineId}`;
    if (typeof window !== "undefined" && window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
  }, []);

  const minimizePlayer = useCallback(() => {
    setLocation({ route: lastTab, exerciseId: null, routineId: null });
    const targetPath = ROUTE_PATHS[lastTab];
    if (typeof window !== "undefined" && window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
  }, [lastTab]);

  return {
    route: location.route,
    exerciseId: location.exerciseId,
    routineId: location.routineId,
    activeTab: location.route === "player" ? lastTab : routeToTab(location.route),
    navigate,
    navigateToExercise,
    navigateToNewRoutine,
    navigateToRoutine,
    minimizePlayer,
  };
}
