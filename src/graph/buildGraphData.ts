/**
 * 领域数据 → 三维图数据（three-forcegraph / d3-force-3d 格式）的转换层。
 * Character/Relationship → nodes/links，
 * 集中处理：degree 计算、体积映射、固定节点（fx/fy/fz）、
 * 同对多边曲率错开与悬空数据过滤。
 */
import type { Character, CharacterPosition } from '../types/character';
import type { Relationship, RelationshipDirection, RelationshipType } from '../types/relationship';
import {
  ROLE_COLOR,
  RELATION_TYPE_COLOR,
  edgeWidthByStrength,
  nodeValByDegree,
} from './graphStyles';

/** buildGraphData 的输入。 */
export interface BuildGraphDataInput {
  /** 全部人物。 */
  characters: Character[];
  /** 全部关系（人工确认数据，全部渲染）。 */
  relationships: Relationship[];
}

/** 图节点：在领域字段之上附加渲染所需的派生字段。 */
export interface GraphNode {
  /** 人物 ID。 */
  id: string;
  /** 人物名（标签与提示）。 */
  name: string;
  /** 人物定位（颜色映射）。 */
  role: Character['role'];
  /** 参与的关系数量。 */
  degree: number;
  /** 节点体积值（nodeValByDegree）。 */
  val: number;
  /** 基础颜色（按定位映射）。 */
  color: string;
  /** 固定 X（Character.position 有值时写入，力模拟不再移动该轴）。 */
  fx?: number;
  /** 固定 Y。 */
  fy?: number;
  /** 固定 Z。 */
  fz?: number;
  /** 初始/当前 X（由图组件维护，转换层不写入）。 */
  x?: number;
  /** 初始/当前 Y。 */
  y?: number;
  /** 初始/当前 Z。 */
  z?: number;
}

/** 图边：领域字段 + 曲率派生字段。 */
export interface GraphLink {
  /** 关系 ID。 */
  id: string;
  /** 起点人物 ID（构建时为字符串，three-forcegraph 摄取后解析为节点对象引用）。 */
  source: string;
  /** 终点人物 ID。 */
  target: string;
  /** 关系类型。 */
  type: RelationshipType;
  /** 关系短标签。 */
  label: string;
  /** 强度 1-10。 */
  strength: number;
  /** 方向。 */
  direction: RelationshipDirection;
  /** 边颜色（按类型映射）。 */
  color: string;
  /** 曲率 0-1（同对多边错开用，单边为 0）。 */
  curvature?: number;
  /** 曲率旋转角（度），把弯曲方向绕连线轴错开。 */
  curveRotation?: number;
}

/** buildGraphData 的输出，可直接传给 graph.graphData()。 */
export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

/** 无向 pair 键：两端 ID 排序后拼接，用于同对多边判定。 */
export function pairKeyOf(sourceId: string, targetId: string): string {
  return [sourceId, targetId].sort().join('|');
}

/**
 * 计算每个人物的重要度（degree = 参与的关系数量）。
 * @param characters 全部人物。
 * @param relationships 全部关系。
 * @returns characterId → degree 映射。
 */
export function computeDegreeMap(
  characters: Character[],
  relationships: Relationship[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const c of characters) {
    map.set(c.id, 0);
  }
  for (const rel of relationships) {
    map.set(rel.sourceId, (map.get(rel.sourceId) ?? 0) + 1);
    map.set(rel.targetId, (map.get(rel.targetId) ?? 0) + 1);
  }
  return map;
}

/**
 * 将领域数据转换为三维图数据。
 *
 * 规则：
 * - 节点体积由 degree 映射（nodeValByDegree，three-forcegraph 直径 ∝ ∛val）；
 * - Character.position 有值 → 写入 fx/fy/fz（d3-force-3d 原生固定），并作为初始坐标；
 * - 过滤悬空数据（端点人物已被删除）与自环；
 * - 同一无向 pair 上有多条边时错开曲率与旋转角，避免在三维中完全重叠。
 */
export function buildGraphData(input: BuildGraphDataInput): GraphData {
  const { characters, relationships } = input;
  const degreeMap = computeDegreeMap(characters, relationships);
  const charIds = new Set(characters.map((c) => c.id));

  const nodes: GraphNode[] = characters.map((c) => {
    const degree = degreeMap.get(c.id) ?? 0;
    const node: GraphNode = {
      id: c.id,
      name: c.name,
      role: c.role,
      degree,
      val: nodeValByDegree(degree),
      color: ROLE_COLOR[c.role],
    };
    const position: CharacterPosition | undefined = c.position;
    if (position) {
      node.x = position.x;
      node.y = position.y;
      node.z = position.z;
      node.fx = position.x;
      node.fy = position.y;
      node.fz = position.z;
    }
    return node;
  });

  const validRelationships = relationships.filter(
    (r) => charIds.has(r.sourceId) && charIds.has(r.targetId) && r.sourceId !== r.targetId,
  );

  const links: GraphLink[] = validRelationships.map((rel) => ({
    id: rel.id,
    source: rel.sourceId,
    target: rel.targetId,
    type: rel.type,
    label: rel.label,
    strength: rel.strength,
    direction: rel.direction,
    color: RELATION_TYPE_COLOR[rel.type],
  }));

  assignCurvature(links);
  return { nodes, links };
}

/**
 * 精细模式线宽便捷封装（供图组件按规模档位取值）。
 * 大图性能模式应使用 0（发光细线）。
 */
export { edgeWidthByStrength };

/**
 * 同一无向 pair 存在多条边时，按序错开曲率（0.22）与旋转角（绕连线轴均分），
 * 避免多条边在三维中完全重叠。
 */
function assignCurvature(links: GraphLink[]): void {
  const groups = new Map<string, GraphLink[]>();
  for (const link of links) {
    const key = pairKeyOf(link.source, link.target);
    const group = groups.get(key);
    if (group) {
      group.push(link);
    } else {
      groups.set(key, [link]);
    }
  }
  for (const group of groups.values()) {
    if (group.length <= 1) {
      continue;
    }
    group.forEach((link, index) => {
      link.curvature = 0.22;
      link.curveRotation = Number(((360 / group.length) * index).toFixed(1));
    });
  }
}
