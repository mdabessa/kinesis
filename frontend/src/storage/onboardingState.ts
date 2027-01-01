export const DISCLAIMER_VERSION = "2026-12";
export const ONBOARDING_STORAGE_KEY = "kinesis.public_onboarding.v1";

export interface OnboardingState {
  completed: boolean;
  disclaimerAcceptedAt: string | null;
  disclaimerVersion: string | null;
  selectedPresetName: string | null;
}

const DEFAULT_STATE: OnboardingState = {
  completed: false,
  disclaimerAcceptedAt: null,
  disclaimerVersion: null,
  selectedPresetName: null,
};

export function loadOnboardingState(): OnboardingState {
  if (typeof window === "undefined") {
    return { ...DEFAULT_STATE };
  }
  try {
    const raw = window.localStorage.getItem(ONBOARDING_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return { ...DEFAULT_STATE };
    }
    const obj = parsed as Record<string, unknown>;
    return {
      completed: obj["completed"] === true,
      disclaimerAcceptedAt:
        typeof obj["disclaimerAcceptedAt"] === "string" ? obj["disclaimerAcceptedAt"] : null,
      disclaimerVersion:
        typeof obj["disclaimerVersion"] === "string" ? obj["disclaimerVersion"] : null,
      selectedPresetName:
        typeof obj["selectedPresetName"] === "string" ? obj["selectedPresetName"] : null,
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function saveOnboardingState(state: OnboardingState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or restricted-context failures.
  }
}

export function markDisclaimerAccepted(selectedPresetName: string | null = null): OnboardingState {
  const next: OnboardingState = {
    completed: true,
    disclaimerAcceptedAt: new Date().toISOString(),
    disclaimerVersion: DISCLAIMER_VERSION,
    selectedPresetName,
  };
  saveOnboardingState(next);
  return next;
}

export function clearOnboardingState(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ONBOARDING_STORAGE_KEY);
  } catch {
    // Ignore restricted-context failures.
  }
}

export function hasAcceptedCurrentDisclaimer(state: OnboardingState): boolean {
  return (
    state.completed &&
    state.disclaimerVersion === DISCLAIMER_VERSION &&
    Boolean(state.disclaimerAcceptedAt)
  );
}
