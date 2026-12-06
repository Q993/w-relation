/**
 * 全局状态 store（Zustand + localStorage 持久化）。
 *
 * 设计要点：
 * - 多作品模型：works 为唯一数据真相，characters/relationships 一律从当前活跃作品读取
 *   （用 activeWorkOf / useActiveCharacters 等选择器），不存在镜像字段；
 * - persist 只持久化 works / activeWorkId；选中态属于会话态，刷新即失。
 *   固定位置存于 Character.position（三维坐标），随人物一起持久化；
 * - 所有人物/关系 action 只作用于当前活跃作品；
 * - importData 整体替换活跃作品数据面（压力演示数据 / JSON 导入共用入口）；
 * - removeCharacter 级联清理关系与选中态；
 * - version 3：v2（单作品扁平结构）migrate 时包装为单个作品；
 *   v1（含 AI 字段、二维坐标）同样兼容。
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Character, CharacterDraft, CharacterPosition } from '../types/character';
import type { Relationship, RelationshipDraft } from '../types/relationship';
import type { Work, WorkDataSet } from '../types/work';
import { demoCharacters } from '../mocks/characters';
import { demoRelationships } from '../mocks/relationships';
import { createId } from '../utils/id';

/** State 形状。 */
export interface NovelState {
  /** 全部作品（恒非空，至少一个）。 */
  works: Work[];
  /** 当前活跃作品 ID。 */
  activeWorkId: string;
  /** 当前选中的人物 ID（null 表示侧栏关闭）。 */
  selectedCharacterId: string | null;
}

/** Actions 签名。 */
export interface NovelActions {
  /** 新建空作品并切换为活跃。 */
  addWork(name: string): Work;
  /** 重命名作品。 */
  renameWork(id: string, name: string): void;
  /** 删除作品（含其全部人物与关系）。至少保留一个作品：最后一个作品不可删除。 */
  removeWork(id: string): void;
  /** 切换活跃作品（关闭选中态）。 */
  switchWork(id: string): void;
  /** 新建作品并灌入既有数据（JSON 备份导入用）。 */
  createWorkWithData(name: string, data: WorkDataSet): Work;
  /** 新增人物（写入当前活跃作品）：自动生成 id/createdAt/updatedAt。 */
  addCharacter(draft: CharacterDraft): Character;
  /** 更新人物档案（部分字段），自动刷新 updatedAt。 */
  updateCharacter(id: string, patch: Partial<Omit<Character, 'id' | 'createdAt'>>): void;
  /** 删除人物：级联删除相关关系；若正被选中则关闭侧栏。 */
  removeCharacter(id: string): void;
  /** 新增关系：自动生成 id/时间戳。 @throws sourceId === targetId 时抛错。 */
  addRelationship(draft: RelationshipDraft): Relationship;
  /** 更新关系（部分字段），自动刷新 updatedAt。 */
  updateRelationship(id: string, patch: Partial<Omit<Relationship, 'id' | 'createdAt'>>): void;
  /** 删除关系。 */
  removeRelationship(id: string): void;
  /** 选中人物（null 关闭侧栏）。 */
  selectCharacter(id: string | null): void;
  /** 固定人物到指定三维位置（写入 Character.position 并随 localStorage 持久化）。 */
  pinCharacter(id: string, position: CharacterPosition): void;
  /** 解除固定（清除 position，节点交还给力导向布局）。 */
  unpinCharacter(id: string): void;
  /** 整体替换活跃作品数据面（压力演示数据 / JSON 导入入口）。悬空关系会被一并写入，调用方需保证数据自洽。 */
  importData(data: WorkDataSet): void;
  /** 载入演示数据（仅当活跃作品为空时生效；无作品时先创建默认作品）。 */
  seedDemoData(): void;
  /** 清空全部作品，回到单个空白作品（持久化同步重置）。 */
  resetAll(): void;
}

/** 完整 store 类型。 */
export type NovelStore = NovelState & NovelActions;

/** localStorage 持久化键。 */
const STORAGE_KEY = 'w-relation-storage';
/**
 * 数据结构版本号：
 * - v2 移除 AI 建议字段（Relationship.status/confidence）、position 补 z；
 * - v3 引入多作品模型（works/activeWorkId，旧扁平数据包装为单个作品）。
 */
const STORAGE_VERSION = 3;
/** 默认作品名。 */
export const DEFAULT_WORK_NAME = '未命名作品';

/** 现在的 ISO 时间戳。 */
function nowISO(): string {
  return new Date().toISOString();
}

/** 创建一个空白作品。 */
export function createEmptyWork(name: string): Work {
  return {
    id: createId('work'),
    name,
    characters: [],
    relationships: [],
    createdAt: nowISO(),
    updatedAt: nowISO(),
  };
}

/**
 * 取当前活跃作品（纯函数，可与 getState()/订阅选择器配合使用）。
 * works 恒非空；若 activeWorkId 失效则回退首个作品。
 */
export function activeWorkOf(state: Pick<NovelState, 'works' | 'activeWorkId'>): Work {
  return state.works.find((w) => w.id === state.activeWorkId) ?? state.works[0];
}

/** 当前活跃作品的数据面（与 getState() 配合）。 */
export function activeDataOf(state: Pick<NovelState, 'works' | 'activeWorkId'>): WorkDataSet {
  const work = activeWorkOf(state);
  return { characters: work.characters, relationships: work.relationships };
}

/** 活跃人物数组订阅选择器（引用稳定：作品对象不变则数组引用不变）。 */
export const useActiveCharacters = (): Character[] =>
  useNovelStore((s) => activeWorkOf(s).characters);

/** 活跃关系数组订阅选择器。 */
export const useActiveRelationships = (): Relationship[] =>
  useNovelStore((s) => activeWorkOf(s).relationships);

/** 活跃作品订阅选择器。 */
export const useActiveWork = (): Work => useNovelStore((s) => activeWorkOf(s));

/**
 * 以不可变方式修改活跃作品并返回部分新 state。
 * patchData 里提供 characters/relationships 之一即可；未提供的字段沿用原值。
 */
function patchActiveWork(
  state: NovelState,
  patch: Partial<Pick<Work, 'characters' | 'relationships'>>,
): Pick<NovelState, 'works'> {
  const active = activeWorkOf(state);
  const works = state.works.map((w) =>
    w.id === active.id ? { ...w, ...patch, updatedAt: nowISO() } : w,
  );
  return { works };
}

/** 初始化状态：单个空白作品。 */
function initialNovelState(): NovelState {
  const work = createEmptyWork(DEFAULT_WORK_NAME);
  return { works: [work], activeWorkId: work.id, selectedCharacterId: null };
}

export const useNovelStore = create<NovelStore>()(
  persist(
    (set, get) => ({
      ...initialNovelState(),

      addWork: (name) => {
        const work = createEmptyWork(name.trim() || DEFAULT_WORK_NAME);
        set((s) => ({ works: [...s.works, work], activeWorkId: work.id, selectedCharacterId: null }));
        return work;
      },

      renameWork: (id, name) => {
        set((s) => ({
          works: s.works.map((w) => (w.id === id ? { ...w, name: name.trim() || w.name } : w)),
        }));
      },

      removeWork: (id) => {
        set((s) => {
          if (s.works.length <= 1) {
            return s; // 至少保留一个作品
          }
          const works = s.works.filter((w) => w.id !== id);
          const activeWorkId = s.activeWorkId === id ? works[0].id : s.activeWorkId;
          return { works, activeWorkId, selectedCharacterId: null };
        });
      },

      switchWork: (id) => {
        set((s) => (s.activeWorkId === id ? s : { activeWorkId: id, selectedCharacterId: null }));
      },

      createWorkWithData: (name, data) => {
        const work: Work = {
          ...createEmptyWork(name.trim() || DEFAULT_WORK_NAME),
          characters: data.characters,
          relationships: data.relationships,
        };
        set((s) => ({ works: [...s.works, work], activeWorkId: work.id, selectedCharacterId: null }));
        return work;
      },

      addCharacter: (draft) => {
        const character: Character = {
          ...draft,
          id: createId('char'),
          createdAt: nowISO(),
          updatedAt: nowISO(),
        };
        set((s) => {
          const active = activeWorkOf(s);
          return patchActiveWork(s, { characters: [...active.characters, character] });
        });
        return character;
      },

      updateCharacter: (id, patch) => {
        set((s) => {
          const active = activeWorkOf(s);
          return patchActiveWork(s, {
            characters: active.characters.map((c) =>
              c.id === id ? { ...c, ...patch, updatedAt: nowISO() } : c,
            ),
          });
        });
      },

      removeCharacter: (id) => {
        set((s) => {
          const active = activeWorkOf(s);
          return {
            ...patchActiveWork(s, {
              characters: active.characters.filter((c) => c.id !== id),
              relationships: active.relationships.filter(
                (r) => r.sourceId !== id && r.targetId !== id,
              ),
            }),
            selectedCharacterId: s.selectedCharacterId === id ? null : s.selectedCharacterId,
          };
        });
      },

      addRelationship: (draft) => {
        if (draft.sourceId === draft.targetId) {
          throw new Error('[useNovelStore] 关系的起点与终点不能是同一人物');
        }
        const relationship: Relationship = {
          ...draft,
          id: createId('rel'),
          createdAt: nowISO(),
          updatedAt: nowISO(),
        };
        set((s) => {
          const active = activeWorkOf(s);
          return patchActiveWork(s, { relationships: [...active.relationships, relationship] });
        });
        return relationship;
      },

      updateRelationship: (id, patch) => {
        set((s) => {
          const active = activeWorkOf(s);
          return patchActiveWork(s, {
            relationships: active.relationships.map((r) =>
              r.id === id ? { ...r, ...patch, updatedAt: nowISO() } : r,
            ),
          });
        });
      },

      removeRelationship: (id) => {
        set((s) => {
          const active = activeWorkOf(s);
          return patchActiveWork(s, {
            relationships: active.relationships.filter((r) => r.id !== id),
          });
        });
      },

      selectCharacter: (id) => {
        set({ selectedCharacterId: id });
      },

      pinCharacter: (id, position) => {
        set((s) => {
          const active = activeWorkOf(s);
          return patchActiveWork(s, {
            characters: active.characters.map((c) =>
              c.id === id ? { ...c, position, updatedAt: nowISO() } : c,
            ),
          });
        });
      },

      unpinCharacter: (id) => {
        set((s) => {
          const active = activeWorkOf(s);
          return patchActiveWork(s, {
            characters: active.characters.map((c) => {
              if (c.id !== id) {
                return c;
              }
              const { position: _position, ...rest } = c;
              return { ...rest, updatedAt: nowISO() };
            }),
          });
        });
      },

      importData: (data) => {
        set((s) => ({
          ...patchActiveWork(s, { characters: data.characters, relationships: data.relationships }),
          selectedCharacterId: null,
        }));
      },

      seedDemoData: () => {
        const state = get();
        const active = activeWorkOf(state);
        if (active.characters.length > 0 || active.relationships.length > 0) {
          return;
        }
        set(
          patchActiveWork(state, { characters: demoCharacters, relationships: demoRelationships }),
        );
      },

      resetAll: () => {
        set({ ...initialNovelState() });
      },
    }),
    {
      name: STORAGE_KEY,
      version: STORAGE_VERSION,
      storage: createJSONStorage(() => localStorage),
      // 仅持久化多作品数据面；选中态不落盘。
      partialize: (state) => ({
        works: state.works,
        activeWorkId: state.activeWorkId,
      }),
      /**
       * 迁移到 v3（多作品模型）：见 migratePersistedState。
       */
      migrate: (persisted) => migratePersistedState(persisted),
    },
  ),
);

/**
 * 持久化迁移（v1/v2 → v3 多作品模型）：
 * - v3 持久化：校验 works 数组结构，逐作品清洗数据；
 * - v2/v1 扁平结构（works 缺失）：包装为单个作品。
 * 数据清洗：裁剪 v1 AI 字段（Relationship.status/confidence），二维 position 补 z=0。
 * 纯函数导出以便单测直接覆盖。
 */
export function migratePersistedState(persisted: unknown): NovelStore {
  const raw = (persisted ?? {}) as {
    works?: unknown;
    activeWorkId?: unknown;
    characters?: unknown;
    relationships?: unknown;
  };

  const sanitizeCharacters = (list: unknown): Character[] =>
    Array.isArray(list)
      ? (list as Character[]).map((c) =>
          c.position && c.position.z === undefined
            ? { ...c, position: { ...c.position, z: 0 } }
            : c,
        )
      : [];

  const sanitizeRelationships = (list: unknown): Relationship[] =>
    Array.isArray(list)
      ? (list as Record<string, unknown>[]).map((r) => {
          const { status: _status, confidence: _confidence, ...rest } = r;
          return rest as unknown as Relationship;
        })
      : [];

  let works: Work[];
  if (Array.isArray(raw.works) && raw.works.length > 0) {
    works = raw.works.map((w) => {
      const item = (w ?? {}) as Partial<Work>;
      return {
        id: typeof item.id === 'string' && item.id ? item.id : createId('work'),
        name: typeof item.name === 'string' && item.name ? item.name : DEFAULT_WORK_NAME,
        characters: sanitizeCharacters(item.characters),
        relationships: sanitizeRelationships(item.relationships),
        createdAt: item.createdAt ?? nowISO(),
        updatedAt: item.updatedAt ?? nowISO(),
      };
    });
  } else {
    works = [
      {
        id: createId('work'),
        name: DEFAULT_WORK_NAME,
        characters: sanitizeCharacters(raw.characters),
        relationships: sanitizeRelationships(raw.relationships),
        createdAt: nowISO(),
        updatedAt: nowISO(),
      },
    ];
  }

  const activeWorkId =
    typeof raw.activeWorkId === 'string' && works.some((w) => w.id === raw.activeWorkId)
      ? raw.activeWorkId
      : works[0].id;

  return { works, activeWorkId, selectedCharacterId: null } as NovelStore;
}
