/**
 * buildGraphData 映射测试：三维节点字段、体积、固定坐标 fx/fy/fz、多边曲率、悬空过滤。
 */
import { describe, expect, it } from 'vitest';
import { buildGraphData, computeDegreeMap, pairKeyOf } from './buildGraphData';
import type { Character } from '../types/character';
import type { Relationship } from '../types/relationship';

const T = '2026-01-01T00:00:00.000Z';

/** 构造测试人物。 */
function charOf(id: string, overrides?: Partial<Character>): Character {
  return {
    id,
    name: `人物${id}`,
    role: 'supporting',
    identity: '测试',
    personality: ['沉稳'],
    expression: '神情自若',
    createdAt: T,
    updatedAt: T,
    ...overrides,
  };
}

/** 构造测试关系。 */
function relOf(
  id: string,
  sourceId: string,
  targetId: string,
  overrides?: Partial<Relationship>,
): Relationship {
  return {
    id,
    sourceId,
    targetId,
    type: 'friend',
    label: '朋友',
    strength: 5,
    direction: 'two-way',
    createdAt: T,
    updatedAt: T,
    ...overrides,
  };
}

describe('pairKeyOf', () => {
  it('无向键与方向无关', () => {
    expect(pairKeyOf('a', 'b')).toBe(pairKeyOf('b', 'a'));
    expect(pairKeyOf('a', 'b')).toBe('a|b');
  });
});

describe('computeDegreeMap', () => {
  it('统计全部关系的端点度数', () => {
    const chars = [charOf('a'), charOf('b'), charOf('c')];
    const rels = [relOf('1', 'a', 'b'), relOf('2', 'a', 'c')];
    const map = computeDegreeMap(chars, rels);
    expect(map.get('a')).toBe(2);
    expect(map.get('b')).toBe(1);
    expect(map.get('c')).toBe(1);
  });
});

describe('buildGraphData', () => {
  it('节点体积随 degree 增长，携带名称与颜色', () => {
    const chars = [charOf('a'), charOf('b'), charOf('c')];
    const { nodes } = buildGraphData({
      characters: chars,
      relationships: [relOf('1', 'a', 'b'), relOf('2', 'a', 'c')],
    });
    const a = nodes.find((n) => n.id === 'a');
    const b = nodes.find((n) => n.id === 'b');
    expect(a).toBeTruthy();
    expect(a!.name).toBe('人物a');
    expect(a!.val).toBeGreaterThan(b!.val);
    expect(a!.color).toBeTruthy();
  });

  it('position 有值时写入 fx/fy/fz（固定节点）', () => {
    const chars = [charOf('a', { position: { x: 120, y: 80, z: 40 } })];
    const { nodes } = buildGraphData({ characters: chars, relationships: [] });
    const a = nodes[0];
    expect(a.fx).toBe(120);
    expect(a.fy).toBe(80);
    expect(a.fz).toBe(40);
    expect(a.x).toBe(120);
    expect(a.y).toBe(80);
    expect(a.z).toBe(40);
  });

  it('悬空端点与自环被过滤', () => {
    const chars = [charOf('a')];
    const { nodes, links } = buildGraphData({
      characters: chars,
      relationships: [relOf('1', 'a', 'ghost'), relOf('2', 'a', 'a')],
    });
    expect(nodes).toHaveLength(1);
    expect(links).toHaveLength(0);
  });

  it('同 pair 多条边错开曲率与旋转角', () => {
    const chars = [charOf('a'), charOf('b')];
    const { links } = buildGraphData({
      characters: chars,
      relationships: [relOf('1', 'a', 'b'), relOf('2', 'b', 'a', { type: 'rival' })],
    });
    expect(links).toHaveLength(2);
    expect(links.every((l) => l.curvature === 0.22)).toBe(true);
    expect(links[0].curveRotation).not.toBe(links[1].curveRotation);
  });

  it('单边不设曲率；边携带类型颜色、方向与强度', () => {
    const chars = [charOf('a'), charOf('b')];
    const { links } = buildGraphData({
      characters: chars,
      relationships: [
        relOf('1', 'a', 'b', { direction: 'one-way', strength: 8, type: 'rival', label: '宿敌' }),
      ],
    });
    const link = links[0];
    expect(link.curvature).toBeUndefined();
    expect(link.direction).toBe('one-way');
    expect(link.strength).toBe(8);
    expect(link.label).toBe('宿敌');
    expect(link.color).toBeTruthy();
  });

  it('边源/目标为字符串 ID（摄取前形态）', () => {
    const chars = [charOf('a'), charOf('b')];
    const { links } = buildGraphData({
      characters: chars,
      relationships: [relOf('1', 'a', 'b')],
    });
    expect(links[0].source).toBe('a');
    expect(links[0].target).toBe('b');
  });
});
