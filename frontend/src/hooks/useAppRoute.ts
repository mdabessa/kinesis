import { useCallback, useEffect, useState } from "react";
import type { TopLevelTab } from "../components/ui/BottomNav";

export type AppRoute = TopLevelTab | "exercise_detail" | "data" | "player";

interface ParsedLocation {
  route: AppRoute;
  exerciseId: number | null;
}

const ROUTE_PATHS: Record<Exclude<AppRoute, "exercise_detail">, string> = {
  home: "/",
  routines: "/routines",
  exercises: "/exercises",
  history: "/history",
  data: "/data",
  player: "/session",
};

function parseLocation(pathname: string): ParsedLocation {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  const detailMatch = /^\/exercises\/(\d+)$/.exec(normalized);
  if (detailMatch && detailMatch[1]) {
    return { route: "exercise_detail", exerciseId: Number(detailMatch[1]) };
  }
  switch (normalized) {
    case "/routines":
      return { route: "routines", exerciseId: null };
    case "/exercises":
      return { route: "exercises", exerciseId: null };
    case "/history":
      return { route: "history", exerciseId: null };
    case "/data":
      return { route: "data", exerciseId: null };
    case "/session":
      return { route: "player", exerciseId: null };
    default:
      return { route: "home", exerciseId: null };
  }
}

export function routeToTab(route: AppRoute): TopLevelTab {
  if (route === "data") return "history";
  if (route === "exercise_detail") return "exercises";
  if (route === "player") return "home";
  return route;
}

export function useAppRoute() {
  const [location, setLocation] = useState<ParsedLocation>(() =>
    typeof window !== "undefined"
      ? parseLocation(window.location.pathname)
      : { route: "home", exerciseId: null },
  );
  const [lastTab, setLastTab] = useState<TopLevelTab>(() => {
    const initial =
      typeof window !== "undefined"
        ? parseLocation(window.location.pathname)
        : { route: "home" as AppRoute, exerciseId: null };
    return routeToTab(initial.route);
  });

  useEffect(() => {
    const handlePopState = () => {
      const next = parseLocation(window.location.pathname);
      setLocation(next);
      if (next.route !== "player" && next.route !== "data" && next.route !== "exercise_detail") {
        setLastTab(next.route);
      } else if (next.route === "exercise_detail") {
        setLastTab("exercises");
      } else if (next.route === "data") {
        setLastTab("history");
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navigate = useCallback((next: Exclude<AppRoute, "exercise_detail">) => {
    setLocation({ route: next, exerciseId: null });
    if (next !== "player" && next !== "data") {
      setLastTab(next);
    } else if (next === "data") {
      setLastTab("history");
    }
    const targetPath = ROUTE_PATHS[next];
    if (typeof window !== "undefined" && window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
  }, []);

  const navigateToExercise = useCallback((exerciseId: number) => {
    setLocation({ route: "exercise_detail", exerciseId });
    setLastTab("exercises");
    const targetPath = `/exercises/${exerciseId}`;
    if (typeof window !== "undefined" && window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
  }, []);

  const minimizePlayer = useCallback(() => {
    setLocation({ route: lastTab, exerciseId: null });
    const targetPath = ROUTE_PATHS[lastTab];
    if (typeof window !== "undefined" && window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
  }, [lastTab]);

  return {
    route: location.route,
    exerciseId: location.exerciseId,
    activeTab: location.route === "player" ? lastTab : routeToTab(location.route),
    navigate,
    navigateToExercise,
    minimizePlayer,
  };
}
