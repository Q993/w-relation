/**
 * 关系数据导出工具。
 * 支持四种文本格式 + 三维画布 PNG 截图（截图经 graphHandle，见 GraphScene3D）：
 * - JSON：完整备份（作品名 + 人物 + 关系 + 元信息，可直接导入回灌）；
 * - CSV：关系边表（Excel 友好，带 BOM）；
 * - GraphML：标准图交换格式（Gephi / yEd 可直接导入）；
 * - Markdown：人类可读的关系清单报告。
 * 文件名统一携带作品名，便于多作品管理下区分归属。
 */
import type { Character } from '../types/character';
import type { Relationship, RelationshipDirection } from '../types/relationship';
import type { WorkDataSet } from '../types/work';
import { RELATION_TYPE_LABEL, ROLE_LABEL } from '../graph/graphStyles';
import { graphHandle } from '../graph/graphHandle';

/** 导出所需的最低数据面。 */
export interface ExportPayload extends WorkDataSet {
  /** 作品名（写入 JSON 备份并用于文件名）。 */
  workName?: string;
}

/** 导出文件的统一命名前缀。 */
const FILE_BASE = 'w-relation';

/** JSON 备份的 schema 版本（v3：含 workName，对应多作品模型）。 */
const EXPORT_SCHEMA_VERSION = 3;

/** 当前日期的 YYYYMMDD 形式（文件名用）。 */
function dateStamp(): string {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}${mm}${dd}`;
}

/** 作品名 → 文件名安全段（去除文件系统非法字符，压缩空白）。 */
function safeNameSegment(name: string | undefined): string {
  const cleaned = (name ?? '').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, '').trim();
  return cleaned || '未命名';
}

/** 拼接导出文件名：w-relation-{作品名}-{语义}-{日期}.{扩展名}。 */
function exportFilename(workName: string | undefined, semantic: string, ext: string): string {
  return `${FILE_BASE}-${safeNameSegment(workName)}-${semantic}-${dateStamp()}.${ext}`;
}

/** 触发浏览器下载一个 Blob。 */
export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // 延迟释放对象 URL，避免个别浏览器在下载开始前回收。
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** 下载一段文本（UTF-8）。 */
export function downloadText(filename: string, content: string, mime = 'text/plain'): void {
  downloadBlob(filename, new Blob([content], { type: `${mime};charset=utf-8` }));
}

/** JSON 全量备份（schemaVersion 3：含作品名，导入端可据此重建作品）。 */
export function buildJSONExport(payload: ExportPayload): string {
  return JSON.stringify(
    {
      app: 'w-relation',
      schemaVersion: EXPORT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      workName: payload.workName ?? '未命名作品',
      characters: payload.characters,
      relationships: payload.relationships,
    },
    null,
    2,
  );
}

/** CSV 单元格转义：包含逗号/引号/换行时用双引号包裹。 */
function csvCell(value: string | number | undefined): string {
  const text = value === undefined || value === null ? '' : String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** CSV 关系边表（含 BOM，Excel 直接打开中文不乱码）。 */
export function buildCSVExport(payload: ExportPayload): string {
  const nameOf = new Map(payload.characters.map((c) => [c.id, c.name]));
  const header = ['起点ID', '起点', '方向', '终点ID', '终点', '类型', '标签', '强度', '描述', '依据'];
  const directionText: Record<RelationshipDirection, string> = {
    'one-way': '单向',
    'two-way': '双向',
    none: '无向',
  };
  const lines = [header.join(',')];
  for (const r of payload.relationships) {
    lines.push(
      [
        r.sourceId,
        nameOf.get(r.sourceId) ?? '（未知人物）',
        directionText[r.direction],
        r.targetId,
        nameOf.get(r.targetId) ?? '（未知人物）',
        RELATION_TYPE_LABEL[r.type],
        r.label,
        r.strength,
        r.description ?? '',
        r.evidence ?? '',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** XML 文本转义。 */
function xmlEscape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** GraphML 图交换格式（Gephi / yEd 可导入）。 */
export function buildGraphMLExport(payload: ExportPayload): string {
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(
    '<graphml xmlns="http://graphml.graphdrawing.org/xmlns" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://graphml.graphdrawing.org/xmlns http://graphml.graphdrawing.org/xmlns/1.0/graphml.xsd">',
  );
  lines.push('<key id="d_name" for="node" attr.name="name" attr.type="string" />');
  lines.push('<key id="d_role" for="node" attr.name="role" attr.type="string" />');
  lines.push('<key id="d_type" for="edge" attr.name="type" attr.type="string" />');
  lines.push('<key id="d_label" for="edge" attr.name="label" attr.type="string" />');
  lines.push('<key id="d_strength" for="edge" attr.name="strength" attr.type="int" />');
  lines.push('<key id="d_direction" for="edge" attr.name="direction" attr.type="string" />');
  lines.push('<key id="d_directed" for="graph" attr.name="edgedefault" attr.type="string" />');
  lines.push('<graph id="w-relation" edgedefault="directed">');
  for (const c of payload.characters) {
    lines.push(`  <node id="${xmlEscape(c.id)}">`);
    lines.push(`    <data key="d_name">${xmlEscape(c.name)}</data>`);
    lines.push(`    <data key="d_role">${xmlEscape(c.role)}</data>`);
    lines.push('  </node>');
  }
  for (const r of payload.relationships) {
    lines.push(`  <edge id="${xmlEscape(r.id)}" source="${xmlEscape(r.sourceId)}" target="${xmlEscape(r.targetId)}">`);
    lines.push(`    <data key="d_type">${xmlEscape(r.type)}</data>`);
    lines.push(`    <data key="d_label">${xmlEscape(r.label)}</data>`);
    lines.push(`    <data key="d_strength">${r.strength}</data>`);
    lines.push(`    <data key="d_direction">${xmlEscape(r.direction)}</data>`);
    lines.push('  </edge>');
  }
  lines.push('</graph>');
  lines.push('</graphml>');
  return lines.join('\n');
}

/** Markdown 关系清单报告。 */
export function buildMarkdownExport(payload: ExportPayload): string {
  const nameOf = new Map(payload.characters.map((c) => [c.id, c.name]));
  const directionSymbol: Record<RelationshipDirection, string> = {
    'one-way': '→',
    'two-way': '↔',
    none: '—',
  };
  const out: string[] = [];
  out.push('# 人物关系网导出');
  out.push('');
  out.push(`> 导出时间：${new Date().toLocaleString('zh-CN')}　|　${payload.characters.length} 位人物 · ${payload.relationships.length} 条关系`);
  out.push('');
  out.push('## 关系总表');
  out.push('');
  out.push('| 起点 | 方向 | 终点 | 类型 | 标签 | 强度 | 描述 |');
  out.push('| --- | :-: | --- | --- | --- | :-: | --- |');
  for (const r of payload.relationships) {
    const cells = [
      nameOf.get(r.sourceId) ?? r.sourceId,
      directionSymbol[r.direction],
      nameOf.get(r.targetId) ?? r.targetId,
      RELATION_TYPE_LABEL[r.type],
      r.label,
      `${r.strength}/10`,
      r.description ?? '',
    ];
    out.push(`| ${cells.join(' | ')} |`);
  }
  out.push('');
  out.push('## 人物索引');
  out.push('');
  for (const c of payload.characters) {
    const relCount = payload.relationships.filter(
      (r) => r.sourceId === c.id || r.targetId === c.id,
    ).length;
    out.push(`- **${c.name}**（${ROLE_LABEL[c.role]}）— ${c.identity}，参与 ${relCount} 条关系`);
  }
  out.push('');
  return out.join('\n');
}

/** 导出入口：按格式分发下载。返回生成的文件名。 */
export function exportRelations(
  format: 'json' | 'csv' | 'graphml' | 'markdown',
  payload: ExportPayload,
): string {
  const workName = payload.workName;
  switch (format) {
    case 'json': {
      const filename = exportFilename(workName, '备份', 'json');
      downloadText(filename, buildJSONExport(payload), 'application/json');
      return filename;
    }
    case 'csv': {
      const filename = exportFilename(workName, '关系边表', 'csv');
      downloadText(filename, buildCSVExport(payload), 'text/csv');
      return filename;
    }
    case 'graphml': {
      const filename = exportFilename(workName, '图', 'graphml');
      downloadText(filename, buildGraphMLExport(payload), 'application/xml');
      return filename;
    }
    case 'markdown': {
      const filename = exportFilename(workName, '关系清单', 'md');
      downloadText(filename, buildMarkdownExport(payload), 'text/markdown');
      return filename;
    }
    default: {
      throw new Error(`未知导出格式：${String(format)}`);
    }
  }
}

/** JSON 备份导入解析结果。 */
export interface JsonBackup {
  /** 作品名（备份内未标注时回退文件可读名）。 */
  workName: string;
  /** 清洗后的人物与关系。 */
  data: WorkDataSet;
}

/**
 * 解析并校验一份 JSON 备份文本（导出格式或 v2 备份均兼容）。
 * 校验：app 标识、characters/relationships 为数组、人物字段最小完整性（id/name/role）、
 * 关系字段最小完整性（id/sourceId/targetId/type/label/strength/direction）。
 * @throws 结构不合法时抛出中文错误信息。
 */
export function importJsonBackup(text: string): JsonBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('文件内容不是合法的 JSON');
  }
  const obj = (parsed ?? {}) as Record<string, unknown>;
  if (obj.app !== 'w-relation') {
    throw new Error('缺少 w-relation 备份标识（app 字段）');
  }
  const rawCharacters = Array.isArray(obj.characters) ? (obj.characters as Record<string, unknown>[]) : null;
  const rawRelationships = Array.isArray(obj.relationships)
    ? (obj.relationships as Record<string, unknown>[])
    : null;
  if (!rawCharacters || !rawRelationships) {
    throw new Error('备份缺少 characters 或 relationships 数组');
  }
  const roles = new Set(['protagonist', 'antagonist', 'supporting', 'minor']);
  const characters = rawCharacters.map((c) => {
    if (typeof c.id !== 'string' || typeof c.name !== 'string' || !roles.has(String(c.role))) {
      throw new Error('人物数据不完整（缺少 id/name/role 或 role 取值非法）');
    }
    return c as unknown as Character;
  });
  const types = new Set(['family', 'friend', 'lover', 'rival', 'mentor', 'subordinate', 'custom']);
  const directions = new Set(['one-way', 'two-way', 'none']);
  const relationships = rawRelationships.map((r) => {
    if (
      typeof r.id !== 'string' ||
      typeof r.sourceId !== 'string' ||
      typeof r.targetId !== 'string' ||
      !types.has(String(r.type)) ||
      typeof r.label !== 'string' ||
      !directions.has(String(r.direction))
    ) {
      throw new Error('关系数据不完整（缺少 id/sourceId/targetId/type/label/direction 或取值非法）');
    }
    const strength = Number(r.strength);
    if (!Number.isFinite(strength) || strength < 1 || strength > 10) {
      throw new Error('关系强度必须在 1-10 之间');
    }
    return { ...r, strength } as unknown as Relationship;
  });
  const workName =
    typeof obj.workName === 'string' && obj.workName.trim() ? obj.workName.trim() : '导入的作品';
  return { workName, data: { characters, relationships } };
}

/**
 * 导出三维星图当前视角为 PNG 截图。
 * @param workName 作品名（用于文件名）。
 * @returns 文件名；图未就绪或导出失败返回 null。
 */
export async function exportGraphPNG(workName?: string): Promise<string | null> {
  const handle = graphHandle.current;
  if (!handle) {
    return null;
  }
  const blob = await handle.exportPNG();
  if (!blob) {
    return null;
  }
  const filename = exportFilename(workName, '星图', 'png');
  downloadBlob(filename, blob);
  return filename;
}
