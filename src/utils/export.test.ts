/**
 * 导出工具测试：JSON / CSV / GraphML / Markdown 的结构与内容正确性、
 * JSON 备份导入校验（importJsonBackup）。
 */
import { describe, expect, it } from 'vitest';
import type { Character } from '../types/character';
import type { Relationship } from '../types/relationship';
import {
  buildCSVExport,
  buildGraphMLExport,
  buildJSONExport,
  buildMarkdownExport,
  importJsonBackup,
} from './export';

const T = '2026-01-01T00:00:00.000Z';

const characters: Character[] = [
  {
    id: 'char-a',
    name: '沈青澜',
    role: 'protagonist',
    identity: '青云门外门弟子',
    personality: ['坚韧'],
    expression: '目光清亮',
    createdAt: T,
    updatedAt: T,
  },
  {
    id: 'char-b',
    name: '苏晚晴',
    role: 'supporting',
    identity: '药王谷少主',
    personality: ['聪慧'],
    expression: '笑意微弯',
    createdAt: T,
    updatedAt: T,
  },
];

const relationships: Relationship[] = [
  {
    id: 'rel-1',
    sourceId: 'char-a',
    targetId: 'char-b',
    type: 'lover',
    label: '情愫暗生',
    strength: 7,
    direction: 'two-way',
    description: '相互在意,谁也没说破',
    createdAt: T,
    updatedAt: T,
  },
  {
    id: 'rel-2',
    sourceId: 'char-a',
    targetId: 'char-b',
    type: 'rival',
    label: '立场之别,渐行渐远',
    strength: 4,
    direction: 'one-way',
    evidence: '第二十章',
    createdAt: T,
    updatedAt: T,
  },
];

describe('buildJSONExport', () => {
  it('包含 schema 版本、作品名与完整数据面', () => {
    const json = buildJSONExport({ characters, relationships, workName: '山河剑影' });
    const parsed = JSON.parse(json) as {
      app: string;
      schemaVersion: number;
      workName: string;
      characters: Character[];
      relationships: Relationship[];
    };
    expect(parsed.app).toBe('w-relation');
    expect(parsed.schemaVersion).toBe(3);
    expect(parsed.workName).toBe('山河剑影');
    expect(parsed.characters).toHaveLength(2);
    expect(parsed.relationships).toHaveLength(2);
    expect(json).toContain('情愫暗生');
  });
});

describe('importJsonBackup', () => {
  it('解析合法备份并回传作品名与数据', () => {
    const json = buildJSONExport({ characters, relationships, workName: '山河剑影' });
    const result = importJsonBackup(json);
    expect(result.workName).toBe('山河剑影');
    expect(result.data.characters).toHaveLength(2);
    expect(result.data.relationships).toHaveLength(2);
  });

  it('拒绝非 w-relation 备份与非法字段', () => {
    expect(() => importJsonBackup('{"app":"other"}')).toThrow(/app/);
    expect(() => importJsonBackup('{"app":"w-relation"}')).toThrow(/characters/);
    const bad = JSON.stringify({
      app: 'w-relation',
      characters: [{ id: 'x', name: '无角色', identity: '', personality: [], expression: '' }],
      relationships: [],
    });
    expect(() => importJsonBackup(bad)).toThrow(/role/);
    const badStrength = JSON.stringify({
      app: 'w-relation',
      characters: [characters[0]],
      relationships: [{ id: 'r1', sourceId: 'char-a', targetId: 'char-b', type: 'friend', label: 'x', strength: 99, direction: 'none' }],
    });
    expect(() => importJsonBackup(badStrength)).toThrow(/强度/);
  });

  it('v2 旧备份（无 workName）也能导入', () => {
    const v2 = JSON.stringify({ app: 'w-relation', schemaVersion: 2, characters, relationships });
    const result = importJsonBackup(v2);
    expect(result.workName).toBe('导入的作品');
    expect(result.data.relationships).toHaveLength(2);
  });
});

describe('buildCSVExport', () => {
  it('带 BOM，表头与行内容齐全，含逗号的字段被引号包裹', () => {
    const csv = buildCSVExport({ characters, relationships });
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('起点ID,起点,方向,终点ID,终点,类型,标签,强度,描述,依据');
    expect(csv).toContain('char-a,沈青澜,双向,char-b,苏晚晴');
    expect(csv).toContain('"立场之别,渐行渐远"');
    expect(csv).toContain('单向');
  });
});

describe('buildGraphMLExport', () => {
  it('合法 GraphML 骨架：key/graph/node/edge 齐全', () => {
    const xml = buildGraphMLExport({ characters, relationships });
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<graphml xmlns="http://graphml.graphdrawing.org/xmlns"');
    expect(xml).toContain('<key id="d_name" for="node"');
    expect(xml).toContain('<node id="char-a">');
    expect(xml).toContain('<edge id="rel-1" source="char-a" target="char-b">');
    expect(xml).toContain('<data key="d_strength">7</data>');
    expect(xml).toContain('</graphml>');
  });

  it('特殊字符被 XML 转义', () => {
    const evil: Relationship[] = [
      { ...relationships[0], label: 'A<B> & "C"' },
    ];
    const xml = buildGraphMLExport({ characters, relationships: evil });
    expect(xml).toContain('A&lt;B&gt; &amp; &quot;C&quot;');
    expect(xml).not.toContain('A<B>');
  });
});

describe('buildMarkdownExport', () => {
  it('标题、统计、关系表与人物索引齐全', () => {
    const md = buildMarkdownExport({ characters, relationships });
    expect(md).toContain('# 人物关系网导出');
    expect(md).toContain('2 位人物 · 2 条关系');
    expect(md).toContain('| 沈青澜 | ↔ | 苏晚晴 |');
    expect(md).toContain('- **沈青澜**（主角）');
    expect(md).toContain('7/10');
  });
});
