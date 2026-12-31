import type { EquipmentProfileRead } from "../../api/client";
import { SlidersIcon } from "../../components/Icons";

export interface EquipmentProfileBarProps {
  profiles: readonly EquipmentProfileRead[];
  activeProfileId: number | null;
  onSelectProfile: (id: number | null) => void;
  onManageProfiles: () => void;
}

export function EquipmentProfileBar({
  profiles,
  activeProfileId,
  onSelectProfile,
  onManageProfiles,
}: EquipmentProfileBarProps) {
  return (
    <div
      aria-label="Equipment profile filter"
      className="mb-gutter-sm flex items-center gap-gutter-xs overflow-x-auto pb-1"
    >
      <button
        type="button"
        aria-pressed={activeProfileId === null}
        onClick={() => onSelectProfile(null)}
        className={[
          "min-h-11 shrink-0 rounded-full border px-gutter-md font-label text-label-sm whitespace-nowrap transition-colors duration-tap-feedback ease-tap-feedback",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
          activeProfileId === null
            ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
            : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant hover:text-dark-on-surface",
        ].join(" ")}
      >
        All gear
      </button>

      {profiles.map((profile) => {
        const active = activeProfileId === profile.id;
        return (
          <button
            key={profile.id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelectProfile(active ? null : profile.id)}
            className={[
              "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-gutter-md font-label text-label-sm whitespace-nowrap transition-colors duration-tap-feedback ease-tap-feedback",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
              active
                ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant hover:text-dark-on-surface",
            ].join(" ")}
          >
            <span>{profile.name}</span>
            <span className="font-mono text-mono-sm opacity-75 tabular-nums">
              {profile.equipment.length}
            </span>
          </button>
        );
      })}

      <button
        type="button"
        aria-label="Manage equipment profiles"
        onClick={onManageProfiles}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-dark-outline-variant bg-dark-surface-container-low px-gutter-md font-label text-label-sm text-dark-on-surface-variant whitespace-nowrap transition-colors duration-tap-feedback ease-tap-feedback hover:text-dark-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
      >
        <SlidersIcon className="h-3.5 w-3.5" />
        <span>Profiles</span>
      </button>
    </div>
  );
}
