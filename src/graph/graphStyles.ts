/**
 * 三维星图样式唯一来源（three.js / 3d-force-graph）。
 * 所有颜色映射、体积公式、线宽公式、性能阈值都集中在此，
 * 组件与 buildGraphData 只允许引用这里导出的常量/函数，不得内联样式。
 */
import type { CharacterGender, CharacterRole } from '../types/character';
import type { RelationshipDirection, RelationshipType } from '../types/relationship';

/**
 * 人物定位 → 节点颜色（深空主题高饱和色，配合辉光）。
 */
export const ROLE_COLOR: Record<CharacterRole, string> = {
  protagonist: '#ff7a45',
  antagonist: '#b37feb',
  supporting: '#40a9ff',
  minor: '#8f9bb3',
};

/** 人物定位 → 中文标签。 */
export const ROLE_LABEL: Record<CharacterRole, string> = {
  protagonist: '主角',
  antagonist: '反派',
  supporting: '配角',
  minor: '龙套',
};

/** 关系类型 → 边颜色。 */
export const RELATION_TYPE_COLOR: Record<RelationshipType, string> = {
  family: '#ffc53d',
  friend: '#73d13d',
  lover: '#ff85c0',
  rival: '#ff4d4f',
  mentor: '#36cfc9',
  subordinate: '#597ef7',
  custom: '#c0c7d1',
};

/** 关系类型 → 中文标签。 */
export const RELATION_TYPE_LABEL: Record<RelationshipType, string> = {
  family: '亲缘',
  friend: '友谊',
  lover: '爱恋',
  rival: '敌对',
  mentor: '师承',
  subordinate: '从属',
  custom: '其他',
};

/** 人物性别徽标（档案展示用）。 */
export const GENDER_LABEL: Record<CharacterGender, string> = {
  male: '男',
  female: '女',
  other: '其他',
  unknown: '未知',
};

/**
 * 人物重要度 → 节点体积值（three-forcegraph 的 nodeVal，直径 ∝ ∛val × nodeRelSize）。
 * 公式：1 + degree * 0.55，degree=0 → 1；degree=9 → ~5.95；degree=23 → ~13.7。
 * @param degree 人物参与的关系数量。
 */
export function nodeValByDegree(degree: number): number {
  return Number((1 + Math.max(degree, 0) * 0.55).toFixed(3));
}

/**
 * 关系强度 → 精细模式边宽（圆柱半径 = 宽/2，场景单位）。
 * 公式：0.7 + strength * 0.18，范围 [0.9, 2.5]。
 * 大图性能模式返回 0（退化为 1px 发光线，避免为每条边构建圆柱网格）。
 * @param strength 关系强度 1-10。
 */
export function edgeWidthByStrength(strength: number): number {
  return Number((0.7 + strength * 0.18).toFixed(2));
}

/**
 * 人物标签悬浮提示文本。
 * @param name 人物名。
 * @param role 人物定位。
 */
export function nodeTooltip(name: string, role: CharacterRole): string {
  return `<span style="font-weight:600">${name}</span> · ${ROLE_LABEL[role]}`;
}

/**
 * 边悬浮提示文本（HTML）。
 * @param sourceName 起点人物名。
 * @param targetName 终点人物名。
 * @param label 关系短标签。
 * @param direction 方向。
 * @param strength 强度。
 */
export function linkTooltip(
  sourceName: string,
  targetName: string,
  label: string,
  direction: RelationshipDirection,
  strength: number,
): string {
  const arrows: Record<RelationshipDirection, string> = {
    'one-way': '→',
    'two-way': '↔',
    none: '—',
  };
  return `<span style="font-weight:600">${label}</span>　${sourceName} ${arrows[direction]} ${targetName}　强度 ${strength}/10`;
}

/**
 * 十六进制颜色 → rgba 字符串（节点/边淡化用）。
 * @param hex 十六进制颜色（#rgb 或 #rrggbb）。
 * @param alpha 不透明度 0-1。
 */
export function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '');
  const full =
    normalized.length === 3
      ? normalized
          .split('')
          .map((ch) => ch + ch)
          .join('')
      : normalized;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** 精细模式的规模上限：节点与边任一超出即进入大图性能模式。 */
export const PRETTY_LIMITS = {
  /** 精细模式最大节点数。 */
  nodes: 500,
  /** 精细模式最大边数（圆柱体边 + 双向双箭头）。 */
  links: 800,
} as const;

/** "枢纽"人物的度数阈值：标签分级与星图语义（"主角居中"）都以此为准。 */
export const HUB_DEGREE = 3;

/** 节点标签精灵的世界高度（场景单位），随节点体积微缩放。 */
/** 标签精灵屏幕高度（视口高度占比；sizeAttenuation:false 下像素恒定）。 */
export const LABEL_TEXT_HEIGHT = 0.032;
/** 标签在节点上方的世界坐标间隙（随节点半径叠加）。 */
export const LABEL_GAP_WORLD = 4.2;
/** 「全部标签」模式的人数上限：超过自动切换为「枢纽」，避免恒屏标签相互覆盖。 */
export const LABEL_ALL_LIMIT = 80;

/** 固定节点金环颜色（与 2D 版一致的品牌色）。 */
export const PIN_RING_COLOR = '#faad14';

/** 固定节点金环几何参数：相对节点半径的缩放（环半径 = 节点半径 × ringScale）。 */
export const PIN_RING_SCALE = 1.55;
