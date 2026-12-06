/**
 * 选中聚焦效果引擎：选中节点放大（1.6×）+ 一跳邻居径向弹性散开 + 其余节点原位冻结，
 * 取消选中后所有受影响节点弹回原始位置。
 *
 * 实现机制（基于 three-forcegraph 1.43.7 源码核验）：
 * - 节点/边对象位置只在引擎运行（layoutTick）时同步 → 散开/弹回动画必须由 d3 引擎驱动：
 *   注册持久自定义力 'focusSpring'，每次选中/取消时 d3ReheatSimulation() 启动引擎；
 * - 自定义力在 link/charge/center 之后注册，每 tick 最后执行：
 *   受控节点弹簧写入速度（d3 集成产生平滑弹性运动），其余节点直接钉回 home 位置
 *   并清零速度（抵消斥力/引力，防止全图重排）；
 * - 放大不经过 kapsule digest（digest 会强制暂停引擎）：球体 Mesh 直接 scale ×1.6，
 *   同步把 node.val ×1.6³ —— 方向箭头的端点定位每帧实时读取 val，端帽不会陷入放大的球体；
 *   金环是球体子对象自动跟随放大；恒屏标签精灵按 1/1.6 反向补偿保持屏幕尺寸不变。
 */
import type { StarGraphInstance, StarNode } from './graphTypes';
import { compensateLabelSprite } from './sceneObjects';

/** 选中节点的放大倍数（视觉直径）。 */
const SELECT_SCALE = 1.6;
/** 散开弹簧刚度（每 tick 速度增量系数）。 */
const SPREAD_K = 0.2;
/** 弹回弹簧刚度（略柔和）。 */
const RELEASE_K = 0.1;
/** 原始间距小于该值时按比例放大的分界。 */
const SPREAD_NEAR = 80;
/** 散开目标距离的上下限（场景单位）。 */
const SPREAD_MIN = 80;
const SPREAD_MAX = 380;

/** 动画阶段：空闲 / 选中聚焦中 / 弹回释放中。 */
type Phase = 'idle' | 'active' | 'release';

/** 三维向量（最小形状）。 */
interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** 节点原始 val（放大前的 nodeValByDegree 结果）。 */
const baseValMap = new WeakMap<StarNode, number>();

/**
 * 计算邻居的散开目标距离：近距按比例放大（散开的"主动性"），远距小幅外推，
 * 并夹取到 [SPREAD_MIN, SPREAD_MAX]。
 */
function spreadRadius(d0: number): number {
  const base = d0 < SPREAD_NEAR ? d0 * 2.2 : d0 + 60;
  return Math.min(Math.max(base, SPREAD_MIN), SPREAD_MAX);
}

/** 确定性伪随机方向（处理与选中点重合的罕见情形）。 */
function fallbackDirection(seed: string): Vec3 {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const theta = ((hash >>> 0) % 360) * (Math.PI / 180);
  const phi = (((hash >>> 8) % 180) - 90) * (Math.PI / 180);
  return {
    x: Math.cos(phi) * Math.cos(theta),
    y: Math.sin(phi),
    z: Math.cos(phi) * Math.sin(theta),
  };
}

/** 选中聚焦控制器（每个图实例一个，由 GraphScene3D 持有）。 */
export interface SelectionFocusController {
  /** 选中变化入口。selectedId 为 null 表示取消选中（触发弹回）。 */
  handleSelectionChange(
    graph: StarGraphInstance,
    selectedId: string | null,
    neighborIds: Set<string>,
  ): void;
  /** 拓扑变化时调用：终止动画并清态；可携带仍然有效的选中（保留放大、冻结现场）。 */
  reset(graph: StarGraphInstance, selection?: { id: string; neighbors: Set<string> }): void;
  /** 图实例销毁时调用（清引用）。 */
  dispose(): void;
  /** 引擎停止回调转发（释放阶段收尾：精确归位 + 清态）。 */
  notifyEngineStop(graph: StarGraphInstance): void;
  /** 注册给 graph.d3Force('focusSpring', …) 的力回调。 */
  force(): void;
}

/** 创建选中聚焦控制器。 */
export function createSelectionFocus(): SelectionFocusController {
  let phase: Phase = 'idle';
  let selectedId: string | null = null;
  /** 所有节点的 home 位置（选中时的现场快照；节点被前任选中移动过则保留其原始 home）。 */
  let homes = new Map<string, Vec3>();
  /** 散开阶段邻居的弹簧目标（active 阶段有效）。 */
  let targets = new Map<string, Vec3>();
  let neighborIds = new Set<string>();
  let graphRef: StarGraphInstance | null = null;

  /** 取节点当前运行时位置。 */
  function posOf(node: StarNode): Vec3 {
    return { x: node.x ?? 0, y: node.y ?? 0, z: node.z ?? 0 };
  }

  /** 放大选中节点（球体 scale + val 同步放大，恒屏标签反向补偿）。无 Mesh（对象未生成）时返回 false。 */
  function scaleUp(node: StarNode): boolean {
    const mesh = (node as unknown as { __threeObj?: import('three').Object3D }).__threeObj;
    if (!mesh) {
      return false;
    }
    baseValMap.set(node, node.val);
    node.val = node.val * SELECT_SCALE ** 3;
    mesh.scale.setScalar(SELECT_SCALE);
    compensateLabelSprite(node, 1 / SELECT_SCALE);
    return true;
  }

  /** 还原节点尺寸。 */
  function scaleDown(node: StarNode): void {
    const mesh = (node as unknown as { __threeObj?: import('three').Object3D }).__threeObj;
    const baseVal = baseValMap.get(node);
    if (baseVal !== undefined) {
      node.val = baseVal;
      baseValMap.delete(node);
    }
    if (mesh) {
      mesh.scale.setScalar(1);
      compensateLabelSprite(node, SELECT_SCALE);
    }
  }

  /** 捕获现场：保留已有 home（前次选中遗留的原始位置），其余记录当前位置。 */
  function captureHomes(graph: StarGraphInstance): void {
    for (const n of graph.graphData().nodes) {
      if (!homes.has(n.id)) {
        homes.set(n.id, posOf(n));
      }
    }
  }

  /** 计算散开目标（相对选中节点 home 的径向外推）。 */
  function computeSpreadTargets(graph: StarGraphInstance, selId: string): void {
    targets.clear();
    const nodes = graph.graphData().nodes;
    const selHome = homes.get(selId) ?? { x: 0, y: 0, z: 0 };
    for (const n of nodes) {
      if (!neighborIds.has(n.id) || n.fx !== undefined) {
        continue;
      }
      const home = homes.get(n.id) ?? posOf(n);
      const dx = home.x - selHome.x;
      const dy = home.y - selHome.y;
      const dz = home.z - selHome.z;
      const d0 = Math.sqrt(dx * dx + dy * dy + dz * dz);
      let dir: Vec3;
      if (d0 < 1e-3) {
        dir = fallbackDirection(n.id);
      } else {
        dir = { x: dx / d0, y: dy / d0, z: dz / d0 };
      }
      const r = spreadRadius(d0);
      targets.set(n.id, {
        x: selHome.x + dir.x * r,
        y: selHome.y + dir.y * r,
        z: selHome.z + dir.z * r,
      });
    }
  }

  /**
   * 延迟放大：graphData 重建后节点对象由引擎渲染循环内的 digest 异步创建，
   * 时机不确定（同步执行取不到 Mesh 必然失效）。逐帧重试 scaleUp，
   * 成功（返回 true，Mesh 与装饰组已生成）即停；选中态变化则中止；30 帧上限兜底。
   */
  function scheduleScaleUp(graph: StarGraphInstance, id: string): void {
    let tries = 0;
    const attempt = (): void => {
      if (phase !== 'active' || selectedId !== id) {
        return;
      }
      tries += 1;
      const node = graph.graphData().nodes.find((n) => n.id === id);
      if (node && scaleUp(node)) {
        return;
      }
      if (tries < 30) {
        requestAnimationFrame(attempt);
      }
    };
    requestAnimationFrame(attempt);
  }

  return {
    handleSelectionChange(graph, nextId, nextNeighbors) {
      graphRef = graph;
      if (nextId === selectedId) {
        return;
      }
      // 还原上一个选中节点的放大。
      if (selectedId !== null) {
        const prevNode = graph.graphData().nodes.find((n) => n.id === selectedId);
        if (prevNode) {
          scaleDown(prevNode);
        }
      }
      selectedId = nextId;
      if (nextId === null) {
        if (homes.size > 0) {
          // 释放：全部受控节点弹回 home；引擎停止时 notifyEngineStop 收尾。
          phase = 'release';
          neighborIds = new Set();
          targets.clear();
          graph.d3ReheatSimulation();
        } else {
          phase = 'idle';
        }
        return;
      }
      phase = 'active';
      neighborIds = nextNeighbors;
      captureHomes(graph);
      computeSpreadTargets(graph, nextId);
      const node = graph.graphData().nodes.find((n) => n.id === nextId);
      if (node && !scaleUp(node)) {
        // 对象尚未生成（graphData 刚重建）：等 digest 落地后再放大。
        scheduleScaleUp(graph, nextId);
      }
      graph.d3ReheatSimulation();
    },

    reset(graph, selection) {
      graphRef = graph;
      if (selectedId !== null) {
        const node = graph.graphData().nodes.find((n) => n.id === selectedId);
        if (node) {
          scaleDown(node);
        }
      }
      phase = 'idle';
      selectedId = null;
      targets = new Map();
      neighborIds = new Set();
      // 保留幸存节点的原始 home（避免编辑时已散开的节点被再次外推而漂移），
      // 仅修剪已删除人物的条目。
      const alive = new Set(graph.graphData().nodes.map((n) => n.id));
      for (const id of Array.from(homes.keys())) {
        if (!alive.has(id)) {
          homes.delete(id);
        }
      }
      if (selection) {
        // 拓扑重建后选中仍有效：保留放大并重演散开
        // （选中 effect 对相同 id 会提前返回，不会再次触发，因此必须在这里完整重建）。
        phase = 'active';
        selectedId = selection.id;
        neighborIds = selection.neighbors;
        captureHomes(graph);
        computeSpreadTargets(graph, selection.id);
        const node = graph.graphData().nodes.find((n) => n.id === selection.id);
        if (node && !scaleUp(node)) {
          // graphData 重建后 __threeObj 要等 rAF digest 才生成，放大延迟执行。
          scheduleScaleUp(graph, selection.id);
        }
        graph.d3ReheatSimulation();
      }
    },

    dispose() {
      graphRef = null;
      phase = 'idle';
      selectedId = null;
      homes = new Map();
      targets = new Map();
      neighborIds = new Set();
    },

    notifyEngineStop(graph) {
      graphRef = graph;
      if (phase !== 'release') {
        return;
      }
      // 精确归位（弹簧收敛后可能有微小残差）。
      for (const n of graph.graphData().nodes) {
        if (n.fx !== undefined) {
          continue;
        }
        const home = homes.get(n.id);
        if (home) {
          n.x = home.x;
          n.y = home.y;
          n.z = home.z;
          n.vx = 0;
          n.vy = 0;
          n.vz = 0;
        }
      }
      phase = 'idle';
      selectedId = null;
      homes = new Map();
      targets = new Map();
      neighborIds = new Set();
    },

    force() {
      if (phase === 'idle' || !graphRef) {
        return;
      }
      const k = phase === 'active' ? SPREAD_K : RELEASE_K;
      for (const n of graphRef.graphData().nodes) {
        if (n.fx !== undefined) {
          continue;
        }
        const home = homes.get(n.id);
        // active 阶段：选中节点与非邻居一律原位冻结（直接钉回 home 并清零速度，
        // 抵消斥力/引力的每帧推挤）；仅邻居做弹簧散开。
        // release 阶段：targets 已清空，全部节点弹簧弹回 home。
        const frozen = phase === 'active' && (n.id === selectedId || !neighborIds.has(n.id));
        const target = frozen ? home : (targets.get(n.id) ?? home);
        if (!target) {
          continue;
        }
        if (frozen) {
          n.x = target.x;
          n.y = target.y;
          n.z = target.z;
          n.vx = 0;
          n.vy = 0;
          n.vz = 0;
          continue;
        }
        n.vx = (n.vx ?? 0) + (target.x - (n.x ?? 0)) * k;
        n.vy = (n.vy ?? 0) + (target.y - (n.y ?? 0)) * k;
        n.vz = (n.vz ?? 0) + (target.z - (n.z ?? 0)) * k;
      }
    },
  };
}
