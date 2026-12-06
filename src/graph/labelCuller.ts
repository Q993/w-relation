/**
 * 恒屏标签的屏幕空间碰撞剔除。
 *
 * 背景：标签为 sizeAttenuation:false 的恒屏精灵，屏幕尺寸不随缩放变化；
 * 密集枢纽区在默认视野下标签相互覆盖（实测 45 节点小视口即出现 50 对重叠），
 * 且重叠程度取决于视口大小/缩放级别/节点散开程度，静态阈值无法覆盖。
 *
 * 方案：周期性把候选标签锚点投影为屏幕矩形，按（选中 > 度数 > val > id）
 * 贪心占位，与已占位矩形相交的标签隐藏。视口内放不下的标签让位给更高优先级者，
 * 缩放放大或聚焦散开后空间变大自然重新显示；相机背后与视口外的标签直接隐藏。
 */
import type { Camera, Object3D, PerspectiveCamera, Sprite } from 'three';
import type { StarGraphInstance, StarNode } from './graphTypes';

/** 屏幕矩形候选（投影后的标签占位）。 */
export interface LabelRectCandidate {
  /** 节点 id（可见集合的键）。 */
  id: string;
  /** 矩形中心屏幕坐标（CSS px，原点左上）。 */
  x: number;
  /** 矩形中心屏幕 y。 */
  y: number;
  /** 矩形宽（CSS px）。 */
  w: number;
  /** 矩形高（CSS px）。 */
  h: number;
  /** 优先级：参与度高的节点优先占位。 */
  degree: number;
  /** 优先级次键：体量大的节点优先。 */
  val: number;
  /** 选中节点最高优先（聚焦放大后其标签必然可读）。 */
  selected?: boolean;
}

/**
 * 贪心占位（纯函数）：按（选中 > 度数 > val > id）排序依次放置，
 * 与已放置矩形相交的候选落选；返回可见 id 集合。
 * @param items 屏幕矩形候选。
 * @param margin 矩形判定内缩（px），贴边相邻不算重叠。
 */
export function planLabelVisibility(items: LabelRectCandidate[], margin = 3): Set<string> {
  const sorted = [...items].sort(
    (a, b) =>
      Number(!!b.selected) - Number(!!a.selected) ||
      b.degree - a.degree ||
      b.val - a.val ||
      (a.id < b.id ? -1 : 1),
  );
  const placed: LabelRectCandidate[] = [];
  const visible = new Set<string>();
  for (const r of sorted) {
    const clash = placed.some(
      (k) =>
        Math.abs(k.x - r.x) < (k.w + r.w) / 2 - margin &&
        Math.abs(k.y - r.y) < (k.h + r.h) / 2 - margin,
    );
    if (!clash) {
      placed.push(r);
      visible.add(r.id);
    }
  }
  return visible;
}

/** 候选数超过该值时降低重算频率（手动在大图开启"全部标签"的兜底）。 */
const DENSE_CANDIDATE_LIMIT = 150;
/** 常规重算间隔（帧）。 */
const TICK_EVERY = 2;
/** 密集候选时的重算间隔（帧）。 */
const TICK_EVERY_DENSE = 6;
/** 视口外判定留白（px）：标签整体离开可视区域（含留白）即隐藏。 */
const OFFSCREEN_PAD = 24;

/** 标签剔除器：周期性投影候选并写 label-sprite.visible。 */
export interface LabelCuller {
  /** 帧驱动入口（由调用方的 rAF 循环调用，内部自带降频）。 */
  tick(graph: StarGraphInstance, selectedId: string | null): void;
  /** 释放缓冲。 */
  dispose(): void;
}

/** 创建标签剔除器。 */
export function createLabelCuller(): LabelCuller {
  let frame = 0;
  let items: LabelRectCandidate[] = [];
  let sprites: (Sprite | null)[] = [];

  return {
    tick(graph, selectedId) {
      frame += 1;
      const every = items.length > DENSE_CANDIDATE_LIMIT ? TICK_EVERY_DENSE : TICK_EVERY;
      if (items.length > 0 && frame % every !== 0) {
        return;
      }
      const cam: Camera = graph.camera();
      const fov = (cam as PerspectiveCamera).fov;
      // 恒屏精灵的有效屏幕高度 = scale.y × H / (2·tan(fov/2))，与距离无关。
      const fovFactor = graph.height() / (2 * Math.tan(((fov / 2) * Math.PI) / 180));
      const view = cam.matrixWorldInverse.elements;
      const proj = cam.projectionMatrix.elements;
      const width = graph.width();
      const height = graph.height();
      items.length = 0;
      sprites.length = 0;
      for (const n of graph.graphData().nodes) {
        const obj = (n as unknown as { __threeObj?: Object3D }).__threeObj;
        if (!obj) {
          continue;
        }
        let sprite: Sprite | null = null;
        obj.traverse((child) => {
          if (!sprite && child.name === 'label-sprite') {
            sprite = child;
          }
        });
        if (!sprite) {
          continue;
        }
        const e = sprite.matrixWorld.elements;
        const wx = e[12];
        const wy = e[13];
        const wz = e[14];
        const vx = view[0] * wx + view[4] * wy + view[8] * wz + view[12];
        const vy = view[1] * wx + view[5] * wy + view[9] * wz + view[13];
        const vz = view[2] * wx + view[6] * wy + view[10] * wz + view[14];
        if (-vz <= 0) {
          // 相机背后：直接隐藏并跳过占位。
          sprite.visible = false;
          continue;
        }
        const cx = proj[0] * vx + proj[4] * vy + proj[8] * vz;
        const cy = proj[1] * vx + proj[5] * vy + proj[9] * vz;
        const cw = proj[3] * vx + proj[7] * vy + proj[11] * vz + proj[15];
        if (cw <= 0) {
          sprite.visible = false;
          continue;
        }
        const sx = ((cx / cw) * 0.5 + 0.5) * width;
        const sy = (1 - ((cy / cw) * 0.5 + 0.5)) * height;
        const ph = sprite.scale.y * fovFactor;
        const pw = (sprite.scale.x / sprite.scale.y) * ph;
        if (sx + pw / 2 < -OFFSCREEN_PAD || sx - pw / 2 > width + OFFSCREEN_PAD || sy + ph / 2 < -OFFSCREEN_PAD || sy - ph / 2 > height + OFFSCREEN_PAD) {
          sprite.visible = false;
          continue;
        }
        items.push({
          id: n.id,
          x: sx,
          y: sy,
          w: pw,
          h: ph,
          degree: n.degree ?? 0,
          val: n.val ?? 0,
          selected: n.id === selectedId,
        });
        sprites.push(sprite);
      }
      const visible = planLabelVisibility(items);
      for (let i = 0; i < sprites.length; i += 1) {
        const s = sprites[i];
        if (s) {
          s.visible = visible.has(items[i].id);
        }
      }
    },

    dispose() {
      items = [];
      sprites = [];
      frame = 0;
    },
  };
}
