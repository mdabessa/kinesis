import { useCallback, useEffect, useMemo, useState } from "react";
import {
  fetchSkillTree,
  type EquipmentProfileRead,
  type ExerciseMasteryItem,
  type SkillTreeResponse,
} from "../../api/client";
import { ArrowLeftIcon, GitBranchIcon } from "../../components/Icons";
import {
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  ExerciseRow,
  MetricStrip,
  SectionHeader,
} from "../../components/ui";
import { formatMovementFamily, MOVEMENT_FAMILIES } from "../../utils/exerciseLabels";
import { computeSkillTreeLayout } from "../../utils/skillTreeLayout";
import { EquipmentProfileBar } from "../equipment/EquipmentProfileBar";
import { MasteryCard } from "./MasteryCard";
import { SkillTreeSvg } from "./SkillTreeSvg";

export interface SkillTreeViewProps {
  initialFamily?: string;
  equipmentProfiles?: readonly EquipmentProfileRead[];
  activeProfileId?: number | null;
  onSelectProfile?: (id: number | null) => void;
  onManageProfiles?: () => void;
  onBack: () => void;
  onSelectExercise: (id: number) => void;
}

export function SkillTreeView({
  initialFamily = "push",
  equipmentProfiles = [],
  activeProfileId = null,
  onSelectProfile,
  onManageProfiles,
  onBack,
  onSelectExercise,
}: SkillTreeViewProps) {
  const [selectedFamily, setSelectedFamily] = useState<string>(initialFamily || "push");
  const [tree, setTree] = useState<SkillTreeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);

  useEffect(() => {
    if (initialFamily && initialFamily !== selectedFamily) {
      setSelectedFamily(initialFamily);
    }
    // Only sync when initialFamily prop explicitly changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFamily]);

  const loadTree = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSkillTree({
        movement_family: selectedFamily,
        equipment_profile_id: activeProfileId,
      });
      setTree(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load skill tree.");
    } finally {
      setLoading(false);
    }
  }, [selectedFamily, activeProfileId]);

  useEffect(() => {
    setSelectedNodeId(null);
    void loadTree();
  }, [loadTree]);

  const familyOptions = useMemo(() => {
    if (tree && tree.available_families.length > 0) {
      return tree.available_families.map((value) => ({
        value,
        label: formatMovementFamily(value),
      }));
    }
    return MOVEMENT_FAMILIES;
  }, [tree]);

  const layout = useMemo(() => {
    if (!tree) return null;
    return computeSkillTreeLayout(tree.nodes, tree.edges);
  }, [tree]);

  const nodeById = useMemo(() => {
    const map = new Map<number, ExerciseMasteryItem>();
    for (const node of tree?.nodes ?? []) {
      map.set(node.exercise_id, node);
    }
    return map;
  }, [tree]);

  const selectedNode = selectedNodeId !== null ? (nodeById.get(selectedNodeId) ?? null) : null;

  const connectedNeighbors = useMemo(() => {
    if (!tree || selectedNodeId === null) {
      return { regressions: [] as ExerciseMasteryItem[], progressions: [] as ExerciseMasteryItem[] };
    }
    const regIds = new Set<number>();
    const progIds = new Set<number>();
    for (const edge of tree.edges) {
      if (edge.relation_type !== "progression" && edge.relation_type !== "prerequisite") continue;
      if (edge.to_exercise_id === selectedNodeId) regIds.add(edge.from_exercise_id);
      if (edge.from_exercise_id === selectedNodeId) progIds.add(edge.to_exercise_id);
    }
    return {
      regressions: [...regIds].map((id) => nodeById.get(id)).filter((n): n is ExerciseMasteryItem => Boolean(n)),
      progressions: [...progIds].map((id) => nodeById.get(id)).filter((n): n is ExerciseMasteryItem => Boolean(n)),
    };
  }, [tree, selectedNodeId, nodeById]);

  return (
    <div className="flex flex-col">
      <header className="mb-gutter-md flex items-center justify-between gap-gutter-sm border-b border-dark-outline-variant pb-gutter-sm">
        <div className="flex min-w-0 items-center gap-gutter-xs">
          <Button
            variant="icon"
            size="md"
            aria-label="Back to Exercises"
            onClick={onBack}
            className="shrink-0"
          >
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-gutter-sm">
              <h1 className="font-display text-headline-lg text-dark-on-surface">
                Skill Tree
              </h1>
              {tree && (
                <span className="inline-flex min-w-6 items-center justify-center rounded-full border border-dark-outline-variant bg-dark-surface-container-highest px-gutter-sm font-mono text-mono-sm text-dark-on-surface-variant tabular-nums">
                  {tree.summary.total_exercises}
                </span>
              )}
            </div>
            <p className="text-body-md text-dark-on-surface-variant">
              Locked → Working On → Mastered
            </p>
          </div>
        </div>
      </header>

      {onManageProfiles && (
        <EquipmentProfileBar
          profiles={equipmentProfiles}
          activeProfileId={activeProfileId}
          onSelectProfile={(id) => onSelectProfile?.(id)}
          onManageProfiles={onManageProfiles}
        />
      )}

      <div
        aria-label="Skill tree branches"
        className="mb-gutter-md flex items-center gap-gutter-xs overflow-x-auto pb-1"
      >
        {familyOptions.map((family) => {
          const active = selectedFamily === family.value;
          return (
            <button
              key={family.value}
              type="button"
              aria-pressed={active}
              onClick={() => setSelectedFamily(family.value)}
              className={[
                "min-h-11 shrink-0 rounded-full border px-gutter-md font-label text-label-sm whitespace-nowrap transition-colors duration-tap-feedback ease-tap-feedback",
                "focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary",
                active
                  ? "border-dark-primary/60 bg-dark-primary-container text-dark-on-primary-container"
                  : "border-dark-outline-variant bg-dark-surface-container text-dark-on-surface-variant hover:text-dark-on-surface",
              ].join(" ")}
            >
              {family.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="mb-gutter-md flex items-center justify-between gap-gutter-sm rounded-md border border-dark-error/40 bg-dark-error-container px-gutter-md py-gutter-sm text-body-md text-dark-on-error-container"
        >
          <span className="min-w-0 truncate">{error}</span>
          <Button variant="secondary" size="md" onClick={() => void loadTree()} className="shrink-0">
            Retry
          </Button>
        </div>
      )}

      {tree && (
        <div className="mb-gutter-md">
          <MetricStrip
            ariaLabel="Branch mastery counts"
            items={[
              { label: "Mastered", value: tree.summary.mastered_count, tone: "pr" },
              { label: "Working", value: tree.summary.working_on_count, tone: "primary" },
              { label: "Ready", value: tree.summary.available_count, tone: "secondary" },
              { label: "Locked", value: tree.summary.locked_count },
            ]}
          />
        </div>
      )}

      {loading && !tree ? (
        <Card variant="low" className="py-gutter-xl text-center">
          <p className="font-mono text-mono-sm text-dark-on-surface-variant">
            Loading skill tree...
          </p>
        </Card>
      ) : layout && layout.nodes.length > 0 ? (
        <SkillTreeSvg
          layout={layout}
          selectedExerciseId={selectedNodeId}
          onSelectNode={setSelectedNodeId}
        />
      ) : (
        <EmptyState
          icon={<GitBranchIcon className="h-5 w-5" />}
          title="No connected progression chains"
          description={
            activeProfileId !== null
              ? "Switch to All gear or choose another movement branch to view progression chains."
              : "Add progression or prerequisite links between exercises in this branch to build a tree."
          }
          action={
            activeProfileId !== null ? (
              <Button
                variant="secondary"
                size="md"
                fullWidth
                onClick={() => onSelectProfile?.(null)}
              >
                Show all equipment
              </Button>
            ) : undefined
          }
        />
      )}

      {layout && layout.standalone.length > 0 && (
        <section aria-label="Standalone movements" className="mt-gutter-md">
          <SectionHeader title="Standalone Movements" count={layout.standalone.length} />
          <div className="flex flex-col gap-gutter-sm">
            {layout.standalone.map((item) => (
              <ExerciseRow
                key={item.exercise_id}
                exercise={item.exercise}
                masteryStatus={item.status}
                onClick={() => setSelectedNodeId(item.exercise_id)}
              />
            ))}
          </div>
        </section>
      )}

      <BottomSheet
        open={selectedNode !== null}
        onClose={() => setSelectedNodeId(null)}
        title={selectedNode?.exercise.name ?? "Exercise"}
        footer={
          selectedNode ? (
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={() => onSelectExercise(selectedNode.exercise_id)}
            >
              Open Exercise Details
            </Button>
          ) : undefined
        }
      >
        {selectedNode && (
          <div className="flex flex-col gap-gutter-md">
            <MasteryCard
              mastery={selectedNode}
              onSelectExercise={(id) => {
                if (nodeById.has(id)) {
                  setSelectedNodeId(id);
                } else {
                  onSelectExercise(id);
                }
              }}
            />

            {connectedNeighbors.regressions.length > 0 && (
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
                  Earlier Steps
                </span>
                <div className="flex flex-wrap gap-gutter-xs">
                  {connectedNeighbors.regressions.map((node) => (
                    <button
                      key={node.exercise_id}
                      type="button"
                      onClick={() => setSelectedNodeId(node.exercise_id)}
                      className="min-h-11 rounded-full border border-dark-outline-variant bg-dark-surface-container px-gutter-md font-label text-label-sm text-dark-on-surface hover:border-dark-primary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
                    >
                      <Chip variant="default" className="mr-1.5 border-0 bg-transparent px-0 py-0">
                        Lv {node.exercise.difficulty}
                      </Chip>
                      {node.exercise.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {connectedNeighbors.progressions.length > 0 && (
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm uppercase tracking-wider text-dark-on-surface-variant">
                  Next Steps
                </span>
                <div className="flex flex-wrap gap-gutter-xs">
                  {connectedNeighbors.progressions.map((node) => (
                    <button
                      key={node.exercise_id}
                      type="button"
                      onClick={() => setSelectedNodeId(node.exercise_id)}
                      className="min-h-11 rounded-full border border-dark-outline-variant bg-dark-surface-container px-gutter-md font-label text-label-sm text-dark-on-surface hover:border-dark-primary/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-dark-primary"
                    >
                      <Chip variant="default" className="mr-1.5 border-0 bg-transparent px-0 py-0">
                        Lv {node.exercise.difficulty}
                      </Chip>
                      {node.exercise.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
