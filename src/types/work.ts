/**
 * 作品（Work）领域类型定义。
 * 一部小说 = 一个独立的人物/关系数据集（多作品管理），
 * 数据字典详见 docs/data-model.md。
 */
import type { Character } from './character';
import type { Relationship } from './relationship';

/** 作品实体：一部小说的独立数据集。 */
export interface Work {
  /** 全局唯一 ID，由 createId('work') 生成。 */
  id: string;
  /** 作品名（如"山河剑影"），用于顶栏切换与导出文件名。 */
  name: string;
  /** 该作品的人物档案。 */
  characters: Character[];
  /** 该作品的人物关系。 */
  relationships: Relationship[];
  /** 创建时间，ISO 8601 字符串。 */
  createdAt: string;
  /** 最后更新时间，ISO 8601 字符串（任何人物/关系变动都会刷新）。 */
  updatedAt: string;
}

/** 可回灌的数据面（JSON 备份的 characters/relationships 部分）。 */
export interface WorkDataSet {
  characters: Character[];
  relationships: Relationship[];
}
