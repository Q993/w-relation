# 嵌入 API 使用指南（wRelationEmbed）

> 项目：小说人物关系构建工具（w-relation）v3
> 权威来源：`src/embed/wRelationEmbed.tsx`（本文档与代码一一对应）

w-relation 定位为可嵌入的三维人物关系星图模块：未来「AI 自动写小说工具」将把本应用作为子模块集成，宿主通过本 API 推拉数据、订阅变更、驱动相机与选中，**不需要了解 React 组件树内部结构**。

## 1. 两种集成方式

| 方式 | 说明 | 适用 |
|---|---|---|
| **UI 嵌入** | `mountWRelation(target, options)` 在宿主容器内挂载完整编辑器 | 宿主提供人物关系编辑界面 |
| **纯数据** | 直接 `import { useNovelStore, activeDataOf }` 读写 store（模块级全局单例） | 宿主自行实现 UI，只用数据面 |

> 注意：store 为模块级单例，同一页面多次 mount 共享同一份数据（多视图自动同步）。
> 本模块不内置任何 AI 依赖：宿主侧 AI 能力（自动生成人物/关系）应在宿主进程计算后经 `setData` / `addCharacter` / `addRelationship` 写入，本模块只负责呈现与编辑。

## 2. 快速开始

```ts
import { mountWRelation } from 'w-relation/embed';
// （源码集成：import { mountWRelation } from './embed/wRelationEmbed'）

const api = mountWRelation(document.getElementById('graph-host'), {
  workName: '我的小说',
  chrome: false, // 无顶栏纯星图编辑视图（容器需有确定高度，按 100% 填充）
});

api.addCharacter({
  name: '林晚照', role: 'protagonist', identity: '云隐阁暗探',
  personality: ['沉静'], expression: '眉眼低垂，笑意不达眼底',
});

const selected = api.onSelectionChange((id) => {
  if (id) console.log('宿主收到选中：', id);
});

// 宿主卸载时
selected();
api.destroy(); // 卸载 UI；数据保留在 store，如需清空调 useNovelStore.getState().resetAll()
```

## 3. 挂载选项（WRelationMountOptions）

| 选项 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `initialData` | `WorkDataSet` | — | 挂载时灌入的初始数据（创建一个**新作品**并切换为活跃） |
| `workName` | `string` | `嵌入作品` | 初始作品名 |
| `chrome` | `boolean` | `true` | 是否渲染顶栏（作品管理/导出/压力测试）；`false` 为纯星图编辑视图 |

## 4. API 一览（WRelationApi）

### 数据

| 方法 | 说明 |
|---|---|
| `setData(data: WorkDataSet)` | 整体替换当前活跃作品的数据面 |
| `getData(): WorkDataSet` | 当前活跃作品快照（**深拷贝**，可安全持有/序列化） |
| `getWorkInfo(): { id, name, characterCount, relationshipCount }` | 当前作品信息 |

### 人物 / 关系 CRUD

| 方法 | 说明 |
|---|---|
| `addCharacter(draft)` | 新增人物（自动生成 id/时间戳），返回完整 `Character` |
| `updateCharacter(id, patch)` | 部分更新人物档案（自动刷新 `updatedAt`） |
| `removeCharacter(id)` | 删除人物（**级联删除**相关关系；若正被选中则清选中态） |
| `addRelationship(draft)` | 新增关系（`sourceId === targetId` 时抛错，自环拒绝） |
| `updateRelationship(id, patch)` | 部分更新关系 |
| `removeRelationship(id)` | 删除关系 |

### 选中与视图

| 方法 | 说明 |
|---|---|
| `selectCharacter(id: string \| null)` | 选中人物（触发选中聚焦：节点放大、邻居散开）；`null` 关闭侧栏并弹回 |
| `getSelectedId(): string \| null` | 当前选中的人物 ID |
| `onSelectionChange(cb): Unsubscribe` | 订阅选中变化（仅 `selectedCharacterId` 变化时触发） |
| `focusCharacter(id)` | 相机飞行定位到人物并选中 |
| `zoomToFit()` | 全图适配视野 |
| `exportPNG(): Promise<Blob \| null>` | 导出当前视角 PNG（图未就绪返回 `null`） |

### 数据订阅与卸载

| 方法 | 说明 |
|---|---|
| `onDataChange(cb: (snapshot) => void): Unsubscribe` | 订阅数据变化（人物/关系任何增删改触发；回调收到深拷贝快照） |
| `exportJSON(): string` | 触发 JSON 备份下载，返回文件名（文件名含作品名） |
| `destroy()` | 卸载 UI（`root.unmount()`）；数据保留在 store 中 |

## 5. 数据形状（WorkDataSet）

```ts
interface WorkDataSet {
  characters: Character[];     // 见 docs/data-model.md §1
  relationships: Relationship[]; // 见 docs/data-model.md §2
}
```

`CharacterDraft` / `RelationshipDraft` 仅需业务字段（name/role/identity/personality/expression 等），`id`、`createdAt`、`updatedAt` 由 store 自动生成。

## 6. 冒烟验证记录（v3，浏览器实测）

以下断言均在内置浏览器中以动态 import + DOM 检查方式实测通过：

- `mountWRelation` + `initialData` → 新作品创建并激活：`getWorkInfo()` 返回 `{name: '冒烟嵌入作品', characterCount: 2, relationshipCount: 1}`
- `getData()` 返回深拷贝快照
- `onSelectionChange`：`selectCharacter('char-emb-a')` → 收到 `'char-emb-a'`；删除该人物后收到 `null`
- `onDataChange`：`addCharacter` / `removeCharacter` / `setData` 各触发一次回调
- `removeCharacter` 级联：删除有关系的人物后 `relationshipCount` 归零、选中态自动清空
- `exportJSON()`：返回 `w-relation-冒烟嵌入作品-备份-YYYYMMDD.json` 并触发下载
- 干净实例 `destroy()` 后容器内 DOM 全部移除（对照实验：`{children: 0, canvases: 0}`）

已知边缘（一次性现象，未复现）：一个经历了 select → add → remove → setData 长序列的实例在 destroy 后 DOM 未清空（three 渲染循环已停止）；复现实验（同操作序列）与干净实例均正常，不为此添加投机性代码。
