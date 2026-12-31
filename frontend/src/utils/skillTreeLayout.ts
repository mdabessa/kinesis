import type { ExerciseMasteryItem, SkillTreeEdge } from "../api/client";

export const SKILL_TREE_NODE_WIDTH = 160;
export const SKILL_TREE_NODE_HEIGHT = 72;
const COL_GAP = 20;
const ROW_GAP = 44;
const COMP_GAP = 32;
const PADDING = 16;

export type SkillTreeEdgeTone = "mastered" | "active" | "locked";

export interface PositionedNode {
  item: ExerciseMasteryItem;
  x: number;
  y: number;
  layer: number;
  componentIndex: number;
}

export interface PositionedEdge {
  edge: SkillTreeEdge;
  path: string;
  tone: SkillTreeEdgeTone;
}

export interface SkillTreeLayout {
  width: number;
  height: number;
  nodes: PositionedNode[];
  edges: PositionedEdge[];
  standalone: ExerciseMasteryItem[];
}

function compareItems(a: ExerciseMasteryItem, b: ExerciseMasteryItem): number {
  if (a.exercise.difficulty !== b.exercise.difficulty) {
    return a.exercise.difficulty - b.exercise.difficulty;
  }
  return a.exercise.name.localeCompare(b.exercise.name);
}

/**
 * Deterministic, cycle-safe layered DAG layout grouped into connected components.
 */
export function computeSkillTreeLayout(
  items: readonly ExerciseMasteryItem[],
  edges: readonly SkillTreeEdge[],
): SkillTreeLayout {
  const itemById = new Map<number, ExerciseMasteryItem>();
  for (const item of items) {
    itemById.set(item.exercise_id, item);
  }

  const hierarchyEdges = edges.filter(
    (e) =>
      (e.relation_type === "progression" || e.relation_type === "prerequisite") &&
      e.from_exercise_id !== e.to_exercise_id &&
      itemById.has(e.from_exercise_id) &&
      itemById.has(e.to_exercise_id),
  );

  const dagIds = new Set<number>();
  const undirected = new Map<number, Set<number>>();
  const outgoing = new Map<number, number[]>();
  const incoming = new Map<number, number[]>();

  for (const edge of hierarchyEdges) {
    const src = edge.from_exercise_id;
    const dst = edge.to_exercise_id;
    dagIds.add(src);
    dagIds.add(dst);

    if (!undirected.has(src)) undirected.set(src, new Set());
    if (!undirected.has(dst)) undirected.set(dst, new Set());
    undirected.get(src)!.add(dst);
    undirected.get(dst)!.add(src);

    if (!outgoing.has(src)) outgoing.set(src, []);
    outgoing.get(src)!.push(dst);

    if (!incoming.has(dst)) incoming.set(dst, []);
    incoming.get(dst)!.push(src);
  }

  const standalone = items.filter((item) => !dagIds.has(item.exercise_id)).sort(compareItems);

  if (dagIds.size === 0) {
    return {
      width: PADDING * 2 + SKILL_TREE_NODE_WIDTH,
      height: PADDING * 2 + SKILL_TREE_NODE_HEIGHT,
      nodes: [],
      edges: [],
      standalone,
    };
  }

  // Partition DAG nodes into connected components
  const visited = new Set<number>();
  const components: number[][] = [];
  for (const id of dagIds) {
    if (visited.has(id)) continue;
    const queue = [id];
    const comp: number[] = [];
    visited.add(id);
    while (queue.length > 0) {
      const current = queue.shift()!;
      comp.push(current);
      for (const next of undirected.get(current) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    comp.sort((a, b) => compareItems(itemById.get(a)!, itemById.get(b)!));
    components.push(comp);
  }

  components.sort((a, b) => {
    const minA = Math.min(...a.map((id) => itemById.get(id)!.exercise.difficulty));
    const minB = Math.min(...b.map((id) => itemById.get(id)!.exercise.difficulty));
    if (minA !== minB) return minA - minB;
    if (a.length !== b.length) return b.length - a.length;
    return compareItems(itemById.get(a[0]!)!, itemById.get(b[0]!)!);
  });

  const positionedNodes: PositionedNode[] = [];
  const nodePosById = new Map<number, PositionedNode>();
  let offsetX = PADDING;
  let maxBottom = PADDING;

  components.forEach((comp, componentIndex) => {
    const compSet = new Set(comp);
    const inDegree = new Map<number, number>();
    const layerOf = new Map<number, number>();

    for (const id of comp) {
      const parents = (incoming.get(id) ?? []).filter((p) => compSet.has(p));
      inDegree.set(id, parents.length);
      layerOf.set(id, 0);
    }

    // Kahn's topological longest-path layer assignment (safe against cycles)
    const queue = comp
      .filter((id) => (inDegree.get(id) ?? 0) === 0)
      .sort((a, b) => compareItems(itemById.get(a)!, itemById.get(b)!));
    const processed = new Set<number>();

    while (queue.length > 0) {
      const u = queue.shift()!;
      processed.add(u);
      const uLayer = layerOf.get(u) ?? 0;
      for (const v of outgoing.get(u) ?? []) {
        if (!compSet.has(v)) continue;
        const candidate = uLayer + 1;
        if (candidate > (layerOf.get(v) ?? 0)) {
          layerOf.set(v, candidate);
        }
        const nextDeg = (inDegree.get(v) ?? 1) - 1;
        inDegree.set(v, nextDeg);
        if (nextDeg === 0) {
          queue.push(v);
        }
      }
    }

    // Fallback for any nodes caught in a cycle so layout always terminates
    if (processed.size < comp.length) {
      const remaining = comp
        .filter((id) => !processed.has(id))
        .sort((a, b) => compareItems(itemById.get(a)!, itemById.get(b)!));
      for (const id of remaining) {
        const processedParents = (incoming.get(id) ?? []).filter(
          (p) => compSet.has(p) && processed.has(p),
        );
        const fallbackLayer =
          processedParents.length > 0
            ? Math.max(...processedParents.map((p) => (layerOf.get(p) ?? 0) + 1))
            : 0;
        layerOf.set(id, fallbackLayer);
        processed.add(id);
      }
    }

    const layersMap = new Map<number, number[]>();
    let maxLayer = 0;
    for (const id of comp) {
      const l = layerOf.get(id) ?? 0;
      if (l > maxLayer) maxLayer = l;
      if (!layersMap.has(l)) layersMap.set(l, []);
      layersMap.get(l)!.push(id);
    }

    // Order each layer by barycenter of parents in earlier layers
    const colIndexOf = new Map<number, number>();
    let maxLayerWidth = 1;
    for (let l = 0; l <= maxLayer; l += 1) {
      const layerIds = layersMap.get(l) ?? [];
      layerIds.sort((a, b) => {
        const parentsA = (incoming.get(a) ?? []).filter(
          (p) => compSet.has(p) && colIndexOf.has(p),
        );
        const parentsB = (incoming.get(b) ?? []).filter(
          (p) => compSet.has(p) && colIndexOf.has(p),
        );
        const baryA =
          parentsA.length > 0
            ? parentsA.reduce((sum, p) => sum + (colIndexOf.get(p) ?? 0), 0) / parentsA.length
            : Number.POSITIVE_INFINITY;
        const baryB =
          parentsB.length > 0
            ? parentsB.reduce((sum, p) => sum + (colIndexOf.get(p) ?? 0), 0) / parentsB.length
            : Number.POSITIVE_INFINITY;
        if (baryA !== baryB && Number.isFinite(baryA) && Number.isFinite(baryB)) {
          return baryA - baryB;
        }
        return compareItems(itemById.get(a)!, itemById.get(b)!);
      });
      layerIds.forEach((id, idx) => colIndexOf.set(id, idx));
      if (layerIds.length > maxLayerWidth) maxLayerWidth = layerIds.length;
    }

    const compPixelWidth =
      maxLayerWidth * SKILL_TREE_NODE_WIDTH + (maxLayerWidth - 1) * COL_GAP;

    for (let l = 0; l <= maxLayer; l += 1) {
      const layerIds = layersMap.get(l) ?? [];
      if (layerIds.length === 0) continue;
      const rowPixelWidth =
        layerIds.length * SKILL_TREE_NODE_WIDTH + (layerIds.length - 1) * COL_GAP;
      const rowStartX = offsetX + (compPixelWidth - rowPixelWidth) / 2;
      const y = PADDING + l * (SKILL_TREE_NODE_HEIGHT + ROW_GAP);

      layerIds.forEach((id, colIdx) => {
        const x = rowStartX + colIdx * (SKILL_TREE_NODE_WIDTH + COL_GAP);
        const positioned: PositionedNode = {
          item: itemById.get(id)!,
          x,
          y,
          layer: l,
          componentIndex,
        };
        positionedNodes.push(positioned);
        nodePosById.set(id, positioned);
      });

      const bottom = y + SKILL_TREE_NODE_HEIGHT;
      if (bottom > maxBottom) maxBottom = bottom;
    }

    offsetX += compPixelWidth + COMP_GAP;
  });

  const width = Math.max(PADDING * 2 + SKILL_TREE_NODE_WIDTH, offsetX - COMP_GAP + PADDING);
  const height = maxBottom + PADDING;

  const positionedEdges: PositionedEdge[] = [];
  for (const edge of hierarchyEdges) {
    const src = nodePosById.get(edge.from_exercise_id);
    const dst = nodePosById.get(edge.to_exercise_id);
    if (!src || !dst) continue;

    const x1 = src.x + SKILL_TREE_NODE_WIDTH / 2;
    const y1 = src.y + SKILL_TREE_NODE_HEIGHT;
    const x2 = dst.x + SKILL_TREE_NODE_WIDTH / 2;
    const y2 = dst.y;
    const midY = (y1 + y2) / 2;
    const path = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;

    let tone: SkillTreeEdgeTone = "locked";
    if (src.item.status === "mastered" && dst.item.status === "mastered") {
      tone = "mastered";
    } else if (
      src.item.status === "mastered" &&
      (dst.item.status === "working_on" || dst.item.status === "available")
    ) {
      tone = "active";
    }

    positionedEdges.push({ edge, path, tone });
  }

  return {
    width,
    height,
    nodes: positionedNodes,
    edges: positionedEdges,
    standalone,
  };
}
