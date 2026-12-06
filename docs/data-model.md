# 数据字典

> 项目：小说人物关系构建工具（w-relation）v3
> 权威来源：`src/types/character.ts`、`src/types/relationship.ts`、`src/types/work.ts`（类型定义与本文档一一对应）
> 相关文档：[architecture.md](./architecture.md)

约定：**必填** 表示创建（Draft）时必须提供；**可选** 可缺省。`id` 与时间戳由 store 自动生成，不由调用方传入。所有时间均为 ISO 8601 字符串（UTC，如 `2026-01-01T10:00:00.000Z`）。**v3 起人物与关系均属于作品**（见 §3），不存在顶层扁平集合。

---

## 0. Work（作品）——数据的顶层容器

| # | 字段 | 类型 | 必填 | 业务含义与约束 |
|---|---|---|---|---|
| 1 | `id` | `string` | 自动 | 全局唯一，前缀 `work-` |
| 2 | `name` | `string` | 必填 | 作品名（顶栏切换器显示；导出文件名组成部分）。重命名即时生效 |
| 3 | `characters` | `Character[]` | 初始为空 | 本作品的人物（结构见 §1） |
| 4 | `relationships` | `Relationship[]` | 初始为空 | 本作品的关系（结构见 §2） |
| 5 | `createdAt` | `string` | 自动 | 创建时间（ISO 8601） |
| 6 | `updatedAt` | `string` | 自动 | 最后更新时间 |

- store 顶层状态：`works: Work[]`（唯一数据真相）+ `activeWorkId`（活跃作品）+ `selectedCharacterId`（会话态）。
- 人物/关系的所有 CRUD 只作用于活跃作品；切换作品自动清空选中态。
- 约束：至少保留一个作品（最后一个作品不可删除）。

---

## 1. Character（人物）

小说角色的完整档案。持久化于 localStorage（`w-relation-storage` → `state.works[activeWorkId].characters`）。

| # | 字段 | 类型 | 必填 | 业务含义与约束 |
|---|---|---|---|---|
| 1 | `id` | `string` | 自动 | 全局唯一，`createId('char')` 生成（前缀 `char-` + 时间戳36进制 + 自增序号 + 随机段）。主键，被关系端点引用 |
| 2 | `name` | `string` | 必填 | 姓名。渲染为三维节点标签（深色底板恒屏精灵） |
| 3 | `aliases` | `string[]` | 可选 | 别名/外号列表（如 `['澜儿', '青云小剑']`） |
| 4 | `role` | `CharacterRole` | 必填 | 小说定位，**决定节点颜色**：`protagonist`(主角,橙) / `antagonist`(反派,紫) / `supporting`(配角,蓝) / `minor`(龙套,灰) |
| 5 | `age` | `number` | 可选 | 年龄。表单约束 0-999 |
| 6 | `gender` | `CharacterGender` | 可选 | 性别：`male` / `female` / `other` / `unknown`（缺省视为未知） |
| 7 | `identity` | `string` | 必填 | 身份/职业（如"青云门外门弟子"）。展示于侧栏档案与 tooltip |
| 8 | `personality` | `string[]` | 必填 | 性格特征列表（如 `['坚韧','机敏']`）。**至少一项**（表单 validator 强制） |
| 9 | `expression` | `string` | 必填 | 神态描写：标志性表情与体态（如"遇敌时瞳孔微缩"） |
| 10 | `appearance` | `string` | 可选 | 外貌描写（容貌/服饰/体型） |
| 11 | `background` | `string` | 可选 | 背景故事（出身/经历/秘密） |
| 12 | `tags` | `string[]` | 可选 | 自由标签（如 `['剑修','青云门']`） |
| 13 | `position` | `{ x: number; y: number; z: number }` | 可选 | **手工固定位置**（三维场景坐标）。拖拽节点松手后写入，双击解锁后清除。有值即固定节点：力模拟不再移动（写入 fx/fy/fz），随人物持久化（刷新后金环与位置恢复）。v1 二维坐标 `{x,y}` 由 migrate 自动补 `z:0` |
| 14 | `createdAt` | `string` | 自动 | 创建时间（ISO 8601） |
| 15 | `updatedAt` | `string` | 自动 | 最后更新时间；任何 update/pin/unpin 都会刷新 |

**派生量**（非字段，由关系数据推导，见 `buildGraphData.computeDegreeMap`）：
- `degree`：人物参与的关系数量 → 决定节点体积 `val = 1 + degree × 0.55`（三维直径 ∝ ∛val）。

### 枚举定义

```ts
type CharacterRole = 'protagonist' | 'antagonist' | 'supporting' | 'minor';
type CharacterGender = 'male' | 'female' | 'other' | 'unknown';
interface CharacterPosition { x: number; y: number; z: number }
```

---

## 2. Relationship（关系）

两个**已存在人物**之间的有向记录（同一作品内）。持久化于 localStorage（`state.works[activeWorkId].relationships`）。

| # | 字段 | 类型 | 必填 | 业务含义与约束 |
|---|---|---|---|---|
| 1 | `id` | `string` | 自动 | 全局唯一，前缀 `rel-` |
| 2 | `sourceId` | `string` | 必填 | 起点人物 id。**store 校验端点存在且 `sourceId ≠ targetId`（自环拒绝）** |
| 3 | `targetId` | `string` | 必填 | 终点人物 id |
| 4 | `type` | `RelationshipType` | 必填 | 关系大类，**决定边颜色与导出中文标签**（见下表） |
| 5 | `label` | `string` | 必填 | 关系的短标签（如"师徒""杀母之仇"），渲染于 tooltip 与导出 |
| 6 | `strength` | `number` | 必填 | 强度 1-10，**决定边宽**（`0.7 + strength×0.18`） |
| 7 | `direction` | `RelationshipDirection` | 必填 | `one-way`（单向箭头）/ `two-way`（双向端帽）/ `none`（无向） |
| 8 | `description` | `string` | 可选 | 关系描述（导出 CSV/Markdown 含此列） |
| 9 | `evidence` | `string` | 可选 | 依据（章节出处等） |
| 10 | `createdAt` | `string` | 自动 | 创建时间 |
| 11 | `updatedAt` | `string` | 自动 | 最后更新时间 |

### 枚举与颜色/导出映射

```ts
type RelationshipType = 'family' | 'friend' | 'lover' | 'rival' | 'mentor' | 'subordinate' | 'custom';
type RelationshipDirection = 'one-way' | 'two-way' | 'none';
```

| type | 图内颜色 | 中文标签（导出用） |
|---|---|---|
| family | #ffc53d | 亲缘 |
| friend | #73d13d | 友谊 |
| lover | #ff85c0 | 爱恋 |
| rival | #ff4d4f | 敌对 |
| mentor | #36cfc9 | 师承 |
| subordinate | #597ef7 | 从属 |
| custom | #c0c7d1 | 其他 |

> v1 遗留字段 `status`（'confirmed'|'suggested'）与 `confidence` 已在 v2 移除；加载旧持久化数据时由 migrate 自动裁剪。

---

## 3. 持久化与迁移

- 键：`w-relation-storage`；仅持久化 `{ works, activeWorkId }`（partialize；选中态属会话态不持久化）。
- 版本：`3`。migrate 规则：
  - **v2 → v3**：单作品扁平结构 `{ characters, relationships }` 包装为单个作品（`works: [{id, name: '未命名作品', characters, relationships}]`），`activeWorkId` 指向它；
  - **v1 → v3**（级联）：先走 v2 的裁剪（删除 relationship 的 `status`/`confidence`、position 补 `z: 0`），再按 v2 → v3 包装；
  - 选中态清空。

## 4. 导出 / 导入格式

| 格式 | 文件 | 结构要点 |
|---|---|---|
| JSON | `w-relation-<作品名>-备份-YYYYMMDD.json` | `{app:'w-relation', schemaVersion:3, workName, exportedAt, characters[], relationships[]}`；导入校验 app 标识与字段合法性（role 枚举、强度 1-10 等），**生成新作品并激活**，不覆盖既有作品；v2 旧备份（无 workName）兼容导入 |
| CSV | `w-relation-<作品名>-关系边表-YYYYMMDD.csv` | `\uFEFF` BOM、`\r\n` 行序、含逗号/引号/换行字段双引号转义；方向列"单向/双向/无向"、类型列中文 |
| GraphML | `w-relation-<作品名>-图-YYYYMMDD.graphml` | `graphml` 命名空间骨架；node key：`d_name/d_role`；edge key：`d_type/d_label/d_strength/d_direction`；特殊字符 XML 转义 |
| Markdown | `w-relation-<作品名>-关系清单-YYYYMMDD.md` | 元信息行 + 关系总表（方向符号 →/↔/—）+ 人物索引（含参与关系数） |
| PNG | `w-relation-<作品名>-星图-YYYYMMDD.png` | 当前视角 WebGL 截图（preserveDrawingBuffer） |
