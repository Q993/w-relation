/**
 * 人物（Character）领域类型定义。
 * 数据字典（字段业务含义 / 取值范围 / 必填性）详见 docs/data-model.md。
 */

/** 人物在小说中的定位（决定节点颜色映射，见 src/graph/graphStyles.ts）。 */
export type CharacterRole = 'protagonist' | 'antagonist' | 'supporting' | 'minor';

/** 人物性别。 */
export type CharacterGender = 'male' | 'female' | 'other' | 'unknown';

/**
 * 人物在三维星图中的手工固定位置。有值即视为"固定节点"，
 * 力导向布局不再移动该节点（对应力模拟的 fx/fy/fz）。
 */
export interface CharacterPosition {
  /** 三维 X 坐标（场景单位）。 */
  x: number;
  /** 三维 Y 坐标（场景单位）。 */
  y: number;
  /** 三维 Z 坐标（场景单位）。 */
  z: number;
}

/** 人物实体：小说角色档案的完整结构。 */
export interface Character {
  /** 全局唯一 ID，由 createId('char') 生成。 */
  id: string;
  /** 姓名（展示为主节点标签）。 */
  name: string;
  /** 别名/外号列表，AI 分析时会用于文本匹配。 */
  aliases?: string[];
  /** 小说中的定位：主角/反派/配角/龙套。 */
  role: CharacterRole;
  /** 年龄。 */
  age?: number;
  /** 性别。 */
  gender?: CharacterGender;
  /** 身份/职业，如"青云门外门弟子"。 */
  identity: string;
  /** 性格特征列表，如 ['坚韧', '机敏']。 */
  personality: string[];
  /** 神态描写：角色的标志性表情与体态。 */
  expression: string;
  /** 外貌描写。 */
  appearance?: string;
  /** 背景故事。AI 分析会读取该字段寻找人物间的关联证据。 */
  background?: string;
  /** 自由标签，AI 分析的共享标签启发式依据。 */
  tags?: string[];
  /** 头像（可选，Base64 或 URL，当前版本节点以颜色区分角色定位）。 */
  avatar?: string;
  /** 手工固定位置（拖拽节点后写入；双击节点或侧栏"解除固定"后清除）。 */
  position?: CharacterPosition;
  /** 创建时间，ISO 8601 字符串。 */
  createdAt: string;
  /** 最后更新时间，ISO 8601 字符串。 */
  updatedAt: string;
}

/** 人物创建草稿：id 与时间戳由 store 自动生成，其余字段必填/可选与实体一致。 */
export type CharacterDraft = Omit<Character, 'id' | 'createdAt' | 'updatedAt'>;
