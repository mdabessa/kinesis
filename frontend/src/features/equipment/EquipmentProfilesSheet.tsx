import { useEffect, useState, type FormEvent } from "react";
import {
  createEquipmentProfile,
  deleteEquipmentProfile,
  updateEquipmentProfile,
  type EquipmentProfileRead,
} from "../../api/client";
import { CheckIcon, EditIcon, PlusIcon, TrashIcon } from "../../components/Icons";
import { BottomSheet, Button, Card, Chip } from "../../components/ui";
import { EQUIPMENT_PROFILE_PRESETS } from "../../utils/equipmentFilter";
import { EQUIPMENT_OPTIONS, formatEquipment } from "../../utils/exerciseLabels";

export interface EquipmentProfilesSheetProps {
  open: boolean;
  profiles: readonly EquipmentProfileRead[];
  activeProfileId: number | null;
  onClose: () => void;
  onSelectProfile: (id: number | null) => void;
  onProfileSaved: (profile: EquipmentProfileRead) => void;
  onProfileDeleted: (profileId: number) => void;
}

type SheetMode = "list" | "create" | "edit";

export function EquipmentProfilesSheet({
  open,
  profiles,
  activeProfileId,
  onClose,
  onSelectProfile,
  onProfileSaved,
  onProfileDeleted,
}: EquipmentProfilesSheetProps) {
  const [mode, setMode] = useState<SheetMode>("list");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [selectedEquipment, setSelectedEquipment] = useState<string[]>([]);
  const [isDefault, setIsDefault] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode("list");
    setEditingId(null);
    setConfirmDeleteId(null);
    setError(null);
  }, [open]);

  const openCreateForm = () => {
    setMode("create");
    setEditingId(null);
    setName("");
    setSelectedEquipment(["floor"]);
    setIsDefault(profiles.length === 0);
    setConfirmDeleteId(null);
    setError(null);
  };

  const openEditForm = (profile: EquipmentProfileRead) => {
    setMode("edit");
    setEditingId(profile.id);
    setName(profile.name);
    setSelectedEquipment([...profile.equipment]);
    setIsDefault(profile.is_default);
    setConfirmDeleteId(null);
    setError(null);
  };

  const applyPreset = (presetName: string, equipment: readonly string[]) => {
    setName(presetName);
    setSelectedEquipment([...equipment]);
    setError(null);
  };

  const toggleEquipment = (code: string) => {
    setSelectedEquipment((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code],
    );
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const cleanedName = name.trim();
    if (!cleanedName) {
      setError("Profile name is required.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const saved =
        mode === "edit" && editingId !== null
          ? await updateEquipmentProfile(editingId, {
              name: cleanedName,
              equipment: selectedEquipment,
              is_default: isDefault,
            })
          : await createEquipmentProfile({
              name: cleanedName,
              equipment: selectedEquipment,
              is_default: isDefault,
            });
      onProfileSaved(saved);
      if (mode === "create") {
        onSelectProfile(saved.id);
      }
      setMode("list");
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save equipment profile");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (profileId: number) => {
    setSaving(true);
    setError(null);
    try {
      await deleteEquipmentProfile(profileId);
      onProfileDeleted(profileId);
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete equipment profile");
    } finally {
      setSaving(false);
    }
  };

  const title =
    mode === "create"
      ? "New Equipment Profile"
      : mode === "edit"
        ? "Edit Equipment Profile"
        : "Equipment Profiles";

  return (
    <BottomSheet open={open} onClose={onClose} title={title}>
      {error && (
        <div
          role="alert"
          className="mb-gutter-md rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
        >
          {error}
        </div>
      )}

      {mode === "list" ? (
        <div className="flex flex-col gap-gutter-sm">
          <button
            type="button"
            onClick={() => {
              onSelectProfile(null);
              onClose();
            }}
            className={[
              "flex min-h-12 w-full items-center justify-between gap-gutter-sm rounded-md border px-gutter-md py-gutter-sm text-left transition-colors duration-tap-feedback ease-tap-feedback",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
              activeProfileId === null
                ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface hover:border-dark-outline",
            ].join(" ")}
          >
            <div>
              <div className="font-headline text-title-md">All equipment</div>
              <div className="text-body-sm opacity-80">Show full catalog and all routines</div>
            </div>
            {activeProfileId === null && <CheckIcon className="h-4 w-4 shrink-0" />}
          </button>

          {profiles.length === 0 ? (
            <Card variant="low" className="text-center">
              <p className="text-body-md text-dark-on-surface-variant">
                No saved profiles yet. Create Home, Park, or Travel presets to filter workouts by
                the gear you have right now.
              </p>
            </Card>
          ) : (
            profiles.map((profile) => {
              const isActive = activeProfileId === profile.id;
              const isConfirmingDelete = confirmDeleteId === profile.id;
              return (
                <Card
                  key={profile.id}
                  variant={isActive ? "focus" : "default"}
                  className="flex flex-col gap-gutter-sm"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectProfile(profile.id);
                      onClose();
                    }}
                    className="flex w-full flex-col gap-1.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary rounded-sm"
                  >
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <div className="flex min-w-0 items-center gap-gutter-xs">
                        <span className="truncate font-headline text-title-md text-dark-on-surface">
                          {profile.name}
                        </span>
                        {profile.is_default && <Chip variant="secondary">Default</Chip>}
                      </div>
                      {isActive && (
                        <CheckIcon className="h-4 w-4 shrink-0 text-dark-primary" />
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {profile.equipment.length === 0 ? (
                        <span className="text-body-sm text-dark-on-surface-variant">
                          No gear selected (bodyweight only)
                        </span>
                      ) : (
                        profile.equipment.map((eq) => (
                          <Chip key={eq} variant="default">
                            {formatEquipment(eq)}
                          </Chip>
                        ))
                      )}
                    </div>
                  </button>

                  <div className="flex items-center justify-end gap-gutter-xs border-t border-dark-outline-variant/60 pt-gutter-xs">
                    {isConfirmingDelete ? (
                      <>
                        <Button
                          variant="secondary"
                          size="md"
                          disabled={saving}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="destructive"
                          size="md"
                          disabled={saving}
                          onClick={() => void handleDelete(profile.id)}
                        >
                          Confirm Delete
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          variant="secondary"
                          size="md"
                          aria-label={`Edit ${profile.name}`}
                          onClick={() => openEditForm(profile)}
                        >
                          <EditIcon className="h-4 w-4" />
                          Edit
                        </Button>
                        <Button
                          variant="icon"
                          size="md"
                          aria-label={`Delete ${profile.name}`}
                          onClick={() => setConfirmDeleteId(profile.id)}
                          className="text-dark-on-surface-variant hover:text-dark-error"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </Card>
              );
            })
          )}

          <div className="pt-gutter-xs">
            <Button variant="primary" size="lg" fullWidth onClick={openCreateForm}>
              <PlusIcon className="h-4 w-4" />
              New Profile
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-gutter-md">
          {mode === "create" && (
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-dark-on-surface-variant">
                Quick presets
              </span>
              <div className="flex flex-wrap gap-gutter-xs">
                {EQUIPMENT_PROFILE_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => applyPreset(preset.name, preset.equipment)}
                    className="min-h-11 rounded-full border border-dark-outline-variant bg-dark-surface-container px-gutter-md font-label text-label-sm text-dark-on-surface hover:border-dark-primary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label
              htmlFor="equipment-profile-name"
              className="font-label text-label-sm text-dark-on-surface-variant"
            >
              Profile Name
            </label>
            <input
              id="equipment-profile-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Home, Park, Travel"
              maxLength={120}
              aria-describedby="equipment-profile-name-hint"
              className="min-h-11 w-full rounded-md border border-dark-outline-variant bg-dark-surface-container-lowest px-gutter-md text-body-lg text-dark-on-surface placeholder:text-dark-outline focus:border-dark-primary focus:outline-none"
            />
            <span
              id="equipment-profile-name-hint"
              className="text-body-sm text-dark-on-surface-variant"
            >
              Must be unique across your saved training locations.
            </span>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm text-dark-on-surface-variant">
              Available equipment ({selectedEquipment.length})
            </span>
            <div className="flex flex-wrap gap-gutter-xs">
              {EQUIPMENT_OPTIONS.map((item) => {
                const selected = selectedEquipment.includes(item.value);
                return (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleEquipment(item.value)}
                    className={[
                      "min-h-11 rounded-full border px-gutter-md font-label text-label-sm transition-colors duration-tap-feedback ease-tap-feedback",
                      "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                      selected
                        ? "border-dark-secondary/60 bg-dark-secondary-container text-dark-on-secondary-container"
                        : "border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface-variant hover:text-dark-on-surface",
                    ].join(" ")}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            aria-pressed={isDefault}
            onClick={() => setIsDefault((prev) => !prev)}
            className={[
              "flex min-h-11 w-full items-center justify-between gap-gutter-sm rounded-md border px-gutter-md py-gutter-xs text-left transition-colors duration-tap-feedback ease-tap-feedback",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
              isDefault
                ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                : "border-dark-outline-variant bg-dark-surface-container-low text-dark-on-surface-variant",
            ].join(" ")}
          >
            <span className="font-label text-label-sm">Default profile</span>
            <span className="font-mono text-mono-sm">{isDefault ? "On" : "Off"}</span>
          </button>

          <div className="flex flex-col gap-gutter-xs pt-gutter-xs">
            <Button type="submit" variant="primary" size="lg" fullWidth disabled={saving}>
              {saving
                ? "Saving..."
                : mode === "edit"
                  ? "Save Changes"
                  : "Create Profile"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              fullWidth
              disabled={saving}
              onClick={() => {
                setMode("list");
                setError(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </BottomSheet>
  );
}
