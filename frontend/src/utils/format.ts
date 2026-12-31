const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const WEEKDAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"] as const;

export function getWeekdayLetters(): readonly string[] {
  return WEEKDAY_LETTERS;
}

/** Convert a JS Date into backend weekday index: 0 = Monday .. 6 = Sunday. */
export function toBackendWeekday(date: Date): number {
  return (date.getDay() + 6) % 7;
}

/** Format backend weekday indexes [0, 3] as "Mon & Thu" or "Mon · Wed · Fri". */
export function formatWeekdays(weekdays: readonly number[]): string {
  const unique = Array.from(new Set(weekdays))
    .filter((d) => d >= 0 && d <= 6)
    .sort((a, b) => a - b)
    .map((d) => WEEKDAY_SHORT[d]);

  if (unique.length === 0) return "Flexible";
  if (unique.length === 1) return unique[0] ?? "Flexible";
  if (unique.length === 2) return `${unique[0]} & ${unique[1]}`;
  return unique.join(" · ");
}

/** Format elapsed seconds as MM:SS (or H:MM:SS when >= 1 hour). */
export function formatElapsed(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

/** Format duration seconds for summary readouts like "2h 15m" or "54m". */
export function formatDurationCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const totalMinutes = Math.floor(safe / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  if (totalMinutes > 0) return `${totalMinutes}m`;
  return `${safe}s`;
}

/** Return ISO 8601 week number (1..53) and year label like "W14". */
export function getIsoWeekLabel(date: Date): string {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `W${String(weekNo).padStart(2, "0")}`;
}

/** Return Monday 00:00:00.000 local time for the week containing `date`. */
export function getWeekStart(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = toBackendWeekday(start);
  start.setDate(start.getDate() - offset);
  start.setHours(0, 0, 0, 0);
  return start;
}

/** Format a session ISO date relative to `now` ("Today", "Yesterday", or "Mon, Apr 6"). */
export function formatRelativeDate(isoString: string, now: Date = new Date()): string {
  const target = new Date(isoString);
  if (Number.isNaN(target.getTime())) return isoString;

  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const diffDays = Math.round((startToday - startTarget) / 86_400_000);

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return target.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/** Compute active elapsed wall-clock seconds for a running session. */
export function computeSessionElapsedSeconds(
  startedAtIso: string,
  pausedDurationSeconds: number,
  nowMs: number = Date.now(),
): number {
  const startedMs = Date.parse(startedAtIso);
  if (Number.isNaN(startedMs)) return 0;
  return Math.max(0, Math.floor((nowMs - startedMs) / 1000) - pausedDurationSeconds);
}
