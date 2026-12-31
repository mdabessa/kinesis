import { useCallback, useEffect, useState } from "react";
import type { TopLevelTab } from "../components/ui/BottomNav";

export type AppRoute = TopLevelTab | "data" | "player";

const ROUTE_PATHS: Record<AppRoute, string> = {
  home: "/",
  routines: "/routines",
  exercises: "/exercises",
  history: "/history",
  data: "/data",
  player: "/session",
};

function parseRouteFromPath(pathname: string): AppRoute {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  switch (normalized) {
    case "/routines":
      return "routines";
    case "/exercises":
      return "exercises";
    case "/history":
      return "history";
    case "/data":
      return "data";
    case "/session":
      return "player";
    default:
      return "home";
  }
}

export function routeToTab(route: AppRoute): TopLevelTab {
  if (route === "data") return "history";
  if (route === "player") return "home";
  return route;
}

export function useAppRoute() {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== "undefined" ? parseRouteFromPath(window.location.pathname) : "home",
  );
  const [lastTab, setLastTab] = useState<TopLevelTab>(() => {
    const initial =
      typeof window !== "undefined" ? parseRouteFromPath(window.location.pathname) : "home";
    return routeToTab(initial);
  });

  useEffect(() => {
    const handlePopState = () => {
      const next = parseRouteFromPath(window.location.pathname);
      setRoute(next);
      if (next !== "player" && next !== "data") {
        setLastTab(next);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next);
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

  const minimizePlayer = useCallback(() => {
    setRoute(lastTab);
    const targetPath = ROUTE_PATHS[lastTab];
    if (typeof window !== "undefined" && window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
  }, [lastTab]);

  return {
    route,
    activeTab: route === "player" ? lastTab : routeToTab(route),
    navigate,
    minimizePlayer,
  };
}
