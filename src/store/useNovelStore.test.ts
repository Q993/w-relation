/**
 * useNovelStore 契约测试（v3 多作品模型）。
 * 重点：人物/关系 CRUD（作用于活跃作品）、级联删除、固定/解锁、importData、
 * 作品管理（新建/切换/重命名/删除与隔离性）、持久化结构。
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { demoCharacters } from '../mocks/characters';
import type { Character, CharacterDraft } from '../types/character';
import type { Relationship } from '../types/relationship';
import { activeDataOf, migratePersistedState, useNovelStore } from './useNovelStore';

/** 构造测试人物草稿。 */
function draftOf(name: string, overrides?: Partial<CharacterDraft>): CharacterDraft {
  return {
    name,
    role: 'supporting',
    identity: '测试身份',
    personality: ['冷静'],
    expression: '神情平静',
    ...overrides,
  };
}

/** 基于草稿快速创建人物实体。 */
function addChar(name: string, overrides?: Partial<CharacterDraft>): Character {
  return useNovelStore.getState().addCharacter(draftOf(name, overrides));
}

/** 构造测试关系草稿。 */
function relDraft(
  sourceId: string,
  targetId: string,
  overrides?: Partial<Relationship>,
): Omit<Relationship, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    sourceId,
    targetId,
    type: 'friend',
    label: '朋友',
    strength: 5,
    direction: 'two-way',
    ...overrides,
  };
}

/** 当前活跃数据快捷读取。 */
function activeData(): { characters: Character[]; relationships: Relationship[] } {
  return activeDataOf(useNovelStore.getState());
}

beforeEach(() => {
  useNovelStore.getState().resetAll();
});

describe('人物 CRUD（活跃作品）', () => {
  it('addCharacter 自动生成 id 与时间戳', () => {
    const c = addChar('张三');
    expect(c.id).toMatch(/^char-/);
    expect(c.createdAt).toBeTruthy();
    expect(c.updatedAt).toBeTruthy();
    expect(activeData().characters).toHaveLength(1);
  });

  it('updateCharacter 刷新 updatedAt', () => {
    const c = addChar('张三');
    useNovelStore.getState().updateCharacter(c.id, { identity: '新身份' });
    const updated = activeData().characters[0];
    expect(updated.identity).toBe('新身份');
    expect(updated.updatedAt >= c.createdAt).toBe(true);
  });

  it('removeCharacter 级联删除关系与选中态', () => {
    const a = addChar('甲');
    const b = addChar('乙');
    const store = useNovelStore.getState();
    store.addRelationship(relDraft(a.id, b.id));
    store.selectCharacter(a.id);
    store.removeCharacter(a.id);

    const after = activeData();
    expect(after.characters).toHaveLength(1);
    expect(after.relationships).toHaveLength(0);
    expect(useNovelStore.getState().selectedCharacterId).toBeNull();
  });
});

describe('关系 CRUD（活跃作品）', () => {
  it('addRelationship 生成 rel- 前缀 ID', () => {
    const a = addChar('甲');
    const b = addChar('乙');
    const rel = useNovelStore.getState().addRelationship(relDraft(a.id, b.id, { type: 'mentor', label: '师徒', strength: 8, direction: 'one-way' }));
    expect(rel.id).toMatch(/^rel-/);
  });

  it('自环关系被拒绝', () => {
    const a = addChar('甲');
    expect(() => useNovelStore.getState().addRelationship(relDraft(a.id, a.id))).toThrow();
  });

  it('updateRelationship 修改字段并刷新 updatedAt', () => {
    const a = addChar('甲');
    const b = addChar('乙');
    const rel = useNovelStore.getState().addRelationship(relDraft(a.id, b.id));
    useNovelStore.getState().updateRelationship(rel.id, { strength: 9 });
    const updated = activeData().relationships[0];
    expect(updated.strength).toBe(9);
    expect(updated.updatedAt >= rel.createdAt).toBe(true);
  });
});

describe('固定/解锁', () => {
  it('pinCharacter 写入三维 position，unpinCharacter 清除', () => {
    const a = addChar('甲');
    useNovelStore.getState().pinCharacter(a.id, { x: 100, y: 200, z: 300 });
    expect(activeData().characters[0].position).toEqual({ x: 100, y: 200, z: 300 });
    useNovelStore.getState().unpinCharacter(a.id);
    expect(activeData().characters[0].position).toBeUndefined();
  });
});

describe('importData 整体替换（活跃作品）', () => {
  it('替换人物与关系并关闭选中态', () => {
    addChar('旧人物');
    useNovelStore.getState().selectCharacter('some-id');
    const next = {
      characters: [draftOf('新人物一'), draftOf('新人物二')].map((d, i) => ({
        ...d,
        id: `char-syn-${i}`,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })),
      relationships: [],
    } as { characters: Character[]; relationships: Relationship[] };
    useNovelStore.getState().importData(next);
    const after = activeData();
    expect(after.characters.map((c) => c.name)).toEqual(['新人物一', '新人物二']);
    expect(useNovelStore.getState().selectedCharacterId).toBeNull();
  });

  it('压力生成器：1000 人物数据的端点全部有效且无自环', async () => {
    const { generateSyntheticData } = await import('../mocks/synthetic');
    const { characters, relationships } = generateSyntheticData(1000);
    expect(characters).toHaveLength(1000);
    const ids = new Set(characters.map((c) => c.id));
    expect(ids.size).toBe(1000);
    for (const r of relationships) {
      expect(ids.has(r.sourceId)).toBe(true);
      expect(ids.has(r.targetId)).toBe(true);
      expect(r.sourceId).not.toBe(r.targetId);
    }
    expect(relationships.length).toBeGreaterThan(1000);
  });
});

describe('多作品管理', () => {
  it('resetAll 后存在单个空白默认作品', () => {
    const state = useNovelStore.getState();
    expect(state.works).toHaveLength(1);
    expect(state.works[0].characters).toHaveLength(0);
    expect(state.activeWorkId).toBe(state.works[0].id);
  });

  it('addWork 创建并切换，switchWork 隔离两作品数据', () => {
    addChar('作品一人物');
    const workA = useNovelStore.getState().activeWorkId;
    const workB = useNovelStore.getState().addWork('第二部小说');
    expect(useNovelStore.getState().activeWorkId).toBe(workB.id);
    expect(activeData().characters).toHaveLength(0);
    useNovelStore.getState().switchWork(workA);
    expect(activeData().characters.map((c) => c.name)).toEqual(['作品一人物']);
    useNovelStore.getState().switchWork(workB.id);
    expect(activeData().characters).toHaveLength(0);
  });

  it('switchWork 关闭选中态', () => {
    const a = addChar('甲');
    useNovelStore.getState().selectCharacter(a.id);
    useNovelStore.getState().addWork('乙作');
    expect(useNovelStore.getState().selectedCharacterId).toBeNull();
    useNovelStore.getState().switchWork(useNovelStore.getState().works[0].id);
    expect(useNovelStore.getState().selectedCharacterId).toBeNull();
  });

  it('数据写入互不串扰（活跃作品隔离）', () => {
    const a = addChar('甲作人物');
    useNovelStore.getState().addRelationship(relDraft(a.id, addChar('乙作人物').id));
    const workA = useNovelStore.getState().activeWorkId;
    const workB = useNovelStore.getState().addWork('另一部');
    const c2 = useNovelStore.getState().addCharacter(draftOf('另一部人物'));
    useNovelStore.getState().pinCharacter(c2.id, { x: 1, y: 2, z: 3 });
    useNovelStore.getState().switchWork(workA);
    expect(activeData().relationships).toHaveLength(1);
    expect(activeData().characters[0].position).toBeUndefined();
    useNovelStore.getState().switchWork(workB.id);
    expect(activeData().characters[0].position).toEqual({ x: 1, y: 2, z: 3 });
  });

  it('removeWork 删除数据且最后一个作品不可删除', () => {
    addChar('将被删除的人物');
    const first = useNovelStore.getState().activeWorkId;
    const second = useNovelStore.getState().addWork('第二部');
    useNovelStore.getState().removeWork(first);
    const state = useNovelStore.getState();
    expect(state.works).toHaveLength(1);
    expect(state.activeWorkId).toBe(second.id);
    // 只剩一个作品时拒绝删除
    useNovelStore.getState().removeWork(second.id);
    expect(useNovelStore.getState().works).toHaveLength(1);
    expect(useNovelStore.getState().works[0].id).toBe(second.id);
  });

  it('renameWork 修改作品名', () => {
    const work = useNovelStore.getState().addWork('临时名');
    useNovelStore.getState().renameWork(work.id, '正式名');
    expect(useNovelStore.getState().works.find((w) => w.id === work.id)?.name).toBe('正式名');
  });

  it('createWorkWithData 创建作品并灌入数据', () => {
    const data = { characters: [draftOf('导入人物')], relationships: [] } as Record<string, unknown> as {
      characters: Character[];
      relationships: Relationship[];
    };
    const work = useNovelStore.getState().createWorkWithData('来自备份', data);
    expect(useNovelStore.getState().activeWorkId).toBe(work.id);
    expect(activeData().characters[0].name).toBe('导入人物');
    expect(useNovelStore.getState().works).toHaveLength(2);
  });
});

describe('演示数据与持久化', () => {
  it('seedDemoData 仅在活跃作品为空时生效', () => {
    useNovelStore.getState().seedDemoData();
    expect(activeData().characters).toEqual(demoCharacters);
    useNovelStore.getState().seedDemoData();
    expect(activeData().characters).toHaveLength(demoCharacters.length);
  });

  it('切换到空作品后 seedDemoData 可以再次生效', () => {
    useNovelStore.getState().seedDemoData();
    const workB = useNovelStore.getState().addWork('空作品');
    expect(activeData().characters).toHaveLength(0);
    useNovelStore.getState().seedDemoData();
    expect(activeData().characters).toHaveLength(demoCharacters.length);
    expect(useNovelStore.getState().activeWorkId).toBe(workB.id);
  });

  it('变更会同步到 localStorage（persist，多作品结构）', () => {
    addChar('持久化测试');
    const raw = localStorage.getItem('w-relation-storage');
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as { state: { works: Array<{ characters: Character[] }> } };
    expect(parsed.state.works.length).toBeGreaterThan(0);
    expect(parsed.state.works[0].characters.some((c) => c.name === '持久化测试')).toBe(true);
  });

  it('migrate：v2 扁平数据包装为单个作品，裁剪 AI 字段并补 z 坐标', () => {
    const migrated = migratePersistedState({
      characters: [
        {
          id: 'char-old',
          name: '旧人物',
          role: 'protagonist',
          identity: '旧身份',
          personality: ['沉稳'],
          expression: '平静',
          position: { x: 10, y: 20 },
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      relationships: [
        {
          id: 'rel-old',
          sourceId: 'char-old',
          targetId: 'char-old2',
          type: 'friend',
          label: '旧关系',
          strength: 3,
          direction: 'none',
          status: 'confirmed',
          confidence: 0.8,
        },
      ],
    });
    expect(migrated.works).toHaveLength(1);
    expect(migrated.works[0].name).toBe('未命名作品');
    expect(migrated.works[0].characters[0].position).toEqual({ x: 10, y: 20, z: 0 });
    const rel = migrated.works[0].relationships[0] as unknown as Record<string, unknown>;
    expect(rel.status).toBeUndefined();
    expect(rel.confidence).toBeUndefined();
    expect(migrated.selectedCharacterId).toBeNull();
  });

  it('migrate：v3 结构保留多作品并恢复活跃指向', () => {
    const migrated = migratePersistedState({
      works: [
        { id: 'work-a', name: '甲', characters: [], relationships: [] },
        { id: 'work-b', name: '乙', characters: [{ id: 'c', name: '人', role: 'minor', identity: 'i', personality: [], expression: 'e', createdAt: '', updatedAt: '' }], relationships: [] },
      ],
      activeWorkId: 'work-b',
    });
    expect(migrated.works.map((w) => w.id)).toEqual(['work-a', 'work-b']);
    expect(migrated.activeWorkId).toBe('work-b');
    expect(migrated.works[1].characters).toHaveLength(1);
  });

  it('migrate：activeWorkId 失效时回退首个作品', () => {
    const migrated = migratePersistedState({
      works: [{ id: 'work-a', name: '甲', characters: [], relationships: [] }],
      activeWorkId: '不存在的id',
    });
    expect(migrated.activeWorkId).toBe('work-a');
  });
});
