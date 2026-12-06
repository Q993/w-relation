/**
 * 关系（Relationship）领域类型定义。
 * 数据字典详见 docs/data-model.md。
 */

/** 关系类型（决定边的颜色映射，见 src/graph/graphStyles.ts）。 */
export type RelationshipType =
  | 'family'
  | 'friend'
  | 'lover'
  | 'rival'
  | 'mentor'
  | 'subordinate'
  | 'custom';

/** 关系方向（决定三维空间中的箭头指示）。 */
export type RelationshipDirection = 'one-way' | 'two-way' | 'none';

/** 人物关系实体：全部关系均为作者人工确认的数据（无 AI 建议）。 */
export interface Relationship {
  /** 全局唯一 ID，由 createId('rel') 生成。 */
  id: string;
  /** 起点人物 ID（箭头尾部）。必须指向已存在的人物，且不能与 targetId 相同。 */
  sourceId: string;
  /** 终点人物 ID（箭头头部）。 */
  targetId: string;
  /** 关系类型。 */
  type: RelationshipType;
  /** 关系短标签，如"师徒""宿敌"，直接渲染为边标签与悬浮提示。 */
  label: string;
  /** 关系强度 1-10，映射为边粗细（1 最细，10 最粗）。 */
  strength: number;
  /** 方向：单向（→）/ 双向（↔）/ 无向（—）。 */
  direction: RelationshipDirection;
  /** 关系描述。 */
  description?: string;
  /** 依据（原著引文或设定出处），供作者核对与导出留档。 */
  evidence?: string;
  /** 创建时间，ISO 8601 字符串。 */
  createdAt: string;
  /** 最后更新时间，ISO 8601 字符串。 */
  updatedAt: string;
}

/** 关系创建草稿：id、时间戳由 store 生成。 */
export type RelationshipDraft = Omit<Relationship, 'id' | 'createdAt' | 'updatedAt'>;
