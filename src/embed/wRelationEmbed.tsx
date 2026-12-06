/**
 * wRelationEmbed —— 嵌入式编程接口。
 *
 * 定位：w-relation 是一个独立的三维人物关系星图模块，未来将作为「AI 自动写小说工具」
 * 的一个子模块被集成。宿主通过本 API 推拉数据、订阅变更、驱动相机与选中，
 * 不需要了解 React 组件树内部结构。
 *
 * 两种集成方式：
 * 1. UI 嵌入：mountWRelation(target) 在宿主容器内挂载完整编辑器（可选无顶栏模式）；
 * 2. 纯数据：直接 import { useNovelStore, activeDataOf } —— store 是全局单例，
 *    宿主可绕过 UI 直接读写（多作品模型见 store JSDoc）。
 *
 * 注意：store 为模块级单例，同一页面多次 mount 会共享同一份数据（多视图同步）。
 * 本模块不引入任何 AI 依赖；宿主侧的 AI 能力（如自动生成人物/关系）应在宿主进程
 * 计算后经 setData/addCharacter/addRelationship 写入，本模块只负责呈现与编辑。
 */
import { createRoot, type Root } from 'react-dom/client';
import App from '../App';
import type { Character, CharacterDraft } from '../types/character';
import type { Relationship, RelationshipDraft } from '../types/relationship';
import type { WorkDataSet } from '../types/work';
import { activeDataOf, activeWorkOf, useNovelStore } from '../store/useNovelStore';
import { graphHandle } from '../graph/graphHandle';
import { exportRelations } from '../utils/export';

/** 退订函数。 */
export type Unsubscribe = () => void;

/** mountWRelation 的挂载选项。 */
export interface WRelationMountOptions {
  /** 挂载时灌入的初始数据（创建一个新作品并切换为活跃）。 */
  initialData?: WorkDataSet;
  /** 初始作品名（默认「嵌入作品」）。 */
  workName?: string;
  /** 是否渲染顶栏（作品管理/导出/压力测试）；false 时为纯星图编辑视图。默认 true。 */
  chrome?: boolean;
}

/** 嵌入句柄：宿主持有并调用。 */
export interface WRelationApi {
  /** 整体替换当前活跃作品的数据面。 */
  setData(data: WorkDataSet): void;
  /** 当前活跃作品的数据快照（深拷贝，可安全持有/序列化）。 */
  getData(): WorkDataSet;
  /** 当前作品信息。 */
  getWorkInfo(): { id: string; name: string; characterCount: number; relationshipCount: number };
  /** 新增人物（写入当前活跃作品）。 */
  addCharacter(draft: CharacterDraft): Character;
  /** 更新人物档案。 */
  updateCharacter(id: string, patch: Partial<Omit<Character, 'id' | 'createdAt'>>): void;
  /** 删除人物（级联删除相关关系）。 */
  removeCharacter(id: string): void;
  /** 新增关系。 @throws sourceId === targetId 时抛错。 */
  addRelationship(draft: RelationshipDraft): Relationship;
  /** 更新关系。 */
  updateRelationship(id: string, patch: Partial<Omit<Relationship, 'id' | 'createdAt'>>): void;
  /** 删除关系。 */
  removeRelationship(id: string): void;
  /** 选中人物（null 关闭侧栏）。 */
  selectCharacter(id: string | null): void;
  /** 当前选中的人物 ID。 */
  getSelectedId(): string | null;
  /** 订阅选中变化。 */
  onSelectionChange(cb: (selectedId: string | null) => void): Unsubscribe;
  /** 订阅数据变化（任何人物/关系增删改都会触发；快照为深拷贝）。 */
  onDataChange(cb: (snapshot: WorkDataSet) => void): Unsubscribe;
  /** 相机飞行定位到人物并选中。 */
  focusCharacter(id: string): void;
  /** 全图适配视野。 */
  zoomToFit(): void;
  /** 导出当前视角 PNG（Blob；图未就绪返回 null）。 */
  exportPNG(): Promise<Blob | null>;
  /** 触发 JSON 备份下载，返回文件名。 */
  exportJSON(): string;
  /** 卸载 UI（数据保留在 store 中；需要清空请调用 useNovelStore.getState().resetAll()）。 */
  destroy(): void;
}

/** 深拷贝当前活跃数据快照。 */
function embedSnapshot(): WorkDataSet {
  const { characters, relationships } = activeDataOf(useNovelStore.getState());
  return {
    characters: structuredClone(characters),
    relationships: structuredClone(relationships),
  };
}

/**
 * 在指定容器内挂载 w-relation 编辑器并返回编程接口。
 * @param target 宿主容器元素（需有确定的高度，嵌入模式按容器 100% 填充）。
 */
export function mountWRelation(target: HTMLElement, options: WRelationMountOptions = {}): WRelationApi {
  const root: Root = createRoot(target);
  root.render(<App chrome={options.chrome ?? true} />);

  if (options.initialData) {
    useNovelStore.getState().createWorkWithData(options.workName ?? '嵌入作品', options.initialData);
  }

  /** 选中变化订阅（仅 selectedCharacterId 变化时触发）。 */
  function subscribeSelection(listener: () => void): Unsubscribe {
    let prev: unknown = useNovelStore.getState().selectedCharacterId;
    return useNovelStore.subscribe(() => {
      const next = useNovelStore.getState().selectedCharacterId;
      if (next !== prev) {
        prev = next;
        listener();
      }
    });
  }

  /** 数据变化订阅（活跃作品的 characters/relationships 引用变化时触发）。 */
  function subscribeData(listener: () => void): Unsubscribe {
    let prevCharacters: unknown;
    let prevRelationships: unknown;
    const snapshot = () => {
      const data = activeDataOf(useNovelStore.getState());
      const changed =
        data.characters !== prevCharacters || data.relationships !== prevRelationships;
      prevCharacters = data.characters;
      prevRelationships = data.relationships;
      return changed;
    };
    snapshot(); // 初始化基线
    return useNovelStore.subscribe(() => {
      if (snapshot()) {
        listener();
      }
    });
  }

  return {
    setData: (data) => useNovelStore.getState().importData(data),
    getData: embedSnapshot,
    getWorkInfo: () => {
      const work = activeWorkOf(useNovelStore.getState());
      return {
        id: work.id,
        name: work.name,
        characterCount: work.characters.length,
        relationshipCount: work.relationships.length,
      };
    },
    addCharacter: (draft) => useNovelStore.getState().addCharacter(draft),
    updateCharacter: (id, patch) => useNovelStore.getState().updateCharacter(id, patch),
    removeCharacter: (id) => useNovelStore.getState().removeCharacter(id),
    addRelationship: (draft) => useNovelStore.getState().addRelationship(draft),
    updateRelationship: (id, patch) => useNovelStore.getState().updateRelationship(id, patch),
    removeRelationship: (id) => useNovelStore.getState().removeRelationship(id),
    selectCharacter: (id) => useNovelStore.getState().selectCharacter(id),
    getSelectedId: () => useNovelStore.getState().selectedCharacterId,
    onSelectionChange: (cb) =>
      subscribeSelection(() => cb(useNovelStore.getState().selectedCharacterId)),
    onDataChange: (cb) => subscribeData(() => cb(embedSnapshot())),
    focusCharacter: (id) => graphHandle.current?.focusCharacter(id),
    zoomToFit: () => graphHandle.current?.zoomToFit(),
    exportPNG: () => graphHandle.current?.exportPNG() ?? Promise.resolve(null),
    exportJSON: () =>
      exportRelations('json', { ...activeDataOf(useNovelStore.getState()), workName: activeWorkOf(useNovelStore.getState()).name }),
    destroy: () => root.unmount(),
  };
}
